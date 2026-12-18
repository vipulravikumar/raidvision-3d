import * as THREE from 'three';
import { createHardwareDiagnostics } from './hardware-diagnostics.js';

import {
    OrbitControls
} from 'three/addons/controls/OrbitControls.js';

import {
    createAssemblyState,
    assemblyAction,
    assemblyReady,
    assemblyInstruction
} from './hardware-assembly-model.js';

export function createHardwareAssembly(parent) {

    const openButton = document.createElement('button');

    openButton.textContent = 'Explore Server Installation';

    parent.querySelector('.di-toolbar')
        .appendChild(openButton);

    const root = document.createElement('section');

    root.className = 'ha-panel';
    root.hidden = true;

    root.innerHTML = `
        <div class="ha-heading">
            <h2>Interactive Server Hardware Laboratory</h2>
            <button id="ha-close">Close Laboratory</button>
        </div>

        <p class="ha-note">
            Install the selected virtual drive into a
            representative SATA hot-swap server.
        </p>

        <div class="ha-toolbar">
            <button id="ha-overview">Server Overview</button>
            <button id="ha-front">Front Bay View</button>
            <button id="ha-rear">Rear Connections</button>
            <button id="ha-connector">Connector Close-up</button>
            <button id="ha-cover">Show Chassis Cover</button>
        </div>

        <div id="ha-surface"></div>

        <h3>Guided Assembly Controls</h3>

        <div id="ha-instruction"></div>

        <div class="ha-toolbar">
            <button id="ha-mount">1. Mount Drive</button>
            <button id="ha-lock">3. Lock Carrier</button>
            <button id="ha-data">4. Enable Data Link</button>
            <button id="ha-power">5. Enable Power Link</button>
            <button id="ha-test">6. Test Connections</button>
            <button id="ha-reset">Reset Assembly</button>
        </div>

        <label class="ha-slider">
            2. Slide drive into server bay:
            <input id="ha-insertion" type="range"
                min="0" max="100" step="1" value="0">
            <strong id="ha-percent">0%</strong>
        </label>

        <div class="ha-stats">
            <div>
                <small>DRIVE MOUNT</small>
                <strong id="ha-mounted">--</strong>
            </div>
            <div>
                <small>CARRIER LOCK</small>
                <strong id="ha-locked">--</strong>
            </div>
            <div>
                <small>CONFIGURED DATA LINK</small>
                <strong id="ha-data-status">--</strong>
            </div>
            <div>
                <small>CONFIGURED POWER LINK</small>
                <strong id="ha-power-status">--</strong>
            </div>
        </div>

        <div id="ha-result"></div>
        <div id="ha-live"></div>

        <h3>Hardware Component Inspector</h3>

        <select id="ha-components"></select>

        <div id="ha-description">
            Click a hardware component to inspect it.
        </div>

        <div class="ha-legend">
            <span style="color:#60a5fa">Blue: Data path</span>
            <span style="color:#fbbf24">Yellow: Power path</span>
            <span style="color:#4ade80">Green: Connected</span>
        </div>

        <p class="ha-note">
            The installation model is educational.
            Assembly and link controls do not modify the
            live RAID array. Data and power paths are
            schematic representations, not circuit simulations.
        </p>
    `;

    parent.appendChild(root);

    const $ = id => root.querySelector(id);

    let state = createAssemblyState();
    let diagnostics = null;

    let liveArray = null;
    let diskIndex = 0;

    let renderer = null;
    let scene = null;
    let camera = null;
    let controls = null;

    let frame = null;
    let previousTime = 0;
    let animationTime = 0;

    let tray = null;
    let drive = null;
    let latch = null;
    let cover = null;

    let selectedOutline = null;

    let dataRoutes = null;
    let powerRoutes = null;

    let dataCurve = null;
    let powerCurve = null;
    let hostCurve = null;

    let dataParticles = [];
    let powerParticles = [];
    let hostParticles = [];

    let slots = [];
    let fans = [];

    let mountedProgress = 0;
    let insertionProgress = 0;
    let lockingProgress = 0;

    const parts = [];

    const bayX = [-4.5, -1.5, 1.5, 4.5];

    const controllerPosition =
        new THREE.Vector3(-4, 0.95, -2.6);

    const cpuPosition =
        new THREE.Vector3(-0.6, 0.95, -3.3);

    const psuPosition =
        new THREE.Vector3(4.45, 0.95, -3.4);

    const dataColor = 0x38bdf8;
    const powerColor = 0xfbbf24;

    function material(color, metalness = 0.3) {

        return new THREE.MeshStandardMaterial({
            color,
            metalness,
            roughness: 0.48
        });
    }

    function box(parent, w, h, d, color, x, y, z) {

        const object = new THREE.Mesh(
            new THREE.BoxGeometry(w, h, d),
            material(color)
        );

        object.position.set(x, y, z);

        parent.add(object);

        return object;
    }

    function cylinder(
        parent, radius, height, color, x, y, z
    ) {

        const object = new THREE.Mesh(
            new THREE.CylinderGeometry(
                radius, radius, height, 32
            ),
            material(color, 0.55)
        );

        object.position.set(x, y, z);

        parent.add(object);

        return object;
    }

    function label(parent, text, x, y, z, width = 2.2) {

        const canvas = document.createElement('canvas');

        canvas.width = 512;
        canvas.height = 96;

        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#101827';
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

        sprite.position.set(x, y, z);
        sprite.scale.set(width, width * 0.1875, 1);

        parent.add(sprite);

        return sprite;
    }

    function register(object, name, description) {

        object.userData.hardwarePart = parts.length;

        parts.push({
            object, name, description
        });

        return object;
    }

    function makeConnector(
        parent, x, y, z, count, width, color
    ) {

        const group = new THREE.Group();

        group.position.set(x, y, z);

        parent.add(group);

        box(
            group,
            width, 0.18, 0.22,
            0x121926, 0, 0, 0
        );

        const pitch = width / (count + 1);

        for (let pin = 0; pin < count; pin++) {

            box(
                group,
                pitch * 0.55, 0.025, 0.13,
                color,
                -width / 2 + pitch * (pin + 1),
                0.102, 0
            );
        }

        return group;
    }

    function initialize() {

        scene = new THREE.Scene();

        scene.background = new THREE.Color(0x08111f);

        camera = new THREE.PerspectiveCamera(
            45, 1, 0.05, 120
        );

        renderer = new THREE.WebGLRenderer({
            antialias: true
        });

        renderer.setPixelRatio(
            Math.min(window.devicePixelRatio, 1.5)
        );

        $('#ha-surface').appendChild(renderer.domElement);

        controls = new OrbitControls(
            camera, renderer.domElement
        );

        controls.enableDamping = true;

        controls.minDistance = 1.1;
        controls.maxDistance = 45;

        scene.add(
            new THREE.HemisphereLight(
                0xc7e5ff, 0x172033, 2
            )
        );

        const light = new THREE.DirectionalLight(
            0xffffff, 2.5
        );

        light.position.set(8, 12, 8);

        scene.add(light);

        const grid = new THREE.GridHelper(
            30, 30, 0x355773, 0x213548
        );

        grid.position.y = -0.35;

        scene.add(grid);

        // Server chassis and removable top cover.

        const chassis = new THREE.Group();

        scene.add(chassis);

        box(
            chassis, 12.4, 0.18, 10.8,
            0x64748b, 0, 0, -1
        );

        for (const x of [-6.1, 6.1]) {

            box(
                chassis, 0.18, 1.6, 10.8,
                0x475569, x, 0.85, -1
            );
        }

        box(
            chassis, 12.2, 1.6, 0.18,
            0x475569, 0, 0.85, -6.3
        );

        register(
            chassis,
            'Server chassis',
            'Holds the drive bays, motherboard, cooling, ' +
            'power supply and storage hardware in one enclosure.'
        );

        cover = box(
            scene, 12.4, 0.12, 10.8,
            0x94a3b8, 0, 1.95, -1
        );

        cover.material.transparent = true;
        cover.material.opacity = 0.25;
        cover.material.depthWrite = false;

        cover.visible = false;

        // Motherboard.

        const motherboard = box(
            scene, 8.2, 0.12, 5.3,
            0x14532d, -1.45, 0.22, -3.1
        );

        register(
            motherboard,
            'Motherboard',
            'Connects the host processor, memory and storage ' +
            'controller through electrical interfaces.'
        );

        // CPU and illustrative heat sink.

        const cpu = new THREE.Group();

        cpu.position.copy(cpuPosition);

        scene.add(cpu);

        box(
            cpu, 1.55, 0.16, 1.55,
            0x94a3b8, 0, -0.35, 0
        );

        for (let i = 0; i < 9; i++) {

            box(
                cpu, 0.1, 0.6, 1.5,
                0x9ca3af,
                -0.65 + i * 0.16,
                0, 0
            );
        }

        register(
            cpu,
            'CPU and heat sink',
            'The host CPU executes programs. In our RAID ' +
            'simulator it can perform sequential XOR recovery.'
        );

        label(cpu, 'CPU', 0, 0.85, 0, 1.6);

        // RAM modules.

        const ram = new THREE.Group();

        ram.position.set(1.6, 0.45, -3.1);

        scene.add(ram);

        for (let i = 0; i < 4; i++) {

            box(
                ram, 0.13, 0.8, 2.1,
                0x15803d, i * 0.25, 0.4, 0
            );

            for (let j = 0; j < 5; j++) {

                box(
                    ram, 0.08, 0.26, 0.3,
                    0x111827,
                    i * 0.25 + 0.09,
                    0.5,
                    -0.78 + j * 0.38
                );
            }
        }

        register(
            ram,
            'System memory (RAM)',
            'Temporary working memory used by the CPU and ' +
            'software. It is separate from persistent disk storage.'
        );

        label(ram, 'RAM', 0.35, 1.25, 0, 1.6);

        // Illustrative PCIe storage controller.

        const controller = new THREE.Group();

        controller.position.copy(controllerPosition);

        scene.add(controller);

        box(
            controller, 2.15, 0.12, 2.1,
            0x166534, 0, -0.45, 0
        );

        box(
            controller, 1.05, 0.3, 1.05,
            0x172554, 0, -0.2, 0
        );

        for (let i = 0; i < 12; i++) {

            box(
                controller, 0.1, 0.025, 0.2,
                0xd4af37,
                -0.85 + i * 0.15,
                -0.37, 0.9
            );
        }

        register(
            controller,
            'Storage controller / HBA',
            'Provides the host interface to the drives through ' +
            'the backplane. This is an illustrative PCIe ' +
            'controller; our software RAID logic is separate.'
        );

        label(
            controller,
            'CONTROLLER', 0, 0.65, 0, 2.7
        );

        // Server power supply.

        const psu = new THREE.Group();

        psu.position.copy(psuPosition);

        scene.add(psu);

        box(
            psu, 2.5, 1.35, 4.3,
            0x64748b, 0, -0.1, 0
        );

        for (let i = 0; i < 7; i++) {

            box(
                psu, 1.8, 0.035, 0.1,
                0x1e293b,
                0, 0.59,
                -1.5 + i * 0.5
            );
        }

        register(
            psu,
            'Power supply unit (PSU)',
            'Supplies regulated electrical power to the server. ' +
            'A power distribution path supplies the drive backplane.'
        );

        label(psu, 'POWER SUPPLY', 0, 0.95, 0, 2.5);

        // Cooling fans with animated blades.

        for (let i = 0; i < 3; i++) {

            const fan = new THREE.Group();

            fan.position.set(
                -2.8 + i * 2.5, 0.9, -0.8
            );

            scene.add(fan);

            const frameMesh = box(
                fan, 1.45, 1.45, 0.18,
                0x1e293b, 0, 0, 0
            );

            const blades = new THREE.Group();

            blades.position.z = 0.13;

            fan.add(blades);

            const hub = cylinder(
                blades, 0.16, 0.15,
                0x64748b, 0, 0, 0
            );

            hub.rotation.x = Math.PI / 2;

            for (let j = 0; j < 6; j++) {

                const arm = new THREE.Group();

                arm.rotation.z = j * Math.PI / 3;

                blades.add(arm);

                const blade = box(
                    arm, 0.2, 0.44, 0.08,
                    0x94a3b8, 0.08, 0.31, 0
                );

                blade.rotation.z = 0.5;
            }

            fans.push(blades);

            register(
                fan,
                `Cooling fan ${i + 1}`,
                'Moves air through the server to remove heat. ' +
                'Fan rotation here is illustrative, not measured.'
            );
        }

        // Backplane behind the drive bays.

        const backplane = box(
            scene, 11.9, 1.1, 0.15,
            0x15803d, 0, 0.9, 0.2
        );

        register(
            backplane,
            'SATA drive backplane',
            'The rear circuit board mates with the drive ' +
            'connectors when the carrier reaches the end of ' +
            'the bay. It provides data and power connectivity.'
        );

        label(
            scene, 'DRIVE BACKPLANE',
            0, 1.85, 0.2, 3.5
        );

        // Four physical drive bays.

        for (let i = 0; i < 4; i++) {

            const x = bayX[i];

            const bay = new THREE.Group();

            bay.position.x = x;

            scene.add(bay);

            for (const side of [-1, 1]) {

                box(
                    bay, 0.12, 0.65, 3.9,
                    0x64748b,
                    side * 1.36, 0.45, 2.25
                );
            }

            box(
                bay, 2.6, 0.08, 3.9,
                0x334155, 0, 0.23, 2.25
            );

            const socketData = makeConnector(
                bay, -0.58, 0.78, 0.36,
                7, 0.58, dataColor
            );

            register(
                socketData,
                `Bay ${i + 1}: SATA data socket`,
                'The seven-contact SATA signal section ' +
                'connects the drive to the storage interface.'
            );

            const socketPower = makeConnector(
                bay, 0.42, 0.78, 0.36,
                15, 1.06, powerColor
            );

            register(
                socketPower,
                `Bay ${i + 1}: SATA power socket`,
                'The fifteen-contact SATA power section ' +
                'supplies the drive through the backplane.'
            );

            const occupied = box(
                bay, 2.3, 0.58, 3.3,
                0x475569, 0, 0.65, 2.25
            );

            const face = box(
                bay, 2.4, 0.65, 0.15,
                0x334155, 0, 0.65, 4
            );

            const led = box(
                bay, 0.14, 0.14, 0.06,
                0x22c55e, 0.95, 0.75, 4.1
            );

            register(
                bay,
                `Server drive bay ${i + 1}`,
                'A carrier slides along guide rails until its ' +
                'drive connectors mate with the backplane.'
            );

            label(
                bay, `BAY ${i + 1}`,
                0, 1.45, 4.1, 1.7
            );

            slots.push({
                occupied, face, led
            });
        }

        // Movable drive carrier.

        tray = new THREE.Group();

        scene.add(tray);

        const carrier = new THREE.Group();

        tray.add(carrier);

        box(
            carrier, 2.55, 0.12, 3.8,
            0x64748b, 0, 0.37, 0
        );

        for (const side of [-1, 1]) {

            box(
                carrier, 0.12, 0.42, 3.8,
                0x94a3b8,
                side * 1.2, 0.55, 0
            );

            for (const z of [-0.95, 0.95]) {

                const screw = cylinder(
                    carrier, 0.075, 0.1,
                    0xd4af37,
                    side * 1.27, 0.65, z
                );

                screw.rotation.z = Math.PI / 2;
            }
        }

        register(
            carrier,
            'Removable drive carrier',
            'Supports and aligns the disk inside the server bay. ' +
            'The mounting points secure the disk in the tray.'
        );

        // Locking handle, hinged at the left front.

        latch = new THREE.Group();

        latch.position.set(-1.15, 0.65, 1.9);

        tray.add(latch);

        box(
            latch, 2.3, 0.38, 0.15,
            0x1d4ed8, 1.15, 0, 0
        );

        box(
            latch, 0.35, 0.22, 0.2,
            0x94a3b8, 2.1, 0, 0.1
        );

        register(
            latch,
            'Hinged locking handle',
            'Secures the installed carrier. This simulation ' +
            'permits locking only after full insertion.'
        );

        // Drive body and underside circuit board.

        drive = new THREE.Group();

        tray.add(drive);

        const body = box(
            drive, 2.15, 0.52, 3.4,
            0x94a3b8, 0, 0.69, 0
        );

        register(
            body,
            'Selected SATA hard drive',
            'Persistent magnetic storage device. Its status ' +
            'is linked to the selected logical RAID disk.'
        );

        const pcb = box(
            drive, 2.03, 0.07, 1.65,
            0x166534, 0, 0.405, -0.7
        );

        register(
            pcb,
            'Drive electronics board',
            'Contains drive control electronics and the host ' +
            'interface. The internal HDD assembly is explained ' +
            'in the exploded hardware inspection.'
        );

        for (let i = 0; i < 4; i++) {

            const screw = cylinder(
                drive, 0.07, 0.035,
                0x475569,
                i % 2 ? 0.88 : -0.88,
                0.965,
                i < 2 ? -1.25 : 1.25
            );
        }

        const driveData = makeConnector(
            drive, -0.58, 0.78, -1.8,
            7, 0.58, dataColor
        );

        register(
            driveData,
            'Drive SATA data connector',
            'Seven contacts provide the SATA signal connection. ' +
            'This plugs into the matching backplane socket.'
        );

        const drivePower = makeConnector(
            drive, 0.42, 0.78, -1.8,
            15, 1.06, powerColor
        );

        register(
            drivePower,
            'Drive SATA power connector',
            'Fifteen contacts form the SATA power section. ' +
            'The contacts are schematic and not to scale.'
        );

        label(
            drive, 'SELECTED HDD',
            0, 1.25, 0, 2.2
        );

        dataRoutes = new THREE.Group();
        powerRoutes = new THREE.Group();

        scene.add(dataRoutes, powerRoutes);

        // Populate the component inspector.

        for (let i = 0; i < parts.length; i++) {

            const option = document.createElement('option');

            option.value = i;
            option.textContent = parts[i].name;

            $('#ha-components').appendChild(option);
        }

        $('#ha-components').onchange = event => {

            inspectPart(Number(event.target.value));
        };

        installPicking();

        new ResizeObserver(resize)
            .observe($('#ha-surface'));

        synchronizeBay();
        buildConnectionPaths();

        cameraView('overview');

        resize();
    }

    function inspectPart(index) {

        const part = parts[index];

        if (!part) return;

        $('#ha-components').value = String(index);

        $('#ha-description').textContent =
            part.name + ': ' + part.description;

        if (selectedOutline) {

            scene.remove(selectedOutline);

            selectedOutline.geometry.dispose();
            selectedOutline.material.dispose();
        }

        selectedOutline = new THREE.BoxHelper(
            part.object, 0x38bdf8
        );

        selectedOutline.material.depthTest = false;

        scene.add(selectedOutline);
    }

    function installPicking() {

        const canvas = renderer.domElement;

        const raycaster = new THREE.Raycaster();

        const pointer = new THREE.Vector2();

        let startX = 0;
        let startY = 0;

        canvas.addEventListener('pointerdown', event => {

            startX = event.clientX;
            startY = event.clientY;
        });

        canvas.addEventListener('pointerup', event => {

            if (event.button !== 0) return;

            if (
                Math.hypot(
                    event.clientX - startX,
                    event.clientY - startY
                ) > 5
            ) return;

            const bounds = canvas.getBoundingClientRect();

            pointer.x =
                (event.clientX - bounds.left)
                / bounds.width * 2 - 1;

            pointer.y =
                -(event.clientY - bounds.top)
                / bounds.height * 2 + 1;

            raycaster.setFromCamera(pointer, camera);

            const hits = raycaster.intersectObjects(
                scene.children, true
            );

            for (const hit of hits) {

                let object = hit.object;

                let visible = true;

                for (let p = object; p; p = p.parent) {

                    if (!p.visible) visible = false;
                }

                if (!visible || !object.isMesh) continue;

                while (object && object !== scene) {

                    if (
                        Number.isInteger(
                            object.userData.hardwarePart
                        )
                    ) {

                        inspectPart(
                            object.userData.hardwarePart
                        );

                        return;
                    }

                    object = object.parent;
                }
            }
        });
    }

    function clearGroup(group) {

        for (const child of [...group.children]) {

            group.remove(child);

            child.geometry?.dispose();
            child.material?.dispose();
        }
    }

    function makePath(group, points, color) {

        const curve = new THREE.CatmullRomCurve3(
            points.map(p => new THREE.Vector3(...p))
        );

        const cable = new THREE.Mesh(

            new THREE.TubeGeometry(
                curve, 64, 0.045, 6, false
            ),

            material(color, 0.1)
        );

        group.add(cable);

        const particles = [];

        for (let i = 0; i < 8; i++) {

            const particle = new THREE.Mesh(
                new THREE.SphereGeometry(0.085, 10, 8),
                new THREE.MeshBasicMaterial({ color })
            );

            group.add(particle);

            particles.push(particle);
        }

        return { curve, particles };
    }

    function buildConnectionPaths() {

        if (!renderer) return;

        clearGroup(dataRoutes);
        clearGroup(powerRoutes);

        const x = bayX[diskIndex];

        const data = makePath(
            dataRoutes,
            [
                [x - 0.58, 0.78, 0.07],
                [x - 0.58, 1.15, -0.45],
                [-4.0, 1.65, -1.6],
                [-4.0, 0.95, -2.6]
            ],
            dataColor
        );

        dataCurve = data.curve;
        dataParticles = data.particles;

        const host = makePath(
            dataRoutes,
            [
                [-4, 0.95, -2.6],
                [-3.2, 0.35, -3.5],
                [-1.7, 0.35, -3.6],
                [-0.6, 0.95, -3.3]
            ],
            dataColor
        );

        hostCurve = host.curve;
        hostParticles = host.particles;

        const power = makePath(
            powerRoutes,
            [
                [4.45, 0.95, -3.4],
                [5.25, 1.4, -1.5],
                [x + 0.42, 1.35, -0.45],
                [x + 0.42, 0.78, 0.07]
            ],
            powerColor
        );

        powerCurve = power.curve;
        powerParticles = power.particles;
    }

    function synchronizeBay() {

        if (!renderer) return;

        tray.position.x = bayX[diskIndex];

        slots.forEach((slot, index) => {

            const exists =
                liveArray &&
                index < liveArray.disks.length;

            const occupied =
                exists && index !== diskIndex;

            slot.occupied.visible = occupied;
            slot.face.visible = occupied;
            slot.led.visible = occupied;

            const failed =
                exists && liveArray.disks[index] === null;

            slot.occupied.material.color.setHex(
                failed ? 0x7f1d1d : 0x475569
            );

            slot.led.material.color.setHex(
                failed ? 0xef4444 : 0x22c55e
            );
        });
    }

    function applyAction(action, value) {

        state = assemblyAction(state, action, value);

        $('#ha-result').textContent = '';

        updateUI();
    }

    function updateUI() {

        diagnostics?.refresh();

        $('#ha-instruction').textContent =
            assemblyInstruction(state);

        $('#ha-insertion').value = state.insertion;

        $('#ha-percent').textContent =
            state.insertion + '%';

        $('#ha-mount').disabled = state.mounted;

        $('#ha-insertion').disabled =
            !state.mounted || state.locked;

        $('#ha-lock').disabled =
            !state.mounted || state.insertion !== 100;

        $('#ha-lock').textContent =
            state.locked
                ? 'Unlock Carrier'
                : '3. Lock Carrier';

        $('#ha-data').disabled = !state.locked;

        $('#ha-power').disabled = !state.locked;

        $('#ha-data').textContent =
            state.dataConnected
                ? 'Disable Data Link'
                : '4. Enable Data Link';

        $('#ha-power').textContent =
            state.powerConnected
                ? 'Disable Power Link'
                : '5. Enable Power Link';

        setStatus(
            '#ha-mounted',
            state.mounted, 'Mounted', 'Not mounted'
        );

        setStatus(
            '#ha-locked',
            state.locked, 'Locked', 'Unlocked'
        );

        setStatus(
            '#ha-data-status',
            state.dataConnected, 'Connected', 'Disconnected'
        );

        setStatus(
            '#ha-power-status',
            state.powerConnected, 'Connected', 'Disconnected'
        );

        if (dataRoutes) {

            const links = diagnostics?.getLinks();

            dataRoutes.visible = links
                ? links.data : state.dataConnected;

            powerRoutes.visible = links
                ? links.power : state.powerConnected;
        }

        if (liveArray) {

            const failed =
                liveArray.disks[diskIndex] === null;

            $('#ha-live').textContent =
                `Live RAID ${liveArray.level} | ` +
                `Disk ${diskIndex + 1} | ` +
                `${failed ? 'FAILED' : 'HEALTHY'} | ` +
                `${liveArray.stripeCount.toLocaleString()} blocks. ` +
                `Assembly controls do not change this state.`;
        }
    }

    function setStatus(id, active, yes, no) {

        const element = $(id);

        element.textContent = active ? yes : no;

        element.style.color = active
            ? '#4ade80'
            : '#fbbf24';
    }

    function testConnections() {

        const ready = assemblyReady(state);
        const links = diagnostics?.getLinks();
        const operationalReady = ready &&
            (!links || (links.data && links.power));

        const result = $('#ha-result');

        const missing = [];

        if (!state.mounted) missing.push('mount the drive');

        if (state.insertion !== 100) {
            missing.push('fully insert the carrier');
        }

        if (!state.locked) missing.push('lock the carrier');

        if (!state.dataConnected) {
            missing.push('enable the data link');
        }

        if (!state.powerConnected) {
            missing.push('enable the power link');
        }

        result.textContent = operationalReady

            ? 'PASS: Mechanical installation and operational links are complete. ' +
              'Run hardware diagnostics to verify internal components.'

            : ready
                ? 'FAIL: Configured links exist, but an operational connection is unavailable.'
                : 'INCOMPLETE: ' + missing.join('; ') + '.';

        result.style.color = operationalReady
            ? '#4ade80'
            : '#f87171';
    }

    function cameraView(view) {

        if (!camera) return;

        const x = bayX[diskIndex];

        if (view === 'front') {

            camera.position.set(x + 2.5, 4.1, 13);

            controls.target.set(x, 0.8, 5);

        } else if (view === 'rear') {

            camera.position.set(11, 9, -10);

            controls.target.set(0, 0.5, -2);

        } else if (view === 'connector') {

            camera.position.set(x + 2.2, 3.5, 3.6);

            controls.target.set(x, 0.8, 0.35);

        } else {

            camera.position.set(14, 15, 19);

            controls.target.set(0, 0.5, 1);
        }

        controls.update();
    }

    function resize() {

        if (!renderer || root.hidden) return;

        const surface = $('#ha-surface');

        const w = surface.clientWidth;
        const h = surface.clientHeight;

        if (!w || !h) return;

        renderer.setSize(w, h);

        camera.aspect = w / h;

        camera.updateProjectionMatrix();
    }

    function animateParticles(curve, particles, time) {

        if (!curve) return;

        particles.forEach((particle, i) => {

            const t = (
                time * 0.45 + i / particles.length
            ) % 1;

            curve.getPoint(t, particle.position);
        });
    }

    function animate(now) {

        frame = null;

        if (root.hidden || parent.hidden) return;

        const dt = previousTime

            ? Math.min(
                (now - previousTime) / 1000, 0.05
            )

            : 0.016;

        previousTime = now;

        animationTime += dt;

        const smoothing = 1 - Math.exp(-8 * dt);

        mountedProgress = THREE.MathUtils.lerp(
            mountedProgress,
            state.mounted ? 1 : 0,
            smoothing
        );

        insertionProgress = THREE.MathUtils.lerp(
            insertionProgress,
            state.insertion / 100,
            smoothing
        );

        lockingProgress = THREE.MathUtils.lerp(
            lockingProgress,
            state.locked ? 1 : 0,
            smoothing
        );

        // Drive descends onto the carrier.

        drive.position.y =
            2.3 * (1 - mountedProgress);

        // Carrier travels along the guide rails.

        tray.position.z =
            THREE.MathUtils.lerp(
                7.9, 2.25, insertionProgress
            );

        // Hinged handle closes after insertion.

        latch.rotation.y =
            -(1 - lockingProgress) * 1.2;

        fans.forEach(fan => {

            fan.rotation.z += dt * 5;
        });

        if (dataRoutes.visible) {

            animateParticles(
                dataCurve, dataParticles, animationTime
            );

            animateParticles(
                hostCurve, hostParticles, animationTime
            );
        }

        if (powerRoutes.visible) {

            animateParticles(
                powerCurve, powerParticles, animationTime
            );
        }

        controls.update();

        scene.updateMatrixWorld(true);

        selectedOutline?.update();

        renderer.render(scene, camera);

        frame = requestAnimationFrame(animate);
    }

    function open() {

        root.hidden = false;

        try {

            if (!renderer) initialize();

            resize();

            updateUI();

            previousTime = 0;

            if (frame === null) {

                frame = requestAnimationFrame(animate);
            }

            root.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });

        } catch (error) {

            $('#ha-result').textContent =
                'Hardware laboratory error: ' +
                error.message;

            console.error(error);
        }
    }

    function close() {

        root.hidden = true;

        if (frame !== null) {

            cancelAnimationFrame(frame);
        }

        frame = null;
    }

    openButton.onclick = open;

    $('#ha-close').onclick = close;

    $('#ha-mount').onclick =
        () => applyAction('mount');

    $('#ha-insertion').oninput = event =>
        applyAction(
            'insert', Number(event.target.value)
        );

    $('#ha-lock').onclick = () =>
        applyAction(
            state.locked ? 'unlock' : 'lock'
        );

    $('#ha-data').onclick =
        () => applyAction('data');

    $('#ha-power').onclick =
        () => applyAction('power');

    $('#ha-test').onclick = testConnections;

    $('#ha-reset').onclick =
        () => applyAction('reset');

    $('#ha-overview').onclick =
        () => cameraView('overview');

    $('#ha-front').onclick =
        () => cameraView('front');

    $('#ha-rear').onclick =
        () => cameraView('rear');

    $('#ha-connector').onclick =
        () => cameraView('connector');

    $('#ha-cover').onclick = () => {

        if (!cover) return;

        cover.visible = !cover.visible;

        $('#ha-cover').textContent =
            cover.visible
                ? 'Hide Chassis Cover'
                : 'Show Chassis Cover';
    };

    diagnostics = createHardwareDiagnostics({
        root,
        getContext: () => ({
            installation: state,
            array: liveArray,
            diskIndex
        }),
        onChange: () => updateUI()
    });

    updateUI();

    return {

        getFault: () => diagnostics?.getFault() || 'none',

        update(array, index) {

            const changed =
                array !== liveArray ||
                index !== diskIndex;

            liveArray = array;
            diskIndex = index;

            if (changed) {

                state = createAssemblyState();

                mountedProgress = 0;
                insertionProgress = 0;
                lockingProgress = 0;

                $('#ha-result').textContent = '';

                if (renderer) {

                    synchronizeBay();
                    buildConnectionPaths();
                }
            }

            if (renderer) synchronizeBay();

            updateUI();
        },

        close
    };
}
