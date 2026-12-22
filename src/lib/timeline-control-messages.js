import {defineMessages} from 'react-intl';

export default defineMessages({
    zoomOut: {id: 'gui.timeline.zoomOut', defaultMessage: 'Zoom out', description: 'Zoom out on the timeline'},
    zoomIn: {id: 'gui.timeline.zoomIn', defaultMessage: 'Zoom in', description: 'Zoom in on the timeline'},
    zoomReset: {id: 'gui.timeline.zoomReset', defaultMessage: 'Reset zoom', description: 'Reset the timeline zoom'},
    locate: {
        id: 'gui.timeline.locate',
        defaultMessage: 'Go to current marker',
        description: 'Locate the current timeline marker'
    },
    minimize: {
        id: 'gui.debugTimeline.minimize',
        defaultMessage: 'Minimize debug timeline',
        description: 'Hide the debug timeline rows'
    },
    maximize: {
        id: 'gui.debugTimeline.maximize',
        defaultMessage: 'Expand debug timeline',
        description: 'Show the debug timeline rows'
    }
});