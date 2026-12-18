import { publishRecovery } from './cgvr/recovery-flow-model.js';
import {
    runExperiments,
    createCSV
} from './experiment.js';

import {
  calibrateHardware,
  recommendProcessor,
  adaptiveRecover
} from './adaptive.js';

import Chart from 'chart.js/auto';

import {
  xorCPU,
  xorGPU,
  runBenchmark
} from './gpu.js';
import './style.css';

import {
    createArray,
    failDisk,
    recoverDisk,
    isRecoverable
} from './raid.js';

import { createScene } from './scene.js';
import { installDataCentre } from './cgvr/data-centre.js';
import './cgvr/cgvr.css';

document.querySelector('#app').innerHTML = `
    <header>
        <div>
            <h1>RAIDVision <span>3D</span></h1>
            <p>Interactive Storage Failure and Recovery Simulator</p>
        </div>
        <div class="online">● SYSTEM ONLINE</div>
    </header>

    <div class="layout">
        <section class="viewport">
            <div class="viewport-title">
                3D STORAGE ENVIRONMENT
            </div>
            <div id="scene"></div>
            <div class="legend">
                <span>🔵 Data</span>
                <span>🟠 Parity</span>
                <span>🔴 Failed</span>
                <span>🟢 Healthy disk</span>
            </div>
        </section>

        <aside class="panel">
            <h2>Storage Controls</h2>

            <label for="raid-level">RAID Configuration</label>

            <select id="raid-level">
                <option value="0">RAID 0 — Striping</option>
                <option value="1">RAID 1 — Mirroring</option>
                <option value="5" selected>
                    RAID 5 — Distributed Parity
                </option>
            </select>

            <label for="storage-size">Storage Workload</label>

            <select id="storage-size">
                <option value="4" selected>
                    4 blocks - Educational demo
                </option>
                <option value="1024">
                    1,024 blocks per disk
                </option>
                <option value="65536">
                    65,536 blocks per disk
                </option>
                <option value="262144">
                    262,144 blocks per disk
                </option>
                <option value="1048576">
                    1,048,576 blocks per disk
                </option>
                <option value="2097152">
                    2,097,152 blocks per disk
                </option>
            </select>
            
            <p id="storage-info" style="
                font-size: 12px;
                color: #94a3b8;
                line-height: 1.6;
            "></p>
            
            <h3>Simulate Disk Failure</h3>

            <div id="disk-buttons"></div>

            <button id="recover" class="recover">
                Recover Failed Disk
            </button>

            <button id="reset">
                Reset Storage Array
            </button>

            <h3>System Status</h3>
            <div id="status"></div>

            <h3>Event Log</h3>
            <div id="log"></div>
        </aside>
    </div>

    <div class="metrics">
        <div class="metric">
            <small>HEALTHY DISKS</small>
            <strong id="healthy"></strong>
        </div>
        <div class="metric">
            <small>STORAGE EFFICIENCY</small>
            <strong id="efficiency"></strong>
        </div>
        <div class="metric">
            <small>FAULT TOLERANCE</small>
            <strong id="tolerance"></strong>
        </div>
        <div class="metric">
            <small>RECOVERY METHOD</small>
            <strong id="method"></strong>
        </div>
    </div>

    <footer>
        CGVR · PAGP · ISM | Integrated Engineering Project
    </footer>
`;

let array = createArray(5);

const dataCentre = installDataCentre();

const scene = createScene(
    document.querySelector('#scene')
);

function log(message) {
    const entry = document.createElement('div');

    entry.textContent =
        new Date().toLocaleTimeString() + ' — ' + message;

    document.querySelector('#log').prepend(entry);
}

function updateUI() {

const totalBlocks =
array.stripeCount * array.disks.length;

const totalMB =
(totalBlocks * 4) / (1024 * 1024);

document.querySelector('#storage-info').textContent =
`${array.stripeCount.toLocaleString()} blocks per disk | ` +
`${totalMB.toFixed(4)} MiB configured capacity | ` +
`Showing first 4 blocks per disk.`;

    scene.updateDisks(array);
    dataCentre.update(array);

    const healthy = array.disks.filter(
        disk => disk !== null
    ).length;

    const failed = array.disks.length - healthy;
    const recoverable = isRecoverable(array);

    document.querySelector('#healthy').textContent =
        healthy + ' / ' + array.disks.length;

    document.querySelector('#efficiency').textContent =
        { 0: '100%', 1: '50%', 5: '75%' }[array.level];

    document.querySelector('#tolerance').textContent =
        array.level === 0 ? '0 Disks' : '1 Disk';

    document.querySelector('#method').textContent =
        { 0: 'None', 1: 'Mirroring', 5: 'XOR Parity' }[array.level];

    const status = document.querySelector('#status');

    status.textContent = failed === 0
        ? 'All disks operational'
        : recoverable
        ? 'Degraded — Data recoverable'
        : 'Critical — Data unrecoverable';

    status.className = failed === 0
        ? 'healthy'
        : recoverable ? 'warning' : 'critical';

    const buttons = document.querySelector('#disk-buttons');
    buttons.innerHTML = '';

    array.disks.forEach((disk, index) => {
        const button = document.createElement('button');

        button.textContent = disk === null
            ? `Disk ${index + 1} — Failed`
            : `Fail Disk ${index + 1}`;

        button.disabled = disk === null;
        button.className = 'fail';

        button.onclick = () => {
            failDisk(array, index);
            log(`Disk ${index + 1} failed.`);
            updateUI();
        };

        buttons.appendChild(button);
    });

    document.querySelector('#recover').disabled =
        failed === 0 || !recoverable;
}

document.querySelector('#raid-level').onchange = event => {
  array = createArray(
    Number(event.target.value),
    Number(document.querySelector('#storage-size').value)
);

    log(`Switched to RAID ${array.level}.`);
    updateUI();
};

document.querySelector('#recover').onclick = () => {
    const failedIndex = array.disks.indexOf(null);
    const cpuStart = performance.now();
    const success = recoverDisk(array);
    const cpuElapsed = performance.now() - cpuStart;

    log(success
        ? 'Failed disk successfully reconstructed.'
        : 'Recovery unsuccessful.'
    );

    updateUI();

    if (success && failedIndex !== -1) {
        publishRecovery(array, failedIndex, {
            processor: 'CPU',
            mode: 'Manual CPU',
            computeTime: cpuElapsed
        });
    }
};

document.querySelector('#reset').onclick = () => {
  array = createArray(
    array.level,
    array.stripeCount
);
    log('Fresh storage array initialized.');
    updateUI();
};

updateUI();
log('RAIDVision 3D initialized.');

// PAGP performance dashboard

const performancePanel = document.createElement('section');

performancePanel.className = 'performance-panel';

performancePanel.innerHTML = `
    <h2>Parallel GPU Computing — PAGP</h2>

    <p class="benchmark-description">
        Compare sequential CPU computation with
        parallel WebGPU computation using XOR parity.
    </p>

    <label for="workload">Select workload</label>

    <select id="workload">
        <option value="1024">1,024 data blocks</option>
        <option value="65536">65,536 data blocks</option>
        <option value="262144">262,144 data blocks</option>
        <option value="1048576" selected>
            1,048,576 data blocks
        </option>
        <option value="2097152">
            2,097,152 data blocks
        </option>
    </select>

    <button id="benchmark-btn" class="benchmark-btn">
        Run CPU vs GPU Benchmark
    </button>

    <div class="benchmark-grid">
        <div class="metric">
            <small>CPU EXECUTION TIME</small>
            <strong id="cpu-time">--</strong>
        </div>

        <div class="metric">
            <small>GPU EXECUTION TIME</small>
            <strong id="gpu-time">--</strong>
        </div>

        <div class="metric">
            <small>GPU SPEEDUP</small>
            <strong id="speedup">--</strong>
        </div>

        <div class="metric">
            <small>GPU WORKGROUPS</small>
            <strong id="workgroups">--</strong>
        </div>
    </div>

    <div id="benchmark-status" class="benchmark-status">
        Ready to run benchmark
    </div>
`;

document.querySelector('footer').before(performancePanel);

const benchmarkButton =
    document.querySelector('#benchmark-btn');

benchmarkButton.onclick = async () => {
    benchmarkButton.disabled = true;

    const status =
        document.querySelector('#benchmark-status');

    status.textContent = 'Running CPU and GPU computations...';

    try {
        const count = Number(
            document.querySelector('#workload').value
        );

        const result = await runBenchmark(count);
        updatePerformanceChart(result);

        document.querySelector('#cpu-time').textContent =
            result.cpuTime.toFixed(3) + ' ms';

        document.querySelector('#gpu-time').textContent =
            result.gpuTime.toFixed(3) + ' ms';

        document.querySelector('#speedup').textContent =
            result.speedup.toFixed(3) + 'x';

        document.querySelector('#workgroups').textContent =
            result.workgroups.toLocaleString();

        status.textContent = result.correct
            ? 'PASS: CPU and GPU results match exactly.'
            : 'FAIL: Computation results do not match.';

        status.className = result.correct
            ? 'benchmark-status healthy'
            : 'benchmark-status critical';

        log('CPU vs GPU benchmark completed.');

    } catch (error) {
        status.textContent = 'GPU Error: ' + error.message;
        status.className = 'benchmark-status critical';
        console.error(error);

    } finally {
        benchmarkButton.disabled = false;
    }
};

// Actual GPU-based RAID 5 recovery
const gpuRecover = document.createElement('button');

gpuRecover.textContent = 'Recover Using GPU';
gpuRecover.className = 'benchmark-btn';

document.querySelector('#recover').after(gpuRecover);

gpuRecover.onclick = async () => {
    const failedIndex = array.disks.indexOf(null);

    if (
        array.level !== 5 ||
        failedIndex === -1 ||
        !isRecoverable(array)
    ) {
        log('GPU recovery requires RAID 5 with one failed disk.');
        return;
    }

    gpuRecover.disabled = true;

    const currentArray = array;
    const snapshot = [...array.disks];

    try {
      const healthy = snapshot
      .filter(disk => disk !== null);

        const start = performance.now();

        const recovered = await xorGPU(
            healthy[0],
            healthy[1],
            healthy[2]
        );

        const elapsed = performance.now() - start;

        const expected = xorCPU(
            healthy[0],
            healthy[1],
            healthy[2]
        );

        if (!expected.every(
            (value, i) => value === recovered[i]
        )) {
            throw new Error('GPU verification failed');
        }

        if (
            array !== currentArray ||
            !array.disks.every(
                (disk, i) => disk === snapshot[i]
            )
        ) {
            log('Recovery cancelled: storage state changed.');
            return;
        }

        
// Visualize the verified GPU recovery

log('Visualizing GPU data reconstruction...');

await scene.animateRecovery(array, failedIndex);

// Ensure the storage state has not changed
// during the animation

if (
    array !== currentArray ||
    !array.disks.every(
        (disk, i) => disk === snapshot[i]
    )
) {
    log('Recovery cancelled: storage state changed.');
    return;
}

array.disks[failedIndex] = recovered;

        showRecoveryExplanation(
          snapshot,
          failedIndex,
          recovered
      );

        log(
            'GPU reconstructed Disk ' +
            (failedIndex + 1) +
            ' in ' +
            elapsed.toFixed(3) +
            ' ms. Verification passed.'
        );

        updateUI();

        publishRecovery(array, failedIndex, {
            processor: 'GPU',
            mode: 'Manual GPU',
            computeTime: elapsed
        });

    } catch (error) {
        log('GPU recovery failed: ' + error.message);
        console.error(error);

    } finally {
        gpuRecover.disabled = false;
    }
};

// Performance visualization

const visualPanel = document.createElement('section');

visualPanel.className = 'performance-panel';

visualPanel.innerHTML = `
    <h2>Performance Analysis</h2>

    <p class="benchmark-description">
        Measured CPU and GPU execution times.
        Lower execution time is better.
    </p>

    <div class="chart-container">
        <canvas id="performance-chart"></canvas>
    </div>

    <div id="performance-insight">
        Run a benchmark to display results.
    </div>

    <h2 class="recovery-heading">
        RAID 5 Recovery Explanation
    </h2>

    <div id="recovery-explanation">
        Fail a RAID 5 disk and recover it using GPU
        to view the XOR calculations.
    </div>
`;

document.querySelector('footer').before(visualPanel);

const performanceChart = new Chart(
    document.querySelector('#performance-chart'),
    {
        type: 'bar',

        data: {
            labels: ['Sequential CPU', 'Parallel GPU'],

            datasets: [{
                label: 'Execution Time (ms)',
                data: [null, null],
                backgroundColor: [
                    '#22c55e',
                    '#38bdf8'
                ],
                borderRadius: 8
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            plugins: {
                legend: {
                    labels: {
                        color: '#e2e8f0'
                    }
                }
            },

            scales: {
                x: {
                    ticks: {
                        color: '#94a3b8'
                    },
                    grid: {
                        color: '#1e293b'
                    }
                },

                y: {
                    beginAtZero: true,
                    ticks: {
                        color: '#94a3b8'
                    },
                    grid: {
                        color: '#263449'
                    },
                    title: {
                        display: true,
                        text: 'Milliseconds',
                        color: '#94a3b8'
                    }
                }
            }
        }
    }
);

function updatePerformanceChart(result) {
    performanceChart.data.datasets[0].data = [
        result.cpuTime,
        result.gpuTime
    ];

    performanceChart.update();

    const insight = document.querySelector(
        '#performance-insight'
    );

    const faster = result.cpuTime <= result.gpuTime
        ? 'CPU'
        : 'GPU';

    const ratio =
        Math.max(result.cpuTime, result.gpuTime) /
        Math.min(result.cpuTime, result.gpuTime);

    insight.textContent =
        `Workload: ${result.count.toLocaleString()} blocks. ` +
        (Number.isFinite(ratio)
            ? `${faster} achieved ${ratio.toFixed(2)}x ` +
              `the end-to-end performance. `
            : 'Timing resolution is insufficient for a ratio. ') +
        `GPU timing includes buffer transfers, ` +
        `computation and result readback. ` +
        `Verification: ${result.correct ? 'PASS' : 'FAIL'}.`;
}

// Educational XOR recovery table

function showRecoveryExplanation(
  snapshot,
  failedIndex,
  recovered,
  processor = 'GPU'
){
    const healthy = snapshot
        .map((disk, index) => ({ disk, index }))
        .filter(item => item.disk !== null);

    let rows = '';

    for (let i = 0; i < Math.min(recovered.length, 4); i++) {
        const values = healthy.map(
            item => item.disk[i]
        );

        rows += `
            <tr>
                <td>${i + 1}</td>
                <td>${values.join(' XOR ')}</td>
                <td class="result-value">
                    ${recovered[i]}
                </td>
            </tr>
        `;
    }

    document.querySelector(
        '#recovery-explanation'
    ).innerHTML = `
        <p>
            Last successful ${processor} recovery:
            <strong>Disk ${failedIndex + 1}</strong>
            reconstructed using
            ${healthy.map(
                item => 'Disk ' + (item.index + 1)
            ).join(', ')}.
        </p>

        <table class="xor-table">
            <thead>
                <tr>
                    <th>Stripe</th>
                    <th>XOR Calculation</th>
                    <th>Recovered Value</th>
                </tr>
            </thead>

            <tbody>${rows}</tbody>
        </table>

        <p class="result-value">
            Showing the first ${Math.min(recovered.length, 4)} of
${recovered.length.toLocaleString()} reconstructed blocks.
All reconstructed blocks verified successfully.
        </p>
    `;
}

// Variable storage workload control

document.querySelector('#storage-size').onchange = event => {
  const count = Number(event.target.value);

  array = createArray(array.level, count);

  log(
      `New storage array created with ` +
      `${count.toLocaleString()} blocks per disk.`
  );

  updateUI();
};

// Hardware-aware adaptive recovery dashboard

let hardwareProfile = null;

const adaptivePanel = document.createElement('section');

adaptivePanel.className = 'performance-panel';

adaptivePanel.innerHTML = `
    <h2>Hardware-Aware Adaptive Recovery</h2>

    <p class="benchmark-description">
        Automatically measure local CPU and GPU
        performance and recommend the most suitable
        processor for RAID 5 reconstruction.
    </p>

    <button
        id="calibrate-btn"
        class="benchmark-btn">
        Start Hardware Calibration
    </button>

    <div id="calibration-status"
         class="benchmark-status">
        Hardware calibration not performed.
    </div>

    <div id="calibration-table"></div>

    <h3>Adaptive Processor Recommendation</h3>

    <div class="benchmark-grid">

        <div class="metric">
            <small>STORAGE WORKLOAD</small>
            <strong id="adaptive-workload">--</strong>
        </div>

        <div class="metric">
            <small>PREDICTED CPU TIME</small>
            <strong id="predicted-cpu">--</strong>
        </div>

        <div class="metric">
            <small>PREDICTED GPU TIME</small>
            <strong id="predicted-gpu">--</strong>
        </div>

        <div class="metric">
            <small>RECOMMENDED PROCESSOR</small>
            <strong id="recommended-processor">--</strong>
        </div>

    </div>

    <div id="adaptive-reason"
         class="benchmark-status">
        Complete calibration to view recommendations.
    </div>

    <p class="benchmark-description">
        Calibration is performed locally.
        Results remain in this browser session.
        No personal information is collected.
    </p>
`;

document.querySelector('footer').before(adaptivePanel);

// Update recommendation for selected storage workload

function refreshRecommendation() {
    const count = array.stripeCount;

    document.querySelector(
        '#adaptive-workload'
    ).textContent = count.toLocaleString();

    const decision = recommendProcessor(
        hardwareProfile,
        count
    );

    document.querySelector(
        '#predicted-cpu'
    ).textContent = decision.cpuTime === null
        ? '--'
        : decision.cpuTime.toFixed(6) + ' ms';

    document.querySelector(
        '#predicted-gpu'
    ).textContent = decision.gpuTime === null
        ? '--'
        : decision.gpuTime.toFixed(3) + ' ms';

    document.querySelector(
        '#recommended-processor'
    ).textContent = array.level === 5
        ? decision.processor
        : 'N/A';

    document.querySelector(
        '#adaptive-reason'
    ).textContent = array.level === 5
        ? decision.reason
        : 'Adaptive XOR recovery applies to RAID 5.';
}

// Display measured calibration results

function showCalibrationTable(profile) {
    const rows = profile.rows.map(row => {
        const decision = recommendProcessor(
            profile,
            row.count
        );

        return `
            <tr>
                <td>${row.count.toLocaleString()}</td>
                <td>${row.cpuTime.toFixed(6)} ms</td>
                <td>
                    ${row.gpuTime === null
                        ? 'Unavailable'
                        : row.gpuTime.toFixed(3) + ' ms'}
                </td>
                <td class="result-value">
                    ${decision.processor}
                </td>
            </tr>
        `;
    }).join('');

    document.querySelector(
        '#calibration-table'
    ).innerHTML = `
        <table class="xor-table">
            <thead>
                <tr>
                    <th>Blocks per Disk</th>
                    <th>CPU Time</th>
                    <th>GPU Time</th>
                    <th>Recommended</th>
                </tr>
            </thead>

            <tbody>${rows}</tbody>
        </table>
    `;
}

// Calibration button

const calibrateButton = document.querySelector(
    '#calibrate-btn'
);

calibrateButton.onclick = async () => {
    const status = document.querySelector(
        '#calibration-status'
    );

    if (benchmarkButton.disabled ||
        gpuRecover.disabled) {
        status.textContent =
            'Finish the current operation first.';
        return;
    }

    calibrateButton.disabled = true;
    benchmarkButton.disabled = true;
    gpuRecover.disabled = true;

    status.className = 'benchmark-status warning';

    try {
        hardwareProfile = await calibrateHardware(
            count => {
                status.textContent =
                    'Calibrating ' +
                    count.toLocaleString() +
                    ' blocks per disk...';
            }
        );

        showCalibrationTable(hardwareProfile);

        refreshRecommendation();

        status.textContent =
            hardwareProfile.gpuAvailable
            ? 'Calibration complete. All results verified.'
            : 'CPU calibration complete. GPU unavailable.';

        status.className = 'benchmark-status healthy';

        log('Hardware calibration completed.');

    } catch (error) {
        status.textContent =
            'Calibration failed: ' + error.message;

        status.className = 'benchmark-status critical';

        console.error(error);

    } finally {
        calibrateButton.disabled = false;
        benchmarkButton.disabled = false;
        gpuRecover.disabled = false;
    }
};

// Update recommendations when workload changes

document.querySelector(
    '#storage-size'
).addEventListener(
    'change',
    refreshRecommendation
);

document.querySelector(
    '#raid-level'
).addEventListener(
    'change',
    refreshRecommendation
);

refreshRecommendation();

// Automatic adaptive RAID 5 recovery

const autoRecover = document.createElement('button');

autoRecover.textContent = 'Recover Automatically';

autoRecover.className = 'auto-recover';

gpuRecover.after(autoRecover);

// Adaptive recovery results dashboard

const autoResultPanel = document.createElement('section');

autoResultPanel.className = 'performance-panel';

autoResultPanel.innerHTML = `
    <h2>Adaptive Recovery Results</h2>

    <div class="benchmark-grid">

        <div class="metric">
            <small>RECOMMENDED PROCESSOR</small>
            <strong id="auto-recommended">--</strong>
        </div>

        <div class="metric">
            <small>ACTUAL PROCESSOR</small>
            <strong id="auto-processor">--</strong>
        </div>

        <div class="metric">
            <small>COMPUTATION TIME</small>
            <strong id="auto-time">--</strong>
        </div>

        <div class="metric">
            <small>BLOCKS RECOVERED</small>
            <strong id="auto-blocks">--</strong>
        </div>

    </div>

    <div id="auto-status"
         class="benchmark-status">
        No automatic recovery performed.
    </div>

    <p id="auto-reason"
       class="benchmark-description">
        Fail one RAID 5 disk and select
        Recover Automatically.
    </p>
`;

document.querySelector('footer').before(autoResultPanel);

// Execute automatic recovery

autoRecover.onclick = async () => {
    const status = document.querySelector(
        '#auto-status'
    );

    if (
        calibrateButton.disabled ||
        benchmarkButton.disabled ||
        gpuRecover.disabled
    ) {
        log('Finish the current operation first.');
        return;
    }

    const failedIndex = array.disks.indexOf(null);

    if (
        array.level !== 5 ||
        failedIndex === -1 ||
        !isRecoverable(array)
    ) {
        log(
            'Automatic recovery requires RAID 5 ' +
            'with exactly one failed disk.'
        );

        return;
    }

    autoRecover.disabled = true;
    gpuRecover.disabled = true;
    benchmarkButton.disabled = true;
    calibrateButton.disabled = true;

    status.className = 'benchmark-status warning';

    status.textContent =
        'Performing automatic recovery...';

    const currentArray = array;
    const snapshot = [...array.disks];

    try {
        const healthy = snapshot.filter(
            disk => disk !== null
        );

        const recovery = await adaptiveRecover(
            healthy,
            hardwareProfile
        );

        // Cancel if the storage state changed

        function stateUnchanged() {
            return array === currentArray &&
                array.disks.every(
                    (disk, i) => disk === snapshot[i]
                );
        }

        if (!stateUnchanged()) {
            status.textContent =
                'Recovery cancelled: storage changed.';

            log(status.textContent);
            return;
        }

        log(
            'Adaptive engine selected ' +
            recovery.recommended + '.'
        );

        if (recovery.fallback) {
            log(
                'GPU failed. Automatically ' +
                'switching to CPU.'
            );
        }

        // Educational recovery animation

        await scene.animateRecovery(
            array,
            failedIndex
        );

        if (!stateUnchanged()) {
            status.textContent =
                'Recovery cancelled: storage changed.';

            log(status.textContent);
            return;
        }

        // Restore the actual virtual disk

        array.disks[failedIndex] =
            recovery.result;

        showRecoveryExplanation(
            snapshot,
            failedIndex,
            recovery.result,
            recovery.processor
        );

        document.querySelector(
            '#auto-recommended'
        ).textContent = recovery.recommended;

        document.querySelector(
            '#auto-processor'
        ).textContent = recovery.processor;

        document.querySelector(
            '#auto-time'
        ).textContent =
            recovery.computeTime.toFixed(3) + ' ms';

        document.querySelector(
            '#auto-blocks'
        ).textContent =
            recovery.count.toLocaleString();

        status.textContent = recovery.fallback
            ? 'PASS: GPU failed; CPU fallback succeeded.'
            : 'PASS: Adaptive recovery verified.';

        status.className =
            'benchmark-status healthy';

        document.querySelector(
            '#auto-reason'
        ).textContent =
            recovery.reason +
            (recovery.fallback
                ? ' Fallback reason: ' +
                  recovery.fallbackReason
                : '') +
            ' Total recovery computation and ' +
            'verification: ' +
            recovery.totalTime.toFixed(3) +
            ' ms. Animation excluded.';

        log(
            'Adaptive recovery completed using ' +
            recovery.processor + '. ' +
            recovery.count.toLocaleString() +
            ' blocks verified.'
        );

        updateUI();

        publishRecovery(array, failedIndex, {
            processor: recovery.processor,
            recommended: recovery.recommended,
            fallback: recovery.fallback,
            mode: 'Adaptive Recovery',
            computeTime: recovery.computeTime
        });

    } catch (error) {
        status.textContent =
            'Recovery error: ' + error.message;

        status.className =
            'benchmark-status critical';

        log(status.textContent);

        console.error(error);

    } finally {
        autoRecover.disabled = false;
        gpuRecover.disabled = false;
        benchmarkButton.disabled = false;
        calibrateButton.disabled = false;
    }
};


// Comparative research experiment dashboard

let experimentResults = [];

const experimentPanel = document.createElement(
    'section'
);

experimentPanel.className = 'performance-panel';

experimentPanel.innerHTML = `
    <h2>Comparative Research Experiments</h2>

    <p class="benchmark-description">
        Evaluate CPU-only, GPU-only and adaptive
        RAID 5 recovery using previously unseen
        workload sizes.
    </p>

    <button id="experiment-btn"
            class="benchmark-btn">
        Run Comparative Experiments
    </button>

    <button id="export-btn"
            class="benchmark-btn"
            disabled>
        Export Results as CSV
    </button>

    <div id="experiment-status"
         class="benchmark-status">
        Perform hardware calibration before
        running experiments.
    </div>

    <div id="experiment-table"></div>

    <div id="experiment-chart-container">
        <canvas id="experiment-chart"></canvas>
    </div>

    <p class="benchmark-description">
        Results use the median of five measured
        trials following warm-up. GPU transfers
        and recovery verification are included.
        Animation and independent original-data
        checks are excluded from timing.
    </p>

    <p class="benchmark-description">
        Exported results contain numerical
        measurements only, with no usernames,
        device names or personal identifiers.
    </p>
`;

document.querySelector('footer').before(
    experimentPanel
);

const experimentButton =
    document.querySelector('#experiment-btn');

const exportButton =
    document.querySelector('#export-btn');

const experimentChart = new Chart(
    document.querySelector('#experiment-chart'),
    {
        type: 'bar',

        data: {
            labels: [],

            datasets: [
                {
                    label: 'CPU-only',
                    data: [],
                    backgroundColor: '#22c55e',
                    borderRadius: 5
                },
                {
                    label: 'GPU-only',
                    data: [],
                    backgroundColor: '#38bdf8',
                    borderRadius: 5
                },
                {
                    label: 'Adaptive',
                    data: [],
                    backgroundColor: '#a855f7',
                    borderRadius: 5
                }
            ]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            plugins: {
                legend: {
                    labels: {
                        color: '#e2e8f0'
                    }
                }
            },

            scales: {
                x: {
                    ticks: {
                        color: '#94a3b8'
                    }
                },

                y: {
                    beginAtZero: true,

                    ticks: {
                        color: '#94a3b8'
                    },

                    title: {
                        display: true,
                        text: 'Execution time (ms)',
                        color: '#94a3b8'
                    }
                }
            }
        }
    }
);

function showExperimentResults(results) {
    const format = value =>
        value === null
            ? 'N/A'
            : value.toFixed(3) + ' ms';

    const rows = results.map(row => `
        <tr>
            <td>${row.count.toLocaleString()}</td>
            <td>${format(row.cpuTime)}</td>
            <td>${format(row.gpuTime)}</td>
            <td>${format(row.adaptiveTime)}</td>
            <td>${row.recommended}</td>
            <td>${row.actual}</td>
            <td>${row.fastest}</td>
            <td>${row.selectionMatches}</td>
            <td>${row.fallbackCount}</td>
            <td class="result-value">
                ${row.verified}
            </td>
        </tr>
    `).join('');

    document.querySelector(
        '#experiment-table'
    ).innerHTML = `
        <table class="xor-table">
            <thead>
                <tr>
                    <th>Blocks</th>
                    <th>CPU</th>
                    <th>GPU</th>
                    <th>Adaptive</th>
                    <th>Recommended</th>
                    <th>Actual</th>
                    <th>Fastest Baseline</th>
                    <th>Match</th>
                    <th>Fallbacks</th>
                    <th>CPU/Auto Check</th>
                </tr>
            </thead>

            <tbody>${rows}</tbody>
        </table>
    `;

    experimentChart.data.labels =
        results.map(
            row => row.count.toLocaleString()
        );

    experimentChart.data.datasets[0].data =
        results.map(row => row.cpuTime);

    experimentChart.data.datasets[1].data =
        results.map(row => row.gpuTime);

    experimentChart.data.datasets[2].data =
        results.map(row => row.adaptiveTime);

    experimentChart.update();
}

// Run all comparative experiments

experimentButton.onclick = async () => {
    const status = document.querySelector(
        '#experiment-status'
    );

    if (!hardwareProfile) {
        status.textContent =
            'Please complete hardware calibration first.';

        status.className =
            'benchmark-status warning';

        return;
    }

    if (
        benchmarkButton.disabled ||
        calibrateButton.disabled ||
        gpuRecover.disabled ||
        autoRecover.disabled
    ) {
        status.textContent =
            'Finish the current operation first.';

        return;
    }

    const controls = [
        experimentButton,
        benchmarkButton,
        calibrateButton,
        gpuRecover,
        autoRecover
    ];

    controls.forEach(
        button => button.disabled = true
    );

    exportButton.disabled = true;

    status.className = 'benchmark-status warning';

    try {
        experimentResults = await runExperiments(
            hardwareProfile,

            count => {
                status.textContent =
                    'Testing ' +
                    count.toLocaleString() +
                    ' blocks per disk...';
            }
        );

        showExperimentResults(experimentResults);

        const comparable = experimentResults.filter(
            row => row.selectionMatches !== 'N/A'
        );

        const matches = comparable.filter(
            row => row.selectionMatches === 'YES'
        ).length;

        status.textContent =
            'Experiments complete. ' +
            'CPU and adaptive recovery verified. ' +
            (comparable.length
                ? 'Recommendations matched the fastest ' +
                  'baseline in ' + matches + '/' +
                  comparable.length + ' comparable workloads.'
                : 'GPU comparison unavailable.');

        status.className =
            'benchmark-status healthy';

        exportButton.disabled = false;

        log('Comparative experiments completed.');

    } catch (error) {
        status.textContent =
            'Experiment failed: ' + error.message;

        status.className =
            'benchmark-status critical';

        console.error(error);

    } finally {
        controls.forEach(
            button => button.disabled = false
        );
    }
};

// Download CSV locally

exportButton.onclick = () => {
    if (!experimentResults.length) return;

    const csv = createCSV(experimentResults);

    const blob = new Blob(
        [csv],
        { type: 'text/csv;charset=utf-8;' }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');

    link.href = url;

    link.download =
        'RAIDVision-Experiment-Results.csv';

    document.body.appendChild(link);

    link.click();

    link.remove();

    setTimeout(
        () => URL.revokeObjectURL(url),
        1000
    );

    log('Experimental results exported locally.');
};
