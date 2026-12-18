export function captureState(array) {

    return {
        level: Number(array.level),
        blocks: array.stripeCount,

        disks: array.disks.map(disk =>
            disk === null ? 'failed' : 'healthy'
        )
    };
}

export function createHistory({
    limit = 300,
    clock = () => performance.now()
} = {}) {

    const entries = [];

    let currentArray = null;
    let previousState = null;
    let sequence = 0;
    let started = clock();

    function append(type, description, state, recovery = null) {

        const entry = {
            id: ++sequence,

            elapsedMs: Math.max(
                0, clock() - started
            ),

            type,
            description,

            state: {
                level: state.level,
                blocks: state.blocks,
                disks: [...state.disks]
            },

            recovery: recovery
                ? {
                    ...recovery,
                    sources: [...recovery.sources]
                }
                : null
        };

        entries.push(entry);

        if (entries.length > limit) {
            entries.shift();
        }

        return entry;
    }

    function observe(array) {

        if (!array) return null;

        const state = captureState(array);

        const replaced = array !== currentArray;

        let type = null;
        let description = '';

        if (!previousState) {

            type = 'initialization';

            description =
                `RAID ${state.level} initialized`;

        } else if (replaced) {

            type = 'configuration';

            description =
                `Storage initialized or reset: ` +
                `RAID ${state.level}, ` +
                `${state.blocks.toLocaleString()} blocks`;

        } else {

            const failed = [];
            const restored = [];

            state.disks.forEach((status, index) => {

                const before =
                    previousState.disks[index];

                if (
                    status === 'failed' &&
                    before !== 'failed'
                ) {
                    failed.push(index + 1);
                }

                if (
                    status === 'healthy' &&
                    before === 'failed'
                ) {
                    restored.push(index + 1);
                }
            });

            if (failed.length || restored.length) {

                type = 'state-change';

                const changes = [];

                if (failed.length) {

                    changes.push(
                        `Disk(s) ${failed.join(', ')} failed`
                    );
                }

                if (restored.length) {

                    changes.push(
                        `Disk(s) ${restored.join(', ')} restored`
                    );
                }

                description = changes.join('; ');

            } else if (
                state.level !== previousState.level ||
                state.blocks !== previousState.blocks ||
                state.disks.length !== previousState.disks.length
            ) {

                type = 'configuration';

                description = 'Storage configuration changed';
            }
        }

        currentArray = array;
        previousState = state;

        return type
            ? append(type, description, state)
            : null;
    }

    function recordRecovery(array, record) {

        if (!array || array !== currentArray) {
            return null;
        }

        if (
            !record ||
            !Number.isInteger(record.target) ||
            record.target < 0 ||
            record.target >= array.disks.length ||
            array.disks[record.target] === null
        ) {
            return null;
        }

        const processor = String(
            record.processor
        ).toUpperCase();

        if (!['CPU', 'GPU'].includes(processor)) {
            return null;
        }

        const metadata = {

            target: record.target,

            processor,

            recommended: record.recommended || processor,

            fallback: Boolean(record.fallback),

            mode: record.mode || 'Manual',

            sources: Array.isArray(record.sources)
                ? [...record.sources]
                : [],

            computeTime: Number.isFinite(record.computeTime)
                ? record.computeTime
                : null
        };

        const description = metadata.fallback
            ? `Disk ${record.target + 1}: GPU to CPU fallback`
            : `Disk ${record.target + 1}: ${processor} recovery completed`;

        return append(
            'recovery',
            description,
            captureState(array),
            metadata
        );
    }

    function clear(array = currentArray) {

        entries.length = 0;

        currentArray = null;
        previousState = null;
        sequence = 0;
        started = clock();

        return observe(array);
    }

    function list() {

        return structuredClone(entries);
    }

    return {
        observe,
        recordRecovery,
        clear,
        list
    };
}
