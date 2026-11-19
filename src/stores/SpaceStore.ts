import { App, WorkspaceLeaf, WorkspaceParent, WorkspaceSplit } from "obsidian";
import { create } from "zustand";
import { Identifier } from "src/models/VTWorkspace";
import { STORAGE_KEYS } from "src/constants/StorageKeys";
import { localStorageService } from "./LocalStorageService";
import { t } from "src/i18n";

/*
 * Vertical Tabs X: groups and sub-groups.
 *
 * A "space" is a top-level group. It owns one or more panes (Obsidian tab
 * groups), which the sidebar shows as its sub-groups. Only the active space
 * is shown in the editor area.
 *
 * Inside the active space, the active pane is always shown. A pane marked
 * "show as split" is shown together with every other pane marked that way;
 * a pane without the mark is shown alone.
 *
 * A pane created by a split joins the space it was created in and is marked
 * as a split, together with the pane it was split from. A pane created
 * through "New group" starts a space of its own.
 */

const STORAGE_KEY = "vertical-tabs-x:spaces";
const SUSPENDED_KEY = "vertical-tabs-x:suspended";
export const HIDDEN_CLASS = "vt-space-hidden";
const ROOT_EMPTY_CLASS = "vt-root-empty";
const PENDING_TIMEOUT = 2000;
export const NEW_SPACE = "new";
export const RECENT_FILES_SPACE = "space-recent-files";

export interface SpaceMeta {
	title?: string;
	/** A CSS colour. An empty string means "no colour". */
	color?: string;
}

export interface SuspendedTab {
	type: string;
	state: Record<string, unknown>;
	pinned?: boolean;
}

export interface SuspendedPane {
	oldPaneId: Identifier;
	space: Identifier;
	subGroup?: Identifier;
	split: boolean;
	paneColor?: string;
	groupTitle?: string;
	currentTab: number;
	tabs: SuspendedTab[];
}

export interface SuspendedState {
	activeSpace: Identifier | null;
	meta: Record<Identifier, SpaceMeta>;
	panes: SuspendedPane[];
}

interface PendingPane {
	space: Identifier;
	split: boolean;
	source?: Identifier;
}

export interface PersistedSpaces {
	paneToSpace: Record<Identifier, Identifier>;
	/** Maps split panes that belong together into the same sidebar sub-group ID. */
	paneSubGroup: Record<Identifier, Identifier>;
	meta: Record<Identifier, SpaceMeta>;
	/** Optional colour override for an individual sub-group (pane). */
	paneColors: Record<Identifier, string>;
	activeSpace: Identifier | null;
	/** Canonical display order of user parent groups (Recent files is always pinned first). */
	spaceOrder: Identifier[];
	/** Panes shown side by side with the other split panes of their space. */
	splitPanes: Record<Identifier, boolean>;
	/** The pane that was used last in each space. */
	activePane: Record<Identifier, Identifier>;
}

interface SpaceState extends PersistedSpaces {
	/** Where the next unknown pane goes. */
	pending: PendingPane | null;
}

const EMPTY: PersistedSpaces = {
	paneToSpace: {},
	paneSubGroup: {},
	meta: {},
	paneColors: {},
	activeSpace: null,
	spaceOrder: [],
	splitPanes: {},
	activePane: {},
};

export function getSubGroupId(
	state: Pick<PersistedSpaces, "paneSubGroup">,
	paneId: Identifier
): Identifier {
	return state.paneSubGroup[paneId] || paneId;
}

export const spaceStore = create<SpaceState>(() => ({
	...EMPTY,
	pending: null,
}));

let pendingTimer: number | null = null;
let isSuspendingOrRestoring = false;
let isEnforcingActiveLeaf = false;

export function setSpaceSyncSuspended(suspended: boolean) {
	isSuspendingOrRestoring = suspended;
}

function newSpaceID(): Identifier {
	const random = Math.random().toString(36).slice(2, 10);
	return `space-${Date.now().toString(36)}-${random}`;
}

/** A random, readable colour as a hex string. */
export function randomColor(): string {
	const hue = Math.floor(Math.random() * 360);
	const s = 0.65;
	const l = 0.55;
	const a = s * Math.min(l, 1 - l);
	const channel = (n: number) => {
		const k = (n + hue / 30) % 12;
		const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(value * 255)
			.toString(16)
			.padStart(2, "0");
	};
	return `#${channel(0)}${channel(8)}${channel(4)}`;
}

function persist() {
	const {
		paneToSpace,
		paneSubGroup,
		meta,
		paneColors,
		activeSpace,
		spaceOrder,
		splitPanes,
		activePane,
	} = spaceStore.getState();
	const data: PersistedSpaces = {
		paneToSpace,
		paneSubGroup,
		meta,
		paneColors,
		activeSpace,
		spaceOrder,
		splitPanes,
		activePane,
	};
	try {
		localStorageService.save(STORAGE_KEY, data);
	} catch (e) {
		console.error(e);
	}
}

/** Vertical Tabs X: the group state as stored, for syncing between devices. */
export function getPersistedSpaces(): PersistedSpaces {
	const s = spaceStore.getState();
	return {
		paneToSpace: s.paneToSpace,
		paneSubGroup: s.paneSubGroup,
		meta: s.meta,
		paneColors: s.paneColors,
		activeSpace: s.activeSpace,
		spaceOrder: s.spaceOrder,
		splitPanes: s.splitPanes,
		activePane: s.activePane,
	};
}

/** Replace the whole group state (used when another device's groups are applied). */
export function replacePersistedSpaces(data: Partial<PersistedSpaces>) {
	spaceStore.setState({
		paneToSpace: data.paneToSpace ?? {},
		paneSubGroup: data.paneSubGroup ?? {},
		meta: data.meta ?? {},
		paneColors: data.paneColors ?? {},
		activeSpace: data.activeSpace ?? null,
		spaceOrder: Array.isArray(data.spaceOrder) ? data.spaceOrder : [],
		splitPanes: data.splitPanes ?? {},
		activePane: data.activePane ?? {},
		pending: null,
	});
	persist();
}

export function hydrateSpaceStore() {
	type Saved = Partial<PersistedSpaces> & {
		titles?: Record<Identifier, string>; // format of the first release
	};
	const saved = localStorageService.load<Saved>(STORAGE_KEY);
	if (!saved || typeof saved !== "object") return;
	// Only the fields that still exist are kept (earlier releases saved folder/icon)
	const meta: Record<Identifier, SpaceMeta> = {};
	for (const [space, value] of Object.entries(saved.meta ?? {})) {
		meta[space] = {
			title: value?.title,
			color: value?.color,
		};
	}
	for (const [space, title] of Object.entries(saved.titles ?? {})) {
		meta[space] = { ...meta[space], title };
	}
	spaceStore.setState({
		paneToSpace: saved.paneToSpace ?? {},
		paneSubGroup: saved.paneSubGroup ?? {},
		meta,
		paneColors: saved.paneColors ?? {},
		activeSpace: saved.activeSpace ?? null,
		spaceOrder: Array.isArray(saved.spaceOrder) ? saved.spaceOrder : [],
		splitPanes: saved.splitPanes ?? {},
		activePane: saved.activePane ?? {},
	});
}

/** All panes in the main window and in popout windows. */
function collectPanes(app: App): Map<Identifier, WorkspaceParent> {
	const panes = new Map<Identifier, WorkspaceParent>();
	const { rootSplit, floatingSplit } = app.workspace;
	const visit = (leaf: WorkspaceLeaf) => {
		const pane = leaf.parent;
		if (pane && pane.id && !panes.has(pane.id)) panes.set(pane.id, pane);
	};
	app.workspace.iterateLeaves(rootSplit, visit);
	if (floatingSplit) app.workspace.iterateLeaves(floatingSplit, visit);
	return panes;
}

export function isInMainWindow(app: App, pane: WorkspaceParent): boolean {
	return pane.getRoot() === app.workspace.rootSplit;
}

/**
 * Route the next pane that appears to the given space (or to a new one).
 * Without this, a new pane joins the active space as a split.
 */
export function expectPaneIn(
	space: Identifier,
	split = false,
	source?: Identifier
) {
	spaceStore.setState({ pending: { space, split, source } });
	if (pendingTimer !== null) window.clearTimeout(pendingTimer);
	pendingTimer = window.setTimeout(() => {
		pendingTimer = null;
		spaceStore.setState({ pending: null });
	}, PENDING_TIMEOUT);
}

function getSavedGroupOrder(): Identifier[] {
	try {
		return localStorageService.load<Identifier[]>(STORAGE_KEYS.GROUP_ORDER) ?? [];
	} catch {
		return [];
	}
}

function sortPaneIDsBySidebarOrder(
	paneIDs: Identifier[],
	savedOrder: Identifier[]
): Identifier[] {
	if (savedOrder.length === 0) return paneIDs;
	const rank = new Map<Identifier, number>();
	savedOrder.forEach((id, idx) => rank.set(id, idx));
	return [...paneIDs].sort((a, b) => {
		const ra = rank.get(a);
		const rb = rank.get(b);
		if (ra !== undefined && rb !== undefined) return ra - rb;
		if (ra !== undefined) return -1;
		if (rb !== undefined) return 1;
		return 0;
	});
}

type LayoutNode = { id?: string; children?: LayoutNode[]; parent?: LayoutNode | null };

/**
 * Vertical Tabs X: the known pane that sits right next to `pane` in the
 * layout tree (the pane it was split from or dropped beside). Searches the
 * closest siblings first, then climbs one level at a time.
 */
export function findLayoutNeighbor(
	pane: LayoutNode,
	isKnown: (id: string) => boolean
): string | undefined {
	const edgePane = (node: LayoutNode, fromEnd: boolean): string | undefined => {
		if (node.id && isKnown(node.id)) return node.id;
		const kids = node.children ?? [];
		const ordered = fromEnd ? [...kids].reverse() : kids;
		for (const kid of ordered) {
			const found = edgePane(kid, fromEnd);
			if (found) return found;
		}
		return undefined;
	};
	let node: LayoutNode = pane;
	while (node.parent) {
		const siblings = node.parent.children ?? [];
		const idx = siblings.indexOf(node);
		for (let d = 1; d < siblings.length; d++) {
			const before = siblings[idx - d];
			const foundBefore = before && edgePane(before, true);
			if (foundBefore) return foundBefore;
			const after = siblings[idx + d];
			const foundAfter = after && edgePane(after, false);
			if (foundAfter) return foundAfter;
		}
		node = node.parent;
	}
	return undefined;
}

function focusLeafSafe(app: App, leaf: WorkspaceLeaf | null | undefined) {
	if (!leaf || !leaf.parent) return;
	const parent = leaf.parent as WorkspaceParent & {
		selectTab?: (leaf: WorkspaceLeaf) => void;
	};
	parent.selectTab?.(leaf);
	if (typeof app.workspace.setActiveLeaf === "function") {
		isEnforcingActiveLeaf = true;
		try {
			app.workspace.setActiveLeaf(leaf, { focus: true });
		} finally {
			isEnforcingActiveLeaf = false;
		}
	}
}

/**
 * Bring the store in line with the workspace: give unknown panes a space,
 * forget panes that are gone, follow the active leaf, and update which
 * panes are shown.
 *
 * `leaf` is the leaf that has just become active, when the caller knows it.
 */
export function reconcileSpaces(app: App, leaf?: WorkspaceLeaf | null) {
	if (isSuspendingOrRestoring) return;
	const state = spaceStore.getState();
	const prevActiveSpace = state.activeSpace;
	const prevActivePane = prevActiveSpace
		? state.activePane[prevActiveSpace]
		: undefined;
	const prevActiveSubGroup = prevActivePane
		? getSubGroupId(state, prevActivePane)
		: undefined;
	const panes = collectPanes(app);
	const savedOrder = getSavedGroupOrder();
	const paneToSpace = { ...state.paneToSpace };
	const paneSubGroup = { ...state.paneSubGroup };
	const splitPanes = { ...state.splitPanes };
	const activePane = { ...state.activePane };
	const meta = { ...state.meta };
	const paneColors = { ...state.paneColors };
	let spaceOrder = [...state.spaceOrder];
	let { activeSpace, pending } = state;
	let changed = false;

	const mainPanesOf = (space: Identifier) => {
		const result: Identifier[] = [];
		panes.forEach((pane, id) => {
			if (paneToSpace[id] === space && isInMainWindow(app, pane))
				result.push(id);
		});
		return sortPaneIDsBySidebarOrder(result, savedOrder);
	};
	const isLive = (space: Identifier | null | undefined) =>
		!!space && mainPanesOf(space).length > 0;
	const firstLiveSpace = (): Identifier | null => {
		const allMain = sortPaneIDsBySidebarOrder(
			Array.from(panes.keys()).filter((id) => {
				const p = panes.get(id);
				return !!p && isInMainWindow(app, p);
			}),
			savedOrder
		);
		for (const id of allMain) {
			const sp = paneToSpace[id];
			if (sp && isLive(sp)) return sp;
		}
		return null;
	};

	// Unknown panes
	let newPendingPaneLeaf: WorkspaceLeaf | null = null;
	panes.forEach((pane, id) => {
		if (paneToSpace[id]) return;
		let space: Identifier;
		let split = false;
		let resolvedSource: Identifier | undefined;
		let subGroup = id;
		if (!isInMainWindow(app, pane)) {
			space = newSpaceID();
		} else if (pending) {
			space = pending.space === NEW_SPACE ? newSpaceID() : pending.space;
			split = pending.split;
			resolvedSource =
				pending.source && panes.has(pending.source)
					? pending.source
					: activePane[space];
			pending = null;
			if (
				split &&
				resolvedSource &&
				paneToSpace[resolvedSource] === space
			) {
				subGroup = paneSubGroup[resolvedSource] || resolvedSource;
			}
			// Keep the newly created sub-group/group focused in this space
			activeSpace = space;
			activePane[space] = id;
			if (!newPendingPaneLeaf && pane.children.length > 0) {
				newPendingPaneLeaf =
					pane.children[pane.currentTab] ?? pane.children[0] ?? null;
			}
		} else if (isLive(activeSpace)) {
			// A split or a tab dropped beside a pane joins the sub-group of the
			// pane it sits next to, not whichever pane happened to be active
			// (the drag source may have just closed).
			const neighbor = findLayoutNeighbor(pane, (nid) => {
				const other = panes.get(nid);
				return (
					nid !== id &&
					!!other &&
					!!paneToSpace[nid] &&
					isInMainWindow(app, other) &&
					// Panes of hidden groups also sit in the layout tree
					!other.containerEl?.classList.contains(HIDDEN_CLASS)
				);
			});
			const neighborSpace = neighbor ? paneToSpace[neighbor] : undefined;
			space =
				neighborSpace && isLive(neighborSpace)
					? neighborSpace
					: (activeSpace as Identifier);
			split = true;
			resolvedSource =
				neighbor && paneToSpace[neighbor] === space
					? neighbor
					: activePane[space];
			if (resolvedSource && panes.has(resolvedSource)) {
				subGroup = paneSubGroup[resolvedSource] || resolvedSource;
			}
		} else {
			space = newSpaceID();
		}
		paneToSpace[id] = space;
		paneSubGroup[id] = subGroup;
		if (split) {
			splitPanes[id] = true;
			// The pane it was split from stays visible next to it
			if (resolvedSource && panes.has(resolvedSource))
				splitPanes[resolvedSource] = true;
		}
		changed = true;
	});

	// Panes that no longer exist
	if (app.workspace.layoutReady) {
		for (const id of Object.keys(paneToSpace)) {
			if (panes.has(id)) continue;
			const oldSg = paneSubGroup[id] || id;
			delete paneToSpace[id];
			delete paneSubGroup[id];
			delete splitPanes[id];
			const hasSibling = Object.keys(paneToSpace).some(
				(pid) => (paneSubGroup[pid] || pid) === oldSg
			);
			if (!hasSibling) {
				delete paneColors[id];
				delete paneColors[oldSg];
			}
			changed = true;
		}
		const liveSpaces = new Set(Object.values(paneToSpace));
		for (const space of Object.keys(meta)) {
			if (space === RECENT_FILES_SPACE) continue;
			if (liveSpaces.has(space)) continue;
			delete meta[space];
			delete activePane[space];
			changed = true;
		}
	}

	// Every space gets a colour the first time it is seen & joins canonical spaceOrder
	for (const space of new Set(Object.values(paneToSpace))) {
		if (meta[space]?.color === undefined) {
			meta[space] = {
				...meta[space],
				color: space === RECENT_FILES_SPACE ? "#8b5cf6" : randomColor(),
			};
			changed = true;
		}
		if (space !== RECENT_FILES_SPACE && !spaceOrder.includes(space)) {
			const pane = Array.from(panes.values()).find(
				(p) => paneToSpace[p.id] === space
			);
			if (pane && isInMainWindow(app, pane)) {
				spaceOrder.push(space);
				changed = true;
			}
		}
	}
	if (app.workspace.layoutReady) {
		const liveSpaceSet = new Set(Object.values(paneToSpace));
		const filteredOrder = spaceOrder.filter((s) => liveSpaceSet.has(s));
		if (filteredOrder.length !== spaceOrder.length) {
			spaceOrder = filteredOrder;
			changed = true;
		}
	}

	// Detect if the active sub-group or its parent group just closed
	const activePaneClosed =
		app.workspace.layoutReady &&
		!newPendingPaneLeaf &&
		!!prevActiveSpace &&
		!!prevActivePane &&
		!panes.has(prevActivePane);

	const { rootSplit } = app.workspace;
	const inRoot = (l: WorkspaceLeaf | null | undefined) =>
		!!l && !!l.parent && l.getRoot() === rootSplit && panes.has(l.parent.id);
	const current =
		newPendingPaneLeaf ??
		(inRoot(leaf)
			? leaf
			: inRoot(app.workspace.activeLeaf)
				? app.workspace.activeLeaf
				: null);

	let nextActive = activeSpace;
	let closeFallbackLeaf: WorkspaceLeaf | null = null;

	if (activePaneClosed) {
		if (prevActiveSpace && isLive(prevActiveSpace)) {
			nextActive = prevActiveSpace;
			const liveMembers = mainPanesOf(prevActiveSpace);
			const siblingPaneId = prevActiveSubGroup
				? liveMembers.find(
						(pid) => (paneSubGroup[pid] || pid) === prevActiveSubGroup
					)
				: undefined;
			const targetPaneId = siblingPaneId ?? liveMembers[0];
			if (targetPaneId) {
				activePane[prevActiveSpace] = targetPaneId;
				const targetPane = panes.get(targetPaneId);
				if (targetPane && targetPane.children.length > 0) {
					closeFallbackLeaf = siblingPaneId
						? (targetPane.children[targetPane.currentTab] ??
							targetPane.children[0] ??
							null)
						: (targetPane.children[0] ?? null);
				}
			}
			changed = true;
		} else {
			// Parent group closed: switch to topmost group and select its topmost tab
			const topSpace = firstLiveSpace();
			nextActive = topSpace;
			if (topSpace) {
				const topPaneId = mainPanesOf(topSpace)[0];
				if (topPaneId) {
					activePane[topSpace] = topPaneId;
					const topPane = panes.get(topPaneId);
					if (topPane && topPane.children.length > 0) {
						closeFallbackLeaf = topPane.children[0] ?? null;
					}
				}
			}
			changed = true;
		}
	} else if (current && paneToSpace[current.parent.id]) {
		const space = paneToSpace[current.parent.id] as Identifier;
		nextActive = space;
		if (activePane[space] !== current.parent.id) {
			activePane[space] = current.parent.id;
			changed = true;
		}
	} else if (!isLive(nextActive)) {
		const recent = app.workspace.getMostRecentLeaf(rootSplit);
		const recentSpace = recent?.parent
			? paneToSpace[recent.parent.id]
			: undefined;
		nextActive = isLive(recentSpace)
			? (recentSpace as Identifier)
			: firstLiveSpace();
	}

	if (nextActive !== activeSpace) {
		activeSpace = nextActive;
		changed = true;
	}

	// The active space always has a valid active pane (topmost sub-group first)
	if (activeSpace) {
		const members = mainPanesOf(activeSpace);
		const active = activePane[activeSpace];
		if (members.length > 0 && (!active || !members.includes(active))) {
			activePane[activeSpace] = members[0] as Identifier;
			changed = true;
		}
	}

	if (changed || pending !== state.pending) {
		spaceStore.setState({
			paneToSpace,
			paneSubGroup,
			splitPanes,
			activePane,
			meta,
			paneColors,
			activeSpace,
			spaceOrder,
			pending,
		});
		if (changed) persist();
	}

	applyVisibility(app, panes);

	// Ensure a valid tab is always selected/active after closing or switching
	if (!isEnforcingActiveLeaf && app.workspace.layoutReady && activeSpace) {
		const nextState = spaceStore.getState();
		const explicitTarget = closeFallbackLeaf ?? newPendingPaneLeaf;
		const targetLeaf =
			explicitTarget ??
			(() => {
				const paneId = activePane[activeSpace];
				const pane = paneId ? panes.get(paneId) : undefined;
				if (!pane || pane.children.length === 0) return null;
				const idx =
					typeof pane.currentTab === "number" &&
					pane.currentTab >= 0 &&
					pane.currentTab < pane.children.length
						? pane.currentTab
						: 0;
				return pane.children[idx] ?? pane.children[0] ?? null;
			})();

		if (explicitTarget) {
			if (app.workspace.activeLeaf !== explicitTarget) {
				focusLeafSafe(app, explicitTarget);
			}
		} else if (targetLeaf) {
			const wsActive = app.workspace.activeLeaf;
			const activeDeadOrHidden =
				!wsActive ||
				!wsActive.parent ||
				(wsActive.getRoot() === rootSplit &&
					(!panes.has(wsActive.parent.id) ||
						!isPaneShown(nextState, wsActive.parent.id)));
			if (activeDeadOrHidden) {
				focusLeafSafe(app, targetLeaf);
			}
		}
	}
}

/**
 * Vertical Tabs X: the panes of a saved layout (`workspace.json` "main")
 * that belong to a group that is not on screen. Used while Obsidian rebuilds
 * the layout at startup, so those panes never paint and their tabs stay
 * unloaded. Returns null when nothing should be hidden, or when every pane
 * would be (then the normal startup is safer).
 */
export function computeHiddenPaneIds(main: unknown): Set<Identifier> | null {
	const state = spaceStore.getState();
	if (!state.activeSpace) return null;
	const tabIds: Identifier[] = [];
	const walk = (node: unknown) => {
		if (!node || typeof node !== "object") return;
		const { type, id, children } = node as {
			type?: unknown;
			id?: unknown;
			children?: unknown;
		};
		if (type === "tabs" && typeof id === "string") tabIds.push(id);
		if (Array.isArray(children)) children.forEach(walk);
	};
	walk(main);
	const hidden = new Set(
		tabIds.filter((id) => !!state.paneToSpace[id] && !isPaneShown(state, id))
	);
	if (hidden.size === 0 || hidden.size === tabIds.length) return null;
	return hidden;
}

/** Whether a pane of the main window is currently shown in the editor area. */
export function isPaneShown(state: PersistedSpaces, pane: Identifier): boolean {
	const space = state.paneToSpace[pane];
	if (!space || space !== state.activeSpace) return false;
	const active = state.activePane[space];
	if (pane === active) return true;
	if (!active) return false;
	if (getSubGroupId(state, pane) === getSubGroupId(state, active)) {
		return true;
	}
	return !!state.splitPanes[pane] && !!state.splitPanes[active];
}

function applyVisibility(app: App, panes: Map<Identifier, WorkspaceParent>) {
	const state = spaceStore.getState();
	let resized = false;
	panes.forEach((pane, id) => {
		const el = pane.containerEl;
		if (!el) return;
		const hidden =
			isInMainWindow(app, pane) &&
			!!state.activeSpace &&
			!isPaneShown(state, id);
		if (el.classList.contains(HIDDEN_CLASS) !== hidden) {
			el.classList.toggle(HIDDEN_CLASS, hidden);
			resized = true;
			// Tabs of a group hidden since startup are still unloaded
			if (!hidden) {
				const current = pane.children[pane.currentTab] ?? pane.children[0];
				void (
					current as { loadIfDeferred?: () => Promise<void> } | undefined
				)?.loadIfDeferred?.();
			}
		}
	});
	const rootEl = app.workspace.rootSplit?.containerEl;
	if (rootEl) {
		const splits =
			rootEl.querySelectorAll<HTMLElement>(".workspace-split");
		splits.forEach((splitEl) => {
			const hasAnyTabs = splitEl.querySelector(".workspace-tabs") !== null;
			const hasVisibleTabs =
				splitEl.querySelector(`.workspace-tabs:not(.${HIDDEN_CLASS})`) !==
				null;
			splitEl.classList.toggle(
				HIDDEN_CLASS,
				hasAnyTabs && !hasVisibleTabs
			);
		});
		const rootHasVisibleTabs =
			rootEl.querySelector(`.workspace-tabs:not(.${HIDDEN_CLASS})`) !==
			null;
		rootEl.classList.toggle(ROOT_EMPTY_CLASS, !rootHasVisibleTabs);
	}
	if (resized) app.workspace.requestResize();
}

export function clearSpaceVisibility() {
	activeDocument
		.querySelectorAll(`.${HIDDEN_CLASS}, .${ROOT_EMPTY_CLASS}`)
		.forEach((el) => {
			el.classList.remove(HIDDEN_CLASS, ROOT_EMPTY_CLASS);
		});
}

/** Panes of a space, in workspace order. */
export function getPanesOfSpace(app: App, space: Identifier): WorkspaceParent[] {
	const { paneToSpace } = spaceStore.getState();
	const result: WorkspaceParent[] = [];
	collectPanes(app).forEach((pane, id) => {
		if (paneToSpace[id] === space) result.push(pane);
	});
	return result;
}

/** Make a leaf the active one and show its space and pane. */
export function showLeaf(app: App, leaf: WorkspaceLeaf, focus = true) {
	app.workspace.setActiveLeaf(leaf, { focus });
	// Obsidian sends no event when the leaf was already the active one
	reconcileSpaces(app, leaf);
}

/** Show a pane by focusing its current tab. */
export function activatePane(app: App, pane: WorkspaceParent) {
	const leaf = pane.children[pane.currentTab] ?? pane.children[0];
	if (leaf) showLeaf(app, leaf);
}

/** Show a space by focusing the pane that was used last in it. */
export function activateSpace(app: App, space: Identifier) {
	const panes = getPanesOfSpace(app, space);
	const last = spaceStore.getState().activePane[space];
	const pane = panes.find((p) => p.id === last) ?? panes[0];
	if (pane) activatePane(app, pane);
}

export function movePaneToSpace(app: App, pane: Identifier, space: Identifier) {
	const target = space === NEW_SPACE ? newSpaceID() : space;
	const { paneToSpace, paneSubGroup, splitPanes } = spaceStore.getState();
	const nextSplit = { ...splitPanes };
	if (space === NEW_SPACE) delete nextSplit[pane];
	else nextSplit[pane] = true;
	spaceStore.setState({
		paneToSpace: { ...paneToSpace, [pane]: target },
		paneSubGroup: { ...paneSubGroup, [pane]: pane },
		splitPanes: nextSplit,
	});
	persist();
	reconcileSpaces(app);
}

/** Move an entire sub-group (all its split panes) to another space or a new space. */
export function moveSubGroupToSpace(
	app: App,
	subGroupId: Identifier,
	space: Identifier
) {
	const target = space === NEW_SPACE ? newSpaceID() : space;
	const state = spaceStore.getState();
	const paneToSpace = { ...state.paneToSpace };
	const splitPanes = { ...state.splitPanes };
	const members = Object.keys(paneToSpace).filter(
		(pid) => getSubGroupId(state, pid) === subGroupId
	);
	members.forEach((pid) => {
		paneToSpace[pid] = target;
		if (space === NEW_SPACE && members.length === 1) {
			delete splitPanes[pid];
		} else {
			splitPanes[pid] = true;
		}
	});
	spaceStore.setState({ paneToSpace, splitPanes });
	persist();
	reconcileSpaces(app);
}

/** Give every sub-group of a space its own space while preserving splits inside each sub-group. */
export function dissolveSpace(app: App, space: Identifier) {
	const state = spaceStore.getState();
	const paneToSpace = { ...state.paneToSpace };
	const splitPanes = { ...state.splitPanes };
	const members = Object.keys(paneToSpace).filter(
		(id) => paneToSpace[id] === space
	);
	const bySubGroup = new Map<Identifier, Identifier[]>();
	members.forEach((pid) => {
		const sg = getSubGroupId(state, pid);
		const arr = bySubGroup.get(sg) ?? [];
		arr.push(pid);
		bySubGroup.set(sg, arr);
	});
	const groups = Array.from(bySubGroup.values());
	groups.forEach((pids, idx) => {
		const targetSpace = idx === 0 ? space : newSpaceID();
		pids.forEach((pid) => {
			paneToSpace[pid] = targetSpace;
			if (pids.length <= 1) delete splitPanes[pid];
			else splitPanes[pid] = true;
		});
	});
	spaceStore.setState({ paneToSpace, splitPanes });
	persist();
	reconcileSpaces(app);
}

/** Mark or unmark a pane as shown side by side with the other split panes. */
export function setPaneSplit(app: App, pane: Identifier, split: boolean) {
	const splitPanes = { ...spaceStore.getState().splitPanes };
	if (split) splitPanes[pane] = true;
	else delete splitPanes[pane];
	spaceStore.setState({ splitPanes });
	persist();
	reconcileSpaces(app);
}

/** Mark or unmark every pane of a sub-group as shown side by side. */
export function setSubGroupSplit(
	app: App,
	subGroupId: Identifier,
	split: boolean
) {
	const state = spaceStore.getState();
	const splitPanes = { ...state.splitPanes };
	const members = Object.keys(state.paneToSpace).filter(
		(pid) => getSubGroupId(state, pid) === subGroupId
	);
	members.forEach((pid) => {
		if (split || members.length > 1) splitPanes[pid] = split;
		else delete splitPanes[pid];
	});
	if (!split && members.length <= 1) {
		members.forEach((pid) => delete splitPanes[pid]);
	}
	spaceStore.setState({ splitPanes });
	persist();
	reconcileSpaces(app);
}

/** Move a parent group before or after another in the canonical dropdown & Mission Control order. */
export function reorderSpaces(
	sourceSpace: Identifier,
	targetSpace: Identifier,
	insertAfter = false
) {
	if (
		sourceSpace === RECENT_FILES_SPACE ||
		targetSpace === RECENT_FILES_SPACE ||
		sourceSpace === targetSpace
	) {
		return;
	}
	const { spaceOrder, paneToSpace } = spaceStore.getState();
	const existing = spaceOrder.filter(
		(s) => s !== RECENT_FILES_SPACE && Object.values(paneToSpace).includes(s)
	);
	const allLive = Array.from(new Set(Object.values(paneToSpace))).filter(
		(s) => s !== RECENT_FILES_SPACE
	);
	const merged = [
		...existing,
		...allLive.filter((s) => !existing.includes(s)),
	];
	const next = merged.filter((s) => s !== sourceSpace);
	const targetIdx = next.indexOf(targetSpace);
	if (targetIdx === -1) return;
	next.splice(insertAfter ? targetIdx + 1 : targetIdx, 0, sourceSpace);
	spaceStore.setState({ spaceOrder: next });
	persist();
}

export function setSpaceMeta(space: Identifier, patch: SpaceMeta) {
	const meta = { ...spaceStore.getState().meta };
	meta[space] = { ...meta[space], ...patch };
	spaceStore.setState({ meta });
	persist();
}

export function setPaneColor(pane: Identifier, color: string | undefined) {
	const paneColors = { ...spaceStore.getState().paneColors };
	if (color === undefined) delete paneColors[pane];
	else paneColors[pane] = color;
	spaceStore.setState({ paneColors });
	persist();
}

/** Ensure default metadata exists for the built-in Recent files group. */
export function ensureRecentFilesSpaceMeta() {
	const { meta } = spaceStore.getState();
	if (!meta[RECENT_FILES_SPACE]) {
		setSpaceMeta(RECENT_FILES_SPACE, {
			title: t("recentFiles"),
			color: "#8b5cf6",
		});
	}
}

/**
 * When the plugin is turned off / unloaded, detach hidden groups so only the
 * current group remains visible in the editor, while saving everything needed
 * to recreate those groups when the plugin is turned back on.
 */
export function suspendHiddenSpaces(
	app: App,
	getGroupTitleFn: (paneId: Identifier) => string | undefined
) {
	if (!app.workspace.layoutReady) return;
	const state = spaceStore.getState();
	if (!state.activeSpace) return;
	const panes = collectPanes(app);
	const hiddenPanes: { pane: WorkspaceParent; record: SuspendedPane }[] = [];

	panes.forEach((pane, id) => {
		if (!isInMainWindow(app, pane)) return;
		if (isPaneShown(state, id)) return;
		const space = state.paneToSpace[id];
		if (!space) return;
		const tabs: SuspendedTab[] = pane.children.map((leaf) => {
			const vs = leaf.getViewState();
			return {
				type: vs.type || "empty",
				state: (vs.state ?? {}) as Record<string, unknown>,
				pinned: !!vs.pinned,
			};
		});
		if (tabs.length === 0) return;
		hiddenPanes.push({
			pane,
			record: {
				oldPaneId: id,
				space,
				subGroup: getSubGroupId(state, id),
				split: !!state.splitPanes[id],
				paneColor: state.paneColors[id] ?? state.paneColors[getSubGroupId(state, id)],
				groupTitle: getGroupTitleFn(id) ?? getGroupTitleFn(getSubGroupId(state, id)),
				currentTab: pane.currentTab ?? 0,
				tabs,
			},
		});
	});

	if (hiddenPanes.length === 0) {
		localStorageService.remove(SUSPENDED_KEY);
		return;
	}

	const payload: SuspendedState = {
		activeSpace: state.activeSpace,
		meta: state.meta,
		panes: hiddenPanes.map((h) => h.record),
	};
	localStorageService.save(SUSPENDED_KEY, payload);

	setSpaceSyncSuspended(true);
	try {
		for (const { pane } of hiddenPanes) {
			try {
				pane.detach();
			} catch {
				// Ignore already-detached panes during teardown
			}
		}
	} finally {
		setSpaceSyncSuspended(false);
	}
}

/**
 * Recreate groups suspended during the previous disable/unload, keeping them
 * hidden behind their space IDs and preserving the currently visible group.
 */
export async function restoreSuspendedSpaces(
	app: App,
	saveGroupTitleFn: (paneId: Identifier, title: string) => Promise<void>,
	// Vertical Tabs X: phones refuse splits; the caller passes runWithCanSplit
	withSplits: <T>(fn: () => T) => T = (fn) => fn()
): Promise<boolean> {
	const suspended = localStorageService.load<SuspendedState>(SUSPENDED_KEY);
	localStorageService.remove(SUSPENDED_KEY);
	if (!suspended || !Array.isArray(suspended.panes) || suspended.panes.length === 0) {
		return false;
	}

	const activeBefore = app.workspace.activeLeaf;
	const state = spaceStore.getState();
	const paneToSpace = { ...state.paneToSpace };
	const paneSubGroup = { ...state.paneSubGroup };
	const splitPanes = { ...state.splitPanes };
	const paneColors = { ...state.paneColors };
	const meta = { ...suspended.meta, ...state.meta };
	const subGroupRemap = new Map<Identifier, Identifier>();

	setSpaceSyncSuspended(true);
	const viewStateTasks: Promise<unknown>[] = [];
	try {
		for (const [index, sp] of suspended.panes.entries()) {
			if (!sp.tabs || sp.tabs.length === 0) continue;
			const anchor =
				app.workspace.getMostRecentLeaf(app.workspace.rootSplit) ??
				activeBefore;
			if (!anchor) break;
			const firstLeaf = withSplits(() =>
				app.workspace.createLeafBySplit(anchor, "vertical")
			);
			const newPane = firstLeaf.parent;
			if (!newPane || newPane === anchor.parent) {
				// No split was made: never pour a hidden group into the open
				// pane. Keep this and the remaining groups parked for next time.
				firstLeaf.detach();
				localStorageService.save(SUSPENDED_KEY, {
					...suspended,
					panes: suspended.panes.slice(index),
				});
				break;
			}

			newPane.containerEl?.classList.add(HIDDEN_CLASS);
			paneToSpace[newPane.id] = sp.space;
			const oldSg = sp.subGroup || sp.oldPaneId;
			let mappedSg = subGroupRemap.get(oldSg);
			if (!mappedSg) {
				mappedSg = newPane.id;
				subGroupRemap.set(oldSg, mappedSg);
			}
			paneSubGroup[newPane.id] = mappedSg;
			if (sp.split) splitPanes[newPane.id] = true;
			if (sp.paneColor !== undefined) paneColors[mappedSg] = sp.paneColor;
			if (sp.groupTitle) void saveGroupTitleFn(mappedSg, sp.groupTitle);

			const firstTab = sp.tabs[0];
			if (firstTab) {
				viewStateTasks.push(
					firstLeaf.setViewState({
						type: firstTab.type,
						state: firstTab.state,
						pinned: firstTab.pinned,
						active: false,
					})
				);
			}

			for (let i = 1; i < sp.tabs.length; i++) {
				const tab = sp.tabs[i];
				if (!tab) continue;
				const leaf = app.workspace.createLeafInParent(
					newPane as unknown as WorkspaceSplit,
					i
				);
				viewStateTasks.push(
					leaf.setViewState({
						type: tab.type,
						state: tab.state,
						pinned: tab.pinned,
						active: false,
					})
				);
			}

			const targetTab =
				newPane.children[sp.currentTab] ?? newPane.children[0];
			if (targetTab) {
				(
					newPane as WorkspaceParent & {
						selectTab?: (leaf: WorkspaceLeaf) => void;
					}
				).selectTab?.(targetTab);
			}
		}

		await Promise.allSettled(viewStateTasks);

		spaceStore.setState({
			paneToSpace,
			paneSubGroup,
			splitPanes,
			paneColors,
			meta,
			activeSpace: state.activeSpace ?? suspended.activeSpace,
		});
		persist();
	} finally {
		setSpaceSyncSuspended(false);
	}

	if (activeBefore && activeBefore.parent) {
		focusLeafSafe(app, activeBefore);
	}
	reconcileSpaces(app, activeBefore);
	return true;
}
