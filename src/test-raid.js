
import assert from 'node:assert/strict';

import {
    createArray,
    failDisk,
    recoverDisk,
    isRecoverable
} from './raid.js';

let passed = 0;

function test(name, fn) {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
}

// Test every individual disk
for (const level of [0, 1, 5]) {

    const count = createArray(level).disks.length;

    for (let i = 0; i < count; i++) {

        test(`RAID ${level} - Disk ${i + 1} failure`, () => {
            const array = createArray(level);
            const original = structuredClone(array.disks);

            failDisk(array, i);

            assert.equal(
                isRecoverable(array),
                level !== 0
            );

            const success = recoverDisk(array);

            assert.equal(success, level !== 0);

            if (success) {
                assert.deepEqual(array.disks, original);
            }
        });
    }
}

// Test every two-disk failure combination
for (const level of [1, 5]) {
    const count = createArray(level).disks.length;

    for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
            test(
                `RAID ${level} - Disks ${i + 1} and ${j + 1} failed`,
                () => {
                    const array = createArray(level);

                    failDisk(array, i);
                    failDisk(array, j);

                    assert.equal(isRecoverable(array), false);
                    assert.equal(recoverDisk(array), false);
                }
            );
        }
    }
}

// Verify distributed parity
test('RAID 5 parity integrity', () => {
    const array = createArray(5);

    for (let stripe = 0; stripe < 4; stripe++) {
        let parity = 0;

        for (const disk of array.disks) {
            parity ^= disk[stripe];
        }

        assert.equal(parity, 0);
    }
});

// Test repeated recoveries
for (const level of [1, 5]) {
    test(`RAID ${level} - Repeated recovery`, () => {
        const array = createArray(level);
        const original = structuredClone(array.disks);

        for (let i = 0; i < array.disks.length; i++) {
            failDisk(array, i);

            assert.equal(recoverDisk(array), true);
            assert.deepEqual(array.disks, original);
        }
    });
}

// Test invalid inputs
test('Invalid RAID level rejected', () => {
    assert.throws(() => createArray(99));
});

test('Invalid disk index rejected', () => {
    const array = createArray(5);

    assert.throws(() => failDisk(array, 99));
});

console.log(`\nAll ${passed} automated tests passed!`);
