import * as THREE from 'three';
import { createHddMechanics } from './hdd-mechanics.js';
import { createHardwareAssembly } from './hardware-assembly.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createDiskInspector(panel) {

    const button = document.createElement('button');
    button.textContent = 'Inspect Selected Disk';
    button.disabled = true;

    panel.querySelector('.dc-toolbar').appendChild(button);

    const root = document.createElement('section');
    root.className = 'di-panel';
    root.hidden = true;

    root.innerHTML = `
        <div class="di-heading">
            <h2 id="di-title">3D Disk Inspection</h2>
            <button id="di-close">Close Inspection</button>
        </div>

        <div class="di-toolbar">
            <button id="di-assemble">Assemble</button>
            <button id="di-explode">Explode</button>
            <button id="di-reset">Reset Camera</button>
        </div>

        <label class="di-slider-label">
            Explosion distance
            <input id="di-slider" type="range"
                min="0" max="100" value="0">
            <span id="di-percentage">0%</span>
        </label>

        <div id="di-surface"></div>

        <label class="di-select-label">
            Select hardware component:
            <select id="di-components"></select>
        </label>

        <div id="di-description">
            Select a component to inspect it.
        </div>

        <h3>Live Logical Storage Inspection</h3>

        <div id="di-status"></div>

        <table class="di-table">
            <thead>
                <tr>
                    <th>Block</th>
                    <th>Type</th>
                    <th>Value</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody id="di-blocks"></tbody>
        </table>

        <p class="di-note">
            Physical hardware is an illustrative 3D model.
            Logical values are obtained from the live RAID
            simulation.
        </p>
    `;

    panel.querySelector('#dc-inspector').after(root);

    const hardwareAssembly = createHardwareAssembly(root);

    let selectedArray = null;
    let selectedIndex = -1;

    let renderer = null;
    let scene = null;
    let camera = null;
    let controls = null;

    let frame = 0;
    let lastTime = 0;
    let explosion = 0;
    let targetExplosion = 0;

    let outline = null;
    let selectedPart = null;
    let statusLed = null;
    let mechanics = null;

    const parts = [];

    function select(selector) {
        return root.querySelector(selector);
    }

    function material(color, metalness = 0.4) {
        return new THREE.MeshStandardMaterial({
            color,
            metalness,
            roughness: 0.45
        });
    }

    function mesh(parent, geometry, mat, x, y, z) {
        const object = new THREE.Mesh(geometry, mat);
        object.position.set(x, y, z);
        parent.add(object);
        return object;
    }

    function box(parent, w, h, d, color, x, y, z) {
        return mesh(
            parent,
            new THREE.BoxGeometry(w, h, d),
            material(color),
            x, y, z
        );
    }

    function cylinder(parent, radius, height, color, x, y, z) {
        return mesh(
            parent,
            new THREE.CylinderGeometry(
                radius, radius, height, 48
            ),
            material(color, 0.75),
            x, y, z
        );
    }

    function addPart(name, description, y, offset) {
        const group = new THREE.Group();

        group.position.y = y;

        group.userData.partIndex = parts.length;

        scene.add(group);

        parts.push({
            name,
            description,
            group,
            baseY: y,
            offset
        });

        return group;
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

        renderer.setClearColor(0x08111f);

        const surface = select('#di-surface');

        surface.appendChild(renderer.domElement);

        controls = new OrbitControls(
            camera,
            renderer.domElement
        );

        controls.enableDamping = true;
        controls.minDistance = 4;
        controls.maxDistance = 30;

        resetCamera();

        scene.add(
            new THREE.HemisphereLight(
                0xc7e5ff, 0x24334a, 2.1
            )
        );

        const light = new THREE.DirectionalLight(
            0xffffff, 2.5
        );

        light.position.set(5, 10, 7);

        scene.add(light);

        const grid = new THREE.GridHelper(
            20, 20, 0x355773, 0x213548
        );

        grid.position.y = -3.2;

        scene.add(grid);

        // 1. Circuit board

        const pcb = addPart(
            'Printed Circuit Board',
            'Contains electronic circuits that control the drive and communicate with the storage controller.',
            -0.45,
            -2.0
        );

        box(
            pcb, 4.4, 0.12, 4.9,
            0x166534, 0, 0, 0.3
        );

        box(
            pcb, 1.2, 0.18, 1.2,
            0x101827, -0.7, 0.15, 0
        );

        for (let i = 0; i < 8; i++) {

            box(
                pcb, 0.12, 0.08, 0.45,
                0xcbd5e1,
                -1.7 + i * 0.4,
                0.12, 1.6
            );
        }

        for (let i = 0; i < 6; i++) {

            box(
                pcb, 0.05, 0.02, 2.1,
                0xd4af37,
                -1.6 + i * 0.45,
                0.07, -0.5
            );
        }

        // 2. Base enclosure

        const base = addPart(
            'Drive Base and Enclosure',
            'Provides structural support and protects internal drive components.',
            0,
            0
        );

        box(
            base, 4.8, 0.25, 6,
            0x64748b, 0, 0, 0
        );

        box(
            base, 0.16, 0.65, 6,
            0x475569, -2.32, 0.32, 0
        );

        box(
            base, 0.16, 0.65, 6,
            0x475569, 2.32, 0.32, 0
        );

        box(
            base, 4.8, 0.65, 0.16,
            0x475569, 0, 0.32, -2.92
        );

        statusLed = box(
            base, 0.2, 0.18, 0.1,
            0x22c55e, 1.8, 0.3, 3
        );

        // 3. Magnetic platters

        for (let layer = 0; layer < 3; layer++) {

            const platter = addPart(
                `Magnetic Platter ${layer + 1}`,
                'A rotating magnetic surface on which a physical hard drive stores information.',
                0.25 + layer * 0.19,
                0.5 + layer * 0.8
            );

            cylinder(
                platter, 1.65, 0.13,
                0xb9d8ed, -0.25, 0, -0.65
            );

            // Illustrative concentric tracks

            for (let ring = 1; ring <= 5; ring++) {

                const track = mesh(
                    platter,
                    new THREE.TorusGeometry(
                        ring * 0.26, 0.009, 6, 64
                    ),
                    material(0x47748f),
                    -0.25, 0.075, -0.65
                );

                track.rotation.x = Math.PI / 2;
            }
        }

        // 4. Spindle and motor

        const spindle = addPart(
            'Spindle and Motor',
            'Rotates the platters around a common central axis.',
            0.65,
            3.1
        );

        cylinder(
            spindle, 0.33, 0.45,
            0x94a3b8, -0.25, 0, -0.65
        );

        cylinder(
            spindle, 0.48, 0.12,
            0x334155, -0.25, 0.25, -0.65
        );

        // 5. Actuator assembly

        const actuator = addPart(
            'Actuator and Read/Write Head',
            'Positions the read/write head over different areas of the magnetic platter.',
            0.85,
            4.1
        );

        cylinder(
            actuator, 0.47, 0.25,
            0x94a3b8, 1.5, 0, 1.5
        );

        const arm = box(
            actuator, 0.32, 0.15, 2.2,
            0xcbd5e1, 0.95, 0.12, 0.65
        );

        arm.rotation.y = 0.6;

        box(
            actuator, 0.32, 0.08, 0.25,
            0xd4af37, 0.32, 0.12, -0.25
        );

        // 6. Transparent upper cover

        const cover = addPart(
            'Protective Upper Cover',
            'Protects the drive internals. Transparency is enabled here for educational inspection.',
            1.05,
            5.4
        );

        mesh(
            cover,
            new THREE.BoxGeometry(4.8, 0.16, 6),
            new THREE.MeshStandardMaterial({
                color: 0x7dd3fc,
                transparent: true,
                opacity: 0.22,
                depthWrite: false,
                metalness: 0.2,
                roughness: 0.35
            }),
            0, 0, 0
        );

        const edges = new THREE.LineSegments(
            new THREE.EdgesGeometry(
                new THREE.BoxGeometry(4.8, 0.16, 6)
            ),
            new THREE.LineBasicMaterial({
                color: 0x7dd3fc
            })
        );

        cover.add(edges);

        // Populate the component selector

        parts.forEach((part, index) => {

            const option = document.createElement('option');

            option.value = index;
            option.textContent = part.name;

            select('#di-components').appendChild(option);
        });

        select('#di-components').onchange = event => {
            inspectPart(Number(event.target.value));
        };

        // Raycasting

        const raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();

        const canvas = renderer.domElement;

        let downX = 0;
        let downY = 0;

        canvas.addEventListener('pointerdown', event => {
            downX = event.clientX;
            downY = event.clientY;
        });

        canvas.addEventListener('pointerup', event => {

            if (
                Math.hypot(
                    event.clientX - downX,
                    event.clientY - downY
                ) > 5
            ) return;

            const bounds = canvas.getBoundingClientRect();

            pointer.x =
                (event.clientX - bounds.left) /
                bounds.width * 2 - 1;

            pointer.y =
                -(event.clientY - bounds.top) /
                bounds.height * 2 + 1;

            raycaster.setFromCamera(pointer, camera);

            const hits = raycaster.intersectObjects(
                parts.map(part => part.group),
                true
            );

            for (const hit of hits) {

                let object = hit.object;

                while (object && object !== scene) {

                    if (
                        Number.isInteger(
                            object.userData.partIndex
                        )
                    ) {
                        inspectPart(
                            object.userData.partIndex
                        );

                        return;
                    }

                    object = object.parent;
                }
            }
        });

        new ResizeObserver(resize).observe(surface);

        resize();

        mechanics = createHddMechanics({
            root,
            scene,
            parts,
            getSelection: () => ({
                array: selectedArray,
                index: selectedIndex
            }),
            getHardwareFault: () => hardwareAssembly.getFault(),
            setExplosion
        });

        inspectPart(1);
    }

    function inspectPart(index) {

        const part = parts[index];

        if (!part) return;

        selectedPart = part;

        select('#di-components').value = index;

        select('#di-description').textContent =
            `${part.name}: ${part.description}`;

        if (outline) {

            scene.remove(outline);

            outline.geometry.dispose();
            outline.material.dispose();
        }

        outline = new THREE.BoxHelper(
            part.group,
            0x38bdf8
        );

        scene.add(outline);
    }

    function resetCamera() {

        if (!camera || !controls) return;

        camera.position.set(9, 9, 12);

        controls.target.set(0, 1.5, 0);

        controls.update();
    }

    function resize() {

        if (!renderer) return;

        const surface = select('#di-surface');

        const width = surface.clientWidth;
        const height = surface.clientHeight;

        if (!width || !height) return;

        renderer.setSize(width, height);

        camera.aspect = width / height;

        camera.updateProjectionMatrix();
    }

    function setExplosion(value) {

        mechanics?.onExplosionInput(value);

        targetExplosion = value / 100;

        select('#di-slider').value = value;

        select('#di-percentage').textContent =
            `${Math.round(value)}%`;
    }

    function animate(now) {

        if (root.hidden) {

            frame = 0;
            return;
        }

        const dt = lastTime
            ? Math.min((now - lastTime) / 1000, 0.05)
            : 0.016;

        lastTime = now;

        // Smooth frame-rate-independent interpolation

        explosion = THREE.MathUtils.lerp(
            explosion,
            targetExplosion,
            1 - Math.exp(-8 * dt)
        );

        for (const part of parts) {

            part.group.position.y =
                part.baseY +
                part.offset * explosion;
        }

        mechanics?.step(dt, explosion, targetExplosion);

        controls.update();

        scene.updateMatrixWorld(true);

        outline?.update();

        renderer.render(scene, camera);

        frame = requestAnimationFrame(animate);
    }

    function updateLogicalData() {

        if (!selectedArray || selectedIndex < 0) return;

        const disk = selectedArray.disks[selectedIndex];

        const failed = disk === null;

        const level = Number(selectedArray.level);

        const count = selectedArray.stripeCount;

        select('#di-title').textContent =
            `Disk ${selectedIndex + 1} — 3D Inspection`;

        select('#di-status').textContent =
            `RAID ${level} | ` +
            `${count.toLocaleString()} blocks | ` +
            `${failed ? 'FAILED' : 'OPERATIONAL'}`;

        select('#di-status').style.color =
            failed ? '#f87171' : '#4ade80';

        if (statusLed) {

            const color = failed
                ? 0xef4444
                : 0x22c55e;

            statusLed.material.color.setHex(color);

            statusLed.material.emissive.setHex(color);
        }

        const tbody = select('#di-blocks');

        tbody.replaceChildren();

        for (let i = 0; i < Math.min(count, 4); i++) {

            let type = 'Data';

            if (
                level === 5 &&
                i % selectedArray.disks.length === selectedIndex
            ) {
                type = 'Parity';
            }

            if (level === 1 && selectedIndex > 0) {
                type = 'Mirror';
            }

            const row = document.createElement('tr');

            const values = [
                `Block ${i + 1}`,
                type,
                failed ? 'Unavailable' : String(disk[i]),
                failed ? 'Lost' : 'Available'
            ];

            for (const value of values) {

                const cell = document.createElement('td');

                cell.textContent = value;

                row.appendChild(cell);
            }

            tbody.appendChild(row);
        }
    }

    function open() {

        if (selectedIndex < 0) return;

        root.hidden = false;

        try {

            if (!renderer) initialize();

            updateLogicalData();

            resize();

            lastTime = 0;

            if (!frame) {

                frame = requestAnimationFrame(animate);
            }

            root.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });

        } catch (error) {

            select('#di-description').textContent =
                'Inspection error: ' + error.message;

            console.error(error);
        }
    }

    function close() {

        mechanics?.stop();

        hardwareAssembly.close();
        root.hidden = true;

        if (frame) cancelAnimationFrame(frame);

        frame = 0;
        lastTime = 0;
    }

    button.onclick = open;

    select('#di-close').onclick = close;

    select('#di-assemble').onclick =
        () => setExplosion(0);

    select('#di-explode').onclick =
        () => setExplosion(100);

    select('#di-reset').onclick = resetCamera;

    select('#di-slider').oninput = event =>
        setExplosion(Number(event.target.value));

    return {

        setDisk(array, index) {

            selectedArray = array;
            selectedIndex = index;
            hardwareAssembly.update(array, index);

            button.disabled = false;

            button.textContent =
                `Inspect Disk ${index + 1}`;

            updateLogicalData();
        },

        clear() {

            close();

            selectedArray = null;
            selectedIndex = -1;

            button.disabled = true;

            button.textContent =
                'Inspect Selected Disk';
        },

        close
    };
}
