import assert from 'node:assert/strict';

import {
    createAssemblyState,
    assemblyAction,
    assemblyReady,
    assemblyInstruction
} from './cgvr/hardware-assembly-model.js';

let passed = 0;

function test(name, fn) {

    fn();

    passed++;

    console.log('PASS:', name);
}

function installed() {

    let state = createAssemblyState();

    state = assemblyAction(state, 'mount');

    state = assemblyAction(state, 'insert', 100);

    state = assemblyAction(state, 'lock');

    return state;
}

test('Initial assembly is incomplete', () => {

    assert.equal(
        assemblyReady(createAssemblyState()),
        false
    );
});

test('Unmounted drive cannot be inserted', () => {

    const state = assemblyAction(
        createAssemblyState(), 'insert', 100
    );

    assert.equal(state.insertion, 0);
});

test('Partially inserted carrier cannot lock', () => {

    let state = createAssemblyState();

    state = assemblyAction(state, 'mount');

    state = assemblyAction(state, 'insert', 50);

    state = assemblyAction(state, 'lock');

    assert.equal(state.locked, false);
});

test('Fully inserted carrier can lock', () => {

    assert.equal(installed().locked, true);
});

test('Unlocked drive cannot enable connections', () => {

    let state = createAssemblyState();

    state = assemblyAction(state, 'data');

    state = assemblyAction(state, 'power');

    assert.equal(state.dataConnected, false);

    assert.equal(state.powerConnected, false);
});

test('Locked carrier cannot be removed', () => {

    const state = assemblyAction(
        installed(), 'insert', 0
    );

    assert.equal(state.insertion, 100);
});

test('Both connections are required', () => {

    let state = installed();

    state = assemblyAction(state, 'data');

    assert.equal(assemblyReady(state), false);

    state = assemblyAction(state, 'power');

    assert.equal(assemblyReady(state), true);
});

test('Unlocking disables both links', () => {

    let state = installed();

    state = assemblyAction(state, 'data');

    state = assemblyAction(state, 'power');

    state = assemblyAction(state, 'unlock');

    assert.equal(state.locked, false);

    assert.equal(state.dataConnected, false);

    assert.equal(state.powerConnected, false);
});

test('Assembly instructions follow correct sequence', () => {

    const state = createAssemblyState();

    assert.match(
        assemblyInstruction(state), /Step 1/
    );

    assert.match(
        assemblyInstruction(installed()), /Step 4/
    );
});

test('Reset restores initial assembly state', () => {

    const state = assemblyAction(
        installed(), 'reset'
    );

    assert.deepEqual(
        state, createAssemblyState()
    );
});

console.log(
    `\n${passed}/10 Hardware Assembly Tests Passed.`
);
