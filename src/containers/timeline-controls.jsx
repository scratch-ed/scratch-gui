import React from 'react';
import PropTypes from 'prop-types';
import {injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';
import {locateActiveBullet, zoomIn, zoomOut, zoomReset} from '../reducers/time-slider';
import messages from '../lib/timeline-control-messages';
import styles from '../components/timeline/timeline.css';
import zoomInIcon from '../components/timeline/zoom-in.png';
import zoomOutIcon from '../components/timeline/zoom-out.png';
import zoomResetIcon from '../components/timeline/zoom-reset.png';
import locateIcon from '../components/timeline/targeting.png';

/**
 * Render the standard timeline's floating navigation controls.
 * @param {object} props Localized messages and action callbacks.
 * @returns {React.ReactNode} The standard timeline buttons.
 */
const TimelineControls = ({intl, onZoomIn, onZoomOut, onResetZoom, onLocateActiveBullet}) => (
    <div>
        {[
            [messages.zoomOut, zoomOutIcon, styles.zoomOutButton, onZoomOut],
            [messages.zoomIn, zoomInIcon, styles.zoomInButton, onZoomIn],
            [messages.zoomReset, zoomResetIcon, styles.zoomResetButton, onResetZoom],
            [messages.locate, locateIcon, styles.locateActiveButton, onLocateActiveBullet]
        ].map(([message, icon, position, handler]) => (
            <button
                key={message.id}
                aria-label={intl.formatMessage(message)}
                className={`${styles.floatButton} ${position}`}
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
