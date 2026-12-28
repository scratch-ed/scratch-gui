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
 * Apply the VM's active-thread criteria to a serialized thread.
 * @param {object} thread Serialized runtime thread.
 * @returns {boolean} Whether the thread can still execute.
 */
const isActiveSerializedThread = thread =>
    !thread.isKilled && Array.isArray(thread.stack) && thread.stack.length > 0 && thread.status !== 4;

/**
 * Check whether the runtime contains a live non-monitor project thread.
 * @param {object} runtime The Scratch VM runtime.
 * @returns {boolean} Whether a project thread is still present.
 */
const hasProjectThreads = runtime => runtime.threads.some(thread =>
    !thread.updateMonitor && !thread.isKilled && thread.stack.length > 0 &&
    thread.status !== thread.constructor.STATUS_DONE
);

export {WAITING_BLOCK_OPCODES, WAITING_THREAD_STATUSES, hasProjectThreads, isActiveSerializedThread};
