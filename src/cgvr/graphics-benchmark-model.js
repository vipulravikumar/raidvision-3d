export const MAX_REGIONS = 4096;

export function detailForDistance(distance) {

    if (distance < 10) return 4096;

    if (distance < 18) return 1024;

    return 256;
}

export function buildBenchmarkPlan() {

    const cases = [];

    const distances = [8, 14, 24];

    for (const distance of distances) {

        cases.push({

            method: 'Conventional Meshes',

            distance,

            regions: MAX_REGIONS,

            instanced: false
        });

        cases.push({

            method: 'GPU Instancing',

            distance,

            regions: MAX_REGIONS,

            instanced: true
        });

        cases.push({

            method: 'Adaptive LOD',

            distance,

            regions: detailForDistance(distance),

            instanced: true
        });
    }

    return cases;
}

export function summarizeFrames(intervals) {

    if (!intervals.length) {

        throw new Error('No frame measurements');
    }

    if (intervals.some(value =>
        !Number.isFinite(value) || value <= 0
    )) {

        throw new Error('Invalid frame measurements');
    }

    const sorted = [...intervals].sort(
        (a, b) => a - b
    );

    const average =
        intervals.reduce((a, b) => a + b, 0)
        / intervals.length;

    const p95Index =
        Math.ceil(sorted.length * 0.95) - 1;

    return {

        average,

        fps: 1000 / average,

        p95: sorted[p95Index],

        minimum: sorted[0],

        maximum: sorted.at(-1)
    };
}

export function percentageReduction(before, after) {

    return before > 0

        ? (before - after) / before * 100

        : 0;
}

export function exportBenchmarkCSV(results) {

    const headers = [

        'trial',

        'method',

        'camera_distance',

        'rendered_regions',

        'average_fps',

        'average_frame_ms',

        'p95_frame_ms',

        'cpu_render_submission_ms',

        'draw_calls',

        'triangles',

        'scene_construction_ms'
    ];

    const rows = results.map(result => [

        result.trial,

        result.method,

        result.distance,

        result.regions,

        result.fps.toFixed(3),

        result.average.toFixed(3),

        result.p95.toFixed(3),

        result.submission.toFixed(3),

        result.drawCalls,

        result.triangles,

        result.buildTime.toFixed(3)
    ]);

    return [

        headers.join(','),

        ...rows.map(row => row.join(','))

    ].join('\n');
}
