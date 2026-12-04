// js/features/whiteboard/index.js
/**
 * Public API for the Whiteboard feature.
 * All internal logic is split into modules under ./modules/
 */
import { render as renderUI, destroy as destroyUI, refresh as refreshUI } from './modules/ui.js';
import { onActivate, onDeactivate as deactivatePersistence } from './modules/persistence.js';
import { showOnboardingModal, hideOnboardingModal } from './modules/onboarding.js';
import {
    loadWhiteboardData,
    saveWhiteboardData,
    forceSync,
    addWhiteboardNote,
    uploadWhiteboardImage,
    toggleGridCombat,
    addGridToken,
    clearGridTokens,
    addSheet,
    renameSheet,
    duplicateSheet,
    deleteSheet,
    undo,
    redo,
    togglePlayerView,
    pinNoteToBoard,
    toggleTableMode
} from './modules/ui.js'; // ui re-exports these actions

// Leaving the board (the router calls onDeactivate, not destroy) must close
// its guide: it is fixed to the window and stayed over the next screen. Not
// marked seen, so it returns the next time the board opens.
function onDeactivate() {
    hideOnboardingModal(false);
    deactivatePersistence();
}

// Re-export everything the old index.js used to export
export {
    renderUI as render,
    destroyUI as destroy,
    onActivate,
    onDeactivate,
    refreshUI as refresh,
    showOnboardingModal,
    loadWhiteboardData,
    saveWhiteboardData,
    forceSync,
    addWhiteboardNote,
    uploadWhiteboardImage,
    toggleGridCombat,
    addGridToken,
    clearGridTokens,
    addSheet,
    renameSheet,
    duplicateSheet,
    deleteSheet,
    undo,
    redo,
    togglePlayerView,
    pinNoteToBoard,
    toggleTableMode
};

export default {
    render: renderUI,
    destroy: destroyUI,
    onActivate,
    onDeactivate,
    refresh: refreshUI,
    showOnboardingModal,
    loadWhiteboardData,
    saveWhiteboardData,
    forceSync,
    addWhiteboardNote,
    uploadWhiteboardImage,
    toggleGridCombat,
    addGridToken,
    clearGridTokens,
    addSheet,
    renameSheet,
    duplicateSheet,
    deleteSheet,
    undo,
    redo,
    togglePlayerView,
    pinNoteToBoard,
    toggleTableMode
};
