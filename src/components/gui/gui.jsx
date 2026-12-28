import classNames from 'classnames';
import omit from 'lodash.omit';
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {defineMessages, FormattedMessage, injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';
import MediaQuery from 'react-responsive';
import {Tab, Tabs, TabList, TabPanel} from 'react-tabs';
import tabStyles from 'react-tabs/style/react-tabs.css';
import VM from 'scratch-vm';
import Renderer from 'scratch-render';

import Blocks from '../../containers/blocks.jsx';
import CostumeTab from '../../containers/costume-tab.jsx';
import TargetPane from '../../containers/target-pane.jsx';
import SoundTab from '../../containers/sound-tab.jsx';
import TestResultsTab from '../../containers/test-results-tab.jsx';
import TimelineTab from '../../containers/timeline-tab.jsx';
import DebugTimeline from '../debug-timeline/debug-timeline.jsx';
import StageWrapper from '../../containers/stage-wrapper.jsx';
import BroadcastFlowchart from '../broadcast-flowchart/broadcast-flowchart.jsx';
import GraphContainer from '../graph-container/graph-container.jsx';
import Loader from '../loader/loader.jsx';
import Box from '../box/box.jsx';
import MenuBar from '../menu-bar/menu-bar.jsx';
import CostumeLibrary from '../../containers/costume-library.jsx';
import BackdropLibrary from '../../containers/backdrop-library.jsx';
import Watermark from '../../containers/watermark.jsx';

import Backpack from '../../containers/backpack.jsx';
import WebGlModal from '../../containers/webgl-modal.jsx';
import TipsLibrary from '../../containers/tips-library.jsx';
import Cards from '../../containers/cards.jsx';
import Alerts from '../../containers/alerts.jsx';
import DragLayer from '../../containers/drag-layer.jsx';
import ConnectionModal from '../../containers/connection-modal.jsx';
import TelemetryModal from '../telemetry-modal/telemetry-modal.jsx';

import layout, {STAGE_SIZE_MODES} from '../../lib/layout-constants';
import {resolveStageSize} from '../../lib/screen-utils';
import {themeMap} from '../../lib/themes';
import useCodeTimeline from './use-code-timeline';
import centerWorkspaceBlock from '../../lib/block-workspace-navigation';
import log from '../../lib/log';

import styles from './gui.css';
import addExtensionIcon from './icon--extensions.svg';
import codeIcon from './icon--code.svg';
import costumesIcon from './icon--costumes.svg';
import graphsIcon from './icon--graphs.svg';
import soundsIcon from './icon--sounds.svg';
import testIcon from './icon--test.svg';
import timeIcon from './icon--time.svg';
import broadcastIcon from '../timeline/broadcast.png';
import TimeInterface from '../../containers/time-interface.jsx';
import {TimeSliderMode, TimeSliderStates} from '../../reducers/time-slider.js';
import {BLOCKS_TAB_INDEX} from '../../reducers/editor-tab';
import {isTimeTravel2020} from '../../reducers/time-travel';

/**
 * Internationalized messages for the GUI component.
 */
const messages = defineMessages({
    addExtension: {
        id: 'gui.gui.addExtension',
        description: 'Button to add an extension in the target pane',
        defaultMessage: 'Add Extension'
    },
    graphs: {
        id: 'gui.inspect.graphs',
        description: 'Show the graphs and gradients in the inspector',
        defaultMessage: 'Graphs'
    },
    broadcast: {
        id: 'gui.inspect.broadcast',
        description: 'Show the selected broadcast diagram in the inspector',
        defaultMessage: 'Broadcast'
    },
    broadcastEmpty: {
        id: 'gui.inspect.broadcastEmpty',
        description: 'Instruction shown when no broadcast event is selected',
        defaultMessage: 'Press {icon} in the timeline to see the broadcast of a signal'
    }
});

const GRAPHS_TAB_INDEX = 1;
const BROADCAST_TAB_INDEX = 2;
const DEBUG_VISUAL_TAB_COUNT = 2;

// Cache this value to only retrieve it once the first time.
// Assume that it doesn't change for a session.
let isRendererSupported = null;

const GUIComponent = props => {
    const [selectedBroadcastEvent, setSelectedBroadcastEvent] = useState(null);
    const [categoryWidth, setCategoryWidth] = useState(null);
    const [inspectOpen, setInspectOpen] = useState(false);
    const [inspectVisual, setInspectVisual] = useState('graphs');
    const [inspectBroadcast, setInspectBroadcast] = useState(null);
    const [inspectGraphMounted, setInspectGraphMounted] = useState(false);
    const [timelineMinimized, setTimelineMinimized] = useState(false);
    const [measuredTimelineHeight, setMeasuredTimelineHeight] = useState(null);
    const [receiverToLocate, setReceiverToLocate] = useState(null);
    const stageColumnRef = useRef(null);
    const timelineRef = useRef(null);
    const blocksWrapperRef = useRef(null);
    const inspectSurfaceRef = useRef(null);
    const tabBarRef = useRef(null);
    const previousContextRef = useRef(null);
    const previousHistoryRef = useRef(null);

    const {
        accountNavOpen,
        activeTabIndex,
        alertsVisible,
        authorId,
        authorThumbnailUrl,
        authorUsername,
        basePath,
        backdropLibraryVisible,
        backpackHost,
        backpackVisible,
        blocksId,
        blocksTabVisible,
        cardsVisible,
        canChangeLanguage,
        canChangeTheme,
        canCreateNew,
        canEditTitle,
        canManageFiles,
        canRemix,
        canSave,
        canCreateCopy,
        canShare,
        canUseCloud,
        children,
        connectionModalVisible,
        costumeLibraryVisible,
        costumesTabVisible,
        timeSliderMode,
        debugContext,
        debugEvents,
        debugTimestamps,
        enableCommunity,
        heatmapVisible,
        intl,
        isCreating,
        isFullScreen,
        isPlayerOnly,
        isRtl,
        isShared,
        isTelemetryEnabled,
        isTotallyNormal,
        loading,
        logo,
        renderLogin,
        onClickAbout,
        onClickAccountNav,
        onCloseAccountNav,
        onLogOut,
        onOpenRegistration,
        onToggleLoginOpen,
        onActivateCostumesTab,
        onActivateSoundsTab,
        onActivateTab,
        onActivateTestResultsTab,
        onActivateTimelineTab,
        onClickLogo,
        onExtensionButtonClick,
        onProjectTelemetryEvent,
        onRequestCloseBackdropLibrary,
        onRequestCloseCostumeLibrary,
        onRequestCloseTelemetryModal,
        onSeeCommunity,
        onShare,
        onShowPrivacyPolicy,
        onStartSelectingFileUpload,
        onTelemetryModalCancel,
        onTelemetryModalOptIn,
        onTelemetryModalOptOut,
        showComingSoon,
        soundsTabVisible,
        stageSizeMode,
        targetIsStage,
        telemetryModalVisible,
        testResultsTabVisible,
        timelineTabVisible,
        timelineActive,
        testsLoaded,
        theme,
        tipsLibraryVisible,
        useCatBlocks,
        vm,
        ...componentProps
    } = omit(props, 'dispatch');
    const previousModeRef = useRef(timeSliderMode);
    const {visible: showCodeTimeline, height: codeTimelineHeight} = useCodeTimeline({
        timeSliderMode, blocksTabVisible, isFullScreen, isPlayerOnly, stageSizeMode, stageColumnRef
    });
    const showVisualTabs = timeSliderMode === TimeSliderMode.DEBUG;
    const returnToCode = !showVisualTabs && previousModeRef.current === TimeSliderMode.DEBUG && timelineTabVisible;
    const setStageColumnRef = useCallback(element => {
        stageColumnRef.current = element;
    }, []);
    const setBlocksWrapperRef = useCallback(element => {
        blocksWrapperRef.current = element;
    }, []);
    const setTimelineRef = useCallback(element => {
        timelineRef.current = element;
    }, []);
    const getTimelineRect = useCallback(() => (
        timelineRef.current ? timelineRef.current.getBoundingClientRect() : null
    ), []);
    /** Toggle the Code-page timeline between its full view and controls only. */
    const toggleTimelineMinimized = useCallback(() => {
        setTimelineMinimized(minimized => !minimized);
    }, []);
    /** Return to the workspace and restore focus when leaving the inspector. */
    const showCode = useCallback(() => {
        if (inspectSurfaceRef.current && inspectSurfaceRef.current.contains(document.activeElement)) {
            const codeTab = tabBarRef.current && tabBarRef.current.querySelector('[role="tab"]');
            if (codeTab) {
                codeTab.tabIndex = -1;
                codeTab.focus();
            }
        }
        setInspectOpen(false);
    }, []);
    /**
     * Open the recorded receiver's editable target and Code tab.
     * @param {object} receiver The original target and receiving block IDs.
     * @returns {void} Schedules navigation after the workspace becomes visible.
     */
    const selectBroadcastReceiver = useCallback(receiver => {
        if (!vm.runtime.getTargetById(receiver.targetId)) {
            log.warn('Cannot locate broadcast receiver: the target no longer exists.', receiver.targetId);
            return;
        }
        vm.setEditingTarget(receiver.targetId);
        showCode();
        onActivateTab(BLOCKS_TAB_INDEX);
        setReceiverToLocate({targetId: receiver.targetId, blockId: receiver.blockId});
    }, [vm, showCode, onActivateTab]);

    /**
     * Locate the original target containing the recorded sending script.
     * @param {object} broadcast The recorded broadcast data.
     * @returns {void} Opens the sender when its target is unambiguous.
     */
    const selectBroadcastSender = useCallback(broadcast => {
        const blockId = broadcast.topBlockIdSource;
        const targets = vm.runtime.targets.filter(target =>
            target.isOriginal && target.blocks && target.blocks.getBlock(blockId));
        if (targets.length !== 1) {
            log.warn('Cannot locate broadcast sender: its script is missing or ambiguous.', blockId);
            return;
        }
        selectBroadcastReceiver({targetId: targets[0].id, blockId: blockId});
    }, [vm, selectBroadcastReceiver]);

    // Wait until Blocks has made the selected target's workspace visible.
    useLayoutEffect(() => {
        if (!receiverToLocate || !blocksTabVisible || inspectOpen) return;
        const frame = requestAnimationFrame(() => {
            centerWorkspaceBlock(receiverToLocate.blockId, receiverToLocate.targetId, vm, useCatBlocks);
            setReceiverToLocate(null);
        });
        return () => cancelAnimationFrame(frame);
    }, [receiverToLocate, blocksTabVisible, inspectOpen, vm, useCatBlocks]);
    /**
     * Translate the visible tab index to the existing Redux tab index.
     * @param {number} index Selected react-tabs index.
     * @returns {void}
     */
    const handleTabSelect = useCallback(index => {
        setReceiverToLocate(null);
        if (showVisualTabs && (index === GRAPHS_TAB_INDEX || index === BROADCAST_TAB_INDEX)) {
            if (index === GRAPHS_TAB_INDEX) setInspectGraphMounted(true);
            setInspectVisual(index === GRAPHS_TAB_INDEX ? 'graphs' : 'broadcast');
            setInspectOpen(true);
            onActivateTab(BLOCKS_TAB_INDEX);
        } else {
            setInspectOpen(false);
            onActivateTab(showVisualTabs && index > BROADCAST_TAB_INDEX ? index - DEBUG_VISUAL_TAB_COUNT : index);
        }
    }, [onActivateTab, showVisualTabs]);
    const openInspectBroadcast = useCallback(event => {
        setInspectBroadcast(event);
        setInspectVisual('broadcast');
        setInspectOpen(true);
    }, []);
    /** Clear the selected broadcast and restore focus if its diagram had focus. */
    const closeInspectBroadcast = useCallback(() => {
        if (inspectVisual === 'broadcast' && inspectSurfaceRef.current &&
            inspectSurfaceRef.current.contains(document.activeElement)) {
            const broadcastTab = tabBarRef.current &&
                tabBarRef.current.querySelectorAll('[role="tab"]')[BROADCAST_TAB_INDEX];
            if (broadcastTab) broadcastTab.focus();
        }
        setInspectBroadcast(null);
    }, [inspectVisual]);

    // Leave the Timeline tab when its debug session ends, even if test results keep it available.
    useLayoutEffect(() => {
        if (returnToCode) onActivateTab(BLOCKS_TAB_INDEX);
        previousModeRef.current = timeSliderMode;
    }, [returnToCode, timeSliderMode, onActivateTab]);

    // Drop a selected diagram when its recording or retained history changes.
    useEffect(() => {
        const previousContext = previousContextRef.current;
        const previousHistory = previousHistoryRef.current;
        const first = debugTimestamps[0];
        const last = debugTimestamps[debugTimestamps.length - 1];
        const historyShrank = previousHistory && debugTimestamps.length &&
            (first > previousHistory.first || last < previousHistory.last);
        if (timeSliderMode !== TimeSliderMode.DEBUG) {
            setTimelineMinimized(false);
            setInspectOpen(false);
            setInspectVisual('graphs');
            setInspectBroadcast(null);
            setInspectGraphMounted(false);
        } else if (inspectBroadcast && (
            previousContext !== debugContext ||
            !debugEvents.some(event => event.type === 'broadcast' && event.data === inspectBroadcast.data) ||
            (historyShrank && (inspectBroadcast.timestamp < first || inspectBroadcast.timestamp > last))
        )) {
            closeInspectBroadcast();
        }
        previousContextRef.current = debugContext;
        previousHistoryRef.current = debugTimestamps.length ? {first, last} : null;
    }, [timeSliderMode, debugContext, debugEvents, debugTimestamps, inspectBroadcast, closeInspectBroadcast]);
    useLayoutEffect(() => {
        if (!blocksTabVisible || isPlayerOnly) return;
        const resize = () => {
            if (timelineRef.current) {
                setMeasuredTimelineHeight(timelineRef.current.getBoundingClientRect().height);
            }
            window.dispatchEvent(new Event('resize'));
        };
        resize();
        if (typeof ResizeObserver === 'undefined' || !blocksWrapperRef.current) return;
        const observer = new ResizeObserver(resize);
        observer.observe(blocksWrapperRef.current);
        if (timelineRef.current) observer.observe(timelineRef.current);
        return () => observer.disconnect();
    }, [showCodeTimeline, codeTimelineHeight, categoryWidth, blocksTabVisible, isPlayerOnly,
        inspectOpen, timelineMinimized]);
    if (children) {
        return <Box {...componentProps}>{children}</Box>;
    }

    const tabClassNames = {
        tabs: styles.tabs,
        tab: classNames(tabStyles.reactTabsTab, styles.tab),
        tabList: classNames(tabStyles.reactTabsTabList, styles.tabList),
        tabPanel: classNames(tabStyles.reactTabsTabPanel, styles.tabPanel),
        tabPanelSelected: classNames(tabStyles.reactTabsTabPanelSelected, styles.isSelected),
        tabSelected: classNames(tabStyles.reactTabsTabSelected, styles.isSelected)
    };

    if (isRendererSupported === null) {
        isRendererSupported = Renderer.isSupported();
    }

    const handleBroadcastClick = event => {
        setSelectedBroadcastEvent(event);
    };

    const handleBroadcastClose = () => {
        setSelectedBroadcastEvent(null);
    };

    return (<MediaQuery minWidth={layout.fullSizeMinWidth}>{isFullSize => {
        const stageSize = resolveStageSize(stageSizeMode, isFullSize);

        return isPlayerOnly ? (
            <StageWrapper
                isFullScreen={isFullScreen}
                isRendererSupported={isRendererSupported}
                isRtl={isRtl}
                loading={loading}
                stageSize={STAGE_SIZE_MODES.large}
                vm={vm}
                heatmapVisible={heatmapVisible}
            >
                {alertsVisible ? (
                    <Alerts className={styles.alertsContainer} />
                ) : null}
            </StageWrapper>
        ) : (
            <Box
                className={styles.pageWrapper}
                dir={isRtl ? 'rtl' : 'ltr'}
                {...componentProps}
            >
                {telemetryModalVisible ? (
                    <TelemetryModal
                        isRtl={isRtl}
                        isTelemetryEnabled={isTelemetryEnabled}
                        onCancel={onTelemetryModalCancel}
                        onOptIn={onTelemetryModalOptIn}
                        onOptOut={onTelemetryModalOptOut}
                        onRequestClose={onRequestCloseTelemetryModal}
                        onShowPrivacyPolicy={onShowPrivacyPolicy}
                    />
                ) : null}
                {loading ? (
                    <Loader />
                ) : null}
                {isCreating ? (
                    <Loader messageId="gui.loader.creating" />
                ) : null}
                {isRendererSupported ? null : (
                    <WebGlModal isRtl={isRtl} />
                )}
                {tipsLibraryVisible ? (
                    <TipsLibrary />
                ) : null}
                {cardsVisible ? (
                    <Cards />
                ) : null}
                {alertsVisible ? (
                    <Alerts className={styles.alertsContainer} />
                ) : null}
                {connectionModalVisible ? (
                    <ConnectionModal
                        vm={vm}
                    />
                ) : null}
                {costumeLibraryVisible ? (
                    <CostumeLibrary
                        vm={vm}
                        onRequestClose={onRequestCloseCostumeLibrary}
                    />
                ) : null}
                {backdropLibraryVisible ? (
                    <BackdropLibrary
                        vm={vm}
                        onRequestClose={onRequestCloseBackdropLibrary}
                    />
                ) : null}
                <MenuBar
                    accountNavOpen={accountNavOpen}
                    authorId={authorId}
                    authorThumbnailUrl={authorThumbnailUrl}
                    authorUsername={authorUsername}
                    canChangeLanguage={canChangeLanguage}
                    canChangeTheme={canChangeTheme}
                    canCreateCopy={canCreateCopy}
                    canCreateNew={canCreateNew}
                    canEditTitle={canEditTitle}
                    canManageFiles={canManageFiles}
                    canRemix={canRemix}
                    canSave={canSave}
                    canShare={canShare}
                    className={styles.menuBarPosition}
                    enableCommunity={enableCommunity}
                    isShared={isShared}
                    isTotallyNormal={isTotallyNormal}
                    logo={logo}
                    renderLogin={renderLogin}
                    showComingSoon={showComingSoon}
                    onClickAbout={onClickAbout}
                    onClickAccountNav={onClickAccountNav}
                    onClickLogo={onClickLogo}
                    onCloseAccountNav={onCloseAccountNav}
                    onLogOut={onLogOut}
                    onOpenRegistration={onOpenRegistration}
                    onProjectTelemetryEvent={onProjectTelemetryEvent}
                    onSeeCommunity={onSeeCommunity}
                    onShare={onShare}
                    onStartSelectingFileUpload={onStartSelectingFileUpload}
                    onToggleLoginOpen={onToggleLoginOpen}
                />
                <Box className={styles.bodyWrapper}>
                    <Box className={styles.flexWrapper}>
                        <Box className={styles.editorWrapper}>
                            <Tabs
                                forceRenderTabPanel
                                className={tabClassNames.tabs}
                                selectedIndex={returnToCode ? BLOCKS_TAB_INDEX : (showVisualTabs ?
                                    (blocksTabVisible ?
                                        (inspectOpen ?
                                            (inspectVisual === 'graphs' ? GRAPHS_TAB_INDEX : BROADCAST_TAB_INDEX) :
                                            BLOCKS_TAB_INDEX) :
                                        activeTabIndex + DEBUG_VISUAL_TAB_COUNT) :
                                    activeTabIndex)}
                                selectedTabClassName={tabClassNames.tabSelected}
                                selectedTabPanelClassName={tabClassNames.tabPanelSelected}
                                onSelect={handleTabSelect}
                            >
                                <div
                                    ref={tabBarRef}
                                    className={styles.tabBar}
                                >
                                    <TabList className={tabClassNames.tabList}>
                                        <Tab className={tabClassNames.tab}>
                                            <img
                                                draggable={false}
                                                src={codeIcon}
                                            />
                                            <FormattedMessage
                                                defaultMessage="Code"
                                                description="Button to get to the code panel"
                                                id="gui.gui.codeTab"
                                            />
                                        </Tab>
                                        {showVisualTabs && (
                                            <Tab className={tabClassNames.tab}>
                                                <img
                                                    draggable={false}
                                                    src={graphsIcon}
                                                />
                                                {intl.formatMessage(messages.graphs)}
                                            </Tab>
                                        )}
                                        {showVisualTabs && (
                                            <Tab className={tabClassNames.tab}>
                                                <img
                                                    draggable={false}
                                                    src={broadcastIcon}
                                                />
                                                {intl.formatMessage(messages.broadcast)}
                                            </Tab>
                                        )}
                                        <Tab
                                            className={tabClassNames.tab}
                                            onClick={onActivateCostumesTab}
                                        >
                                            <img
                                                draggable={false}
                                                src={costumesIcon}
                                            />
                                            {targetIsStage ? (
                                                <FormattedMessage
                                                    defaultMessage="Backdrops"
                                                    description="Button to get to the backdrops panel"
                                                    id="gui.gui.backdropsTab"
                                                />
                                            ) : (
                                                <FormattedMessage
                                                    defaultMessage="Costumes"
                                                    description="Button to get to the costumes panel"
                                                    id="gui.gui.costumesTab"
                                                />
                                            )}
                                        </Tab>
                                        <Tab
                                            className={tabClassNames.tab}
                                            onClick={onActivateSoundsTab}
                                        >
                                            <img
                                                className={styles.soundsTabIcon}
                                                draggable={false}
                                                src={soundsIcon}
                                            />
                                            <FormattedMessage
                                                defaultMessage="Sounds"
                                                description="Button to get to the sounds panel"
                                                id="gui.gui.soundsTab"
                                            />
                                        </Tab>
                                        {timelineActive &&
                                            <Tab
                                                className={tabClassNames.tab}
                                                onClick={onActivateTimelineTab}
                                            >
                                                <img
                                                    draggable={false}
                                                    src={timeIcon}
                                                />
                                                <FormattedMessage
                                                    defaultMessage="Timeline"
                                                    description="Button to get to the timeline panel"
                                                    id="gui.gui.timelineTab"
                                                />
                                            </Tab>
                                        }
                                        {testsLoaded &&
                                            <Tab
                                                className={tabClassNames.tab}
                                                onClick={onActivateTestResultsTab}
                                            >
                                                <img
                                                    draggable={false}
                                                    src={testIcon}
                                                />
                                                <FormattedMessage
                                                    defaultMessage="Test Results"
                                                    description="Button to get to the test results panel"
                                                    id="gui.gui.testResultsTab"
                                                />
                                            </Tab>
                                        }
                                    </TabList>
                                </div>
                                <TabPanel
                                    className={classNames(tabClassNames.tabPanel, {
                                        [styles.workspacePanelVisible]:
                                            showVisualTabs && blocksTabVisible && inspectOpen
                                    })}
                                >
                                    <Box
                                        className={styles.blocksWrapper}
                                        componentRef={setBlocksWrapperRef}
                                        id="inspect-workspace"
                                    >
                                        <Blocks
                                            key={`${blocksId}/${theme}`}
                                            canUseCloud={canUseCloud}
                                            grow={1}
                                            getTimelineRect={getTimelineRect}
                                            isVisible={blocksTabVisible}
                                            onToolboxCategoryActivation={showCode}
                                            onWorkspaceReady={setCategoryWidth}
                                            options={{
                                                media: `${basePath}static/${themeMap[theme].blocksMediaFolder}/`
                                            }}
                                            stageSize={stageSize}
                                            theme={theme}
                                            vm={vm}
                                        />
                                        {/* DebugTimeline in the Code tab */}
                                        {showCodeTimeline && categoryWidth !== null &&
                                            <Box
                                                className={styles.codeTimeline}
                                                componentRef={setTimelineRef}
                                                style={{
                                                    height: timelineMinimized ? 'auto' : codeTimelineHeight,
                                                    [isRtl ? 'right' : 'left']: categoryWidth
                                                }}
                                            >
                                                <DebugTimeline
                                                    minimized={timelineMinimized}
                                                    onBroadcastClick={openInspectBroadcast}
                                                    onRevealCode={showCode}
                                                    onToggleMinimized={toggleTimelineMinimized}
                                                />
                                            </Box>
                                        }
                                        {timeSliderMode === TimeSliderMode.DEBUG && categoryWidth !== null &&
                                            <div
                                                aria-hidden={!showCodeTimeline || !inspectOpen}
                                                ref={inspectSurfaceRef}
                                                className={classNames(styles.inspectSurface, {
                                                    [styles.inspectSurfaceHidden]: !showCodeTimeline || !inspectOpen
                                                })}
                                                style={{
                                                    bottom: `${measuredTimelineHeight || 0}px`,
                                                    [isRtl ? 'right' : 'left']: categoryWidth
                                                }}
                                            >
                                                <div className={styles.inspectContent}>
                                                    {inspectGraphMounted && <div
                                                        aria-hidden={inspectVisual !== 'graphs'}
                                                        className={classNames(styles.inspectGraph, {
                                                            [styles.inspectGraphHidden]: inspectVisual !== 'graphs'
                                                        })}
                                                    >
                                                        <GraphContainer
                                                            onClose={showCode}
                                                        />
                                                    </div>}
                                                    {showCodeTimeline && inspectOpen &&
                                                        inspectVisual === 'broadcast' && inspectBroadcast && (
                                                        <BroadcastFlowchart
                                                            broadcastEvent={inspectBroadcast}
                                                            onClose={closeInspectBroadcast}
                                                            onSelectReceiver={selectBroadcastReceiver}
                                                            onSelectSender={selectBroadcastSender}
                                                        />
                                                    )}
                                                    {showCodeTimeline && inspectOpen &&
                                                        inspectVisual === 'broadcast' && !inspectBroadcast && (
                                                        <p className={styles.broadcastEmpty}>
                                                            <FormattedMessage
                                                                {...messages.broadcastEmpty}
                                                                values={{
                                                                    icon: (
                                                                        <img
                                                                            alt={intl.formatMessage(messages.broadcast)}
                                                                            className={styles.broadcastEmptyIcon}
                                                                            draggable={false}
                                                                            src={broadcastIcon}
                                                                        />
                                                                    )
                                                                }}
                                                            />
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        }
                                    </Box>
                                    <Box className={styles.extensionButtonContainer}>
                                        <button
                                            className={styles.extensionButton}
                                            title={intl.formatMessage(messages.addExtension)}
                                            onClick={onExtensionButtonClick}
                                        >
                                            <img
                                                className={styles.extensionButtonIcon}
                                                draggable={false}
                                                src={addExtensionIcon}
                                            />
                                        </button>
                                    </Box>
                                    <Box className={styles.watermark}>
                                        <Watermark />
                                    </Box>
                                </TabPanel>
                                {showVisualTabs && (
                                    <TabPanel
                                        aria-owns="inspect-workspace"
                                        className={classNames(tabClassNames.tabPanel, styles.inspectTabPanel)}
                                    />
                                )}
                                {showVisualTabs && (
                                    <TabPanel
                                        aria-owns="inspect-workspace"
                                        className={classNames(tabClassNames.tabPanel, styles.inspectTabPanel)}
                                    />
                                )}
                                <TabPanel className={tabClassNames.tabPanel}>
                                    {costumesTabVisible ? <CostumeTab vm={vm} /> : null}
                                </TabPanel>
                                <TabPanel className={tabClassNames.tabPanel}>
                                    {soundsTabVisible ? <SoundTab vm={vm} /> : null}
                                </TabPanel>
                                {timelineActive &&
                                    <TabPanel className={tabClassNames.tabPanel}>
                                        {timelineTabVisible ?
                                            <Box className={styles.splitTimelineContainer}>
                                                <Box className={styles.timelineTop}>
                                                    <TimelineTab onBroadcastClick={handleBroadcastClick} />
                                                </Box>
                                                {selectedBroadcastEvent && (
                                                    <Box className={styles.timelineBottom}>
                                                        <BroadcastFlowchart
                                                            broadcastEvent={selectedBroadcastEvent}
                                                            onClose={handleBroadcastClose}
                                                            onSelectReceiver={selectBroadcastReceiver}
                                                            onSelectSender={selectBroadcastSender}
                                                        />
                                                    </Box>
                                                )}
                                            </Box>
                                            :null
                                        }
                                    </TabPanel>
                                }
                                {testsLoaded &&
                                    <TabPanel className={tabClassNames.tabPanel}>
                                        {testResultsTabVisible ? <TestResultsTab vm={vm} /> : null}
                                    </TabPanel>
                                }
                            </Tabs>
                            {backpackVisible ? (
                                <Backpack host={backpackHost} />
                            ) : null}
                        </Box>
                        <Box
                            className={classNames(styles.stageAndTargetWrapper, styles[stageSize])}
                            componentRef={setStageColumnRef}
                        >
                            <StageWrapper
                                isFullScreen={isFullScreen}
                                isRendererSupported={isRendererSupported}
                                isRtl={isRtl}
                                stageSize={stageSize}
                                vm={vm}
                                heatmapVisible={heatmapVisible}
                            />
                            {timeSliderMode !== TimeSliderMode.OFF && <TimeInterface vm={vm} />}
                            <Box className={styles.targetWrapper}>
                                <TargetPane
                                    stageSize={stageSize}
                                    vm={vm}
                                />
                            </Box>
                        </Box>
                    </Box>
                </Box>
                <DragLayer />
            </Box>
        );
    }}</MediaQuery>);
};

GUIComponent.propTypes = {
    accountNavOpen: PropTypes.bool,
    activeTabIndex: PropTypes.number,
    authorId: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]), // can be false
    authorThumbnailUrl: PropTypes.string,
    authorUsername: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]), // can be false
    backdropLibraryVisible: PropTypes.bool,
    backpackHost: PropTypes.string,
    backpackVisible: PropTypes.bool,
    basePath: PropTypes.string,
    blocksTabVisible: PropTypes.bool,
    blocksId: PropTypes.string,
    canChangeLanguage: PropTypes.bool,
    canChangeTheme: PropTypes.bool,
    canCreateCopy: PropTypes.bool,
    canCreateNew: PropTypes.bool,
    canEditTitle: PropTypes.bool,
    canManageFiles: PropTypes.bool,
    canRemix: PropTypes.bool,
    canSave: PropTypes.bool,
    canShare: PropTypes.bool,
    canUseCloud: PropTypes.bool,
    cardsVisible: PropTypes.bool,
    children: PropTypes.node,
    costumeLibraryVisible: PropTypes.bool,
    costumesTabVisible: PropTypes.bool,
    debuggerTabVisible: PropTypes.bool,
    timeSliderMode: PropTypes.oneOf(TimeSliderStates),
    // eslint-disable-next-line react/forbid-prop-types
    debugContext: PropTypes.object,
    // eslint-disable-next-line react/forbid-prop-types
    debugEvents: PropTypes.arrayOf(PropTypes.object),
    debugTimestamps: PropTypes.arrayOf(PropTypes.number),
    enableCommunity: PropTypes.bool,
    heatmapVisible: PropTypes.bool,
    intl: intlShape.isRequired,
    isCreating: PropTypes.bool,
    isFullScreen: PropTypes.bool,
    isPlayerOnly: PropTypes.bool,
    isRtl: PropTypes.bool,
    isShared: PropTypes.bool,
    isTotallyNormal: PropTypes.bool,
    loading: PropTypes.bool,
    logo: PropTypes.string,
    onActivateCostumesTab: PropTypes.func,
    onActivateDebuggerTab: PropTypes.func,
    onActivateSoundsTab: PropTypes.func,
    onActivateTab: PropTypes.func,
    onActivateTestResultsTab: PropTypes.func,
    onActivateTimelineTab: PropTypes.func,
    onClickAccountNav: PropTypes.func,
    onClickLogo: PropTypes.func,
    onCloseAccountNav: PropTypes.func,
    onExtensionButtonClick: PropTypes.func,
    onLogOut: PropTypes.func,
    onOpenRegistration: PropTypes.func,
    onRequestCloseBackdropLibrary: PropTypes.func,
    onRequestCloseCostumeLibrary: PropTypes.func,
    onRequestCloseTelemetryModal: PropTypes.func,
    onSeeCommunity: PropTypes.func,
    onShare: PropTypes.func,
    onShowPrivacyPolicy: PropTypes.func,
    onStartSelectingFileUpload: PropTypes.func,
    onTabSelect: PropTypes.func,
    onTelemetryModalCancel: PropTypes.func,
    onTelemetryModalOptIn: PropTypes.func,
    onTelemetryModalOptOut: PropTypes.func,
    onToggleLoginOpen: PropTypes.func,
    renderLogin: PropTypes.func,
    showComingSoon: PropTypes.bool,
    soundsTabVisible: PropTypes.bool,
    stageSizeMode: PropTypes.oneOf(Object.keys(STAGE_SIZE_MODES)),
    targetIsStage: PropTypes.bool,
    telemetryModalVisible: PropTypes.bool,
    testResultsTabVisible: PropTypes.bool,
    timelineTabVisible: PropTypes.bool,
    timelineActive: PropTypes.bool,
    testsLoaded: PropTypes.bool,
    theme: PropTypes.string,
    tipsLibraryVisible: PropTypes.bool,
    useCatBlocks: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired
};

GUIComponent.defaultProps = {
    backpackHost: null,
    backpackVisible: false,
    basePath: './',
    blocksId: 'original',
    canChangeLanguage: true,
    canChangeTheme: true,
    canCreateNew: false,
    canEditTitle: false,
    canManageFiles: true,
    canRemix: false,
    canSave: false,
    canCreateCopy: false,
    canShare: false,
    canUseCloud: false,
    enableCommunity: false,
    heatmapVisible: false,
    isCreating: false,
    isShared: false,
    isTotallyNormal: false,
    loading: false,
    showComingSoon: false,
    stageSizeMode: STAGE_SIZE_MODES.large,
    debugEvents: [],
    debugTimestamps: []
};

const mapStateToProps = state => ({
    timeSliderMode: state.scratchGui.timeSlider.timeSliderMode,
    debugContext: state.scratchGui.timeSlider.context,
    debugEvents: state.scratchGui.timeSlider.events,
    debugTimestamps: state.scratchGui.timeSlider.timestamps,
    // This is the button's mode, as opposed to the actual current state
    blocksId: state.scratchGui.timeTravel.year.toString(),
    stageSizeMode: state.scratchGui.stageSize.stageSize,
    theme: state.scratchGui.theme.theme,
    heatmapVisible: state.scratchGui.timeSlider.heatmapVisible,
    useCatBlocks: isTimeTravel2020(state),
});

export default injectIntl(connect(
    mapStateToProps
)(GUIComponent));
