import { spawnSync } from 'node:child_process';

const suites = [
    ['RAID functionality', 'src/test-raid.js', 22],
    ['Large workload recovery', 'src/test-large-raid.js', 24],
    ['Adaptive processor selection', 'src/test-adaptive.js', 6],
    ['Automatic recovery', 'src/test-auto-recovery.js', 6],
    ['Volume inspection', 'src/test-volume-inspector.js', 11],
    ['Recovery flow', 'src/test-recovery-flow.js', 8],
    ['Historical replay', 'src/test-history.js', 10],
    ['Graphics benchmarking', 'src/test-graphics-benchmark.js', 6],
    ['Hardware assembly', 'src/test-hardware-assembly.js', 10],
    ['HDD mechanics', 'src/test-hdd-mechanics.js', 10],
    ['Hardware diagnostics', 'src/test-hardware-diagnostics.js', 12]
];

let completed = 0;
let failed = 0;

const expected = suites.reduce(
    (sum, suite) => sum + suite[2], 0
);

const started = performance.now();

console.log('\n======================================');
console.log(' RAIDVISION 3D V3.0 - TEST SYSTEM');
console.log('======================================\n');

for (const [name, file, count] of suites) {

    console.log('\n--------------------------------------');
    console.log('TEST SUITE: ' + name);
    console.log('Expected tests: ' + count);
    console.log('--------------------------------------\n');

    const result = spawnSync(
        process.execPath,
        [file],
        { stdio: 'inherit' }
    );

    if (result.status === 0 && !result.error) {

        completed++;

        console.log('\nSUITE PASSED: ' + name);

    } else {

        failed++;

        console.error('\nSUITE FAILED: ' + name);

        if (result.error) {
            console.error(result.error.message);
        }
    }
}

console.log('\n======================================');
console.log(' FINAL TEST SUMMARY');
console.log('======================================');
console.log('Passed suites: ' + completed + '/' + suites.length);
console.log('Failed suites: ' + failed);
console.log('Expected individual tests: ' + expected);
console.log(
    'Total execution time: ' +
    (performance.now() - started).toFixed(2) + ' ms'
);

if (failed === 0) {

    console.log('\nALL TEST SUITES PASSED.');

} else {

    console.log('\nTEST FAILURES DETECTED.');

    process.exitCode = 1;
}
