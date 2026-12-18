import * as THREE from 'three';

import {
    OrbitControls
} from 'three/addons/controls/OrbitControls.js';

import {
    createHistory
} from './history-model.js';

import {
    RECOVERY_EVENT
} from './recovery-flow-model.js';

export function createHistoryView(panel) {

    const history = createHistory();

    const button = document.createElement('button');

    button.textContent = 'Open Recovery Timeline';

    panel.querySelector('.dc-toolbar').appendChild(button);

    const root = document.createElement('section');

    root.className = 'hv-panel';
    root.hidden = true;

    root.innerHTML = `
        <div class="hv-heading">
            <h2>Historical Storage Replay</h2>
            <button id="hv-close">Close Timeline</button>
        </div>

        <p class="hv-note">
            Explore recorded RAID states without changing
            the live storage array.
        </p>

        <div class="hv-controls">

            <button id="hv-first">First Event</button>

            <button id="hv-back">Previous</button>

            <button id="hv-play">Play</button>

            <button id="hv-next">Next</button>

            <button id="hv-last">Latest Event</button>

            <select id="hv-speed">
                <option value="0.5">0.5x Speed</option>
                <option value="1" selected>1x Speed</option>
                <option value="2">2x Speed</option>
                <option value="4">4x Speed</option>
            </select>

        </div>

        <input
            id="hv-slider"
            type="range"
            min="0"
            max="0"
            value="0"
            step="1"
        >

        <div id="hv-position">No events recorded</div>

        <div id="hv-surface"></div>

        <div class="hv-legend">
            <span><i style="background:#22c55e"></i>Healthy</span>
            <span><i style="background:#ef4444"></i>Failed</span>
            <span><i style="background:#38bdf8"></i>Recovered</span>
        </div>

        <div class="hv-stats">

            <div>
                <small>RAID CONFIGURATION</small>
                <strong id="hv-raid">--</strong>
            </div>

            <div>
                <small>BLOCKS PER DISK</small>
                <strong id="hv-blocks">--</strong>
            </div>

            <div>
                <small>HEALTHY DISKS</small>
                <strong id="hv-healthy">--</strong>
            </div>

            <div>
                <small>PROCESSOR USED</small>
                <strong id="hv-processor">--</strong>
            </div>

        </div>

        <div id="hv-details"></div>

        <div class="hv-actions">
            <button id="hv-export">Export History (JSON)</button>
            <button id="hv-clear">Clear History</button>
            <button id="hv-reset-camera">Reset Camera</button>
        </div>

        <div class="hv-table-wrap">

            <table class="hv-table">

                <thead>
                    <tr>
                        <th>Event</th>
                        <th>Elapsed Time</th>
                        <th>Description</th>
                        <th>Processor</th>
                    </tr>
                </thead>

                <tbody id="hv-events"></tbody>

            </table>

        </div>

        <p class="hv-note">
            Recorded timestamps reflect actual event times.
            Playback advances one event per second at 1x
            speed, regardless of the original time gap.
            History contains status snapshots and recovery
            metadata, not complete historical disk contents.
        </p>

    `;

    panel.appendChild(root);

    const $ = id => root.querySelector(id);

    let liveArray = null;
    let events = [];
    let index = 0;
    let timer = null;

    let renderer = null;
    let scene = null;
    let camera = null;
    let controls = null;
    let routeGroup = null;

    const nodes = [];

    const colors = {

        healthy: 0x22c55e,

        failed: 0xef4444,

        recovered: 0x38bdf8,

        inactive: 0x334155
    };

    const controllerPosition =
        new THREE.Vector3(0, 0.7, -1.8);

    const cpuPosition =
        new THREE.Vector3(-2.8, 0.7, 1.5);

    const gpuPosition =
        new THREE.Vector3(2.8, 0.7, 1.5);

    let cpuNode = null;
    let gpuNode = null;

    function makeBox(w, h, d, color, position) {

        const mesh = new THREE.Mesh(

            new THREE.BoxGeometry(w, h, d),

            new THREE.MeshStandardMaterial({
                color,
                metalness: 0.25,
                roughness: 0.45
            })
        );

        mesh.position.copy(position);

        scene.add(mesh);

        return mesh;
    }

    function label(text, position, width = 2.5) {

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

        sprite.scale.set(width, 0.48, 1);

        scene.add(sprite);

        return sprite;
    }

    function initialize() {

        scene = new THREE.Scene();

        scene.background =
            new THREE.Color(0x08111f);

        camera = new THREE.PerspectiveCamera(
            48, 1, 0.1, 100
        );

        renderer = new THREE.WebGLRenderer({
            antialias: true
        });

        renderer.setPixelRatio(
            Math.min(window.devicePixelRatio, 1.5)
        );

        $('#hv-surface').appendChild(
            renderer.domElement
        );

        controls = new OrbitControls(
            camera,
            renderer.domElement
        );

        controls.enableDamping = false;

        controls.minDistance = 5;

        controls.maxDistance = 35;

        scene.add(
            new THREE.HemisphereLight(
                0xc7e5ff, 0x172033, 2.2
            )
        );

        const light = new THREE.DirectionalLight(
            0xffffff, 2.4
        );

        light.position.set(6, 12, 8);

        scene.add(light);

        scene.add(
            new THREE.GridHelper(
                20, 24, 0x355773, 0x24384d
            )
        );

        // Historical storage disk models.

        for (let i = 0; i < 4; i++) {

            const position = new THREE.Vector3(
                (i - 1.5) * 3,
                0.8,
                -5
            );

            const mesh = makeBox(
                2.4, 1.4, 2,
                colors.healthy,
                position
            );

            const title = label(
                `DISK ${i + 1}`,

                new THREE.Vector3(
                    position.x, 2, position.z
                )
            );

            nodes.push({
                mesh,
                title,
                position
            });
        }

        makeBox(
            4.6, 0.8, 1.5,
            0x475569,
            controllerPosition
        );

        label(
            'STORAGE CONTROLLER',

            new THREE.Vector3(0, 1.5, -1.8),

            4.5
        );

        cpuNode = makeBox(
            2.6, 1, 1.6,
            colors.inactive,
            cpuPosition
        );

        gpuNode = makeBox(
            2.6, 1, 1.6,
            colors.inactive,
            gpuPosition
        );

        label(
            'CPU',
            new THREE.Vector3(-2.8, 1.7, 1.5)
        );

        label(
            'GPU',
            new THREE.Vector3(2.8, 1.7, 1.5)
        );

        routeGroup = new THREE.Group();

        scene.add(routeGroup);

        controls.addEventListener(
            'change', render
        );

        new ResizeObserver(resize).observe(
            $('#hv-surface')
        );

        resetCamera();

        resize();
    }

    function render() {

        if (
            !renderer ||
            root.hidden ||
            panel.hidden
        ) return;

        renderer.render(scene, camera);
    }

    function resize() {

        if (!renderer || root.hidden) return;

        const surface = $('#hv-surface');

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

        render();
    }

    function resetCamera() {

        if (!camera) return;

        camera.position.set(10, 12, 14);

        controls.target.set(0, 0.7, -2);

        controls.update();

        render();
    }

    function clearRoutes() {

        if (!routeGroup) return;

        for (const line of [...routeGroup.children]) {

            routeGroup.remove(line);

            line.geometry.dispose();

            line.material.dispose();
        }
    }

    function addRoute(from, to, color) {

        const start = from.clone();

        const end = to.clone();

        start.y += 0.5;

        end.y += 0.5;

        const middle = start.clone()
            .add(end)
            .multiplyScalar(0.5);

        middle.y += 2;

        const curve =
            new THREE.QuadraticBezierCurve3(
                start, middle, end
            );

        const line = new THREE.Line(

            new THREE.BufferGeometry()
                .setFromPoints(
                    curve.getPoints(48)
                ),

            new THREE.LineBasicMaterial({
                color
            })
        );

        routeGroup.add(line);
    }

    function drawHistoricalState(entry) {

        if (!renderer || !entry) return;

        clearRoutes();

        nodes.forEach((node, i) => {

            const visible =
                i < entry.state.disks.length;

            node.mesh.visible = visible;

            node.title.visible = visible;

            if (!visible) return;

            let color =
                entry.state.disks[i] === 'failed'
                    ? colors.failed
                    : colors.healthy;

            if (entry.recovery?.target === i) {

                color = colors.recovered;
            }

            node.mesh.material.color.setHex(
                color
            );

            node.mesh.material.emissive.setHex(
                color
            );

            node.mesh.material.emissiveIntensity =
                0.12;
        });

        cpuNode.material.color.setHex(
            colors.inactive
        );

        gpuNode.material.color.setHex(
            colors.inactive
        );

        if (entry.recovery) {

            const isCPU =
                entry.recovery.processor === 'CPU';

            const processorPosition = isCPU
                ? cpuPosition
                : gpuPosition;

            const processorMesh = isCPU
                ? cpuNode
                : gpuNode;

            const routeColor = isCPU
                ? 0x4ade80
                : 0x38bdf8;

            processorMesh.material.color.setHex(
                routeColor
            );

            for (const source of entry.recovery.sources) {

                if (!nodes[source]) continue;

                addRoute(
                    nodes[source].position,
                    controllerPosition,
                    routeColor
                );
            }

            addRoute(
                controllerPosition,
                processorPosition,
                routeColor
            );

            const target =
                nodes[entry.recovery.target];

            if (target) {

                addRoute(
                    processorPosition,
                    target.position,
                    routeColor
                );
            }
        }

        render();
    }

    function formatTime(ms) {

        const seconds = Math.floor(ms / 1000);

        const minutes = Math.floor(seconds / 60);

        const remainder = seconds % 60;

        return `${minutes}:` +
            String(remainder).padStart(2, '0') +
            '.' +
            String(Math.floor(ms % 1000))
                .padStart(3, '0');
    }

    function showEvent(nextIndex) {

        if (!events.length) {

            $('#hv-position').textContent =
                'No recorded events.';

            return;
        }

        index = Math.max(
            0,
            Math.min(events.length - 1, nextIndex)
        );

        const entry = events[index];

        $('#hv-slider').max =
            String(events.length - 1);

        $('#hv-slider').value = String(index);

        $('#hv-position').textContent =
            `Event ${index + 1} of ${events.length} | ` +
            `Recorded at ${formatTime(entry.elapsedMs)}`;

        $('#hv-raid').textContent =
            `RAID ${entry.state.level}`;

        $('#hv-blocks').textContent =
            entry.state.blocks.toLocaleString();

        $('#hv-healthy').textContent =
            entry.state.disks.filter(
                status => status === 'healthy'
            ).length +
            '/' +
            entry.state.disks.length;

        $('#hv-processor').textContent =
            entry.recovery?.processor || '--';

        let details = entry.description;

        if (entry.recovery) {

            const recovery = entry.recovery;

            details +=
                ` | Mode: ${recovery.mode}` +
                ` | Recommended: ${recovery.recommended}`;

            details += recovery.fallback
                ? ' | CPU fallback occurred'
                : '';

            if (recovery.computeTime !== null) {

                details +=
                    ` | Computation time: ` +
                    `${recovery.computeTime.toFixed(3)} ms`;
            }
        }

        $('#hv-details').textContent = details;

        for (const row of $('#hv-events').rows) {

            row.classList.toggle(
                'hv-selected',
                Number(row.dataset.index) === index
            );
        }

        drawHistoricalState(entry);
    }

    function rebuildTable() {

        const tbody = $('#hv-events');

        tbody.replaceChildren();

        events.forEach((entry, i) => {

            const row = document.createElement('tr');

            row.dataset.index = String(i);

            const values = [
                entry.id,
                formatTime(entry.elapsedMs),
                entry.description,
                entry.recovery?.processor || '--'
            ];

            for (const value of values) {

                const cell = document.createElement('td');

                cell.textContent = value;

                row.appendChild(cell);
            }

            row.onclick = () => {

                pause();

                showEvent(i);
            };

            tbody.appendChild(row);
        });
    }

    function synchronize() {

        const wasAtLatest =
            index >= events.length - 1;

        const selectedId =
            events[index]?.id;

        events = history.list();

        if (!root.hidden) {

            rebuildTable();
        }

        const matchingIndex = events.findIndex(
            entry => entry.id === selectedId
        );

        index = wasAtLatest
            ? Math.max(0, events.length - 1)
            : Math.max(0, matchingIndex);

        if (!root.hidden) {

            showEvent(index);
        }
    }

    function pause() {

        if (timer !== null) {

            clearInterval(timer);
        }

        timer = null;

        $('#hv-play').textContent = 'Play';
    }

    function play() {

        if (timer !== null) {

            pause();

            return;
        }

        if (events.length < 2) return;

        if (index === events.length - 1) {

            showEvent(0);
        }

        const speed = Number(
            $('#hv-speed').value
        );

        $('#hv-play').textContent = 'Pause';

        timer = setInterval(() => {

            if (
                index >= events.length - 1 ||
                root.hidden ||
                panel.hidden
            ) {

                pause();

                return;
            }

            showEvent(index + 1);

            if (index === events.length - 1) {

                pause();
            }

        }, 1000 / speed);
    }

    function open() {

        root.hidden = false;

        try {

            if (!renderer) initialize();

            events = history.list();

            rebuildTable();

            resize();

            showEvent(
                Math.max(0, events.length - 1)
            );

            root.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });

        } catch (error) {

            $('#hv-details').textContent =
                'Timeline error: ' + error.message;

            console.error(error);
        }
    }

    function close() {

        pause();

        root.hidden = true;
    }

    function exportHistory() {

        const data = {

            project: 'RAIDVision 3D',

            formatVersion: 1,

            scope: 'Storage state and recovery metadata',

            events: history.list()
        };

        const blob = new Blob(
            [JSON.stringify(data, null, 2)],

            { type: 'application/json' }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');

        link.href = url;

        link.download =
            'raidvision-recovery-history.json';

        document.body.appendChild(link);

        link.click();

        link.remove();

        setTimeout(
            () => URL.revokeObjectURL(url),
            1000
        );
    }

    // Record actual completed recovery events.

    document.addEventListener(
        RECOVERY_EVENT,

        event => {

            const { array, record } =
                event.detail;

            if (history.recordRecovery(array, record)) {

                synchronize();
            }
        }
    );

    button.onclick = open;

    $('#hv-close').onclick = close;

    $('#hv-play').onclick = play;

    $('#hv-first').onclick = () => {

        pause();

        showEvent(0);
    };

    $('#hv-back').onclick = () => {

        pause();

        showEvent(index - 1);
    };

    $('#hv-next').onclick = () => {

        pause();

        showEvent(index + 1);
    };

    $('#hv-last').onclick = () => {

        pause();

        showEvent(events.length - 1);
    };

    $('#hv-slider').oninput = event => {

        pause();

        showEvent(Number(event.target.value));
    };

    $('#hv-speed').onchange = () => {

        if (timer !== null) {

            pause();

            play();
        }
    };

    $('#hv-export').onclick = exportHistory;

    $('#hv-reset-camera').onclick = resetCamera;

    $('#hv-clear').onclick = () => {

        if (!window.confirm(
            'Clear recorded history? Live RAID data will not change.'
        )) return;

        pause();

        history.clear(liveArray);

        events = history.list();

        index = 0;

        rebuildTable();

        showEvent(0);
    };

    return {

        update(array) {

            liveArray = array;

            if (history.observe(array)) {

                synchronize();
            }
        },

        close
    };
}
