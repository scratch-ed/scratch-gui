import React, {useLayoutEffect, useRef} from 'react';
import PropTypes from 'prop-types';
import {EVENT_INFO, TRACK_HEIGHT} from './constants.ts';
import {getCompressedPlotPosition} from './helpers.ts';
import {getCompressedIntervals} from './gap-utils.js';
import styles from './debug-timeline.css';
import Event from './event.jsx';
import {DEFAULT_THEME, getColorsForTheme} from '../../lib/themes';
import VM from 'scratch-vm';
import {defineMessages, FormattedMessage} from 'react-intl';

const restartMessages = defineMessages({
    restart: {
        id: 'gui.debugTimeline.scriptRestarted',
        defaultMessage: 'Script interrupted and restarted',
        description: 'Timeline marker for a script interrupted by another trigger'
    },
    greenFlag: {
        id: 'gui.debugTimeline.scriptRestartedGreenFlag',
        defaultMessage: 'Script interrupted and restarted by the green flag',
        description: 'Timeline marker for a script restarted by the green flag'
    },
    greenFlagStop: {
        id: 'gui.debugTimeline.scriptStoppedGreenFlag',
        defaultMessage: 'Script stopped by the green flag',
        description: 'Timeline marker for a script stopped by the green flag'
    }
});

/**
 * Draw a labeled interruption marker at its compressed timeline position.
 * @param {object} props Marker cause, time and timeline scale.
 * @returns {React.Element} The accessible marker.
 */
const ThreadBoundaryMarker = ({cause, timestamp, timeTicks, tickSize}) => (
    <FormattedMessage {...restartMessages[cause]}>
        {label => (
            <span
                aria-label={label}
                className={`${styles.restartMarker} ${cause === 'restart' ?
                    styles.restartMarkerRed : styles.restartMarkerGreen}`}
                role="img"
                style={{left: `${getCompressedPlotPosition(timestamp, timeTicks, tickSize)}px`}}
                title={label}
            />
        )}
    </FormattedMessage>
);

ThreadBoundaryMarker.propTypes = {
    cause: PropTypes.oneOf(['restart', 'greenFlag', 'greenFlagStop']).isRequired,
    timestamp: PropTypes.number.isRequired,
    timeTicks: PropTypes.arrayOf(PropTypes.number).isRequired,
    tickSize: PropTypes.number.isRequired
};

/**
 * Resolve a recorded opcode to the current Scratch palette color.
 * @param {string} opcode The observed block opcode.
 * @param {object} colors Current theme colors.
 * @param {object} extensionColors Extension colors keyed by opcode.
 * @returns {string} The block color, or a neutral color when unknown.
 */
const getBlockColor = (opcode, colors, extensionColors) => {
    if (!opcode) return '#64748b';
    const prefix = opcode.split('_')[0];
    const categories = {
        motion: 'motion',
        looks: 'looks',
        sound: 'sounds',
        control: 'control',
        event: 'event',
        sensing: 'sensing',
        operator: 'operators',
        data: opcode.toLowerCase().includes('list') ? 'data_lists' : 'data',
        procedures: 'more',
        argument: 'more'
    };
    const category = categories[prefix];
    return category ? colors[category].primary : (extensionColors[opcode] || '#64748b');
};

const formatWaitDuration = duration => {
    if (duration < 1000) {
        return `${Math.round(duration)}ms`;
    }

    const seconds = duration / 1000;
    return `${Number(seconds.toFixed(seconds < 10 ? 1 : 0))}s`;
};

const formatElapsedWaitDuration = duration => `${Math.round(duration / 1000)}s`;

const getWaitSegments = (start, end, timeTicks, tickSize, isGap) => {
    const segments = [];
    let segmentStart = start;
    const gaps = getCompressedIntervals(timeTicks, tickSize, isGap);

    for (const gap of gaps) {
        const gapStart = Math.max(start, gap.start);
        const gapEnd = Math.min(end, gap.end);
        if (gapEnd <= start || gapStart >= end) {
            continue;
        }

        if (gapStart > segmentStart) {
            segments.push({start: segmentStart, end: gapStart});
        }

        segments.push({
            start: gapStart,
            end: gapEnd,
            compressed: true
        });
        segmentStart = gapEnd;
    }

    if (end > segmentStart) {
        segments.push({start: segmentStart, end: end});
    }

    return segments;
};

/**
 * Split a recorded wait at observed block boundaries without changing history.
 * @param {object} wait The recorded wait period.
 * @param {number} end The active period's end.
 * @param {Array<object>} sections Observed block sections.
 * @returns {Array<object>} Wait intervals and their observed sections.
 */
const getWaitBlockIntervals = (wait, end, sections) => {
    const waitEnd = Math.min(end, wait.end === null ? end : wait.end);
    if (waitEnd <= wait.start) return [];

    // Collect all unique boundaries within the wait period, including section start and end points.
    const boundaries = new Set([wait.start, waitEnd]);
    sections.forEach(section => {
        if (section.start > wait.start && section.start < waitEnd) boundaries.add(section.start);
        if (section.end !== null && section.end > wait.start && section.end < waitEnd) boundaries.add(section.end);
    });

    // Convert the set of boundaries to a sorted array for interval generation.
    const ticks = Array.from(boundaries).sort((a, b) => a - b);
    return ticks.slice(0, -1).map((start, index) => ({
        start: start,
        end: ticks[index + 1],
        section: sections.find(section =>
            section.start <= start && (section.end === null || section.end > start))
    }));
};

/**
 * Format a section's displayed block and snapshot-observed timing.
 * @param {object} section The observed block section.
 * @param {number} end The section's displayed end timestamp.
 * @param {Map} labels Localized block labels keyed by ID.
 * @param {string} locale The GUI language.
 * @returns {string} Hover and accessible text.
 */
const getSectionTitle = (section, end, labels, locale) => {
    const unknown = locale.toLowerCase().startsWith('nl') ? 'Onbekend blok' : 'Unknown block';
    const label = labels.get(section.blockId) || `${unknown}${section.opcode ? ` (opcode: ${section.opcode})` : ''}`;
    const total = section.loopTotal === null || typeof section.loopTotal === 'undefined' ?
        '' : `/${section.loopTotal}`;
    const iteration = section.loopIteration === null || typeof section.loopIteration === 'undefined' ?
        '' : ` (${section.loopIteration}${total})`;
    const duration = Math.max(0, end - section.start);
    const seconds = duration > 1000 ?
        ` (${new Intl.NumberFormat(locale, {maximumFractionDigits: 2}).format(duration / 1000)}s)` : '';
    return `${label}${iteration}: ${section.start}-${end}ms${seconds}`;
};

/**
 * Fit a wrapped wait label inside its timeline section without intercepting input.
 * @param {object} props The label text and current section width.
 * @returns {React.Element} A bounded wait marker.
 */
const WaitMarker = ({label, width}) => {
    const textRef = useRef(null);

    // Refit the label whenever the width changes.
    useLayoutEffect(() => {
        const text = textRef.current;
        const container = text.parentElement;
        let mounted = true;

        /**
         * Choose the largest half-pixel font size that fits the available space.
         * @returns {void} Updates the label's inline font size.
         */
        const fitLabel = () => {
            if (!container.clientWidth || !container.clientHeight) return;
            text.style.fontSize = '';
            const maximum = parseFloat(window.getComputedStyle(text).fontSize);
            const minimum = Math.min(6, maximum);
            for (let size = maximum; size > minimum; size -= 0.5) {
                text.style.fontSize = `${size}px`;
                if (text.scrollWidth <= text.clientWidth && text.scrollHeight <= text.clientHeight) return;
            }
            text.style.fontSize = `${minimum}px`;
        };

        // Fit the label initially and whenever the container is resized or the window is resized.
        fitLabel();
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitLabel);
        if (observer) observer.observe(container);
        window.addEventListener('resize', fitLabel);
        if (document.fonts) {
            document.fonts.ready.then(() => {
                if (mounted) fitLabel();
            });
        }

        return () => {
            mounted = false;
            if (observer) observer.disconnect();
            window.removeEventListener('resize', fitLabel);
        };
    }, [label, width]);

    return (
        <span className={styles.waitMarker}>
            <span
                className={styles.waitMarkerText}
                ref={textRef}
            >{label}</span>
        </span>
    );
};

WaitMarker.propTypes = {
    label: PropTypes.string.isRequired,
    width: PropTypes.number.isRequired
};

const ActiveBarElement = ({
    activeThread,
    timeTicks,
    lastTimestamp,
    tickSize,
    isGap,
    colors,
    extensionColors,
    blockLabels,
    locale,
    onSelectBar
}) => {
    const end = activeThread.hasEnded ? activeThread.end : lastTimestamp;

    const left = getCompressedPlotPosition(activeThread.start, timeTicks, tickSize);
    const width = getCompressedPlotPosition(end, timeTicks, tickSize) - left;

    const waitPeriods = activeThread.waitPeriods || [];
    const blockSections = activeThread.blockSections || [];
    const sections = blockSections.map((section, index) => {
        const sectionEnd = section.end === null ? end : Math.min(section.end, end);
        const sectionLeft = getCompressedPlotPosition(section.start, timeTicks, tickSize) - left;
        const sectionWidth = getCompressedPlotPosition(sectionEnd, timeTicks, tickSize) -
            getCompressedPlotPosition(section.start, timeTicks, tickSize);
        return {
            section: section,
            end: sectionEnd,
            endSnapshotIndex: blockSections[index + 1] ?
                blockSections[index + 1].snapshotIndex : activeThread.endSnapshotIndex,
            left: sectionLeft,
            width: Math.max(1, sectionWidth),
            title: getSectionTitle(section, sectionEnd, blockLabels, locale)
        };
    });
    const sectionPositions = new Map(sections.map(entry => [entry.section, entry]));
    const waitIntervals = waitPeriods.flatMap(period => {
        const intervals = getWaitBlockIntervals(period, end, blockSections);
        return intervals.map(interval => ({
            ...interval,
            requestedDuration: intervals.length === 1 ? period.requestedDuration : null
        }));
    });
    const markedSections = new Set();
    const waitMarkers = [];
    // One marker spans the entire observed block.
    waitIntervals.forEach(interval => {
        if (interval.section && markedSections.has(interval.section)) return;
        if (interval.section) markedSections.add(interval.section);
        const section = sectionPositions.get(interval.section);
        const markerLeft = section ? section.left :
            getCompressedPlotPosition(interval.start, timeTicks, tickSize) - left;
        const markerWidth = section ? section.width :
            getCompressedPlotPosition(interval.end, timeTicks, tickSize) -
                getCompressedPlotPosition(interval.start, timeTicks, tickSize);
        const label = interval.section && blockLabels.get(interval.section.blockId);
        waitMarkers.push({
            left: markerLeft,
            width: markerWidth,
            label: label
        });
    });

    return (
        <div
            className={styles.trackBarContainer}
            style={{
                left: `${left}px`,
                width: `${width}px`,
                minWidth: '1px',
                height: `${TRACK_HEIGHT}px`
            }}
            title={`${activeThread.start}-${end}: ${activeThread.targetName} reacted on ${
                EVENT_INFO[activeThread.topBlockName].name.toLowerCase()}`}
        >
            <div className={styles.trackBar}>
                <div
                    className={styles.trackBarContent}
                    onClick={() => (typeof activeThread.startSnapshotIndex === 'number' ?
                        onSelectBar(
                            activeThread.start, end, null,
                            activeThread.startSnapshotIndex, activeThread.endSnapshotIndex
                        ) :
                        onSelectBar(activeThread.start, end))}
                >
                    {/* Render block sections within the active thread */}
                    {sections.map((entry, index) => {
                        const {section} = entry;
                        /**
                         * Select this section without selecting the whole bar.
                         * @param {Event} event The click event.
                         * @returns {void}
                         */
                        const selectSection = event => {
                            event.stopPropagation();
                            onSelectBar(
                                section.start, entry.end, section.blockId, section.snapshotIndex, entry.endSnapshotIndex
                            );
                        };
                        /* eslint-disable react/jsx-no-bind */
                        return (
                            <button
                                key={index}
                                aria-label={entry.title}
                                className={styles.blockSection}
                                style={{
                                    left: `${entry.left}px`,
                                    width: `${entry.width}px`,
                                    backgroundColor: getBlockColor(section.opcode, colors, extensionColors)
                                }}
                                title={entry.title}
                                type="button"
                                onClick={selectSection}
                            />
                        );
                        /* eslint-enable react/jsx-no-bind */
                    })}
                    {/* Render wait intervals within the active thread */}
                    {waitIntervals.flatMap((interval, index) => {
                        const segments = getWaitSegments(interval.start, interval.end, timeTicks, tickSize, isGap);
                        return segments.map((segment, segmentIndex) => {
                            const waitLeft = getCompressedPlotPosition(segment.start, timeTicks, tickSize) - left;
                            const waitWidth = getCompressedPlotPosition(segment.end, timeTicks, tickSize) -
                                getCompressedPlotPosition(segment.start, timeTicks, tickSize);
                            return (
                                <div
                                    key={`${index}-${segmentIndex}`}
                                    className={styles.waitBarContent}
                                    style={{
                                        left: `${waitLeft}px`,
                                        width: `${waitWidth}px`
                                    }}
                                />
                            );
                        });
                    })}
                    {/* Render wait markers within the active thread */}
                    {waitMarkers.map((marker, index) => (
                        <div
                            key={`marker-${index}`}
                            className={styles.waitMarkerArea}
                            style={{left: `${marker.left}px`, width: `${marker.width}px`}}
                        >
                            <WaitMarker
                                label={marker.label}
                                width={marker.width}
                            />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

ActiveBarElement.propTypes = {
    activeThread: PropTypes.shape({
        targetName: PropTypes.string.isRequired,
        topBlockName: PropTypes.string.isRequired,
        start: PropTypes.number.isRequired,
        end: PropTypes.number,
        hasEnded: PropTypes.bool.isRequired,
        startSnapshotIndex: PropTypes.number,
        endSnapshotIndex: PropTypes.number,
        blockSections: PropTypes.arrayOf(PropTypes.shape({
            start: PropTypes.number.isRequired,
            snapshotIndex: PropTypes.number,
            end: PropTypes.number,
            blockId: PropTypes.string,
            opcode: PropTypes.string,
            loopIteration: PropTypes.number,
            loopTotal: PropTypes.number
        })),
        waitPeriods: PropTypes.arrayOf(PropTypes.shape({
            start: PropTypes.number.isRequired,
            end: PropTypes.number,
            requestedDuration: PropTypes.number
        })).isRequired
    }).isRequired,
    timeTicks: PropTypes.arrayOf(PropTypes.number).isRequired,
    lastTimestamp: PropTypes.number.isRequired,
    tickSize: PropTypes.number.isRequired,
    isGap: PropTypes.func.isRequired,
    colors: PropTypes.shape({
        motion: PropTypes.shape({primary: PropTypes.string})
    }).isRequired,
    extensionColors: PropTypes.objectOf(PropTypes.string).isRequired,
    blockLabels: PropTypes.instanceOf(Map).isRequired,
    locale: PropTypes.string.isRequired,
    onSelectBar: PropTypes.func.isRequired
};

const BroadcastsOnRow = ({
    broadcastsSent,
    timeTicks,
    tickSize
}) => (
    <div>
        {broadcastsSent.map((event, index) => (
            <Event
                key={index}
                index={index}
                activeTargetName={''}
                position={getCompressedPlotPosition(event.begin, timeTicks, tickSize)}
                event={event}
                transparent={true}
            />
        ))}
    </div>
);

BroadcastsOnRow.propTypes = {
    broadcastsSent: PropTypes.arrayOf(PropTypes.object).isRequired,
    timeTicks: PropTypes.arrayOf(PropTypes.number).isRequired,
    tickSize: PropTypes.number.isRequired
};

const ActiveBarRow = ({
    threadId,
    periods,
    timeTicks,
    broadcastsSent,
    boundaryEvents = [],
    lastTimestamp,
    tickSize,
    isGap,
    theme,
    vm,
    blockLabels = new Map(),
    locale = 'en',
    onSelectBar
}) => {
    const colors = getColorsForTheme(theme || DEFAULT_THEME);
    const extensionColors = {};
    if (vm) {
        // Collect extension colors from the blocks JSON for the current theme
        vm.runtime.getBlocksJSON().forEach(block => {
            if (block && block.type && block.colour) {
                extensionColors[block.type] = !theme || theme === DEFAULT_THEME ? block.colour : colors.pen.primary;
            }
        });
    }
    // Identify boundary events that do not have a corresponding period in the thread's activity.
    const pendingBoundaries = boundaryEvents.filter(event => !periods.some(period => (
        event.type === 'threadRestart' ?
            period.restartCause === event.data.cause && period.restartTimestamp === event.data.timestamp &&
                period.startSnapshotIndex === event.data.snapshotIndex :
            period.stopCause === event.data.cause && period.end === event.data.timestamp &&
                period.endSnapshotIndex === event.data.snapshotIndex
    )));
    // Render the active bar row with its periods and any pending boundary markers.
    return (<React.Fragment>{periods.map((threadData, index) => (
        <div key={index}>
            <ActiveBarElement
                key={`${threadId}-${index}-track`}
                activeThread={threadData}
                timeTicks={timeTicks}
                lastTimestamp={lastTimestamp}
                tickSize={tickSize}
                isGap={isGap}
                colors={colors}
                extensionColors={extensionColors}
                blockLabels={blockLabels}
                locale={locale}
                onSelectBar={onSelectBar}
            />
            {threadData.restartCause &&
                <ThreadBoundaryMarker
                    cause={threadData.restartCause}
                    tickSize={tickSize}
                    timeTicks={timeTicks}
                    timestamp={threadData.start}
                />
            }
            {threadData.stopCause === 'greenFlag' &&
                <ThreadBoundaryMarker
                    cause="greenFlagStop"
                    tickSize={tickSize}
                    timeTicks={timeTicks}
                    timestamp={threadData.end}
                />
            }
            {broadcastsSent.length > 0 &&
                <BroadcastsOnRow
                    broadcastsSent={broadcastsSent}
                    timeTicks={timeTicks}
                    tickSize={tickSize}
                />
            }
        </div>
    ))}{pendingBoundaries.map((event, index) => (
        <ThreadBoundaryMarker
            key={`pending-${index}`}
            cause={event.type === 'threadStop' ? 'greenFlagStop' : event.data.cause}
            tickSize={tickSize}
            timeTicks={timeTicks}
            timestamp={event.data.timestamp}
        />
    ))}</React.Fragment>);
};

ActiveBarRow.propTypes = {
    threadId: PropTypes.string.isRequired,
    periods: PropTypes.arrayOf(PropTypes.object).isRequired,
    timeTicks: PropTypes.arrayOf(PropTypes.number).isRequired,
    broadcastsSent: PropTypes.arrayOf(PropTypes.object).isRequired,
    boundaryEvents: PropTypes.arrayOf(PropTypes.object),
    lastTimestamp: PropTypes.number.isRequired,
    tickSize: PropTypes.number.isRequired,
    isGap: PropTypes.func.isRequired,
    theme: PropTypes.string,
    vm: PropTypes.instanceOf(VM),
    blockLabels: PropTypes.instanceOf(Map),
    locale: PropTypes.string,
    onSelectBar: PropTypes.func.isRequired
};

export default ActiveBarRow;
