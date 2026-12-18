export function createAssemblyState() {

    return {
        mounted: false,
        insertion: 0,
        locked: false,
        dataConnected: false,
        powerConnected: false
    };
}

export function assemblyAction(state, action, value) {

    const next = { ...state };

    switch (action) {

        case 'mount':

            next.mounted = true;
            break;

        case 'insert':

            if (!next.mounted || next.locked) return next;

            if (!Number.isFinite(value)) return next;

            next.insertion = Math.max(
                0, Math.min(100, value)
            );

            break;

        case 'lock':

            if (!next.mounted || next.insertion !== 100) {
                return next;
            }

            next.locked = true;
            break;

        case 'unlock':

            next.locked = false;
            next.dataConnected = false;
            next.powerConnected = false;
            break;

        case 'data':

            if (next.locked) {
                next.dataConnected = !next.dataConnected;
            }

            break;

        case 'power':

            if (next.locked) {
                next.powerConnected = !next.powerConnected;
            }

            break;

        case 'reset':

            return createAssemblyState();
    }

    return next;
}

export function assemblyReady(state) {

    return state.mounted &&
        state.insertion === 100 &&
        state.locked &&
        state.dataConnected &&
        state.powerConnected;
}

export function assemblyInstruction(state) {

    if (!state.mounted) {
        return 'Step 1: Mount the hard drive inside its carrier.';
    }

    if (state.insertion < 100) {
        return 'Step 2: Slide the carrier into the server bay.';
    }

    if (!state.locked) {
        return 'Step 3: Close the carrier locking handle.';
    }

    if (!state.dataConnected) {
        return 'Step 4: Enable and inspect the data connection.';
    }

    if (!state.powerConnected) {
        return 'Step 5: Enable and inspect the power connection.';
    }

    return 'Step 6: Run the simulated connectivity test.';
}
