import React from 'react';
import PropTypes from 'prop-types';
import styles from './debug-timeline.css';
import GridContext from './grid-context.js';
import {TRACK_HEIGHT} from './constants.ts';

const Row = ({
    id,
    children
}) => {
    const grid = React.useContext(GridContext);

    return (
        <div
            key={`track-container-${id}`}
            className={styles.trackContainer}
            style={{height: `${TRACK_HEIGHT}px`}}
        >
            {grid}
            {children}
        </div>
    );
};

Row.propTypes = {
    id: PropTypes.string.isRequired,
    children: PropTypes.node.isRequired
};

export default Row;
