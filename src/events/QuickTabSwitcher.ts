import { around } from "monkey-around";
import {
	App,
	Component,
	Platform,
	setIcon,
	setTooltip,
	WorkspaceLeaf,
} from "obsidian";
import ObsidianVerticalTabs from "src/main";
import { t } from "src/i18n";
import { useSettings } from "src/models/PluginContext";
import { useViewState } from "src/models/ViewState";
import { Identifier } from "src/models/VTWorkspace";
import { getGroupContrastColor } from "src/services/Customization";
import { getOpenFileOfLeaf } from "src/services/GetTabs";
import { mirrorIconInto } from "src/services/MirrorIcon";
import { moveTab, moveTabToEnd } from "src/services/MoveTab";
import { closeSpace } from "src/services/SpaceActions";
import {
	getPanesOfSpace,
	RECENT_FILES_SPACE,
	reconcileSpaces,
	reorderSpaces,
	showLeaf,
	spaceStore,
} from "src/stores/SpaceStore";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { startPointerArrange } from "src/utils/PointerArrange";
import { OBSIDIAN_LOGO_SVG } from "src/assets/ObsidianLogo";
import { computeInitialCollapsedSpaces as computeCollapsed, saveRememberedFoldedSpaces as saveFolded } from "./mission-control/folding";
import { buildMruOrder, buildSwitcherModel } from "./mission-control/model";
import { PreviewCache, renderCardPreview } from "./mission-control/preview";
import {
	collectCandidates,
	Direction,
	findEntryCard,
	findSpatialNeighbor,
	getCardBox,
} from "./mission-control/spatial";
import {
	BODY_OVERVIEW_OPEN_CLASS,
	CARDS_PER_FRAME,
	EXIT_ANIMATION_MS,
	GROUP_COLLAPSED_CLASS,
	GroupDomRefs,
	HeldModifier,
	HOLD_DELAY_MS,
	OVERLAY_CLASS,
	PaneDomRefs,
	PARENT_SELECTED_CLASS,
	ROOT_HAS_OVERLAY_CLASS,
	SUBGROUP_SELECTED_CLASS,
	SwitcherController,
	SwitcherGroupEntry,
	SwitcherItem,
	SwitcherMode,
	SwitcherPaneEntry,
	SwitcherSession,
	SWITCHER_SELECTED_CLASS,
	unifiedMissionControlStore,
} from "./mission-control/types";

export { unifiedMissionControlStore };
export type { SwitcherMode };


const controllers = new WeakMap<App, SwitcherController>();

export function triggerQuickSwitcher(
	app: App,
	mode: SwitcherMode,
	commandId?: string
) {
	controllers.get(app)?.trigger(mode, commandId);
}

export function toggleMissionControlOverview(app: App) {
	controllers.get(app)?.toggleOverview();
}

function getHeldModifierFromEvent(
	event: KeyboardEvent | null | undefined
): HeldModifier | null {
	if (!event) return null;
	if (event.ctrlKey) return "Control";
	if (event.altKey) return "Alt";
	if (event.metaKey) return "Meta";
	return null;
}

function isModifierReleased(
	event: KeyboardEvent,
	modifier: HeldModifier | null
): boolean {
	if (!modifier) return false;
	if (modifier === "Control") return event.key === "Control" || !event.ctrlKey;
	if (modifier === "Alt") return event.key === "Alt" || !event.altKey;
	return event.key === "Meta" || !event.metaKey;
}


export function registerQuickTabSwitcherEvents(plugin: ObsidianVerticalTabs) {
	const app = plugin.app;
	let mruSeq = 1;
	const leafMru = new Map<string, number>();
	const previewCache = new PreviewCache();

	let session: SwitcherSession | null = null;
	let activeKeyEvent: KeyboardEvent | null = null;
	let handledCommandEvent: KeyboardEvent | null = null;
	let exitCleanupTimer: number | null = null;
	let isSwitchingProgrammatically = false;
	let suppressActiveLeafCloseUntil = 0;


	const clearExitingOverlays = () => {
		if (exitCleanupTimer !== null) {
			window.clearTimeout(exitCleanupTimer);
			exitCleanupTimer = null;
		}
		const rootEl = app.workspace.rootSplit?.containerEl;
		rootEl?.querySelectorAll(`.${OVERLAY_CLASS}`).forEach((el) => el.remove());
		rootEl?.classList.remove(ROOT_HAS_OVERLAY_CLASS);
	};

	const recordLeafActive = (leaf: WorkspaceLeaf | null) => {
		if (!leaf || !leaf.parent) return;
		if (leaf.getRoot() !== app.workspace.rootSplit) return;
		leafMru.set(leaf.id, mruSeq++);
	};

	const getCurrentActiveLeaf = (): WorkspaceLeaf | null => {
		const activeLeaf = app.workspace.activeLeaf;
		if (
			activeLeaf &&
			activeLeaf.parent &&
			activeLeaf.getRoot() === app.workspace.rootSplit
		) {
			return activeLeaf;
		}
		const latest = useViewState.getState().latestActiveLeaf;
		if (
			latest &&
			latest.parent &&
			latest.getRoot() === app.workspace.rootSplit
		) {
			return latest;
		}
		const { activeSpace, activePane } = spaceStore.getState();
		if (activeSpace) {
			const panes = getPanesOfSpace(app, activeSpace);
			const targetPane =
				panes.find((p) => p.id === activePane[activeSpace]) ?? panes[0];
			if (targetPane) {
				return (
					targetPane.children[targetPane.currentTab] ??
					targetPane.children[0] ??
					null
				);
			}
		}
		return null;
	};

	const computeInitialCollapsedSpaces = (
		groups: SwitcherGroupEntry[],
		activeSpace: Identifier | undefined,
		forCycleMode: boolean
	) => computeCollapsed(app, groups, activeSpace, forCycleMode);
	const saveRememberedFoldedSpaces = (folded: Set<Identifier>) =>
		saveFolded(app, folded);

	// Vertical Tabs X: the title bar's fold/unfold-all button shows what a
	// click will do: unfold everything while anything is folded
	const updateFoldAllButton = (current: SwitcherSession) => {
		const btn = current.overlayEl?.querySelector<HTMLElement>(".vt-umc-fold-all");
		if (!btn) return;
		const anyFolded = current.groups.some((g) =>
			current.collapsedSpaces.has(g.space)
		);
		setIcon(btn, anyFolded ? "chevrons-up-down" : "chevrons-down-up");
		setTooltip(btn, anyFolded ? t("expandAllTooltip") : t("collapseAllTooltip"));
	};

	const applyGroupFoldDom = (current: SwitcherSession) => {
		current.groupDomRefs.forEach((ref) => {
			const collapsed = current.collapsedSpaces.has(ref.space);
			ref.groupEl.classList.toggle(GROUP_COLLAPSED_CLASS, collapsed);
			ref.foldBtnEl.setAttribute("aria-expanded", String(!collapsed));
		});
		updateFoldAllButton(current);
	};

	const scrollSelectionIntoTopView = (
		current: SwitcherSession,
		selected: SwitcherItem,
		smooth: boolean
	) => {
		const overlayEl = current.overlayEl;
		const groupEl = current.groupDomRefs[selected.groupIdx]?.groupEl;
		if (!overlayEl || !groupEl) return;

		// Keep natural position when everything fits on screen
		if (overlayEl.scrollHeight <= overlayEl.clientHeight + 1) {
			return;
		}

		const topbarEl = overlayEl.querySelector<HTMLElement>(".vt-umc-topbar");
		const overlayRect = overlayEl.getBoundingClientRect();
		// Vertical Tabs X: measure where the title bar really ends; on a phone
		// it sits below the status-bar padding, not at the overlay's top edge
		const topClearance =
			(topbarEl
				? topbarEl.getBoundingClientRect().bottom - overlayRect.top
				: 0) + 12;
		const groupRect = groupEl.getBoundingClientRect();
		const cardEl = current.collapsedSpaces.has(selected.space)
			? null
			: selected.cardEl;

		const groupTopInContent =
			groupRect.top - overlayRect.top + overlayEl.scrollTop;
		let desiredScrollTop = Math.max(0, groupTopInContent - topClearance);

		if (cardEl) {
			const cardRect = cardEl.getBoundingClientRect();
			const cardBottomInGroup = cardRect.bottom - groupRect.top;
			const usableHeight = Math.max(
				cardRect.height,
				overlayEl.clientHeight - topClearance - 16
			);
			if (cardBottomInGroup > usableHeight) {
				const cardTopInContent =
					cardRect.top - overlayRect.top + overlayEl.scrollTop;
				desiredScrollTop = Math.max(
					0,
					cardTopInContent - topClearance
				);
			}
		}

		const maxScroll = Math.max(
			0,
			overlayEl.scrollHeight - overlayEl.clientHeight
		);
		overlayEl.scrollTo({
			top: Math.min(desiredScrollTop, maxScroll),
			behavior: smooth ? "smooth" : "auto",
		});
	};

	const applySelectionHighlight = (
		current: SwitcherSession,
		smooth = true,
		fromCycle = false
	) => {
		const selected = current.items[current.selectedItemIdx];
		if (!selected) return;

		if (fromCycle) {
			const mode =
				useSettings.getState().allTabsGroupFoldMode ?? "auto-fold";
			if (mode === "auto-fold") {
				current.groups.forEach((g) => {
					if (g.space === selected.space) {
						current.collapsedSpaces.delete(g.space);
					} else {
						current.collapsedSpaces.add(g.space);
					}
				});
			} else {
				current.collapsedSpaces.delete(selected.space);
			}
		}

		applyGroupFoldDom(current);

		current.items.forEach((item, idx) => {
			item.cardEl?.classList.toggle(
				SWITCHER_SELECTED_CLASS,
				idx === current.selectedItemIdx
			);
		});

		current.groupDomRefs.forEach((ref, gIdx) => {
			const isSelectedGroup = gIdx === selected.groupIdx;
			ref.groupEl.classList.toggle(PARENT_SELECTED_CLASS, isSelectedGroup);
			ref.parentHeaderEl.classList.toggle(
				PARENT_SELECTED_CLASS,
				isSelectedGroup
			);
		});

		current.paneDomRefs.forEach((ref) => {
			ref.subgroupHeaderEl?.classList.toggle(
				SUBGROUP_SELECTED_CLASS,
				ref.pane === selected.pane
			);
		});

		scrollSelectionIntoTopView(current, selected, smooth);
	};

	const removeOverlayDom = (
		current: SwitcherSession,
		immediate = false
	) => {
		const overlayEl = current.overlayEl;
		current.overlayEl = null;
		activeDocument.body.classList.remove(BODY_OVERVIEW_OPEN_CLASS);
		unifiedMissionControlStore.setState({ isOpen: false });
		if (!overlayEl) return;

		const rootEl = app.workspace.rootSplit?.containerEl;
		const reduceMotion = window.matchMedia?.(
			"(prefers-reduced-motion: reduce)"
		).matches;

		if (immediate || reduceMotion) {
			overlayEl.remove();
			rootEl?.classList.remove(ROOT_HAS_OVERLAY_CLASS);
			return;
		}

		overlayEl.classList.add("is-exiting");
		exitCleanupTimer = window.setTimeout(() => {
			exitCleanupTimer = null;
			overlayEl.remove();
			if (!session?.overlayOpen) {
				rootEl?.classList.remove(ROOT_HAS_OVERLAY_CLASS);
			}
		}, EXIT_ANIMATION_MS);
	};

	const cleanupSession = (current: SwitcherSession, immediate = false) => {
		current.disposed = true;
		if (current.holdTimer !== null) {
			window.clearTimeout(current.holdTimer);
			current.holdTimer = null;
		}
		if (current.previewRafId !== null) {
			window.cancelAnimationFrame(current.previewRafId);
			current.previewRafId = null;
		}
		current.previewObserver?.disconnect();
		current.previewObserver = null;
		current.detachListeners?.();
		current.detachListeners = null;
		current.renderComponent?.unload();
		current.renderComponent = null;
		removeOverlayDom(current, immediate);
	};

	const cancelSession = (immediate = false, restoreInitialLeaf = true) => {
		if (!session) return;
		const current = session;
		session = null;
		const restore = current.initialLeaf;
		cleanupSession(current, immediate);
		if (
			restoreInitialLeaf &&
			restore &&
			restore.parent &&
			restore.getRoot() === app.workspace.rootSplit
		) {
			isSwitchingProgrammatically = true;
			try {
				restore.parent.selectTab(restore);
				reconcileSpaces(app, restore);
				showLeaf(app, restore, true);
			} finally {
				isSwitchingProgrammatically = false;
			}
		}
	};

	const commitSession = () => {
		if (!session) return;
		const current = session;
		session = null;
		const selected = current.items[current.selectedItemIdx];
		const target = selected?.leaf ?? null;
		const canActivate =
			!!target && !!target.parent && target.parent.children.includes(target);
		cleanupSession(current, false);
		if (canActivate) {
			isSwitchingProgrammatically = true;
			try {
				target.parent.selectTab(target);
				reconcileSpaces(app, target);
				showLeaf(app, target, true);
				recordLeafActive(target);
			} finally {
				isSwitchingProgrammatically = false;
			}
		}
	};

	// Vertical Tabs X: release preview HTML of deleted/renamed notes and all
	// cached state when the plugin unloads.
	plugin.registerEvent(
		app.vault.on("delete", (file) => previewCache.forget(file.path))
	);
	plugin.registerEvent(
		app.vault.on("rename", (_file, oldPath) => previewCache.forget(oldPath))
	);
	plugin.register(() => {
		previewCache.clear();
		leafMru.clear();
	});

	plugin.registerEvent(
		app.workspace.on("active-leaf-change", (leaf) => {
			if (isSwitchingProgrammatically) return;
			if (session && session.overlayOpen) {
				if (Date.now() < suppressActiveLeafCloseUntil) {
					return;
				}
				// Vertical Tabs X: closing a mobile drawer (swipe) refocuses the tab
				// that was already active; that is not a tab change
				if (leaf && leaf === session.initialLeaf) return;
				if (leaf && leaf.getRoot() === app.workspace.rootSplit) {
					recordLeafActive(leaf);
					cancelSession(false, false);
				}
				return;
			}
			if (!session) {
				recordLeafActive(leaf);
			}
		})
	);

	plugin.app.workspace.onLayoutReady(() => {
		const active = app.workspace.activeLeaf;
		if (active) recordLeafActive(active);
	});

	const renderSingleCardPreview = (
		current: SwitcherSession,
		leaf: WorkspaceLeaf,
		bodyEl: HTMLElement,
		viewIcon: string
	) => renderCardPreview(app, previewCache, current, leaf, bodyEl, viewIcon);

	const rebuildOverlayCards = (current: SwitcherSession) => {
		const rootEl = app.workspace.rootSplit?.containerEl;
		if (!rootEl || current.disposed) return;

		clearExitingOverlays();
		rootEl.classList.add(ROOT_HAS_OVERLAY_CLASS);
		activeDocument.body.classList.add(BODY_OVERVIEW_OPEN_CLASS);

		const doc = rootEl.ownerDocument ?? activeDocument;
		const overlayEl = doc.createElement("div");
		overlayEl.className = OVERLAY_CLASS;

		const rootCs = window.getComputedStyle(rootEl);
		overlayEl.style.setProperty("--vt-mc-inset-top", rootCs.paddingTop || "0px");
		overlayEl.style.setProperty("--vt-mc-inset-right", rootCs.paddingRight || "0px");
		overlayEl.style.setProperty(
			"--vt-mc-inset-bottom",
			rootCs.paddingBottom || "0px"
		);
		overlayEl.style.setProperty("--vt-mc-inset-left", rootCs.paddingLeft || "0px");

		const themeContainer =
			rootEl.querySelector<HTMLElement>(
				".workspace-tabs:not(.vt-space-hidden) .workspace-tab-container"
			) ?? rootEl.querySelector<HTMLElement>(".workspace-tab-container");
		if (themeContainer) {
			const tcCs = window.getComputedStyle(themeContainer);
			if (tcCs.borderRadius) {
				overlayEl.style.setProperty("--vt-mc-radius", tcCs.borderRadius);
			}
			if (tcCs.boxShadow && tcCs.boxShadow !== "none") {
				overlayEl.style.setProperty("--vt-mc-shadow", tcCs.boxShadow);
			}
			if (tcCs.borderStyle && tcCs.borderStyle !== "none") {
				overlayEl.style.setProperty("--vt-mc-border", tcCs.border);
			}
			if (
				tcCs.backgroundColor &&
				tcCs.backgroundColor !== "rgba(0, 0, 0, 0)" &&
				tcCs.backgroundColor !== "transparent"
			) {
				overlayEl.style.setProperty("--vt-mc-bg", tcCs.backgroundColor);
			}
		}

		const topbar = doc.createElement("div");
		topbar.className = "vt-umc-topbar";
		const topLeft = doc.createElement("div");
		topLeft.className = "vt-umc-topbar-left";
		// Vertical Tabs X: the Obsidian logo, animated, in front of the title
		const logoEl = doc.createElement("span");
		logoEl.className = "vt-umc-logo";
		logoEl.setAttribute("aria-hidden", "true");
		const logoSvg = new DOMParser().parseFromString(
			OBSIDIAN_LOGO_SVG,
			"image/svg+xml"
		).documentElement;
		logoEl.appendChild(doc.importNode(logoSvg, true));
		const titleEl = doc.createElement("span");
		titleEl.className = "vt-umc-title";
		titleEl.textContent = t("missionControlView");
		const hintEl = doc.createElement("span");
		hintEl.className = "vt-umc-hint";
		hintEl.textContent = t("missionControlHint");
		topLeft.append(logoEl, titleEl, hintEl);

		const closeBtn = doc.createElement("div");
		closeBtn.className = "vt-umc-close-btn";
		setIcon(closeBtn, "x");
		closeBtn.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
			cancelSession(false);
		});
		const foldAllBtn = doc.createElement("div");
		foldAllBtn.className = "vt-umc-close-btn vt-umc-fold-all";
		foldAllBtn.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
			const anyFolded = current.groups.some((g) =>
				current.collapsedSpaces.has(g.space)
			);
			current.collapsedSpaces = anyFolded
				? new Set()
				: new Set(current.groups.map((g) => g.space));
			if (useSettings.getState().allTabsGroupFoldMode === "remember") {
				saveRememberedFoldedSpaces(current.collapsedSpaces);
			}
			applyGroupFoldDom(current);
		});
		const topRight = doc.createElement("div");
		topRight.className = "vt-umc-topbar-right";
		topRight.append(foldAllBtn, closeBtn);
		topbar.append(topLeft, topRight);

		const groupsWrap = doc.createElement("div");
		groupsWrap.className = "vt-umc-groups";

		const activeLeafNow = app.workspace.activeLeaf;
		const groupDomRefs: GroupDomRefs[] = [];
		const paneDomRefs: PaneDomRefs[] = [];

		current.renderComponent?.unload();
		current.renderComponent = new Component();
		current.renderComponent.load();
		current.previewObserver?.disconnect();
		if (current.previewRafId !== null) {
			window.cancelAnimationFrame(current.previewRafId);
			current.previewRafId = null;
		}

		const pendingTasks = new Map<HTMLElement, () => void>();
		const renderQueue: (() => void)[] = [];
		const pumpRenderQueue = () => {
			current.previewRafId = null;
			if (current.disposed) return;
			let count = 0;
			while (count < CARDS_PER_FRAME && renderQueue.length > 0) {
				const task = renderQueue.shift();
				task?.();
				count++;
			}
			if (renderQueue.length > 0) {
				current.previewRafId = window.requestAnimationFrame(pumpRenderQueue);
			}
		};
		const enqueueRender = (cardEl: HTMLElement) => {
			const task = pendingTasks.get(cardEl);
			if (!task) return;
			pendingTasks.delete(cardEl);
			renderQueue.push(task);
			if (current.previewRafId === null) {
				current.previewRafId = window.requestAnimationFrame(pumpRenderQueue);
			}
		};
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					const el = entry.target as HTMLElement;
					observer.unobserve(el);
					enqueueRender(el);
				}
			},
			{ root: overlayEl, rootMargin: "220px 0px" }
		);
		current.previewObserver = observer;

		const buildDragHandle = (
			onPointerDown: (evt: PointerEvent) => void
		): HTMLElement => {
			const handle = doc.createElement("span");
			handle.className = "vt-umc-drag-handle";
			setIcon(handle, "grip-vertical");
			handle.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
			});
			handle.addEventListener("pointerdown", onPointerDown);
			return handle;
		};

		const refreshOverlayAfterArrange = (
			preferredLeaf?: WorkspaceLeaf | null
		) => {
			if (session !== current || current.disposed) return;
			const targetLeaf =
				preferredLeaf ?? current.items[current.selectedItemIdx]?.leaf;
			const nextModel = buildSwitcherModel(app);
			if (nextModel.items.length === 0) {
				cancelSession(false, false);
				return;
			}
			current.groups = nextModel.groups;
			current.allPanes = nextModel.allPanes;
			current.items = nextModel.items;
			const matchIdx = targetLeaf
				? current.items.findIndex((it) => it.leaf === targetLeaf)
				: -1;
			current.selectedItemIdx =
				matchIdx >= 0
					? matchIdx
					: Math.min(current.selectedItemIdx, current.items.length - 1);
			current.mruOrder = buildMruOrder(current.items, current.initialLeaf, leafMru);
			const mruIdx = current.mruOrder.indexOf(current.selectedItemIdx);
			current.mruCursor = mruIdx >= 0 ? mruIdx : 0;
			rebuildOverlayCards(current);
		};

		const detachAndRefresh = (performDetach: () => void) => {
			suppressActiveLeafCloseUntil = Date.now() + 250;
			isSwitchingProgrammatically = true;
			try {
				performDetach();
				reconcileSpaces(app);
				tabCacheStore.getActions().refresh(app);
			} finally {
				isSwitchingProgrammatically = false;
			}
			if (session === current) {
				refreshOverlayAfterArrange();
			}
		};

		const buildCardsGrid = (paneEntry: SwitcherPaneEntry): HTMLElement => {
			const gridEl = doc.createElement("div");
			gridEl.className = "vt-umc-grid";

			paneEntry.leaves.forEach((leaf) => {
				const itemIdx = current.items.findIndex((it) => it.leaf === leaf);
				const cardEl = doc.createElement("div");
				cardEl.className = "vt-umc-card";
				cardEl.dataset.leafId = leaf.id;
				if (leaf === activeLeafNow) {
					cardEl.classList.add("is-active-leaf");
				}

				const cardHeader = doc.createElement("div");
				cardHeader.className = "vt-umc-card-header";

				const cardGrip = buildDragHandle((evt) => {
					startPointerArrange({
						event: evt,
						sourceId: leaf.id,
						sourceEl: cardEl,
						getTargets: () =>
							Array.from(
								overlayEl.querySelectorAll<HTMLElement>(
									".vt-umc-card[data-leaf-id]"
								)
							).map((el) => ({
								id: el.dataset.leafId || "",
								el,
								axis: "2d" as const,
							})),
						onDrop: (srcId, dstId, insertAfter) => {
							const srcLeaf = app.workspace.getLeafById(srcId);
							const dstLeaf = app.workspace.getLeafById(dstId);
							if (!srcLeaf || !dstLeaf || !dstLeaf.parent) return;
							const dstParent = dstLeaf.parent;
							const dstIdx = dstParent.children.indexOf(dstLeaf);
							if (insertAfter) {
								const nextLeaf = dstParent.children[dstIdx + 1];
								if (nextLeaf) {
									moveTab(app, srcId, nextLeaf.id);
								} else {
									moveTabToEnd(app, srcId, dstParent);
								}
							} else {
								moveTab(app, srcId, dstId);
							}
							tabCacheStore.getActions().refresh(app);
							refreshOverlayAfterArrange(srcLeaf);
						},
					});
				});

				const iconWrap = doc.createElement("span");
				iconWrap.className = "vt-umc-card-icon";
				const viewIcon =
					(
						leaf.view as { getIcon?: () => string } | undefined
					)?.getIcon?.() || "file";
				if (!mirrorIconInto(iconWrap, leaf.tabHeaderInnerIconEl)) {
					setIcon(iconWrap, viewIcon);
				}

				const openFile = getOpenFileOfLeaf(app, leaf);
				const cardTitle = doc.createElement("span");
				cardTitle.className = "vt-umc-card-title";
				cardTitle.textContent = openFile
					? openFile.basename
					: leaf.getDisplayText() || t("newTab");

				cardHeader.append(cardGrip, iconWrap, cardTitle);

				if (leaf.pinned) {
					const pinEl = doc.createElement("span");
					pinEl.className = "vt-umc-card-pin";
					setIcon(pinEl, "pin");
					cardHeader.append(pinEl);
				}

				const cardClose = doc.createElement("span");
				cardClose.className = "vt-umc-card-close";
				setIcon(cardClose, "x");
				cardClose.addEventListener("click", (e) => {
					e.preventDefault();
					e.stopPropagation();
					detachAndRefresh(() => leaf.detach());
				});
				cardHeader.append(cardClose);

				const bodyEl = doc.createElement("div");
				bodyEl.className = "vt-umc-card-body is-empty-preview";
				setIcon(bodyEl, viewIcon);

				cardEl.append(cardHeader, bodyEl);
				cardEl.addEventListener("click", (e) => {
					e.preventDefault();
					e.stopPropagation();
					if (itemIdx >= 0) {
						current.selectedItemIdx = itemIdx;
						commitSession();
					}
				});

				pendingTasks.set(cardEl, () => {
					void renderSingleCardPreview(current, leaf, bodyEl, viewIcon);
				});
				observer.observe(cardEl);

				if (itemIdx >= 0 && current.items[itemIdx]) {
					current.items[itemIdx].cardEl = cardEl;
				}
				gridEl.append(cardEl);
			});

			return gridEl;
		};

		const toggleGroupFold = (spaceId: Identifier) => {
			if (current.collapsedSpaces.has(spaceId)) {
				current.collapsedSpaces.delete(spaceId);
			} else {
				current.collapsedSpaces.add(spaceId);
			}
			if (useSettings.getState().allTabsGroupFoldMode === "remember") {
				saveRememberedFoldedSpaces(current.collapsedSpaces);
			}
			applyGroupFoldDom(current);
		};

		current.groups.forEach((group, groupIdx) => {
			const isCollapsed = current.collapsedSpaces.has(group.space);
			const groupEl = doc.createElement("div");
			groupEl.className = "vt-umc-group";
			groupEl.classList.toggle(GROUP_COLLAPSED_CLASS, isCollapsed);
			groupEl.dataset.spaceId = group.space;
			if (group.space !== RECENT_FILES_SPACE) {
				groupEl.dataset.movable = "true";
			}
			if (group.color) {
				groupEl.style.setProperty("--vt-parent-color", group.color);
			}

			const parentHeaderEl = doc.createElement("div");
			parentHeaderEl.className = "vt-umc-parent-header";
			if (group.space !== RECENT_FILES_SPACE) {
				const groupGrip = buildDragHandle((evt) => {
					startPointerArrange({
						event: evt,
						sourceId: group.space,
						sourceEl: groupEl,
						getTargets: () =>
							Array.from(
								overlayEl.querySelectorAll<HTMLElement>(
									'.vt-umc-group[data-movable="true"]'
								)
							).map((el) => ({
								id: el.dataset.spaceId || "",
								el,
								axis: "y" as const,
							})),
						onDrop: (srcSpace, dstSpace, insertAfter) => {
							reorderSpaces(srcSpace, dstSpace, insertAfter);
							refreshOverlayAfterArrange();
						},
					});
				});
				parentHeaderEl.append(groupGrip);
			}
			const foldBtnEl = doc.createElement("span");
			foldBtnEl.className = "vt-umc-fold-btn";
			foldBtnEl.setAttribute("aria-expanded", String(!isCollapsed));
			setIcon(foldBtnEl, "chevron-down");
			foldBtnEl.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				toggleGroupFold(group.space);
			});

			const dot = doc.createElement("span");
			dot.className = "vt-umc-parent-dot";
			if (group.color) {
				dot.style.setProperty("--vt-parent-color", group.color);
			}
			const parentTitleEl = doc.createElement("span");
			parentTitleEl.className = "vt-umc-parent-title";
			parentTitleEl.textContent = group.title;
			const totalTabsInGroup = group.panes.reduce(
				(sum, p) => sum + p.leaves.length,
				0
			);
			const parentCountEl = doc.createElement("span");
			parentCountEl.className = "vt-umc-parent-count";
			parentCountEl.textContent = String(totalTabsInGroup);
			const parentCloseBtn = doc.createElement("span");
			parentCloseBtn.className = "vt-umc-parent-close";
			parentCloseBtn.setAttribute("aria-label", t("closeGroup"));
			setIcon(parentCloseBtn, "x");
			parentCloseBtn.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				detachAndRefresh(() => closeSpace(app, group.space));
			});
			parentHeaderEl.append(
				foldBtnEl,
				dot,
				parentTitleEl,
				parentCountEl,
				parentCloseBtn
			);

			parentHeaderEl.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				toggleGroupFold(group.space);
			});

			groupEl.append(parentHeaderEl);

			const groupBodyEl = doc.createElement("div");
			groupBodyEl.className = "vt-umc-group-body";

			const showSubGroupHeaders =
				group.space !== RECENT_FILES_SPACE && group.panes.length > 1;

			if (!showSubGroupHeaders) {
				group.panes.forEach((paneEntry) => {
					const gridEl = buildCardsGrid(paneEntry);
					groupBodyEl.append(gridEl);
					paneDomRefs.push({
						pane: paneEntry.pane,
						groupIdx,
						subgroupHeaderEl: null,
					});
				});
			} else {
				const subgroupsWrap = doc.createElement("div");
				subgroupsWrap.className = "vt-umc-subgroups";

				group.panes.forEach((paneEntry) => {
					const subEl = doc.createElement("div");
					subEl.className = "vt-umc-subgroup";
					subEl.dataset.subGroupId = paneEntry.subGroupId;
					const fg = getGroupContrastColor(paneEntry.color);
					if (paneEntry.color) {
						subEl.style.setProperty("--vt-custom-color", paneEntry.color);
					}
					if (fg) {
						subEl.style.setProperty("--vt-group-fg", fg);
					}

					const subHeaderEl = doc.createElement("div");
					subHeaderEl.className = "vt-umc-subgroup-header";
					const subGrip = buildDragHandle((evt) => {
						startPointerArrange({
							event: evt,
							sourceId: paneEntry.subGroupId,
							sourceEl: subEl,
							getTargets: () =>
								Array.from(
									subgroupsWrap.querySelectorAll<HTMLElement>(
										".vt-umc-subgroup[data-sub-group-id]"
									)
								).map((el) => ({
									id: el.dataset.subGroupId || "",
									el,
									axis: "y" as const,
								})),
							onDrop: (srcSgId, dstSgId, insertAfter) => {
								const srcEntry = group.panes.find(
									(p) => p.subGroupId === srcSgId
								);
								const dstEntry = group.panes.find(
									(p) => p.subGroupId === dstSgId
								);
								if (!srcEntry || !dstEntry) return;
								const { groupIDs, actions } =
									tabCacheStore.getState();
								if (insertAfter) {
									const dstLastId =
										dstEntry.paneIds[
											dstEntry.paneIds.length - 1
										];
									const dstIdx = dstLastId
										? groupIDs.indexOf(dstLastId)
										: -1;
									const afterTarget =
										dstIdx >= 0
											? groupIDs[dstIdx + 1]
											: undefined;
									srcEntry.paneIds.forEach((pid) => {
										if (afterTarget) {
											actions.moveGroupBefore(
												pid,
												afterTarget
											);
										} else {
											actions.moveGroupToEnd(pid);
										}
									});
								} else {
									const targetId = dstEntry.paneIds[0];
									if (!targetId) return;
									srcEntry.paneIds.forEach((pid) =>
										actions.moveGroupBefore(pid, targetId)
									);
								}
								refreshOverlayAfterArrange(
									srcEntry.leaves[0] ?? null
								);
							},
						});
					});
					const subTitleEl = doc.createElement("span");
					subTitleEl.textContent = paneEntry.title;
					subTitleEl.style.marginInlineEnd = "auto";
					const subCountEl = doc.createElement("span");
					subCountEl.className = "vt-umc-subgroup-count";
					subCountEl.textContent = String(paneEntry.leaves.length);
					const subCloseBtn = doc.createElement("span");
					subCloseBtn.className = "vt-umc-subgroup-close";
					subCloseBtn.setAttribute("aria-label", t("closeGroup"));
					setIcon(subCloseBtn, "x");
					subCloseBtn.addEventListener("click", (e) => {
						e.preventDefault();
						e.stopPropagation();
						detachAndRefresh(() =>
							[...paneEntry.leaves].forEach((leaf) =>
								leaf.detach()
							)
						);
					});
					subHeaderEl.append(subGrip, subTitleEl, subCountEl, subCloseBtn);

					subHeaderEl.addEventListener("click", (e) => {
						e.preventDefault();
						e.stopPropagation();
						const firstIdx = current.items.findIndex(
							(it) => it.pane === paneEntry.pane
						);
						if (firstIdx >= 0) {
							current.selectedItemIdx = firstIdx;
							commitSession();
						}
					});

					const gridEl = buildCardsGrid(paneEntry);
					subEl.append(subHeaderEl, gridEl);
					subgroupsWrap.append(subEl);
					paneDomRefs.push({
						pane: paneEntry.pane,
						groupIdx,
						subgroupHeaderEl: subHeaderEl,
					});
				});

				groupBodyEl.append(subgroupsWrap);
			}

			groupEl.append(groupBodyEl);
			groupsWrap.append(groupEl);
			groupDomRefs.push({
				space: group.space,
				groupEl,
				parentHeaderEl,
				foldBtnEl,
			});
		});

		overlayEl.append(topbar, groupsWrap);
		rootEl.append(overlayEl);

		current.overlayEl = overlayEl;
		current.groupDomRefs = groupDomRefs;
		current.paneDomRefs = paneDomRefs;
		updateFoldAllButton(current);
		unifiedMissionControlStore.setState({ isOpen: true });
		applySelectionHighlight(current, false);
	};

	const openOverlay = () => {
		if (!session) return;
		if (session.holdTimer !== null) {
			window.clearTimeout(session.holdTimer);
			session.holdTimer = null;
		}
		if (!session.overlayOpen) {
			session.overlayOpen = true;
			rebuildOverlayCards(session);
		} else {
			applySelectionHighlight(session, false);
		}
	};

	const syncMruCursorToSelection = (current: SwitcherSession) => {
		const mruIdx = current.mruOrder.indexOf(current.selectedItemIdx);
		if (mruIdx >= 0) current.mruCursor = mruIdx;
	};

	const stepMru = (delta: number) => {
		if (!session || session.mruOrder.length === 0) return;
		const len = session.mruOrder.length;
		session.mruCursor = (session.mruCursor + delta + len) % len;
		const nextIdx = session.mruOrder[session.mruCursor];
		if (typeof nextIdx !== "number") return;
		session.selectedItemIdx = nextIdx;
		if (session.overlayOpen) {
			applySelectionHighlight(session, true, true);
		}
	};

	const stepLinear = (delta: number) => {
		if (!session || session.items.length === 0) return;
		const len = session.items.length;
		session.selectedItemIdx = (session.selectedItemIdx + delta + len) % len;
		syncMruCursorToSelection(session);
		if (session.overlayOpen) {
			applySelectionHighlight(session, true, true);
		}
	};

	const selectItem = (current: SwitcherSession, idx: number) => {
		current.selectedItemIdx = idx;
		syncMruCursorToSelection(current);
		applySelectionHighlight(current, true, true);
	};

	const moveSpatial = (dir: Direction) => {
		if (!session || session.items.length === 0) return;
		const current = session;
		const selected = current.items[current.selectedItemIdx];
		if (!selected) return;
		const backwards = dir === "left" || dir === "up";

		const originBox = getCardBox(selected, current.collapsedSpaces);
		if (!originBox) {
			stepLinear(backwards ? -1 : 1);
			return;
		}

		const candidates = collectCandidates(
			current.items,
			current.collapsedSpaces,
			(_, idx) => idx !== current.selectedItemIdx
		);
		const neighbor = findSpatialNeighbor(originBox, candidates, dir);
		if (neighbor) {
			selectItem(current, neighbor.idx);
			return;
		}
		if (dir === "left" || dir === "right") {
			stepLinear(backwards ? -1 : 1);
			return;
		}

		// Cross into the next folded parent group vertically when none is visible in direction
		if (current.groups.length > 1) {
			const deltaGroup = dir === "down" ? 1 : -1;
			const lenG = current.groups.length;
			for (let offset = 1; offset < lenG; offset++) {
				const targetGroupIdx =
					(selected.groupIdx + deltaGroup * offset + lenG) % lenG;
				const targetGroup = current.groups[targetGroupIdx];
				if (!targetGroup || !current.collapsedSpaces.has(targetGroup.space)) {
					continue;
				}
				const foldMode =
					useSettings.getState().allTabsGroupFoldMode ?? "auto-fold";
				if (foldMode === "auto-fold") {
					current.groups.forEach((g) => {
						if (g.space === targetGroup.space) {
							current.collapsedSpaces.delete(g.space);
						} else {
							current.collapsedSpaces.add(g.space);
						}
					});
				} else {
					current.collapsedSpaces.delete(targetGroup.space);
				}
				applyGroupFoldDom(current);

				const targetCards = collectCandidates(
					current.items,
					current.collapsedSpaces,
					(item) => item.groupIdx === targetGroupIdx
				);
				const pick = findEntryCard(originBox, targetCards, dir);
				if (pick) {
					selectItem(current, pick.idx);
					return;
				}
			}
		}

		stepLinear(dir === "down" ? 1 : -1);
	};

	const handleActiveSessionKeydown = (event: KeyboardEvent): boolean => {
		if (!session) return false;

		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			cancelSession(false);
			return true;
		}

		if (event.key === "Enter" && session.overlayOpen) {
			event.preventDefault();
			event.stopPropagation();
			commitSession();
			return true;
		}

		if (
			session.triggerMode === "overview" &&
			event.key === "Tab" &&
			event.ctrlKey &&
			event.shiftKey &&
			!event.altKey &&
			!event.metaKey &&
			!hasCustomCtrlTabHotkey(true)
		) {
			event.preventDefault();
			event.stopPropagation();
			cancelSession(false);
			return true;
		}

		if (
			event.key === "Tab" &&
			(session.triggerMode === "overview" ||
				(session.modifier === "Control" && event.ctrlKey) ||
				(session.modifier === "Alt" && event.altKey) ||
				(session.modifier === "Meta" && event.metaKey))
		) {
			event.preventDefault();
			event.stopPropagation();
			if (!session.overlayOpen) openOverlay();
			if (session.triggerMode === "hold") {
				stepMru(event.shiftKey ? -1 : 1);
			} else {
				stepLinear(event.shiftKey ? -1 : 1);
			}
			return true;
		}

		if (
			event.key === "ArrowRight" ||
			event.key === "ArrowLeft" ||
			event.key === "ArrowUp" ||
			event.key === "ArrowDown"
		) {
			if (!session.overlayOpen && !getHeldModifierFromEvent(event)) {
				return false;
			}
			event.preventDefault();
			event.stopPropagation();
			if (!session.overlayOpen) openOverlay();
			const dir =
				event.key === "ArrowRight"
					? "right"
					: event.key === "ArrowLeft"
						? "left"
						: event.key === "ArrowUp"
							? "up"
							: "down";
			moveSpatial(dir);
			return true;
		}

		return false;
	};

	const attachHoldListeners = (newSession: SwitcherSession) => {
		const win = activeWindow;
		const doc = activeDocument;
		const onKeyUp = (event: KeyboardEvent) => {
			if (session !== newSession) return;
			if (isModifierReleased(event, newSession.modifier)) {
				commitSession();
			}
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (session !== newSession) return;
			if (event.defaultPrevented) return;
			handleActiveSessionKeydown(event);
		};
		const onBlur = () => {
			if (session === newSession && newSession.modifier !== null) {
				commitSession();
			}
		};
		const onSidebarTabClick = (event: MouseEvent) => {
			if (session !== newSession || !newSession.overlayOpen) return;
			const target = event.target as HTMLElement | null;
			if (!target) return;
			if (target.closest(".clickable-icon, .action-button")) return;
			if (
				target.closest(
					".obsidian-vertical-tabs-container .tree-item.is-tab > .tree-item-self"
				)
			) {
				// Let the tab click activate that tab, then close Mission Control
				window.setTimeout(() => {
					if (session === newSession) {
						cancelSession(false, false);
					}
				}, 0);
			}
		};

		win.addEventListener("keyup", onKeyUp, { capture: true });
		win.addEventListener("keydown", onKeyDown, { capture: true });
		win.addEventListener("blur", onBlur);
		doc.addEventListener("click", onSidebarTabClick, { capture: true });

		return () => {
			win.removeEventListener("keyup", onKeyUp, { capture: true });
			win.removeEventListener("keydown", onKeyDown, { capture: true });
			win.removeEventListener("blur", onBlur);
			doc.removeEventListener("click", onSidebarTabClick, {
				capture: true,
			});
		};
	};

	const detectHotkeyFallbackModifier = (
		commandId?: string
	): HeldModifier | null => {
		if (!commandId) return null;
		const mgr = (
			app as unknown as {
				hotkeyManager?: {
					getHotkeys?: (
						id: string
					) => { modifiers?: string[]; key?: string }[];
				};
			}
		).hotkeyManager;
		const hotkeys = mgr?.getHotkeys?.(commandId);
		const mods = hotkeys?.[0]?.modifiers;
		if (!mods || mods.length === 0) return null;
		if (mods.includes("Ctrl")) return "Control";
		if (mods.includes("Alt")) return "Alt";
		if (mods.includes("Meta")) return "Meta";
		if (mods.includes("Mod")) return Platform.isMacOS ? "Meta" : "Control";
		return null;
	};

	const hasCustomCtrlTabHotkey = (reverse: boolean): boolean => {
		const mgr = (
			app as unknown as {
				hotkeyManager?: {
					getHotkeys?: (
						id: string
					) => { modifiers?: string[]; key?: string }[];
				};
			}
		).hotkeyManager;
		if (!mgr?.getHotkeys) return false;
		const ids = [
			`${plugin.manifest.id}:quick-switcher-tabs`,
			`${plugin.manifest.id}:mission-control-overview`,
		];
		return ids.some((id) =>
			(mgr.getHotkeys?.(id) ?? []).some((hk) => {
				if (hk.key?.toLowerCase() !== "tab") return false;
				const mods = hk.modifiers ?? [];
				const hasCtrl = mods.includes("Ctrl");
				const hasShift = mods.includes("Shift");
				return (
					hasCtrl &&
					hasShift === reverse &&
					!mods.includes("Alt") &&
					!mods.includes("Meta") &&
					!mods.includes("Mod")
				);
			})
		);
	};

	const createSession = (
		triggerMode: SwitcherMode,
		model: {
			groups: SwitcherGroupEntry[];
			allPanes: SwitcherPaneEntry[];
			items: SwitcherItem[];
		},
		initialLeaf: WorkspaceLeaf | null,
		mruOrder: number[],
		mruCursor: number,
		selectedItemIdx: number,
		modifier: HeldModifier | null,
		forCycleMode: boolean
	): SwitcherSession => {
		// Forget MRU entries of tabs that have been closed since the last session
		if (leafMru.size > model.items.length) {
			const live = new Set(model.items.map((item) => item.leaf.id));
			for (const id of leafMru.keys()) {
				if (!live.has(id)) leafMru.delete(id);
			}
		}
		const initialSpace =
			model.items[selectedItemIdx]?.space ?? model.groups[0]?.space;
		return {
			triggerMode,
			groups: model.groups,
			items: model.items,
			allPanes: model.allPanes,
			mruOrder,
			mruCursor,
			collapsedSpaces: computeInitialCollapsedSpaces(
				model.groups,
				initialSpace,
				forCycleMode
			),
			selectedItemIdx,
			initialLeaf,
			modifier,
			overlayOpen: false,
			holdTimer: null,
			overlayEl: null,
			renderComponent: null,
			previewObserver: null,
			previewRafId: null,
			groupDomRefs: [],
			paneDomRefs: [],
			detachListeners: null,
			disposed: false,
		};
	};

	const startHoldOrAdvance = (
		modifier: HeldModifier | null,
		reverse: boolean
	) => {
		if (!useSettings.getState().quickTabSwitcher) return;

		if (!session) {
			const model = buildSwitcherModel(app);
			if (model.items.length === 0) return;
			if (model.items.length < 2 && modifier !== null) return;

			const initialLeaf = getCurrentActiveLeaf();
			const mruOrder = buildMruOrder(model.items, initialLeaf, leafMru);
			const mruCursor =
				mruOrder.length > 1
					? reverse
						? mruOrder.length - 1
						: 1
					: 0;
			const selectedItemIdx = mruOrder[mruCursor] ?? 0;

			const newSession = createSession(
				"hold",
				model,
				initialLeaf,
				mruOrder,
				mruCursor,
				selectedItemIdx,
				modifier,
				true
			);
			session = newSession;
			newSession.detachListeners = attachHoldListeners(newSession);

			if (modifier === null) {
				openOverlay();
			} else {
				newSession.holdTimer = window.setTimeout(() => {
					if (session === newSession) openOverlay();
				}, HOLD_DELAY_MS);
			}
		} else {
			if (!session.overlayOpen) openOverlay();
			stepMru(reverse ? -1 : 1);
		}
	};

	const openOverviewInteractive = () => {
		if (session) {
			cancelSession(false);
			return;
		}
		// Vertical Tabs X: on a phone the sidebar drawer covers the editor;
		// close it so All Tabs opens centred over the editor
		if (Platform.isPhone) {
			const { leftSplit, rightSplit } = app.workspace;
			for (const drawer of [leftSplit, rightSplit]) {
				if (!drawer.collapsed) drawer.collapse();
			}
			suppressActiveLeafCloseUntil = Date.now() + 800;
		}
		const model = buildSwitcherModel(app);
		if (model.items.length === 0) return;
		const initialLeaf = getCurrentActiveLeaf();
		const mruOrder = buildMruOrder(model.items, initialLeaf, leafMru);
		const activeIdx = initialLeaf
			? model.items.findIndex((it) => it.leaf === initialLeaf)
			: -1;
		const selectedItemIdx = activeIdx >= 0 ? activeIdx : 0;
		const mruCursor = Math.max(0, mruOrder.indexOf(selectedItemIdx));

		const newSession = createSession(
			"overview",
			model,
			initialLeaf,
			mruOrder,
			mruCursor,
			selectedItemIdx,
			null,
			false
		);
		session = newSession;
		newSession.detachListeners = attachHoldListeners(newSession);
		openOverlay();
	};

	controllers.set(app, {
		trigger: (mode, commandId) => {
			if (!useSettings.getState().quickTabSwitcher) return;
			const keyEvt = activeKeyEvent;
			if (keyEvt) handledCommandEvent = keyEvt;
			if (mode === "overview") {
				if (session && session.triggerMode === "hold") {
					if (!session.overlayOpen) openOverlay();
					stepMru(-1);
					return;
				}
				openOverviewInteractive();
				return;
			}
			const modifier = keyEvt
				? getHeldModifierFromEvent(keyEvt)
				: detectHotkeyFallbackModifier(commandId);
			startHoldOrAdvance(modifier, !!keyEvt?.shiftKey);
		},
		toggleOverview: openOverviewInteractive,
	});
	plugin.register(() => controllers.delete(app));

	const rootScope = (
		app.keymap as unknown as { rootScope?: Record<string, unknown> }
	)?.rootScope;
	const scopeProto = rootScope ? Object.getPrototypeOf(rootScope) : null;
	if (scopeProto && typeof scopeProto.handleKey === "function") {
		plugin.register(
			around(scopeProto as { handleKey: (...args: unknown[]) => unknown }, {
				handleKey(next) {
					return function (
						this: unknown,
						evt: unknown,
						ctx: unknown
					) {
						if (!(evt instanceof KeyboardEvent)) {
							return next.call(this, evt, ctx);
						}
						if (evt.defaultPrevented) {
							return next.call(this, evt, ctx);
						}

						if (session && handleActiveSessionKeydown(evt)) {
							return false;
						}

						if (
							!session &&
							useSettings.getState().quickTabSwitcher &&
							evt.key === "Tab" &&
							evt.ctrlKey &&
							!evt.altKey &&
							!evt.metaKey &&
							!hasCustomCtrlTabHotkey(evt.shiftKey)
						) {
							evt.preventDefault();
							evt.stopPropagation();
							if (evt.shiftKey) {
								openOverviewInteractive();
							} else {
								startHoldOrAdvance("Control", false);
							}
							return false;
						}

						const prevKeyEvent = activeKeyEvent;
						activeKeyEvent = evt;
						try {
							const result = next.call(this, evt, ctx);
							if (handledCommandEvent === evt) {
								handledCommandEvent = null;
								return false;
							}
							return result;
						} finally {
							activeKeyEvent = prevKeyEvent;
						}
					};
				},
			})
		);
	}

	plugin.register(() => {
		cancelSession(true, false);
		clearExitingOverlays();
	});
}
