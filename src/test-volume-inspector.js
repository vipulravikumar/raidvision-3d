import assert from 'node:assert/strict';

import {
    regionRange,
    regionForBlock,
    inspectStripe
} from './cgvr/volume-inspector.js';

let passed = 0;

function test(name, fn) {

    fn();

    passed++;

    console.log('PASS:', name);
}

test('Maximum workload aggregation', () => {

    const range = regionRange(
        2097152, 4096, 0
    );

    assert.equal(range.start, 0);
    assert.equal(range.end, 512);
});

test('Last region covers final logical block', () => {

    const range = regionRange(
        2097152, 4096, 4095
    );

    assert.equal(range.end, 2097152);
    assert.equal(range.end - range.start, 512);
});

test('Non-divisible workloads have no gaps', () => {

    let previousEnd = 0;

    for (let i = 0; i < 3; i++) {

        const range = regionRange(10, 3, i);

        assert.equal(range.start, previousEnd);

        previousEnd = range.end;
    }

    assert.equal(previousEnd, 10);
});

test('Logical block maps to its correct region', () => {

    for (let block = 0; block < 1003; block++) {

        const index = regionForBlock(
            1003, 256, block
        );

        const range = regionRange(
            1003, 256, index
        );

        assert.ok(block >= range.start);

        assert.ok(block < range.end);
    }
});

test('Healthy RAID 5 parity is consistent', () => {

    const array = {
        level: 5,
        disks: [
            Uint32Array.of(6),
            Uint32Array.of(5),
            Uint32Array.of(3),
            Uint32Array.of(0)
        ]
    };

    const result = inspectStripe(array, 1, 0);

    assert.equal(result.selectedValue, 5);

    assert.match(
        result.explanation,
        /Parity is consistent/
    );
});

test('RAID 5 reconstructs missing data', () => {

    const array = {
        level: 5,
        disks: [
            Uint32Array.of(6),
            null,
            Uint32Array.of(3),
            Uint32Array.of(0)
        ]
    };

    assert.equal(
        inspectStripe(array, 1, 0).reconstructed,
        5
    );
});

test('RAID 5 reconstructs missing parity', () => {

    const array = {
        level: 5,
        disks: [
            null,
            Uint32Array.of(5),
            Uint32Array.of(3),
            Uint32Array.of(0)
        ]
    };

    assert.equal(
        inspectStripe(array, 0, 0).reconstructed,
        6
    );
});

test('RAID 5 rejects two failed disks', () => {

    const array = {
        level: 5,
        disks: [
            null,
            null,
            Uint32Array.of(3),
            Uint32Array.of(0)
        ]
    };

    assert.equal(
        inspectStripe(array, 0, 0).reconstructed,
        null
    );
});

test('RAID 1 reconstructs from mirror', () => {

    const array = {
        level: 1,
        disks: [
            null,
            Uint32Array.of(125)
        ]
    };

    assert.equal(
        inspectStripe(array, 0, 0).reconstructed,
        125
    );
});

test('RAID 0 has no recovery redundancy', () => {

    const array = {
        level: 0,
        disks: [
            null,
            Uint32Array.of(125),
            Uint32Array.of(50),
            Uint32Array.of(75)
        ]
    };

    assert.equal(
        inspectStripe(array, 0, 0).reconstructed,
        null
    );
});

test('XOR reconstruction preserves unsigned 32-bit values', () => {

    const array = {
        level: 5,
        disks: [
            Uint32Array.of(0xffffffff),
            null,
            Uint32Array.of(0),
            Uint32Array.of(0)
        ]
    };

    assert.equal(
        inspectStripe(array, 1, 0).reconstructed,
        4294967295
    );
});

console.log(`\n${passed}/11 Volume Inspection Tests Passed.`);
