import * as THREE from 'three';
import { createVolumeInspector } from './volume-inspector.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createBlockVisualizer(panel) {

    const button = document.createElement('button');

    button.textContent = 'Open 3D Block Visualizer';

    panel.querySelector('.dc-toolbar').appendChild(button);

    const root = document.createElement('section');

    root.className = 'bv-panel';
    root.hidden = true;

    root.innerHTML = `
        <div class="bv-heading">
            <h2>Adaptive 3D Storage Visualization</h2>
            <button id="bv-close">Close Visualization</button>
        </div>

        <p class="bv-subtitle">
            GPU-instanced rendering and adaptive level of detail
        </p>

        <div class="bv-toolbar">

            <label>
                Select disk
                <select id="bv-disk"></select>
            </label>

            <label>
                Detail level
                <select id="bv-lod">
                    <option value="auto">Adaptive LOD</option>
                    <option value="256">Low - 256 regions</option>
                    <option value="1024">Medium - 1024 regions</option>
                    <option value="4096">High - 4096 regions</option>
                </select>
            </label>

            <button id="bv-reset">Reset Camera</button>

        </div>

        <div id="bv-surface"></div>

        <div class="bv-stats">

            <div>
                <small>ACTUAL BLOCKS</small>
                <strong id="bv-actual">--</strong>
            </div>

            <div>
                <small>RENDERED REGIONS</small>
                <strong id="bv-rendered">--</strong>
            </div>

            <div>
                <small>DETAIL LEVEL</small>
                <strong id="bv-detail">--</strong>
            </div>

            <div>
                <small>REDUCTION RATIO</small>
                <strong id="bv-ratio">--</strong>
            </div>

            <div>
                <small>FRAME RATE</small>
                <strong id="bv-fps">--</strong>
            </div>

            <div>
                <small>DRAW CALLS</small>
                <strong id="bv-draws">--</strong>
            </div>

            <div>
                <small>FRAME INTERVAL</small>
                <strong id="bv-frame">--</strong>
            </div>

            <div>
                <small>DISK STATUS</small>
                <strong id="bv-status">--</strong>
            </div>

        </div>

        <div class="bv-legend">

            <span>
                <i style="background:#2563eb"></i>
                Data
            </span>

            <span>
                <i style="background:#f59e0b"></i>
                Parity
            </span>

            <span>
                <i style="background:#8b5cf6"></i>
                Mixed data and parity
            </span>

            <span>
                <i style="background:#14b8a6"></i>
                Mirrored data
            </span>

            <span>
                <i style="background:#ef4444"></i>
                Failed region
            </span>

        </div>

        <div id="bv-information"></div>

        <p class="bv-subtitle">
            Drag to rotate, scroll to zoom.
            Adaptive mode changes detail according to camera distance.
            Each cube represents a contiguous range of logical blocks.
        </p>
    `;

    panel.querySelector('#dc-inspector').after(root);

    const $ = selector => root.querySelector(selector);

    let array = null;
    let diskIndex = 0;

    let renderer = null;
    let scene = null;
    let camera = null;
    let controls = null;

    let instancedBlocks = null;
    let volumeInspection = null;
    let animationFrame = null;

    let previousDetail = -1;
    let previousKey = '';

    let frameCount = 0;
    let sampleStart = 0;

    const MAX_INSTANCES = 4096;

    const dummy = new THREE.Object3D();

    const dataColor = new THREE.Color(0x2563eb);
    const parityColor = new THREE.Color(0xf59e0b);
    const mixedColor = new THREE.Color(0x8b5cf6);
    const mirrorColor = new THREE.Color(0x14b8a6);
    const failedColor = new THREE.Color(0xef4444);

    function initialize() {

        scene = new THREE.Scene();

        scene.background = new THREE.Color(0x08111f);

        camera = new THREE.PerspectiveCamera(
            48, 1, 0.1, 100
        );

        renderer = new THREE.WebGLRenderer({
            antialias: true
        });

        renderer.setPixelRatio(
            Math.min(window.devicePixelRatio, 1.5)
        );

        $('#bv-surface').appendChild(
            renderer.domElement
        );

        controls = new OrbitControls(
            camera,
            renderer.domElement
        );

        controls.enableDamping = true;
        controls.enablePan = false;
        controls.minDistance = 6;
        controls.maxDistance = 35;

        resetCamera();

        scene.add(
            new THREE.HemisphereLight(
                0xc7e5ff, 0x172033, 2.2
            )
        );

        const light = new THREE.DirectionalLight(
            0xffffff, 2.3
        );

        light.position.set(8, 10, 7);

        scene.add(light);

        const grid = new THREE.GridHelper(
            16, 24, 0x345773, 0x24384d
        );

        grid.position.y = -3.4;

        scene.add(grid);

        const frameGeometry = new THREE.EdgesGeometry(
            new THREE.BoxGeometry(6.2, 6.2, 6.2)
        );

        const frame = new THREE.LineSegments(
            frameGeometry,
            new THREE.LineBasicMaterial({
                color: 0x547d9e,
                transparent: true,
                opacity: 0.65
            })
        );

        scene.add(frame);

        // One shared geometry for all data regions.

        const geometry = new THREE.BoxGeometry(
            1, 1, 1
        );

        const material = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            metalness: 0.15,
            roughness: 0.55
        });

        // GPU instancing: up to 4096 cubes in one mesh.

        instancedBlocks = new THREE.InstancedMesh(
            geometry,
            material,
            MAX_INSTANCES
        );

        instancedBlocks.instanceMatrix.setUsage(
            THREE.DynamicDrawUsage
        );

        instancedBlocks.count = 0;

        // Avoid incorrect culling when instance
        // positions change after a LOD update.

        instancedBlocks.frustumCulled = false;

        scene.add(instancedBlocks);

        volumeInspection = createVolumeInspector({
            root,
            renderer,
            scene,
            camera,
            mesh: instancedBlocks,
            getState: () => ({ array, diskIndex })
        });

        new ResizeObserver(resize).observe(
            $('#bv-surface')
        );

        resize();
    }

    function resetCamera() {

        if (!camera || !controls) return;

        camera.position.set(10, 8, 11);

        controls.target.set(0, 0, 0);

        controls.update();

        previousDetail = -1;
    }

    function resize() {

        if (!renderer) return;

        const surface = $('#bv-surface');

        const width = surface.clientWidth;
        const height = surface.clientHeight;

        if (!width || !height) return;

        renderer.setSize(width, height);

        camera.aspect = width / height;

        camera.updateProjectionMatrix();
    }

    // Camera-distance-based LOD with hysteresis.
    // Hysteresis prevents rapid switching near boundaries.

    function chooseDetail() {

        const selectedMode = $('#bv-lod').value;

        if (selectedMode !== 'auto') {

            return Number(selectedMode);
        }

        const distance = camera.position.distanceTo(
            controls.target
        );

        if (previousDetail === 4096) {

            if (distance < 11) return 4096;
            if (distance < 19) return 1024;

            return 256;
        }

        if (previousDetail === 1024) {

            if (distance < 9) return 4096;
            if (distance > 19) return 256;

            return 1024;
        }

        if (previousDetail === 256) {

            if (distance < 9) return 4096;
            if (distance < 17) return 1024;

            return 256;
        }

        if (distance < 10) return 4096;
        if (distance < 18) return 1024;

        return 256;
    }

    // Calculate the exact number of RAID 5 parity
    // blocks represented by a logical interval.

    function countParity(start, end, index, diskCount) {

        const first = start +
            (
                (index - start % diskCount + diskCount)
                % diskCount
            );

        if (first >= end) return 0;

        return 1 + Math.floor(
            (end - 1 - first) / diskCount
        );
    }

    function regionColor(start, end) {

        const failed = array.disks[diskIndex] === null;

        if (failed) return failedColor;

        const level = Number(array.level);

        if (level === 1 && diskIndex > 0) {

            return mirrorColor;
        }

        if (level === 5) {

            const parityCount = countParity(
                start,
                end,
                diskIndex,
                array.disks.length
            );

            const length = end - start;

            if (parityCount === length) {

                return parityColor;
            }

            if (parityCount > 0) {

                return mixedColor;
            }
        }

        return dataColor;
    }

    function rebuild(force = false) {

        if (!array || !instancedBlocks) return;

        const total = array.stripeCount;

        if (!Number.isInteger(total) || total < 1) return;

        const detail = chooseDetail();

        const rendered = Math.min(total, detail);

        const failed = array.disks[diskIndex] === null;

        const key = [
            array.level,
            diskIndex,
            total,
            rendered,
            failed,
            array.disks.length
        ].join(':');

        previousDetail = detail;

        if (!force && key === previousKey) return;

        previousKey = key;

        const side = Math.ceil(
            Math.cbrt(rendered)
        );

        const rows = Math.ceil(rendered / side);

        const depth = Math.ceil(
            rows / side
        );

        const spacing = 5.8 / side;

        const cubeSize = spacing * 0.78;

        instancedBlocks.count = rendered;

        for (let i = 0; i < rendered; i++) {

            // Exact contiguous logical range.
            // No data is removed from the original array.

            const start = Math.floor(
                i * total / rendered
            );

            const end = Math.floor(
                (i + 1) * total / rendered
            );

            const x = i % side;

            const z = Math.floor(i / side) % side;

            const y = Math.floor(
                i / (side * side)
            );

            dummy.position.set(
                (x - (side - 1) / 2) * spacing,
                (y - (depth - 1) / 2) * spacing,
                (z - (side - 1) / 2) * spacing
            );

            dummy.scale.setScalar(cubeSize);

            dummy.updateMatrix();

            instancedBlocks.setMatrixAt(
                i,
                dummy.matrix
            );

            instancedBlocks.setColorAt(
                i,
                regionColor(start, end)
            );
        }

        instancedBlocks.instanceMatrix.needsUpdate = true;

        if (instancedBlocks.instanceColor) {

            instancedBlocks.instanceColor.needsUpdate = true;
        }

        $('#bv-actual').textContent =
            total.toLocaleString();

        $('#bv-rendered').textContent =
            rendered.toLocaleString();

        $('#bv-detail').textContent =
            detail === 4096 ? 'High' :
            detail === 1024 ? 'Medium' : 'Low';

        $('#bv-ratio').textContent =
            (total / rendered).toFixed(1) + '×';

        $('#bv-status').textContent =
            failed ? 'FAILED' : 'HEALTHY';

        $('#bv-status').style.color =
            failed ? '#f87171' : '#4ade80';

        volumeInspection?.refresh(true);

        const minRange = Math.floor(total / rendered);
        const maxRange = Math.ceil(total / rendered);

        $('#bv-information').textContent =
            `RAID ${array.level} | Disk ${diskIndex + 1} | ` +
            `Each visible cube represents ${minRange}` +
            (
                minRange === maxRange
                    ? ''
                    : `–${maxRange}`
            ) +
            ` actual logical blocks. ` +
            `All ${rendered.toLocaleString()} regions ` +
            `share one instanced mesh.`;
    }

    function updateDiskOptions() {

        if (!array) return;

        const selector = $('#bv-disk');

        if (diskIndex >= array.disks.length) {

            diskIndex = 0;
        }

        if (selector.options.length !== array.disks.length) {

            selector.replaceChildren();

            for (let i = 0; i < array.disks.length; i++) {

                const option = document.createElement('option');

                option.value = String(i);

                option.textContent = `Disk ${i + 1}`;

                selector.appendChild(option);
            }
        }

        selector.value = String(diskIndex);
    }

    function animate(now) {

        animationFrame = null;

        if (root.hidden || panel.hidden) return;

        controls.update();

        rebuild();

        renderer.render(scene, camera);

        frameCount++;

        const elapsed = now - sampleStart;

        if (elapsed >= 1000) {

            const fps = frameCount * 1000 / elapsed;

            $('#bv-fps').textContent =
                fps.toFixed(1) + ' FPS';

            $('#bv-draws').textContent =
                renderer.info.render.calls;

            $('#bv-frame').textContent =
                (elapsed / frameCount).toFixed(2) + ' ms';

            frameCount = 0;

            sampleStart = now;
        }

        animationFrame = requestAnimationFrame(animate);
    }

    function open() {

        root.hidden = false;

        try {

            if (!renderer) initialize();

            resize();

            updateDiskOptions();

            rebuild(true);

            frameCount = 0;
            sampleStart = performance.now();

            if (animationFrame === null) {

                animationFrame = requestAnimationFrame(animate);
            }

            root.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });

        } catch (error) {

            $('#bv-information').textContent =
                'Visualization error: ' + error.message;

            console.error(error);
        }
    }

    function close() {

        root.hidden = true;

        if (animationFrame !== null) {

            cancelAnimationFrame(animationFrame);
        }

        animationFrame = null;
    }

    button.onclick = open;

    $('#bv-close').onclick = close;

    $('#bv-reset').onclick = resetCamera;

    $('#bv-lod').onchange = () => {

        previousDetail = -1;

        rebuild(true);
    };

    $('#bv-disk').onchange = event => {

        diskIndex = Number(event.target.value);

        rebuild(true);
    };

    return {

        update(nextArray) {

            array = nextArray;

            updateDiskOptions();

            if (!root.hidden) {
                rebuild();
                volumeInspection?.refresh();
            }
        },

        selectDisk(index) {

            if (!array) return;

            if (index < 0 || index >= array.disks.length) return;

            diskIndex = index;

            updateDiskOptions();

            if (!root.hidden) rebuild();
        },

        close
    };
}
