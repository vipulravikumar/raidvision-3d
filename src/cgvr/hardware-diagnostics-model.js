export const FAULTS = {

    none: 'No fault',
    power: 'Power supply interruption',
    data: 'SATA data link failure',
    spindle: 'Spindle motor failure',
    actuator: 'Actuator failure',
    sector: 'Damaged magnetic sector'
};

export const TESTS = [

    { id: 'power', name: 'Power supply test' },

    { id: 'data', name: 'SATA communication test' },

    { id: 'spindle', name: 'Spindle rotation test' },

    { id: 'actuator', name: 'Actuator positioning test' },

    { id: 'sector', name: 'Surface scan' }
];

export const SECTOR_COUNT = 12;

export const DAMAGED_SECTOR = 7;

export function mechanicallyReady(state) {

    return Boolean(
        state.mounted &&
        state.insertion === 100 &&
        state.locked
    );
}

export function effectiveLinks(state, fault = 'none') {

    const installed = mechanicallyReady(state);

    const power = Boolean(
        installed &&
        state.powerConnected &&
        fault !== 'power'
    );

    const data = Boolean(
        power &&
        state.dataConnected &&
        fault !== 'data'
    );

    return { power, data };
}

export function evaluateTests(state, fault = 'none') {

    const links = effectiveLinks(state, fault);

    const checks = [

        [
            'power',
            links.power,
            'Drive power is available.',
            'Drive power is unavailable.'
        ],

        [
            'data',
            links.data,
            'Host communication is available.',
            'Host cannot communicate with the drive.'
        ],

        [
            'spindle',
            fault !== 'spindle',
            'Spindle rotation is normal.',
            'Spindle cannot reach its simulated operating speed.'
        ],

        [
            'actuator',
            fault !== 'actuator',
            'Read/write head can position correctly.',
            'Actuator positioning failed.'
        ],

        [
            'sector',
            fault !== 'sector',
            'All illustrative sectors passed the scan.',
            'Surface scan detected an unreadable sector.'
        ]
    ];

    const results = {};

    let blocked = !mechanicallyReady(state);

    for (const [id, passed, success, failure] of checks) {

        if (blocked) {

            results[id] = {

                status: 'BLOCKED',

                message:
                    'Installation or a prerequisite test is incomplete.'
            };

        } else if (passed) {

            results[id] = {

                status: 'PASS',

                message: success
            };

        } else {

            results[id] = {

                status: 'FAIL',

                message: failure
            };

            blocked = true;
        }
    }

    return results;
}

export function inspectSector(state, fault, sector) {

    if (
        !Number.isInteger(sector) ||
        sector < 1 ||
        sector > SECTOR_COUNT
    ) {

        return { status: 'INVALID' };
    }

    const checks = evaluateTests(state, fault);

    for (const id of [
        'power', 'data', 'spindle', 'actuator'
    ]) {

        if (checks[id].status !== 'PASS') {

            return { status: 'BLOCKED' };
        }
    }

    if (
        fault === 'sector' &&
        sector === DAMAGED_SECTOR
    ) {

        return { status: 'FAIL' };
    }

    return { status: 'PASS' };
}

export function validateDiagnosis(fault, diagnosis, results) {

    if (fault === 'none') {

        return {
            correct: false,
            reason: 'No injected hardware fault is active.'
        };
    }

    if (!Object.values(results).some(
        result => result.status === 'FAIL'
    )) {

        return {
            correct: false,
            reason: 'Collect diagnostic evidence first.'
        };
    }

    if (
        diagnosis !== fault ||
        results[fault]?.status !== 'FAIL'
    ) {

        return {
            correct: false,
            reason: 'Diagnosis does not match the evidence.'
        };
    }

    return {

        correct: true,

        reason: 'Correct diagnosis. Virtual fault repaired.'
    };
}
