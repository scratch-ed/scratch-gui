const SET_CONTEXT = 'scratch-gui/time-slider/SET_CONTEXT';
const START_DEBUG = 'scratch-gui/time-slider/START_DEBUG';
const START_TEST = 'scratch-gui/time-slider/START_TEST';
const FINISH_TEST = 'scratch-gui/time-slider/FINISH_TEST';
const CLOSE_SLIDER = 'scratch-gui/time-slider/CLOSE_SLIDER';
const SET_NUMBER_OF_FRAMES = 'scratch-gui/time-slider/SET_NUMBER_OF_FRAMES';
const SET_TIMESTAMPS = 'scratch-gui/time-slider/SET_TIMESTAMPS';
const ADD_EVENT = 'scratch-gui/time-slider/ADD_EVENT';
const SET_EVENTS = 'scratch-gui/time-slider/SET_EVENTS';
const SET_VISIBLE_KEYS = 'scratch-gui/time-slider/SET_VISIBLE_KEYS';
const SET_ACTIVE_THREADS = 'scratch-gui/time-slider/SET_ACTIVE_THREADS';
const ADD_ACTIVE_THREAD = 'scratch-gui/time-slider/ADD_ACTIVE_THREAD';
const END_ACTIVE_THREAD = 'scratch-gui/time-slider/END_ACTIVE_THREAD';
const END_UNOBSERVED_THREADS = 'scratch-gui/time-slider/END_UNOBSERVED_THREADS';
const START_RECORDED_THREAD = 'scratch-gui/time-slider/START_RECORDED_THREAD';
const RESTART_ACTIVE_THREAD = 'scratch-gui/time-slider/RESTART_ACTIVE_THREAD';
const STOP_ACTIVE_THREAD = 'scratch-gui/time-slider/STOP_ACTIVE_THREAD';
const SET_PAUSED = 'scratch-gui/time-slider/SET_PAUSED';
const SET_CHANGED = 'scratch-gui/time-slider/SET_CHANGED';
const SET_REMOVE_FUTURE = 'scratch-gui/time-slider/SET_REMOVE_FUTURE';
const SET_TIME_FRAME = 'scratch-gui/time-slider/SET_TIME_FRAME';
const ZOOM_IN = 'scratch-gui/time-slider/ZOOM_IN';
const ZOOM_OUT = 'scratch-gui/time-slider/ZOOM_OUT';
const ZOOM_RESET = 'scratch-gui/time-slider/ZOOM_RESET';
const LOCATE_ACTIVE_BULLET = 'scratch-gui/time-slider/LOCATE_ACTIVE_BULLET';
const DEBUG_ZOOM_IN = 'scratch-gui/time-slider/DEBUG_ZOOM_IN';
const DEBUG_ZOOM_OUT = 'scratch-gui/time-slider/DEBUG_ZOOM_OUT';
const DEBUG_ZOOM_RESET = 'scratch-gui/time-slider/DEBUG_ZOOM_RESET';
const LOCATE_DEBUG_BULLET = 'scratch-gui/time-slider/LOCATE_DEBUG_BULLET';
const SET_EXPORT_TRIGGER = 'scratch-gui/time-slider/SET_EXPORT_TRIGGER';
const SET_HEATMAP_VISIBLE = 'scratch-gui/time-slider/SET_HEATMAP_VISIBLE';
const SET_SPRITE_POSITIONS = 'scratch-gui/time-slider/SET_SPRITE_POSITIONS';
const ADD_SPRITE_POSITION = 'scratch-gui/time-slider/ADD_SPRITE_POSITION';
const CLEAR_SPRITE_POSITIONS = 'scratch-gui/time-slider/CLEAR_SPRITE_POSITIONS';
const SET_HEATMAP_INTENSITY = 'scratch-gui/time-slider/SET_HEATMAP_INTENSITY';

const TimeSliderMode = Object.freeze({
    OFF: 'off',
    DEBUG: 'debug',
    TEST_RUNNING: 'running',
    TEST_FINISHED: 'finished'
});

const TimeSliderStates = Object.values(TimeSliderMode);

const initialState = {
    // State related to the debugger and tester time slider.
    context: null,
    timeSliderMode: TimeSliderMode.OFF,
    numberOfFrames: 0,
    timestamps: [],
    events: [],
    visibleKeys: ['any'],
    activeThreads: new Map(),
    paused: false,
    changed: false,
    removeFuture: false,
    timeFrame: 0,
    zoomLevel: 1,
    debugZoomLevel: 1,
    minZoomLevel: 0.1,
    maxZoomLevel: 2,
    zoomStep: 0.1,
    locateActiveBullet: false,
    locateDebugBullet: false,
    exportTrigger: false,
    heatmapVisible: false,
    spritePositions: [],
    heatmapIntensity: 10
};

/**
 * End a script period at a recorded boundary.
 * @param {Map} threads Timeline periods for the selected target.
 * @param {object} boundary Recorded thread boundary.
 * @returns {object|null} The ended period, if one was active.
 */
const endThreadAtBoundary = (threads, boundary) => {
    const active = threads.get(boundary.topBlock);
    // If there is no active period for this thread or the previous period has ended, there is nothing to do.
    if (!active || !active.periods.length) return null;
    const previous = active.periods[active.periods.length - 1];
    if (previous.hasEnded) return null;
    const wait = previous.waitPeriods[previous.waitPeriods.length - 1];
    // If there is a wait period that has not ended, mark its end time.
    if (wait && wait.end === null) wait.end = boundary.timestamp;
    previous.end = boundary.timestamp;
    previous.endSnapshotIndex = boundary.snapshotIndex;
    previous.hasEnded = true;
    return previous;
};

/**
 * Start an independent run, closing any stale period for the same script.
 * @param {Map} threads Timeline periods for the selected target.
 * @param {object} start Recorded start metadata.
 * @param {object} target Script and target labels.
 * @param {object} options Timeline options for the script.
 * @returns {void} Updates the affected timeline periods.
 */
const startRecordedThread = (threads, start, target, options) => {
    endThreadAtBoundary(threads, start);
    const active = threads.get(start.topBlock) || {periods: [], options};
    active.periods.push({
        ...target,
        start: start.timestamp,
        startSnapshotIndex: start.snapshotIndex,
        end: null,
        hasEnded: false,
        waitPeriods: []
    });
    threads.set(start.topBlock, active);
};

/**
 * Split a recorded script period at an explicitly observed restart.
 * @param {Map} threads Timeline periods for the selected target.
 * @param {object} restart Recorded restart metadata.
 * @returns {void} Updates the affected timeline period.
 */
const splitRestartedThread = (threads, restart) => {
    const previous = endThreadAtBoundary(threads, restart);
    if (!previous) return;
    const active = threads.get(restart.topBlock);
    // Start a new active period for the restarted thread.
    active.periods.push({
        ...previous,
        start: restart.timestamp,
        startSnapshotIndex: restart.snapshotIndex,
        end: null,
        endSnapshotIndex: null,
        hasEnded: false,
        waitPeriods: [],
        restartCause: restart.cause
    });
};

/**
 * Mark a script stopped by the green flag without starting a new period.
 * @param {Map} threads Timeline periods for the selected target.
 * @param {object} stop Recorded stop metadata.
 * @returns {void} Updates the affected timeline period.
 */
const markStoppedThread = (threads, stop) => {
    const previous = endThreadAtBoundary(threads, stop);
    if (previous) previous.stopCause = stop.cause;
};

/**
 * Reducer for managing the time slider state.
 * @param {object} state Current state of the time slider.
 * @param {object} action Action to be applied to the state.
 * @returns {object} Updated state after applying the action.
 */
const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
    case SET_CONTEXT:
        return Object.assign({}, state, {
            context: action.context
        });
    case START_DEBUG:
        return Object.assign({}, state, {
            timeSliderMode: TimeSliderMode.DEBUG
        });
    case START_TEST:
        return Object.assign({}, state, {
            timeSliderMode: TimeSliderMode.TEST_RUNNING
        });
    case FINISH_TEST:
        return Object.assign({}, state, {
            timeSliderMode: TimeSliderMode.TEST_FINISHED
        });
    case CLOSE_SLIDER:
        return Object.assign({}, state, {
            timeSliderMode: TimeSliderMode.OFF
        });
    case SET_NUMBER_OF_FRAMES:
        return Object.assign({}, state, {
            numberOfFrames: action.numberOfFrames,
            timestamps: state.timestamps.slice(0, action.numberOfFrames)
        });
    case SET_TIMESTAMPS:
        return Object.assign({}, state, {
            timestamps: action.timestamps
        });
    case ADD_EVENT:
        return Object.assign({}, state, {
            events: state.events.concat(action.event)
        });
    case SET_EVENTS:
        return Object.assign({}, state, {
            events: action.events
        });
    case SET_VISIBLE_KEYS:
        return Object.assign({}, state, {
            visibleKeys: action.keys
        });
    case SET_ACTIVE_THREADS:
        return Object.assign({}, state, {
            activeThreads: action.threads
        });
    case ADD_ACTIVE_THREAD:
        const {topBlock, target, options, timestamp, waiting, requestedWaitDuration, snapshotIndex} = action;
        const currentThreadMap = new Map(state.activeThreads);

        if (currentThreadMap.has(topBlock)) {
            const activeObject = currentThreadMap.get(topBlock);
            const activeList = activeObject.periods;
            const lastPeriod = activeList[activeList.length - 1];
            if (lastPeriod.hasEnded) {
                // If the thread has ended, we need to add a new active period for it.
                activeList.push({
                    ...target,
                    start: timestamp,
                    startSnapshotIndex: snapshotIndex,
                    end: null,
                    hasEnded: false,
                    waitPeriods: waiting ? [{
                        start: timestamp,
                        end: null,
                        requestedDuration: requestedWaitDuration
                    }] : []
                });
            } else if (waiting) {
                // If the thread is waiting, we need to check if the last wait period has ended. If it has, we need to add a new wait period.
                const waitPeriods = lastPeriod.waitPeriods;
                const lastWaitPeriod = waitPeriods[waitPeriods.length - 1];
                if (!lastWaitPeriod || lastWaitPeriod.end !== null) {
                    waitPeriods.push({
                        start: timestamp,
                        end: null,
                        requestedDuration: requestedWaitDuration
                    });
                }
            } else {
                // If the thread is not waiting, we need to check if the last wait period has ended. If it hasn't, we need to end it.
                const waitPeriods = lastPeriod.waitPeriods;
                const lastWaitPeriod = waitPeriods[waitPeriods.length - 1];
                if (lastWaitPeriod && lastWaitPeriod.end === null) {
                    lastWaitPeriod.end = timestamp;
                }
            }
        } else {
            const activeArray = [{
                ...target,
                start: timestamp,
                startSnapshotIndex: snapshotIndex,
                end: null,
                hasEnded: false,
                waitPeriods: waiting ? [{
                    start: timestamp,
                    end: null,
                    requestedDuration: requestedWaitDuration
                }] : []
            }];

            currentThreadMap.set(topBlock, {
                periods: activeArray,
                options: options
            });
        }

        return Object.assign({}, state, {
            activeThreads: currentThreadMap
        });
    case END_ACTIVE_THREAD:
        const {topBlock: endTopBlock, timestamp: endTimestamp, snapshotIndex: endSnapshotIndex} = action;
        const endThreadMap = new Map(state.activeThreads);

        if (endThreadMap.has(endTopBlock)) {
            const activeObject = endThreadMap.get(endTopBlock);
            const activeList = activeObject.periods;
            const lastItem = activeList[activeList.length - 1];

            if (!lastItem.hasEnded) {
                const lastWaitPeriod = lastItem.waitPeriods[lastItem.waitPeriods.length - 1];
                if (lastWaitPeriod && lastWaitPeriod.end === null) {
                    lastWaitPeriod.end = endTimestamp;
                }
                lastItem.end = endTimestamp;
                lastItem.endSnapshotIndex = endSnapshotIndex;
                lastItem.hasEnded = true;
            }
        }

        return Object.assign({}, state, {
            activeThreads: endThreadMap
        });
    case RESTART_ACTIVE_THREAD: {
        const restartedThreads = new Map(state.activeThreads);
        splitRestartedThread(restartedThreads, action.restart);
        return Object.assign({}, state, {activeThreads: restartedThreads});
    }
    case END_UNOBSERVED_THREADS: {
        const observed = new Set(action.topBlocks);
        const threads = new Map(state.activeThreads);
        threads.forEach((value, scriptId) => {
            if (!observed.has(scriptId)) {
                endThreadAtBoundary(threads, {
                    topBlock: scriptId,
                    timestamp: action.timestamp,
                    snapshotIndex: action.snapshotIndex
                });
            }
        });
        return Object.assign({}, state, {activeThreads: threads});
    }
    case START_RECORDED_THREAD: {
        const startedThreads = new Map(state.activeThreads);
        startRecordedThread(startedThreads, action.start, action.target, action.options);
        return Object.assign({}, state, {activeThreads: startedThreads});
    }
    case STOP_ACTIVE_THREAD: {
        const stoppedThreads = new Map(state.activeThreads);
        markStoppedThread(stoppedThreads, action.stop);
        return Object.assign({}, state, {activeThreads: stoppedThreads});
    }
    case SET_PAUSED:
        return Object.assign({}, state, {
            paused: action.paused
        });
    case SET_CHANGED:
        return Object.assign({}, state, {
            changed: action.changed
        });
    case SET_REMOVE_FUTURE:
        return Object.assign({}, state, {
            removeFuture: action.removeFuture
        });
    case SET_TIME_FRAME:
        return Object.assign({}, state, {
            timeFrame: action.timeFrame
        });
    case ZOOM_IN:
        return Object.assign({}, state, {
            zoomLevel: Math.max(state.zoomLevel - state.zoomStep, state.minZoomLevel)
        });
    case ZOOM_OUT:
        return Object.assign({}, state, {
            zoomLevel: Math.min(state.zoomLevel + state.zoomStep, state.maxZoomLevel)
        });
    case ZOOM_RESET:
        return Object.assign({}, state, {
            zoomLevel: 1
        });
    case LOCATE_ACTIVE_BULLET:
        return Object.assign({}, state, {
            locateActiveBullet: action.locateActiveBullet
        });
    case DEBUG_ZOOM_IN:
        return Object.assign({}, state, {
            debugZoomLevel: Math.max(state.debugZoomLevel - state.zoomStep, state.minZoomLevel)
        });
    case DEBUG_ZOOM_OUT:
        return Object.assign({}, state, {
            debugZoomLevel: Math.min(state.debugZoomLevel + state.zoomStep, state.maxZoomLevel)
        });
    case DEBUG_ZOOM_RESET:
        return Object.assign({}, state, {
            debugZoomLevel: 1
        });
    case LOCATE_DEBUG_BULLET:
        return Object.assign({}, state, {
            locateDebugBullet: action.locateDebugBullet
        });
    case SET_EXPORT_TRIGGER:
        return Object.assign({}, state, {
            exportTrigger: action.exportTrigger
        });
    case SET_HEATMAP_VISIBLE:
        return Object.assign({}, state, {
            heatmapVisible: action.heatmapVisible
        });
    case SET_SPRITE_POSITIONS:
        return Object.assign({}, state, {
            spritePositions: action.spritePositions
        });
    case ADD_SPRITE_POSITION:
        const {position} = action;
        const currentPositions = state.spritePositions || [];
        return Object.assign({}, state, {
            spritePositions: [...currentPositions, position]
        });
    case CLEAR_SPRITE_POSITIONS:
        return Object.assign({}, state, {
            spritePositions: []
        });
    case SET_HEATMAP_INTENSITY:
        return Object.assign({}, state, {
            heatmapIntensity: action.heatmapIntensity
        });
    default:
        return state;
    }
};

const setContext = function (context) {
    return {
        type: SET_CONTEXT,
        context: context
    };
};

const startDebugging = function () {
    return {
        type: START_DEBUG
    };
};

const startTesting = function () {
    return {
        type: START_TEST
    };
};

const finishTesting = function () {
    return {
        type: FINISH_TEST
    };
};

const closeSlider = function () {
    return {
        type: CLOSE_SLIDER
    };
};

const setNumberOfFrames = function (numberOfFrames) {
    return {
        type: SET_NUMBER_OF_FRAMES,
        numberOfFrames: numberOfFrames
    };
};

const setTimestamps = function (timestamps) {
    return {
        type: SET_TIMESTAMPS,
        timestamps: timestamps
    };
};

const addEvent = function (event) {
    return {
        type: ADD_EVENT,
        event: event
    };
};

const setEvents = function (events) {
    return {
        type: SET_EVENTS,
        events: events
    };
};

/**
 * Set the persistent debug-timeline key filter.
 * @param {Array<string>} keys Selected Scratch key options.
 * @returns {object} Redux action.
 */
const setVisibleKeys = function (keys) {
    return {
        type: SET_VISIBLE_KEYS,
        keys: keys
    };
};

const setActiveThreads = function (threads) {
    return {
        type: SET_ACTIVE_THREADS,
        threads: threads
    };
};

const addActiveThread = function (topBlock, target, options, timestamp, waiting, requestedWaitDuration, snapshotIndex) {
    return {
        type: ADD_ACTIVE_THREAD,
        topBlock: topBlock,
        target: target,
        options: options,
        timestamp: timestamp,
        waiting: waiting,
        requestedWaitDuration: requestedWaitDuration,
        snapshotIndex: snapshotIndex
    };
};

const endActiveThread = function (topBlock, timestamp, snapshotIndex) {
    return {
        type: END_ACTIVE_THREAD,
        topBlock: topBlock,
        timestamp: timestamp,
        snapshotIndex: snapshotIndex
    };
};

/**
 * End periods absent from the latest runtime snapshot.
 * @param {Array<string>} topBlocks Script IDs observed in the snapshot.
 * @param {number} timestamp Snapshot timestamp.
 * @param {number} snapshotIndex Snapshot position.
 * @returns {object} Redux action.
 */
const endUnobservedThreads = (topBlocks, timestamp, snapshotIndex) => ({
    type: END_UNOBSERVED_THREADS, topBlocks, timestamp, snapshotIndex
});

/**
 * Request a new period for a recorded independent start.
 * @param {object} start Recorded start metadata.
 * @param {object} target Script and target labels.
 * @param {object} options Timeline options for the script.
 * @returns {object} Redux action.
 */
const startActiveThread = (start, target, options) => ({type: START_RECORDED_THREAD, start, target, options});

/**
 * Request a split at a confirmed restart.
 * @param {object} restart Recorded restart metadata.
 * @returns {object} Redux action.
 */
const restartActiveThread = restart => ({type: RESTART_ACTIVE_THREAD, restart});

/**
 * Request a stop marker at a confirmed green-flag interruption.
 * @param {object} stop Recorded stop metadata.
 * @returns {object} Redux action.
 */
const stopActiveThread = stop => ({type: STOP_ACTIVE_THREAD, stop});

const setPaused = function (paused) {
    return {
        type: SET_PAUSED,
        paused: paused
    };
};

const setChanged = function (changed) {
    return {
        type: SET_CHANGED,
        changed: changed
    };
};

const setRemoveFuture = function (removeFuture) {
    return {
        type: SET_REMOVE_FUTURE,
        removeFuture: removeFuture
    };
};

const setTimeFrame = function (timeFrame) {
    return {
        type: SET_TIME_FRAME,
        timeFrame: timeFrame
    };
};

const zoomIn = function () {
    return {
        type: ZOOM_IN
    };
};

const zoomOut = function () {
    return {
        type: ZOOM_OUT
    };
};

const zoomReset = function () {
    return {
        type: ZOOM_RESET
    };
};

const locateActiveBullet = function (locate = true) {
    return {
        type: LOCATE_ACTIVE_BULLET,
        locateActiveBullet: locate
    };
};

/**
 * Zoom in on the debug timeline.
 * @returns {object} Debug zoom-in action.
 */
const debugZoomIn = function () {
    return {type: DEBUG_ZOOM_IN};
};

/**
 * Zoom out on the debug timeline.
 * @returns {object} Debug zoom-out action.
 */
const debugZoomOut = function () {
    return {type: DEBUG_ZOOM_OUT};
};

/**
 * Reset the debug timeline's zoom.
 * @returns {object} Debug zoom-reset action.
 */
const debugZoomReset = function () {
    return {type: DEBUG_ZOOM_RESET};
};

/**
 * Request or clear a marker-centering action on the debug timeline.
 * @param {boolean} locate Whether the debug marker should be centered.
 * @returns {object} Debug marker-centering action.
 */
const locateDebugBullet = function (locate = true) {
    return {type: LOCATE_DEBUG_BULLET, locateDebugBullet: locate};
};

const resetExportTrigger = function () {
    return {
        type: SET_EXPORT_TRIGGER,
        exportTrigger: false
    };
};

const triggerExportLogs = function () {
    return {
        type: SET_EXPORT_TRIGGER,
        exportTrigger: true
    };
};

const setHeatmapVisible = function (heatmapVisible) {
    return {
        type: SET_HEATMAP_VISIBLE,
        heatmapVisible: heatmapVisible
    };
};

const setSpritePositions = function (spritePositions) {
    return {
        type: SET_SPRITE_POSITIONS,
        spritePositions: spritePositions
    };
};

const addSpritePosition = function (position) {
    return {
        type: ADD_SPRITE_POSITION,
        position: position
    };
};

const clearSpritePositions = function () {
    return {
        type: CLEAR_SPRITE_POSITIONS
    };
};

const setHeatmapIntensity = function (heatmapIntensity) {
    return {
        type: SET_HEATMAP_INTENSITY,
        heatmapIntensity: heatmapIntensity
    };
};

export {
    reducer as default,
    initialState as timeSliderInitialState,
    TimeSliderMode,
    TimeSliderStates,
    setContext,
    startDebugging,
    startTesting,
    finishTesting,
    closeSlider,
    setNumberOfFrames,
    setTimestamps,
    addEvent,
    setEvents,
    setVisibleKeys,
    setActiveThreads,
    addActiveThread,
    endActiveThread,
    endUnobservedThreads,
    startActiveThread,
    startRecordedThread,
    restartActiveThread,
    splitRestartedThread,
    stopActiveThread,
    markStoppedThread,
    setPaused,
    setChanged,
    setRemoveFuture,
    setTimeFrame,
    zoomIn,
    zoomOut,
    zoomReset,
    locateActiveBullet,
    debugZoomIn,
    debugZoomOut,
    debugZoomReset,
    locateDebugBullet,
    resetExportTrigger,
    triggerExportLogs,
    setHeatmapVisible,
    setSpritePositions,
    addSpritePosition,
    clearSpritePositions,
    setHeatmapIntensity
};
