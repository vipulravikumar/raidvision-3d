
import assert from 'node:assert/strict';

import { createArray } from './raid.js';

import { xorCPU } from './gpu.js';

import {
    adaptiveRecover
} from './adaptive.js';

const array = createArray(5, 1024);

const original = array.disks[0];
const healthy = array.disks.slice(1);

const cpuProfile = {
    gpuAvailable: true,

    rows: [{
        count: 1024,
        cpuTime: 1,
        gpuTime: 5
    }]
};

const gpuProfile = {
    gpuAvailable: true,

    rows: [{
        count: 1024,
        cpuTime: 10,
        gpuTime: 2
    }]
};

// Test 1: CPU selection

const cpu = await adaptiveRecover(
    healthy,
    cpuProfile
);

assert.equal(cpu.processor, 'CPU');
assert.deepEqual(cpu.result, original);

console.log('PASS: Automatic CPU recovery');

// Test 2: GPU selection using a test double

const gpu = await adaptiveRecover(
    healthy,
    gpuProfile,
    async (a, b, c) => xorCPU(a, b, c)
);

assert.equal(gpu.processor, 'GPU');
assert.deepEqual(gpu.result, original);

console.log('PASS: GPU selection logic');

// Test 3: GPU execution failure

const fallback = await adaptiveRecover(
    healthy,
    gpuProfile,
    async () => {
        throw new Error(
            'Simulated GPU failure'
        );
    }
);

assert.equal(fallback.processor, 'CPU');
assert.equal(fallback.fallback, true);
assert.deepEqual(fallback.result, original);

console.log('PASS: GPU failure triggers CPU fallback');

// Test 4: Incorrect GPU result

const invalid = await adaptiveRecover(
    healthy,
    gpuProfile,
    async () => new Uint32Array(1024)
);

assert.equal(invalid.processor, 'CPU');
assert.equal(invalid.fallback, true);
assert.deepEqual(invalid.result, original);

console.log('PASS: Incorrect GPU output triggers fallback');

// Test 5: No calibration

const uncalibrated = await adaptiveRecover(
    healthy,
    null
);

assert.equal(uncalibrated.processor, 'CPU');
assert.deepEqual(uncalibrated.result, original);

console.log('PASS: CPU recovery without calibration');

// Test 6: GPU unavailable

const unavailable = await adaptiveRecover(
    healthy,
    {
        ...gpuProfile,
        gpuAvailable: false
    }
);

assert.equal(unavailable.processor, 'CPU');
assert.deepEqual(unavailable.result, original);

console.log('PASS: CPU recovery when GPU unavailable');

console.log(
    '\nAll 6 automatic recovery tests passed!'
);
