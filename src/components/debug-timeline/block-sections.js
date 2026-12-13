import log from '../../lib/log';

/**
 * Attach observed stack positions to copied thread periods.
 * @param {Map} activeThreads Copied timeline periods keyed by top block.
 * @param {Array} snapshots Recorded runtime snapshots in chronological order.
 * @param {string} targetId Selected target ID.
 * @param {object} target The selected VM target.
 * @returns {void} Updates the copied periods, never the recorded history.
 */
const addBlockSections = (activeThreads, snapshots, targetId, target) => {
    if (!target || !target.blocks) return;

    const periodIndexes = new Map();
    // Keep track of the current period index for each top block to efficiently find the relevant period for each snapshot.
    snapshots.forEach(snapshot => {
        const threads = snapshot.runtimeSnapshot && snapshot.runtimeSnapshot.threads;
        if (!threads) return;

        // Iterate over each serialized thread in the snapshot to update block sections for active threads.
        threads.forEach(serialized => {
            let thread;
            try {
                thread = JSON.parse(serialized);
            } catch (error) {
                log.warn('Failed to parse thread for timeline block sections:', error);
                return;
            }
            // Skip threads that do not belong to the selected target or are not tracked in active threads.
            if (thread.targetId !== targetId || !activeThreads.has(thread.topBlock)) return;

            // Get the periods for the current top block and determine the relevant period for the current snapshot.
            const periods = activeThreads.get(thread.topBlock).periods;
            let index = periodIndexes.get(thread.topBlock) || 0;
            while (index + 1 < periods.length && periods[index + 1].start <= snapshot.timestamp) {
                index++;
            }
            periodIndexes.set(thread.topBlock, index);
            const period = periods[index];
            // Skip if the snapshot timestamp is outside the current period.
            if (snapshot.timestamp < period.start ||
                (period.end !== null && snapshot.timestamp > period.end)) return;

            const stack = thread.stack || [];
            const blockId = stack[stack.length - 1];
            const block = blockId && target.blocks.getBlock(blockId);
            const sections = period.blockSections;
            const previous = sections[sections.length - 1];
            const opcode = block && block.opcode;
            // Skip adding a new section if it is the same as the previous one.
            if (previous && previous.blockId === blockId && previous.opcode === opcode) return;

            if (previous) previous.end = snapshot.timestamp;
            sections.push({start: snapshot.timestamp, end: null, blockId, opcode});
        });
    });
};

export {addBlockSections};
