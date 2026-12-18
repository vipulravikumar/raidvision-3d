import * as THREE from 'three';
import { createGraphicsBenchmark } from './graphics-benchmark.js';
import { createHistoryView } from './history-view.js';
import { createRecoveryFlow } from './recovery-flow.js';
import { createDiskInspector } from './disk-inspector.js';
import { createBlockVisualizer } from './block-visualizer.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function installDataCentre() {
    const panel = document.createElement('section');

    panel.id = 'dc-panel';
    panel.className = 'dc-panel';
    panel.hidden = true;

    panel.innerHTML = `
        <div class="dc-heading">
            <h2>Virtual Data Centre — CGVR</h2>
            <p>Interactive storage infrastructure visualization</p>
        </div>

        <div class="dc-toolbar">
            <button id="dc-orbit">Orbit View</button>
            <button id="dc-walk">First-Person View</button>
            <button id="dc-reset">Reset Camera</button>
        </div>

        <div id="dc-surface"></div>

        <div class="dc-information">
            <div>
                <small>CAMERA MODE</small>
                <strong id="dc-mode">Orbit</strong>
            </div>
            <div>
                <small>FRAME RATE</small>
                <strong id="dc-fps">--</strong>
            </div>
            <div>
                <small>DRAW CALLS</small>
                <strong id="dc-calls">--</strong>
            </div>
            <div>
                <small>RAID CONFIGURATION</small>
                <strong id="dc-raid">--</strong>
            </div>
        </div>

        <div id="dc-inspector">
            Click a disk in the central storage rack to inspect it.
        </div>

        <p class="dc-help">
            Orbit: drag to rotate, scroll to zoom.
            First-person: click the scene, use W A S D to move
            and drag to look around.
        </p>
    `;

    document.querySelector('.layout').after(panel);

    const recoveryFlow = createRecoveryFlow(panel);
    const historyView = createHistoryView(panel);

    const toggle = document.createElement('button');
    toggle.id = 'dc-toggle';
    toggle.textContent = 'Open Advanced 3D Data Centre';

    document.querySelector('.viewport-title').appendChild(toggle);

    let renderer = null;
    let currentArray = null;
    let syncScene = null;
    let start = null;
    let stop = null;

    const graphicsBenchmark = createGraphicsBenchmark(panel, {
        suspend: () => {
            stop?.();
            recoveryFlow.close();
            historyView.close();
        },
        resume: () => {
            if (!panel.hidden) start?.();
        }
    });

    toggle.onclick = () => {
        if (!panel.hidden) {
            panel.hidden = true;
            stop?.();
            recoveryFlow.close();
            historyView.close();
            graphicsBenchmark.close();

            toggle.textContent =
                'Open Advanced 3D Data Centre';

            return;
        }

        panel.hidden = false;

        try {
            if (!renderer) initialize();

            syncScene?.(currentArray);
            start?.();

            toggle.textContent = 'Close Advanced Data Centre';

            panel.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });
        } catch (error) {
            panel.querySelector('#dc-inspector').textContent =
                'Unable to initialize the 3D environment: ' +
                error.message;

            console.error(error);
        }
    };

    function initialize() {
        const surface = panel.querySelector('#dc-surface');

        const world = new THREE.Scene();

        world.background = new THREE.Color(0x08111f);
        world.fog = new THREE.Fog(0x08111f, 25, 65);

        const camera = new THREE.PerspectiveCamera(
            55, 1, 0.1, 100
        );

        renderer = new THREE.WebGLRenderer({
            antialias: true
        });

        renderer.setPixelRatio(
            Math.min(window.devicePixelRatio, 1.5)
        );

        renderer.localClippingEnabled = true;

        surface.appendChild(renderer.domElement);

        const canvas = renderer.domElement;
        canvas.tabIndex = 0;

        const orbit = new OrbitControls(camera, canvas);

        orbit.enableDamping = true;
        orbit.minDistance = 3;
        orbit.maxDistance = 35;
        orbit.maxPolarAngle = Math.PI / 2.05;

        function resetCamera() {
            camera.position.set(10, 8, 13);
            orbit.target.set(0, 1.8, -1);
            orbit.update();
        }

        resetCamera();

        world.add(
            new THREE.HemisphereLight(
                0xb7dbff, 0x182235, 2.1
            )
        );

        const directional = new THREE.DirectionalLight(
            0xffffff, 2.2
        );

        directional.position.set(5, 12, 6);

        world.add(directional);

        function box(parent, w, h, d, color, x, y, z) {
            const object = new THREE.Mesh(
                new THREE.BoxGeometry(w, h, d),
                new THREE.MeshStandardMaterial({
                    color,
                    metalness: 0.25,
                    roughness: 0.55
                })
            );

            object.position.set(x, y, z);

            parent.add(object);

            return object;
        }

        function makeLabel(text, x, y, z, width = 4) {
            const c = document.createElement('canvas');

            c.width = 512;
            c.height = 80;

            const ctx = c.getContext('2d');

            ctx.fillStyle = '#0f172a';
            ctx.fillRect(0, 0, 512, 80);

            ctx.fillStyle = '#7dd3fc';
            ctx.font = 'bold 32px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            ctx.fillText(text, 256, 40);

            const texture = new THREE.CanvasTexture(c);

            const sprite = new THREE.Sprite(
                new THREE.SpriteMaterial({
                    map: texture,
                    depthTest: false,
                    depthWrite: false
                })
            );

            sprite.position.set(x, y, z);
            sprite.scale.set(width, 0.62, 1);
            sprite.renderOrder = 10;

            world.add(sprite);
        }

        // Floor and room architecture

        box(
            world, 24, 0.18, 19,
            0x162235, 0, -0.12, 0
        );

        const grid = new THREE.GridHelper(
            24, 24, 0x3c647e, 0x24394e
        );

        grid.position.y = 0.01;

        world.add(grid);

        box(
            world, 24, 5, 0.2,
            0x253449, 0, 2.5, -9
        );

        box(
            world, 0.2, 5, 18,
            0x253449, -12, 2.5, 0
        );

        box(
            world, 0.2, 5, 18,
            0x253449, 12, 2.5, 0
        );

        const collisionBoxes = [];

        function createRack(x, z, active, name) {
            const rack = new THREE.Group();

            rack.position.set(x, 0, z);

            world.add(rack);

            box(
                rack, 5.4, 0.2, 2.2,
                0x334155, 0, 0.1, 0
            );

            box(
                rack, 5.4, 0.2, 2.2,
                0x334155, 0, 4.1, 0
            );

            box(
                rack, 0.2, 4, 2.2,
                0x334155, -2.6, 2.1, 0
            );

            box(
                rack, 0.2, 4, 2.2,
                0x334155, 2.6, 2.1, 0
            );

            box(
                rack, 5.2, 4, 0.15,
                0x101a29, 0, 2.1, -1
            );

            for (let i = 0; i < 4; i++) {
                const y = 0.55 + i * 0.95;

                box(
                    rack, 5.1, 0.09, 2,
                    0x64748b, 0, y, 0
                );

                if (!active) {
                    box(
                        rack, 4.8, 0.7, 1.7,
                        0x172b45, 0, y + 0.4, 0
                    );

                    for (let j = 0; j < 5; j++) {
                        const led = box(
                            rack, 0.13, 0.1, 0.08,
                            0x22c55e,
                            -1.7 + j * 0.7,
                            y + 0.4,
                            0.9
                        );

                        led.material.emissive.setHex(
                            0x22c55e
                        );

                        led.material.emissiveIntensity = 1;
                    }
                }
            }

            makeLabel(name, x, 4.65, z + 0.4);

            collisionBoxes.push({
                minX: x - 2.9,
                maxX: x + 2.9,
                minZ: z - 1.4,
                maxZ: z + 1.4
            });

            return rack;
        }

        // Only the central rack represents the live RAID array.
        // Other racks provide environmental context.

        createRack(-6.4, -4, false, 'SERVER RACK A');

        const activeRack = createRack(
            0, -4, true, 'LIVE RAID ARRAY'
        );

        createRack(6.4, -4, false, 'SERVER RACK B');

        box(
            activeRack, 4.8, 0.55, 1.7,
            0x183957, 0, 3.55, 0
        );

        box(
            activeRack, 2, 0.5, 1.5,
            0x166534, -1.2, 2.6, 0
        );

        box(
            activeRack, 2, 0.5, 1.5,
            0x1d4ed8, 1.2, 2.6, 0
        );

        makeLabel(
            'STORAGE CONTROLLER',
            0, 3.55, -2.9, 3.2
        );

        makeLabel(
            'CPU',
            -1.2, 2.6, -2.9, 1.3
        );

        makeLabel(
            'GPU',
            1.2, 2.6, -2.9, 1.3
        );

        // Reusable live disk hierarchy

        const diskGroup = new THREE.Group();

        activeRack.add(diskGroup);

        let diskMeshes = [];
        let diskLeds = [];
        let selectedDisk = -1;

        const diskInspection = createDiskInspector(panel);
        const blockVisualizer = createBlockVisualizer(panel);

        const outline = new THREE.BoxHelper(
            new THREE.Object3D(),
            0x38bdf8
        );

        outline.visible = false;

        world.add(outline);

        function rebuildDisks(count) {
            outline.visible = false;
            selectedDisk = -1;
            diskInspection.clear();

            for (const child of [...diskGroup.children]) {
                diskGroup.remove(child);

                child.traverse(object => {
                    object.geometry?.dispose();
                    object.material?.dispose();
                });
            }

            diskMeshes = [];
            diskLeds = [];

            for (let i = 0; i < count; i++) {
                const x = (i - (count - 1) / 2) * 1.15;

                const disk = box(
                    diskGroup,
                    1.03, 0.77, 1.65,
                    0x1e3a5f,
                    x, 1.05, 0.08
                );

                disk.userData.diskIndex = i;

                diskMeshes.push(disk);

                const led = box(
                    diskGroup,
                    0.14, 0.12, 0.06,
                    0x22c55e,
                    x + 0.32, 1.25, 0.94
                );

                led.userData.diskIndex = i;
                diskLeds.push(led);
            }

            world.updateMatrixWorld(true);
        }

        function inspectDisk(index) {
            if (!currentArray) return;

            const disk = currentArray.disks[index];

            selectedDisk = index;
            diskInspection.setDisk(currentArray, index);
            blockVisualizer.selectDisk(index);

            const status = disk === null
                ? 'FAILED'
                : 'OPERATIONAL';

            const values = disk === null
                ? 'Unavailable'
                : Array.from(disk.slice(0, 4)).join(', ');

            panel.querySelector('#dc-inspector').textContent =
                `Disk ${index + 1} | ${status} | ` +
                `RAID ${currentArray.level} | ` +
                `${currentArray.stripeCount.toLocaleString()} ` +
                `blocks | First four values: ${values}`;

            outline.setFromObject(diskMeshes[index]);

            outline.visible = true;
        }

        syncScene = array => {
            if (!array) return;

            blockVisualizer.update(array);

            if (diskMeshes.length !== array.disks.length) {
                rebuildDisks(array.disks.length);
            }

            array.disks.forEach((disk, i) => {
                const failed = disk === null;

                diskMeshes[i].material.color.setHex(
                    failed ? 0x7f1d1d : 0x1e3a5f
                );

                const ledColor = failed
                    ? 0xef4444
                    : 0x22c55e;

                diskLeds[i].material.color.setHex(ledColor);

                diskLeds[i].material.emissive.setHex(
                    ledColor
                );

                diskLeds[i].material.emissiveIntensity = 1.5;
            });

            panel.querySelector('#dc-raid').textContent =
                `RAID ${array.level}`;

            if (
                selectedDisk >= 0 &&
                selectedDisk < array.disks.length
            ) {
                inspectDisk(selectedDisk);
            }
        };

        // Raycasting for object selection

        const raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();

        function selectObject(event) {
            const bounds = canvas.getBoundingClientRect();

            pointer.x =
                ((event.clientX - bounds.left) /
                    bounds.width) * 2 - 1;

            pointer.y =
                -((event.clientY - bounds.top) /
                    bounds.height) * 2 + 1;

            raycaster.setFromCamera(pointer, camera);

            const hits = raycaster.intersectObjects([
                ...diskMeshes,
                ...diskLeds
            ]);

            if (hits.length > 0) {
                inspectDisk(
                    hits[0].object.userData.diskIndex
                );
            }
        }

        // First-person navigation

        let mode = 'orbit';
        let yaw = 0;
        let pitch = 0;
        let dragging = false;
        let downX = 0;
        let downY = 0;
        let lastX = 0;
        let lastY = 0;

        const keys = new Set();

        function setMode(next) {
            mode = next;

            orbit.enabled = next === 'orbit';

            keys.clear();

            if (next === 'walk') {
                camera.position.set(0, 1.7, 4);
                yaw = 0;
                pitch = 0;
                camera.rotation.set(0, 0, 0, 'YXZ');

                canvas.focus();
            } else {
                resetCamera();
            }

            panel.querySelector('#dc-mode').textContent =
                next === 'walk'
                    ? 'First-person'
                    : 'Orbit';
        }

        panel.querySelector('#dc-orbit').onclick =
            () => setMode('orbit');

        panel.querySelector('#dc-walk').onclick =
            () => setMode('walk');

        panel.querySelector('#dc-reset').onclick =
            () => setMode(mode);

        canvas.addEventListener('keydown', event => {
            if (mode !== 'walk') return;

            const key = event.key.toLowerCase();

            if (['w', 'a', 's', 'd'].includes(key)) {
                event.preventDefault();
                keys.add(key);
            }
        });

        canvas.addEventListener('keyup', event => {
            keys.delete(event.key.toLowerCase());
        });

        canvas.addEventListener('blur', () => {
            keys.clear();
            dragging = false;
        });

        canvas.addEventListener('pointerdown', event => {
            canvas.focus();

            downX = lastX = event.clientX;
            downY = lastY = event.clientY;

            dragging = true;

            if (mode === 'walk') {
                canvas.setPointerCapture(event.pointerId);
            }
        });

        canvas.addEventListener('pointermove', event => {
            if (mode !== 'walk' || !dragging) return;

            yaw -= (event.clientX - lastX) * 0.003;

            pitch -= (event.clientY - lastY) * 0.003;

            pitch = THREE.MathUtils.clamp(
                pitch, -1.35, 1.35
            );

            camera.rotation.set(
                pitch, yaw, 0, 'YXZ'
            );

            lastX = event.clientX;
            lastY = event.clientY;
        });

        canvas.addEventListener('pointerup', event => {
            dragging = false;

            if (
                Math.hypot(
                    event.clientX - downX,
                    event.clientY - downY
                ) < 5
            ) {
                selectObject(event);
            }
        });

        canvas.addEventListener('pointercancel', () => {
            dragging = false;
            keys.clear();
        });

        function canMove(x, z) {
            if (
                Math.abs(x) > 11.4 ||
                z < -8.4 ||
                z > 8.4
            ) {
                return false;
            }

            return !collisionBoxes.some(b =>
                x > b.minX &&
                x < b.maxX &&
                z > b.minZ &&
                z < b.maxZ
            );
        }

        function move(dt) {
            let forward = 0;
            let sideways = 0;

            if (keys.has('w')) forward++;
            if (keys.has('s')) forward--;
            if (keys.has('d')) sideways++;
            if (keys.has('a')) sideways--;

            const length = Math.hypot(
                forward, sideways
            );

            if (length === 0) return;

            forward /= length;
            sideways /= length;

            const speed = 4;

            const dx = (
                -Math.sin(yaw) * forward +
                 Math.cos(yaw) * sideways
            ) * speed * dt;

            const dz = (
                -Math.cos(yaw) * forward -
                 Math.sin(yaw) * sideways
            ) * speed * dt;

            const x = camera.position.x;
            const z = camera.position.z;

            if (canMove(x + dx, z)) {
                camera.position.x += dx;
            }

            if (canMove(
                camera.position.x, z + dz
            )) {
                camera.position.z += dz;
            }
        }

        // Responsive viewport

        function resize() {
            const width = surface.clientWidth;
            const height = surface.clientHeight;

            if (!width || !height) return;

            renderer.setSize(width, height);

            camera.aspect = width / height;
            camera.updateProjectionMatrix();
        }

        new ResizeObserver(resize).observe(surface);

        // Real graphics performance monitoring

        let running = false;
        let dcFrameHandle = null;
        let lastTime = 0;
        let sampleTime = 0;
        let frames = 0;

        function animate(now) {
            dcFrameHandle = null;
            if (!running) return;

            const dt = lastTime
                ? Math.min((now - lastTime) / 1000, 0.05)
                : 0;

            lastTime = now;

            if (mode === 'walk') {
                move(dt);
            } else {
                orbit.update();
            }

            renderer.render(world, camera);

            frames++;

            if (now - sampleTime >= 1000) {
                const elapsed = now - sampleTime;

                const fps = Math.round(
                    frames * 1000 / elapsed
                );

                panel.querySelector('#dc-fps').textContent =
                    fps + ' FPS';

                panel.querySelector('#dc-calls').textContent =
                    renderer.info.render.calls;

                frames = 0;
                sampleTime = now;
            }

            dcFrameHandle = requestAnimationFrame(animate);
        }

        start = () => {
            if (running) return;

            running = true;
            lastTime = 0;
            frames = 0;
            sampleTime = performance.now();

            resize();

            dcFrameHandle = requestAnimationFrame(animate);
        };

        stop = () => {
            running = false;
            if (dcFrameHandle !== null) {
                cancelAnimationFrame(dcFrameHandle);
                dcFrameHandle = null;
            }
            keys.clear();
            diskInspection.close();
            blockVisualizer.close();
        };

        resize();
    }

    return {
        update(array) {
            currentArray = array;
            recoveryFlow.update(array);
            historyView.update(array);
            syncScene?.(array);
        }
    };
}
