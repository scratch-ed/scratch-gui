import reserveTimelineSpace from '../../src/lib/code-timeline-workspace';

test('reserves the panel for workspace metrics while the flyout remains full height', () => {
    const svg = {cachedHeight_: 600};
    let panel = {left: 300, right: 800, top: 400, bottom: 600, height: 200};
    let flyoutHeight;
    const flyout = {};
    const workspace = {
        getParentSvg: () => svg,
        getMetrics: () => ({viewHeight: svg.cachedHeight_}),
        isInsideBlocksArea: () => true,
        getFlyout: () => flyout
    };
    flyout.position = () => {
        flyoutHeight = workspace.getMetrics().viewHeight;
    };
    reserveTimelineSpace(workspace, () => panel);
    expect(workspace.getMetrics().viewHeight).toBe(400);
    expect(svg.cachedHeight_).toBe(600);
    flyout.position();
    expect(flyoutHeight).toBe(600);
    expect(workspace.isInsideBlocksArea({clientX: 400, clientY: 500})).toBe(false);
    expect(workspace.isInsideBlocksArea({clientX: 200, clientY: 500})).toBe(true);
    panel = {left: 0, right: 500, top: 400, bottom: 600, height: 200};
    expect(workspace.isInsideBlocksArea({clientX: 400, clientY: 500})).toBe(false);
    expect(workspace.isInsideBlocksArea({clientX: 600, clientY: 500})).toBe(true);
    panel = null;
    expect(workspace.getMetrics().viewHeight).toBe(600);
    expect(workspace.isInsideBlocksArea({clientX: 400, clientY: 500})).toBe(true);
});

test('restores the SVG height if Blockly metrics throws', () => {
    const svg = {cachedHeight_: 600};
    const workspace = {
        getParentSvg: () => svg,
        getMetrics: () => {
            throw new Error('metrics failed');
        },
        getFlyout: () => ({position: () => {}}),
        isInsideBlocksArea: () => true
    };
    reserveTimelineSpace(workspace, () => ({height: 200}));
    expect(() => workspace.getMetrics()).toThrow('metrics failed');
    expect(svg.cachedHeight_).toBe(600);
});
