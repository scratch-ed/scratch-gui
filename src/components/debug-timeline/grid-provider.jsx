import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import Grid from './grid.jsx';
import GridContext from './grid-context.js';

/**
 * Provides a grid context for the debug timeline.
 * @param {Object} props The component props.
 * @param {Array<number>} props.timeTicks The array of time ticks.
 * @param {Function} props.isGap Function to determine if a gap exists at a given timestamp.
 * @param {React.ReactNode} props.children The child components.
 * @returns {React.ReactElement} The grid provider component.
 */
const GridProvider = ({ timeTicks, isGap, children }) => {
    const grid = useMemo(() => {
        return (
            <Grid
                timeTicks={timeTicks}
                isGap={isGap}
            />
        );
    }, [timeTicks, isGap]);

    return (
        <GridContext.Provider value={grid}>
            {children}
        </GridContext.Provider>
    );
};

GridProvider.propTypes = {
    timeTicks: PropTypes.arrayOf(PropTypes.number).isRequired,
    isGap: PropTypes.func.isRequired,
    children: PropTypes.node.isRequired
};

export default GridProvider;
