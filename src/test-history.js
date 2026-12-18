import assert from 'node:assert/strict';

import {
    createHistory
} from './cgvr/history-model.js';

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

test('Initial RAID state is recorded', () => {

    const history = createHistory();

    const array = createArray(5, 4);

    history.observe(array);

    const entries = history.list();

    assert.equal(entries.length, 1);

    assert.equal(entries[0].type, 'initialization');

    assert.equal(entries[0].state.level, 5);

    assert.deepEqual(
        entries[0].state.disks,
        ['healthy', 'healthy', 'healthy', 'healthy']
    );
});

test('Unchanged state does not create duplicate events', () => {

    const history = createHistory();

    const array = createArray(5, 4);

    history.observe(array);
    history.observe(array);
    history.observe(array);

    assert.equal(history.list().length, 1);
});

test('Disk failure is recorded', () => {

    const history = createHistory();

    const array = createArray(5, 4);

    history.observe(array);

    failDisk(array, 1);

    history.observe(array);

    const entries = history.list();

    assert.equal(entries.length, 2);

    assert.equal(
        entries[1].state.disks[1],
        'failed'
    );
});

test('Historical failure remains after recovery', () => {

    const history = createHistory();

    const array = createArray(5, 4);

    history.observe(array);

    failDisk(array, 1);

    history.observe(array);

    recoverDisk(array);

    history.observe(array);

    const entries = history.list();

    assert.equal(
        entries[1].state.disks[1],
        'failed'
    );

    assert.equal(
        entries[2].state.disks[1],
        'healthy'
    );
});

test('CPU recovery metadata is recorded', () => {

    const history = createHistory();

    const array = createArray(5, 4);

    history.observe(array);

    failDisk(array, 1);

    history.observe(array);

    recoverDisk(array);

    history.observe(array);

    history.recordRecovery(array, {

        target: 1,

        processor: 'CPU',

        mode: 'Manual CPU',

        sources: [0, 2, 3],

        computeTime: 2.5
    });

    const event = history.list().at(-1);

    assert.equal(event.type, 'recovery');

    assert.equal(event.recovery.processor, 'CPU');

    assert.equal(event.recovery.target, 1);

    assert.equal(event.recovery.computeTime, 2.5);
});

test('Adaptive GPU fallback is preserved', () => {

    const history = createHistory();

    const array = createArray(5, 4);

    history.observe(array);

    failDisk(array, 0);

    history.observe(array);

    recoverDisk(array);

    history.observe(array);

    history.recordRecovery(array, {

        target: 0,

        processor: 'CPU',

        recommended: 'GPU',

        fallback: true,

        mode: 'Adaptive Recovery',

        sources: [1, 2, 3]
    });

    const event = history.list().at(-1);

    assert.equal(event.recovery.fallback, true);

    assert.equal(event.recovery.recommended, 'GPU');

    assert.equal(event.recovery.processor, 'CPU');
});

test('Configuration change is recorded', () => {

    const history = createHistory();

    history.observe(createArray(5, 4));

    history.observe(createArray(1, 1024));

    const event = history.list().at(-1);

    assert.equal(event.type, 'configuration');

    assert.equal(event.state.level, 1);

    assert.equal(event.state.blocks, 1024);

    assert.equal(event.state.disks.length, 2);
});

test('History respects the maximum event limit', () => {

    const history = createHistory({
        limit: 3
    });

    for (let i = 0; i < 8; i++) {

        history.observe(createArray(5, 4));
    }

    assert.equal(history.list().length, 3);

    assert.equal(history.list()[0].id, 6);
});

test('Clearing history does not modify live data', () => {

    const history = createHistory();

    const array = createArray(5, 4);

    history.observe(array);

    failDisk(array, 2);

    history.observe(array);

    history.clear(array);

    assert.equal(history.list().length, 1);

    assert.equal(array.disks[2], null);

    assert.equal(
        history.list()[0].state.disks[2],
        'failed'
    );
});

test('Exported snapshots cannot mutate recorded history', () => {

    const history = createHistory();

    history.observe(createArray(5, 4));

    const copy = history.list();

    copy[0].state.disks[0] = 'failed';

    assert.equal(
        history.list()[0].state.disks[0],
        'healthy'
    );
});

console.log(
    `\n${passed}/10 History Tests Passed.`
);
