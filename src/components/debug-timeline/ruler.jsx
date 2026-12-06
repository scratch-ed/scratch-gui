import React from 'react';
import PropTypes from 'prop-types';
import {BAR_WIDTH, SUB_BAR_NUM} from './constants.ts';
import {getCompressedPlotPosition} from './helpers.ts';
import styles from './debug-timeline.css';

/**
 * Format a recorded millisecond timestamp for the seconds-based ruler.
 * @param {number} timestamp Timestamp in milliseconds.
 * @returns {string} Timestamp in seconds with two decimal places.
 */
const formatRulerTime = timestamp => `${(timestamp / 1000).toFixed(2)}s`;

const EmptyRulerBar = ({startTick}) => (
    <div
        className={styles.rulerBar}
        style={{width: `${BAR_WIDTH}px`}}
    >
        <div
            className={`${styles.rulerBarLabel} select-none`}
            title={`${startTick} ms`}
        >
            {formatRulerTime(startTick)}
        </div>
        <div className={`${styles.rulerSubbarContainer} ${styles.rulerEmptyBody}`}></div>
    </div>
);

EmptyRulerBar.propTypes = {
    startTick: PropTypes.number.isRequired
};

const RulerSubBar = ({subBarIndex}) => {
    const borderClass = subBarIndex === SUB_BAR_NUM - 1 ? '' : styles.rulerSubbarBorder;

    return (
        <div
            className={`${styles.rulerSubbar} ${borderClass}`}
            style={{flexBasis: `${100 / SUB_BAR_NUM}%`}}
        />
    );
};

RulerSubBar.propTypes = {
    subBarIndex: PropTypes.number.isRequired
};

const RulerBar = ({barNumber, isLastBar}) => (
    <div
        className={`${styles.rulerBar} ${isLastBar ? styles.rulerBarLast : ''}`}
        style={{width: `${BAR_WIDTH}px`}}
    >
        <div
            className={`${styles.rulerBarLabel} select-none`}
            title={`${barNumber} ms`}
        >
            {formatRulerTime(barNumber)}
        </div>
        <div className={styles.rulerSubbarContainer}>
            {Array.from({length: SUB_BAR_NUM}).map((_, j) => (
                <RulerSubBar
                    key={j}
                    subBarIndex={j}
                />
            ))}
        </div>
    </div>
);

RulerBar.propTypes = {
    barNumber: PropTypes.number.isRequired,
    isLastBar: PropTypes.bool.isRequired
};

const RulerIndicator = ({currentTick, timeTicks, tickSize}) => {
    // Center the indicator's 10px-wide base on the selected time.
    const leftOffset = getCompressedPlotPosition(currentTick, timeTicks, tickSize) - 5;
    return (
        <div
            className={styles.rulerThumb}
            style={{left: `${leftOffset}px`}}
        />
    );
};

RulerIndicator.propTypes = {
    currentTick: PropTypes.number.isRequired,
    timeTicks: PropTypes.arrayOf(PropTypes.number).isRequired,
    tickSize: PropTypes.number.isRequired
};

const Ruler = ({timeTicks, currentTick, tickSize, isGap}) => {
    const maxBars = timeTicks.length - 1;

    return (
        <div className={styles.rulerWrapper}>
            <div className={styles.rulerMainContainer}>
                <div className={styles.rulerTrackContainer}>
                    {timeTicks.map((tick, index) => {
                        if (index === timeTicks.length - 1) return null;
                        const nextTick = timeTicks[index + 1];

                        return isGap(tick, nextTick) ? (
                            <EmptyRulerBar key={index} startTick={tick} />
                        ) : (
                            <RulerBar
                                key={index}
                                barNumber={tick}
                                isLastBar={index === maxBars - 1}
                            />
                        );
                    })}
                </div>
                {currentTick !== undefined &&
                    (
                        <RulerIndicator
                            currentTick={currentTick}
                            timeTicks={timeTicks}
                            tickSize={tickSize}
                        />
                    )
                }
            </div>
        </div>
    );
};

Ruler.propTypes = {
    timeTicks: PropTypes.arrayOf(PropTypes.number).isRequired,
    currentTick: PropTypes.number,
    tickSize: PropTypes.number.isRequired,
    isGap: PropTypes.func.isRequired
};

export default Ruler;
