import log from '../../lib/log';
import {isActiveSerializedThread} from '../../lib/timeline-wait.js';

/**
 * Read the last completed iteration and an available literal loop total.
 * @param {object} thread The serialized thread.
 * @param {object} block The current VM block.
 * @param {object} target The selected VM target.
 * @returns {object} The one-based iteration and total, or null where unavailable.
 */
const getLoopIteration = (thread, block, target) => {
    const unavailable = {iteration: null, total: null};
    if (!block || (block.opcode !== 'control_repeat' && block.opcode !== 'control_for_each')) return unavailable;
    const frame = (thread.stackFrames || [])[(thread.stack || []).length - 1];
    const context = frame && frame.executionContext;
    if (!frame || !frame.isLoop || !context) return unavailable;

    const isForEach = block.opcode === 'control_for_each';
    const input = block.inputs && block.inputs[isForEach ? 'VALUE' : 'TIMES'];
    const literal = input && input.block && input.block === input.shadow && target.blocks.getBlock(input.block);
    const field = literal && literal.shadow && ['math_number', 'math_whole_number', 'math_positive_number',
        'math_integer'].includes(literal.opcode) && literal.fields && literal.fields.NUM;
    const count = field && Number(field.value);
    const total = field && (isForEach ? Math.ceil(count) : Math.round(count));
    const validTotal = Number.isSafeInteger(total) && total > 0;
    if (isForEach) {
        const iteration = Number.isSafeInteger(context.index) && context.index > 0 ? context.index : null;
        return {iteration, total: iteration !== null && validTotal && iteration <= total ? total : null};
    }

    const remaining = context.loopCounter;
    if (!validTotal || !Number.isInteger(remaining) || remaining < 0 || remaining >= total) return unavailable;
    return {iteration: total - remaining, total};
};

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
    snapshots.forEach((snapshot, snapshotIndex) => {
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
            if (thread.targetId !== targetId || !activeThreads.has(thread.topBlock) ||
                !isActiveSerializedThread(thread)) return;

            // Get the periods for the current top block and determine the relevant period for the current snapshot.
            const periods = activeThreads.get(thread.topBlock).periods;
            let index = periodIndexes.get(thread.topBlock) || 0;
            // Advance the period index until the start of the next period is after the current snapshot.
            while (index + 1 < periods.length &&
                (typeof periods[index + 1].startSnapshotIndex === 'number' ? // Use snapshot index if available
                    periods[index + 1].startSnapshotIndex <= snapshotIndex : // Fallback to timestamp comparison
                    periods[index + 1].start <= snapshot.timestamp)) {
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
            const loop = getLoopIteration(thread, block, target);
            // Skip adding a new section if it is the same as the previous one.
            if (previous && previous.blockId === blockId && previous.opcode === opcode &&
                previous.loopIteration === loop.iteration && previous.loopTotal === loop.total) return;

            if (previous) previous.end = snapshot.timestamp;
            sections.push({
                start: snapshot.timestamp,
                snapshotIndex,
                end: null,
                blockId,
                opcode,
                loopIteration: loop.iteration,
                loopTotal: loop.total
            });
        });
    });
};

export {addBlockSections};
