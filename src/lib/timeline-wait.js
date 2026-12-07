// These blocks are also used by the recorded wait-period visualization.
const WAITING_BLOCK_OPCODES = new Set([
    'control_wait',
    'control_wait_until',
    'event_broadcastandwait',
    'sensing_askandwait'
]);

// These thread statuses indicate that a thread is currently waiting.
const WAITING_THREAD_STATUSES = new Set([1, 2, 3]);

/**
 * Check whether every live project thread is currently at a wait block.
 * @param {object} runtime The Scratch VM runtime.
 * @returns {boolean} Whether at least one project thread exists and all are waiting.
 */
const areProjectThreadsWaiting = runtime => {
    const threads = runtime.threads.filter(thread =>
        !thread.updateMonitor && !thread.isKilled && thread.stack.length > 0 &&
        thread.status !== thread.constructor.STATUS_DONE
    );

    return threads.length > 0 && threads.every(thread => {
        const blockId = thread.peekStack();
        const blocks = thread.blockContainer || (thread.target && thread.target.blocks);
        const block = blocks && blocks.getBlock(blockId);
        const frame = thread.peekStackFrame();
        const context = frame && frame.executionContext;
        if (!block || thread.blockGlowInFrame !== blockId) {
            return false;
        }

        // If the thread status indicates waiting, consider it as waiting.
        if (block.opcode === 'control_wait') {
            return Boolean(context && context.timer && typeof context.duration === 'number' &&
                Date.now() - context.timer.startTime < context.duration);
        }

        // Other timed blocks, such as glide, can keep executing while their timer runs.
        return WAITING_BLOCK_OPCODES.has(block.opcode) ||
            block.opcode === 'debugger_waitUntilConditionalAndBreak';
    });
};

/**
 * Check whether the runtime contains a live non-monitor project thread.
 * @param {object} runtime The Scratch VM runtime.
 * @returns {boolean} Whether a project thread is still present.
 */
const hasProjectThreads = runtime => runtime.threads.some(thread =>
    !thread.updateMonitor && !thread.isKilled && thread.stack.length > 0 &&
    thread.status !== thread.constructor.STATUS_DONE
);

export {WAITING_BLOCK_OPCODES, WAITING_THREAD_STATUSES, areProjectThreadsWaiting, hasProjectThreads};
