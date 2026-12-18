
// RAIDVision 3D Version 2.0
// Variable-sized RAID storage engine

export function createArray(level = 5, stripeCount = 4) {
    level = Number(level);
    stripeCount = Number(stripeCount);

    if (![0, 1, 5].includes(level)) {
        throw new Error("Unsupported RAID level");
    }

    if (
        !Number.isInteger(stripeCount) ||
        stripeCount < 4 ||
        stripeCount > 2097152
    ) {
        throw new Error("Invalid storage workload");
    }

    const diskCount = level === 1 ? 2 : 4;

    const disks = Array.from(
        { length: diskCount },
        () => new Uint32Array(stripeCount)
    );

    let data = 1;

    for (let stripe = 0; stripe < stripeCount; stripe++) {

        // RAID 0: Striping
        if (level === 0) {
            for (let d = 0; d < diskCount; d++) {
                disks[d][stripe] = data++;
            }
        }

        // RAID 1: Mirroring
        if (level === 1) {
            const value = data++;

            disks[0][stripe] = value;
            disks[1][stripe] = value;
        }

        // RAID 5: Distributed parity
        if (level === 5) {
            const parityDisk = stripe % diskCount;
            let parity = 0;

            for (let d = 0; d < diskCount; d++) {
                if (d === parityDisk) continue;

                const value = data++;

                disks[d][stripe] = value;
                parity ^= value;
            }

            disks[parityDisk][stripe] = parity;
        }
    }

    return { level, disks, stripeCount };
}

// Simulate disk failure
export function failDisk(array, diskIndex) {
    if (
        !Number.isInteger(diskIndex) ||
        diskIndex < 0 ||
        diskIndex >= array.disks.length
    ) {
        throw new Error("Invalid disk index");
    }

    array.disks[diskIndex] = null;
}

// Check whether recovery is possible
export function isRecoverable(array) {
    const failures = array.disks.filter(
        disk => disk === null
    ).length;

    if (array.level === 0) {
        return failures === 0;
    }

    return failures <= 1;
}

// Sequential CPU recovery
export function recoverDisk(array) {
    const failedIndex = array.disks.indexOf(null);

    if (failedIndex === -1) return true;

    if (!isRecoverable(array)) return false;

    const healthyDisks = array.disks.filter(
        disk => disk !== null
    );

    // RAID 1 recovery
    if (array.level === 1) {
        array.disks[failedIndex] =
            healthyDisks[0].slice();

        return true;
    }

    // RAID 5 recovery
    if (array.level === 5) {
        const recovered = new Uint32Array(
            array.stripeCount
        );

        for (let i = 0; i < array.stripeCount; i++) {
            recovered[i] =
                healthyDisks[0][i] ^
                healthyDisks[1][i] ^
                healthyDisks[2][i];
        }

        array.disks[failedIndex] = recovered;

        return true;
    }

    return false;
}
