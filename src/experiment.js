
// RAIDVision 3D v2.0
// Comparative recovery experiments

import { createArray } from './raid.js';

import {
    xorCPU,
    xorGPU
} from './gpu.js';

import {
    adaptiveRecover,
    verifyRecovery,
    recommendProcessor
} from './adaptive.js';

// Workloads not used during calibration

export const experimentSizes = [
    8192,
    131072,
    524288,
    1572864
];

function median(values) {
    if (!values.length) return null;

    const sorted = [...values].sort(
        (a, b) => a - b
    );

    return sorted[Math.floor(sorted.length / 2)];
}

export async function runExperiments(
    profile,
    onProgress = () => {}
) {
    const results = [];

    for (const count of experimentSizes) {
        onProgress(count);

        await new Promise(
            resolve => setTimeout(resolve, 0)
        );

        const storage = createArray(5, count);

        const original = storage.disks[0];

        const healthy = storage.disks.slice(1);

        const [a, b, c] = healthy;

        const cpuTimes = [];
        const gpuTimes = [];
        const adaptiveTimes = [];

        const processors = new Set();

        let fallbackCount = 0;
        let gpuFailed = false;

        const decision = recommendProcessor(
            profile, count
        );

        // Execute each recovery strategy

        async function measure(mode, record) {
            if (
                mode === 'GPU' &&
                (!profile.gpuAvailable || gpuFailed)
            ) {
                return;
            }

            let recovered;
            let elapsed;

            const start = performance.now();

            if (mode === 'CPU') {
                recovered = xorCPU(a, b, c);

                if (!verifyRecovery(a, b, c, recovered)) {
                    throw new Error(
                        'CPU parity verification failed'
                    );
                }

                elapsed = performance.now() - start;
            }

            if (mode === 'GPU') {
                try {
                    recovered = await xorGPU(a, b, c);

                    if (!verifyRecovery(
                        a, b, c, recovered
                    )) {
                        throw new Error(
                            'GPU parity verification failed'
                        );
                    }

                    elapsed = performance.now() - start;

                } catch {
                    gpuFailed = true;
                    return;
                }
            }

            if (mode === 'Adaptive') {
                const recovery = await adaptiveRecover(
                    healthy,
                    profile
                );

                elapsed = performance.now() - start;

                recovered = recovery.result;

                if (record) {
                    processors.add(recovery.processor);

                    if (recovery.fallback) {
                        fallbackCount++;
                    }
                }
            }

            // Independent correctness verification
            // against the original disk

            if (
                recovered.length !== original.length ||
                !original.every(
                    (value, i) => value === recovered[i]
                )
            ) {
                if (mode === 'GPU') {
                    gpuFailed = true;
                    return;
                }

                throw new Error(
                    mode + ' reconstruction failed'
                );
            }

            if (!record) return;

            if (mode === 'CPU') {
                cpuTimes.push(elapsed);
            }

            if (mode === 'GPU') {
                gpuTimes.push(elapsed);
            }

            if (mode === 'Adaptive') {
                adaptiveTimes.push(elapsed);
            }
        }

        // Warm up each strategy

        const modes = [
            'CPU', 'GPU', 'Adaptive'
        ];

        for (const mode of modes) {
            await measure(mode, false);
        }

        // Five measured trials
        // Rotate execution order to reduce order bias

        for (let run = 0; run < 5; run++) {
            for (let j = 0; j < modes.length; j++) {
                const mode = modes[
                    (run + j) % modes.length
                ];

                await measure(mode, true);
            }
        }

        const cpuTime = median(cpuTimes);

        const gpuTime =
            gpuFailed || gpuTimes.length !== 5
                ? null
                : median(gpuTimes);

        const adaptiveTime = median(adaptiveTimes);

        const fastest = gpuTime === null
            ? 'CPU only available'
            : cpuTime <= gpuTime
                ? 'CPU'
                : 'GPU';

        const selectionMatches =
            gpuTime === null
                ? 'N/A'
                : decision.processor === fastest
                    ? 'YES'
                    : 'NO';

        results.push({
            count,
            cpuTime,
            gpuTime,
            adaptiveTime,

            recommended: decision.processor,

            actual: [...processors].join('/'),

            predictedCPU: decision.cpuTime,
            predictedGPU: decision.gpuTime,

            fastest,
            selectionMatches,
            fallbackCount,

            gpuStatus: gpuTime === null
                ? 'UNAVAILABLE OR FAILED'
                : 'PASS',

            verified: 'PASS'
        });
    }

    return results;
}

// Export anonymous experimental measurements

export function createCSV(results) {
    const headers = [
        'Blocks per disk',
        'CPU time ms',
        'GPU time ms',
        'Adaptive time ms',
        'Predicted CPU time ms',
        'Predicted GPU time ms',
        'Recommended processor',
        'Actual processor',
        'Fastest measured baseline',
        'Recommendation matches fastest',
        'Fallback count',
        'GPU status',
        'CPU and adaptive verification'
    ];

    const format = value =>
        value === null
            ? 'N/A'
            : value.toFixed(6);

    const rows = results.map(row => [
        row.count,
        format(row.cpuTime),
        format(row.gpuTime),
        format(row.adaptiveTime),
        format(row.predictedCPU),
        format(row.predictedGPU),
        row.recommended,
        row.actual,
        row.fastest,
        row.selectionMatches,
        row.fallbackCount,
        row.gpuStatus,
        row.verified
    ].join(','));

    return [
        headers.join(','),
        ...rows
    ].join('\n');
}
