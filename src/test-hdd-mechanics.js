import assert from 'node:assert/strict';

import {

    TRACK_COUNT,
    SECTOR_COUNT,
    ASSEMBLY_ORDER,
    CENTRE_X,
    CENTRE_Z,

    normalizeAngle,
    trackRadius,
    actuatorAngle,
    headPosition,
    sectorAlignment,
    remainingRotation,
    visualAngularSpeed,
    assemblyMembers,
    readLogicalBlock

} from './cgvr/hdd-mechanics-model.js';

import {
    createArray,
    failDisk
} from './raid.js';

let passed = 0;

function test(name, fn) {

    fn();

    passed++;

    console.log('PASS:', name);
}

test('Magnetic tracks have increasing radii', () => {

    for (let i = 2; i <= TRACK_COUNT; i++) {

        assert.ok(
            trackRadius(i) > trackRadius(i - 1)
        );
    }
});

test('Track selection stays within bounds', () => {

    assert.equal(
        trackRadius(0),
        trackRadius(1)
    );

    assert.equal(
        trackRadius(100),
        trackRadius(TRACK_COUNT)
    );
});

test('Actuator angles are finite for every track', () => {

    for (let i = 1; i <= TRACK_COUNT; i++) {

        assert.ok(
            Number.isFinite(actuatorAngle(i))
        );
    }
});

test('Head reaches the correct track radius', () => {

    for (let i = 1; i <= TRACK_COUNT; i++) {

        const point = headPosition(i);

        const radius = Math.hypot(
            point.x - CENTRE_X,
            point.z - CENTRE_Z
        );

        assert.ok(
            Math.abs(radius - trackRadius(i)) < 0.000001
        );
    }
});

test('Sector rotation aligns with the read/write head', () => {

    for (let track = 1; track <= TRACK_COUNT; track++) {

        for (
            let sector = 1;
            sector <= SECTOR_COUNT;
            sector++
        ) {

            const rotation = sectorAlignment(
                track, sector
            );

            const angle =
                rotation +
                (sector - 1) *
                Math.PI * 2 / SECTOR_COUNT;

            const radius = trackRadius(track);

            const x =
                CENTRE_X + radius * Math.cos(angle);

            const z =
                CENTRE_Z - radius * Math.sin(angle);

            const head = headPosition(track);

            assert.ok(
                Math.hypot(
                    x - head.x,
                    z - head.z
                ) < 0.000001
            );
        }
    }
});

test('Angular rotation wraps correctly', () => {

    const angle = normalizeAngle(-Math.PI / 2);

    assert.ok(
        Math.abs(angle - Math.PI * 1.5) < 0.000001
    );

    assert.ok(

        Math.abs(

            remainingRotation(
                Math.PI * 1.5,
                Math.PI * 0.5
            ) - Math.PI

        ) < 0.000001
    );
});

test('Higher RPM produces faster visual rotation', () => {

    assert.ok(

        visualAngularSpeed(7200) >
        visualAngularSpeed(5400)
    );

    assert.ok(

        visualAngularSpeed(5400) >
        visualAngularSpeed(3600)
    );
});

test('Guided assembly contains every component once', () => {

    assert.deepEqual(
        assemblyMembers(0),
        [1]
    );

    const complete = assemblyMembers(
        ASSEMBLY_ORDER.length
    );

    assert.equal(complete.length, 8);

    assert.equal(new Set(complete).size, 8);
});

test('Logical block read preserves actual RAID values', () => {

    const array = createArray(5, 4);

    const before = array.disks.map(
        disk => [...disk]
    );

    const result = readLogicalBlock(array, 1, 2);

    assert.equal(result.ok, true);

    assert.equal(
        result.value,
        array.disks[1][1]
    );

    assert.deepEqual(

        array.disks.map(disk => [...disk]),

        before
    );
});

test('Failed disks and invalid blocks are rejected', () => {

    const array = createArray(5, 4);

    failDisk(array, 1);

    assert.equal(
        readLogicalBlock(array, 1, 1).ok,
        false
    );

    assert.equal(
        readLogicalBlock(array, 0, 0).ok,
        false
    );

    assert.equal(
        readLogicalBlock(array, 0, 5).ok,
        false
    );
});

console.log(
    `\n${passed}/10 HDD Mechanics Tests Passed.`
);
