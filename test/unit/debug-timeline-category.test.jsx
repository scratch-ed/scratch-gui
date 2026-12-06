import React from 'react';
import {shallow} from 'enzyme';
import Category from '../../src/components/debug-timeline/category.jsx';
import Row from '../../src/components/debug-timeline/row.jsx';
import ActiveBarRow from '../../src/components/debug-timeline/active-bar-row.jsx';
import Ruler from '../../src/components/debug-timeline/ruler.jsx';
import Grid from '../../src/components/debug-timeline/grid.jsx';

jest.mock('../../src/components/debug-timeline/constants.ts', () => ({
    EVENT_TYPES: {BROADCAST: 7},
    EVENT_INFO: {event_whenkeypressed: {name: 'Key pressed', color: 'broadcast'}},
    BAR_WIDTH: 50,
    SUB_BAR_NUM: 4,
    TRACK_HEIGHT: 50
}));
jest.mock('../../src/components/debug-timeline/icon.jsx', () => 'Icon');
jest.mock('../../src/components/debug-timeline/event.jsx', () => 'Event');
jest.mock('../../src/components/debug-timeline/helpers.ts', () => ({
    getCompressedPlotPosition: timestamp => timestamp
}));

describe('debug timeline category labels', () => {
    test('keeps the complete broadcast category and message available on hover', () => {
        const category = {
            id: 7,
            name: 'Broadcast received',
            icon: 'icon',
            color: 'broadcast',
            options: {broadcastName: {value: 'A very long broadcast message'}}
        };
        const item = shallow(<Category categories={[category]} />)
            .children()
            .dive();
        const label = 'Broadcast received: A very long broadcast message';

        expect(item.findWhere(node => node.prop('title') === label)).toHaveLength(1);
        expect(item.find('span').text()).toBe(label);
    });

    test('keeps a non-broadcast category name available on hover', () => {
        const category = {
            id: 2,
            name: 'Key pressed',
            icon: 'icon',
            color: 'broadcast',
            options: {}
        };
        const item = shallow(<Category categories={[category]} />)
            .children()
            .dive();

        expect(item.findWhere(node => node.prop('title') === 'Key pressed')).toHaveLength(1);
        expect(item.find('span').text()).toBe('Key pressed');
    });

    test('keeps event rows, script rows, category labels and activity bars the same height', () => {
        const isGap = jest.fn(() => false);
        const onSelectBar = jest.fn();
        const category = {
            id: 2,
            name: 'Key pressed',
            icon: 'icon',
            color: 'broadcast',
            options: {}
        };
        const categoryItem = shallow(<Category categories={[category]} />)
            .children()
            .dive();
        const eventRow = shallow(<Row id="events"><span /></Row>);
        const scriptRow = shallow(<Row id="script"><span /></Row>);
        const activeBar = shallow(
            <ActiveBarRow
                broadcastsSent={[]}
                isGap={isGap}
                lastTimestamp={20}
                onSelectBar={onSelectBar}
                periods={[{
                    targetName: 'Sprite1',
                    topBlockName: 'event_whenkeypressed',
                    start: 10,
                    end: 20,
                    hasEnded: true,
                    waitPeriods: []
                }]}
                threadId="script"
                tickSize={10}
                timeTicks={[0, 10, 20]}
            />
        )
            .find('ActiveBarElement')
            .dive();

        expect(categoryItem.findWhere(node => node.prop('title') === 'Key pressed').prop('style').height).toBe('50px');
        expect(eventRow.prop('style').height).toBe('50px');
        expect(scriptRow.prop('style').height).toBe('50px');
        expect(activeBar.prop('style').height).toBe('50px');
        activeBar.findWhere(node => typeof node.prop('onClick') === 'function').simulate('click');
        expect(onSelectBar).toHaveBeenCalledWith(10, 20);
    });

    test('centers the compact ruler indicator on the selected time', () => {
        const isGap = jest.fn(() => false);
        const indicator = shallow(
            <Ruler
                currentTick={20}
                isGap={isGap}
                tickSize={10}
                timeTicks={[0, 10, 20]}
            />
        )
            .find('RulerIndicator')
            .dive();

        expect(indicator.prop('style').left).toBe('15px');
    });

    test('uses the same width for ruler and grid sections, including gaps', () => {
        const isGap = jest.fn((start, end) => end - start > 100);
        const timeTicks = [0, 100, 400];
        const ruler = shallow(
            <Ruler
                isGap={isGap}
                tickSize={100}
                timeTicks={timeTicks}
            />
        );
        const grid = shallow(
            <Grid
                isGap={isGap}
                tickSize={100}
                timeTicks={timeTicks}
            />
        );
        const normalBar = ruler.find('RulerBar').dive();
        const gapBar = ruler.find('EmptyRulerBar').dive();

        expect(normalBar.prop('style').width).toBe('50px');
        expect(gapBar.prop('style').width).toBe('50px');
        expect(grid.findWhere(node => node.prop('style') && node.prop('style').width === '50px')).toHaveLength(2);
    });

    test('uses the same proportional widths for ruler and grid subdivisions', () => {
        const isGap = jest.fn(() => false);
        const ticks = [0, 100, 200];
        const ruler = shallow(
            <Ruler
                isGap={isGap}
                tickSize={100}
                timeTicks={ticks}
            />
        );
        const grid = shallow(
            <Grid
                isGap={isGap}
                tickSize={100}
                timeTicks={ticks}
            />
        );
        const rulerBar = ruler.find('RulerBar').at(0)
            .dive();
        const rulerSubbars = rulerBar.find('RulerSubBar');
        const gridItems = grid.find('GridItem');
        expect(rulerSubbars).toHaveLength(4);
        expect(gridItems).toHaveLength(8);
        rulerSubbars.forEach((subbar, index) => {
            const rulerWidth = subbar.dive().prop('style').flexBasis;
            const gridWidth = gridItems.at(index).dive()
                .prop('style').flexBasis;
            expect(rulerWidth).toBe('25%');
            expect(gridWidth).toBe(rulerWidth);
        });
    });
});
