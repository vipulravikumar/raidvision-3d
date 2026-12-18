import * as THREE from 'three';

import {

    buildBenchmarkPlan,

    summarizeFrames,

    percentageReduction,

    exportBenchmarkCSV

} from './graphics-benchmark-model.js';

export function createGraphicsBenchmark(
    panel,
    {
        suspend = () => {},
        resume = () => {}
    } = {}
) {

    const button = document.createElement('button');

    button.textContent =
        'Open Graphics Performance Lab';

    panel.querySelector('.dc-toolbar')
        .appendChild(button);

    const root = document.createElement('section');

    root.className = 'gb-panel';

    root.hidden = true;

    root.innerHTML = `
        <div class="gb-heading">

            <h2>CGVR Graphics Performance Laboratory</h2>

            <button id="gb-close">
                Close Laboratory
            </button>

        </div>

        <p class="gb-note">

            Experimental comparison of conventional meshes,
            GPU instancing and distance-based adaptive LOD.

            All methods use the same camera positions,
            lighting and fixed rendering resolution.

        </p>

        <div class="gb-actions">

            <button id="gb-run">
                Run Graphics Benchmark
            </button>

            <button id="gb-cancel" disabled>
                Stop Benchmark
            </button>

            <button id="gb-export" disabled>
                Export Graphics Results (CSV)
            </button>

        </div>

        <div class="gb-progress">

            <div id="gb-progress-bar"></div>

        </div>

        <div id="gb-status">

            Ready to run graphics experiments.

        </div>

        <div id="gb-surface"></div>

        <div class="gb-stats">

            <div>
                <small>CURRENT METHOD</small>
                <strong id="gb-method">--</strong>
            </div>

            <div>
                <small>RENDERED REGIONS</small>
                <strong id="gb-regions">--</strong>
            </div>

            <div>
                <small>DRAW CALLS</small>
                <strong id="gb-draws">--</strong>
            </div>

            <div>
                <small>AVERAGE FPS</small>
                <strong id="gb-fps">--</strong>
            </div>

        </div>

        <h3>Experimental Comparison</h3>

        <div class="gb-table-wrap">

            <table class="gb-table">

                <thead>

                    <tr>

                        <th>Trial</th>
                        <th>Method</th>
                        <th>Distance</th>
                        <th>Regions</th>
                        <th>FPS</th>
                        <th>Frame ms</th>
                        <th>P95 ms</th>
                        <th>CPU Submit ms</th>
                        <th>Draw Calls</th>
                        <th>Triangles</th>
                        <th>Build ms</th>

                    </tr>

                </thead>

                <tbody id="gb-results"></tbody>

            </table>

        </div>

        <h3>Rendering Optimization Analysis</h3>

        <div id="gb-analysis">

            Run the experiment to generate actual results.

        </div>

        <p class="gb-note">

            This controlled benchmark measures rendering of
            representative storage cubes, not RAID recovery
            speed. It uses a fixed 640 x 360 resolution.
            FPS can be limited by monitor refresh rate.

            CPU submission time is not direct GPU execution
            time. LOD measurements are steady-state
            measurements at fixed camera distances.

        </p>
    `;

    panel.appendChild(root);

    const $ = selector =>
        root.querySelector(selector);

    let renderer = null;

    let busy = false;

    let cancelled = false;

    let results = [];

    const WIDTH = 640;

    const HEIGHT = 360;

    const WARMUP = 10;

    const SAMPLE_FRAMES = 30;

    const TRIALS = 2;

    const nextFrame = () =>
        new Promise(resolve =>
            requestAnimationFrame(resolve)
        );

    function initialize() {

        if (renderer) return;

        renderer = new THREE.WebGLRenderer({

            antialias: true,

            powerPreference: 'high-performance'
        });

        // Fixed internal resolution for fair comparison.

        renderer.setPixelRatio(1);

        renderer.setSize(
            WIDTH,
            HEIGHT,
            false
        );

        $('#gb-surface').appendChild(
            renderer.domElement
        );
    }

    function createTestScene(config) {

        const started = performance.now();

        const scene = new THREE.Scene();

        scene.background =
            new THREE.Color(0x08111f);

        const camera = new THREE.PerspectiveCamera(

            48,

            WIDTH / HEIGHT,

            0.1,

            100
        );

        camera.position.set(0.7, 0.55, 1);

        camera.position.normalize();

        camera.position.multiplyScalar(
            config.distance
        );

        camera.lookAt(0, 0, 0);

        scene.add(

            new THREE.HemisphereLight(
                0xc7e5ff,
                0x172033,
                2.2
            )
        );

        const light = new THREE.DirectionalLight(
            0xffffff,
            2.3
        );

        light.position.set(8, 10, 7);

        scene.add(light);

        // Same geometry and material for all methods.

        const geometry = new THREE.BoxGeometry(
            1, 1, 1
        );

        const material = new THREE.MeshStandardMaterial({

            color: 0x2563eb,

            roughness: 0.55,

            metalness: 0.15
        });

        const regions = config.regions;

        const side = Math.ceil(
            Math.cbrt(regions)
        );

        const depth = Math.ceil(
            regions / (side * side)
        );

        const spacing = 5.8 / side;

        const scale = spacing * 0.78;

        const dummy = new THREE.Object3D();

        let instanced = null;

        if (config.instanced) {

            instanced = new THREE.InstancedMesh(

                geometry,

                material,

                regions
            );

            instanced.frustumCulled = false;

            scene.add(instanced);
        }

        for (let i = 0; i < regions; i++) {

            const x = i % side;

            const z =
                Math.floor(i / side) % side;

            const y =
                Math.floor(i / (side * side));

            dummy.position.set(

                (x - (side - 1) / 2) * spacing,

                (y - (depth - 1) / 2) * spacing,

                (z - (side - 1) / 2) * spacing
            );

            dummy.scale.setScalar(scale);

            dummy.updateMatrix();

            if (instanced) {

                instanced.setMatrixAt(
                    i,
                    dummy.matrix
                );

            } else {

                const cube = new THREE.Mesh(

                    geometry,

                    material
                );

                cube.position.copy(
                    dummy.position
                );

                cube.scale.copy(
                    dummy.scale
                );

                // Disable culling in both modes
                // to isolate rendering architecture.

                cube.frustumCulled = false;

                scene.add(cube);
            }
        }

        if (instanced) {

            instanced.instanceMatrix.needsUpdate =
                true;
        }

        scene.updateMatrixWorld(true);

        const buildTime =
            performance.now() - started;

        function dispose() {

            instanced?.dispose();

            geometry.dispose();

            material.dispose();

            scene.clear();
        }

        return {

            scene,

            camera,

            buildTime,

            dispose
        };
    }

    function ensureRunning() {

        if (
            cancelled ||
            root.hidden ||
            panel.hidden
        ) {

            throw new Error(
                'Benchmark cancelled'
            );
        }

        if (document.hidden) {

            throw new Error(
                'Browser tab is hidden. Please rerun.'
            );
        }
    }

    async function measure(config, trial) {

        ensureRunning();

        const test = createTestScene(config);

        const intervals = [];

        const submissionTimes = [];

        let previousFrame = null;

        let drawCalls = 0;

        let triangles = 0;

        try {

            for (

                let frame = 0;

                frame <= WARMUP + SAMPLE_FRAMES;

                frame++

            ) {

                const timestamp = await nextFrame();

                ensureRunning();

                const started = performance.now();

                renderer.render(
                    test.scene,
                    test.camera
                );

                const submission =
                    performance.now() - started;

                // Exclude warm-up frames.

                if (
                    frame > WARMUP &&
                    previousFrame !== null
                ) {

                    intervals.push(
                        timestamp - previousFrame
                    );

                    submissionTimes.push(
                        submission
                    );

                    drawCalls =
                        renderer.info.render.calls;

                    triangles =
                        renderer.info.render.triangles;
                }

                previousFrame = timestamp;
            }

            const statistics =
                summarizeFrames(intervals);

            return {

                ...config,

                ...statistics,

                trial,

                drawCalls,

                triangles,

                buildTime: test.buildTime,

                submission:

                    submissionTimes.reduce(
                        (a, b) => a + b, 0
                    ) / submissionTimes.length
            };

        } finally {

            test.dispose();
        }
    }

    function appendResult(result) {

        const row = document.createElement('tr');

        const values = [

            result.trial,

            result.method,

            result.distance,

            result.regions.toLocaleString(),

            result.fps.toFixed(2),

            result.average.toFixed(2),

            result.p95.toFixed(2),

            result.submission.toFixed(3),

            result.drawCalls.toLocaleString(),

            result.triangles.toLocaleString(),

            result.buildTime.toFixed(2)
        ];

        for (const value of values) {

            const cell =
                document.createElement('td');

            cell.textContent = value;

            row.appendChild(cell);
        }

        $('#gb-results').appendChild(row);

        $('#gb-fps').textContent =
            result.fps.toFixed(1) + ' FPS';

        $('#gb-draws').textContent =
            result.drawCalls.toLocaleString();
    }

    function averageMetric(rows, metric) {

        return rows.reduce(

            (sum, row) => sum + row[metric],

            0

        ) / rows.length;
    }

    function groupFor(method, distance) {

        return results.filter(result =>

            result.method === method &&

            result.distance === distance
        );
    }

    function generateAnalysis() {

        const analysis = $('#gb-analysis');

        analysis.replaceChildren();

        for (const distance of [8, 14, 24]) {

            const baseline = groupFor(
                'Conventional Meshes',
                distance
            );

            const instanced = groupFor(
                'GPU Instancing',
                distance
            );

            const adaptive = groupFor(
                'Adaptive LOD',
                distance
            );

            if (
                !baseline.length ||
                !instanced.length ||
                !adaptive.length
            ) continue;

            const conventionalCalls =
                averageMetric(
                    baseline,
                    'drawCalls'
                );

            const instancedCalls =
                averageMetric(
                    instanced,
                    'drawCalls'
                );

            const drawReduction =
                percentageReduction(
                    conventionalCalls,
                    instancedCalls
                );

            const lodReduction =
                percentageReduction(

                    averageMetric(
                        instanced,
                        'triangles'
                    ),

                    averageMetric(
                        adaptive,
                        'triangles'
                    )
                );

            const conventionalFrame =
                averageMetric(
                    baseline,
                    'average'
                );

            const instancedFrame =
                averageMetric(
                    instanced,
                    'average'
                );

            const frameReduction =
                percentageReduction(
                    conventionalFrame,
                    instancedFrame
                );

            const item =
                document.createElement('p');

            item.textContent =

                `Camera distance ${distance}: ` +

                `GPU instancing reduced draw calls ` +

                `by ${drawReduction.toFixed(2)}%. ` +

                `Frame interval changed by ` +

                `${frameReduction.toFixed(2)}% ` +

                `(positive means improvement). ` +

                `Adaptive LOD reduced submitted ` +

                `triangles by ${lodReduction.toFixed(2)}% ` +

                `compared with fixed high detail.`;

            analysis.appendChild(item);
        }

        if (!analysis.children.length) {

            analysis.textContent =
                'Insufficient completed comparisons.';
        }
    }

    async function runBenchmark() {

        if (busy) return;

        busy = true;

        cancelled = false;

        results = [];

        $('#gb-results').replaceChildren();

        $('#gb-analysis').textContent =
            'Collecting real rendering measurements...';

        $('#gb-run').disabled = true;

        $('#gb-cancel').disabled = false;

        $('#gb-export').disabled = true;

        $('#gb-progress-bar').style.width =
            '0%';

        let suspended = false;

        try {

            initialize();

            suspend();

            suspended = true;

            const plan = buildBenchmarkPlan();

            const total = plan.length * TRIALS;

            let completed = 0;

            for (

                let trial = 1;

                trial <= TRIALS;

                trial++

            ) {

                // Reverse ordering in the second trial
                // to reduce systematic ordering effects.

                const ordered = trial === 1

                    ? plan

                    : [...plan].reverse();

                for (const config of ordered) {

                    ensureRunning();

                    $('#gb-method').textContent =
                        config.method;

                    $('#gb-regions').textContent =
                        config.regions.toLocaleString();

                    $('#gb-status').textContent =

                        `Trial ${trial}/${TRIALS} | ` +

                        `${config.method} | ` +

                        `Camera distance ${config.distance} | ` +

                        `Experiment ${completed + 1}/${total}`;

                    const result = await measure(

                        config,

                        trial
                    );

                    results.push(result);

                    appendResult(result);

                    completed++;

                    $('#gb-progress-bar').style.width =

                        `${completed / total * 100}%`;
                }
            }

            generateAnalysis();

            $('#gb-status').textContent =

                `Benchmark completed: ${results.length} ` +

                `experimental measurements.`;

        } catch (error) {

            $('#gb-status').textContent =
                error.message;

            if (results.length) {

                generateAnalysis();
            }

        } finally {

            if (suspended) resume();

            busy = false;

            $('#gb-run').disabled = false;

            $('#gb-cancel').disabled = true;

            $('#gb-export').disabled =
                results.length === 0;
        }
    }

    function exportResults() {

        if (!results.length) return;

        const csv = exportBenchmarkCSV(results);

        const blob = new Blob(

            [csv],

            { type: 'text/csv;charset=utf-8' }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');

        link.href = url;

        link.download =
            'raidvision-cgvr-benchmark.csv';

        document.body.appendChild(link);

        link.click();

        link.remove();

        setTimeout(
            () => URL.revokeObjectURL(url),
            1000
        );
    }

    function open() {

        root.hidden = false;

        try {

            initialize();

            root.scrollIntoView({

                behavior: 'smooth',

                block: 'start'
            });

        } catch (error) {

            $('#gb-status').textContent =
                'Graphics initialization error: ' +
                error.message;
        }
    }

    function close() {

        cancelled = true;

        root.hidden = true;
    }

    button.onclick = open;

    $('#gb-run').onclick = runBenchmark;

    $('#gb-cancel').onclick = () => {

        cancelled = true;
    };

    $('#gb-close').onclick = close;

    $('#gb-export').onclick = exportResults;

    return { close };
}
