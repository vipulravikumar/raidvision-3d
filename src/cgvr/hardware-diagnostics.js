import './hardware-diagnostics.css';

import {

    FAULTS,
    TESTS,
    SECTOR_COUNT,
    mechanicallyReady,
    effectiveLinks,
    evaluateTests,
    inspectSector,
    validateDiagnosis

} from './hardware-diagnostics-model.js';

import {
    readLogicalBlock
} from './hdd-mechanics-model.js';

export function createHardwareDiagnostics({
    root,
    getContext,
    onChange = () => {}
}) {

    const panel = document.createElement('section');

    panel.className = 'hd-panel';

    panel.innerHTML = `

        <h3>Interactive Hardware Diagnostics</h3>

        <p class="hd-note">
            Introduce a virtual hardware fault, collect
            evidence and identify the faulty component.
            This laboratory does not modify the RAID array.
        </p>

        <div class="hd-controls">

            <label>
                Select fault
                <select id="hd-fault"></select>
            </label>

            <button id="hd-inject">Inject Fault</button>

            <button id="hd-challenge">
                Blind Challenge
            </button>

            <button id="hd-reset">Clear Fault</button>

        </div>

        <div id="hd-scenario"></div>

        <div class="hd-status-grid">

            <div>
                <small>MECHANICAL INSTALLATION</small>
                <strong id="hd-installation">--</strong>
            </div>

            <div>
                <small>AVAILABLE POWER</small>
                <strong id="hd-power">--</strong>
            </div>

            <div>
                <small>AVAILABLE DATA LINK</small>
                <strong id="hd-data">--</strong>
            </div>

        </div>

        <h3>Diagnostic Test Sequence</h3>

        <div id="hd-tests"></div>

        <div class="hd-controls">

            <button id="hd-all">Run All Tests</button>

            <button id="hd-clear-results">
                Clear Test Results
            </button>

        </div>

        <h3>Interactive Magnetic Surface Inspection</h3>

        <p class="hd-note">
            Select any illustrative sector and inspect it.
            The sector map is independent of real disk geometry.
        </p>

        <div id="hd-sector-map"></div>

        <div class="hd-controls">

            <button id="hd-check-sector">
                Inspect Selected Sector
            </button>

            <button id="hd-scan">Scan Entire Surface</button>

        </div>

        <div id="hd-sector-result">
            No sector inspected.
        </div>

        <h3>Diagnosis and Virtual Repair</h3>

        <div class="hd-controls">

            <label>
                Identify faulty component
                <select id="hd-diagnosis"></select>
            </label>

            <button id="hd-repair">
                Submit Diagnosis and Repair
            </button>

        </div>

        <div id="hd-result" aria-live="polite">
            No diagnosis submitted.
        </div>

        <h3>Post-Repair Logical Read Verification</h3>

        <div class="hd-controls">

            <label>
                RAID logical block number
                <input id="hd-block"
                    type="number" min="1" value="1">
            </label>

            <button id="hd-read">
                Verify Logical Read
            </button>

        </div>

        <div id="hd-read-result">
            Complete installation and hardware diagnostics.
        </div>

        <div id="hd-score"></div>

        <p class="hd-note">
            These are deterministic educational fault
            scenarios, not actual electrical measurements,
            SMART diagnostics or physical disk repairs.
            Virtual repair does not recover a failed RAID disk.
        </p>
    `;

    root.appendChild(panel);

    const $ = selector => panel.querySelector(selector);

    let fault = 'none';

    let blind = false;

    let evidence = {};

    let sectorEvidence = {};

    let selectedSector = 1;

    let attempts = 0;

    let solved = 0;

    let challenges = 0;

    let challengeActive = false;

    let repaired = false;

    let previousArray = null;

    let previousIndex = -1;

    let previousSignature = '';

    const testRows = {};

    function populateSelect(select, entries) {

        select.replaceChildren();

        for (const [value, label] of entries) {

            const option =
                document.createElement('option');

            option.value = value;

            option.textContent = label;

            select.appendChild(option);
        }
    }

    populateSelect(
        $('#hd-fault'),
        Object.entries(FAULTS)
            .filter(([id]) => id !== 'none')
    );

    populateSelect(
        $('#hd-diagnosis'),

        [
            ['', 'Choose a diagnosis'],

            ...Object.entries(FAULTS)
                .filter(([id]) => id !== 'none')
        ]
    );

    function message(id, text, status = '') {

        const element = $(id);

        element.textContent = text;

        element.dataset.status = status;
    }

    function resetEvidence() {

        evidence = {};

        sectorEvidence = {};

        message(
            '#hd-sector-result',
            'No sector inspected.'
        );

        message(
            '#hd-read-result',
            'Run diagnostics before verifying a logical read.'
        );
    }

    function beginScenario(nextFault, hidden) {

        fault = nextFault;

        blind = hidden;

        repaired = false;

        challengeActive = hidden;

        attempts = 0;

        if (hidden) challenges++;

        resetEvidence();

        $('#hd-diagnosis').value = '';

        message(

            '#hd-result',

            fault === 'none'
                ? 'No injected hardware fault.'
                : 'Collect evidence and identify the faulty component.'
        );

        onChange();

        render();
    }

    function renderTests() {

        TESTS.forEach((test, index) => {

            const row = testRows[test.id];

            const result = evidence[test.id];

            row.status.textContent =
                result?.status || 'NOT TESTED';

            row.status.dataset.status =
                result?.status || '';

            row.description.textContent =
                result?.message ||
                'Run this diagnostic to collect evidence.';

            row.button.disabled =
                !mechanicallyReady(
                    getContext().installation
                ) ||

                (
                    index > 0 &&
                    !evidence[TESTS[index - 1].id]
                );
        });
    }

    for (const test of TESTS) {

        const row = document.createElement('div');

        row.className = 'hd-test-row';

        const left = document.createElement('div');

        const title = document.createElement('strong');

        title.textContent = test.name;

        const description =
            document.createElement('small');

        left.append(title, description);

        const status = document.createElement('span');

        status.className = 'hd-test-status';

        const button = document.createElement('button');

        button.textContent = 'Test';

        button.onclick = () => runTest(test.id);

        row.append(left, status, button);

        $('#hd-tests').appendChild(row);

        testRows[test.id] = {

            status,

            description,

            button
        };
    }

    function runTest(id) {

        const { installation } = getContext();

        const results = evaluateTests(
            installation,
            fault
        );

        evidence[id] = results[id];

        if (id === 'sector') {

            for (
                let sector = 1;
                sector <= SECTOR_COUNT;
                sector++
            ) {

                sectorEvidence[sector] =
                    inspectSector(
                        installation,
                        fault,
                        sector
                    ).status;
            }
        }

        render();
    }

    function runAll() {

        const { installation } = getContext();

        evidence = evaluateTests(
            installation,
            fault
        );

        for (
            let sector = 1;
            sector <= SECTOR_COUNT;
            sector++
        ) {

            sectorEvidence[sector] =
                inspectSector(
                    installation,
                    fault,
                    sector
                ).status;
        }

        const passed = Object.values(evidence)
            .every(result => result.status === 'PASS');

        message(

            '#hd-result',

            passed

                ? repaired
                    ? 'PASS: All diagnostic tests passed after virtual repair.'
                    : 'PASS: All simulated hardware tests passed.'

                : 'Diagnostics completed. Review failed and blocked tests.',

            passed ? 'PASS' : 'FAIL'
        );

        render();
    }

    const sectorButtons = [];

    for (
        let sector = 1;
        sector <= SECTOR_COUNT;
        sector++
    ) {

        const button = document.createElement('button');

        button.className = 'hd-sector';

        button.textContent = `S${sector}`;

        button.onclick = () => {

            selectedSector = sector;

            message(

                '#hd-sector-result',

                `Sector ${sector} selected. Run inspection.`
            );

            render();
        };

        $('#hd-sector-map').appendChild(button);

        sectorButtons.push(button);
    }

    function renderSectors() {

        sectorButtons.forEach((button, index) => {

            const sector = index + 1;

            button.dataset.status =
                sectorEvidence[sector] || '';

            button.classList.toggle(

                'hd-sector-selected',

                sector === selectedSector
            );

            button.title =

                `Sector ${sector}: ` +

                (sectorEvidence[sector] || 'Not inspected');
        });
    }

    function checkSelectedSector() {

        const { installation } = getContext();

        const result = inspectSector(
            installation,
            fault,
            selectedSector
        );

        sectorEvidence[selectedSector] = result.status;

        message(

            '#hd-sector-result',

            `Sector ${selectedSector}: ${result.status}`,

            result.status
        );

        render();
    }

    function diagnose() {

        const { installation } = getContext();

        if (!mechanicallyReady(installation) ||
            !installation.dataConnected ||
            !installation.powerConnected) {

            message('#hd-result',
                'Complete installation and enable both configured links first.',
                'FAIL');
            return;
        }

        const choice = $('#hd-diagnosis').value;

        if (!choice) {

            message(
                '#hd-result',
                'Select a diagnosis first.',
                'FAIL'
            );

            return;
        }

        const result = validateDiagnosis(
            fault,
            choice,
            evidence
        );

        attempts++;

        if (!result.correct) {

            message(
                '#hd-result',
                result.reason,
                'FAIL'
            );

            render();

            return;
        }

        const repairedPart = FAULTS[fault];

        if (challengeActive) solved++;

        challengeActive = false;

        fault = 'none';

        blind = false;

        repaired = true;

        resetEvidence();

        message(

            '#hd-result',

            `Correct diagnosis: ${repairedPart}. ` +
            'Virtual repair completed. Run all tests again.',

            'PASS'
        );

        onChange();

        render();
    }

    function verifyRead() {

        const {
            installation,
            array,
            diskIndex
        } = getContext();

        const result = inspectSector(
            installation,
            fault,
            selectedSector
        );

        if (result.status !== 'PASS') {

            message(

                '#hd-read-result',

                `Hardware path cannot read sector ` +
                `${selectedSector}: ${result.status}.`,

                result.status
            );

            return;
        }

        const input = $('#hd-block').value;

        const block = input === ''
            ? NaN
            : Number(input);

        const actual = readLogicalBlock(
            array,
            diskIndex,
            block
        );

        if (!actual.ok) {

            message(

                '#hd-read-result',

                actual.reason +
                ' Virtual hardware repair does not restore RAID data.',

                'FAIL'
            );

            return;
        }

        message(

            '#hd-read-result',

            `PASS | Disk ${diskIndex + 1} | ` +
            `Logical block ${block} | ` +
            `Actual stored value: ${actual.value}. ` +
            `Illustrative sector: ${selectedSector}.`,

            'PASS'
        );
    }

    function render() {

        const { installation, array } = getContext();

        const links = effectiveLinks(
            installation,
            fault
        );

        const installed = mechanicallyReady(
            installation
        );

        $('#hd-scenario').textContent =

            blind

                ? 'BLIND CHALLENGE: Fault identity hidden.'

                : `Active scenario: ${FAULTS[fault]}`;

        message(

            '#hd-installation',

            installed ? 'Installed' : 'Incomplete',

            installed ? 'PASS' : 'FAIL'
        );

        message(

            '#hd-power',

            links.power ? 'Available' : 'Unavailable',

            links.power ? 'PASS' : 'FAIL'
        );

        message(

            '#hd-data',

            links.data ? 'Available' : 'Unavailable',

            links.data ? 'PASS' : 'FAIL'
        );

        $('#hd-block').max =
            String(array?.stripeCount || 1);

        const configured = installed &&
            installation.dataConnected &&
            installation.powerConnected;

        $('#hd-inject').disabled = !configured;
        $('#hd-challenge').disabled = !configured;
        $('#hd-repair').disabled = !configured || fault === 'none';

        $('#hd-all').disabled = !installed;

        $('#hd-score').textContent =

            `Blind challenges solved: ${solved}/${challenges}` +

            ` | Current scenario diagnosis attempts: ${attempts}`;

        renderTests();

        renderSectors();
    }

    function refresh() {

        const {
            installation,
            array,
            diskIndex
        } = getContext();

        const signature = [

            installation.mounted,

            installation.insertion,

            installation.locked,

            installation.dataConnected,

            installation.powerConnected

        ].join(':');

        if (
            array !== previousArray ||
            diskIndex !== previousIndex
        ) {

            fault = 'none';

            blind = false;

            repaired = false;

            challengeActive = false;

            attempts = 0;

            resetEvidence();

            message(
                '#hd-result',
                'New drive selected. Diagnostic scenario reset.'
            );

        } else if (
            signature !== previousSignature
        ) {

            resetEvidence();

            message(
                '#hd-result',
                'Installation changed. Repeat diagnostic tests.'
            );
        }

        previousArray = array;

        previousIndex = diskIndex;

        previousSignature = signature;

        render();
    }

    $('#hd-inject').onclick = () => {

        beginScenario(
            $('#hd-fault').value,
            false
        );
    };

    $('#hd-challenge').onclick = () => {

        const faults = Object.keys(FAULTS)
            .filter(id => id !== 'none');

        const selected = faults[
            Math.floor(
                Math.random() * faults.length
            )
        ];

        beginScenario(selected, true);
    };

    $('#hd-reset').onclick = () =>
        beginScenario('none', false);

    $('#hd-all').onclick = runAll;

    $('#hd-clear-results').onclick = () => {

        resetEvidence();

        render();
    };

    $('#hd-check-sector').onclick =
        checkSelectedSector;

    $('#hd-scan').onclick = () =>
        runTest('sector');

    $('#hd-repair').onclick = diagnose;

    $('#hd-read').onclick = verifyRead;

    refresh();

    return {

        refresh,

        getFault: () => fault,

        getLinks: () => effectiveLinks(
            getContext().installation,
            fault
        )
    };
}
