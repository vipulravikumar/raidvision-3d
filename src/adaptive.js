
// RAIDVision 3D v2.0
// Hardware calibration and adaptive processor selection

import { xorCPU, xorGPU } from './gpu.js';
import { createArray } from './raid.js';

export const calibrationSizes = [
    4,
    1024,
    65536,
    262144,
    1048576,
    2097152
];

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);

    return sorted[Math.floor(sorted.length / 2)];
}

// Measure CPU and GPU performance
export async function calibrateHardware(
    onProgress = () => {}
) {
    const rows = [];

    let gpuAvailable = true;
    let gpuError = null;

    for (const count of calibrationSizes) {
        onProgress(count);

        // Allow the browser to update the interface
        await new Promise(resolve => setTimeout(resolve, 0));

        // Use actual RAID 5 storage data
        const array = createArray(5, count);

        const a = array.disks[1];
        const b = array.disks[2];
        const c = array.disks[3];

        const original = array.disks[0];

        // Warm up CPU
        xorCPU(a, b, c);

        const cpuTimes = [];
        const gpuTimes = [];

        // Repeat small workloads to improve
        // timing resolution
        const repetitions = Math.max(
            1,
            Math.min(
                4096,
                Math.ceil(262144 / count)
            )
        );

        for (let run = 0; run < 3; run++) {
            let cpuResult;

            const start = performance.now();

            for (let r = 0; r < repetitions; r++) {
                cpuResult = xorCPU(a, b, c);
            }

            cpuTimes.push(
                (performance.now() - start) /
                repetitions
            );

            if (!original.every(
                (value, i) => value === cpuResult[i]
            )) {
                throw new Error(
                    'CPU verification failed'
                );
            }
        }

        // Measure GPU performance if supported
        if (gpuAvailable) {
            try {
                // Warm up GPU
                await xorGPU(a, b, c);

                for (let run = 0; run < 3; run++) {
                    const start = performance.now();

                    const gpuResult = await xorGPU(
                        a, b, c
                    );

                    gpuTimes.push(
                        performance.now() - start
                    );

                    if (!original.every(
                        (value, i) =>
                            value === gpuResult[i]
                    )) {
                        throw new Error(
                            'GPU verification failed'
                        );
                    }
                }

            } catch (error) {
                gpuAvailable = false;
                gpuError = error.message;
                gpuTimes.length = 0;
            }
        }

        rows.push({
            count,
            cpuTime: median(cpuTimes),
            gpuTime: gpuTimes.length
                ? median(gpuTimes)
                : null
        });
    }

    return {
        rows,
        gpuAvailable,
        gpuError
    };
}

// Predict performance for a given workload
export function predictTimes(profile, count) {
    if (!profile || !profile.rows.length) {
        return null;
    }

    const rows = [...profile.rows].sort(
        (a, b) => a.count - b.count
    );

    // Use direct measurement when available
    const exact = rows.find(
        row => row.count === count
    );

    if (exact) return exact;

    // Avoid unsupported extrapolation
    if (
        count < rows[0].count ||
        count > rows[rows.length - 1].count
    ) {
        return null;
    }

    // Linear interpolation between measurements
    for (let i = 1; i < rows.length; i++) {
        const lower = rows[i - 1];
        const upper = rows[i];

        if (count < upper.count) {
            const ratio =
                (count - lower.count) /
                (upper.count - lower.count);

            const cpuTime =
                lower.cpuTime +
                ratio *
                (upper.cpuTime - lower.cpuTime);

            const gpuTime =
                lower.gpuTime !== null &&
                upper.gpuTime !== null
                    ? lower.gpuTime +
                      ratio *
                      (upper.gpuTime - lower.gpuTime)
                    : null;

            return { count, cpuTime, gpuTime };
        }
    }

    return null;
}

// Adaptive decision algorithm
export function recommendProcessor(profile, count) {
    const prediction = predictTimes(profile, count);

    if (!prediction) {
        return {
            processor: 'CPU',
            reason: 'Calibration unavailable for this workload.',
            cpuTime: null,
            gpuTime: null
        };
    }

    const { cpuTime, gpuTime } = prediction;

    if (!profile.gpuAvailable || gpuTime === null) {
        return {
            processor: 'CPU',
            reason: 'GPU calibration unavailable.',
            cpuTime,
            gpuTime
        };
    }

    // Prefer GPU only when it is predicted
    // to be at least 10% faster than CPU
    const useGPU = gpuTime < cpuTime * 0.9;

    return {
        processor: useGPU ? 'GPU' : 'CPU',

        reason: useGPU
            ? 'GPU is predicted to reduce execution time.'
            : 'CPU is faster or the GPU benefit is too small.',

        cpuTime,
        gpuTime
    };
}

// Verify reconstructed RAID 5 blocks

export function verifyRecovery(a, b, c, result) {
    if (!result || result.length !== a.length) {
        return false;
    }

    for (let i = 0; i < a.length; i++) {
        const parity =
            a[i] ^ b[i] ^ c[i] ^ result[i];

        if (parity !== 0) {
            return false;
        }
    }

    return true;
}

// Automatic adaptive RAID 5 recovery

export async function adaptiveRecover(
    healthy,
    profile,
    gpuFunction = xorGPU
) {
    if (
        healthy.length !== 3 ||
        !healthy[0].length ||
        !healthy.every(
            disk => disk instanceof Uint32Array &&
            disk.length === healthy[0].length
        )
    ) {
        throw new Error(
            'Three equal healthy disks are required'
        );
    }

    const [a, b, c] = healthy;

    const decision = recommendProcessor(
        profile,
        a.length
    );

    let processor = decision.processor;
    let fallback = false;
    let fallbackReason = '';
    let result;
    let computeTime = 0;

    const totalStart = performance.now();

    if (processor === 'GPU') {
        const start = performance.now();

        try {
            result = await gpuFunction(a, b, c);

            computeTime +=
                performance.now() - start;

        } catch (error) {
            computeTime +=
                performance.now() - start;

            fallback = true;
            fallbackReason = error.message;
        }

        if (
            !fallback &&
            !verifyRecovery(a, b, c, result)
        ) {
            fallback = true;

            fallbackReason =
                'GPU result verification failed';
        }

        if (fallback) {
            processor = 'CPU';
        }
    }

    if (processor === 'CPU') {
        const start = performance.now();

        result = xorCPU(a, b, c);

        computeTime +=
            performance.now() - start;
    }

    const verified = verifyRecovery(
        a, b, c, result
    );

    if (!verified) {
        throw new Error(
            'Recovery verification failed'
        );
    }

    return {
        result,
        count: a.length,

        recommended: decision.processor,

        processor,
        fallback,
        fallbackReason,

        computeTime,

        totalTime:
            performance.now() - totalStart,

        verified,
        reason: decision.reason,

        predictedCPU: decision.cpuTime,
        predictedGPU: decision.gpuTime
    };
}
