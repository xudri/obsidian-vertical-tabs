import { NavigationTreeItem } from "./NavigationTreeItem";
import { Fragment } from "react/jsx-runtime";
import { IconButton } from "./IconButton";
import {
	DragEvent,
	KeyboardEvent,
	memo,
	type MouseEvent as ReactMouseEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { usePlugin, useSettings } from "src/models/PluginContext";
import { Menu, Platform, WorkspaceLeaf } from "obsidian";
import { WebviewerView } from "obsidian-typings";
import { GroupCacheEntry, tabCacheStore } from "src/stores/TabCacheStore";
import { useViewState, VIEW_CUE_PREV } from "src/models/ViewState";
import { useTabSelection } from "src/stores/TabSelectionStore";
import { deduplicateTitle } from "src/services/DeduplicateTitle";
import { useTouchSensor } from "src/services/TouchSeneor";
import { useFaviconObserver } from "src/hooks/useFaviconObserver";
import { zoomIn, zoomOut, resetZoom } from "src/services/TabZoom";
import { makeLeafNonEphemeral } from "src/services/EphemeralTabs";
import { getOpenFileOfLeaf } from "src/services/GetTabs";
import { GroupViewType, setGroupViewType } from "src/models/VTGroupView";
import { byPinned } from "src/services/SortTabs";
import { cloneNavButtons } from "src/services/NavButtons";
import {
	addExtraHeaderButtons,
	removeExtraHeaderButtons,
} from "src/services/ExtraHeaderButtons";
import { onDragFile, onDragLeaf } from "src/services/PowerDrag";
import {
	getEmbedLinkFromLeaf,
	getWikiLinkFromLeaf,
} from "src/services/WikiLinks";
import { insertToEditor } from "src/services/InsertText";
import { GroupType } from "src/models/VTWorkspace";
import { moveTabToEnd, moveTabToNewGroup } from "src/services/MoveTab";
import { showLeaf } from "src/stores/SpaceStore";
import {
	attachSubmenu,
	captureFileMenu,
	captureTabMenu,
	showFileMenu,
	showTabMenu,
} from "src/services/NativeMenus";
import { GroupNameModal } from "src/views/GroupNameModal";
import { getGroupTitle, setGroupTitle } from "src/services/Customization";
import { EVENTS } from "src/constants/Events";
import { applyMenuIcons, createVTMenu } from "src/services/Menu";
import { eventBindingService } from "src/stores/EventBindingService";
import { t } from "src/i18n";

interface TabProps {
	leaf: WorkspaceLeaf;
	index: number;
	isLast: boolean;
	isSingleGroup?: boolean;
	viewType?: GroupViewType;
}

type DivMouseEvent = ReactMouseEvent<HTMLDivElement>;

export const Tab = memo(function Tab(props: TabProps) {
	const plugin = usePlugin();
	const app = plugin.app;
	const workspace = app.workspace;

	const { leaf, index, isLast, isSingleGroup, viewType } = props;

	/* Actions (for mutating the shared store) */
	const { sort, saveTabMetadata } = tabCacheStore.getActions();
	const {
		hookLatestActiveTab,
		mapViewCueIndex,
		registerViewCueTab,
		rememberNonephemeralTab,
	} = useViewState();

	/* Relevant settings */
	const enableTabZoom = useSettings((state) => state.enableTabZoom);
	const autoHideHorizontalTabs = useSettings(
		(state) => state.autoHideHorizontalTabs,
	);
	const isEditingTabs = useViewState((state) => state.isEditingTabs);
	const sortStrategy = tabCacheStore((state) => state.sortStrategy);

	/* External states (managed by Obsidian) */
	const leafPinnedState = leaf.getViewState().pinned ?? false;
	const isWebViewer = leaf.view.getViewType() === "webviewer";

	/* Internal states (managed by the component) */
	const [isPinned, setIsPinned] = useState(leafPinnedState);
	const [isEphemeral, setIsEphemeral] = useState(!!leaf.isEphemeral);
	const [volatileTitle, setVolatileTitle] = useState<string | null>(null);
	const [webviewIcon, setWebviewIcon] = useState<string | undefined>();
	const [isHovered, setIsHovered] = useState(false);
	const [isEditing, setIsEditing] = useState(false);
	const [ephemeralTitle, setEphemeralTitle] = useState("");
	const ref = useRef<HTMLDivElement>(null);

	/* Store states (managed by zustand, shared by components) */
	const rawCustomTitle = tabCacheStore(
		(s) => s.tabMetadata.get(leaf.id)?.title
	);
	const lastActiveLeaf = useViewState((state) => state.latestActiveLeaf);
	const hasAltKeyPressed = useViewState((state) => state.hasAltKeyPressed);
	const {
		toggleTabSelection,
		isTabSelected,
		clearTabSelection,
		selectTabRange,
		lastSelectedTab,
		getSelectedTabs,
		hasSelectedTabs,
	} = useTabSelection();
	const isSelected = isTabSelected(leaf.id);
	const hasAnySelectedTabs = hasSelectedTabs();
	const activeFileTick = useViewState((state) => state.activeFileTick);

	/* Derived states */
	void activeFileTick;
	const openFileForTitle = getOpenFileOfLeaf(app, leaf);
	const customTitle =
		openFileForTitle &&
		rawCustomTitle &&
		/^untitled(\s+\d+)?$/i.test(rawCustomTitle.trim()) &&
		openFileForTitle.basename.toLowerCase() !== "untitled"
			? undefined
			: rawCustomTitle;
	const isActiveTab = lastActiveLeaf?.id === leaf.id;
	const viewCueIndex = mapViewCueIndex(index, isLast);
	const deduplicatedTitle = deduplicateTitle(app, leaf);
	const displayTitle = customTitle || volatileTitle || deduplicatedTitle;
	const title = isEditing ? ephemeralTitle : displayTitle;
	const shouldShowHandle = isHovered && hasAltKeyPressed;
	// prettier-ignore
	const iconRenderFn = (iconEl: HTMLElement) => {
		try {
			if (ref.current) workspace.trigger(EVENTS.RENDER_TAB_ICON, leaf, iconEl, ref.current);
		} catch (e) {
			console.error(e);
		}
	};
	// prettier-ignore
	const onIconRender = !shouldShowHandle && !webviewIcon ? iconRenderFn : undefined;

	/* Commands */
	/* Commands - Tab control */
	const previewTab = (event: DivMouseEvent) => {
		// Disable preview when tabs are selected to avoid interference with multi-selection
		if (hasAnySelectedTabs) return;

		const file = getOpenFileOfLeaf(app, leaf);
		if (file && ref.current) {
			// Signal Obsidian to show the preview
			workspace.trigger("hover-link", {
				event: event.nativeEvent,
				source: "vertical-tabs",
				hoverParent: leaf,
				targetEl: ref.current,
				linktext: file.path,
			});
		}
	};
	// openTab activates the tab and scrolls it into view
	const openTab = () => {
		// Disable when editing tabs on mobile, preventing the sidebar from being closed
		if (Platform.isMobile && isEditingTabs) return;
		// Signal the changes to Obsidian
		// Also switches to the tab's group and shows its sub-group
		showLeaf(app, leaf, true);
		if (leaf.parent.isStacked) return; // Obsidian will handle the scrolling for stacked tabs
		leaf.containerEl?.scrollIntoView({
			behavior: "smooth",
			block: "start",
			inline: "center",
		});
	};
	// closeTab detaches only unpinned tabs
	const closeTab = () => {
		if (!isPinned) leaf.detach();
	};
	// Convenience wrapper
	const midClickCloseTab = (event: DivMouseEvent) => {
		if (event.button === 1) closeTab();
	};
	// Alt-click closes the tab, otherwise handle selection or open tab
	const activeOrCloseTab = (event?: DivMouseEvent) => {
		if (event?.altKey) {
			closeTab();
		} else {
			const isMultiSelect = event?.ctrlKey || event?.metaKey;
			const isRangeSelect = event?.shiftKey;

			if (isRangeSelect && lastSelectedTab) {
				selectTabRange(lastSelectedTab, leaf.id);
			} else if (isMultiSelect) {
				toggleTabSelection(leaf.id, true);
			} else {
				clearTabSelection();
				openTab();
			}
		}
	};
	// Update and remember the ephemeral state
	const setEphemeralState = (isEphemeral: boolean) => {
		if (!isEphemeral) rememberNonephemeralTab(app, leaf.id);
		setIsEphemeral(isEphemeral);
	};

	/* Commands - Pinning */
	// setPinnedStates updates the states managed by the plugin,
	// including internal and store states.
	const setPinnedStates = (pinned: boolean) => {
		// Internal state always reflects the change
		setIsPinned(pinned);
		// Tab becomes non-ephemeral if pinned
		if (pinned && leaf.isEphemeral) makeLeafNonEphemeral(leaf);
	};
	// setPinned updates the states and fires events for side effects.
	const setPinned = (pinned: boolean) => {
		// Signal the change to Obsidian
		leaf.setPinned(pinned);
		// Update the states
		setPinnedStates(pinned);
		// Sort by pinned state, if specified by the user
		if (sortStrategy?.compareFn === byPinned) sort();
	};
	// Convenience wrappers
	const unPin = () => setPinned(false);

	/* Commands - Zoom */
	const addZoomOptionsToMenu = (
		target: WorkspaceLeaf | WebviewerView,
		menu: Menu
	) => {
		const _ZoomIn =
			target instanceof WorkspaceLeaf
				? () => zoomIn(target.view)
				: () => target.zoomIn();
		const _ZoomOut =
			target instanceof WorkspaceLeaf
				? () => zoomOut(target.view)
				: () => target.zoomOut();
		const _ResetZoom =
			target instanceof WorkspaceLeaf
				? () => resetZoom(target.view)
				: () => target.zoomReset();
		menu.addItem((item) => {
			item.setTitle("Zoom in").onClick(_ZoomIn);
			item.VTMenuAction = "zoom-in";
		});
		menu.addItem((item) => {
			item.setTitle("Zoom out").onClick(_ZoomOut);
			item.VTMenuAction = "zoom-out";
		});
		menu.addItem((item) => {
			item.setTitle("Reset zoom").onClick(_ResetZoom);
			item.VTMenuAction = "reset-zoom";
		});
	};

	/* Commands - Drag */
	const handleFreeDrag = (e: DragEvent<HTMLDivElement>) =>
		onDragLeaf(app, e, leaf);
	const handleFileDrag = (e: DragEvent<HTMLDivElement>) =>
		onDragFile(app, e, leaf);

	/* Commands - Move */
	const addMoveOptionsToMenu = (menu: Menu) => {
		const isOtherRootGroup = (entry: GroupCacheEntry) =>
			entry.groupType === GroupType.RootSplit &&
			entry.group !== leaf.parent;
		const groups = Array.from(tabCacheStore.getState().groups.values())
			.filter(isOtherRootGroup)
			.map((entry) => entry.group)
			.filter((group) => group !== null);
		groups.forEach((group) => {
			menu.addItem((item) => {
				const title = getGroupTitle(group.id);
				item.setTitle(title).onClick(() =>
					moveTabToEnd(app, leaf.id, group)
				);
			});
		});
		menu.addSeparator();
		menu.addItem((item) => {
			item.setTitle("New group").onClick(() =>
				moveTabToNewGroup(app, leaf.id)
			);
			item.VTMenuAction = "new-group";
		});
		menu.addItem((item) => {
			item.setTitle("New group with name...").onClick(() => {
				new GroupNameModal(app, (groupName) => {
					void moveTabToNewGroup(app, leaf.id).then((movedLeaf) => {
						if (!movedLeaf) return;
						window.setTimeout(() => {
							const group = movedLeaf.parent;
							if (group) void setGroupTitle(group.id, groupName);
						});
					});
				}).open();
			});
			item.VTMenuAction = "new-group-with-name";
		});
	};

	/* Commands - Title editing */
	const startEditing = () => {
		setEphemeralTitle(displayTitle);
		setIsEditing(true);
	};
	const commitTitle = () => {
		if (!isEditing) return;
		const trimmedTitle = ephemeralTitle.trim();
		const finalTitle = trimmedTitle || undefined;
		void saveTabMetadata(leaf.id, { title: finalTitle });
		setIsEditing(false);
	};
	const cancelEditing = () => {
		setIsEditing(false);
		setEphemeralTitle(displayTitle);
	};
	const handleTitleEditToggle = () => {
		if (isEditing) {
			commitTitle();
		} else {
			startEditing();
		}
	};
	const handleTitleInputKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Enter") {
			commitTitle();
		} else if (e.key === "Escape") {
			cancelEditing();
		}
	};

	/* Menu */
	// Vertical Tabs X: what only this plugin offers for a tab. Everything
	// Obsidian already offers stays in Obsidian's own menus (see buildMenu).
	const addPluginItems = (menu: Menu, includeGroupViewControls: boolean) => {
		menu.isVTMenu = true;
		// Move
		if (Platform.isDesktop) {
			menu.addItem((item) => {
				item.setSection("move").setTitle("Move to group");
				const submenu = item.setSubmenu();
				submenu.isVTMenu = true;
				addMoveOptionsToMenu(submenu);
				item.VTMenuAction = "move-tab";
			});
		} else {
			addMoveOptionsToMenu(menu);
		}
		// The views of the pane, when the pane has no header of its own
		if (isSingleGroup && viewType && includeGroupViewControls) {
			menu.addSeparator();
			const views: [string, string, GroupViewType][] = [
				[t("defaultView"), "default-view", GroupViewType.Default],
				[t("columnView"), "column-view", GroupViewType.ColumnView],
			];
			for (const [name, action, type] of views) {
				menu.addItem((item) => {
					item.setSection("group-view")
						.setTitle(name)
						.setDisabled(viewType === type)
						.onClick(() => setGroupViewType(leaf.parent, type));
					item.VTMenuAction = action;
				});
			}
		}
		// Wiki links
		menu.addSeparator();
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Copy as internal link")
				.onClick(() => {
					const link = getWikiLinkFromLeaf(app, leaf);
					if (link) void navigator.clipboard.writeText(link);
				});
			item.VTMenuAction = "copy-as-internal-link";
		});
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Copy as embed")
				.onClick(() => {
					const link = getEmbedLinkFromLeaf(app, leaf);
					if (link) void navigator.clipboard.writeText(link);
				});
			item.VTMenuAction = "copy-as-embed";
		});
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Insert as internal link")
				.onClick(() => {
					const link = getWikiLinkFromLeaf(app, leaf);
					if (link && lastActiveLeaf)
						insertToEditor(app, link, lastActiveLeaf);
				});
			item.VTMenuAction = "insert-as-internal-link";
		});
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Insert as embed")
				.onClick(() => {
					const link = getEmbedLinkFromLeaf(app, leaf);
					if (link && lastActiveLeaf)
						insertToEditor(app, link, lastActiveLeaf);
				});
			item.VTMenuAction = "insert-as-embed";
		});
		// Per-tab zoom
		if (enableTabZoom) {
			menu.addSeparator();
			if (Platform.isDesktop) {
				menu.addItem((item) => {
					item.setSection("zoom").setTitle("Zoom");
					const submenu = item.setSubmenu();
					submenu.isVTMenu = true;
					if (isWebViewer) {
						const view = leaf.view as WebviewerView;
						addZoomOptionsToMenu(view, submenu);
					} else {
						addZoomOptionsToMenu(leaf, submenu);
					}
					item.VTMenuAction = "zoom";
				});
			} else {
				addZoomOptionsToMenu(leaf, menu);
			}
		}
		applyMenuIcons(menu);
	};

	// Vertical Tabs X: a tab has three menus, each under one parent item.
	//  - File: the menu of the note in the file explorer, built by Obsidian.
	//  - Tab: the menu of the horizontal tab, built by Obsidian. It is offered
	//    only while the horizontal tabs are hidden, when it cannot be reached.
	//  - Vertical Tabs: what only this plugin offers.
	const buildMenu = (includeGroupViewControls = true) => {
		if (hasAnySelectedTabs) return; // TODO: multi-select menu
		const menu = createVTMenu("vt-tab-menu");
		const openFile = getOpenFileOfLeaf(app, leaf);
		if (Platform.isDesktop) {
			const fileMenu = openFile ? captureFileMenu(app, openFile) : null;
			const tabMenu = autoHideHorizontalTabs
				? captureTabMenu(app, leaf)
				: null;
			if (fileMenu) {
				menu.addItem((item) => {
					item.setSection("parents")
						.setTitle("File")
						.setIcon("lucide-file");
					attachSubmenu(item, fileMenu);
					item.VTMenuAction = "file-menu";
				});
			}
			if (tabMenu) {
				menu.addItem((item) => {
					item.setSection("parents")
						.setTitle("Tab")
						.setIcon("lucide-panel-top");
					attachSubmenu(item, tabMenu);
					item.VTMenuAction = "tab-menu";
				});
			}
			menu.addItem((item) => {
				item.setSection("parents")
					.setTitle("Vertical Tabs")
					.setIcon("vertical-tabs");
				addPluginItems(item.setSubmenu(), includeGroupViewControls);
				item.VTMenuAction = "plugin-menu";
			});
		} else {
			// Phones have no submenus: a parent opens its menu when tapped
			if (openFile) {
				menu.addItem((item) => {
					item.setSection("parents")
						.setTitle("File")
						.setIcon("lucide-file")
						.onClick((event) => {
							if (event instanceof MouseEvent)
								window.setTimeout(() =>
									showFileMenu(app, openFile, event)
								);
						});
					item.VTMenuAction = "file-menu";
				});
			}
			if (autoHideHorizontalTabs) {
				menu.addItem((item) => {
					item.setSection("parents")
						.setTitle("Tab")
						.setIcon("lucide-panel-top")
						.onClick((event) => {
							if (event instanceof MouseEvent)
								window.setTimeout(() =>
									showTabMenu(leaf, event)
								);
						});
					item.VTMenuAction = "tab-menu";
				});
			}
			menu.addSeparator();
			addPluginItems(menu, includeGroupViewControls);
		}
		// Icons drawn by other plugins may have changed through the menu
		menu.onHide(() =>
			window.setTimeout(() => workspace.trigger(EVENTS.REFRESH_ICONS), 300)
		);

		workspace.trigger(EVENTS.ON_TAB_MENU, menu, leaf);
		return menu;
	};

	/* Effects */
	// Apply custom or deduplicated title to the native tab header inner title
	useEffect(() => {
		if (customTitle || volatileTitle || deduplicatedTitle.includes("/")) {
			leaf.tabHeaderInnerTitleEl?.setText(displayTitle);
		}
	}, [displayTitle, customTitle, volatileTitle, deduplicatedTitle]);
	// Bind and track the events that used for syncing with Obsidian,
	// when the states are changed outside of the component.
	useEffect(() => {
		eventBindingService.bind("tab-pinning", leaf, setPinnedStates, {
			scope: "tab-component",
			once: true,
		});
		eventBindingService.bind("ephemeral-toggle", leaf, setEphemeralState, {
			scope: "tab-component",
			once: true,
		});
	}, [leaf.id]);
	// volatileTitle is used for syncing with the webview title.
	useEffect(() => {
		// When the tab is reused for a non-webview view, we need to reset it.
		if (!isWebViewer) setVolatileTitle(null);
		// If it's a webview, we update the volatile title whenever the page title is changed
		if (Platform.isDesktop && isWebViewer) {
			const view = leaf.view as WebviewerView;
			view.webview?.addEventListener(
				"page-title-updated",
				(data: { title: string }) => setVolatileTitle(data.title)
			);
		}
	}, [isWebViewer]);
	// Update the view state store with the active tab's DOM element
	useEffect(() => {
		if (isActiveTab) hookLatestActiveTab(ref.current);
	}, [isActiveTab, ref]);
	// Update view cue system for keyboard navigation and visual indicators
	useEffect(() => {
		// Disable view cue when tabs are selected to avoid interference with multi-selection
		if (hasAnySelectedTabs) {
			registerViewCueTab(leaf, null, false);
			delete leaf.tabHeaderInnerTitleEl?.dataset.index;
			delete leaf.containerEl.dataset.index;
			return;
		}

		// Determine if this is the first tab for navigation purposes
		const isFirstTab =
			viewCueIndex === VIEW_CUE_PREV ||
			(viewCueIndex === index && index === 1);
		// Register this tab with the view state store for navigation tracking
		registerViewCueTab(leaf, ref.current, isFirstTab);
		// Update the native Obsidian tab header with index data for styling/navigation
		if (leaf.tabHeaderInnerTitleEl) {
			if (viewCueIndex) {
				leaf.tabHeaderInnerTitleEl.dataset.index =
					viewCueIndex.toString();
			} else {
				delete leaf.tabHeaderInnerTitleEl.dataset.index;
			}
		}
		if (viewCueIndex) {
			leaf.containerEl.dataset.index = viewCueIndex.toString();
		} else {
			delete leaf.containerEl.dataset.index;
		}
	}, [viewCueIndex, ref, hasAnySelectedTabs]);
	// Replace the default navigation buttons with our own
	useEffect(() => cloneNavButtons(leaf, app), [leaf.id, leaf.view]);
	// Relocate tab-header buttons into the view header when auto-hiding horizontal tabs (#194)
	useEffect(() => {
		if (autoHideHorizontalTabs) addExtraHeaderButtons(leaf, app, plugin);
		else removeExtraHeaderButtons(leaf);
	}, [leaf.id, leaf.view, autoHideHorizontalTabs]);

	const { listeners } = useTouchSensor({
		minDistance: 10,
		callback: (moved) => {
			if (!moved) openTab();
		},
	});

	// Observe favicon changes for webview tabs
	useFaviconObserver({
		leaf,
		webviewIcon,
		setWebviewIcon,
		isActiveTab,
		volatileTitle,
	});

	const titleEditor = (
		<input
			autoFocus
			value={ephemeralTitle}
			onChange={(e) => setEphemeralTitle(e.target.value)}
			onClick={(e) => e.stopPropagation()}
			onKeyDown={handleTitleInputKeyDown}
			onFocus={(e) => e.target.select()}
			onBlur={commitTitle}
		/>
	);

	const toolbar = (
		<Fragment>
			{!isEditing && isPinned && (
				<IconButton
					icon="pin"
					action="unpin"
					tooltip="Unpin"
					onClick={unPin}
				/>
			)}
			{!isEditing && !isPinned && (
				<IconButton
					icon="x"
					action="close"
					tooltip="Close tab"
					disabled={isPinned}
					onClick={closeTab}
				/>
			)}
			{!isEditing && (
				<IconButton
					icon="pencil"
					action="edit"
					tooltip="Rename"
					onClick={handleTitleEditToggle}
				/>
			)}
		</Fragment>
	);

	const handles = (
		<Fragment>
			<div
				className="vt-tab-handle"
				draggable
				onDragStart={handleFreeDrag}
			/>
			<div
				className="vt-file-handle"
				draggable
				onDragStart={handleFileDrag}
			/>
		</Fragment>
	);

	return (
		<div
			className="vt-tab-container"
			onMouseEnter={() => setIsHovered(true)}
			onMouseLeave={() => setIsHovered(false)}
		>
			<NavigationTreeItem
				ref={ref}
				id={leaf.id}
				index={hasAnySelectedTabs ? undefined : viewCueIndex}
				title={isEditing ? titleEditor : title}
				isTab={true}
				isRenaming={isEditing}
				isEphemeralTab={isEphemeral && !isPinned}
				isPinned={isPinned}
				isHighlighted={isActiveTab}
				classNames={{
					"is-selected": isSelected,
					"is-open-in-pane":
						!!leaf.tabHeaderEl?.classList.contains("is-active"),
				}}
				dataPath={getOpenFileOfLeaf(app, leaf)?.path}
				mirrorIcon={
					shouldShowHandle
						? undefined
						: () => leaf.tabHeaderInnerIconEl
				}
				toolbar={toolbar}
				onClick={activeOrCloseTab}
				onAuxClick={midClickCloseTab}
				onDoubleClick={() => makeLeafNonEphemeral(leaf)}
				onContextMenu={(e) =>
					buildMenu()?.showAtMouseEvent(e.nativeEvent)
				}
				onMouseOver={previewTab}
				dataType={leaf.getViewState().type}
				dataId={leaf.id}
				webviewIcon={webviewIcon}
				icon={shouldShowHandle ? "grip" : leaf.getIcon()}
				iconRevision={activeFileTick}
				onIconRender={onIconRender}
				// Like the open file in the file explorer: only the tab in use is active
				isActive={isActiveTab}
				selectedCount={
					isSelected ? getSelectedTabs().length : undefined
				}
				{...listeners}
			/>
			{shouldShowHandle && handles}
		</div>
	);
});
