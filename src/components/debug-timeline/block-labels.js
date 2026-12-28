import log from '../../lib/log';

/**
 * Read the visible fields and value inputs of one Scratch block.
 * @param {object} block A headless Scratch Blocks block.
 * @param {object} Blockly The matching Scratch Blocks implementation.
 * @param {boolean} wrapFields Whether editable fields should be marked as inputs.
 * @returns {string} The displayed block text without statement branches.
 */
const getBlockText = (block, Blockly, wrapFields = true) => {
    const parts = [];
    block.inputList.forEach(input => {
        input.fieldRow.forEach(field => {
            const text = field.getText();
            // Skip fields that are images with a placeholder text '*'
            if (Blockly.FieldImage && field instanceof Blockly.FieldImage && text === '*') return;
            if (text) {
                parts.push(wrapFields && field.name && field.EDITABLE ? `{${text}}` : text);
            }
        });
        if (input.type === Blockly.INPUT_VALUE && input.connection) {
            const child = input.connection.targetBlock();
            parts.push(`{${child ? getBlockText(child, Blockly, false) : '?'}}`);
        }
    });
    return parts.join(' ').replace(/\s+/g, ' ').trim();
};

/**
 * Resolve observed blocks using localized Scratch Blocks definitions.
 * @param {object} target The selected VM target.
 * @param {Array<string>} blockIds Unique observed block IDs.
 * @param {string} locale The GUI language.
 * @param {boolean} useCatBlocks Whether the editor uses cat blocks.
 * @param {Map} cache Previously resolved labels for this target and locale.
 * @returns {Map<string, string>} Localized block labels keyed by ID.
 */
const getBlockLabels = (target, blockIds, locale, useCatBlocks, cache) => {
    const labels = new Map();
    if (!target || !target.blocks || !blockIds.length) return labels;

    const Blockly = useCatBlocks ? require('cat-blocks') : require('scratch-blocks');
    const oldLocale = Blockly.ScratchMsgs.currentLocale_;
    const oldMessages = Blockly.Msg;
    const oldMainWorkspace = Blockly.mainWorkspace;
    let workspace;
    Blockly.Events.disable();
    try {
        Blockly.ScratchMsgs.setLocale(Blockly.ScratchMsgs.locales[locale] ? locale : 'en');
        workspace = new Blockly.Workspace({pathToMedia: ''});
        // Some Scratch block definitions read media paths from the main workspace.
        if (!oldMainWorkspace) Blockly.mainWorkspace = workspace;
        blockIds.forEach(id => {
            try {
                const xml = target.blocks.blockToXML(id, target.comments);
                if (!xml) return;
                // Check if the block label is already cached for this XML.
                const cached = cache.get(id);
                if (cached && cached.xml === xml) {
                    labels.set(id, cached.text);
                    return;
                }
                // Convert the block XML to a DOM element for manipulation.
                const dom = Blockly.Xml.textToDom(`<xml>${xml}</xml>`);
                Array.from(dom.querySelectorAll('next, statement, value[name^="SUBSTACK"]'))
                    .forEach(element => element.parentNode.removeChild(element));
                const block = Blockly.Xml.domToBlock(dom.firstElementChild, workspace);
                const text = getBlockText(block, Blockly);
                if (text) {
                    labels.set(id, text);
                    cache.set(id, {xml: xml, text: text});
                }
            } catch (error) {
                log.warn(`Failed to render timeline label for block ${id}:`, error);
            } finally {
                workspace.clear();
            }
        });
    } finally {
        try {
            if (workspace) workspace.dispose();
        } finally {
            Blockly.mainWorkspace = oldMainWorkspace;
            Blockly.Msg = oldMessages;
            Blockly.ScratchMsgs.currentLocale_ = oldLocale;
            Blockly.Events.enable();
        }
    }
    return labels;
};

export {getBlockLabels};
