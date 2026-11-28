import React, { useEffect, useState } from 'react';

import Box from '../components/box/box.jsx';
import Timeline from '../components/timeline/timeline.jsx';
import TimelineControls from './timeline-controls.jsx';

import styles from '../components/test-results/test-results.css';
import timelineStyles from '../components/timeline/timeline.css';
import {connect} from "react-redux";
import PropTypes from 'prop-types';
import {TimeSliderMode} from "../reducers/time-slider";
import DebugTimeline from "../components/debug-timeline/debug-timeline.jsx";

/**
 * Render the timeline, its mode controls and navigation actions.
 * @param {object} props Timeline state, localized messages and action callbacks.
 * @returns {React.ReactNode} The timeline tab.
 */
const TimelineTab = ({
    onBroadcastClick, onLinechartToggle, timeSliderMode, isTimelineSplit
}) => {
    const [debugMode, setDebugMode] = useState(false);
    const [showLinechart, setShowLinechart] = useState(false);


    const toggleDebugMode = () => {
        setDebugMode(!debugMode);
        setShowLinechart(false);
    };

    const toggleLinechart = () => {
        if (!showLinechart) {
            setShowLinechart(true);

            if (onLinechartToggle) {
                onLinechartToggle(true);
            }
        }
    };

    useEffect(() => {
        if (!isTimelineSplit) {
            setShowLinechart(false);
        }
    }, [isTimelineSplit]);

    return (
        <Box className={styles.wrapper}>
            {
                timeSliderMode === TimeSliderMode.DEBUG && (
                    <div className={timelineStyles.debugControls}>
                        <div className={timelineStyles.debugButtons}>
                            <button
                                className={timelineStyles.mode}
                                style={{
                                    backgroundColor: debugMode ? "#f4f3f1" : "#4CAF50",
                                    color: debugMode ? "black" : "white",
                                }}
                                onClick={toggleDebugMode}
                            >
                                Standard Mode
                            </button>
                            <button
                                className={timelineStyles.mode}
                                style={{
                                    backgroundColor: debugMode ? "#4CAF50" : "#f4f3f1",
                                    color: debugMode ? "white" : "black",
                                }}
                                onClick={toggleDebugMode}
                            >
                                Debug Mode
                            </button>
                        </div>
                        <button
                            className={`${timelineStyles.mode} ${timelineStyles.chartButton}`}
                            style={{
                                backgroundColor: showLinechart ? "#cccccc" : "#f4f3f1",
                                color: showLinechart ? "#666666" : "black",
                                cursor: showLinechart ? "not-allowed" : "pointer",
                            }}
                            onClick={toggleLinechart}
                            disabled={showLinechart}
                        >
                            More Properties
                        </button>
                    </div>
                )
            }
            {timeSliderMode === TimeSliderMode.DEBUG && debugMode ?
                <DebugTimeline onBroadcastClick={onBroadcastClick} /> :
                <Timeline onBroadcastClick={onBroadcastClick} />
            }
            <TimelineControls />
        </Box>
    );
};

TimelineTab.propTypes = {
    onBroadcastClick: PropTypes.func,
    onLinechartToggle: PropTypes.func,
    timeSliderMode: PropTypes.string.isRequired,
    isTimelineSplit: PropTypes.bool
};

const mapStateToProps = state => ({
    timeSliderMode: state.scratchGui.timeSlider.timeSliderMode
});

export {TimelineTab};
export default connect(mapStateToProps)(TimelineTab);
