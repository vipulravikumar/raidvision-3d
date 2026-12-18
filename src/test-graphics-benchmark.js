import assert from 'node:assert/strict';

import {

    detailForDistance,

    buildBenchmarkPlan,

    summarizeFrames,

    percentageReduction,

    exportBenchmarkCSV

} from './cgvr/graphics-benchmark-model.js';

let passed = 0;

function test(name, fn) {

    fn();

    passed++;

    console.log('PASS:', name);
}

test('Adaptive LOD selects correct detail', () => {

    assert.equal(
        detailForDistance(8),
        4096
    );

    assert.equal(
        detailForDistance(14),
        1024
    );

    assert.equal(
        detailForDistance(24),
        256
    );
});

test('Benchmark contains all nine configurations', () => {

    const plan = buildBenchmarkPlan();

    assert.equal(plan.length, 9);

    for (const distance of [8, 14, 24]) {

        assert.equal(

            plan.filter(
                item => item.distance === distance
            ).length,

            3
        );
    }
});

test('Conventional and instanced workloads are identical', () => {

    const plan = buildBenchmarkPlan();

    for (const distance of [8, 14, 24]) {

        const baseline = plan.find(item =>

            item.distance === distance &&

            item.method === 'Conventional Meshes'
        );

        const instanced = plan.find(item =>

            item.distance === distance &&

            item.method === 'GPU Instancing'
        );

        assert.equal(
            baseline.regions,
            instanced.regions
        );

        assert.equal(baseline.instanced, false);

        assert.equal(instanced.instanced, true);
    }
});

test('Frame statistics are mathematically correct', () => {

    const result = summarizeFrames([
        10, 20, 30, 40
    ]);

    assert.equal(result.average, 25);

    assert.equal(result.fps, 40);

    assert.equal(result.p95, 40);

    assert.equal(result.minimum, 10);

    assert.equal(result.maximum, 40);

    assert.throws(
        () => summarizeFrames([])
    );

    assert.throws(
        () => summarizeFrames([0])
    );
});

test('Rendering reduction is calculated correctly', () => {

    assert.equal(

        percentageReduction(4096, 1024),

        75
    );

    assert.equal(

        percentageReduction(4096, 256),

        93.75
    );
});

test('Benchmark CSV contains required measurements', () => {

    const csv = exportBenchmarkCSV([{

        trial: 1,

        method: 'GPU Instancing',

        distance: 8,

        regions: 4096,

        fps: 60,

        average: 16.667,

        p95: 17,

        submission: 1.2,

        drawCalls: 1,

        triangles: 49152,

        buildTime: 4
    }]);

    assert.match(csv, /average_fps/);

    assert.match(csv, /draw_calls/);

    assert.match(csv, /GPU Instancing/);

    assert.equal(
        csv.split('\n').length,
        2
    );
});

console.log(

    `\n${passed}/6 Graphics Benchmark Tests Passed.`
);
