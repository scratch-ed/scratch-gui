import React from 'react';
import PropTypes from 'prop-types';
import Box from '../components/box/box.jsx';
import Timeline from '../components/timeline/timeline.jsx';
import TimelineControls from './timeline-controls.jsx';

import styles from '../components/test-results/test-results.css';

/**
 * Render the standard timeline and its navigation controls.
 * @param {object} props Broadcast selection callback.
 * @returns {React.ReactNode} The standard timeline tab.
 */
const TimelineTab = ({onBroadcastClick}) => (
    <Box className={styles.wrapper}>
        <Timeline onBroadcastClick={onBroadcastClick} />
        <TimelineControls />
    </Box>
);

TimelineTab.propTypes = {
    onBroadcastClick: PropTypes.func
};

export {TimelineTab};
export default TimelineTab;
