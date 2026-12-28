import React from 'react';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';

import VM from 'scratch-vm';
import {
    TimeSliderMode,
    TimeSliderStates,
    setContext,
    startDebugging,
    startTesting,
    finishTesting,
    closeSlider,
    setPaused,
    setChanged,
    setNumberOfFrames,
    setTimestamps,
    addEvent,
    setEvents,
    setTimeFrame,
    setRemoveFuture,
    setActiveThreads,
    addActiveThread,
    endActiveThread,
    endThreadAtBoundary,
    endUnobservedThreads,
    restartActiveThread,
    splitRestartedThread,
    stopActiveThread,
    markStoppedThread,
    resetExportTrigger,
    setSpritePositions,
    addSpritePosition,
    clearSpritePositions
} from '../reducers/time-slider.js';
import {toTimelineEvent} from './timeline-event.js';
import {WAITING_BLOCK_OPCODES, WAITING_THREAD_STATUSES, isActiveSerializedThread} from './timeline-wait.js';
import {createContextWithVm, Context, snapshotFromVm, snapshotFromSb3, runWithContext} from 'itch';
import omit from 'lodash.omit';
import bindAll from 'lodash.bindall';

const isWaitingThread = (thread, sprites, stage) => {
    if (WAITING_THREAD_STATUSES.has(thread.status)) {
        return true;
    }

    const target = stage && thread.targetId === stage.id ? stage : sprites[thread.targetId];
    const stack = thread.stack || [];
    const currentBlock = target && target.blocks &&
        stack.map(blockId => target.blocks[blockId]).find(block =>
            block && WAITING_BLOCK_OPCODES.has(block.opcode)
        );

    if (currentBlock) {
        return true;
    }

    return (thread.stackFrames || []).some(frame => {
        const context = frame.executionContext;
        return context && context.timer && typeof context.duration === 'number';
    });
};

const getRequestedWaitDuration = (thread, sprites, stage) => {
    const target = stage && thread.targetId === stage.id ? stage : sprites[thread.targetId];
    const block = (thread.stack || [])
        .map(blockId => target && target.blocks && target.blocks[blockId])
        .find(candidate => candidate && candidate.opcode === 'control_wait');
    const input = block && block.inputs && block.inputs.DURATION;
    const value = Array.isArray(input) && Array.isArray(input[1]) ? input[1][1] : input && input[1];
    const duration = Number(value);

    return Number.isFinite(duration) ? duration * 1000 : null;
};

const DebuggerAndTesterHOC = function (WrappedComponent) {
    class DebuggerAndTesterWrapper extends React.Component {
        constructor (props) {
            super(props);

            bindAll(this, [
                'handleDebugModeDisabled',
                'handleDebugModeEnabled',
                'handleTestModeDisabled',
                'handleTestingStopped',
                'handleTestingStarted',
                'handleProjectLoaded',
                'handleProjectPaused',
                'handleProjectResumed',
                'handleProjectChanged',
                'handleExportLogsDebug'
            ]);

            this.state = {
                refreshed: false
            };
            this.pendingThreadRestarts = new Map();
        }

        componentDidMount () {
            this.addListeners();

            if (this.props.timeSliderMode === TimeSliderMode.DEBUG) {
                this.proxyRegisterEvent(this.props.context);
                this.proxyRegisterSnapshot(this.props.context);
            } else if (this.props.timeSliderMode === TimeSliderMode.TEST_RUNNING) {
                this.proxyRegisterSnapshot(this.props.context);
            }
        }

        shouldComponentUpdate (nextProps) {
            return this.props.timeSliderMode !== nextProps.timeSliderMode ||
                this.props.removeFuture !== nextProps.removeFuture ||
                this.props.editingTarget !== nextProps.editingTarget ||
                this.props.exportTrigger !== nextProps.exportTrigger ||
                this.props.heatmapVisible !== nextProps.heatmapVisible;
        }

        async componentDidUpdate (prevProps) {
            if (prevProps.timeSliderMode !== this.props.timeSliderMode) {
                await this.changeMode(prevProps.timeSliderMode);
            }
            if ((this.props.timeSliderMode !== TimeSliderMode.OFF) &&
                this.props.removeFuture && !prevProps.removeFuture) {
                // If changed, remove full history
                this.removeFuture();
                this.props.setRemoveFuture(false);
            }

            if (prevProps.editingTarget !== this.props.editingTarget) {
                this.initActiveThreads();
                this.initSpritePositions();
            }

            if (prevProps.heatmapVisible !== this.props.heatmapVisible) {
                if (this.props.heatmapVisible) {
                    this.initSpritePositions();
                } else {
                    this.props.clearSpritePositions();
                }
            }

            if (this.props.exportTrigger !== prevProps.exportTrigger && this.props.exportTrigger) {
                this.handleExportLogsDebug();
                this.props.resetExportTrigger();
            }
        }

        componentWillUnmount () {
            this.removeListeners();

            if (this.props.context) {
                if (typeof this.oldRegisterEvent !== 'undefined') {
                    this.props.context.log.registerEvent = this.oldRegisterEvent;
                }
                if (typeof this.oldRegisterSnapshot !== 'undefined') {
                    this.props.context.log.registerSnapshot = this.oldRegisterSnapshot;
                }
            }
        }

        addListeners () {
            this.props.vm.runtime.addListener('DEBUG_MODE_DISABLED', this.handleDebugModeDisabled);
            this.props.vm.runtime.addListener('DEBUG_MODE_ENABLED', this.handleDebugModeEnabled);
            this.props.vm.runtime.addListener('TESTING_STOPPED', this.handleTestingStopped);
            this.props.vm.runtime.addListener('TESTING_STARTED', this.handleTestingStarted);
            this.props.vm.runtime.addListener('TEST_MODE_DISABLED', this.handleTestModeDisabled);

            this.props.vm.runtime.addListener('PROJECT_LOADED', this.handleProjectLoaded);
            this.props.vm.runtime.addListener('PROJECT_PAUSED', this.handleProjectPaused);
            this.props.vm.runtime.addListener('PROJECT_RESUMED', this.handleProjectResumed);
            this.props.vm.runtime.addListener('PROJECT_CHANGED', this.handleProjectChanged);
        }

        removeListeners () {
            this.props.vm.runtime.removeListener('DEBUG_MODE_DISABLED', this.handleDebugModeDisabled);
            this.props.vm.runtime.removeListener('DEBUG_MODE_ENABLED', this.handleDebugModeEnabled);
            this.props.vm.runtime.removeListener('TESTING_STOPPED', this.handleTestingStopped);
            this.props.vm.runtime.removeListener('TESTING_STARTED', this.handleTestingStarted);
            this.props.vm.runtime.removeListener('TEST_MODE_DISABLED', this.handleTestModeDisabled);

            this.props.vm.runtime.removeListener('PROJECT_LOADED', this.handleProjectLoaded);
            this.props.vm.runtime.removeListener('PROJECT_PAUSED', this.handleProjectPaused);
            this.props.vm.runtime.removeListener('PROJECT_RESUMED', this.handleProjectResumed);
            this.props.vm.runtime.removeListener('PROJECT_CHANGED', this.handleProjectChanged);
        }

        handleDebugModeDisabled () {
            this.props.closeSlider();
        }

        handleDebugModeEnabled () {
            this.props.startDebugging();
        }

        handleTestModeDisabled () {
            this.props.closeSlider();
        }

        handleTestingStopped () {
            this.props.finishTesting();

            if (this.props.context) {
                this.props.setNumberOfFrames(this.props.context.log.snapshots.length);
                this.props.setTimeFrame(this.props.context.log.snapshots.length - 1);
                this.props.setTimestamps(this.props.context.log.snapshots.map(snap => snap.timestamp));
                this.props.setEvents(this.props.context.log.events
                    .filter(e => e.type !== 'block_execution')
                    .map(toTimelineEvent));
            }
        }

        handleTestingStarted () {
            this.props.startTesting();
        }

        /**
         * When a new project gets loaded into the VM, disable debug and test mode.
         */
        handleProjectLoaded () {
            this.props.vm.runtime.disableDebugMode();
            this.props.vm.runtime.disableTestMode();
            this.props.vm.clearTestResults();
        }

        handleProjectPaused () {
            this.props.setPaused(true);
        }

        handleProjectResumed () {
            this.props.setPaused(false);
        }

        handleProjectChanged () {
            if (this.state.refreshed) {
                // Hack for bug where workspace refreshes result in wrong project change emissions.
                setTimeout(() => {
                    this.setState({refreshed: false});
                }, 100);
                return;
            }

            if (this.props.timeSliderMode === TimeSliderMode.DEBUG) {
                this.props.vm.runtime.pause();
                this.props.setChanged(true);
            } else if (this.props.timeSliderMode !== TimeSliderMode.OFF) {
                this.props.closeSlider();
            }
        }

        handleExportLogsDebug () {
            if (!this.props.context) return;

            const exportData = this.processLogDataForExport();
            if (exportData) {
                const jsonString = JSON.stringify(exportData, null, 2);
                const blob = new Blob([jsonString], {type: 'application/json'});

                const link = document.createElement('a');
                link.href = URL.createObjectURL(blob);
                link.download = `debug-logs-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(link.href);
            }
        }

        processLogDataForExport () {
            const spriteNames = Object.values(this.props.sprites).map(sprite => sprite.name);

            const debugData = {
                timestamp: new Date().toISOString(),
                debugMode: true,
                projectInfo: {
                    sprites: spriteNames,
                    stage: this.props.stage.name
                },
                logs: this.props.context.log.exportLogs(spriteNames)
            };

            return debugData;
        }

        removeFuture () {
            if (this.props.numberOfFrames > 1) {
                this.props.context.setLogSnapshotRange(0, this.props.timeFrame + 1);
                this.trimKeyTransitions();
                this.props.setNumberOfFrames(this.props.context.log.snapshots.length);
                this.initActiveThreads();
            }
        }

        /*
         * Removes everything except for the current and next frame
         */
        removeFullHistory () {
            if (this.props.numberOfFrames > 1) {
                this.props.context.setLogSnapshotRange(this.props.timeFrame, this.props.timeFrame + 2);
                this.trimKeyTransitions();
                this.props.setNumberOfFrames(this.props.context.log.snapshots.length);
            }
        }

        /**
         * Keep key-hold records within the retained snapshot history.
         * @returns {void}
         */
        trimKeyTransitions () {
            const log = this.props.context.log;
            const snapshots = log.snapshots;
            log.trimKeyTransitions(snapshots[0].timestamp, snapshots[snapshots.length - 1].timestamp);
            this.props.setEvents(log.events.filter(event => event.type !== 'block_execution').map(toTimelineEvent));
        }

        getOptions = (editingTarget, sprites, stage, id, topBlockName) => {
            let blocks = {};
            if (stage.id === editingTarget) {
                blocks = stage.blocks;
            } else {
                blocks = sprites[editingTarget].blocks;
            }

            const block = blocks[id];

            if (block && topBlockName === 'event_whenkeypressed') {
                return {
                    key: block.fields.KEY_OPTION
                };
            } else if (block && topBlockName === 'event_whenbroadcastreceived') {
                return {
                    broadcastName: block.fields.BROADCAST_OPTION
                };
            }

            return {};
        };

        getDataTarget = (editingTarget, topBlock, sprites, stage) => {
            let name = '';
            let topBlockName = '';

            if (!stage) return null;
            if (stage.id === editingTarget) {
                // If the editing target is the stage, use the stage's blocks and name.
                if (!stage.blocks || !stage.blocks[topBlock]) return null;
                name = stage.name;
                topBlockName = stage.blocks[topBlock].opcode;
            } else if (sprites[editingTarget]) {
                const sprite = sprites[editingTarget];

                name = sprite.name;

                // If the editing target is a sprite, use the sprite's blocks and name.
                if (!sprite.blocks || !sprite.blocks[topBlock]) {
                    return null;
                }

                topBlockName = sprite.blocks[topBlock].opcode;
            } else {
                // If the editing target is neither the stage nor a known sprite, return null.
                return null;
            }

            return {
                targetName: name,
                topBlockName: topBlockName
            };
        };

        /**
         * Process active threads from a snapshot.
         * @param {object} snapshot The runtime snapshot containing threads.
         * @param {number} snapshotIndex The index of the snapshot in the log.
         * @param {Array<object>} restarts Restart events preceding this snapshot.
         * @return {Array} List of processed top block IDs.
         */
        processActiveThreads (snapshot, snapshotIndex, restarts = []) {
            if (!snapshot || !snapshot.runtimeSnapshot || !this.props.editingTarget) {
                return [];
            }

            const threads = snapshot.runtimeSnapshot.threads || [];
            const processed = [];

            for (const thread of threads) {
                try {
                    const jsonThread = JSON.parse(thread);

                    if (jsonThread.targetId === this.props.editingTarget && isActiveSerializedThread(jsonThread)) {
                        const target = this.getDataTarget(
                            jsonThread.targetId, jsonThread.topBlock, this.props.sprites, this.props.stage
                        );

                        if (!target) {
                            continue;
                        }

                        // Handle any restart events for this thread before processing it.
                        const matchingRestarts = restarts.filter(event => event.data.targetId === jsonThread.targetId &&
                            event.data.topBlock === jsonThread.topBlock);
                        const restart = matchingRestarts[matchingRestarts.length - 1];
                        if (restart) {
                            this.props.restartActiveThread({
                                ...restart.data,
                                eventTimestamp: restart.data.timestamp,
                                timestamp: snapshot.timestamp
                            });
                        }
                        // Remove any restarts for this thread after handling the current one.
                        restarts = restarts.filter(event => event.data.targetId !== jsonThread.targetId ||
                            event.data.topBlock !== jsonThread.topBlock);

                        const options = this.getOptions(
                            jsonThread.targetId,
                            this.props.sprites,
                            this.props.stage,
                            jsonThread.topBlock,
                            target.topBlockName
                        );
                        const waiting = isWaitingThread(
                            jsonThread, this.props.sprites, this.props.stage
                        );
                        const requestedWaitDuration = waiting ?
                            getRequestedWaitDuration(jsonThread, this.props.sprites, this.props.stage) : null;

                        this.props.addActiveThread(
                            jsonThread.topBlock,
                            target,
                            options,
                            snapshot.timestamp,
                            waiting,
                            requestedWaitDuration,
                            snapshotIndex
                        );

                        processed.push(jsonThread.topBlock);
                    }
                } catch (e) {
                    console.warn('Failed to parse thread for active threads:', e);
                }
            }

            // End any threads that were not observed in the current snapshot.
            this.props.endUnobservedThreads(processed, snapshot.timestamp, snapshotIndex);
        }

        initActiveThreads () {
            if (this.props.context === null) {
                return;
            }

            const snapshots = this.props.context.log.snapshots;
            const threadMap = new Map();
            const boundaries = new Map();
            this.props.context.log.events.forEach(event => {
                // Only consider threadStart, threadRestart, and threadStop events for the current editing target.
                if ((event.type !== 'threadStart' && event.type !== 'threadRestart' && event.type !== 'threadStop') ||
                    event.data.targetId !== this.props.editingTarget) return;
                const index = event.data.snapshotIndex;
                // Group events by their snapshot index for later processing.
                if (!boundaries.has(index)) boundaries.set(index, []);
                boundaries.get(index).push(event);
            });

            // Apply the grouped boundaries to the thread map as we iterate through the snapshots.
            const applyBoundaries = (index, snapshot) => {
                const restarts = new Map();
                (boundaries.get(index) || []).forEach(event => {
                    if (event.type === 'threadStart') {
                        // Remove any restarts for this thread after handling the start event.
                        endThreadAtBoundary(threadMap, event.data);
                    } else if (event.type === 'threadStop') {
                        // Remove any restarts for this thread after handling the stop event.
                        markStoppedThread(threadMap, event.data);
                    } else {
                        // Record the restart event for later processing when the thread is observed.
                        restarts.set(event.data.topBlock, event);
                    }
                });
                if (!snapshot || !snapshot.runtimeSnapshot) return;
                snapshot.runtimeSnapshot.threads.forEach(serialized => {
                    const thread = JSON.parse(serialized);
                    const event = restarts.get(thread.topBlock);
                    if (event && thread.targetId === event.data.targetId && isActiveSerializedThread(thread)) {
                        splitRestartedThread(threadMap, {
                            ...event.data,
                            eventTimestamp: event.data.timestamp,
                            timestamp: snapshot.timestamp
                        });
                        restarts.delete(thread.topBlock);
                    }
                });
            };
            for (let snapshotIndex = 0; snapshotIndex < snapshots.length; snapshotIndex++) {
                const snapshot = snapshots[snapshotIndex];
                applyBoundaries(snapshotIndex, snapshot);
                if (snapshot.runtimeSnapshot === null) {
                    continue;
                }

                const threads = snapshot.runtimeSnapshot.threads;

                const processed = [];
                for (const thread of threads) {
                    const jsonThread = JSON.parse(thread);

                    if (jsonThread.targetId === this.props.editingTarget && isActiveSerializedThread(jsonThread)) {
                        if (threadMap.has(jsonThread.topBlock)) {
                            // If the thread already exists, we need to update it.
                            const activeObject = threadMap.get(jsonThread.topBlock);
                            const activeList = activeObject.periods;
                            const lastPeriod = activeList[activeList.length - 1];
                            const waiting = isWaitingThread(
                                jsonThread, this.props.sprites, this.props.stage
                            );
                            const requestedWaitDuration = waiting ?
                                getRequestedWaitDuration(jsonThread, this.props.sprites, this.props.stage) : null;
                            if (lastPeriod.hasEnded) {
                                // If the thread has ended, we need to add a new active period for it.
                                const target = this.getDataTarget(
                                    jsonThread.targetId, jsonThread.topBlock, this.props.sprites, this.props.stage
                                );
                                activeList.push({
                                    ...target,
                                    start: snapshot.timestamp,
                                    startSnapshotIndex: snapshotIndex,
                                    end: null,
                                    hasEnded: false,
                                    waitPeriods: waiting ? [{
                                        start: snapshot.timestamp,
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
                                        start: snapshot.timestamp,
                                        end: null,
                                        requestedDuration: requestedWaitDuration
                                    });
                                }
                            } else {
                                // If the thread is not waiting, we need to check if the last wait period has ended. If it hasn't, we need to end it.
                                const waitPeriods = lastPeriod.waitPeriods;
                                const lastWaitPeriod = waitPeriods[waitPeriods.length - 1];
                                if (lastWaitPeriod && lastWaitPeriod.end === null) {
                                    lastWaitPeriod.end = snapshot.timestamp;
                                }
                            }
                        } else {
                            // If the thread doesn't exist, we need to create a new active period for it.
                            const target = this.getDataTarget(
                                jsonThread.targetId, jsonThread.topBlock, this.props.sprites, this.props.stage
                            );

                            if (!target) {
                                continue;
                            }

                            const activeArray = [{
                                ...target,
                                start: snapshot.timestamp,
                                startSnapshotIndex: snapshotIndex,
                                end: null,
                                hasEnded: false,
                                waitPeriods: isWaitingThread(
                                    jsonThread, this.props.sprites, this.props.stage
                                ) ? [{
                                    start: snapshot.timestamp,
                                    end: null,
                                    requestedDuration: getRequestedWaitDuration(
                                        jsonThread, this.props.sprites, this.props.stage
                                    )
                                }] : []
                            }];

                            threadMap.set(jsonThread.topBlock, {
                                periods: activeArray,
                                options: this.getOptions(
                                    jsonThread.targetId,
                                    this.props.sprites,
                                    this.props.stage,
                                    jsonThread.topBlock,
                                    target.topBlockName
                                )
                            });
                        }

                        processed.push(jsonThread.topBlock);
                    }
                }

                const topBlocksDone = Array.from(threadMap.keys()).filter(thread => !processed.includes(thread));
                for (const topBlock of topBlocksDone) {
                    const list = threadMap.get(topBlock).periods;
                    const lastItem = list[list.length - 1];

                    if (lastItem.hasEnded) continue; // Skip threads that have already ended.
                    const lastWaitPeriod = lastItem.waitPeriods[lastItem.waitPeriods.length - 1];
                    if (lastWaitPeriod && lastWaitPeriod.end === null) {
                        lastWaitPeriod.end = snapshot.timestamp;
                    }
                    lastItem.end = snapshot.timestamp;
                    lastItem.endSnapshotIndex = snapshotIndex;
                    lastItem.hasEnded = true;
                }

            }

            applyBoundaries(snapshots.length);
            this.props.setActiveThreads(threadMap);
        }

        initSpritePositions () {
            this.props.clearSpritePositions();
            if (!this.props.context || !this.props.context.log || !this.props.editingTarget) {
                return;
            }

            const snapshots = this.props.context.log.snapshots || [];

            for (const snapshot of snapshots) {
                this.logSpritePositions(snapshot);
            }
        }

        logSpritePositions (snapshot) {
            if (!snapshot || !snapshot.runtimeSnapshot || !this.props.editingTarget) {
                return;
            }

            const target = snapshot.targets?.find(t => t.id === this.props.editingTarget);

            if (target && target.x !== undefined && target.y !== undefined) {
                const position = {
                    x: target.x,
                    y: target.y,
                    timestamp: snapshot.timestamp || Date.now()
                };
                this.props.addSpritePosition(position);
            }
        }

        proxyRegisterSnapshot (context) {
            // Increase the length of the time slider every time a new frame gets added to the log.
            this.oldRegisterSnapshot = context.log.registerSnapshot;
            context.log.registerSnapshot = new Proxy(this.oldRegisterSnapshot, {
                apply: (target, thisArg, argArray) => {
                    const added = target.apply(thisArg, argArray);
                    if (added && this.props.context) {
                        const addedIndex = this.props.context.log.snapshots.length - 1;
                        const restarts = this.pendingThreadRestarts.get(addedIndex) || [];
                        this.pendingThreadRestarts.delete(addedIndex);
                        // The UI needs to reflect the new log entry
                        if (this.props.changed) {
                            // If changed, remove full history
                            this.removeFullHistory();
                            this.props.setChanged(false);
                            this.props.setActiveThreads(new Map());
                            this.props.clearSpritePositions();
                            this.pendingThreadRestarts.clear();
                        }
                        this.props.setNumberOfFrames(this.props.context.log.snapshots.length);
                        this.props.setTimeFrame(this.props.context.log.snapshots.length - 1);
                        this.props.setTimestamps(this.props.context.log.snapshots.map(snap => snap.timestamp));

                        const lastSnapshot = this.props.context.log.snapshots[this.props.context.log.snapshots.length - 1];
                        const snapshotIndex = this.props.context.log.snapshots.length - 1;
                        this.processActiveThreads(lastSnapshot, snapshotIndex, restarts.filter(event =>
                            this.props.context.log.events.includes(event) && event.data.snapshotIndex === snapshotIndex
                        ));

                        if (this.props.heatmapVisible) {
                            this.logSpritePositions(lastSnapshot);
                        }
                    }
                    return added;
                }
            });
        }

        proxyRegisterEvent (context) {
            // Register new events as they get added to the log.
            this.pendingThreadRestarts.clear();
            context.log.events.forEach(event => {
                // Record any pending thread restart events for this snapshot.
                if (event.type === 'threadRestart' && event.data.snapshotIndex === context.log.snapshots.length) {
                    const pending = this.pendingThreadRestarts.get(event.data.snapshotIndex) || [];
                    pending.push(event);
                    this.pendingThreadRestarts.set(event.data.snapshotIndex, pending);
                }
            });
            this.oldRegisterEvent = context.log.registerEvent;
            context.log.registerEvent = new Proxy(this.oldRegisterEvent, {
                apply: (target, thisArg, argArray) => {
                    const added = target.apply(thisArg, argArray);
                    if (added && this.props.context) {
                        if (argArray[0].type === 'threadRestart' &&
                            argArray[0].data.snapshotIndex === this.props.context.log.snapshots.length) {
                            // Record the restart event for later processing when the thread is observed.
                            const pending = this.pendingThreadRestarts.get(argArray[0].data.snapshotIndex) || [];
                            pending.push(argArray[0]);
                            this.pendingThreadRestarts.set(argArray[0].data.snapshotIndex, pending);
                        }
                        if ((argArray[0].type === 'threadStart' || argArray[0].type === 'threadRestart' ||
                            argArray[0].type === 'threadStop') &&
                            argArray[0].data.targetId === this.props.editingTarget) {
                            if (argArray[0].data.snapshotIndex < this.props.context.log.snapshots.length) {
                                // Reinitialize the active threads to reflect the current state up to this snapshot index.
                                this.initActiveThreads();
                            } else if (argArray[0].type === 'threadStart') {
                                // Record the start event for later processing when the thread is observed.
                                const start = argArray[0].data;
                                this.props.endActiveThread(start.topBlock, start.timestamp, start.snapshotIndex);
                            } else if (argArray[0].type === 'threadStop') {
                                // If the event is a thread stop, mark the corresponding thread as stopped without starting a new period.
                                this.props.stopActiveThread(argArray[0].data);
                            }
                        }
                        this.props.addEvent(toTimelineEvent(argArray[0]));
                    }
                    return added;
                }
            });
        }

        async changeMode (prevMode) {
            if (this.props.timeSliderMode === TimeSliderMode.TEST_FINISHED) {
                if (this.props.context) {
                    this.setState({refreshed: true});
                    // Hack to reload workspace due to bug that causes runtime primitives
                    // not being able to be changed if any blocks have been run
                    this.props.vm.emitWorkspaceUpdate();
                    // Restore the VM to the state before the creation of the current context.
                    await this.props.context.deinstrumentVm();
                }
                return;
            }

            if (this.props.timeSliderMode === TimeSliderMode.OFF ||
                prevMode !== TimeSliderMode.OFF) {

                await this.props.context.deinstrumentVm();
                this.props.setContext(null);
                this.props.setNumberOfFrames(0);
                this.props.setTimeFrame(0);
                this.props.setEvents([]);
                this.props.setActiveThreads(new Map());
                this.props.clearSpritePositions();
            }

            if (this.props.timeSliderMode === TimeSliderMode.DEBUG) {
                this.props.vm.clearTestResults();

                const context = await createContextWithVm(this.props.vm);
                context.instrumentVm('debugger');
                context.log.started = true;
                const snapshot = snapshotFromVm(this.props.vm, true);
                context.log.registerStartSnapshots(snapshot, snapshot);

                this.props.setContext(context);
                this.proxyRegisterSnapshot(context);
                this.proxyRegisterEvent(context);
                this.processActiveThreads(snapshot, 0);

            } else if (this.props.timeSliderMode === TimeSliderMode.TEST_RUNNING) {
                this.props.vm.clearTestResults();

                const context = await createContextWithVm(this.props.vm, this.props.testCallback);
                const submission = snapshotFromVm(this.props.vm);
                const template = snapshotFromSb3(this.props.vm.testTemplate);
                context.instrumentVm('tester');
                context.log.started = true;
                context.log.registerStartSnapshots(template, submission);

                this.props.setContext(context);

                runWithContext({
                    ...this.props.vm.testConfig,
                    language: this.props.vm.getLocale(),
                    template: this.props.vm.testTemplate,
                    callback: this.props.testCallback
                }, context, this.props.vm.runtime.getTestSignal());
            }
        }

        render () {
            const componentProps = omit(this.props, [
                'activeTab',
                'context',
                'timeSliderMode',
                'numberOfFrames',
                'timeFrame',
                'vm',
                'editingTarget',
                'activeThreads',
                'setContext',
                'startDebugging',
                'startTesting',
                'finishTesting',
                'closeSlider',
                'setNumberOfFrames',
                'setTimestamps',
                'addEvent',
                'setEvents',
                'setActiveThreads',
                'addActiveThread',
                'endUnobservedThreads',
                'endActiveThread',
                'restartActiveThread',
                'stopActiveThread',
                'sprites',
                'stage',
                'setExportData',
                'exportTrigger',
                'resetExportTrigger',
                'setPaused',
                'setChanged',
                'setRemoveFuture',
                'setTimeFrame',
                'changed',
                'testCallback',
                'removeFuture',
                'heatmapVisible',
                'setSpritePositions',
                'addSpritePosition',
                'clearSpritePositions'
            ]);

            return (
                <WrappedComponent {...componentProps} />
            );
        }
    }

    DebuggerAndTesterWrapper.propTypes = {
        activeTab: PropTypes.number.isRequired,
        context: PropTypes.instanceOf(Context),
        timeSliderMode: PropTypes.oneOf(TimeSliderStates).isRequired,
        numberOfFrames: PropTypes.number.isRequired,
        timeFrame: PropTypes.number.isRequired,
        vm: PropTypes.instanceOf(VM).isRequired,
        editingTarget: PropTypes.string,
        activeThreads: PropTypes.instanceOf(Map).isRequired,
        // eslint-disable-next-line react/forbid-prop-types
        sprites: PropTypes.object.isRequired,
        // eslint-disable-next-line react/forbid-prop-types
        stage: PropTypes.object.isRequired,
        setContext: PropTypes.func.isRequired,
        startDebugging: PropTypes.func.isRequired,
        startTesting: PropTypes.func.isRequired,
        finishTesting: PropTypes.func.isRequired,
        closeSlider: PropTypes.func.isRequired,
        setNumberOfFrames: PropTypes.func.isRequired,
        setTimestamps: PropTypes.func.isRequired,
        addEvent: PropTypes.func.isRequired,
        setEvents: PropTypes.func.isRequired,
        setActiveThreads: PropTypes.func.isRequired,
        addActiveThread: PropTypes.func.isRequired,
        endUnobservedThreads: PropTypes.func.isRequired,
        endActiveThread: PropTypes.func.isRequired,
        restartActiveThread: PropTypes.func.isRequired,
        stopActiveThread: PropTypes.func.isRequired,
        setPaused: PropTypes.func.isRequired,
        setChanged: PropTypes.func.isRequired,
        setRemoveFuture: PropTypes.func.isRequired,
        setTimeFrame: PropTypes.func.isRequired,
        resetExportTrigger: PropTypes.func.isRequired,
        heatmapVisible: PropTypes.bool.isRequired,
        setSpritePositions: PropTypes.func.isRequired,
        addSpritePosition: PropTypes.func.isRequired,
        clearSpritePositions: PropTypes.func.isRequired,
        exportTrigger: PropTypes.bool.isRequired,
        changed: PropTypes.bool.isRequired,
        testCallback: PropTypes.func.isRequired,
        removeFuture: PropTypes.bool.isRequired
    };

    const mapStateToProps = state => ({
        activeTab: state.scratchGui.editorTab.activeTabIndex,
        context: state.scratchGui.timeSlider.context,
        timeSliderMode: state.scratchGui.timeSlider.timeSliderMode,
        numberOfFrames: state.scratchGui.timeSlider.numberOfFrames,
        timeFrame: state.scratchGui.timeSlider.timeFrame,
        changed: state.scratchGui.timeSlider.changed,
        removeFuture: state.scratchGui.timeSlider.removeFuture,
        exportTrigger: state.scratchGui.timeSlider.exportTrigger,
        heatmapVisible: state.scratchGui.timeSlider.heatmapVisible,
        vm: state.scratchGui.vm,
        testCallback: state.scratchGui.vm.processTestFeedback.bind(state.scratchGui.vm),
        editingTarget: state.scratchGui.targets.editingTarget,
        activeThreads: state.scratchGui.timeSlider.activeThreads,
        sprites: state.scratchGui.targets.sprites,
        stage: state.scratchGui.targets.stage
    });

    const mapDispatchToProps = dispatch => ({
        setContext: context => dispatch(setContext(context)),
        startDebugging: () => dispatch(startDebugging()),
        startTesting: () => dispatch(startTesting()),
        finishTesting: () => dispatch(finishTesting()),
        closeSlider: () => dispatch(closeSlider()),
        setNumberOfFrames: numberOfFrames => dispatch(setNumberOfFrames(numberOfFrames)),
        setTimestamps: timestamps => dispatch(setTimestamps(timestamps)),
        addEvent: event => dispatch(addEvent(event)),
        setEvents: events => dispatch(setEvents(events)),
        setActiveThreads: threads => dispatch(setActiveThreads(threads)),
        addActiveThread: (topBlock, target, options, timestamp, waiting, requestedWaitDuration, snapshotIndex) =>
            dispatch(addActiveThread(
                topBlock, target, options, timestamp, waiting, requestedWaitDuration, snapshotIndex
            )),
        endUnobservedThreads: (topBlocks, timestamp, snapshotIndex) =>
            dispatch(endUnobservedThreads(topBlocks, timestamp, snapshotIndex)),
        endActiveThread: (topBlock, timestamp, snapshotIndex) =>
            dispatch(endActiveThread(topBlock, timestamp, snapshotIndex)),
        restartActiveThread: restart => dispatch(restartActiveThread(restart)),
        stopActiveThread: stop => dispatch(stopActiveThread(stop)),
        setPaused: paused => dispatch(setPaused(paused)),
        setChanged: changed => dispatch(setChanged(changed)),
        setRemoveFuture: removeFuture => dispatch(setRemoveFuture(removeFuture)),
        setTimeFrame: timeFrame => dispatch(setTimeFrame(timeFrame)),
        resetExportTrigger: () => dispatch(resetExportTrigger()),
        setSpritePositions: spritePositions => dispatch(setSpritePositions(spritePositions)),
        addSpritePosition: position => dispatch(addSpritePosition(position)),
        clearSpritePositions: () => dispatch(clearSpritePositions())
    });

    return connect(
        mapStateToProps,
        mapDispatchToProps
    )(DebuggerAndTesterWrapper);
};

export default DebuggerAndTesterHOC;
