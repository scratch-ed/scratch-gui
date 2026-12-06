import React from 'react';
import ReactDOM from 'react-dom';
import {act} from 'react-dom/test-utils';
import useCodeTimeline from '../../src/components/gui/use-code-timeline';
import {STAGE_SIZE_MODES} from '../../src/lib/layout-constants';
import {TimeSliderMode} from '../../src/reducers/time-slider';

/**
 * Expose the hook's measured state for lifecycle tests.
 * @param {object} props Hook options.
 * @returns {React.ReactNode} Measured state.
 */
const Harness = props => {
    const result = useCodeTimeline(props);
    return (
        <div
            data-height={result.height}
            data-visible={String(result.visible)}
        />
    );
};

test('captures height per debug activation and only shows the panel on the Code tab', () => {
    const host = document.createElement('div');
    const stage = {getBoundingClientRect: () => ({height: 404})};
    const column = {firstElementChild: stage, getBoundingClientRect: () => ({height: 800})};
    const props = {
        timeSliderMode: TimeSliderMode.DEBUG,
        blocksTabVisible: true,
        isFullScreen: false,
        isPlayerOnly: false,
        stageSizeMode: STAGE_SIZE_MODES.large,
        stageColumnRef: {current: column}
    };
    const render = overrides => act(() => {
        ReactDOM.render(
            <Harness
                {...props}
                {...overrides}
            />, host
        );
    });
    render({});
    expect(host.firstChild.getAttribute('data-visible')).toBe('true');
    const originalHeight = host.firstChild.getAttribute('data-height');
    column.getBoundingClientRect = () => ({height: 900});
    render({blocksTabVisible: false});
    expect(host.firstChild.getAttribute('data-visible')).toBe('false');
    render({});
    expect(host.firstChild.getAttribute('data-height')).toBe(originalHeight);
    render({timeSliderMode: TimeSliderMode.OFF});
    render({});
    expect(Number(host.firstChild.getAttribute('data-height'))).toBe(Number(originalHeight) + 100);
    render({isFullScreen: true});
    expect(host.firstChild.getAttribute('data-visible')).toBe('false');
    act(() => {
        ReactDOM.unmountComponentAtNode(host);
    });
});
