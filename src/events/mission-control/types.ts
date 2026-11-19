import { Component, WorkspaceLeaf, WorkspaceParent } from "obsidian";
import { create } from "zustand";
import { Identifier } from "src/models/VTWorkspace";

// Vertical Tabs X: shared types and constants of the Mission Control switcher.
export type SwitcherMode = "hold" | "overview";
export type HeldModifier = "Control" | "Alt" | "Meta";

export const HOLD_DELAY_MS = 150;
export const EXIT_ANIMATION_MS = 135;
export const CARDS_PER_FRAME = 2;
export const ROOT_HAS_OVERLAY_CLASS = "vt-has-unified-mc";
export const BODY_OVERVIEW_OPEN_CLASS = "vt-mc-overview-open";
export const OVERLAY_CLASS = "vt-unified-mc-overlay";
export const GROUP_COLLAPSED_CLASS = "is-collapsed";
export const ALL_TABS_FOLDED_KEY = "vertical-tabs-x:all-tabs-folded";
export const SWITCHER_SELECTED_CLASS = "vt-mc-switcher-selected";
export const PARENT_SELECTED_CLASS = "is-selected-parent";
export const SUBGROUP_SELECTED_CLASS = "is-selected-subgroup";

export const unifiedMissionControlStore = create<{ isOpen: boolean }>(() => ({
	isOpen: false,
}));

export interface SwitcherPaneEntry {
	pane: WorkspaceParent;
	paneIds: Identifier[];
	subGroupId: Identifier;
	space: Identifier;
	title: string;
	color?: string;
	leaves: WorkspaceLeaf[];
}

export interface SwitcherGroupEntry {
	space: Identifier;
	title: string;
	color?: string;
	panes: SwitcherPaneEntry[];
}

export interface SwitcherItem {
	groupIdx: number;
	paneIdx: number;
	leaf: WorkspaceLeaf;
	pane: WorkspaceParent;
	space: Identifier;
	cardEl: HTMLElement | null;
}

export interface PaneDomRefs {
	pane: WorkspaceParent;
	groupIdx: number;
	subgroupHeaderEl: HTMLElement | null;
}

export interface GroupDomRefs {
	space: Identifier;
	groupEl: HTMLElement;
	parentHeaderEl: HTMLElement;
	foldBtnEl: HTMLElement;
}

export interface SwitcherSession {
	triggerMode: SwitcherMode;
	groups: SwitcherGroupEntry[];
	items: SwitcherItem[];
	allPanes: SwitcherPaneEntry[];
	mruOrder: number[];
	mruCursor: number;
	collapsedSpaces: Set<Identifier>;
	selectedItemIdx: number;
	initialLeaf: WorkspaceLeaf | null;
	modifier: HeldModifier | null;
	overlayOpen: boolean;
	holdTimer: number | null;
	overlayEl: HTMLElement | null;
	renderComponent: Component | null;
	previewObserver: IntersectionObserver | null;
	previewRafId: number | null;
	groupDomRefs: GroupDomRefs[];
	paneDomRefs: PaneDomRefs[];
	detachListeners: (() => void) | null;
	disposed: boolean;
}

export interface SwitcherController {
	trigger: (mode: SwitcherMode, commandId?: string) => void;
	toggleOverview: () => void;
}
