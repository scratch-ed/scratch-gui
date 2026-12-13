import React from 'react';
import PropTypes from 'prop-types';
import {EVENT_INFO, TRACK_HEIGHT} from './constants.ts';
import {getCompressedPlotPosition} from './helpers.ts';
import {getCompressedIntervals} from './gap-utils.js';
import styles from './debug-timeline.css';
import Event from './event.jsx';
import {DEFAULT_THEME, getColorsForTheme} from '../../lib/themes';
import VM from 'scratch-vm';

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

const getWaitLabel = (requestedDuration, elapsedDuration) => {
    const durationText = requestedDuration === null || typeof requestedDuration === 'undefined' ?
        formatElapsedWaitDuration(elapsedDuration) : formatWaitDuration(requestedDuration);

    return `WAIT ${durationText}`;
};

const getWaitSegments = (start, end, timeTicks, tickSize, isGap) => {
    const segments = [];
    let segmentStart = start;
    const gaps = getCompressedIntervals(timeTicks, tickSize, isGap);

    for (const gap of gaps) {
        const gapStart = gap.start;
        const gapEnd = gap.end;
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
    const sections = blockSections.map(section => {
        const sectionEnd = section.end === null ? end : Math.min(section.end, end);
        const sectionLeft = getCompressedPlotPosition(section.start, timeTicks, tickSize) - left;
        const sectionWidth = getCompressedPlotPosition(sectionEnd, timeTicks, tickSize) -
            getCompressedPlotPosition(section.start, timeTicks, tickSize);
        return {
            section: section,
            end: sectionEnd,
            left: sectionLeft,
            width: Math.max(1, sectionWidth),
            title: getSectionTitle(section, sectionEnd, blockLabels, locale)
        };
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
                    onClick={() => onSelectBar(activeThread.start, end)}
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
                            onSelectBar(section.start, entry.end);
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
                    {waitPeriods.map((period, index) => {
                        const waitEnd = period.end === null ? end : period.end;
                        const duration = Math.max(0, waitEnd - period.start);
                        const durationText = formatWaitDuration(duration);
                        const waitLabel = getWaitLabel(period.requestedDuration, duration);
                        const waitTitle =
                            `WAIT: ${period.start}-${waitEnd}ms (${durationText})`;
                        const segments = getWaitSegments(
                            period.start, waitEnd, timeTicks, tickSize, isGap
                        );
                        const widestSegment = segments.reduce(
                            (widest, segment) => {
                                const segmentWidth =
                                    getCompressedPlotPosition(segment.end, timeTicks, tickSize) -
                                    getCompressedPlotPosition(segment.start, timeTicks, tickSize);
                                return segmentWidth > widest.width ?
                                    {segment: segment, width: segmentWidth} : widest;
                            },
                            {segment: null, width: -1}
                        ).segment;

                        return (
                            <React.Fragment key={index}>
                                {segments.map((segment, segmentIndex) => {
                                    const waitLeft = getCompressedPlotPosition(
                                        segment.start, timeTicks, tickSize
                                    ) - left;
                                    const waitWidth = getCompressedPlotPosition(
                                        segment.end, timeTicks, tickSize
                                    ) - getCompressedPlotPosition(segment.start, timeTicks, tickSize);
                                    const markerCenter = waitLeft + (waitWidth / 2);
                                    const markerSection = sections.slice().reverse()
                                        .find(entry =>
                                            markerCenter >= entry.left && markerCenter <= entry.left + entry.width
                                        );
                                    const markerTitle = markerSection ?
                                        `${markerSection.title}\n${waitTitle}` : waitTitle;
                                    return (
                                        <div
                                            key={segmentIndex}
                                            className={styles.waitBarContent}
                                            style={{
                                                left: `${waitLeft}px`,
                                                width: `${waitWidth}px`
                                            }}
                                            title={markerTitle}
                                        >
                                            {segment === widestSegment && (
                                                <span
                                                    className={styles.waitMarker}
                                                    title={markerTitle}
                                                >
                                                    {waitLabel}
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                            </React.Fragment>
                        );
                    })}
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
        blockSections: PropTypes.arrayOf(PropTypes.shape({
            start: PropTypes.number.isRequired,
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
    return periods.map((threadData, index) => (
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
            {broadcastsSent.length > 0 &&
                <BroadcastsOnRow
                    broadcastsSent={broadcastsSent}
                    timeTicks={timeTicks}
                    tickSize={tickSize}
                />
            }
        </div>
    ));
};

ActiveBarRow.propTypes = {
    threadId: PropTypes.string.isRequired,
    periods: PropTypes.arrayOf(PropTypes.object).isRequired,
    timeTicks: PropTypes.arrayOf(PropTypes.number).isRequired,
    broadcastsSent: PropTypes.arrayOf(PropTypes.object).isRequired,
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
