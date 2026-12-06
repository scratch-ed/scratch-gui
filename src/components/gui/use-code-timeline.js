import {useLayoutEffect, useState} from 'react';
import layout from '../../lib/layout-constants';
import {resolveStageSize} from '../../lib/screen-utils';
import {TimeSliderMode} from '../../reducers/time-slider';
import getCodeTimelineHeight from './code-timeline-height';

/**
 * Keep the panel height in sync with the stage column while debugging.
 * @param {object} options Debug mode, editor visibility and stage geometry.
 * @returns {object} Panel visibility and calculated height.
 */
const useCodeTimeline = ({
    timeSliderMode, blocksTabVisible, isFullScreen, isPlayerOnly, stageSizeMode, stageColumnRef
}) => {
    const [height, setHeight] = useState(null);
    useLayoutEffect(() => {
        if (timeSliderMode !== TimeSliderMode.DEBUG) {
            setHeight(null);
            return;
        }
        const column = stageColumnRef.current;
        // Skip measurement if in full screen or player only mode, or if the column is not ready.
        if (isFullScreen || isPlayerOnly || !column || !column.firstElementChild) return;

        /** Measure the stage column and wrapper heights to determine the code timeline height. */
        const measure = () => {
            const columnHeight = column.getBoundingClientRect().height;
            const wrapperHeight = column.firstElementChild.getBoundingClientRect().height;
            if (!columnHeight || !wrapperHeight) return;
            const stageSize = resolveStageSize(stageSizeMode, window.innerWidth >= layout.fullSizeMinWidth);
            setHeight(Math.max(64, getCodeTimelineHeight(columnHeight, wrapperHeight, stageSize)));
        };

        // Perform an initial measurement and set up listeners for future changes.
        measure();
        window.addEventListener('resize', measure);
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
        if (observer) {
            observer.observe(column);
            observer.observe(column.firstElementChild);
        }
        return () => {
            window.removeEventListener('resize', measure);
            if (observer) observer.disconnect();
        };
    }, [timeSliderMode, isFullScreen, isPlayerOnly, stageSizeMode, stageColumnRef]);
    return {
        height,
        visible: timeSliderMode === TimeSliderMode.DEBUG && blocksTabVisible &&
            !isFullScreen && !isPlayerOnly && height !== null
    };
};

export default useCodeTimeline;
