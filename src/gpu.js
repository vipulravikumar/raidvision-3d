
// RAIDVision 3D - PAGP GPU Computing Engine

let gpuContext;

// Initialize WebGPU
async function initializeGPU() {
    if (!gpuContext) {
        gpuContext = (async () => {
            if (!navigator.gpu) {
                throw new Error("WebGPU not supported");
            }

            const adapter = await navigator.gpu.requestAdapter();

            if (!adapter) {
                throw new Error("GPU adapter unavailable");
            }

            const device = await adapter.requestDevice();

            // WGSL parallel compute shader
            const shader = device.createShaderModule({
                code: `
                    @group(0) @binding(0)
                    var<storage, read> a: array<u32>;

                    @group(0) @binding(1)
                    var<storage, read> b: array<u32>;

                    @group(0) @binding(2)
                    var<storage, read> c: array<u32>;

                    @group(0) @binding(3)
                    var<storage, read_write> result: array<u32>;

                    @compute @workgroup_size(64)
                    fn main(
                        @builtin(global_invocation_id)
                        id: vec3<u32>
                    ) {
                        let i = id.x;

                        if (i < arrayLength(&result)) {
                            result[i] = a[i] ^ b[i] ^ c[i];
                        }
                    }
                `
            });

            const pipeline =
                await device.createComputePipelineAsync({
                    layout: "auto",
                    compute: {
                        module: shader,
                        entryPoint: "main"
                    }
                });

            return { device, pipeline };
        })();
    }

    return gpuContext;
}

// Sequential CPU computation
export function xorCPU(a, b, c) {
    const result = new Uint32Array(a.length);

    for (let i = 0; i < a.length; i++) {
        result[i] = a[i] ^ b[i] ^ c[i];
    }

    return result;
}

// Parallel GPU computation
export async function xorGPU(a, b, c) {
    if (!a.length ||
        a.length !== b.length ||
        a.length !== c.length) {
        throw new Error("Invalid input arrays");
    }

    const { device, pipeline } = await initializeGPU();

    const size = a.byteLength;
    const buffers = [];

    function createInput(data) {
        const buffer = device.createBuffer({
            size,
            usage:
                GPUBufferUsage.STORAGE |
                GPUBufferUsage.COPY_DST
        });

        buffers.push(buffer);
        device.queue.writeBuffer(buffer, 0, data);

        return buffer;
    }

    try {
        const bufferA = createInput(a);
        const bufferB = createInput(b);
        const bufferC = createInput(c);

        const output = device.createBuffer({
            size,
            usage:
                GPUBufferUsage.STORAGE |
                GPUBufferUsage.COPY_SRC
        });

        buffers.push(output);

        const readback = device.createBuffer({
            size,
            usage:
                GPUBufferUsage.COPY_DST |
                GPUBufferUsage.MAP_READ
        });

        buffers.push(readback);

        const bindGroup = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: bufferA } },
                { binding: 1, resource: { buffer: bufferB } },
                { binding: 2, resource: { buffer: bufferC } },
                { binding: 3, resource: { buffer: output } }
            ]
        });

        const encoder = device.createCommandEncoder();

        const pass = encoder.beginComputePass();

        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);

        pass.dispatchWorkgroups(
            Math.ceil(a.length / 64)
        );

        pass.end();

        encoder.copyBufferToBuffer(
            output, 0, readback, 0, size
        );

        device.queue.submit([encoder.finish()]);

        await readback.mapAsync(GPUMapMode.READ);

        const result = new Uint32Array(
            readback.getMappedRange().slice(0)
        );

        readback.unmap();

        return result;

    } finally {
        buffers.forEach(buffer => buffer.destroy());
    }
}

// CPU vs GPU benchmark
export async function runBenchmark(
    count = 1048576
) {
    const a = new Uint32Array(count);
    const b = new Uint32Array(count);
    const c = new Uint32Array(count);

    for (let i = 0; i < count; i++) {
        a[i] = Math.imul(i + 1, 2654435761);
        b[i] = Math.imul(i + 7, 1597334677);
        c[i] = Math.imul(i + 11, 2246822519);
    }

    // Warm up both processing methods
    xorCPU(a, b, c);
    await xorGPU(a, b, c);

    const cpuTimes = [];
    const gpuTimes = [];

    let correct = true;

    // Repeat the test three times
    for (let run = 0; run < 3; run++) {
        let start = performance.now();

        const cpuResult = xorCPU(a, b, c);

        cpuTimes.push(performance.now() - start);

        start = performance.now();

        const gpuResult = await xorGPU(a, b, c);

        gpuTimes.push(performance.now() - start);

        // Verify that every result matches
        correct = correct && cpuResult.every(
            (value, index) => value === gpuResult[index]
        );
    }

    const median = values =>
        [...values].sort((a, b) => a - b)[1];

    const cpuTime = median(cpuTimes);
    const gpuTime = median(gpuTimes);

    return {
        count,
        cpuTime,
        gpuTime,
        speedup: cpuTime / gpuTime,
        correct,
        workgroups: Math.ceil(count / 64)
    };
}
