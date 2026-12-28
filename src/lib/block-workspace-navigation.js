import log from './log';

/**
 * Scroll the visible code workspace to a block in the editing target.
 * @param {string} blockId The block to locate.
 * @param {string} editingTarget The target containing the block.
 * @param {object} vm The current VM.
 * @param {boolean} useCatBlocks Whether the editor uses cat blocks.
 * @returns {boolean} Whether the workspace was scrolled to the block.
 */
const centerWorkspaceBlock = (blockId, editingTarget, vm, useCatBlocks) => {
    if (!blockId) return false;
    if (!vm.editingTarget || vm.editingTarget.id !== editingTarget) {
        log.warn('Cannot locate block: the editing target has changed.', blockId);
        return false;
    }

    const Blockly = useCatBlocks ? require('cat-blocks') : require('scratch-blocks');
    const workspace = Blockly.getMainWorkspace();
    if (!workspace || !workspace.rendered || !workspace.isVisible() || !workspace.scrollbar) {
        log.warn('Cannot locate block: the code workspace is unavailable.', blockId);
        return false;
    }
    const block = workspace.getBlockById(blockId);
    if (!block) {
        log.warn('Cannot locate block in the code workspace:', blockId);
        return false;
    }
    const metrics = workspace.getMetrics();
    if (!metrics || metrics.viewWidth <= 0 || metrics.viewHeight <= 0) {
        log.warn('Cannot locate block: the code workspace has no visible area.', blockId);
        return false;
    }

    // Unlike getHeightWidth(), these dimensions exclude blocks following this one.
    const position = block.getRelativeToSurfaceXY();
    const scale = workspace.scale;
    const flyout = workspace.getFlyout();
    const flyoutWidth = flyout && flyout.isVisible() ? Math.min(metrics.flyoutWidth, metrics.viewWidth) : 0;
    const visibleWidth = metrics.viewWidth - flyoutWidth;
    if (visibleWidth <= 0) {
        log.warn('Cannot locate block: the flyout covers the code workspace.', blockId);
        return false;
    }
    const direction = workspace.RTL ? -1 : 1;
    const blockX = (position.x * scale) + (direction * Math.min(block.width * scale, visibleWidth) / 2);
    const blockY = (position.y * scale) + (Math.min(block.height * scale, metrics.viewHeight) / 2);
    const viewCenterX = (metrics.viewWidth + (direction * flyoutWidth)) / 2;
    workspace.scrollbar.set(
        blockX - metrics.contentLeft - viewCenterX,
        blockY - metrics.contentTop - (metrics.viewHeight / 2)
    );
    return true;
};

export default centerWorkspaceBlock;
