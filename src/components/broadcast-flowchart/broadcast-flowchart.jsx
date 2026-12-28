import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';
import styles from './broadcast-flowchart.css';
import log from '../../lib/log';

let nextDiagramId = 0;

/**
 * Escape a label for Mermaid's quoted node syntax.
 * @param {string} text The label to display.
 * @returns {string} The escaped single-line label.
 */
const escapeLabel = text => String(text)
    .replace(/&/g, '#amp;')
    .replace(/"/g, '#quot;')
    .replace(/</g, '#lt;')
    .replace(/>/g, '#gt;')
    .replace(/[\r\n]/g, ' ');

const getBracketsElement = element => `["${escapeLabel(element)}"]`;

/**
 * Build receiver entries without collapsing different scripts on one target.
 * @param {Array<object>} targets Current editable targets.
 * @param {object} broadcastEvent The selected recorded broadcast.
 * @returns {Array<object>} Diagram entries with optional script identities.
 */
const getReceiverEntries = (targets, broadcastEvent) => {
    const receivers = broadcastEvent.data.receivers;
    // If there are no receivers, mark targets that reacted based on the broadcastEvent.sprites array.
    if (!Array.isArray(receivers)) {
        const reacted = new Set(broadcastEvent.sprites);
        return targets.map(target => ({
            ...target,
            reacted: reacted.has(target.name)
        })).sort((a, b) => a.name.localeCompare(b.name));
    }

    const names = new Map(targets.map(target => [target.targetId, target.name]));
    const counts = new Map();
    // Count the number of times each target appears as a receiver.
    receivers.forEach(receiver => counts.set(receiver.targetId, (counts.get(receiver.targetId) || 0) + 1));
    const positions = new Map();
    // Track the position of each receiver for targets with multiple scripts reacting.
    const entries = receivers.map(receiver => {
        const position = (positions.get(receiver.targetId) || 0) + 1;
        positions.set(receiver.targetId, position);
        const name = names.get(receiver.targetId) || receiver.name;
        return {
            ...receiver,
            name: counts.get(receiver.targetId) > 1 ? `${name} (${position})` : name,
            reacted: true
        };
    });
    const reactedTargets = new Set(receivers.map(receiver => receiver.targetId));
    targets.forEach(target => {
        if (!reactedTargets.has(target.targetId)) entries.push({...target, reacted: false});
    });
    return entries.sort((a, b) => a.name.localeCompare(b.name));
};

/**
 * Create the Mermaid diagram from recorded receiver entries.
 * @param {string} direction Mermaid layout direction.
 * @param {Array<object>} entries Reacting scripts and non-reacting targets.
 * @param {object} broadcastEvent The selected broadcast.
 * @returns {string} Mermaid source.
 */
const createFlowchartScript = (direction, entries, broadcastEvent) => {
    const arrowReact = '-->';
    const arrowCross = '--x';
    const broadcastId = 'Broadcast';
    const classReact = 'Aqua';
    const classCross = 'Rose';

    const classDefReact = `classDef ${classReact} stroke-width:1px, stroke-dasharray:none, stroke:#46EDC8, fill:#DEFFF8, color:#378E7A\n`;
    const classDefCross = `classDef ${classCross} stroke-width:1px, stroke-dasharray:none, stroke:#FF5978, fill:#FFDFE5, color:#8E2236\n`;

    const flowchartInit = `flowchart ${direction}\n`;
    const flowchartStart = `sender${getBracketsElement(broadcastEvent.data.source)}${arrowReact} ` +
        `${broadcastId}{"${escapeLabel(broadcastEvent.data.name.toLowerCase())}"}\n`;

    const flowchartConnections = [];
    const classes = [];

    entries.forEach((target, index) => {
        const id = `receiver${index}`;
        const arrow = target.reacted ? arrowReact : arrowCross;
        const className = target.reacted ? classReact : classCross;
        flowchartConnections.push(`${broadcastId} ${arrow} ${id}${getBracketsElement(target.name)}`);
        classes.push(`${id}:::${className}`);
    });

    return `${flowchartInit}${flowchartStart}${flowchartConnections.join('\n')}\n${classes.join('\n')}\n` +
        `${classDefReact}${classDefCross}`;
};

const BroadcastFlowchart = ({broadcastEvent, sprites, stage, onClose, onSelectReceiver, onSelectSender}) => {
    const allTargets = useMemo(() => [
        ...Object.values(sprites).map(sprite => ({targetId: sprite.id, name: sprite.name})),
        {targetId: stage.id, name: stage.name || 'Stage'}
    ], [sprites, stage]);
    const entries = useMemo(() => (broadcastEvent ? getReceiverEntries(allTargets, broadcastEvent) : []),
        [allTargets, broadcastEvent]);
    const mermaidRef = useRef(null);
    const containerRef = useRef(null);
    const [diagramId] = useState(() => `mermaid-diagram-${nextDiagramId++}`);

    const [position, setPosition] = useState({x: 0, y: 0});
    const [isDragging, setIsDragging] = useState(false);
    const [dragStart, setDragStart] = useState({x: 0, y: 0});

    const handleClose = () => {
        if (onClose) {
            onClose();
        }
    };

    const handleMouseDown = e => {
        // Ignore mouse down events on broadcast sender or receiver nodes to allow interaction with them.
        if (e.target.closest('[data-broadcast-receiver], [data-broadcast-sender]')) return;
        setIsDragging(true);
        setDragStart({
            x: e.clientX - position.x,
            y: e.clientY - position.y
        });
    };

    const handleMouseMove = e => {
        if (!isDragging) return;

        setPosition({
            x: e.clientX - dragStart.x,
            y: e.clientY - dragStart.y
        });
    };

    const handleMouseUp = () => {
        setIsDragging(false);
    };

    /**
     * Select a sender or receiver node from a pointer event.
     * @param {Event} event The React interaction event.
     * @returns {void} Navigates to the recorded script when available.
     */
    const handleNodeSelect = useCallback(event => {
        // Only proceed if the event is a click
        if (event.type === 'keydown') return;
        const node = event.target.closest('[data-broadcast-receiver], [data-broadcast-sender]');
        if (!node) return;
        const isSender = node.hasAttribute('data-broadcast-sender');
        const selection = isSender ? broadcastEvent.data :
            entries[Number(node.getAttribute('data-broadcast-receiver'))];
        const onSelect = isSender ? onSelectSender : onSelectReceiver;
        const blockId = selection && (isSender ? selection.topBlockIdSource : selection.blockId);
        if (!onSelect || !blockId) return;
        event.preventDefault();
        event.stopPropagation();
        onSelect(selection);
    }, [broadcastEvent, entries, onSelectReceiver, onSelectSender]);

    useEffect(() => {
        let active = true;
        if (window.mermaid && broadcastEvent) {
            const flowchartScript = createFlowchartScript('TB', entries, broadcastEvent);

            if (mermaidRef.current) {
                mermaidRef.current.innerHTML = '';

                const diagramDiv = document.createElement('div');
                diagramDiv.className = 'mermaid';
                diagramDiv.id = diagramId;
                diagramDiv.textContent = flowchartScript;
                mermaidRef.current.appendChild(diagramDiv);

                try {
                    window.mermaid.initialize({
                        startOnLoad: false,
                        theme: 'default',
                        securityLevel: 'loose',
                        flowchart: {
                            useMaxWidth: false,
                            htmlLabels: true,
                            padding: 5
                        }
                    });
                    window.mermaid.run({nodes: [diagramDiv]})
                        .then(() => {
                            // Mark selectable nodes for the delegated click handler.
                            if (!active) return;
                            diagramDiv.querySelectorAll('g.node').forEach(node => {
                                if (/^flowchart-sender-/.test(node.id) &&
                                    broadcastEvent.data.topBlockIdSource && onSelectSender) {
                                    node.setAttribute('data-broadcast-sender', 'true');
                                    node.style.cursor = 'pointer';
                                    return;
                                }
                                const match = /^flowchart-receiver(\d+)-/.exec(node.id);
                                if (!match) return;
                                const index = Number(match[1]);
                                const receiver = entries[index];
                                if (!receiver || !receiver.blockId || !onSelectReceiver) return;
                                node.setAttribute('data-broadcast-receiver', String(index));
                                node.setAttribute('tabindex', '0');
                                node.setAttribute('role', 'button');
                                node.setAttribute('aria-label', receiver.name);
                                node.style.cursor = 'pointer';
                            });
                        })
                        .catch(error => {
                            log.error('Error rendering Mermaid diagram:', error);
                        });
                } catch (error) {
                    log.error('Error rendering Mermaid diagram:', error);
                }
            }
        }
        return () => {
            active = false;
        };
    }, [broadcastEvent, entries, diagramId, onSelectReceiver, onSelectSender]);

    useEffect(() => {
        const handleGlobalMouseMove = e => handleMouseMove(e);
        const handleGlobalMouseUp = () => handleMouseUp();

        if (isDragging) {
            document.addEventListener('mousemove', handleGlobalMouseMove);
            document.addEventListener('mouseup', handleGlobalMouseUp);
        }

        return () => {
            document.removeEventListener('mousemove', handleGlobalMouseMove);
            document.removeEventListener('mouseup', handleGlobalMouseUp);
        };
    }, [isDragging, dragStart]);

    if (!broadcastEvent) {
        return (
            <div className={styles.container}>
                <div className={styles.placeholder}>
                    Select a broadcast event to view the flowchart
                </div>
            </div>
        );
    }

    return (
        <div className={styles.container}>
            <div className={styles.header}>
                <div className={styles.headerLeft}>
                    <h3 className={styles.title}>Broadcast visualisation from timestamp {broadcastEvent.timestamp}</h3>
                </div>
                <div className={styles.headerRight}>
                    <button onClick={handleClose} className={styles.closeButton}>×</button>
                </div>
            </div>
            <div
                className={`${styles.diagramContainer} ${isDragging ? styles.dragging : ''}`}
                ref={containerRef}
                onClick={handleNodeSelect}
                onKeyDown={handleNodeSelect}
                onMouseDown={handleMouseDown}
            >
                <div
                    className={`${styles.diagramWrapper} ${isDragging ? styles.dragging : ''}`}
                    ref={mermaidRef}
                    style={{
                        transform: `translate(${position.x}px, ${position.y}px)`,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                    }}
                />
            </div>
        </div>
    );
};

BroadcastFlowchart.propTypes = {
    broadcastEvent: PropTypes.shape({
        data: PropTypes.shape({
            name: PropTypes.string.isRequired,
            source: PropTypes.string.isRequired,
            topBlockIdSource: PropTypes.string,
            receivers: PropTypes.arrayOf(PropTypes.shape({
                targetId: PropTypes.string.isRequired,
                name: PropTypes.string.isRequired,
                blockId: PropTypes.string.isRequired
            }))
        }).isRequired,
        sprites: PropTypes.arrayOf(PropTypes.string).isRequired,
        timestamp: PropTypes.number.isRequired,
    }),
    // eslint-disable-next-line react/forbid-prop-types
    sprites: PropTypes.object,
    // eslint-disable-next-line react/forbid-prop-types
    stage: PropTypes.object,
    onClose: PropTypes.func,
    onSelectReceiver: PropTypes.func,
    onSelectSender: PropTypes.func
};

const mapStateToProps = state => ({
    sprites: state.scratchGui.targets.sprites,
    stage: state.scratchGui.targets.stage
});

export default connect(mapStateToProps)(BroadcastFlowchart);
