import {addLocaleData} from 'react-intl';

import {localeData, isRtl} from 'scratch-l10n';
import editorMessages from 'scratch-l10n/locales/editor-msgs';

addLocaleData(localeData);

const UPDATE_LOCALES = 'scratch-gui/locales/UPDATE_LOCALES';
const SELECT_LOCALE = 'scratch-gui/locales/SELECT_LOCALE';

const dutchDebuggerMessages = {
    'debugger.categoryName': 'Debugger',
    'debugger.break': 'pauzeer',
    'debugger.breakConditional': 'pauzeer als [CONDITION]',
    'debugger.waitUntilConditionalAndBreak': 'wacht tot [CONDITION] en pauzeer',
    'debugger.debuggerEnabled': 'debugger is ingeschakeld?',
    'gui.controls.debug': 'Debugmodus',
    'gui.controls.test': 'Testen',
    'gui.controls.heatmap': 'Warmtekaart tonen of verbergen',
    'gui.controls.resume': 'Hervatten',
    'gui.controls.pause': 'Pauzeren',
    'gui.controls.step': 'Stap vooruit',
    'gui.controls.stepBack': 'Stap terug',
    'gui.controls.removeFuture': 'Verwijder het toekomstige deel van de opname',
    'gui.inspect.graphs': 'Grafieken',
    'gui.inspect.broadcast': 'Signaal',
    'gui.inspect.broadcastEmpty': 'Druk op {icon} in de tijdlijn om het signaal te bekijken',
    'gui.heatmap.toggle': 'Warmtekaart tonen of verbergen',
    'gui.gui.timelineTab': 'Tijdlijn',
    'gui.timeline.zoomOut': 'Uitzoomen',
    'gui.timeline.zoomIn': 'Inzoomen',
    'gui.timeline.zoomReset': 'Zoom herstellen',
    'gui.timeline.locate': 'Ga naar de huidige tijdlijnmarkering',
    'gui.debugTimeline.minimize': 'Debugtijdlijn minimaliseren',
    'gui.debugTimeline.maximize': 'Debugtijdlijn uitvouwen',
    'gui.debugTimeline.scriptRestarted': 'Script onderbroken en opnieuw gestart',
    'gui.debugTimeline.scriptRestartedGreenFlag': 'Script onderbroken en opnieuw gestart door de groene vlag',
    'gui.debugTimeline.scriptStoppedGreenFlag': 'Script gestopt door de groene vlag'
};

/**
 * Supply Blink's Dutch messages without overriding translations from the caller.
 * @param {object} messagesByLocale The available locale message maps.
 * @returns {object} The locale maps with Dutch debugger fallbacks.
 */
const withDutchDebuggerMessages = messagesByLocale => (
    messagesByLocale.nl ? Object.assign({}, messagesByLocale, {
        nl: Object.assign({}, dutchDebuggerMessages, messagesByLocale.nl)
    }) : messagesByLocale
);

const initialMessagesByLocale = withDutchDebuggerMessages(editorMessages);

const initialState = {
    isRtl: false,
    locale: 'en',
    messagesByLocale: initialMessagesByLocale,
    messages: initialMessagesByLocale.en
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
    case SELECT_LOCALE:
        return Object.assign({}, state, {
            isRtl: isRtl(action.locale),
            locale: action.locale,
            messagesByLocale: state.messagesByLocale,
            messages: state.messagesByLocale[action.locale]
        });
    case UPDATE_LOCALES: {
        const messagesByLocale = withDutchDebuggerMessages(action.messagesByLocale);
        return Object.assign({}, state, {
            isRtl: state.isRtl,
            locale: state.locale,
            messagesByLocale: messagesByLocale,
            messages: messagesByLocale[state.locale]
        });
    }
    default:
        return state;
    }
};

const selectLocale = function (locale) {
    return {
        type: SELECT_LOCALE,
        locale: locale
    };
};

const setLocales = function (localesMessages) {
    return {
        type: UPDATE_LOCALES,
        messagesByLocale: localesMessages
    };
};
const initLocale = function (currentState, locale) {
    if (currentState.messagesByLocale.hasOwnProperty(locale)) {
        return Object.assign(
            {},
            currentState,
            {
                isRtl: isRtl(locale),
                locale: locale,
                messagesByLocale: currentState.messagesByLocale,
                messages: currentState.messagesByLocale[locale]
            }
        );
    }
    // don't change locale if it's not in the current messages
    return currentState;
};
export {
    reducer as default,
    initialState as localesInitialState,
    initLocale,
    selectLocale,
    setLocales
};
