
import assert from 'node:assert/strict';

import {
    createArray,
    failDisk,
    recoverDisk
} from './raid.js';

const workloads = [
    4,
    1024,
    65536,
    262144,
    1048576,
    2097152
];

let passed = 0;

for (const count of workloads) {
    const array = createArray(5, count);

    // Test recovery of every disk
    for (let d = 0; d < 4; d++) {
        const original = array.disks[d];

        failDisk(array, d);

        const start = performance.now();

        const success = recoverDisk(array);

        const elapsed = performance.now() - start;

        assert.equal(success, true);
        assert.equal(array.disks[d].length, count);

        assert.ok(
            original.every(
                (value, index) =>
                    value === array.disks[d][index]
            )
        );

        passed++;

        console.log(
            `PASS: Disk ${d + 1} | ` +
            `${count.toLocaleString()} blocks | ` +
            `${elapsed.toFixed(3)} ms`
        );
    }
}

console.log(
    `\nAll ${passed} large-workload tests passed!`
);
