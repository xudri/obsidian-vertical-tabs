import {
	FileView,
	ItemView,
	MarkdownView,
	OpenViewState,
	Plugin,
	TFile,
	View,
	Workspace,
	WorkspaceLeaf,
	WorkspaceParent,
	addIcon,
	Platform,
	requireApiVersion,
} from "obsidian";
import {
	VerticalTabsView,
	VERTICAL_TABS_VIEW,
} from "src/views/VerticalTabsView";
import {
	DEFAULT_SETTINGS,
	Settings,
	validateAndNormalizeSettings,
} from "./models/PluginSettings";
import { around } from "monkey-around";
import { ZOOM_FACTOR_TOLERANCE } from "./services/TabZoom";
import { hydrateViewState, useViewState } from "./models/ViewState";
import { hydrateTabCacheStore, tabCacheStore } from "./stores/TabCacheStore";
import { ObsidianVerticalTabsSettingTab } from "./views/SettingTab";
import { loadDisableOnThisDevice, useSettings } from "./models/PluginContext";
import {
	patchQuickSwitcher,
	initEphemeralTabs,
} from "./services/EphemeralTabs";
import { linkTasksStore } from "./stores/LinkTaskStore";
import { parseLink } from "./services/ParseLink";
import {
	SAFE_DETACH_TIMEOUT,
	safeDetach,
	TabClosingBehavior,
} from "./services/CloseTabs";
import { REFRESH_TIMEOUT_LONG } from "./constants/Timeouts";
import { VERTICAL_TABS_ICON } from "./icon";
import { getOpenFileOfLeaf } from "./services/GetTabs";
import { managedLeafStore } from "./stores/ManagedLeafStore";
import { isHoverEditorEnabled } from "./services/HoverEditorTabs";
import {
	refreshExtraHeaderButtons,
	removeAllExtraHeaderButtons,
} from "./services/ExtraHeaderButtons";
import { removeAllMissionControlToggles } from "./services/MissionControlToggle";
import { patchLayoutRestore } from "./services/LayoutRestore";
import { patchStartupSnapshot } from "./services/StartupSnapshot";
import { registerMobileTabSwitcher } from "./services/MobileTabSwitcher";
import { registerGroupSync } from "./services/GroupSync";
import { initRecentFiles } from "./stores/RecentFilesStore";
import {
	closeLegacyRecentFilesGroup,
	unloadSpaceTabs,
} from "./services/SpaceActions";
import { ViewEphemeralState } from "obsidian-typings";
import { applyTabTitle } from "./services/Customization";
import { localStorageService } from "./stores/LocalStorageService";
import { metadataService } from "./stores/TabMetadataService";
import {
	disableUniversalCanSplit,
	enableUniversalCanSplit,
	patchPlatformCanSplit,
	runWithCanSplit,
} from "./services/PlatformCanSplit";
import { registerCommands } from "./commands";
import { registerEvents } from "./events";
import { moveSelfToNewGroupAndHide } from "src/services/MoveTab";
import { autoRefresh } from "src/services/Refresh";
import { eventBindingService } from "./stores/EventBindingService";
import { DragDetectionService } from "./services/DragDetection";
import { refreshSelfVisibilityLabels } from "./services/HorizontalTabVisibility";
import {
	clearSpaceVisibility,
	hydrateSpaceStore,
	reconcileSpaces,
	restoreSuspendedSpaces,
	suspendHiddenSpaces,
	spaceStore,
} from "./stores/SpaceStore";

export default class ObsidianVerticalTabs extends Plugin {
	settings: Settings = DEFAULT_SETTINGS;
	dragDetectionService: DragDetectionService | null = null;
	private readyFrameId: number | null = null;
	private readyFallbackTimer: number | null = null;

	async onload() {
		this.register(patchPlatformCanSplit());
		enableUniversalCanSplit();
		addIcon("vertical-tabs", VERTICAL_TABS_ICON);
		await this.loadSettings();
		metadataService.setApp(this.app);
		await this.setupLocalStorageService();
		const disableOnThisDevice = loadDisableOnThisDevice();
		if (disableOnThisDevice) {
			disableUniversalCanSplit();
			void useSettings.getState().loadSettings(this);
			this.addSettingTab(
				new ObsidianVerticalTabsSettingTab(this.app, this)
			);
			return;
		}
		this.registerView(
			VERTICAL_TABS_VIEW,
			(leaf) => new VerticalTabsView(leaf, this)
		);
		this.registerHoverLinkSource("vertical-tabs", {
			defaultMod: true,
			display: "Vertical Tabs X",
		});
		registerEvents(this);
		this.registerSpaceEvents();
		registerMobileTabSwitcher(this);
		initRecentFiles(this.app.appId);
		// Groups work like workspaces: the group you leave unloads its tabs
		this.register(
			spaceStore.subscribe((state, prev) => {
				const left = prev.activeSpace;
				if (left && left !== state.activeSpace) {
					window.setTimeout(
						() => void unloadSpaceTabs(this.app, left),
						150
					);
				}
			})
		);
		const groupSync = registerGroupSync(this);
		registerCommands(this);
		await this.patchViews();
		this.addSettingTab(new ObsidianVerticalTabsSettingTab(this.app, this));
		await this.initialize();
		this.app.workspace.onLayoutReady(() => {
			void (async () => {
				try {
					disableUniversalCanSplit();
					await this.openVerticalTabs();
					if (this.settings.backgroundMode) {
						void moveSelfToNewGroupAndHide(this.app);
					}
					reconcileSpaces(this.app);
					if (this.settings.enableTabZoom) {
						this.syncAllTabZooms();
					}
					autoRefresh(this);

					let readyFlushed = false;
					const flushReady = () => {
						if (readyFlushed) return;
						readyFlushed = true;
						if (this.readyFrameId !== null) {
							window.cancelAnimationFrame(this.readyFrameId);
							this.readyFrameId = null;
						}
						if (this.readyFallbackTimer !== null) {
							window.clearTimeout(this.readyFallbackTimer);
							this.readyFallbackTimer = null;
						}
						void this.updateViewStates().then(() => {
							this.toggle("vt-ready", true);
							window.dispatchEvent(new Event("resize"));
						});
					};
					this.readyFrameId = window.requestAnimationFrame(flushReady);
					this.readyFallbackTimer = window.setTimeout(flushReady, 100);

					const restored = await restoreSuspendedSpaces(
						this.app,
						async (paneId, title) => {
							await tabCacheStore
								.getActions()
								.saveGroupMetadata(paneId, { title });
						},
						runWithCanSplit
					);
					if (restored) {
						reconcileSpaces(this.app);
						if (this.settings.enableTabZoom) {
							this.syncAllTabZooms();
						}
						autoRefresh(this);
					}
					window.setTimeout(() => {
						useViewState
							.getState()
							.refreshToggleButtons(this.app);
					}, REFRESH_TIMEOUT_LONG);
					closeLegacyRecentFilesGroup(this.app);
					// Background groups start unloaded, like saved workspaces (after
					// the layout has settled, so hidden groups are really hidden)
					window.setTimeout(() => {
						void (async () => {
							const { paneToSpace, activeSpace } = spaceStore.getState();
							for (const space of new Set(Object.values(paneToSpace))) {
								if (space !== activeSpace) {
									await unloadSpaceTabs(this.app, space);
								}
							}
						})();
					}, 1500);
					// After the plugin's own restore: take newer groups from
					// another device, then start sharing this device's
					await groupSync.start();
				} catch (err) {
					console.error("Vertical Tabs X onLayoutReady failed:", err);
					await this.updateViewStates();
					this.toggle("vt-ready", true);
				}
			})();
		});
	}

	async initialize() {
		const { modifyViewCueCallback } = useViewState.getState();
		const settings = await useSettings.getState().loadSettings(this);
		if (settings.ephemeralTabs) initEphemeralTabs(this.app);
		if (settings.enhancedKeyboardTabSwitch) modifyViewCueCallback(this.app);
		this.dragDetectionService = new DragDetectionService(this.app, this);
		this.dragDetectionService.initialize();
		if (this.app.workspace.layoutReady) {
			autoRefresh(this);
		}
	}

	async setupLocalStorageService() {
		localStorageService.init(this.app);
		hydrateViewState();
		hydrateTabCacheStore();
		hydrateSpaceStore();
		// Needs the hydrated groups; must be in place before Obsidian restores the layout
		if (!loadDisableOnThisDevice()) {
			this.register(patchLayoutRestore());
			if (Platform.isDesktopApp) this.register(patchStartupSnapshot());
			if (!this.app.workspace.layoutReady) this.applyBodyClasses();
		}
	}

	async openVerticalTabs() {
		try {
			const existing =
				this.app.workspace.getLeavesOfType(VERTICAL_TABS_VIEW)[0];
			if (existing) {
				if (requireApiVersion("1.7.2")) {
					await existing.loadIfDeferred();
				}
				return;
			}
			const leaf = this.app.workspace.getLeftLeaf(false);
			if (!leaf) return;
			await leaf.setViewState({ type: VERTICAL_TABS_VIEW, active: false });
			if (requireApiVersion("1.7.2")) await leaf.loadIfDeferred();
		} catch {
			// do nothing
		}
	}

	onunload() {
		if (this.readyFrameId !== null) {
			window.cancelAnimationFrame(this.readyFrameId);
			this.readyFrameId = null;
		}
		if (this.readyFallbackTimer !== null) {
			window.clearTimeout(this.readyFallbackTimer);
			this.readyFallbackTimer = null;
		}
		this.toggle(
			[
				"vt-ready",
				"vt-switcher-mission-control",
				"vt-hide-sidebars",
				"vt-show-active-tabs",
				"vt-scrollable-tabs",
				"vt-auto-hide-horizontal-tabs",
				"vt-trim-tab-names",
				"vt-show-more-buttons",
				"vt-use-tab-editing",
				"vt-enable-tab-zoom",
				"vt-ephemeral-tabs",
				"vt-background-mode",
				"vt-prefer-new-tab",
				"vt-allow-workspace-split",
			],
			false
		);
		if (this.settings.enhancedKeyboardTabSwitch) {
			useViewState.getState().resetViewCueCallback(this.app);
		}
		removeAllExtraHeaderButtons(this.app);
		removeAllMissionControlToggles();
		if (this.dragDetectionService) {
			this.dragDetectionService.cleanup();
			this.dragDetectionService = null;
		}
		eventBindingService.unbindAll();
		suspendHiddenSpaces(
			this.app,
			(paneId) =>
				tabCacheStore.getState().groupMetadata.get(paneId)?.title
		);
		clearSpaceVisibility();
	}

	// Vertical Tabs X: keep top-level groups in sync with the workspace
	registerSpaceEvents() {
		const workspace = this.app.workspace;
		const sync = () => reconcileSpaces(this.app);
		this.registerEvent(
			workspace.on("active-leaf-change", (leaf) =>
				reconcileSpaces(this.app, leaf)
			)
		);
		this.registerEvent(workspace.on("layout-change", sync));
	}

	async loadSettings() {
		this.settings = validateAndNormalizeSettings(await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	toggle(classes: string | string[], value: boolean) {
		this.app.workspace.containerEl.doc.body.toggleClass(classes, value);
	}

	async updateViewStates() {
		this.applyBodyClasses();
		refreshExtraHeaderButtons(this.app, this);
		refreshSelfVisibilityLabels(this.app, this.settings.autoHideHorizontalTabs);
	}

	// Vertical Tabs X: CSS-only switches. Applied at load too, before Obsidian
	// paints the restored layout, so the first frame already has the final look.
	private applyBodyClasses() {
		// Vertical Tabs X: All Tabs highlight colour ("" = theme accent)
		activeDocument.body.setCssProps({
			"--vt-umc-highlight": this.settings.allTabsHighlightColor || "",
		});
		this.toggle("vt-hide-sidebars", this.settings.hideSidebars);
		this.toggle("vt-show-active-tabs", this.settings.showActiveTabs);
		this.toggle("vt-scrollable-tabs", this.settings.scrollableTabs);
		this.toggle(
			"vt-auto-hide-horizontal-tabs",
			this.settings.autoHideHorizontalTabs
		);
		this.toggle("vt-trim-tab-names", this.settings.trimTabNames);
		this.toggle("vt-show-more-buttons", this.settings.showMoreButtons);
		this.toggle("vt-use-tab-editing", this.settings.useTabEditing);
		this.toggle("vt-enable-tab-zoom", this.settings.enableTabZoom);
		this.toggle("vt-ephemeral-tabs", this.settings.ephemeralTabs);
		this.toggle("vt-background-mode", this.settings.backgroundMode);
		this.toggle("vt-prefer-new-tab", this.settings.alwaysOpenInNewTab);
		this.toggle(
			"vt-allow-workspace-split",
			this.settings.allowWorkspaceSplitOnPhone
		);
	}

	private applyZoomToView(view: View, zoom: number) {
		if (!this.settings.enableTabZoom || !this.app.workspace.layoutReady) {
			return;
		}
		if (zoom <= 0) return;
		const isNonUnitaryZoom = Math.abs(zoom - 1) > ZOOM_FACTOR_TOLERANCE;
		if (isNonUnitaryZoom) {
			view.containerEl.setCssProps({
				"--vt-tab-zoom-factor": zoom.toString(),
			});
		} else {
			view.containerEl.setCssProps({
				"--vt-tab-zoom-factor": "",
			});
		}
		view.leaf.containerEl?.toggleClass(
			"vt-apply-tab-zoom",
			isNonUnitaryZoom
		);
	}

	private syncAllTabZooms() {
		this.app.workspace.iterateAllLeaves((leaf) => {
			const view = leaf.view as (View & { zoom?: number }) | undefined;
			if (view && typeof view.zoom === "number") {
				this.applyZoomToView(view, view.zoom);
			}
		});
	}

	async patchViews() {
		const applyZoom = (view: View, zoom: number) => {
			this.applyZoomToView(view, zoom);
		};

		this.register(
			around(ItemView.prototype, {
				setEphemeralState(old) {
					return function (
						this: ItemView & { zoom?: number },
						eState: ViewEphemeralState
					) {
						const newState = { zoom: this.zoom ?? 1, ...eState };
						old.call(this, newState);
						this.zoom = newState.zoom;
						applyZoom(this, this.zoom);
					};
				},
				getEphemeralState(old) {
					return function (this: ItemView & { zoom?: number }) {
						const eState = old.call(this);
						this.zoom = this.zoom ?? 1;
						applyZoom(this, this.zoom);
						return { zoom: this.zoom, ...eState };
					};
				},
				onload(old) {
					return function (this: ItemView & { zoom?: number }) {
						old.call(this);
						applyZoom(this, this.zoom ?? 1);
					};
				},
			})
		);

		const modifyCanNavigate = (
			target: WorkspaceLeaf,
			fallback: () => boolean
		): boolean => {
			if (this.settings.alwaysOpenInNewTab) {
				return false;
			}
			if (this.settings.ephemeralTabs) {
				const ephemeralAllowed =
					target.isEphemeral === undefined || target.isEphemeral
						? fallback()
						: false;
				if (!ephemeralAllowed) return false;
			}
			if (this.settings.smartNavigation) {
				return useViewState
					.getState()
					.executeSmartNavigation(this.app, target, fallback);
			}
			return fallback();
		};

		const modifyOpenFile = async (
			target: WorkspaceLeaf,
			file: TFile,
			openState: OpenViewState,
			fallback: (
				target: WorkspaceLeaf,
				file: TFile,
				openState?: OpenViewState
			) => Promise<void>
		) => {
			const {
				deduplicateTabs,
				deduplicateSameGroupTabs,
				deduplicateSidebarTabs,
				deduplicatePopupTabs,
			} = this.settings;
			if (!deduplicateTabs) return fallback(target, file, openState);
			let found = false;
			const callback = (leaf: WorkspaceLeaf) => {
				if (leaf.id === target.id || found) return;
				// prettier-ignore
				if (managedLeafStore.getState().actions.isManagedLeaf(this.app, leaf)) return;
				// prettier-ignore
				if (!deduplicateSidebarTabs && (leaf.getRoot() === this.app.workspace.leftSplit || leaf.getRoot() === this.app.workspace.rightSplit)) return;
				// prettier-ignore
				if (!deduplicatePopupTabs && leaf.getRoot() === this.app.workspace.floatingSplit) return;
				// prettier-ignore
				if (deduplicateSameGroupTabs && leaf.parent.id !== target.parent.id) return;
				const leafFile = getOpenFileOfLeaf(this.app, leaf);
				if (leafFile && leafFile.path === file.path) {
					found = true;
					void fallback(leaf, file, openState);
					this.app.workspace.setActiveLeaf(leaf, { focus: false });
					safeDetach(target);
				}
			};
			this.app.workspace.iterateAllLeaves(callback);
			if (!found) return fallback(target, file, openState);
		};

		const modifyDetach = (
			target: WorkspaceLeaf,
			detachOriginal: () => void
		) => {
			const parent = target.parent;
			if (!parent?.children) {
				detachOriginal();
				return;
			}
			const targetIndex = parent.children.indexOf(target);
			const count = parent.children.length;
			// Only apply when closing the selected tab. Programmatic detaches
			// (dedup, ephemeral cleanup, etc.) must not override selection. (#231)
			const isClosingSelected =
				targetIndex >= 0 && parent.currentTab === targetIndex && count > 1;
			let nextLeaf: WorkspaceLeaf | null = null;
			if (isClosingSelected) {
				switch (this.settings.tabClosingBehavior) {
					case TabClosingBehavior.ActiveTop:
						nextLeaf =
							parent.children[targetIndex === 0 ? 1 : 0] ?? null;
						break;
					case TabClosingBehavior.ActiveLeft:
						nextLeaf =
							parent.children[Math.max(0, targetIndex - 1)] ??
							null;
						break;
					case TabClosingBehavior.ActiveRight: {
						const rightTabIndex = targetIndex + 1;
						const leftTabIndex = targetIndex - 1;
						nextLeaf =
							parent.children[
								rightTabIndex < count
									? rightTabIndex
									: Math.max(0, leftTabIndex)
							] ?? null;
						break;
					}
					case TabClosingBehavior.ActiveRecent: {
						let recentTabIndex = Math.max(0, targetIndex - 1);
						let recentActiveTime = -1;
						parent.children.forEach((leaf, index) => {
							if (leaf === target) return;
							const activeTime = leaf.activeTime ?? 0;
							if (activeTime > recentActiveTime) {
								recentTabIndex = index;
								recentActiveTime = activeTime;
							}
						});
						nextLeaf = parent.children[recentTabIndex] ?? null;
						break;
					}
				}
				if (nextLeaf) {
					const nextIdx = parent.children.indexOf(nextLeaf);
					if (nextIdx >= 0) parent.selectTabIndex(nextIdx);
				}
			}
			detachOriginal();
			if (
				isClosingSelected &&
				nextLeaf &&
				parent.children.includes(nextLeaf)
			) {
				parent.selectTab(nextLeaf);
				if (nextLeaf.getRoot() === this.app.workspace.rootSplit) {
					this.app.workspace.setActiveLeaf(nextLeaf, { focus: true });
				}
			}
		};

		let titleTickTimer: number | null = null;
		const scheduleTitleRefresh = () => {
			if (titleTickTimer !== null) return;
			titleTickTimer = window.setTimeout(() => {
				titleTickTimer = null;
				useViewState.getState().bumpActiveFileTick();
			}, 16);
		};
		this.register(() => {
			if (titleTickTimer !== null) {
				window.clearTimeout(titleTickTimer);
				titleTickTimer = null;
			}
		});

		this.register(
			around(WorkspaceLeaf.prototype, {
				canNavigate(old) {
					return function (this: WorkspaceLeaf) {
						return modifyCanNavigate(this, () => old.call(this));
					};
				},
				setParent(old) {
					return function (
						this: WorkspaceLeaf,
						parent: WorkspaceParent
					) {
						// If guessedCreationTime is not set, we assume the leaf was created now
						if (!this.guessedCreationTime) {
							this.guessedCreationTime = Date.now();
						}
						old.call(this, parent);
					};
				},
				openFile(old) {
					return function (
						this: WorkspaceLeaf,
						file: TFile,
						openState?: OpenViewState
					) {
						const fallback = (
							target: WorkspaceLeaf,
							file: TFile,
							openState?: OpenViewState
						) => old.call(target, file, openState);
						if (isHoverEditorEnabled(this.app)) {
							if (!this.parent?.parentSplit)
								return fallback(this, file, openState);
						}
						if (openState) {
							return modifyOpenFile(
								this,
								file,
								openState,
								fallback
							);
						}
						return fallback(this, file, openState);
					};
				},
				detach(old) {
					return function (this: WorkspaceLeaf) {
						modifyDetach(this, () => old.call(this));
					};
				},
				updateHeader(old) {
					return function (this: WorkspaceLeaf) {
						const result = old.call(this);
						applyTabTitle(this);
						if (this.app?.workspace?.layoutReady) {
							scheduleTitleRefresh();
						}
						return result;
					};
				},
			})
		);

		this.register(
			around(Workspace.prototype, {
				openLinkText(old) {
					return async function (
						this: Workspace,
						linkText: string,
						sourcePath: string,
						newLeaf?: boolean,
						openViewState?: OpenViewState
					) {
						const { addOpenLinkTextTask } =
							linkTasksStore.getActions();
						const { path, subpath } = parseLink(linkText);
						const name = path ? `${path}.md` : sourcePath;
						addOpenLinkTextTask(name, subpath);
						return old.call(
							this,
							linkText,
							sourcePath,
							newLeaf,
							openViewState
						);
					};
				},
			})
		);

		this.register(
			around(FileView.prototype, {
				close(old) {
					return async function (this: FileView) {
						if (this.isDetachingFromVT) {
							window.setTimeout(
								() => void old.call(this),
								SAFE_DETACH_TIMEOUT
							);
						} else {
							return old.call(this);
						}
					};
				},
			})
		);

		this.register(
			around(MarkdownView.prototype, {
				getSyncViewState(old) {
					return function (this: MarkdownView) {
						const syncViewState = old.call(this);
						delete (syncViewState.eState as { zoom?: number }).zoom;
						return syncViewState;
					};
				},
			})
		);

		this.register(patchQuickSwitcher(this.app));
	}
}
