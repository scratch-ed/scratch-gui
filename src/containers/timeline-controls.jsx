import React from 'react';
import PropTypes from 'prop-types';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';
import {locateActiveBullet, zoomIn, zoomOut, zoomReset} from '../reducers/time-slider';
import styles from '../components/timeline/timeline.css';
import zoomInIcon from '../components/timeline/zoom-in.png';
import zoomOutIcon from '../components/timeline/zoom-out.png';
import zoomResetIcon from '../components/timeline/zoom-reset.png';
import locateIcon from '../components/timeline/targeting.png';

const messages = defineMessages({
    zoomOut: {id: 'gui.timeline.zoomOut', defaultMessage: 'Zoom out', description: 'Zoom out on the timeline'},
    zoomIn: {id: 'gui.timeline.zoomIn', defaultMessage: 'Zoom in', description: 'Zoom in on the timeline'},
    zoomReset: {id: 'gui.timeline.zoomReset', defaultMessage: 'Reset zoom', description: 'Reset the timeline zoom'},
    locate: {
        id: 'gui.timeline.locate',
        defaultMessage: 'Go to current marker',
        description: 'Locate the current timeline marker'
    }
});

/**
 * Render localized timeline navigation controls.
 * @param {object} props Layout, messages and action callbacks.
 * @returns {React.ReactNode} The navigation buttons.
 */
const TimelineControls = ({compact, intl, onZoomIn, onZoomOut, onResetZoom, onLocateActiveBullet}) => (
    <div className={compact ? styles.compactControls : ''}>
        {[
            [messages.zoomOut, zoomOutIcon, styles.zoomOutButton, onZoomOut],
            [messages.zoomIn, zoomInIcon, styles.zoomInButton, onZoomIn],
            [messages.zoomReset, zoomResetIcon, styles.zoomResetButton, onResetZoom],
            [messages.locate, locateIcon, styles.locateActiveButton, onLocateActiveBullet]
        ].map(([message, icon, position, handler]) => (
            <button
                key={message.id}
                aria-label={intl.formatMessage(message)}
                className={compact ? styles.compactButton : `${styles.floatButton} ${position}`}
                title={intl.formatMessage(message)}
                type="button"
                onClick={handler}
            >
                <img
                    alt=""
                    draggable={false}
                    src={icon}
                />
            </button>
        ))}
    </div>
);

TimelineControls.propTypes = {
    compact: PropTypes.bool,
    intl: intlShape.isRequired,
    onZoomIn: PropTypes.func.isRequired,
    onZoomOut: PropTypes.func.isRequired,
    onResetZoom: PropTypes.func.isRequired,
    onLocateActiveBullet: PropTypes.func.isRequired
};

const mapDispatchToProps = dispatch => ({
    onZoomIn: () => dispatch(zoomIn()),
    onZoomOut: () => dispatch(zoomOut()),
    onResetZoom: () => dispatch(zoomReset()),
    onLocateActiveBullet: () => dispatch(locateActiveBullet())
});

export {TimelineControls};
export default injectIntl(connect(null, mapDispatchToProps)(TimelineControls));
