/**
 * Reserve space for the timeline in one Blockly workspace while keeping the
 * flyout's own layout at full height.
 * @param {object} workspace Blockly workspace to adapt.
 * @param {Function} getPanelRect Returns the panel rectangle, or null.
 * @returns {void} Installs wrappers scoped to this workspace.
 */
const reserveTimelineSpace = (workspace, getPanelRect) => {
    const getMetrics = workspace.getMetrics;
    const flyout = workspace.getFlyout();
    const positionFlyout = flyout.position;
    const isInsideBlocksArea = workspace.isInsideBlocksArea;
    let positioningFlyout = false;

    // Override workspace.getMetrics to reserve space for the timeline panel.
    workspace.getMetrics = function (...args) {
        const panel = getPanelRect();
        if (!panel || positioningFlyout) return getMetrics.apply(this, args);
        const svg = this.getParentSvg();
        const height = svg.cachedHeight_;
        svg.cachedHeight_ = Math.max(0, height - panel.height);
        try {
            return getMetrics.apply(this, args);
        } finally {
            svg.cachedHeight_ = height;
        }
    };

    // Override flyout.position to track when the flyout is being positioned.
    flyout.position = function (...args) {
        positioningFlyout = true;
        try {
            return positionFlyout.apply(this, args);
        } finally {
            positioningFlyout = false;
        }
    };

    // Override workspace.isInsideBlocksArea to exclude the timeline panel area.
    workspace.isInsideBlocksArea = function (event) {
        const panel = getPanelRect();
        if (panel && event.clientX >= panel.left && event.clientX < panel.right &&
            event.clientY >= panel.top && event.clientY < panel.bottom) return false;
        return isInsideBlocksArea.call(this, event);
    };
};

export default reserveTimelineSpace;
