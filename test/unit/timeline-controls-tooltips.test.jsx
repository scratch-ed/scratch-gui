import React from 'react';
import {shallow} from 'enzyme';
import {IntlProvider} from 'react-intl';
import {TimelineControls} from '../../src/containers/timeline-controls.jsx';

[false, true].forEach(compact => test(`timeline controls have titles and actions (compact: ${compact})`, () => {
    const handleZoomIn = jest.fn();
    const handleZoomOut = jest.fn();
    const handleResetZoom = jest.fn();
    const handleLocate = jest.fn();
    const callbacks = [handleZoomIn, handleZoomOut, handleResetZoom, handleLocate];
    const intl = new IntlProvider({locale: 'en'}).getChildContext().intl;
    const timeline = shallow(
        <TimelineControls
            compact={compact}
            intl={intl}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onResetZoom={handleResetZoom}
            onLocateActiveBullet={handleLocate}
        />
    );
    const buttons = timeline.find('button');
    const labels = ['Zoom in', 'Zoom out', 'Reset zoom', 'Go to current marker'];
    expect(buttons).toHaveLength(labels.length);
    labels.forEach((label, index) => {
        const button = buttons.at(index);
        expect(button.prop('title')).toBe(label);
        expect(button.prop('aria-label')).toBe(label);
        button.simulate('click');
        expect(callbacks[index]).toHaveBeenCalledTimes(1);
    });
}));
