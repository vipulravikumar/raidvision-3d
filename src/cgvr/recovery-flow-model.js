export const RECOVERY_EVENT = 'raidvision:recovery-completed';

export function createRecoveryRecord(array, index, options) {

    if (
        !array ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= array.disks.length ||
        array.disks[index] === null
    ) {
        return null;
    }

    const processor = String(
        options.processor
    ).toUpperCase();

    if (!['CPU', 'GPU'].includes(processor)) {
        throw new Error('Invalid recovery processor');
    }

    return {
        level: Number(array.level),
        target: index,
        blocks: array.stripeCount,

        sources: array.disks
            .map((disk, i) => ({
                disk,
                index: i
            }))
            .filter(item =>
                item.index !== index &&
                item.disk !== null
            )
            .map(item => item.index),

        processor,

        recommended:
            options.recommended || processor,

        fallback: Boolean(options.fallback),

        mode: options.mode || 'Manual',

        computeTime: Number(options.computeTime),

        timestamp: Date.now()
    };
}

export function publishRecovery(array, index, options) {

    const record = createRecoveryRecord(
        array,
        index,
        options
    );

    if (!record) return;

    document.dispatchEvent(
        new CustomEvent(RECOVERY_EVENT, {
            detail: { array, record }
        })
    );
}

// Convert a visual heatmap region into a logical range.

export function heatmapRange(total, regions, index) {

    return {
        start: Math.floor(
            index * total / regions
        ),

        end: Math.floor(
            (index + 1) * total / regions
        )
    };
}

// These states describe an educational playback.
// They do not measure individual block completion times.

export function playbackState(progress, index, count) {

    const p = Math.max(
        0,
        Math.min(1, progress)
    );

    if (p < 1 / 3) {
        return 'missing';
    }

    if (p < 2 / 3) {
        return 'pending';
    }

    const fraction = (p - 2 / 3) * 3;

    const recovered = Math.min(
        count,
        Math.floor(fraction * count + 0.000001)
    );

    return index < recovered
        ? 'reconstructed'
        : 'pending';
}
