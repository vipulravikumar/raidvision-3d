
import assert from 'node:assert/strict';

import {
    recommendProcessor,
    predictTimes
} from './adaptive.js';

const profile = {
    gpuAvailable: true,
    rows: [
        {
            count: 1024,
            cpuTime: 1,
            gpuTime: 4
        },
        {
            count: 1000000,
            cpuTime: 10,
            gpuTime: 3
        }
    ]
};

assert.equal(
    recommendProcessor(profile, 1024).processor,
    'CPU'
);

console.log('PASS: CPU selected when faster');

assert.equal(
    recommendProcessor(profile, 1000000).processor,
    'GPU'
);

console.log('PASS: GPU selected when faster');

assert.equal(
    recommendProcessor(null, 1024).processor,
    'CPU'
);

console.log('PASS: CPU default without calibration');

assert.equal(
    recommendProcessor(
        { ...profile, gpuAvailable: false },
        1000000
    ).processor,
    'CPU'
);

console.log('PASS: CPU selected when GPU unavailable');

const closeProfile = {
    gpuAvailable: true,
    rows: [{
        count: 1024,
        cpuTime: 10,
        gpuTime: 9.5
    }]
};

assert.equal(
    recommendProcessor(closeProfile, 1024).processor,
    'CPU'
);

console.log('PASS: Small GPU advantage ignored');

const prediction = predictTimes(profile, 500000);

assert.ok(prediction.cpuTime > 1);
assert.ok(prediction.cpuTime < 10);

assert.ok(prediction.gpuTime > 3);
assert.ok(prediction.gpuTime < 4);

console.log('PASS: Intermediate workload prediction');

console.log('\nAll 6 adaptive algorithm tests passed!');

// Verify all reconstructed RAID 5 blocks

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

// Actual adaptive RAID 5 recovery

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

    // Try GPU when recommended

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

    // Normal CPU recovery or automatic fallback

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
