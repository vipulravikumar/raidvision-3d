export const TRACK_COUNT = 8;
export const SECTOR_COUNT = 12;

export const ASSEMBLY_ORDER = [
    0, 5, 2, 3, 4, 6, 7
];

export const ARM_LENGTH = 2.45;

export const PIVOT_X = 1.5;
export const PIVOT_Z = 1.5;

export const CENTRE_X = -0.25;
export const CENTRE_Z = -0.65;

export function normalizeAngle(angle) {

    const full = Math.PI * 2;

    return ((angle % full) + full) % full;
}

export function trackRadius(track) {

    const index = Math.max(
        1, Math.min(TRACK_COUNT, Math.round(track))
    );

    return 0.45 +
        (index - 1) / (TRACK_COUNT - 1) * 1.02;
}

export function actuatorAngle(track) {

    const radius = trackRadius(track);

    const dx = CENTRE_X - PIVOT_X;
    const dz = CENTRE_Z - PIVOT_Z;

    const distance = Math.hypot(dx, dz);

    const direction = Math.atan2(dz, dx);

    const cosine = (
        distance * distance +
        ARM_LENGTH * ARM_LENGTH -
        radius * radius
    ) / (
        2 * distance * ARM_LENGTH
    );

    const offset = Math.acos(
        Math.max(-1, Math.min(1, cosine))
    );

    return -(direction + offset);
}

export function headPosition(track) {

    const angle = actuatorAngle(track);

    return {

        x: PIVOT_X +
            ARM_LENGTH * Math.cos(angle),

        z: PIVOT_Z -
            ARM_LENGTH * Math.sin(angle)
    };
}

export function sectorAlignment(track, sector) {

    const head = headPosition(track);

    const headAngle = Math.atan2(
        -(head.z - CENTRE_Z),
        head.x - CENTRE_X
    );

    const sectorAngle =
        (sector - 1) * Math.PI * 2 / SECTOR_COUNT;

    return normalizeAngle(
        headAngle - sectorAngle
    );
}

export function remainingRotation(current, target) {

    return normalizeAngle(target - current);
}

export function visualAngularSpeed(rpm) {

    // Deliberate slow motion for classroom visualization.

    return rpm / 7200 * Math.PI * 2 * 1.8;
}

export function assemblyMembers(count) {

    return [
        1,
        ...ASSEMBLY_ORDER.slice(
            0,
            Math.max(0, Math.min(
                ASSEMBLY_ORDER.length,
                count
            ))
        )
    ];
}

export function readLogicalBlock(array, diskIndex, block) {

    if (
        !array ||
        !Number.isInteger(diskIndex) ||
        diskIndex < 0 ||
        diskIndex >= array.disks.length ||
        !Number.isInteger(block) ||
        block < 1 ||
        block > array.stripeCount
    ) {

        return {
            ok: false,
            reason: 'Invalid logical block or disk.'
        };
    }

    const disk = array.disks[diskIndex];

    if (disk === null) {

        return {
            ok: false,
            reason: 'The selected RAID disk has failed.'
        };
    }

    return {
        ok: true,
        value: disk[block - 1] >>> 0
    };
}
