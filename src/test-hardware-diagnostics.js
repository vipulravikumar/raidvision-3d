import assert from 'node:assert/strict';

import {

    effectiveLinks,
    evaluateTests,
    inspectSector,
    validateDiagnosis,
    DAMAGED_SECTOR

} from './cgvr/hardware-diagnostics-model.js';

import {
    createAssemblyState,
    assemblyAction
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

    state = assemblyAction(state, 'data');

    state = assemblyAction(state, 'power');

    return state;
}

test('Healthy hardware passes every diagnostic', () => {

    const results = evaluateTests(
        installed(), 'none'
    );

    assert.ok(
        Object.values(results)
            .every(result => result.status === 'PASS')
    );
});

test('Uninstalled hardware blocks diagnostics', () => {

    const results = evaluateTests(
        createAssemblyState(), 'none'
    );

    assert.ok(
        Object.values(results)
            .every(result => result.status === 'BLOCKED')
    );
});

test('Power fault disables both operational links', () => {

    assert.deepEqual(

        effectiveLinks(installed(), 'power'),

        { power: false, data: false }
    );
});

test('Data fault preserves the operational power path', () => {

    assert.deepEqual(

        effectiveLinks(installed(), 'data'),

        { power: true, data: false }
    );
});

test('Power fault blocks dependent diagnostic tests', () => {

    const results = evaluateTests(
        installed(), 'power'
    );

    assert.equal(results.power.status, 'FAIL');

    assert.equal(results.data.status, 'BLOCKED');

    assert.equal(results.sector.status, 'BLOCKED');
});

test('Spindle fault is isolated after link tests pass', () => {

    const results = evaluateTests(
        installed(), 'spindle'
    );

    assert.equal(results.power.status, 'PASS');

    assert.equal(results.data.status, 'PASS');

    assert.equal(results.spindle.status, 'FAIL');

    assert.equal(results.actuator.status, 'BLOCKED');
});

test('Actuator fault prevents sector access', () => {

    const results = evaluateTests(
        installed(), 'actuator'
    );

    assert.equal(results.spindle.status, 'PASS');

    assert.equal(results.actuator.status, 'FAIL');

    assert.equal(results.sector.status, 'BLOCKED');
});

test('Surface scan identifies the sector fault', () => {

    const results = evaluateTests(
        installed(), 'sector'
    );

    assert.equal(results.actuator.status, 'PASS');

    assert.equal(results.sector.status, 'FAIL');
});

test('Damaged sector fails while healthy sectors remain readable', () => {

    assert.equal(

        inspectSector(
            installed(), 'sector', DAMAGED_SECTOR
        ).status,

        'FAIL'
    );

    assert.equal(

        inspectSector(
            installed(), 'sector', 1
        ).status,

        'PASS'
    );
});

test('Invalid sector numbers are rejected', () => {

    assert.equal(

        inspectSector(
            installed(), 'none', 0
        ).status,

        'INVALID'
    );

    assert.equal(

        inspectSector(
            installed(), 'none', 13
        ).status,

        'INVALID'
    );
});

test('Incorrect or unsupported diagnosis is rejected', () => {

    const results = evaluateTests(
        installed(), 'actuator'
    );

    assert.equal(

        validateDiagnosis(
            'actuator', 'spindle', results
        ).correct,

        false
    );

    assert.equal(

        validateDiagnosis(
            'actuator', 'actuator', {}
        ).correct,

        false
    );
});

test('Correct diagnosis permits virtual repair', () => {

    const results = evaluateTests(
        installed(), 'spindle'
    );

    assert.equal(

        validateDiagnosis(
            'spindle', 'spindle', results
        ).correct,

        true
    );

    const repaired = evaluateTests(
        installed(), 'none'
    );

    assert.ok(

        Object.values(repaired)
            .every(result => result.status === 'PASS')
    );
});

console.log(
    `\n${passed}/12 Hardware Diagnostics Tests Passed.`
);
