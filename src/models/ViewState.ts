import { create } from "zustand";
import { DefaultRecord } from "src/utils/DefaultRecord";
import {
	App,
	debounce,
	Platform,
	View,
	Workspace,
	WorkspaceLeaf,
	WorkspaceParent,
} from "obsidian";
import ObsidianVerticalTabs from "src/main";
import {
	getFrameStyle,
	hasControlButtonsOnTheLeft,
	hasControlButtonsOnTheRight,
	isRibbonVisible,
	WindowFrameStyle,
} from "src/services/WindowFrame";
import {
	hasLeftSidebarToggle,
	hasRightSidebarToggle,
	insertLeftSidebarToggle,
	insertRightSidebarToggle,
} from "src/services/SidebarToggles";
import { getGroupType, GroupType, Identifier } from "./VTWorkspace";
import { tabCacheStore } from "../stores/TabCacheStore";
import { pinDrawer, unpinDrawer } from "src/services/MobileDrawer";
import { CommandCheckCallback, getCommandByName } from "src/services/Commands";
import { LinkedFolder } from "src/services/OpenFolder";
import { GroupViewType, setGroupViewType } from "./VTGroupView";
import { managedLeafStore } from "src/stores/ManagedLeafStore";
import { EVENTS } from "src/constants/Events";
import { REFRESH_TIMEOUT_LONG } from "src/constants/Timeouts";
import { localStorageService } from "src/stores/LocalStorageService";
import { getPanesOfSpace, spaceStore } from "src/stores/SpaceStore";


export type LinkedGroups = DefaultRecord<Identifier, LinkedFolder | null>;
export const createNewLinkedGroups = () =>
	new DefaultRecord(() => null) as LinkedGroups;

export type ViewCueIndex = number | string | undefined;
export const MIN_INDEX_KEY = 1;
export const MAX_INDEX_KEY = 8;
export const LAST_INDEX_KEY = 9;
export const VIEW_CUE_NEXT = "→";
export const VIEW_CUE_PREV = "←";
export const VIEW_CUE_DELAY = 600;
export type ViewCueNativeCallback = CommandCheckCallback;
export type ViewCueNativeCallbackMap = Map<number, ViewCueNativeCallback>;
export type ViewCueFirstTabs = DefaultRecord<Identifier, HTMLElement | null>;
export const createNewViewCueFirstTabs = () =>
	new DefaultRecord(() => null) as ViewCueFirstTabs;

export const ALT_KEY_EFFECT_DURATION = 2000;

interface ViewState {
	collapsedGroups: Array<Identifier>;
	nonEphemeralTabs: Array<Identifier>;
	latestActiveLeaf: WorkspaceLeaf | null;
	latestActiveTab: HTMLElement | null;
	activeFileTick: number;
	globalCollapseState: boolean;
	isEditingTabs: boolean;
	hasCtrlKeyPressed: boolean;
	hasAltKeyPressed: boolean;
	viewCueOffset: number;
	viewCueNativeCallbacks: ViewCueNativeCallbackMap;
	viewCueFirstTabs: ViewCueFirstTabs;
	toggleCollapsedGroup: (id: Identifier, isCollapsed: boolean) => void;
	rememberNonephemeralTab: (app: App, id: Identifier) => void;
	forgetNonephemeralTabs: () => void;
	setLatestActiveLeaf: (
		plugin: ObsidianVerticalTabs,
		leaf?: WorkspaceLeaf | null
	) => void;
	bumpActiveFileTick: () => void;
	linkedGroups: LinkedGroups;
	hookLatestActiveTab: (tab: HTMLElement | null) => void;
	scorllToActiveTab: () => void;
	leftButtonClone: HTMLElement | null;
	rightButtonClone: HTMLElement | null;
	topLeftContainer: Element | null;
	topRightContainer: Element | null;
	topRightMainContainer: Element | null;
	allTopContainers: Array<Element>;
	cloneToggleButtons: (app: App) => void;
	removeCloneButtons: () => void;
	insertCloneButtons: () => void;
	updatePositionLabels: () => void;
	refreshToggleButtons: (app: App) => void;
	setAllCollapsed: () => void;
	setAllExpanded: () => void;
	uncollapseActiveGroup: (app: App) => void;
	executeSmartNavigation: (
		app: App,
		target: WorkspaceLeaf,
		fallback: () => boolean
	) => boolean;
	checkIfGroupChanged: (
		workspace: Workspace,
		oldLeaf: WorkspaceLeaf | null,
		newLeaf: WorkspaceLeaf | null
	) => boolean;
	setIsEditingTabs: (app: App, isEditing: boolean) => void;
	setCtrlKeyState: (isPressed: boolean) => void;
	setAltKeyState: (isPressed: boolean) => void;
	increaseViewCueOffset: () => void;
	decreaseViewCueOffset: () => void;
	resetViewCueOffset: () => void;
	mapViewCueIndex: (realIndex?: number, isLast?: boolean) => ViewCueIndex;
	convertBackToRealIndex: (
		userIndex: number,
		numOfLeaves: number
	) => number | null;
	revealTabOfUserIndex: (
		app: App,
		userIndex: number,
		checking: boolean
	) => boolean | void;
	modifyViewCueCallback: (app: App) => void;
	resetViewCueCallback: (app: App) => void;
	registerViewCueTab: (
		leaf: WorkspaceLeaf,
		tab: HTMLElement | null,
		isFirst: boolean
	) => void;
	scorllToViewCueFirstTab: (app: App) => void;
	addLinkedGroup: (groupID: Identifier, linkedFolder: LinkedFolder) => void;
	removeLinkedGroup: (group: WorkspaceParent) => void;
	getLinkedFolder: (groupID: Identifier) => LinkedFolder | null;
	isLinkedGroup: (groupID: Identifier) => boolean;
	setGroupViewTypeForCurrentGroup: (viewType: GroupViewType) => void;
	scrollableState: Identifier | null;
	markScrollableState: (target: Identifier | null) => void;
}



const saveCollapsedGroups = (collapsedGroups: Array<Identifier>) => {
	localStorageService.save("collapsed-groups", collapsedGroups);
};

// prettier-ignore
const loadCollapsedGroups = (): Array<Identifier> => {
	return localStorageService.load<Array<Identifier>>("collapsed-groups") ?? [];
};

const saveNonEphemeralTabs = (tabs: Array<Identifier>) => {
	localStorageService.save("nonephemeral-tabs", Array.from(tabs));
};

// prettier-ignore
const loadNonEphemeralTabs = (): Array<Identifier> => {
	return localStorageService.load<Array<Identifier>>("nonephemeral-tabs") ?? [];
};

const clearNonEphemeralTabs = () => {
	localStorageService.remove("nonephemeral-tabs");
};


// prettier-ignore

// Vertical Tabs X: each pane is measured once (one layout pass), and every
// class change happens after all measuring, so the browser never has to
// recalculate the layout in between (it used to, twice per refresh).
interface MeasuredContainer {
	el: Element;
	x: number;
	y: number;
}

const measureContainers = (
	tabContainers: Array<Element>
): MeasuredContainer[] =>
	tabContainers
		.map((el) => ({ el, rect: el.getBoundingClientRect() }))
		.filter(({ rect }) => rect.width > 0 && rect.height > 0)
		.map(({ el, rect }) => ({ el, x: rect.x, y: rect.y }));

const getCornerContainers = (measured: MeasuredContainer[]) => {
	if (measured.length === 0) {
		return {
			topLeftContainer: undefined,
			topRightContainer: undefined,
			allTopContainers: [] as Element[],
		};
	}
	const xMin = Math.min(...measured.map((m) => m.x));
	const xMax = Math.max(...measured.map((m) => m.x));
	const yMin = Math.min(...measured.map((m) => m.y));
	return {
		topLeftContainer: measured.find((m) => m.x === xMin && m.y === yMin)
			?.el,
		topRightContainer: measured.find((m) => m.x === xMax && m.y === yMin)
			?.el,
		allTopContainers: measured
			.filter((m) => m.y === yMin)
			.map((m) => m.el),
	};
};

// Guard to prevent recursive callback calls
const callbackGuard = new Set<number>();

export const useViewState = create<ViewState>()((set, get) => ({
	collapsedGroups: [],
	nonEphemeralTabs: [],
	latestActiveLeaf: null,
	latestActiveTab: null,
	activeFileTick: 0,
	globalCollapseState: false,
	isEditingTabs: false,
	hasCtrlKeyPressed: false,
	hasAltKeyPressed: false,
	viewCueOffset: 0,
	viewCueNativeCallbacks: new Map(),
	viewCueFirstTabs: createNewViewCueFirstTabs(),
	linkedGroups: createNewLinkedGroups(),
	leftButtonClone: null,
	rightButtonClone: null,
	topLeftContainer: null,
	topRightContainer: null,
	topRightMainContainer: null,
	allTopContainers: [],
	scrollableState: null,
	toggleCollapsedGroup: (id: Identifier, isCollapsed: boolean) => {
		if (isCollapsed) {
			set((state) => ({
				collapsedGroups: [...state.collapsedGroups, id],
			}));
		} else {
			set((state) => ({
				collapsedGroups: state.collapsedGroups.filter(
					(gid) => gid !== id
				),
				globalCollapseState: false,
			}));
		}
		saveCollapsedGroups(get().collapsedGroups);
	},
	rememberNonephemeralTab(app: App, id: Identifier) {
		const { nonEphemeralTabs } = get();
		if (nonEphemeralTabs.contains(id)) return;
		const newList = nonEphemeralTabs.filter(
			(id) => app.workspace.getLeafById(id) !== null
		);
		set({ nonEphemeralTabs: [...newList, id] });
		saveNonEphemeralTabs(get().nonEphemeralTabs);
	},
	forgetNonephemeralTabs() {
		clearNonEphemeralTabs();
		set({ nonEphemeralTabs: [] });
	},
	bumpActiveFileTick() {
		set((state) => ({ activeFileTick: state.activeFileTick + 1 }));
	},
	setLatestActiveLeaf(plugin: ObsidianVerticalTabs) {
		const { refresh, isManagedLeaf } = managedLeafStore.getActions();
		refresh(plugin.app);
		const oldActiveLeaf = get().latestActiveLeaf;
		const workspace = plugin.app.workspace;
		const activeView = workspace.getActiveViewOfType(View);
		const activeLeaf = activeView?.leaf ?? workspace.activeLeaf;
		// We exclude managed leaves
		const isRootLeaf =
			!!activeLeaf &&
			activeLeaf.getRoot() === workspace.rootSplit &&
			!isManagedLeaf(plugin.app, activeLeaf);
		if (isRootLeaf) {
			set({ latestActiveLeaf: activeLeaf });
		} else {
			const oldDeadOrHidden =
				!oldActiveLeaf ||
				!oldActiveLeaf.parent ||
				oldActiveLeaf.getRoot() !== workspace.rootSplit ||
				oldActiveLeaf.parent.containerEl?.classList.contains(
					"vt-space-hidden"
				);
			if (oldDeadOrHidden) {
				const { activeSpace, activePane } = spaceStore.getState();
				let fallbackLeaf: WorkspaceLeaf | null = null;
				if (activeSpace) {
					const panes = getPanesOfSpace(plugin.app, activeSpace);
					const pane =
						panes.find((p) => p.id === activePane[activeSpace]) ??
						panes[0];
					if (pane && pane.children.length > 0) {
						fallbackLeaf =
							pane.children[pane.currentTab] ??
							pane.children[0] ??
							null;
					}
				}
				if (!fallbackLeaf) {
					const recent = workspace.getMostRecentLeaf(
						workspace.rootSplit
					);
					if (
						recent &&
						recent.parent &&
						!isManagedLeaf(plugin.app, recent)
					) {
						fallbackLeaf = recent;
					}
				}
				if (fallbackLeaf) {
					set({ latestActiveLeaf: fallbackLeaf });
				}
			}
		}
		const newActiveLeaf = get().latestActiveLeaf;
		get().checkIfGroupChanged(workspace, oldActiveLeaf, newActiveLeaf);
	},
	checkIfGroupChanged(
		workspace: Workspace,
		oldLeaf: WorkspaceLeaf | null,
		newLeaf: WorkspaceLeaf | null
	) {
		let changed = false;
		if (oldLeaf === null && newLeaf === null) return false;
		if (oldLeaf === null || newLeaf === null) {
			changed = true;
		} else if (oldLeaf.parent === null || newLeaf.parent === null) {
			changed = true;
		} else if (oldLeaf.parent.id !== newLeaf.parent.id) {
			changed = true;
		}
		if (changed) workspace.trigger(EVENTS.UPDATE_TOGGLE);
		return changed;
	},
	hookLatestActiveTab(tab: HTMLElement | null) {
		if (tab && get().latestActiveLeaf) {
			set({ latestActiveTab: tab });
		} else {
			set({ latestActiveTab: null });
		}
	},
	scorllToActiveTab() {
		const { latestActiveTab } = get();
		if (!latestActiveTab) return;
		latestActiveTab.scrollIntoView({
			behavior: "smooth",
			block: "center",
			inline: "nearest",
		});
	},
	cloneToggleButtons(app: App) {
		const workspace = app.workspace;
		const leftButton = workspace.leftSidebarToggleButtonEl;
		const rightButton = workspace.rightSidebarToggleButtonEl;
		const leftButtonClone = leftButton.cloneNode(true) as HTMLElement;
		const rightButtonClone = rightButton.cloneNode(true) as HTMLElement;
		const { leftSplit, rightSplit } = workspace;
		const onClickLeftButton = () => leftSplit.toggle();
		const onClickRightButton = () => rightSplit.toggle();
		leftButtonClone.classList.add("vt-mod-toggle");
		rightButtonClone.classList.add("vt-mod-toggle");
		leftButtonClone.addEventListener("click", onClickLeftButton);
		rightButtonClone.addEventListener("click", onClickRightButton);
		set({ leftButtonClone, rightButtonClone });
	},
	removeCloneButtons() {
		const { leftButtonClone, rightButtonClone } = get();
		leftButtonClone?.remove();
		rightButtonClone?.remove();
	},
	insertCloneButtons() {
		if (!Platform.isDesktop && !Platform.isTablet) return;
		const isFrameHidden = getFrameStyle() === WindowFrameStyle.Hidden;
		if (
			Platform.isTablet || !isRibbonVisible() ||
			(hasControlButtonsOnTheLeft() && isFrameHidden)
		) {
			const { topLeftContainer, leftButtonClone } = get();
			if (!hasLeftSidebarToggle(topLeftContainer))
				insertLeftSidebarToggle(topLeftContainer, leftButtonClone);
		}
		const excludeRightSidebar =
			hasControlButtonsOnTheRight() && isFrameHidden;
		const topRightContainer = excludeRightSidebar
			? get().topRightMainContainer
			: get().topRightContainer;
		const { rightButtonClone } = get();
		if (!hasRightSidebarToggle(topRightContainer))
			insertRightSidebarToggle(topRightContainer, rightButtonClone);
	},
	updatePositionLabels: () => {
		const tabContainers = Array.from(
			activeDocument.querySelectorAll(".workspace-tabs")
		);
		// measure everything first …
		const measured = measureContainers(tabContainers);
		const { topLeftContainer, topRightContainer, allTopContainers } =
			getCornerContainers(measured);
		const topRightMainContainer = getCornerContainers(
			measured.filter(
				(m) => !m.el.parentElement?.hasClass("mod-right-split")
			)
		).topRightContainer;
		// … then change classes
		tabContainers.forEach((tabContainer) => {
			tabContainer.classList.remove(
				"vt-mod-top-left-space",
				"vt-mod-top-right-space",
				"vt-mod-top-right-main"
			);
		});
		topLeftContainer?.classList.add("vt-mod-top-left-space");
		topRightContainer?.classList.add("vt-mod-top-right-space");
		topRightMainContainer?.classList.add("vt-mod-top-right-main");
		allTopContainers.forEach((container) => {
			container.classList.add("vt-mod-top-space");
		});
		set({
			topLeftContainer,
			topRightContainer,
			topRightMainContainer,
			allTopContainers,
		});
	},
	refreshToggleButtons(app: App) {
		get().removeCloneButtons();
		get().updatePositionLabels();
		const { leftButtonClone, rightButtonClone } = get();
		if (!leftButtonClone || !rightButtonClone)
			get().cloneToggleButtons(app);
		get().insertCloneButtons();
	},
	setAllCollapsed() {
		const ids = tabCacheStore.getState().groupIDs;
		set({ globalCollapseState: true, collapsedGroups: ids });
		saveCollapsedGroups(ids);
	},
	setAllExpanded() {
		set({ globalCollapseState: false, collapsedGroups: [] });
		saveCollapsedGroups([]);
	},
	uncollapseActiveGroup(app: App) {
		const { latestActiveLeaf } = get();
		if (!latestActiveLeaf) return;
		const group = latestActiveLeaf.parent;
		if (!group) return;
		const type = getGroupType(app, group);
		const isSidebar =
			type === GroupType.LeftSidebar || type === GroupType.RightSidebar;
		if (isSidebar) return;
		if (!group.id) return;
		get().toggleCollapsedGroup(group.id, false);
		set({ globalCollapseState: false });
	},
	executeSmartNavigation(
		app: App,
		target: WorkspaceLeaf,
		fallback: () => boolean
	) {
		const root = target.getRoot();
		// If the target is in the sidebar, it is not navigatable
		if (
			root === app.workspace.leftSplit ||
			root === app.workspace.rightSplit
		)
			return false;
		const { latestActiveLeaf } = get();
		// If we do not know the latest active leaf, or it is detached/hidden, use the default handler
		if (
			!latestActiveLeaf ||
			!latestActiveLeaf.parent ||
			latestActiveLeaf.parent.containerEl?.classList.contains(
				"vt-space-hidden"
			)
		) {
			return fallback();
		}
		const latestParent = latestActiveLeaf.parent;
		const targetParent = target.parent;
		// If one of the parent is not found, use the default handler
		if (latestParent === null || targetParent === null) return fallback();
		// if the target is not in the same group, it is not navigatable
		if (latestParent.id !== targetParent.id) return false;
		// otherwise, use the default handler
		return fallback();
	},
	setIsEditingTabs(app: App, isEditing: boolean) {
		if (Platform.isMobile) {
			if (isEditing) {
				pinDrawer(app);
			} else {
				unpinDrawer(app);
			}
		}
		set({ isEditingTabs: isEditing });
	},
	setCtrlKeyState(isPressed: boolean) {
		set({ hasCtrlKeyPressed: isPressed });
		if (!isPressed) get().resetViewCueOffset();
	},
	setAltKeyState(isPressed: boolean) {
		set({ hasAltKeyPressed: isPressed });
	},
	increaseViewCueOffset: debounce(() => {
		const { viewCueOffset, latestActiveLeaf } = get();
		if (latestActiveLeaf) {
			const latestParent = latestActiveLeaf.parent;
			const numOfLeaves = latestParent.children.length;
			const maxOffset = Math.floor((numOfLeaves - 1) / MAX_INDEX_KEY);
			set({ viewCueOffset: Math.min(maxOffset, viewCueOffset + 1) });
		} else {
			set({ viewCueOffset: viewCueOffset + 1 });
		}
	}, REFRESH_TIMEOUT_LONG),
	decreaseViewCueOffset: debounce(() => {
		const { viewCueOffset } = get();
		set({ viewCueOffset: Math.max(0, viewCueOffset - 1) });
	}, REFRESH_TIMEOUT_LONG),
	resetViewCueOffset() {
		set({ viewCueOffset: 0 });
	},
	mapViewCueIndex(realIndex?: number, isLast?: boolean): ViewCueIndex {
		if (realIndex === undefined) return undefined;
		const { viewCueOffset } = get();
		const userIndex = realIndex - viewCueOffset * MAX_INDEX_KEY;
		if (MIN_INDEX_KEY <= userIndex && userIndex <= MAX_INDEX_KEY) {
			return userIndex;
		} else if (isLast) {
			return LAST_INDEX_KEY;
		} else if (userIndex === MAX_INDEX_KEY + 1) {
			return VIEW_CUE_NEXT;
		} else if (userIndex === MIN_INDEX_KEY - 1) {
			return VIEW_CUE_PREV;
		}
		return undefined;
	},
	convertBackToRealIndex(
		userIndex: number,
		numOfLeaves: number
	): number | null {
		const { viewCueOffset } = get();
		const realIndex = userIndex + viewCueOffset * MAX_INDEX_KEY;
		if (MIN_INDEX_KEY <= realIndex && realIndex <= numOfLeaves) {
			return realIndex;
		} else {
			return null;
		}
	},
	revealTabOfUserIndex(
		app: App,
		userIndex: number,
		checking: boolean
	): boolean | void {
		const { latestActiveLeaf, viewCueNativeCallbacks } = get();
		if (latestActiveLeaf) {
			const latestParent = latestActiveLeaf.parent;
			const numOfLeaves = latestParent.children.length;
			const realIndex = get().convertBackToRealIndex(
				userIndex,
				numOfLeaves
			);
			if (!realIndex) return;
			const target = latestParent.children[realIndex - 1];
			if (!target) return;
			if (checking) return true;
			set({ latestActiveLeaf: target });
			app.workspace.setActiveLeaf(target, { focus: true });
		} else {
			// Prevent infinite recursion by using a guard
			if (callbackGuard.has(userIndex)) return false;
			const defaultCallback = viewCueNativeCallbacks.get(userIndex);
			if (defaultCallback) {
				callbackGuard.add(userIndex);
				try {
					return defaultCallback(checking);
				} finally {
					callbackGuard.delete(userIndex);
				}
			}
		}
	},
	modifyViewCueCallback(app: App) {
		const nativeCallbacks: ViewCueNativeCallbackMap = new Map();
		for (let index = 1; index < MAX_INDEX_KEY; index++) {
			const commandName = `workspace:goto-tab-${index}`;
			const command = getCommandByName(app, commandName);
			const callback = command?.checkCallback;
			if (command && callback) {
				nativeCallbacks.set(index, callback);
				command.checkCallback = (checking: boolean) => {
					return get().revealTabOfUserIndex(app, index, checking);
				};
			}
		}
		set({ viewCueNativeCallbacks: nativeCallbacks });
	},
	resetViewCueCallback(app: App) {
		const { viewCueNativeCallbacks } = get();
		for (const [index, callback] of viewCueNativeCallbacks) {
			const commandName = `workspace:goto-tab-${index}`;
			const command = getCommandByName(app, commandName);
			if (command) {
				command.checkCallback = callback;
			}
		}
	},
	registerViewCueTab(
		leaf: WorkspaceLeaf,
		tab: HTMLElement | null,
		isFirst: boolean
	) {
		const { viewCueFirstTabs } = get();
		if (isFirst && tab) viewCueFirstTabs.set(leaf.id, tab);
		else viewCueFirstTabs.delete(leaf.id);
		set({ viewCueFirstTabs });
	},
	scorllToViewCueFirstTab(app: App) {
		const { latestActiveLeaf, viewCueFirstTabs } = get();
		let targetTab: HTMLElement | null = null;
		let targetLeaf: WorkspaceLeaf | null = null;
		if (!latestActiveLeaf && viewCueFirstTabs.size === 1) {
			// If latestActiveLeaf is not set and viewCueFirstTabs has only one entry,
			// we should scroll to that tab
			const firstEntry = viewCueFirstTabs.entries().next().value;
			if (!firstEntry) return; // should never happen
			const [id, tab] = firstEntry;
			targetTab = tab;
			targetLeaf = app.workspace.getLeafById(id);
		} else if (latestActiveLeaf) {
			// If latestActiveLeaf is set, we should scroll to the tab that has the
			// same parent as the latestActiveLeaf
			const activeGroup = latestActiveLeaf.parent;
			if (!activeGroup) return;
			for (const [id, tab] of viewCueFirstTabs) {
				const leaf = app.workspace.getLeafById(id);
				if (!leaf || !tab || !leaf.parent) continue;
				if (activeGroup.id === leaf.parent.id) {
					targetTab = tab;
					targetLeaf = leaf;
					break;
				}
			}
		}
		if (targetTab) {
			targetTab.scrollIntoView({
				behavior: "smooth",
				block: "start",
				inline: "nearest",
			});
		}
		if (targetLeaf) {
			targetLeaf.tabHeaderEl.scrollIntoView({
				behavior: "smooth",
				block: "start",
				inline: "start",
			});
			targetLeaf.containerEl.scrollIntoView({
				behavior: "smooth",
				block: "start",
				inline: "start",
			});
		}
	},
	addLinkedGroup(groupID: Identifier, linkedFolder: LinkedFolder) {
		const { linkedGroups } = get();
		linkedGroups.set(groupID, linkedFolder);
		set({ linkedGroups: linkedGroups });
	},
	removeLinkedGroup(group: WorkspaceParent) {
		const { linkedGroups } = get();
		linkedGroups.set(group.id, null);
		group.isLinkedGroup = false;
		group.children.forEach((leaf) => (leaf.isLinkedFile = false));
		set({ linkedGroups: linkedGroups });
	},
	getLinkedFolder(groupID: Identifier) {
		const { linkedGroups: linkedGroups } = get();
		return linkedGroups.get(groupID);
	},
	isLinkedGroup(groupID: Identifier | null) {
		if (!groupID) return false;
		const { linkedGroups } = get();
		return linkedGroups.get(groupID) !== null;
	},
	setGroupViewTypeForCurrentGroup(viewType: GroupViewType) {
		const { latestActiveLeaf } = get();
		if (!latestActiveLeaf) return;
		setGroupViewType(latestActiveLeaf.parent, viewType);
	},
	markScrollableState(target: Identifier | null = null) {
		set({ scrollableState: target });
	},
}));

export const hydrateViewState = () => {
	useViewState.setState({
		collapsedGroups: loadCollapsedGroups(),
		nonEphemeralTabs: loadNonEphemeralTabs(),
	});
};
