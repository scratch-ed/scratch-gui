import React from 'react';
import PropTypes from 'prop-types';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';
import {locateDebugBullet, debugZoomIn, debugZoomOut, debugZoomReset} from '../reducers/time-slider';
import messages from '../lib/timeline-control-messages';
import styles from '../components/debug-timeline/debug-timeline.css';
import zoomInIcon from '../components/timeline/zoom-in.png';
import zoomOutIcon from '../components/timeline/zoom-out.png';
import zoomResetIcon from '../components/timeline/zoom-reset.png';
import locateIcon from '../components/timeline/targeting.png';



/**
 * Render the debug timeline's inline navigation controls.
 * @param {object} props Localized messages and debug action callbacks.
 * @returns {React.ReactNode} The debug timeline buttons.
 */
const DebugTimelineControls = ({
    intl, onZoomIn, onZoomOut, onResetZoom, onLocateActiveBullet, minimized, onToggleMinimized
}) => (
    <div className={styles.navigationControls}>
        {[
            [messages.zoomOut, zoomOutIcon, onZoomOut],
            [messages.zoomIn, zoomInIcon, onZoomIn],
            [messages.zoomReset, zoomResetIcon, onResetZoom],
            [messages.locate, locateIcon, onLocateActiveBullet]
        ].map(([message, icon, handler]) => (
            <button
                key={message.id}
                aria-label={intl.formatMessage(message)}
                className={styles.navigationButton}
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
        <button
            aria-controls="debug-timeline-details"
            aria-expanded={!minimized}
            aria-label={intl.formatMessage(minimized ? messages.maximize : messages.minimize)}
            className={styles.navigationButton}
            title={intl.formatMessage(minimized ? messages.maximize : messages.minimize)}
            type="button"
            onClick={onToggleMinimized}
        >
            <span
                aria-hidden="true"
                className={minimized ? styles.expandIcon : styles.minimizeIcon}
            />
        </button>
    </div>
);

DebugTimelineControls.propTypes = {
    intl: intlShape.isRequired,
    minimized: PropTypes.bool.isRequired,
    onToggleMinimized: PropTypes.func.isRequired,
    onZoomIn: PropTypes.func.isRequired,
    onZoomOut: PropTypes.func.isRequired,
    onResetZoom: PropTypes.func.isRequired,
    onLocateActiveBullet: PropTypes.func.isRequired
};

const mapDispatchToProps = dispatch => ({
    onZoomIn: () => dispatch(debugZoomIn()),
    onZoomOut: () => dispatch(debugZoomOut()),
    onResetZoom: () => dispatch(debugZoomReset()),
    onLocateActiveBullet: () => dispatch(locateDebugBullet())
});

export {DebugTimelineControls};
export default injectIntl(connect(null, mapDispatchToProps)(DebugTimelineControls));
