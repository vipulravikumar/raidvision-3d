import * as THREE from 'three';

// Convert a rendered region into its exact logical block range.
export function regionRange(total, rendered, index) {
    return {
        start: Math.floor(index * total / rendered),
        end: Math.floor((index + 1) * total / rendered)
    };
}

// Find which rendered region contains a logical block.
export function regionForBlock(total, rendered, block) {
    return Math.min(
        rendered - 1,
        Math.ceil((block + 1) * rendered / total) - 1
    );
}

// Read actual RAID values without modifying any stored data.
export function inspectStripe(array, diskIndex, block) {

    const level = Number(array.level);

    const values = array.disks.map(disk =>
        disk === null ? null : disk[block] >>> 0
    );

    const parityDisk = block % array.disks.length;

    const rows = values.map((value, index) => {

        let role = 'Data';

        if (level === 5 && index === parityDisk) {
            role = 'Parity';
        }

        if (level === 1 && index > 0) {
            role = 'Mirror';
        }

        return {
            disk: index + 1,
            role,
            value,
            selected: index === diskIndex
        };
    });

    const selectedValue = values[diskIndex];

    const missing = values.filter(
        value => value === null
    ).length;

    let reconstructed = null;
    let explanation = '';

    if (selectedValue !== null) {

        explanation =
            `The selected block contains ${selectedValue}.`;

        if (level === 5 && missing === 0) {

            const check = values.reduce(
                (a, b) => (a ^ b) >>> 0, 0
            );

            explanation +=
                ` Stripe XOR check: ${check}. ` +
                (check === 0
                    ? 'Parity is consistent.'
                    : 'Parity mismatch detected.');
        }

        if (level === 0) {
            explanation +=
                ' RAID 0 has no recovery redundancy.';
        }

    } else if (level === 1) {

        const surviving = values.find(
            value => value !== null
        );

        if (surviving !== undefined) {

            reconstructed = surviving;

            explanation =
                `The missing block can be copied from ` +
                `the surviving mirror: ${surviving}.`;

        } else {

            explanation =
                'Recovery is impossible because no mirror survives.';
        }

    } else if (level === 5 && missing === 1) {

        const surviving = values.filter(
            value => value !== null
        );

        reconstructed = surviving.reduce(
            (a, b) => (a ^ b) >>> 0, 0
        );

        explanation =
            `${surviving.join(' XOR ')} = ${reconstructed}. ` +
            `This reconstructs the missing ` +
            `${diskIndex === parityDisk ? 'parity' : 'data'} block.`;

    } else if (level === 5) {

        explanation =
            'RAID 5 cannot reconstruct this block because ' +
            'more than one disk has failed.';

    } else {

        explanation =
            'RAID 0 has no parity or mirrored copy. ' +
            'The missing block cannot be reconstructed.';
    }

    return {
        rows,
        selectedValue,
        reconstructed,
        explanation
    };
}

export function createVolumeInspector({
    root,
    renderer,
    scene,
    camera,
    mesh,
    getState
}) {

    const surface = root.querySelector('#bv-surface');

    const toolbar = document.createElement('div');

    toolbar.className = 'vi-toolbar';

    toolbar.innerHTML = `
        <h3>3D Cross-Section Controls</h3>

        <div class="vi-controls">

            <label>
                Clipping axis
                <select id="vi-axis">
                    <option value="none">Disabled</option>
                    <option value="x">X Axis</option>
                    <option value="y">Y Axis</option>
                    <option value="z">Z Axis</option>
                </select>
            </label>

            <label>
                Slice position
                <input id="vi-position"
                    type="range"
                    min="0"
                    max="100"
                    value="100">
                <span id="vi-position-label">100%</span>
            </label>

            <label class="vi-check">
                <input id="vi-invert" type="checkbox">
                Reverse clipping direction
            </label>

            <button id="vi-reset" type="button">
                Reset Clipping
            </button>

        </div>

        <p id="vi-clipping-info">
            Clipping is disabled. The entire volume is visible.
        </p>
    `;

    surface.before(toolbar);

    const inspector = document.createElement('section');

    inspector.className = 'vi-inspector';

    inspector.innerHTML = `
        <h3>Individual Block and Parity Inspection</h3>

        <p class="vi-help">
            Click a visible cube or enter an exact logical block
            number below.
        </p>

        <div class="vi-search">

            <label>
                Logical block number
                <input id="vi-block-number"
                    type="number"
                    min="1"
                    value="1">
            </label>

            <button id="vi-find" type="button">
                Inspect Block
            </button>

            <button id="vi-clear" type="button">
                Clear Selection
            </button>

        </div>

        <div id="vi-selection">
            No storage region selected.
        </div>

        <div class="vi-table-wrap">

            <table class="vi-table">
                <thead>
                    <tr>
                        <th>Disk</th>
                        <th>Block Role</th>
                        <th>Stored Value</th>
                        <th>Status</th>
                    </tr>
                </thead>

                <tbody id="vi-stripe"></tbody>
            </table>

        </div>

        <div id="vi-explanation">
            Select a block to view its recovery dependencies.
        </div>

        <p class="vi-help">
            Reconstruction previews are read-only and do not
            change the live RAID array.
        </p>
    `;

    surface.after(inspector);

    const $ = id => root.querySelector(id);

    renderer.localClippingEnabled = true;

    const plane = new THREE.Plane();

    let clippingActive = false;

    let selectedBlock = null;

    let previousIdentity = '';

    // Outline for the selected instanced cube.
    const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(mesh.geometry),
        new THREE.LineBasicMaterial({
            color: 0xffffff,
            depthTest: false
        })
    );

    outline.matrixAutoUpdate = false;

    outline.visible = false;

    outline.renderOrder = 5;

    scene.add(outline);

    const instanceMatrix = new THREE.Matrix4();

    const highlightScale = new THREE.Vector3(
        1.06, 1.06, 1.06
    );

    // Visual guide showing the cutting plane.
    const guideGeometry =
        new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(-3.15, -3.15, 0),
            new THREE.Vector3(3.15, -3.15, 0),
            new THREE.Vector3(3.15, 3.15, 0),
            new THREE.Vector3(-3.15, 3.15, 0)
        ]);

    const guide = new THREE.LineLoop(
        guideGeometry,
        new THREE.LineBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.9,
            depthTest: false
        })
    );

    guide.visible = false;

    guide.renderOrder = 4;

    scene.add(guide);

    function updateClipping() {

        const axis = $('#vi-axis').value;

        const percentage = Number(
            $('#vi-position').value
        );

        const reversed = $('#vi-invert').checked;

        const position =
            -3.1 + percentage / 100 * 6.2;

        $('#vi-position-label').textContent =
            `${percentage}%`;

        const wasActive = clippingActive;

        clippingActive = axis !== 'none';

        $('#vi-position').disabled = !clippingActive;

        $('#vi-invert').disabled = !clippingActive;

        guide.visible = clippingActive;

        if (!clippingActive) {

            $('#vi-clipping-info').textContent =
                'Clipping is disabled. The entire volume is visible.';

        } else {

            // Three.js clips points on the negative side
            // of the plane.
            plane.normal.set(0, 0, 0);

            plane.normal[axis] = reversed ? 1 : -1;

            plane.constant =
                reversed ? -position : position;

            guide.position.set(0, 0, 0);

            guide.rotation.set(0, 0, 0);

            guide.position[axis] = position;

            if (axis === 'x') {
                guide.rotation.y = Math.PI / 2;
            }

            if (axis === 'y') {
                guide.rotation.x = Math.PI / 2;
            }

            $('#vi-clipping-info').textContent =
                `Clipping along ${axis.toUpperCase()} axis ` +
                `at coordinate ${position.toFixed(2)}. ` +
                `Visible side: ${reversed ? 'positive' : 'negative'}.`;
        }

        // Recompile only when enabling or disabling clipping.
        if (wasActive !== clippingActive) {

            const planes = clippingActive ? [plane] : [];

            mesh.material.clippingPlanes = planes;

            outline.material.clippingPlanes = planes;

            mesh.material.needsUpdate = true;

            outline.material.needsUpdate = true;
        }
    }

    function clearSelection() {

        selectedBlock = null;

        outline.visible = false;

        $('#vi-selection').textContent =
            'No storage region selected.';

        $('#vi-stripe').replaceChildren();

        $('#vi-explanation').textContent =
            'Select a block to view its recovery dependencies.';
    }

    function refresh(recomputeBounds = false) {

        const { array, diskIndex } = getState();

        if (!array || !mesh.count) return;

        const total = array.stripeCount;

        const identity = [
            array.level, diskIndex, total
        ].join(':');

        $('#vi-block-number').max = String(total);

        if (identity !== previousIdentity) {

            previousIdentity = identity;

            clearSelection();

            $('#vi-block-number').value = '1';
        }

        // InstancedMesh caches its bounding sphere.
        // Recompute it when LOD changes instance positions.
        if (recomputeBounds) {

            mesh.computeBoundingSphere();
        }

        if (selectedBlock === null) return;

        if (selectedBlock >= total) {

            clearSelection();

            return;
        }

        const instanceId = regionForBlock(
            total,
            mesh.count,
            selectedBlock
        );

        const { start, end } = regionRange(
            total,
            mesh.count,
            instanceId
        );

        mesh.updateWorldMatrix(true, false);

        mesh.getMatrixAt(instanceId, instanceMatrix);

        outline.matrix.multiplyMatrices(
            mesh.matrixWorld,
            instanceMatrix
        );

        outline.matrix.scale(highlightScale);

        outline.matrixWorldNeedsUpdate = true;

        outline.visible = true;

        $('#vi-block-number').value =
            String(selectedBlock + 1);

        $('#vi-selection').textContent =
            `Disk ${diskIndex + 1} | ` +
            `Selected logical block: ` +
            `${(selectedBlock + 1).toLocaleString()} | ` +
            `Rendered region: ${instanceId + 1} | ` +
            `Region covers blocks ` +
            `${(start + 1).toLocaleString()}–` +
            `${end.toLocaleString()} ` +
            `(${(end - start).toLocaleString()} blocks).`;

        const result = inspectStripe(
            array,
            diskIndex,
            selectedBlock
        );

        const tbody = $('#vi-stripe');

        tbody.replaceChildren();

        for (const item of result.rows) {

            const row = document.createElement('tr');

            if (item.selected) {

                row.className = 'vi-selected';
            }

            const values = [
                `Disk ${item.disk}`,
                item.role,
                item.value === null
                    ? 'Unavailable'
                    : item.value.toLocaleString(),
                item.value === null
                    ? 'FAILED'
                    : 'AVAILABLE'
            ];

            values.forEach((value, index) => {

                const cell = document.createElement('td');

                cell.textContent = value;

                if (index === 3) {

                    cell.style.color =
                        item.value === null
                            ? '#f87171'
                            : '#4ade80';
                }

                row.appendChild(cell);
            });

            tbody.appendChild(row);
        }

        $('#vi-explanation').textContent =
            result.explanation;
    }

    function selectBlock(index) {

        const { array } = getState();

        if (!array || !mesh.count) return;

        if (
            !Number.isInteger(index) ||
            index < 0 ||
            index >= array.stripeCount
        ) {

            $('#vi-explanation').textContent =
                `Enter an integer from 1 to ` +
                `${array.stripeCount.toLocaleString()}.`;

            return;
        }

        selectedBlock = index;

        refresh();
    }

    // Select an individual instance using raycasting.
    const raycaster = new THREE.Raycaster();

    const pointer = new THREE.Vector2();

    const canvas = renderer.domElement;

    let downX = 0;
    let downY = 0;
    let pointerId = null;

    canvas.addEventListener('pointerdown', event => {

        if (event.button !== 0) return;

        pointerId = event.pointerId;

        downX = event.clientX;

        downY = event.clientY;
    });

    canvas.addEventListener('pointerup', event => {

        if (event.pointerId !== pointerId) return;

        pointerId = null;

        // Distinguish a click from camera rotation.
        if (
            Math.hypot(
                event.clientX - downX,
                event.clientY - downY
            ) > 5
        ) return;

        const { array } = getState();

        if (!array || !mesh.count) return;

        const bounds = canvas.getBoundingClientRect();

        pointer.x =
            (event.clientX - bounds.left) /
            bounds.width * 2 - 1;

        pointer.y =
            -(event.clientY - bounds.top) /
            bounds.height * 2 + 1;

        camera.updateMatrixWorld(true);

        raycaster.setFromCamera(pointer, camera);

        const hits = raycaster.intersectObject(
            mesh, false
        );

        // Raycasting does not automatically account
        // for material clipping. Reject hidden hits.
        const hit = hits.find(item => {

            if (!Number.isInteger(item.instanceId)) {

                return false;
            }

            if (
                clippingActive &&
                plane.distanceToPoint(item.point) < -0.00001
            ) {

                return false;
            }

            return true;
        });

        if (!hit) return;

        const { start } = regionRange(
            array.stripeCount,
            mesh.count,
            hit.instanceId
        );

        selectBlock(start);
    });

    canvas.addEventListener('pointercancel', () => {
        pointerId = null;
    });

    $('#vi-axis').onchange = updateClipping;

    $('#vi-position').oninput = updateClipping;

    $('#vi-invert').onchange = updateClipping;

    $('#vi-reset').onclick = () => {

        $('#vi-axis').value = 'none';

        $('#vi-position').value = '100';

        $('#vi-invert').checked = false;

        updateClipping();
    };

    $('#vi-find').onclick = () => {

        const raw = $('#vi-block-number').value;

        selectBlock(
            raw === '' ? NaN : Number(raw) - 1
        );
    };

    $('#vi-block-number').addEventListener(
        'keydown',
        event => {

            if (event.key === 'Enter') {

                event.preventDefault();

                $('#vi-find').click();
            }
        }
    );

    $('#vi-clear').onclick = clearSelection;

    updateClipping();

    return {
        refresh,
        clearSelection
    };
}
