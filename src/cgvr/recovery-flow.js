import * as THREE from 'three';

import {
    OrbitControls
} from 'three/addons/controls/OrbitControls.js';

import {
    RECOVERY_EVENT,
    heatmapRange,
    playbackState
} from './recovery-flow-model.js';

export function createRecoveryFlow(panel) {

    const button = document.createElement('button');

    button.textContent = 'Open 3D Recovery Flow';

    panel.querySelector('.dc-toolbar').appendChild(button);

    const root = document.createElement('section');

    root.className = 'rf-panel';
    root.hidden = true;

    root.innerHTML = `
        <div class="rf-heading">
            <h2>3D Recovery Flow and Heatmap</h2>
            <button id="rf-close">Close Flow</button>
        </div>

        <div class="rf-toolbar">
            <button id="rf-replay">
                Replay Last Recovery
            </button>

            <button id="rf-pause">
                Pause Animation
            </button>

            <button id="rf-reset">
                Reset Camera
            </button>

            <label>
                Inspect disk
                <select id="rf-disk"></select>
            </label>
        </div>

        <div id="rf-surface"></div>

        <div class="rf-stats">
            <div>
                <small>PROCESSOR USED</small>
                <strong id="rf-processor">--</strong>
            </div>

            <div>
                <small>RECOVERY METHOD</small>
                <strong id="rf-method">--</strong>
            </div>

            <div>
                <small>BLOCKS RECONSTRUCTED</small>
                <strong id="rf-blocks">--</strong>
            </div>

            <div>
                <small>COMPUTATION TIME</small>
                <strong id="rf-time">--</strong>
            </div>
        </div>

        <div class="rf-progress">
            <div id="rf-progress-bar"></div>
        </div>

        <div id="rf-phase">
            Complete a recovery in the main dashboard.
        </div>

        <div class="rf-legend">
            <span><i style="background:#22c55e"></i>
                Healthy
            </span>

            <span><i style="background:#ef4444"></i>
                Missing
            </span>

            <span><i style="background:#f59e0b"></i>
                Pending
            </span>

            <span><i style="background:#38bdf8"></i>
                Reconstructed
            </span>
        </div>

        <div id="rf-region-info"></div>

        <p class="rf-note">
            Processor and workload are taken from the actual
            completed recovery. Particle motion and heatmap
            progress are illustrative playback, not physical
            data transfers or measured per-block timing.
        </p>
    `;

    panel.appendChild(root);

    const $ = id => root.querySelector(id);

    let array = null;
    let latest = null;
    let diskIndex = 0;

    let renderer = null;
    let scene = null;
    let camera = null;
    let controls = null;

    let raf = null;
    let lastTime = 0;

    let playing = false;
    let paused = false;
    let progress = 0;
    let showingRecovery = false;

    const duration = 6500;

    const maxRegions = 128;

    const palette = {
        healthy: new THREE.Color(0x22c55e),
        missing: new THREE.Color(0xef4444),
        pending: new THREE.Color(0xf59e0b),
        reconstructed: new THREE.Color(0x38bdf8)
    };

    const diskNodes = [];

    const positions = [];

    const controllerPosition =
        new THREE.Vector3(0, 0.65, -0.8);

    const cpuPosition =
        new THREE.Vector3(-3, 0.65, 1.8);

    const gpuPosition =
        new THREE.Vector3(3, 0.65, 1.8);

    let cpuNode = null;
    let gpuNode = null;

    let routes = null;

    let heatmap = null;
    let heatmapKey = '';

    let particles = null;

    const particleCount = 96;

    const particlePositions = new Float32Array(
        particleCount * 3
    );

    const particleColors = new Float32Array(
        particleCount * 3
    );

    const dummy = new THREE.Object3D();

    const temporaryPoint = new THREE.Vector3();

    const temporaryColor = new THREE.Color();

    let sourceCurves = [];
    let computeCurve = null;
    let returnCurve = null;

    function makeBox(w, h, d, color, position) {

        const object = new THREE.Mesh(
            new THREE.BoxGeometry(w, h, d),

            new THREE.MeshStandardMaterial({
                color,
                metalness: 0.25,
                roughness: 0.45
            })
        );

        object.position.copy(position);

        scene.add(object);

        return object;
    }

    function makeLabel(text, position, width = 2.5) {

        const canvas = document.createElement('canvas');

        canvas.width = 512;
        canvas.height = 96;

        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, 512, 96);

        ctx.fillStyle = '#e0f2fe';

        ctx.font = 'bold 32px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.fillText(text, 256, 48);

        const sprite = new THREE.Sprite(
            new THREE.SpriteMaterial({
                map: new THREE.CanvasTexture(canvas),
                depthWrite: false
            })
        );

        sprite.position.copy(position);

        sprite.scale.set(width, 0.5, 1);

        scene.add(sprite);

        return sprite;
    }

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

        $('#rf-surface').appendChild(renderer.domElement);

        controls = new OrbitControls(
            camera,
            renderer.domElement
        );

        controls.enableDamping = true;
        controls.minDistance = 7;
        controls.maxDistance = 35;

        resetCamera();

        scene.add(
            new THREE.HemisphereLight(
                0xc7e5ff, 0x182235, 2.2
            )
        );

        const light = new THREE.DirectionalLight(
            0xffffff, 2.3
        );

        light.position.set(8, 12, 7);

        scene.add(light);

        const grid = new THREE.GridHelper(
            22, 32, 0x355773, 0x23364b
        );

        scene.add(grid);

        // Four virtual disk positions.

        for (let i = 0; i < 4; i++) {

            const position = new THREE.Vector3(
                (i - 1.5) * 3.4,
                0.65,
                -4.3
            );

            positions.push(position);

            const disk = makeBox(
                2.5, 1.2, 1.5,
                0x166534, position
            );

            const label = makeLabel(
                `DISK ${i + 1}`,

                new THREE.Vector3(
                    position.x, 1.7, position.z
                )
            );

            diskNodes.push({ disk, label });
        }

        makeBox(
            4.6, 0.75, 1.3,
            0x334155, controllerPosition
        );

        makeLabel(
            'STORAGE CONTROLLER',
            new THREE.Vector3(0, 1.45, -0.8),
            4.5
        );

        cpuNode = makeBox(
            2.5, 1, 1.5,
            0x166534, cpuPosition
        );

        gpuNode = makeBox(
            2.5, 1, 1.5,
            0x1d4ed8, gpuPosition
        );

        makeLabel(
            'CPU',
            new THREE.Vector3(-3, 1.65, 1.8)
        );

        makeLabel(
            'GPU',
            new THREE.Vector3(3, 1.65, 1.8)
        );

        makeLabel(
            'RECOVERY STATUS HEATMAP',
            new THREE.Vector3(0, 1.3, 4.2),
            5.5
        );

        routes = new THREE.Group();

        scene.add(routes);

        // Instanced heatmap geometry.

        heatmap = new THREE.InstancedMesh(
            new THREE.BoxGeometry(1, 1, 1),

            new THREE.MeshStandardMaterial({
                color: 0xffffff,
                roughness: 0.55
            }),

            maxRegions
        );

        heatmap.count = 0;

        heatmap.frustumCulled = false;

        heatmap.instanceMatrix.setUsage(
            THREE.DynamicDrawUsage
        );

        scene.add(heatmap);

        // Custom GLSL particle shader.
        // Position updates describe educational data motion;
        // GPU shaders render the particle glow.

        const geometry = new THREE.BufferGeometry();

        geometry.setAttribute(
            'position',

            new THREE.BufferAttribute(
                particlePositions, 3
            ).setUsage(THREE.DynamicDrawUsage)
        );

        geometry.setAttribute(
            'aColor',

            new THREE.BufferAttribute(
                particleColors, 3
            ).setUsage(THREE.DynamicDrawUsage)
        );

        const material = new THREE.ShaderMaterial({

            uniforms: {
                uTime: { value: 0 }
            },

            vertexShader: `
                attribute vec3 aColor;
                varying vec3 vColor;

                uniform float uTime;

                void main() {

                    vColor = aColor;

                    vec4 mvPosition =
                        modelViewMatrix *
                        vec4(position, 1.0);

                    gl_Position =
                        projectionMatrix * mvPosition;

                    float pulse =
                        0.85 + 0.15 * sin(uTime * 5.0);

                    gl_PointSize = clamp(
                        100.0 / max(1.0, -mvPosition.z),
                        3.0,
                        12.0
                    ) * pulse;
                }
            `,

            fragmentShader: `
                varying vec3 vColor;

                void main() {

                    float d =
                        distance(
                            gl_PointCoord,
                            vec2(0.5)
                        );

                    if (d > 0.5) discard;

                    float glow =
                        1.0 - smoothstep(0.0, 0.5, d);

                    gl_FragColor =
                        vec4(vColor, glow);
                }
            `,

            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });

        particles = new THREE.Points(
            geometry,
            material
        );

        particles.frustumCulled = false;

        particles.visible = false;

        scene.add(particles);

        new ResizeObserver(resize).observe(
            $('#rf-surface')
        );

        resize();
    }

    function resetCamera() {

        if (!camera) return;

        camera.position.set(11, 13, 15);

        controls.target.set(0, 0, 0.5);

        controls.update();
    }

    function resize() {

        if (!renderer) return;

        const surface = $('#rf-surface');

        if (
            !surface.clientWidth ||
            !surface.clientHeight
        ) return;

        renderer.setSize(
            surface.clientWidth,
            surface.clientHeight
        );

        camera.aspect =
            surface.clientWidth /
            surface.clientHeight;

        camera.updateProjectionMatrix();
    }

    function clearRoutes() {

        if (!routes) return;

        for (const line of [...routes.children]) {

            routes.remove(line);

            line.geometry.dispose();
            line.material.dispose();
        }

        if (particles) {

            particles.visible = false;
        }

        sourceCurves = [];
        computeCurve = null;
        returnCurve = null;
    }

    function makeCurve(from, to, color) {

        const start = from.clone();

        start.y += 0.5;

        const end = to.clone();

        end.y += 0.5;

        const middle = start.clone()
            .add(end)
            .multiplyScalar(0.5);

        middle.y += 1.8;

        const curve = new THREE.QuadraticBezierCurve3(
            start, middle, end
        );

        const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(
                curve.getPoints(64)
            ),

            new THREE.LineBasicMaterial({
                color,
                transparent: true,
                opacity: 0.65
            })
        );

        routes.add(line);

        return curve;
    }

    function buildRoutes(record) {

        clearRoutes();

        const isCPU = record.processor === 'CPU';

        const color = isCPU
            ? 0x4ade80
            : 0x38bdf8;

        const processorPosition = isCPU
            ? cpuPosition
            : gpuPosition;

        sourceCurves = record.sources.map(index =>
            makeCurve(
                positions[index],
                controllerPosition,
                color
            )
        );

        computeCurve = makeCurve(
            controllerPosition,
            processorPosition,
            color
        );

        returnCurve = makeCurve(
            processorPosition,
            positions[record.target],
            color
        );

        cpuNode.material.emissive.setHex(
            isCPU ? 0x166534 : 0x000000
        );

        gpuNode.material.emissive.setHex(
            isCPU ? 0x000000 : 0x1d4ed8
        );
    }

    function updateNodes() {

        if (!renderer || !array) return;

        diskNodes.forEach((node, i) => {

            const exists = i < array.disks.length;

            node.disk.visible = exists;
            node.label.visible = exists;

            if (!exists) return;

            let color =
                array.disks[i] === null
                    ? 0xef4444
                    : 0x166534;

            if (
                showingRecovery &&
                latest &&
                i === latest.target
            ) {
                color = progress < 1 / 3
                    ? 0xef4444
                    : progress < 1
                    ? 0xf59e0b
                    : 0x38bdf8;
            }

            node.disk.material.color.setHex(color);
        });
    }

    function updateHeatmap() {

        if (!array || !heatmap) return;

        const total = array.stripeCount;

        const count = Math.min(
            maxRegions, total
        );

        const failed =
            array.disks[diskIndex] === null;

        const replay =
            showingRecovery &&
            latest &&
            diskIndex === latest.target;

        const states = [];

        for (let i = 0; i < count; i++) {

            states.push(
                replay
                    ? playbackState(
                        progress,
                        i,
                        count
                    )
                    : failed
                    ? 'missing'
                    : 'healthy'
            );
        }

        const key = [
            diskIndex,
            total,
            ...states
        ].join(':');

        if (key === heatmapKey) return;

        heatmapKey = key;

        const columns = Math.min(16, count);

        const rows = Math.ceil(count / columns);

        heatmap.count = count;

        for (let i = 0; i < count; i++) {

            const x =
                (i % columns - (columns - 1) / 2)
                * 0.43;

            const z =
                4.6 +
                Math.floor(i / columns) * 0.43;

            dummy.position.set(x, 0.23, z);

            dummy.scale.set(0.37, 0.42, 0.37);

            dummy.updateMatrix();

            heatmap.setMatrixAt(i, dummy.matrix);

            heatmap.setColorAt(
                i, palette[states[i]]
            );
        }

        heatmap.instanceMatrix.needsUpdate = true;

        if (heatmap.instanceColor) {

            heatmap.instanceColor.needsUpdate = true;
        }

        const first = heatmapRange(
            total, count, 0
        );

        const last = heatmapRange(
            total, count, count - 1
        );

        const reconstructed = states.filter(
            state => state === 'reconstructed'
        ).length;

        $('#rf-region-info').textContent =
            `Disk ${diskIndex + 1} | ` +
            `${total.toLocaleString()} logical blocks | ` +
            `${count} visual regions | ` +
            `Coverage: blocks ${first.start + 1} ` +
            `to ${last.end.toLocaleString()} | ` +
            `${rows} visual rows.` +
            (
                replay
                    ? ` Playback: ${reconstructed}/${count}` +
                      ` regions reconstructed.`
                    : ' Live disk status.'
            );
    }

    function updateParticles(now) {

        if (
            !latest ||
            !computeCurve ||
            !returnCurve ||
            !sourceCurves.length
        ) return;

        const p = Math.min(progress, 0.999999);

        const phase = Math.floor(p * 3);

        const phaseProgress = p * 3 - phase;

        temporaryColor.setHex(
            latest.processor === 'CPU'
                ? 0x86efac
                : 0x67e8f9
        );

        for (let i = 0; i < particleCount; i++) {

            const curve =
                phase === 0
                    ? sourceCurves[
                        i % sourceCurves.length
                      ]
                    : phase === 1
                    ? computeCurve
                    : returnCurve;

            const t = (
                phaseProgress * 2 +
                i / particleCount
            ) % 1;

            curve.getPoint(t, temporaryPoint);

            const offset = i * 3;

            particlePositions[offset] =
                temporaryPoint.x;

            particlePositions[offset + 1] =
                temporaryPoint.y;

            particlePositions[offset + 2] =
                temporaryPoint.z;

            particleColors[offset] =
                temporaryColor.r;

            particleColors[offset + 1] =
                temporaryColor.g;

            particleColors[offset + 2] =
                temporaryColor.b;
        }

        particles.geometry.attributes.position
            .needsUpdate = true;

        particles.geometry.attributes.aColor
            .needsUpdate = true;

        particles.material.uniforms.uTime.value =
            now / 1000;

        particles.visible = progress < 1;
    }

    function updateSummary() {

        $('#rf-replay').disabled = !latest;

        if (!latest) {

            $('#rf-processor').textContent = '--';
            $('#rf-method').textContent = '--';
            $('#rf-blocks').textContent = '--';
            $('#rf-time').textContent = '--';

            return;
        }

        $('#rf-processor').textContent =
            latest.processor;

        $('#rf-method').textContent =
            latest.fallback
                ? 'GPU → CPU Fallback'
                : latest.mode;

        $('#rf-blocks').textContent =
            latest.blocks.toLocaleString();

        $('#rf-time').textContent =
            Number.isFinite(latest.computeTime)
                ? latest.computeTime.toFixed(3) + ' ms'
                : 'Not recorded';
    }

    function updateDiskOptions() {

        if (!array) return;

        const select = $('#rf-disk');

        if (diskIndex >= array.disks.length) {
            diskIndex = 0;
        }

        if (
            select.options.length !==
            array.disks.length
        ) {

            select.replaceChildren();

            array.disks.forEach((disk, i) => {

                const option =
                    document.createElement('option');

                option.value = i;
                option.textContent = `Disk ${i + 1}`;

                select.appendChild(option);
            });
        }

        select.value = String(diskIndex);
    }

    function replay() {

        if (!latest || !renderer || !array) return;

        diskIndex = latest.target;

        updateDiskOptions();

        progress = 0;

        playing = true;
        paused = false;
        showingRecovery = true;

        lastTime = performance.now();

        heatmapKey = '';

        $('#rf-pause').textContent =
            'Pause Animation';

        buildRoutes(latest);

        updateNodes();
        updateHeatmap();
    }

    function stopPlayback() {

        playing = false;
        paused = false;
        showingRecovery = false;

        progress = 0;

        clearRoutes();

        if (cpuNode) {

            cpuNode.material.emissive.setHex(0);
            gpuNode.material.emissive.setHex(0);
        }

        $('#rf-pause').textContent =
            'Pause Animation';

        $('#rf-progress-bar').style.width = '0%';

        $('#rf-phase').textContent =
            'Showing current live disk status.';

        heatmapKey = '';
    }

    function animate(now) {

        raf = null;

        if (root.hidden || panel.hidden) return;

        const dt = lastTime
            ? Math.min(now - lastTime, 100)
            : 0;

        lastTime = now;

        if (playing && !paused) {

            progress = Math.min(
                1,
                progress + dt / duration
            );

            updateParticles(now);

            $('#rf-progress-bar').style.width =
                `${progress * 100}%`;

            if (progress < 1 / 3) {

                $('#rf-phase').textContent =
                    'Stage 1: Reading surviving disk data.';

            } else if (progress < 2 / 3) {

                $('#rf-phase').textContent =
                    `Stage 2: ${latest.processor} ` +
                    (
                        latest.level === 1
                            ? 'mirror reconstruction.'
                            : 'XOR reconstruction.'
                    );

            } else if (progress < 1) {

                $('#rf-phase').textContent =
                    'Stage 3: Visualizing restored data.';

            } else {

                playing = false;

                particles.visible = false;

                $('#rf-phase').textContent =
                    'Recovery playback completed. ' +
                    'The actual disk was already restored.';
            }

            updateNodes();
            updateHeatmap();
        }

        controls.update();

        renderer.render(scene, camera);

        raf = requestAnimationFrame(animate);
    }

    function open() {

        root.hidden = false;

        try {

            if (!renderer) initialize();

            resize();

            updateDiskOptions();
            updateSummary();
            updateNodes();
            updateHeatmap();

            if (latest) replay();

            if (raf === null) {

                lastTime = performance.now();

                raf = requestAnimationFrame(animate);
            }

            root.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });

        } catch (error) {

            $('#rf-phase').textContent =
                'Recovery visualization error: ' +
                error.message;

            console.error(error);
        }
    }

    function close() {

        root.hidden = true;

        stopPlayback();

        if (raf !== null) {

            cancelAnimationFrame(raf);
        }

        raf = null;
    }

    // Receive successful recovery events from main.js.

    document.addEventListener(
        RECOVERY_EVENT,

        event => {

            if (event.detail.array !== array) return;

            latest = event.detail.record;

            diskIndex = latest.target;

            updateDiskOptions();
            updateSummary();

            if (!root.hidden && renderer) {

                replay();
            }
        }
    );

    button.onclick = open;

    $('#rf-close').onclick = close;

    $('#rf-replay').onclick = replay;

    $('#rf-reset').onclick = resetCamera;

    $('#rf-pause').onclick = () => {

        if (!playing) return;

        paused = !paused;

        $('#rf-pause').textContent =
            paused
                ? 'Resume Animation'
                : 'Pause Animation';
    };

    $('#rf-disk').onchange = event => {

        stopPlayback();

        diskIndex = Number(event.target.value);

        updateNodes();
        updateHeatmap();
    };

    updateSummary();

    return {

        update(nextArray) {

            if (
                array !== nextArray ||
                (
                    latest &&
                    nextArray.disks[latest.target] === null
                )
            ) {

                latest = null;

                stopPlayback();
            }

            array = nextArray;

            updateDiskOptions();
            updateSummary();

            if (!root.hidden && renderer) {

                updateNodes();
                updateHeatmap();
            }
        },

        close
    };
}
