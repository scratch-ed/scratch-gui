import React, {useCallback, useEffect, useRef, useState} from 'react';
import {connect} from 'react-redux';
import Ruler from './ruler.jsx';
import Row from './row.jsx';
import ActiveBarRow from './active-bar-row.jsx';
import {EVENT_INFO} from './constants.ts';
import styles from './debug-timeline.css';
import Category from './category.jsx';
import PropTypes from 'prop-types';
import {locateDebugBullet, setTimeFrame, setVisibleKeys} from '../../reducers/time-slider';
import EventsBarRow from './events-bar-row.jsx';
import GridProvider from './grid-provider.jsx';
import VM from "scratch-vm";
import {getNonWaitActivityRanges, hasNonWaitActivity} from './timeline-utils.js';
import {getKeyHolds, getKeyLanes, getKeyRecordingEnd, prepareKeyHoldDisplay} from './key-holds.js';
import KeySelector from './key-selector.jsx';
import DebugTimelineControls from '../../containers/debug-timeline-controls.jsx';
import {hasProjectThreads} from '../../lib/timeline-wait.js';
import {addBlockSections} from './block-sections.js';
import {getBlockLabels} from './block-labels.js';
import {isTimeTravel2020} from '../../reducers/time-travel';
import log from '../../lib/log';
import centerWorkspaceBlock from '../../lib/block-workspace-navigation';

// Refresh intervals for the debug timeline based on activity state
const ACTIVE_REFRESH_INTERVAL = 10000;
const IDLE_REFRESH_DELAY = 1000;

const getCategories = (activeThreads, hasEvents) => {
    const names = [];

    for (const value of activeThreads.values()) {
        const codeName = value.periods.length ? value.periods[0].topBlockName : value.topBlockName;
        const category = EVENT_INFO[codeName];
        names.push({
            ...category,
            options: value.options
        });
    }

    if (hasEvents || names.length > 0) {
        names.unshift({
            ...EVENT_INFO.events,
            options: {}
        });
    }

    return names;
};

const timelineFiller = (timeTicks, minElements, size) => {
    if (timeTicks.length >= minElements) {
        return timeTicks;
    }

    const result = [...timeTicks];

    // add elements before the first element (apart from the standard 0), must be bigger than 0
    let addedToLeft = 0;
    const firstElement = result[1];
    while (result.length < minElements && firstElement - ((addedToLeft + 1) * size) > 0) {
        result.unshift(firstElement - ((addedToLeft + 1) * size));
        addedToLeft++;
    }

    // add elements after the last element
    let addedToRight = 0;
    const lastElement = result[result.length - 1];
    while (result.length < minElements) {
        const newElement = lastElement + ((addedToRight + 1) * size);
        if (!result.includes(newElement)) {
            result.push(newElement);
        }
        addedToRight++;
    }

    return result.sort((a, b) => a - b);
};

const generateTimelineCuts = (activeThreads, events, timestampEnd, size) => {
    let combined = getNonWaitActivityRanges(activeThreads, timestampEnd);

    combined = combined.sort((a, b) => {
        if (a[0] === b[0]) {
            return a[1] - b[1];
        }

        return a[0] - b[0];
    });

    const activeRange = [];
    if (combined.length > 0) {
        activeRange.push(combined[0]);

        let currentEnd = combined[0][1];
        for (let index = 1; index < combined.length; index++) {
            const element = combined[index];

            if (element[0] <= currentEnd) {
                currentEnd = Math.max(currentEnd, element[1]);
                activeRange[activeRange.length - 1][1] = currentEnd;
            } else {
                activeRange.push(element);
                currentEnd = element[1];
            }
        }
    }

    const timeTicks = new Set();
    timeTicks.add(0);

    for (const timeRange of activeRange) {
        const lower = Math.floor(timeRange[0] / size) * size;
        timeTicks.add(lower);

        const upper = Math.ceil(timeRange[1] / size) * size;
        timeTicks.add(upper);

        for (let valueInRange = lower + size; valueInRange < upper; valueInRange += size) {
            timeTicks.add(valueInRange);
        }
    }

    timeTicks.add(timestampEnd);
    activeThreads.forEach(threadData => {
        threadData.periods.forEach(period => {
            timeTicks.add(period.start);
            if (period.end !== null) {
                timeTicks.add(period.end);
            }
            // Preserve observed wait boundaries on the shared compression grid.
            (period.waitPeriods || []).forEach(wait => {
                const start = Math.max(0, period.start, wait.start);
                const end = Math.min(timestampEnd, period.end === null ? timestampEnd : period.end,
                    wait.end === null ? timestampEnd : wait.end);
                if (start >= end) return;
                timeTicks.add(start);
                timeTicks.add(end);
                (period.blockSections || []).forEach(section => {
                    if (section.start > start && section.start < end) timeTicks.add(section.start);
                    if (section.end !== null && section.end > start && section.end < end) {
                        timeTicks.add(section.end);
                    }
                });
            });
        });
    });
    const activeEventTimes = new Set(
        Array.from(activeThreads.values()).flatMap(threadData =>
            threadData.periods.map(period => period.start)
        )
    );
    events.forEach(event => {
        if (activeEventTimes.has(event.begin)) {
            timeTicks.add(event.begin);
        }
    });

    const ticks = Array.from(timeTicks).sort((a, b) => a - b);
    if (combined.length === 0) {
        return ticks;
    }
    const result = timelineFiller(ticks, 14, size);
    return result;
};

const createBroadcastEventMap = (events, target) => {
    const broadcastMap = new Map();

    events.forEach(event => {
        if (event.type === 'broadcast' && event.data.source === target && event.data.topBlockIdSource) {
            const blockId = event.data.topBlockIdSource;

            if (!broadcastMap.has(blockId)) {
                broadcastMap.set(blockId, []);
            }

            broadcastMap.get(blockId).push(event);
        }
    });

    return broadcastMap;
};

const DebugTimeline = ({
    vm, theme, locale = 'en', useCatBlocks, editingTarget, targetRevision,
    paused, activeThreads, zoomLevel, timeFrame, activeTargetName, timestamps, events,
    locateActive, setFrame, onLocateActiveBullet, onBroadcastClick, onRevealCode, visibleKeys, onSetVisibleKeys,
    minimized, onToggleMinimized, keyHeld
}) => {
    const deferDetails = minimized || keyHeld;
    const categories = deferDetails ? [] : getCategories(activeThreads, events !== null && events.length > 0);
    const [showRedHolds, setShowRedHolds] = useState(false);
    const [showSeparate, setShowSeparate] = useState(false);
    const handleShowRedHoldsChange = useCallback(event => setShowRedHolds(event.target.checked), []);
    const handleShowSeparateChange = useCallback(event => setShowSeparate(event.target.checked), []);
    const broadcastEventMap = deferDetails ? new Map() : createBroadcastEventMap(events, activeTargetName);
    const [labelState, setLabelState] = useState(null);
    const [projectRevision, setProjectRevision] = useState(0);
    const labelCache = useRef({target: null, locale: null, useCatBlocks: null, labels: new Map()});

    // Update label cache when project or target changes.
    useEffect(() => {
        const handleProjectChanged = () => setProjectRevision(revision => revision + 1);
        vm.on('PROJECT_CHANGED', handleProjectChanged);
        return () => vm.removeListener('PROJECT_CHANGED', handleProjectChanged);
    }, [vm]);

    // Clear label cache when the target changes.
    useEffect(() => {
        if (deferDetails) return;
        const target = editingTarget && vm.runtime.getTargetById(editingTarget);
        const cache = labelCache.current;
        // If the target, locale, or block system has changed, reset the label cache.
        if (cache.target !== target || cache.locale !== locale || cache.useCatBlocks !== useCatBlocks) {
            labelCache.current = {target: target, locale: locale, useCatBlocks: useCatBlocks, labels: new Map()};
        }
        // Collect all unique block IDs from the active threads to prepare for label resolution.
        const ids = new Set();
        activeThreads.forEach(thread => thread.periods.forEach(period =>
            (period.blockSections || []).forEach(section => {
                if (section.blockId) ids.add(section.blockId);
            })
        ));
        let labels = new Map();
        try {
            labels = getBlockLabels(target, Array.from(ids), locale, useCatBlocks, labelCache.current.labels);
        } catch (error) {
            log.warn('Failed to prepare timeline block labels:', error);
            return;
        }
        setLabelState({
            labels: labels,
            vm: vm,
            locale: locale,
            editingTarget: editingTarget,
            useCatBlocks: useCatBlocks
        });
    }, [activeThreads, vm, editingTarget, targetRevision, projectRevision, locale, useCatBlocks, deferDetails]);
    // Keep compatible labels visible until the replacement map is ready.
    const blockLabels = labelState && labelState.vm === vm && labelState.locale === locale &&
        labelState.editingTarget === editingTarget && labelState.useCatBlocks === useCatBlocks ?
        labelState.labels : new Map();

    const tickSize = Math.round(100 * zoomLevel);

    const recordingEnd = deferDetails ? 0 : getKeyRecordingEnd(timestamps, events);
    const timestampEnd = Math.max(tickSize, Math.ceil(recordingEnd / tickSize) * tickSize);
    const timeTicks = deferDetails ? [] : generateTimelineCuts(activeThreads, events, timestampEnd, tickSize);

    const timestampToIndex = deferDetails ? {} : timestamps.reduce((map, item, index) => {
        map[item] = index;
        return map;
    }, {});

    /**
     * Set the frame range for the timeline.
     * @param {number} start The start timestamp.
     * @param {number} end The end timestamp.
     * @param {string} [blockId] The observed section's block ID, if applicable.
     * @param {number} [snapshotIndex] The first snapshot of the selected period.
     * @param {number} [endSnapshotIndex] The first snapshot after the selected period.
     * @returns {void} Updates the frame range and centers the selected block.
     */
    const setFrameRange = (start, end, blockId, snapshotIndex, endSnapshotIndex) => {
        if (!paused) {
            vm.runtime.pause();
        }
        // Determine the start index based on the snapshot index if available, otherwise use the timestamp mapping.
        const index1 = typeof snapshotIndex === 'number' ?
            Math.min(snapshotIndex, timestamps.length - 1) : timestampToIndex[start];
        // If the end timestamp is less than or equal to the start timestamp, we only need to set the frame to the start index.
        if (end <= start) {
            setFrame(index1);
        } else {
            const index2 = typeof endSnapshotIndex === 'number' ?
                Math.min(endSnapshotIndex, timestamps.length - 1) :
                (timestampToIndex[end] ? timestampToIndex[end] : timestamps.length - 1);
            if (timeFrame < index1 || timeFrame >= index2) {
                setFrame(index1);
            } else {
                setFrame(timeFrame + 1);
            }
        }
        if (centerWorkspaceBlock(blockId, editingTarget, vm, useCatBlocks) && onRevealCode) {
            onRevealCode();
        }
    };

    const isGap = useCallback((tick, nextTick) =>
        nextTick - tick > tickSize && !hasNonWaitActivity(activeThreads, tick, nextTick),
    [activeThreads, tickSize]);

    const recorded = deferDetails ? {holds: [], events: []} : getKeyHolds(events, activeTargetName, visibleKeys);
    const display = deferDetails ? recorded : prepareKeyHoldDisplay(
        recorded.holds, recorded.events, showRedHolds, timeTicks, tickSize, isGap, recordingEnd
    );
    const {lanes, generalEvents} = showSeparate && !deferDetails ?
        getKeyLanes(display.holds, display.events) : {lanes: [], generalEvents: display.events};

    const rulerIndicatorRef = useRef(null);
    useEffect(() => {
        if (!minimized && (locateActive || timeFrame !== -1) && rulerIndicatorRef.current) {
            const timer = setTimeout(() => {
                const container = rulerIndicatorRef.current.querySelector(`.${styles.scrollDetails}`);
                const rulerIndicator = rulerIndicatorRef.current.querySelector(`.${styles.rulerThumb}`);
                if (rulerIndicator && container) {
                    const indicatorRect = rulerIndicator.getBoundingClientRect();
                    const containerRect = container.getBoundingClientRect();
                    container.scrollTo({
                        left: container.scrollLeft + indicatorRect.left - containerRect.left -
                            (containerRect.width / 2),
                        behavior: 'smooth'
                    });
                }
                if (locateActive) {
                    onLocateActiveBullet(false);
                }
            }, 200);

            return () => clearTimeout(timer);
        }
    }, [locateActive, timeFrame, onLocateActiveBullet, minimized]);

    return (
        <div
            className={styles.timelineContainer}
            ref={rulerIndicatorRef}
        >
            <div className={styles.timelineControls}>
                <KeySelector
                    selectedKeys={visibleKeys}
                    onChange={onSetVisibleKeys}
                    showRedHolds={showRedHolds}
                    onShowRedHoldsChange={handleShowRedHoldsChange}
                    showSeparate={showSeparate}
                    onShowSeparateChange={handleShowSeparateChange}
                />
                <DebugTimelineControls
                    minimized={minimized}
                    onToggleMinimized={onToggleMinimized}
                />
            </div>
            <div
                className={styles.scrollDetails}
                hidden={minimized}
                id="debug-timeline-details"
            >
                {!deferDetails && (
                    <div className={styles.content}>
                        <div className={styles.debug}>
                            <div className={styles.categoryListContainer}>
                                <Category
                                    categories={categories}
                                    eventKeys={lanes.map(lane => lane.key)}
                                />
                            </div>
                            <div>
                                <Ruler
                                    timeTicks={timeTicks}
                                    currentTick={timestamps[timeFrame]}
                                    tickSize={tickSize}
                                    isGap={isGap}
                                />
                                <div className={styles.rows}>
                                    <GridProvider
                                        timeTicks={timeTicks}
                                        isGap={isGap}
                                    >
                                        <div className={styles.eventsGroup}>
                                            <Row id={'events'}>
                                                <EventsBarRow
                                                    activeTargetName={activeTargetName}
                                                    events={generalEvents}
                                                    holds={showSeparate ? [] : display.holds}
                                                    timeTicks={timeTicks}
                                                    tickSize={tickSize}
                                                    isGap={isGap}
                                                    timestampEnd={recordingEnd}
                                                    onBroadcastClick={onBroadcastClick}
                                                />
                                            </Row>
                                            {lanes.map(lane => (
                                                <Row
                                                    key={`key-${lane.key}`}
                                                    id={`key-${lane.key}`}
                                                >
                                                    <EventsBarRow
                                                        activeTargetName={activeTargetName}
                                                        events={lane.events}
                                                        holds={lane.holds}
                                                        timeTicks={timeTicks}
                                                        tickSize={tickSize}
                                                        isGap={isGap}
                                                        timestampEnd={recordingEnd}
                                                        onBroadcastClick={onBroadcastClick}
                                                    />
                                                </Row>
                                            ))}
                                        </div>
                                        {Array.from(activeThreads.entries()).map(([threadId, {periods}]) => (
                                            <Row
                                                key={`row-${threadId}`}
                                                id={threadId}
                                            >
                                                <ActiveBarRow
                                                    threadId={threadId}
                                                    periods={periods}
                                                    timeTicks={timeTicks}
                                                    broadcastsSent={broadcastEventMap.get(threadId) || []}
                                                    // Filter for boundary events relevant to this thread.
                                                    boundaryEvents={events.filter(event =>
                                                        (event.type === 'threadRestart' ||
                                                            event.type === 'threadStop') &&
                                                        event.data.targetId === editingTarget &&
                                                        event.data.topBlock === threadId)}
                                                    lastTimestamp={recordingEnd}
                                                    tickSize={tickSize}
                                                    isGap={isGap}
                                                    theme={theme}
                                                    vm={vm}
                                                    locale={locale}
                                                    blockLabels={blockLabels}
                                                    onSelectBar={setFrameRange}
                                                />
                                            </Row>
                                        ))}
                                    </GridProvider>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

DebugTimeline.propTypes = {
    vm: PropTypes.instanceOf(VM).isRequired,
    theme: PropTypes.string,
    locale: PropTypes.string,
    useCatBlocks: PropTypes.bool,
    editingTarget: PropTypes.string,
    targetRevision: PropTypes.shape({id: PropTypes.string}),
    paused: PropTypes.bool,
    activeThreads: PropTypes.instanceOf(Map).isRequired,
    timeFrame: PropTypes.number,
    activeTargetName: PropTypes.string,
    setFrame: PropTypes.func,
    timestamps: PropTypes.arrayOf(PropTypes.number),
    events: PropTypes.arrayOf(PropTypes.object),
    zoomLevel: PropTypes.number,
    locateActive: PropTypes.bool,
    onLocateActiveBullet: PropTypes.func,
    onBroadcastClick: PropTypes.func,
    onRevealCode: PropTypes.func,
    minimized: PropTypes.bool.isRequired,
    keyHeld: PropTypes.bool,
    onToggleMinimized: PropTypes.func.isRequired,
    visibleKeys: PropTypes.arrayOf(PropTypes.string).isRequired,
    onSetVisibleKeys: PropTypes.func.isRequired
};

/**
 * Skip hidden or held timeline updates while keeping collapse and key controls responsive.
 * @param {object} previous Previously rendered props.
 * @param {object} next Incoming props.
 * @returns {boolean} Whether the timeline view can reuse its previous render.
 */
const MemoizedDebugTimeline = React.memo(DebugTimeline, (previous, next) => {
    if (previous.minimized !== next.minimized) return false;
    if (next.minimized) {
        return previous.visibleKeys === next.visibleKeys &&
            previous.onSetVisibleKeys === next.onSetVisibleKeys &&
            previous.onToggleMinimized === next.onToggleMinimized;
    }
    return next.keyHeld || (Object.keys(previous).length === Object.keys(next).length &&
        Object.keys(previous).every(key => key === 'keyHeld' || Object.is(previous[key], next[key])));
});

/**
 * Copy the history visible to the timeline, including reducer-mutated periods.
 * @param {object} props The latest connected debugger state.
 * @returns {object} An independent display snapshot.
 */
const snapshotTimeline = props => {
    const activeThreads = new Map(Array.from(props.activeThreads, ([id, thread]) => [
        id,
        {
            ...thread,
            periods: thread.periods.map(period => ({
                ...period,
                blockSections: [],
                waitPeriods: (period.waitPeriods || []).map(wait => ({...wait}))
            }))
        }
    ]));
    const target = props.vm.runtime.getTargetById(props.editingTarget);
    const snapshots = props.context && props.context.log ? props.context.log.snapshots : [];
    addBlockSections(activeThreads, snapshots, props.editingTarget, target);
    // Ensure that any threads referenced by events are represented in the active threads map, even if they have no periods yet.
    props.events.forEach(event => {
        if ((event.type !== 'threadRestart' && event.type !== 'threadStop') ||
            event.data.targetId !== props.editingTarget || activeThreads.has(event.data.topBlock)) return;
        // If the thread is not already active, create a placeholder for it.
        const block = props.targetRevision && props.targetRevision.blocks &&
            props.targetRevision.blocks[event.data.topBlock];
        if (!block || !EVENT_INFO[block.opcode]) return;
        const options = {};
        // Initialize options for the placeholder thread based on the event type.
        if (block.opcode === 'event_whenkeypressed') options.key = block.fields.KEY_OPTION;
        if (block.opcode === 'event_whenbroadcastreceived') options.broadcastName = block.fields.BROADCAST_OPTION;
        activeThreads.set(event.data.topBlock, {periods: [], topBlockName: block.opcode, options});
    });
    return {
        activeThreads: activeThreads,
        timestamps: props.timestamps,
        events: props.events,
        timeFrame: props.timeFrame,
        activeTargetName: props.activeTargetName,
        targetRevision: props.targetRevision
    };
};

/**
 * Controller for managing the debug timeline display state.
 * Handles efficient updates and rendering of the debug timeline based on the current state and VM activity.
 * Rendering occurs when:
 * - The timeline is not minimized.
 * - The debugger is paused.
 * - The idle refresh period has elapsed.
 * - The active refresh period has elapsed.
 */
class DebugTimelineController extends React.Component {
    constructor (props) {
        super(props);
        this.state = {display: props.minimized ? {
            activeThreads: new Map(),
            timestamps: [],
            events: [],
            timeFrame: props.timeFrame,
            activeTargetName: props.activeTargetName,
            targetRevision: props.targetRevision
        } : snapshotTimeline(props)};
        this.published = props.minimized ? null : props;
        this.lastRefresh = Date.now();
        this.refreshTimer = null;
        this.refreshKind = null;
        this.refreshDeadline = null;
        this.runSignal = props.running;
        this.idleSince = this.runSignal || hasProjectThreads(props.vm.runtime) ? null : Date.now();
        this.idlePublished = false;
        this.refresh = this.refresh.bind(this);
        this.handleRunStart = this.handleRunStart.bind(this);
        this.handleRunStop = this.handleRunStop.bind(this);
    }

    /**
     * Observe run-status changes even when no further snapshots are recorded.
     * @returns {void}
     */
    componentDidMount () {
        this.props.vm.runtime.on('PROJECT_RUN_START', this.handleRunStart);
        this.props.vm.runtime.on('PROJECT_RUN_STOP', this.handleRunStop);
    }

    /**
     * Handle updates to the component and schedule a refresh if the history has changed.
     * @param {object} previousProps Props before the update.
     * @returns {void}
     */
    componentDidUpdate (previousProps) {
        if (previousProps.vm !== this.props.vm) {
            // If the VM instance has changed, remove old listeners and add new ones. 
            // Reset run signal and idle tracking.
            previousProps.vm.runtime.removeListener('PROJECT_RUN_START', this.handleRunStart);
            previousProps.vm.runtime.removeListener('PROJECT_RUN_STOP', this.handleRunStop);
            this.props.vm.runtime.on('PROJECT_RUN_START', this.handleRunStart);
            this.props.vm.runtime.on('PROJECT_RUN_STOP', this.handleRunStop);
            this.runSignal = this.props.running;
            this.idleSince = null;
            this.idlePublished = false;
        }

        // Update activity state and determine if an immediate refresh is needed.
        this.updateActivity();
        // Show boundaries even if no subsequent snapshot is recorded.
        const stoppedByFlag = this.props.events && previousProps.events &&
            this.props.events !== previousProps.events &&
            this.props.events.slice(previousProps.events.length).some(event =>
                event.type === 'threadStop' || event.type === 'threadRestart');
        const immediate = previousProps.minimized ||
            (this.props.paused && (!previousProps.paused ||
                (!previousProps.keyHeld && previousProps.timeFrame !== this.props.timeFrame))) ||
            previousProps.vm !== this.props.vm ||
            previousProps.editingTarget !== this.props.editingTarget ||
            previousProps.context !== this.props.context ||
            this.props.numberOfFrames < previousProps.numberOfFrames || stoppedByFlag;
        this.scheduleRefresh(immediate);
    }

    /**
     * Clear timers and run-status listeners when the component is unmounted.
     * @returns {void}
     */
    componentWillUnmount () {
        this.cancelRefresh();
        this.props.vm.runtime.removeListener('PROJECT_RUN_START', this.handleRunStart);
        this.props.vm.runtime.removeListener('PROJECT_RUN_STOP', this.handleRunStop);
    }

    /**
     * Record activity when the VM reports that a project run has started.
     * @returns {void}
     */
    handleRunStart () {
        this.runSignal = true;
        this.updateActivity();
        this.scheduleRefresh(false);
    }

    /**
     * Begin an idle period after the VM reports that project scripts stopped.
     * @returns {void}
     */
    handleRunStop () {
        this.runSignal = false;
        this.updateActivity();
        this.scheduleRefresh(false);
    }

    /**
     * Track continuous activity and idle periods for the project threads.
     * @returns {boolean} Whether a project thread is active or starting.
     */
    updateActivity () {
        const active = this.runSignal || hasProjectThreads(this.props.vm.runtime);
        if (active) {
            this.idleSince = null;
            this.idlePublished = false;
        } else if (this.idleSince === null) {
            this.idleSince = Date.now();
            this.idlePublished = false;
        }
        return active;
    }

    /**
     * Cancel the pending publication without changing recorded history.
     * @returns {void}
     */
    cancelRefresh () {
        clearTimeout(this.refreshTimer);
        this.refreshTimer = null;
        this.refreshKind = null;
        this.refreshDeadline = null;
    }

    /**
     * Compare source references rather than copying history on every dispatch.
     * @returns {boolean} Whether the displayed history is out of date.
     */
    hasUnpublishedHistory () {
        const previous = this.published;
        const current = this.props;
        return !previous || previous.vm !== current.vm ||
            previous.activeThreads !== current.activeThreads ||
            previous.timestamps !== current.timestamps ||
            previous.events !== current.events ||
            previous.timeFrame !== current.timeFrame ||
            previous.editingTarget !== current.editingTarget ||
            previous.activeTargetName !== current.activeTargetName ||
            previous.context !== current.context;
    }

    /**
     * Detect key input recorded since the last displayed history.
     * @returns {boolean} Whether unpublished keyboard transitions exist.
     */
    hasUnpublishedKeyTransitions () {
        const previous = this.published && this.published.events;
        const current = this.props.events;
        if (!previous || current.length < previous.length ||
            (previous.length > 0 && current[previous.length - 1] !== previous[previous.length - 1])) {
            return false;
        }
        return current.slice(previous.length).some(event => event.type === 'keyTransition');
    }

    /**
     * Schedule a trailing publication without postponing a continuous stream.
     * @param {boolean} immediate Whether to refresh after the current VM turn.
     * @returns {void}
     */
    scheduleRefresh (immediate) {
        // Determine if a refresh is necessary based on current activity and idle state.
        if (this.props.keyHeld || this.props.minimized || !this.hasUnpublishedHistory()) {
            this.cancelRefresh();
            return;
        }
        // If an immediate refresh is already scheduled, do not schedule another one.
        if (this.refreshKind === 'immediate') {
            return;
        }

        // Update activity state and determine if an immediate refresh is needed.
        const active = this.updateActivity();
        const pendingIdleKey = !active && this.idlePublished && this.hasUnpublishedKeyTransitions();
        if (!immediate && !active && this.idlePublished && !pendingIdleKey) {
            this.cancelRefresh();
            return;
        }
        const kind = immediate ? 'immediate' : (active ? 'active' : 'idle');
        const deadline = immediate ? Date.now() :
            (active ? this.lastRefresh + ACTIVE_REFRESH_INTERVAL :
                Math.max(this.idleSince, pendingIdleKey ? this.lastRefresh : this.idleSince) + IDLE_REFRESH_DELAY);
        if (this.refreshKind === kind && this.refreshDeadline === deadline) return;

        this.cancelRefresh();
        this.refreshKind = kind;
        this.refreshDeadline = deadline;
        this.refreshTimer = setTimeout(this.refresh, Math.max(0, deadline - Date.now()));
    }

    /**
     * Publish the latest complete state after synchronous VM updates finish.
     * @returns {void}
     */
    refresh () {
        const kind = this.refreshKind;
        this.refreshTimer = null;
        this.refreshKind = null;
        this.refreshDeadline = null;
        if (this.props.keyHeld || this.props.minimized) {
            return;
        }
        const active = this.updateActivity();
        if ((kind === 'idle' && active) || (kind === 'active' && !active)) {
            this.scheduleRefresh(false);
            return;
        }
        if (!this.hasUnpublishedHistory()) {
            return;
        }
        if (kind === 'idle') this.idlePublished = true;
        this.published = this.props;
        this.lastRefresh = Date.now();
        this.setState({display: snapshotTimeline(this.props)});
    }

    /**
     * Render the debug timeline component.
     * @returns {React.Element} The rendered component.
     */
    render () {
        const {display} = this.state;
        return (
            <MemoizedDebugTimeline
                {...display}
                keyHeld={this.props.keyHeld}
                locateActive={this.props.locateActive}
                minimized={this.props.minimized}
                onBroadcastClick={this.props.onBroadcastClick}
                onRevealCode={this.props.onRevealCode}
                onLocateActiveBullet={this.props.onLocateActiveBullet}
                onSetVisibleKeys={this.props.onSetVisibleKeys}
                onToggleMinimized={this.props.onToggleMinimized}
                paused={this.props.paused}
                setFrame={this.props.setFrame}
                theme={this.props.theme}
                locale={this.props.locale}
                editingTarget={this.props.editingTarget}
                useCatBlocks={this.props.useCatBlocks}
                visibleKeys={this.props.visibleKeys}
                vm={this.props.vm}
                zoomLevel={this.props.zoomLevel}
            />
        );
    }
}

DebugTimelineController.propTypes = {
    ...DebugTimeline.propTypes,
    editingTarget: PropTypes.string,
    // eslint-disable-next-line react/forbid-prop-types
    context: PropTypes.object,
    keyHeld: PropTypes.bool.isRequired,
    numberOfFrames: PropTypes.number,
    running: PropTypes.bool
};

/**
 * Track physical Scratch keys incrementally as keyboard events reach Redux.
 * @returns {Function} A per-timeline Redux selector.
 */
const makeMapStateToProps = () => {
    let previousVm;
    let previousEvents;
    let heldKeys = new Set();

    return state => {
        const vm = state.scratchGui.vm;
        const events = state.scratchGui.timeSlider.events;
        // Determine if the keyboard state needs to be recalculated based on changes in the VM or events history.
        if (vm !== previousVm || !previousEvents || events.length < previousEvents.length ||
            (previousEvents.length > 0 && events[previousEvents.length - 1] !==
                previousEvents[previousEvents.length - 1])) {
            // History replacement is not a physical key release.
            heldKeys = new Set(vm.runtime.ioDevices.keyboard._keysPressed);
        } else if (events !== previousEvents) {
            events.slice(previousEvents.length).forEach(event => {
                if (event.type === 'keyTransition') {
                    if (event.data.isDown) {
                        heldKeys.add(event.data.key);
                    } else {
                        heldKeys.delete(event.data.key);
                    }
                }
            });
        }
        previousVm = vm;
        previousEvents = events;

        return {
            vm: vm,
            theme: state.scratchGui.theme.theme,
            locale: state.locales.locale,
            useCatBlocks: isTimeTravel2020(state),
            targetRevision: state.scratchGui.targets.editingTarget === state.scratchGui.targets.stage.id ?
                state.scratchGui.targets.stage :
                state.scratchGui.targets.sprites[state.scratchGui.targets.editingTarget],
            paused: state.scratchGui.timeSlider.paused,
            activeThreads: state.scratchGui.timeSlider.activeThreads,
            timeFrame: state.scratchGui.timeSlider.timeFrame,
            editingTarget: state.scratchGui.targets.editingTarget,
            activeTargetName: state.scratchGui.targets.editingTarget === state.scratchGui.targets.stage.id ?
                state.scratchGui.targets.stage.name :
                state.scratchGui.targets.sprites[state.scratchGui.targets.editingTarget]?.name,
            context: state.scratchGui.timeSlider.context,
            running: state.scratchGui.vmStatus.running,
            numberOfFrames: state.scratchGui.timeSlider.numberOfFrames,
            timestamps: state.scratchGui.timeSlider.timestamps,
            events: events,
            keyHeld: heldKeys.size > 0,
            visibleKeys: state.scratchGui.timeSlider.visibleKeys,
            zoomLevel: state.scratchGui.timeSlider.debugZoomLevel,
            locateActive: state.scratchGui.timeSlider.locateDebugBullet
        };
    };
};

const mapDispatchToProps = dispatch => ({
    onSetVisibleKeys: keys => dispatch(setVisibleKeys(keys)),
    setFrame: timeFrame => dispatch(setTimeFrame(timeFrame)),
    onLocateActiveBullet: locate => dispatch(locateDebugBullet(locate))
});

export {DebugTimeline};
export default connect(makeMapStateToProps, mapDispatchToProps)(DebugTimelineController);
