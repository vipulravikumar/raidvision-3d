import * as THREE from 'three';

import {

    TRACK_COUNT,
    SECTOR_COUNT,
    ASSEMBLY_ORDER,
    ARM_LENGTH,
    PIVOT_X,
    PIVOT_Z,
    CENTRE_X,
    CENTRE_Z,

    trackRadius,
    actuatorAngle,
    sectorAlignment,
    remainingRotation,
    normalizeAngle,
    visualAngularSpeed,
    assemblyMembers,
    readLogicalBlock

} from './hdd-mechanics-model.js';

export function createHddMechanics({
    root,
    scene,
    parts,
    getSelection,
    getHardwareFault = () => 'none',
    setExplosion
}) {

    const panel = document.createElement('section');

    panel.className = 'hm-panel';

    panel.innerHTML = `
        <h3>Interactive HDD Mechanics Laboratory</h3>

        <p class="hm-note">
            Use Assemble above before running the read/write
            mechanism. Physical sector positions are illustrative.
        </p>

        <div class="hm-controls">

            <button id="hm-spin">Start Spindle</button>

            <button id="hm-connections">
                Show Internal Connections
            </button>

            <button id="hm-reset">
                Reset Mechanism
            </button>

            <label>
                Nominal spindle speed
                <select id="hm-rpm">
                    <option value="3600">3600 RPM</option>
                    <option value="5400" selected>5400 RPM</option>
                    <option value="7200">7200 RPM</option>
                </select>
            </label>

        </div>

        <div class="hm-controls">

            <label>
                Magnetic track
                <input id="hm-track" type="range"
                    min="1" max="8" value="4">
                <strong id="hm-track-label">Track 4</strong>
            </label>

            <label>
                Illustrative sector
                <input id="hm-sector" type="range"
                    min="1" max="12" value="1">
                <strong id="hm-sector-label">Sector 1</strong>
            </label>

        </div>

        <div class="hm-stats">

            <div>
                <small>SPINDLE</small>
                <strong id="hm-motor">Stopped</strong>
            </div>

            <div>
                <small>ACTUATOR ANGLE</small>
                <strong id="hm-angle">--</strong>
            </div>

            <div>
                <small>TRACK RADIUS</small>
                <strong id="hm-radius">--</strong>
            </div>

            <div>
                <small>OPERATION</small>
                <strong id="hm-operation">Idle</strong>
            </div>

        </div>

        <h3>Read / Write Demonstration</h3>

        <div class="hm-controls">

            <label>
                Logical RAID block number
                <input id="hm-block"
                    type="number" min="1" value="1">
            </label>

            <label>
                Demonstration write value
                <input id="hm-write-value"
                    type="number"
                    min="0"
                    max="4294967295"
                    value="12345">
            </label>

            <button id="hm-read">Read Block</button>

            <button id="hm-write">Simulate Write</button>

        </div>

        <div id="hm-result">
            Choose a track, sector and logical block.
        </div>

        <div class="hm-legend">
            <span style="color:#38bdf8">
                Blue: Controller-to-actuator path
            </span>
            <span style="color:#fbbf24">
                Yellow: Motor control/power path
            </span>
            <span style="color:#4ade80">
                Green: Selected magnetic sector
            </span>
        </div>

        <h3>Guided Component Assembly</h3>

        <div class="hm-controls">

            <button id="hm-guide">
                Start Guided Assembly
            </button>

            <button id="hm-next">
                Fit Next Component
            </button>

            <button id="hm-prev">
                Remove Last Component
            </button>

            <button id="hm-finish">
                Exit Guided Assembly
            </button>

        </div>

        <div class="hm-progress">
            <div id="hm-progress-bar"></div>
        </div>

        <div id="hm-guide-status"></div>

        <ol id="hm-assembly-list"></ol>

        <p class="hm-note">
            RPM is a nominal setting. Rotation is deliberately
            slowed down so the mechanical operation is visible.
            Writes affect only an educational scratch value,
            never the live RAID array. This is not a physical
            HDD controller or electrical simulation.
        </p>
    `;

    root.querySelector('#di-surface').after(panel);

    const $ = selector => panel.querySelector(selector);

    let spinning = false;
    let showConnections = false;

    let track = 4;
    let sector = 1;
    let rpm = 5400;

    let rotation = 0;

    let currentAngle = actuatorAngle(track);

    let explosionAmount = 0;
    let explosionTarget = 0;

    let operation = null;

    let scratch = null;

    let selectedArray = null;
    let selectedIndex = -1;

    let guided = false;
    let assembledCount = ASSEMBLY_ORDER.length;

    const guideProgress = new Array(parts.length)
        .fill(1);

    const pivots = [];

    const names = {

        0: 'Printed circuit board',
        5: 'Spindle and motor',
        2: 'Magnetic platter 1',
        3: 'Magnetic platter 2',
        4: 'Magnetic platter 3',
        6: 'Actuator and read/write head',
        7: 'Protective upper cover'
    };

    // Create a real rotational pivot centred on each platter.

    for (const index of [2, 3, 4]) {

        const group = parts[index].group;

        const previousChildren = [...group.children];

        const pivot = new THREE.Group();

        pivot.position.set(
            CENTRE_X, 0, CENTRE_Z
        );

        group.add(pivot);

        for (const child of previousChildren) {

            group.remove(child);

            child.position.x -= CENTRE_X;
            child.position.z -= CENTRE_Z;

            pivot.add(child);
        }

        pivots.push(pivot);
    }

    // Add sector divisions to the top magnetic platter.

    const topPlatter = pivots[2];

    const sectorMaterial =
        new THREE.LineBasicMaterial({
            color: 0x345773,
            transparent: true,
            opacity: 0.85
        });

    for (let i = 0; i < SECTOR_COUNT; i++) {

        const angle =
            i * Math.PI * 2 / SECTOR_COUNT;

        const points = [

            new THREE.Vector3(
                Math.cos(angle) * 0.38,
                0.082,
                -Math.sin(angle) * 0.38
            ),

            new THREE.Vector3(
                Math.cos(angle) * 1.55,
                0.082,
                -Math.sin(angle) * 1.55
            )
        ];

        const line = new THREE.Line(

            new THREE.BufferGeometry()
                .setFromPoints(points),

            sectorMaterial
        );

        topPlatter.add(line);
    }

    // Highlight the magnetic track selected by the user.

    const trackHighlight = new THREE.Mesh(

        new THREE.TorusGeometry(
            1, 0.019, 8, 96
        ),

        new THREE.MeshBasicMaterial({
            color: 0x38bdf8
        })
    );

    trackHighlight.rotation.x = Math.PI / 2;

    trackHighlight.position.y = 0.10;

    topPlatter.add(trackHighlight);

    // Highlight the selected illustrative sector.

    const sectorMarker = new THREE.Mesh(

        new THREE.SphereGeometry(
            0.075, 16, 12
        ),

        new THREE.MeshBasicMaterial({
            color: 0x4ade80
        })
    );

    topPlatter.add(sectorMarker);

    // Replace the original static actuator with an articulated
    // version while preserving its selectable parent group.

    const actuatorGroup = parts[6].group;

    for (const child of actuatorGroup.children) {

        child.visible = false;
    }

    const actuatorPivot = new THREE.Group();

    actuatorPivot.position.set(
        PIVOT_X, 0, PIVOT_Z
    );

    actuatorGroup.add(actuatorPivot);

    function createBox(parent, w, h, d, color, x, y, z) {

        const mesh = new THREE.Mesh(

            new THREE.BoxGeometry(w, h, d),

            new THREE.MeshStandardMaterial({
                color,
                roughness: 0.42,
                metalness: 0.45
            })
        );

        mesh.position.set(x, y, z);

        parent.add(mesh);

        return mesh;
    }

    const pivotMotor = new THREE.Mesh(

        new THREE.CylinderGeometry(
            0.4, 0.4, 0.28, 48
        ),

        new THREE.MeshStandardMaterial({
            color: 0x64748b,
            metalness: 0.6,
            roughness: 0.4
        })
    );

    actuatorPivot.add(pivotMotor);

    const arm = new THREE.Group();

    actuatorPivot.add(arm);

    createBox(
        arm,
        ARM_LENGTH - 0.22,
        0.10,
        0.27,
        0xcbd5e1,
        (ARM_LENGTH - 0.22) / 2,
        0.05,
        0
    );

    createBox(
        arm,
        0.32,
        0.06,
        0.13,
        0xd4af37,
        ARM_LENGTH - 0.12,
        -0.05,
        0
    );

    const readHead = createBox(
        arm,
        0.14,
        0.07,
        0.12,
        0x38bdf8,
        ARM_LENGTH,
        -0.13,
        0
    );

    // Add a visible central spindle cap.

    const spindleCap = new THREE.Mesh(

        new THREE.CylinderGeometry(
            0.23, 0.23, 0.10, 32
        ),

        new THREE.MeshStandardMaterial({
            color: 0xd4af37,
            metalness: 0.7,
            roughness: 0.38
        })
    );

    spindleCap.position.set(
        CENTRE_X, 0.38, CENTRE_Z
    );

    parts[5].group.add(spindleCap);

    // Dynamic internal connection paths.
    // These are schematic wiring/control routes.

    function connection(color) {

        const geometry = new THREE.BufferGeometry();

        geometry.setAttribute(
            'position',
            new THREE.BufferAttribute(
                new Float32Array(12), 3
            )
        );

        const line = new THREE.Line(

            geometry,

            new THREE.LineBasicMaterial({
                color,
                transparent: true,
                opacity: 0.95,
                depthTest: false
            })
        );

        line.visible = false;
        line.frustumCulled = false;
        line.renderOrder = 12;

        scene.add(line);

        return line;
    }

    const actuatorCable = connection(0x38bdf8);

    const motorCable = connection(0xfbbf24);

    const spindleAxis = connection(0x94a3b8);

    function worldPoint(group, x, y, z) {

        return group.localToWorld(
            new THREE.Vector3(x, y, z)
        );
    }

    function setConnection(line, points) {

        const position =
            line.geometry.attributes.position;

        points.forEach((point, index) => {

            position.setXYZ(
                index, point.x, point.y, point.z
            );
        });

        position.needsUpdate = true;
    }

    function updateConnections() {

        for (const line of [
            actuatorCable,
            motorCable,
            spindleAxis
        ]) {

            line.visible = showConnections;
        }

        if (!showConnections) return;

        scene.updateMatrixWorld(true);

        const pcb = parts[0].group;

        const actuatorStart = worldPoint(
            pcb, 1.65, 0.12, 1.5
        );

        const actuatorEnd = worldPoint(
            actuatorGroup, PIVOT_X, 0, PIVOT_Z
        );

        setConnection(actuatorCable, [

            actuatorStart,

            actuatorStart.clone().add(
                new THREE.Vector3(0.9, 0, 0)
            ),

            actuatorEnd.clone().add(
                new THREE.Vector3(0.9, 0, 0)
            ),

            actuatorEnd
        ]);

        const motorStart = worldPoint(
            pcb, -1.55, 0.12, -0.65
        );

        const motorEnd = worldPoint(
            parts[5].group,
            CENTRE_X, 0, CENTRE_Z
        );

        setConnection(motorCable, [

            motorStart,

            motorStart.clone().add(
                new THREE.Vector3(-0.7, 0, 0)
            ),

            motorEnd.clone().add(
                new THREE.Vector3(-0.7, 0, 0)
            ),

            motorEnd
        ]);

        setConnection(spindleAxis, [

            worldPoint(
                parts[2].group,
                CENTRE_X, -0.1, CENTRE_Z
            ),

            worldPoint(
                parts[3].group,
                CENTRE_X, 0, CENTRE_Z
            ),

            worldPoint(
                parts[4].group,
                CENTRE_X, 0, CENTRE_Z
            ),

            motorEnd
        ]);
    }

    function updateTrackMarker() {

        const radius = trackRadius(track);

        trackHighlight.scale.set(
            radius, radius, 1
        );

        const angle =
            (sector - 1) *
            Math.PI * 2 / SECTOR_COUNT;

        sectorMarker.position.set(
            Math.cos(angle) * radius,
            0.14,
            -Math.sin(angle) * radius
        );

        $('#hm-track-label').textContent =
            `Track ${track}`;

        $('#hm-sector-label').textContent =
            `Sector ${sector}`;

        $('#hm-radius').textContent =
            radius.toFixed(2) + ' model units';
    }

    function setResult(text, success = null) {

        const element = $('#hm-result');

        element.textContent = text;

        element.style.color =
            success === true ? '#4ade80' :
            success === false ? '#f87171' :
            '#e2e8f0';
    }

    function ready() {

        return !guided &&
            explosionAmount < 0.02 &&
            explosionTarget < 0.02;
    }

    function stop() {

        spinning = false;

        if (operation) {

            operation = null;

            setResult(
                'Mechanical operation stopped.'
            );
        }

        updateControls();
    }

    function updateControls() {

        $('#hm-spin').textContent =
            spinning
                ? 'Stop Spindle'
                : 'Start Spindle';

        $('#hm-motor').textContent =
            spinning
                ? `${rpm.toLocaleString()} RPM nominal`
                : 'Stopped';

        $('#hm-operation').textContent =
            operation?.phase || 'Idle';

        $('#hm-track').disabled = Boolean(operation);
        $('#hm-sector').disabled = Boolean(operation);
        $('#hm-rpm').disabled = Boolean(operation);

        $('#hm-read').disabled = Boolean(operation);
        $('#hm-write').disabled = Boolean(operation);

        $('#hm-next').disabled =
            !guided ||
            assembledCount >= ASSEMBLY_ORDER.length;

        $('#hm-prev').disabled =
            !guided || assembledCount <= 0;

        $('#hm-finish').disabled = !guided;
    }

    function startOperation(type) {

        const fault = getHardwareFault();

        if (['power', 'data', 'spindle', 'actuator'].includes(fault)) {
            setResult('Hardware operation blocked by the active ' + fault + ' fault.', false);
            return;
        }

        if (!ready()) {

            setResult(
                'Fully assemble the disk and exit guided ' +
                'assembly before operating it.',
                false
            );

            return;
        }

        const { array, index } = getSelection();

        const rawBlock = $('#hm-block').value;

        const block = rawBlock === ''
            ? NaN : Number(rawBlock);

        const result = readLogicalBlock(
            array, index, block
        );

        if (!result.ok) {

            setResult(result.reason, false);

            return;
        }

        const rawValue = $('#hm-write-value').value;

        const value = rawValue === ''
            ? NaN : Number(rawValue);

        if (

            type === 'write' &&

            (
                !Number.isInteger(value) ||
                value < 0 ||
                value > 4294967295
            )
        ) {

            setResult(
                'Enter an unsigned 32-bit integer.',
                false
            );

            return;
        }

        operation = {

            type,
            block,
            value,

            array,
            index,

            track,
            sector,

            phase: 'Seeking track'
        };

        spinning = true;

        setResult(
            `Positioning the head over track ${track}, ` +
            `then aligning sector ${sector}.`
        );

        updateControls();
    }

    function completeOperation() {

        const op = operation;

        if (getHardwareFault() === 'sector' && op.sector === 7) {
            stop();
            setResult('Sector 7 is unreadable in the injected fault scenario.', false);
            return;
        }

        const actual = readLogicalBlock(
            op.array,
            op.index,
            op.block
        );

        if (!actual.ok) {

            stop();

            setResult(actual.reason, false);

            return;
        }

        if (op.type === 'read') {

            setResult(

                `READ COMPLETE | Logical block ${op.block} | ` +
                `Actual RAID value: ${actual.value} | ` +
                `Illustrative track ${op.track}, ` +
                `sector ${op.sector}.`,

                true
            );

        } else {

            scratch = {
                track: op.track,
                sector: op.sector,
                value: op.value
            };

            setResult(

                `WRITE DEMONSTRATION COMPLETE | ` +
                `Scratch sector value: ${scratch.value}. ` +
                `Actual RAID block ${op.block} remains ` +
                `${actual.value}. No RAID data was modified.`,

                true
            );
        }

        operation = null;

        spinning = false;

        updateControls();
    }

    function updateGuide() {

        const list = $('#hm-assembly-list');

        list.replaceChildren();

        for (let i = 0; i < ASSEMBLY_ORDER.length; i++) {

            const item = document.createElement('li');

            item.textContent =
                names[ASSEMBLY_ORDER[i]];

            item.style.color =
                i < assembledCount
                    ? '#4ade80'
                    : '#94a3b8';

            if (i < assembledCount) {

                item.textContent += ' — Fitted';
            }

            list.appendChild(item);
        }

        $('#hm-progress-bar').style.width =
            `${assembledCount / ASSEMBLY_ORDER.length * 100}%`;

        $('#hm-guide-status').textContent =

            !guided
                ? 'Guided assembly inactive.'

                : assembledCount === ASSEMBLY_ORDER.length
                ? 'All components fitted. Exit guided assembly ' +
                  'to operate the drive.'

                : `Next component: ` +
                  names[ASSEMBLY_ORDER[assembledCount]];

        updateControls();
    }

    function startGuide() {

        stop();

        // Reset the original explosion slider first.

        setExplosion(0);

        guided = true;

        assembledCount = 0;

        guideProgress.fill(1);

        updateGuide();
    }

    function leaveGuide() {

        guided = false;

        assembledCount = ASSEMBLY_ORDER.length;

        for (const part of parts) {

            part.group.position.x = 0;
        }

        updateGuide();
    }

    function reset() {

        stop();

        leaveGuide();

        setExplosion(0);

        track = 4;
        sector = 1;
        rotation = 0;
        rpm = 5400;

        currentAngle = actuatorAngle(track);

        scratch = null;

        showConnections = false;

        $('#hm-connections').textContent =
            'Show Internal Connections';

        $('#hm-track').value = '4';
        $('#hm-sector').value = '1';
        $('#hm-rpm').value = '5400';

        updateTrackMarker();

        setResult('Mechanism reset.');

        updateControls();
    }

    function step(dt, explosion, targetExplosion) {

        explosionAmount = explosion;

        explosionTarget = targetExplosion;

        const activeFault = getHardwareFault();

        if (spinning && ['power', 'spindle'].includes(activeFault)) {
            stop();
            setResult('Spindle stopped due to the active hardware fault.', false);
        }

        if (operation && ['power', 'data', 'spindle', 'actuator'].includes(activeFault)) {
            stop();
            setResult('Operation interrupted by an injected hardware fault.', false);
        }

        const { array, index } = getSelection();

        if (
            array !== selectedArray ||
            index !== selectedIndex
        ) {

            selectedArray = array;
            selectedIndex = index;

            scratch = null;

            if (operation) stop();

            $('#hm-block').max =
                String(array?.stripeCount || 1);
        }

        if (
            operation &&
            (
                !ready() ||
                array?.disks[index] === null
            )
        ) {

            stop();

            setResult(
                'Operation interrupted: disk unavailable ' +
                'or mechanically disassembled.',
                false
            );
        }

        const smooth = 1 - Math.exp(-5 * dt);

        // Guided assembly overrides the normal explosion
        // offsets only while the guided mode is active.

        if (guided) {

            const fitted = new Set(
                assemblyMembers(assembledCount)
            );

            parts.forEach((part, i) => {

                guideProgress[i] =
                    THREE.MathUtils.lerp(

                        guideProgress[i],

                        fitted.has(i) ? 1 : 0,

                        smooth
                    );

                const separation =
                    1 - guideProgress[i];

                part.group.position.y =
                    part.baseY +
                    part.offset * separation;

                part.group.position.x =
                    i === 1 ? 0 :
                    (i % 2 ? 0.9 : -0.9) *
                    separation;
            });
        }

        const desired = actuatorAngle(track);

        if (activeFault !== 'actuator' && activeFault !== 'power') {
            currentAngle = THREE.MathUtils.lerp(
                currentAngle,
                desired,
                smooth
            );
        }

        arm.rotation.y = currentAngle;

        $('#hm-angle').textContent =
            (currentAngle * 180 / Math.PI)
                .toFixed(1) + '°';

        const speed = visualAngularSpeed(rpm);

        if (spinning && ready()) {

            if (
                operation?.phase === 'Seeking track' &&
                Math.abs(currentAngle - desired) < 0.012
            ) {

                currentAngle = desired;

                arm.rotation.y = desired;

                operation.phase = 'Aligning sector';

                updateControls();
            }

            if (operation?.phase === 'Aligning sector') {

                const target = sectorAlignment(
                    operation.track,
                    operation.sector
                );

                const remaining = remainingRotation(
                    rotation, target
                );

                const movement = speed * dt;

                if (remaining <= movement + 0.001) {

                    rotation = target;

                    completeOperation();

                } else {

                    rotation = normalizeAngle(
                        rotation + movement
                    );
                }

            } else {

                rotation = normalizeAngle(
                    rotation + speed * dt
                );
            }
        }

        for (const pivot of pivots) {

            pivot.rotation.y = rotation;
        }

        spindleCap.rotation.y = rotation;

        readHead.material.emissive.setHex(
            operation ? 0x38bdf8 : 0x000000
        );

        readHead.material.emissiveIntensity = 1;

        updateConnections();
    }

    $('#hm-spin').onclick = () => {

        if (['power', 'spindle'].includes(getHardwareFault())) {
            stop();
            setResult('Cannot start spindle due to the injected hardware fault.', false);
            return;
        }

        if (!ready()) {

            setResult(
                'Assemble the hard drive before starting the spindle.',
                false
            );

            return;
        }

        if (spinning) {

            stop();

        } else {

            spinning = true;

            updateControls();
        }
    };

    $('#hm-track').oninput = event => {

        track = Number(event.target.value);

        updateTrackMarker();
    };

    $('#hm-sector').oninput = event => {

        sector = Number(event.target.value);

        updateTrackMarker();
    };

    $('#hm-rpm').onchange = event => {

        rpm = Number(event.target.value);

        updateControls();
    };

    $('#hm-connections').onclick = () => {

        showConnections = !showConnections;

        $('#hm-connections').textContent =
            showConnections
                ? 'Hide Internal Connections'
                : 'Show Internal Connections';
    };

    $('#hm-read').onclick =
        () => startOperation('read');

    $('#hm-write').onclick =
        () => startOperation('write');

    $('#hm-guide').onclick = startGuide;

    $('#hm-next').onclick = () => {

        if (!guided) return;

        assembledCount = Math.min(
            ASSEMBLY_ORDER.length,
            assembledCount + 1
        );

        updateGuide();
    };

    $('#hm-prev').onclick = () => {

        if (!guided) return;

        assembledCount = Math.max(
            0,
            assembledCount - 1
        );

        updateGuide();
    };

    $('#hm-finish').onclick = () => {

        leaveGuide();

        setExplosion(0);
    };

    $('#hm-reset').onclick = reset;

    updateTrackMarker();

    updateGuide();

    return {

        step,

        stop,

        onExplosionInput(value) {

            if (guided) leaveGuide();

            if (value > 0) stop();
        }
    };
}
