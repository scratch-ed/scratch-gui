import React from 'react';
import {shallow} from 'enzyme';
import {IntlProvider} from 'react-intl';
import {TimelineControls} from '../../src/containers/timeline-controls.jsx';
import {DebugTimelineControls} from '../../src/containers/debug-timeline-controls.jsx';

[TimelineControls, DebugTimelineControls].forEach(Controls => test(`${Controls.name} has titles and actions`, () => {
    const handleZoomIn = jest.fn();
    const handleZoomOut = jest.fn();
    const handleResetZoom = jest.fn();
    const handleLocate = jest.fn();
    const handleToggleMinimized = jest.fn();
    const callbacks = [handleZoomOut, handleZoomIn, handleResetZoom, handleLocate];
    if (Controls === DebugTimelineControls) callbacks.push(handleToggleMinimized);
    const intl = new IntlProvider({locale: 'en'}).getChildContext().intl;
    const timeline = shallow(
        <Controls
            intl={intl}
            minimized={false}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onResetZoom={handleResetZoom}
            onLocateActiveBullet={handleLocate}
            onToggleMinimized={handleToggleMinimized}
        />
    );
    const buttons = timeline.find('button');
    const labels = ['Zoom out', 'Zoom in', 'Reset zoom', 'Go to current marker'];
    if (Controls === DebugTimelineControls) labels.push('Minimize debug timeline');
    expect(buttons).toHaveLength(labels.length);
    labels.forEach((label, index) => {
        const button = buttons.at(index);
        expect(button.prop('title')).toBe(label);
        expect(button.prop('aria-label')).toBe(label);
        button.simulate('click');
        expect(callbacks[index]).toHaveBeenCalledTimes(1);
    });
}));
