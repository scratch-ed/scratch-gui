/**
 * Reserve space for the timeline in one Blockly workspace and its flyout.
 * @param {object} workspace Blockly workspace to adapt.
 * @param {Function} getPanelRect Returns the panel rectangle, or null.
 * @returns {void} Installs wrappers scoped to this workspace.
 */
const reserveTimelineSpace = (workspace, getPanelRect) => {
    const getMetrics = workspace.getMetrics;
    const isInsideBlocksArea = workspace.isInsideBlocksArea;

    // Both the workspace and flyout use these metrics when positioning themselves.
    workspace.getMetrics = function (...args) {
        const panel = getPanelRect();
        if (!panel) return getMetrics.apply(this, args);
        const svg = this.getParentSvg();
        const height = svg.cachedHeight_;
        svg.cachedHeight_ = Math.max(0, height - panel.height);
        try {
            return getMetrics.apply(this, args);
        } finally {
            svg.cachedHeight_ = height;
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
