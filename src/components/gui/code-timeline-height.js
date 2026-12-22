import {STAGE_DISPLAY_SIZES} from '../../lib/layout-constants';
import {getStageDimensions} from '../../lib/screen-utils';

/**
 * Estimate the space below a standard large stage.
 * @param {number} columnHeight Height of the stage column.
 * @param {number} wrapperHeight Height of the current stage wrapper.
 * @param {string} stageSize The current resolved stage size.
 * @returns {number} Initial timeline height in pixels.
 */
const getCodeTimelineHeight = (columnHeight, wrapperHeight, stageSize) => Math.max(
    0,
    columnHeight - wrapperHeight -
        (getStageDimensions(STAGE_DISPLAY_SIZES.large, false).height - getStageDimensions(stageSize, false).height)
);

export default getCodeTimelineHeight;
