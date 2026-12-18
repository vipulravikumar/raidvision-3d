# RAIDVision 3D

[![Launch Live Demo](https://img.shields.io/badge/Launch-Live_Demo-0E7490?style=for-the-badge)](https://vipulravikumar.github.io/raidvision-3d/)

**Interactive RAID Storage Simulation, Hardware Visualization and Adaptive CPU-GPU Recovery**

Version 3.1.0 | JavaScript | Three.js | WebGPU | WebGL | Vite

---

## Overview

RAIDVision 3D is a browser-based simulation platform that demonstrates
how storage systems distribute, protect and reconstruct data across
multiple disks.

The application integrates interactive three-dimensional hardware
visualization, RAID algorithms, parallel computing and hardware-aware
recovery experiments within a single environment.

Users can simulate disk failures, reconstruct missing data, assemble
server hardware, inspect HDD mechanics and compare CPU and GPU
performance.

All storage operations are simulated. Physical disks and user data
are never modified by RAID operations.

---

## Key Features

### Storage Management

- RAID 0, RAID 1 and RAID 5 simulation
- Distributed parity visualization
- Simulated disk failures
- XOR-based data reconstruction
- Storage efficiency analysis
- Fault tolerance demonstration
- Workloads of up to 2,097,152 logical blocks per disk

### Parallel Computing

- Sequential CPU recovery
- WebGPU-based parallel XOR computation
- Hardware performance calibration
- Adaptive CPU-GPU processor selection
- Linear interpolation for performance estimation
- Automatic CPU fallback
- Comparative recovery experiments
- CSV performance exports

### Interactive 3D Visualization

- Virtual data centre
- First-person navigation and collision detection
- Interactive exploded hardware views
- GPU-instanced block rendering
- Distance-based adaptive level of detail
- LOD hysteresis
- Logical storage region aggregation
- X, Y and Z clipping planes
- Raycasting and component selection
- Animated recovery paths
- Custom GLSL particle shaders
- Recovery-status heatmaps
- Historical event replay and timeline scrubbing
- JSON history exports

---

## RAID Comparison

| Feature | RAID 0 | RAID 1 | RAID 5 |
|---|---|---|---|
| Technique | Striping | Mirroring | Distributed parity |
| Minimum disks | 2 | 2 | 3 |
| Redundancy | None | Mirrored copies | Parity |
| Single disk failure tolerance | No | Yes | Yes |
| Recovery method | Unavailable | Surviving mirror | XOR reconstruction |

---

## Recovery Architecture

```mermaid
flowchart TD
    A[Simulated Disk Failure] --> B{RAID Configuration}
    B -->|RAID 0| C[Recovery Unavailable]
    B -->|RAID 1| D[Mirror Recovery]
    B -->|RAID 5| E{Processor Selection}
    E -->|CPU| F[Sequential XOR]
    E -->|GPU| G[Parallel WebGPU XOR]
    E -->|GPU Unavailable| F
    F --> H[Reconstructed Data]
    G --> H
    D --> H
    H --> I[Recovery Visualization]
```

### Adaptive Recovery

The application calibrates available processing hardware and
estimates recovery execution time for different workloads.

Linear interpolation is used to estimate performance between
calibrated workload sizes.

The adaptive selector chooses either CPU or GPU execution for a
recovery operation. CPU recovery provides a fallback when WebGPU
is unavailable.

### Example of XOR Reconstruction

Consider a RAID 5 stripe containing two data blocks and a parity block.

| Block | Binary value |
|---|---|
| Data A | 0110 |
| Data B | 0011 |
| Parity | 0101 |

If Data B becomes unavailable, it can be reconstructed using
the surviving data and parity.

```text
Data B = Data A XOR Parity
       = 0110 XOR 0101
       = 0011
```

---

## Interactive Hardware Laboratories

### Server Hardware Assembly

- Four-bay SATA hot-swap server chassis
- Motherboard and system memory
- CPU and heat sink
- Storage controller and power supply
- Animated cooling fans
- Storage backplane
- Removable disk carriers
- Interactive mounting and insertion
- Carrier locking mechanism
- Seven-contact SATA data connector
- Fifteen-contact SATA power connector
- Animated power and data connections
- Transparent chassis inspection
- Simulated operational connectivity testing

### HDD Mechanics

- Guided assembly and disassembly
- Three rotating magnetic platters
- Adjustable nominal RPM
- Articulated actuator mechanism
- Trigonometric head positioning
- Eight illustrative magnetic tracks
- Twelve illustrative sector positions
- PCB and motor connection visualization
- Logical RAID block reading
- Non-destructive scratch-value writing

### Hardware Diagnostics

The diagnostic laboratory supports five independent simulated faults.

| Fault | Diagnostic focus |
|---|---|
| Power interruption | Power availability and dependent links |
| SATA data failure | Data connectivity |
| Spindle failure | Platter rotation |
| Actuator failure | Head positioning |
| Damaged sector | Surface scanning |

Additional functionality includes dependency-based diagnostic
testing, PASS/FAIL/BLOCKED states, blind troubleshooting challenges,
diagnosis tracking, virtual repairs and logical read verification.

---

## Technology Stack

| Category | Technologies |
|---|---|
| Programming | JavaScript |
| Interface | HTML5, CSS3 |
| 3D Graphics | Three.js, WebGL |
| Parallel Computing | WebGPU, WGSL |
| Custom Shaders | GLSL |
| Data Visualization | Chart.js |
| Development Environment | Node.js, npm |
| Build Tool | Vite |

## Project Structure

| Component | Responsibility |
|---|---|
| [src/raid.js](src/raid.js) | RAID algorithms |
| [src/gpu.js](src/gpu.js) | GPU computation |
| [src/adaptive.js](src/adaptive.js) | Adaptive processor selection |
| [src/experiment.js](src/experiment.js) | Performance experiments |
| [src/scene.js](src/scene.js) | Three-dimensional visualization |
| [src/cgvr](src/cgvr) | Advanced graphics and hardware simulation |
| [src/main.js](src/main.js) | Application entry point |
| [scripts/test-all.mjs](scripts/test-all.mjs) | Automated test runner |
| [package.json](package.json) | Dependencies and project configuration |

---

## Installation

### Requirements

- Node.js LTS compatible with Vite 8
- npm
- WebGL-compatible browser
- WebGPU support for GPU acceleration

A dedicated NVIDIA GPU and CUDA installation are not required.

### Getting Started

Download or clone the repository and open a terminal inside
the project directory.

Install dependencies:

```bash
npm ci
```

Start the development server:

```bash
npm run dev
```

Open the local URL displayed in the terminal.

### Production Build

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

---

## Usage

1. Select RAID 0, RAID 1 or RAID 5.
2. Configure the storage workload.
3. Simulate a disk failure.
4. Select an available recovery method.
5. Calibrate CPU and GPU performance.
6. Explore the Advanced 3D Data Centre.
7. Inspect individual disks and hardware components.
8. Explore storage regions and clipping planes.
9. Observe recovery animations and heatmaps.
10. Assemble a drive inside the virtual server.
11. Inject and diagnose hardware faults.
12. Run comparative benchmarks and export results.

---

## Automated Testing

Run the complete automated test suite:

```bash
npm test
```

### Recorded Test Results

| Test suite | Expected tests | Result |
|---|---:|---|
| RAID functionality | 22 | PASS |
| Large workload recovery | 24 | PASS |
| Adaptive processor selection | 6 | PASS |
| Automatic recovery | 6 | PASS |
| Volume inspection | 11 | PASS |
| Recovery flow | 8 | PASS |
| Historical replay | 10 | PASS |
| Graphics benchmarking | 6 | PASS |
| Hardware assembly | 10 | PASS |
| HDD mechanics | 10 | PASS |
| Hardware diagnostics | 12 | PASS |
| **Total** | **125** | **11/11 suites passed** |

### Recorded Build and Test Environment

| Metric | Result |
|---|---|
| Platform | macOS |
| Device | Apple MacBook Air M2 |
| Memory | 8 GB |
| Application version | 3.1.0 |
| Vite version | 8.4.1 |
| Passed test suites | 11/11 |
| Failed test suites | 0 |
| Expected individual tests | 125 |
| Test execution time | 851.56 ms |
| Production build | Successful |
| Build time | 161 ms |

These measurements represent a single recorded local execution.
Results may vary across hardware and software environments.

Automated tests do not replace interactive browser testing.

---

## Performance Evaluation

The application supports two experimental categories.

### Storage Recovery

- CPU-only recovery
- GPU-only recovery where available
- Adaptive processor selection
- Workload-dependent execution time comparison
- CSV result export

### Graphics Performance

- Conventional mesh rendering
- GPU instancing
- Adaptive level of detail
- Controlled graphics benchmarking
- CSV result export

Hardware capability, browser support, workload size and driver
implementation can influence performance.

---

## Academic and Engineering Contribution

RAIDVision 3D integrates three computer science disciplines.

| Discipline | Implementation |
|---|---|
| Computer Graphics and Virtual Reality | Interactive 3D rendering, transformations, clipping and hardware modelling |
| Parallel Architecture and GPU Programming | Parallel XOR computation, WebGPU and processor selection |
| Information Storage Management | RAID configurations, redundancy and recovery |

The engineering contribution is the integration of adaptive recovery
experiments with hierarchical storage visualization, hardware
assembly, diagnostic simulation and graphics optimization.

The project uses established RAID algorithms, GPU computing methods
and rendering techniques.

---

## Limitations

- Storage arrays and hardware faults are simulated.
- Hardware models are educational representations.
- Connector dimensions and internal geometry are illustrative.
- Spindle animations are intentionally slowed for observation.
- WebGPU availability depends on browser and hardware support.
- Adaptive recovery selects one processor per operation.
- CPU and GPU execution are not combined within a single recovery.
- Recovery animations illustrate completed operations.
- Heatmaps do not represent measured per-block execution timings.
- Historical events are cleared when the page is refreshed.
- Graphics benchmarking uses controlled representative scenes.
- Hardware diagnostics support one injected fault at a time.
- Diagnostic simulations do not perform physical SMART tests.
- Virtual repairs do not represent guaranteed physical repairs.

---

## Future Improvements

- RAID 6 and RAID 10 simulation
- Predictive disk failure modelling
- Machine learning-based workload prediction
- Hybrid CPU-GPU recovery experiments
- Persistent benchmark history
- Additional cross-platform performance evaluation

---

## Privacy and Safety

RAIDVision 3D operates on virtual storage arrays and simulated
numerical blocks. Experimental exports are generated locally.

No physical storage modification is performed.

