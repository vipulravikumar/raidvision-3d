import assert from 'node:assert/strict';

import {
    createRecoveryRecord,
    heatmapRange,
    playbackState
} from './cgvr/recovery-flow-model.js';

import {
    createArray,
    failDisk,
    recoverDisk
} from './raid.js';

let passed = 0;

function test(name, fn) {

    fn();

    passed++;

    console.log('PASS:', name);
}

test('CPU recovery record contains correct target', () => {

    const array = createArray(5, 4);

    failDisk(array, 2);

    assert.equal(recoverDisk(array), true);

    const record = createRecoveryRecord(array, 2, {
        processor: 'CPU',
        computeTime: 1.5
    });

    assert.equal(record.target, 2);

    assert.equal(record.processor, 'CPU');

    assert.equal(record.blocks, 4);

    assert.deepEqual(record.sources, [0, 1, 3]);
});

test('GPU recovery metadata is preserved', () => {

    const array = createArray(5, 1024);

    const record = createRecoveryRecord(array, 1, {
        processor: 'GPU',
        computeTime: 5
    });

    assert.equal(record.processor, 'GPU');

    assert.equal(record.blocks, 1024);

    assert.equal(record.computeTime, 5);
});

test('Adaptive CPU fallback is correctly represented', () => {

    const array = createArray(5, 4);

    const record = createRecoveryRecord(array, 0, {
        processor: 'CPU',
        recommended: 'GPU',
        fallback: true
    });

    assert.equal(record.processor, 'CPU');

    assert.equal(record.recommended, 'GPU');

    assert.equal(record.fallback, true);
});

test('Failed disk cannot publish completed recovery', () => {

    const array = createArray(5, 4);

    failDisk(array, 1);

    assert.equal(
        createRecoveryRecord(array, 1, {
            processor: 'CPU'
        }),
        null
    );
});

test('RAID 1 records only the surviving mirror', () => {

    const array = createArray(1, 4);

    failDisk(array, 0);

    recoverDisk(array);

    const record = createRecoveryRecord(array, 0, {
        processor: 'CPU'
    });

    assert.deepEqual(record.sources, [1]);
});

test('Heatmap covers maximum workload without gaps', () => {

    let end = 0;

    for (let i = 0; i < 128; i++) {

        const range = heatmapRange(
            2097152, 128, i
        );

        assert.equal(range.start, end);

        end = range.end;
    }

    assert.equal(end, 2097152);
});

test('Playback states follow expected progression', () => {

    assert.equal(
        playbackState(0, 0, 128),
        'missing'
    );

    assert.equal(
        playbackState(0.5, 0, 128),
        'pending'
    );

    assert.equal(
        playbackState(0.9, 0, 128),
        'reconstructed'
    );
});

test('Every region is reconstructed at playback completion', () => {

    for (let i = 0; i < 128; i++) {

        assert.equal(
            playbackState(1, i, 128),
            'reconstructed'
        );
    }
});

console.log(
    `\n${passed}/8 Recovery Flow Tests Passed.`
);
