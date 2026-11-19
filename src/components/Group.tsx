import { NavigationTreeItem } from "./NavigationTreeItem";
import {
	Fragment,
	KeyboardEvent,
	MouseEvent,
	ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import { IconButton } from "./IconButton";
import { useViewState } from "src/models/ViewState";
import { useApp, useSettings } from "src/models/PluginContext";
import { GroupType, Identifier } from "src/models/VTWorkspace";
import { Platform, WorkspaceParent } from "obsidian";
import { EVENTS } from "src/constants/Events";
import {
	DEFAULT_GROUP_TITLE,
	DEFAULT_SUB_GROUP_TITLE,
} from "src/constants/Predefined";
import {
	createBookmarkForGroup,
	loadNameFromBookmark,
} from "src/models/VTBookmark";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { metadataService } from "src/stores/TabMetadataService";
import { LinkedFolder } from "src/services/OpenFolder";
import { LinkedGroupButton } from "./LinkedGroupButton";
import {
	GroupViewType,
	identifyGroupViewType,
	setGroupViewType,
} from "src/models/VTGroupView";
import {
	addMissionControlToggle,
	removeMissionControlToggle,
} from "src/services/MissionControlToggle";
import { NewTabButtonPlacement } from "src/models/NewTab";
import {
	getEmbedLinkFromLeaf,
	getWikiLinkFromLeaf,
} from "src/services/WikiLinks";
import { insertToEditor } from "src/services/InsertText";
import { REFRESH_TIMEOUT } from "src/constants/Timeouts";
import { removeColor } from "src/services/Customization";
import { applyMenuIcons, createVTMenu } from "src/services/Menu";
import { eventBindingService } from "src/stores/EventBindingService";
import {
	activatePane,
	getSubGroupId,
	isPaneShown,
	moveSubGroupToSpace,
	NEW_SPACE,
	setSubGroupSplit,
	spaceStore,
} from "src/stores/SpaceStore";
import {
	createNewTabInPane,
	createSubGroup,
	listSpaces,
	pickPaneColor,
} from "src/services/SpaceActions";
import { t } from "src/i18n";

const VIEW_ICONS: Record<GroupViewType, string> = {
	[GroupViewType.Default]: "rows-3",
	[GroupViewType.ColumnView]: "columns-3",
};

interface GroupProps {
	type: GroupType;
	group: WorkspaceParent | null;
	/** Listed under a group header (or the dropdown) as one of its sub-groups. */
	nested?: boolean;
	/** The only pane of the open group: its tabs are listed without a header. */
	headless?: boolean;
	/** Canonical sub-group ID (shared across free splits inside this sub-group). */
	subGroupID?: Identifier;
	/** All Obsidian pane IDs grouped under this sub-group header. */
	memberGroupIDs?: Identifier[];
	children?: (isSingleGroup: boolean, viewType: GroupViewType) => ReactNode;
}

const titleMap: Record<GroupType, string> = {
	[GroupType.LeftSidebar]: "Left sidebar",
	[GroupType.RightSidebar]: "Right sidebar",
	[GroupType.RootSplit]: DEFAULT_GROUP_TITLE,
};

export const Group = (props: GroupProps) => {
	const app = useApp();
	const workspace = app.workspace;

	const {
		type,
		children,
		group,
		nested,
		headless,
		subGroupID,
		memberGroupIDs,
	} = props;
	const effectiveID = subGroupID ?? group?.id;
	const memberIDs = memberGroupIDs ?? (group ? [group.id] : []);

	/* Actions (for mutating the shared store) */
	const { hasOnlyOneGroup, saveGroupMetadata } = tabCacheStore.getActions();
	const {
		toggleCollapsedGroup,
		getLinkedFolder,
		removeLinkedGroup,
	} = useViewState();

	/* Relevant settings */
	const hideSidebars = useSettings((state) => state.hideSidebars);
	const showMissionControlToggle = useSettings(
		(state) => state.showMissionControlToggle
	);
	const alwaysOpenInNewTab = useSettings((state) => state.alwaysOpenInNewTab);
	const newTabButtonPlacement = useSettings(
		(state) => state.newTabButtonPlacement
	);

	/* Store states (managed by zustand, shared by components) */
	const customTitle = tabCacheStore((state) => {
		if (!effectiveID) return undefined;
		const direct = state.groupMetadata.get(effectiveID)?.title;
		if (direct) return direct;
		for (const mid of memberIDs) {
			const mt = state.groupMetadata.get(mid)?.title;
			if (mt) return mt;
		}
		return undefined;
	});
	const collapsedGroups = useViewState((state) => state.collapsedGroups);
	const lastActiveLeaf = useViewState((state) => state.latestActiveLeaf);
	const activeFileTick = useViewState((state) => state.activeFileTick);
	// Vertical Tabs X: the top-level group ("space") this pane belongs to
	const spaceID = spaceStore((state) =>
		group ? state.paneToSpace[group.id] : undefined
	);
	const spaceMeta = spaceStore((state) =>
		spaceID ? state.meta[spaceID] : undefined
	);
	const paneColor = spaceStore((state) => {
		if (!effectiveID) return undefined;
		if (state.paneColors[effectiveID] !== undefined) {
			return state.paneColors[effectiveID];
		}
		for (const mid of memberIDs) {
			if (state.paneColors[mid] !== undefined) {
				return state.paneColors[mid];
			}
		}
		return undefined;
	});
	// Marked to be shown side by side with the other split sub-groups
	// Vertical Tabs X: phones show one pane at a time; the split controls
	// only make sense once "Allow workspace split" is on
	const allowPhoneSplit = useSettings(
		(state) => state.allowWorkspaceSplitOnPhone
	);
	const canShowSplit = !Platform.isPhone || allowPhoneSplit;
	const isSplit = spaceStore(
		(state) =>
			memberIDs.length > 0 && memberIDs.some((id) => !!state.splitPanes[id])
	);
	// Currently visible in the editor area
	const isShown = spaceStore((state) =>
		memberIDs.some((id) => isPaneShown(state, id))
	);
	const spaceSize = spaceStore((state) => {
		if (!group) return 0;
		const space = state.paneToSpace[group.id];
		if (!space) return 0;
		const subGroups = new Set<string>();
		Object.entries(state.paneToSpace).forEach(([pid, sp]) => {
			if (sp === space) subGroups.add(getSubGroupId(state, pid));
		});
		return subGroups.size;
	});

	/* Internal states (managed by the component) */
	const [isEditing, setIsEditing] = useState(false);
	const [ephemeralTitle, setEphemeralTitle] = useState(titleMap[type]);
	const [linkedFolder, setLinkedFolder] = useState<LinkedFolder | null>(null);
	const [viewType, setViewType] = useState<GroupViewType>(() =>
		identifyGroupViewType(group)
	);
	const ref = useRef<HTMLDivElement>(null);

	/* Derived states */
	const isSidebar =
		type === GroupType.LeftSidebar || type === GroupType.RightSidebar;
	const isCollapsed =
		(!!group && collapsedGroups.includes(group.id)) ||
		(isSidebar && collapsedGroups.includes(type));
	const isSingleGroupInRoot = hasOnlyOneGroup() && !isSidebar && !!group;
	const isSingleGroupInView = hideSidebars && isSingleGroupInRoot;
	const isActiveGroup =
		!!lastActiveLeaf?.parent?.id &&
		memberIDs.includes(lastActiveLeaf.parent.id);
	// The group colour: pane override first, else the parent space's colour
	const spaceColor = spaceMeta?.color || undefined;
	const groupColor = !isSidebar
		? (paneColor !== undefined ? paneColor : spaceColor) || undefined
		: undefined;
	const hasMore =
		!!linkedFolder && linkedFolder.files.length > linkedFolder.offset;
	const title =
		isSidebar || !group
			? titleMap[type]
			: customTitle || DEFAULT_SUB_GROUP_TITLE;
	const shouldShowNewTabButton =
		newTabButtonPlacement === NewTabButtonPlacement.GroupToolbar ||
		newTabButtonPlacement === NewTabButtonPlacement.Both;
	// prettier-ignore
	const iconRenderFn = (iconEl: HTMLElement) => {
		try {
			if (group && ref.current) workspace.trigger(EVENTS.RENDER_GROUP_ICON, group, iconEl, ref.current);
		} catch (e) {
			console.error(e);
		}
	};
	const onIconRender = group ? iconRenderFn : undefined;

	/* Commands */
	/* Commands - Group control */
	const toggleCollapsed = () => {
		if (!group) return;
		const modifiedID = isSidebar ? type : group.id;
		toggleCollapsedGroup(modifiedID, !isCollapsed);
	};
	// The first click shows the group or sub-group, the next ones fold it
	const handleHeaderClick = () => {
		if (isSidebar || !group || isShown) {
			toggleCollapsed();
			return;
		}
		activatePane(app, group);
		if (isCollapsed) toggleCollapsed();
	};
	/* Commands - Title */
	const startEditing = () => {
		if (isSidebar) return;
		setEphemeralTitle(title);
		setIsEditing(true);
	};
	const commitTitle = () => {
		if (!effectiveID || !isEditing) return;
		const trimmedTitle = ephemeralTitle.trim();
		const finalTitle = trimmedTitle || undefined;
		void saveGroupMetadata(effectiveID, { title: finalTitle });
		setIsEditing(false);
	};
	const cancelEditing = () => {
		setIsEditing(false);
		setEphemeralTitle(title);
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
	/* Commands - New tab */
	const createLeafNewTabAndOpen = (e: MouseEvent) => {
		e.stopPropagation();
		if (!group) return;
		const activeMember = spaceID
			? spaceStore.getState().activePane[spaceID]
			: undefined;
		const targetGroup =
			(activeMember && memberIDs.includes(activeMember)
				? tabCacheStore.getState().groups.get(activeMember)?.group
				: null) ?? group;
		createNewTabInPane(app, targetGroup);
	};
	/* Commands - Linked group */
	const unlinkGroup = () => {
		if (!group) return;
		removeLinkedGroup(group);
		setLinkedFolder(null);
		app.workspace.trigger(EVENTS.DEDUPLICATE_TABS);
	};
	const loadMore = () => {
		if (linkedFolder) void linkedFolder.openNextFiles(false);
	};
	/* Commands - Customization */
	/* Commands - Sub-groups (Vertical Tabs X) */
	const toggleSplit = () => {
		if (effectiveID) setSubGroupSplit(app, effectiveID, !isSplit);
	};
	const splitGroup = (direction: "vertical" | "horizontal") => {
		if (!group || !spaceID) return;
		const activeMember = spaceStore.getState().activePane[spaceID];
		const sourcePaneId =
			activeMember && memberIDs.includes(activeMember)
				? activeMember
				: group.id;
		createSubGroup(app, spaceID, {
			split: true,
			direction,
			source: sourcePaneId,
		});
	};
	const openViewMenu = (e: MouseEvent) => {
		e.stopPropagation();
		if (!group) return;
		const menu = createVTMenu("vt-group-view-menu");
		const views: [string, string, GroupViewType][] = [
			[t("defaultView"), "default-view", GroupViewType.Default],
			[t("columnView"), "column-view", GroupViewType.ColumnView],
		];
		for (const [name, action, type] of views) {
			menu.addItem((item) => {
				item.setTitle(name)
					.setChecked(viewType === type)
					.onClick(() => setGroupViewType(group, type));
				item.VTMenuAction = action;
			});
		}
		applyMenuIcons(menu);
		menu.showAtMouseEvent(e.nativeEvent);
	};

	/* Effects */
	// Apply the color to the group container
	useEffect(() => {
		// Clear the pane colour left by earlier versions
		removeColor(group?.containerEl);
	}, [group]);
	// Sync title from bookmark on mount and when group changes
	useEffect(() => {
		if (!group) return;
		const groupId = group.id;
		// Always use metadataService directly for the latest group title.
		const hasCustomTitle = async () =>
			!!(await metadataService.getGroupMetadata(groupId))?.title;
		const syncTitleFromBookmark = async () => {
			if (await hasCustomTitle()) return;
			const titleFromBookmark = await loadNameFromBookmark(app, group);
			if (!titleFromBookmark) return;
			if (await hasCustomTitle()) return;
			void saveGroupMetadata(groupId, { title: titleFromBookmark });
			if (!isEditing) setEphemeralTitle(titleFromBookmark);
		};
		const task = window.setTimeout(
			() => void syncTitleFromBookmark(),
			REFRESH_TIMEOUT
		);
		return () => window.clearTimeout(task);
	});
	// Keep the sidebar toggle buttons in place when panes show or hide
	useEffect(() => {
		workspace.trigger(EVENTS.UPDATE_TOGGLE);
	}, [isShown]);
	// Bind and track the events that used for syncing with Obsidian,
	// when the states are changed outside of the component.
	useEffect(() => {
		if (!group) return;
		eventBindingService.bind("group-view-toggle", group, setViewType, {
			scope: "group-component",
			once: true,
		});
	}, [group]);
	// Sync the linked folder state from the global view state store
	useEffect(() => {
		if (!group) return;
		const linkedFolder = getLinkedFolder(group.id);
		setLinkedFolder(linkedFolder);
	}, [group]);
	// Automatically unlink the group
	useEffect(() => {
		if (group?.isLinkedGroup && !getLinkedFolder(group.id)) {
			unlinkGroup();
		}
	}, [group]);
	// Add mission control toggle button to group tab header
	useEffect(() => {
		if (!isSidebar && showMissionControlToggle) {
			addMissionControlToggle(app, group);
		} else {
			removeMissionControlToggle(group);
		}
	}, [group, isSidebar, showMissionControlToggle]);
	// Double click on resize handle to distribute the siblings' dimensions equally
	useEffect(() => {
		if (!group) return;
		const handleDblClick = () => {
			const children = group.parent?.children;
			if (!children) return;
			const numOfChildren = children.length;
			const dimension = 100 / numOfChildren;
			children.forEach((child) => child.setDimension(dimension));
		};
		group.resizeHandleEl.addEventListener("dblclick", handleDblClick);
		return () => {
			group.resizeHandleEl.removeEventListener(
				"dblclick",
				handleDblClick
			);
		};
	}, [group]);

	/* Menu */
	const buildMenu = () => {
		const menu = createVTMenu("vt-group-menu");
		// Customization
		menu.addItem((item) => {
			item.setSection("customization")
				.setTitle(t("rename"))
				.onClick(handleTitleEditToggle);
			item.VTMenuAction = "rename";
		});
		if (!isSidebar && effectiveID && spaceID) {
			menu.addItem((item) => {
				item.setSection("customization")
					.setTitle(t("changeColor"))
					.onClick(() =>
						pickPaneColor(app, effectiveID, spaceColor)
					);
				item.VTMenuAction = "set-color";
			});
		}
		// Sub-groups (Vertical Tabs X)
		if (!isSidebar && group && spaceID) {
			menu.addSeparator();
			if (nested && canShowSplit) {
				menu.addItem((item) => {
					item.setSection("sub-groups")
						.setIcon("lucide-columns-2")
						.setTitle(t("showAsSplit"))
						.setChecked(isSplit)
						.onClick(toggleSplit);
				});
			}
			menu.addItem((item) => {
				item.setSection("sub-groups")
					.setIcon("lucide-list-plus")
					.setTitle(t("newSubGroup"))
					.onClick(() => createSubGroup(app, spaceID));
			});
			menu.addItem((item) => {
				item.setSection("sub-groups")
					.setIcon("lucide-separator-vertical")
					.setTitle(t("splitRight"))
					.onClick(() => splitGroup("vertical"));
			});
			menu.addItem((item) => {
				item.setSection("sub-groups")
					.setIcon("lucide-separator-horizontal")
					.setTitle(t("splitDown"))
					.onClick(() => splitGroup("horizontal"));
			});
			if (spaceSize > 1) {
				menu.addItem((item) => {
					item.setSection("sub-groups")
						.setIcon("lucide-folder-output")
						.setTitle(t("moveToOwnGroup"))
						.onClick(() => {
							if (effectiveID)
								moveSubGroupToSpace(app, effectiveID, NEW_SPACE);
						});
				});
			}
			const otherSpaces = listSpaces(app).filter(
				(space) => space.id !== spaceID
			);
			if (otherSpaces.length > 0) {
				menu.addItem((item) => {
					item.setSection("sub-groups")
						.setIcon("lucide-folder-input")
						.setTitle(t("moveIntoGroup"));
					const submenu = item.setSubmenu();
					otherSpaces.forEach((space) => {
						submenu.addItem((subitem) => {
							subitem
								.setTitle(space.title)
								.onClick(() => {
									if (effectiveID)
										moveSubGroupToSpace(
											app,
											effectiveID,
											space.id
										);
								});
						});
					});
				});
			}
		}
		// Group view
		menu.addSeparator();
		menu.addItem((item) => {
			item.setSection("group-view")
				.setTitle(t("defaultView"))
				.setDisabled(viewType === GroupViewType.Default)
				.onClick(() => setGroupViewType(group, GroupViewType.Default));
			item.VTMenuAction = "default-view";
		});
		menu.addItem((item) => {
			item.setSection("group-view")
				.setTitle(t("columnView"))
				.setDisabled(viewType === GroupViewType.ColumnView)
				.onClick(() =>
					setGroupViewType(group, GroupViewType.ColumnView)
				);
			item.VTMenuAction = "column-view";
		});
		// Tab control
		menu.addSeparator();
		menu.addItem((item) => {
			item.setSection("control")
				.setTitle("Bookmark all")
				.onClick(() => {
					if (group) void createBookmarkForGroup(app, group, title);
				});
			item.VTMenuAction = "bookmark-all";
		});
		menu.addItem((item) => {
			item.setSection("control")
				.setTitle("Bookmark and close all")
				.onClick(async () => {
					if (group) {
						await createBookmarkForGroup(app, group, title);
						group.detach();
					}
				});
			item.VTMenuAction = "bookmark-and-close-all";
		});
		menu.addItem((item) => {
			item.setSection("control")
				.setTitle("Close all")
				.onClick(() => {
					const cachedGroups = tabCacheStore.getState().groups;
					memberIDs.forEach((id) => cachedGroups.get(id)?.group?.detach());
				});
			item.VTMenuAction = "close-all";
		});
		// Wiki links
		menu.addSeparator();
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Copy as internal links")
				.onClick(() => {
					if (!group) return;
					const links = group.children.map((child) =>
						getWikiLinkFromLeaf(app, child)
					);
					if (links.length > 0)
						void navigator.clipboard.writeText(links.join("\n"));
				});
			item.VTMenuAction = "copy-as-internal-links";
		});
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Copy as list")
				.onClick(() => {
					if (!group) return;
					const links = group.children.map(
						(child) => "- " + getWikiLinkFromLeaf(app, child)
					);
					if (links.length > 0)
						void navigator.clipboard.writeText(links.join("\n"));
				});
			item.VTMenuAction = "copy-as-list";
		});
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Copy as embeds")
				.onClick(() => {
					if (!group) return;
					const links = group.children.map((child) =>
						getEmbedLinkFromLeaf(app, child)
					);
					if (links.length > 0)
						void navigator.clipboard.writeText(links.join("\n"));
				});
			item.VTMenuAction = "copy-as-embeds";
		});
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Insert as internal links")
				.onClick(() => {
					if (!group) return;
					const links = group.children.map((child) =>
						getWikiLinkFromLeaf(app, child)
					);
					if (links.length > 0 && lastActiveLeaf)
						insertToEditor(app, links.join("\n"), lastActiveLeaf);
				});
			item.VTMenuAction = "insert-as-internal-links";
		});
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Insert as list")
				.onClick(() => {
					if (!group) return;
					const links = group.children.map(
						(child) => "- " + getWikiLinkFromLeaf(app, child)
					);
					if (links.length > 0 && lastActiveLeaf)
						insertToEditor(app, links.join("\n"), lastActiveLeaf);
				});
			item.VTMenuAction = "insert-as-list";
		});
		menu.addItem((item) => {
			item.setSection("wiki-link")
				.setTitle("Insert as embeds")
				.onClick(() => {
					if (!group) return;
					const links = group.children.map((child) =>
						getEmbedLinkFromLeaf(app, child)
					);
					if (links.length > 0 && lastActiveLeaf)
						insertToEditor(app, links.join("\n"), lastActiveLeaf);
				});
			item.VTMenuAction = "insert-as-embeds";
		});

		applyMenuIcons(menu);
		if (group) workspace.trigger(EVENTS.ON_GROUP_MENU, menu, group);
		return menu;
	};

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
			{!isSidebar &&
				!isEditing &&
				group &&
				!alwaysOpenInNewTab &&
				shouldShowNewTabButton && (
					<IconButton
						icon="plus"
						action="new-tab"
						tooltip={t("newTab")}
						onClick={createLeafNewTabAndOpen}
					/>
				)}
			{!isSidebar && !isEditing && group && (
				<IconButton
					icon={VIEW_ICONS[viewType]}
					action="group-view"
					tooltip={t("groupView")}
					isActive={viewType !== GroupViewType.Default}
					onClick={openViewMenu}
				/>
			)}
			{!isEditing && group && nested && !isSidebar && canShowSplit && (
				<IconButton
					icon="columns-2"
					action="toggle-split"
					tooltip={
						isSplit
							? t("shownAsSplitTooltip")
							: t("shownAloneTooltip")
					}
					isActive={isSplit}
					onClick={toggleSplit}
				/>
			)}
			{!isSidebar && !isEditing && (
				<IconButton
					icon="more-vertical"
					action="more-options"
					tooltip={t("subgroupOptions")}
					onClick={(e) => {
						e.stopPropagation();
						buildMenu().showAtMouseEvent(e.nativeEvent);
					}}
				/>
			)}
		</Fragment>
	);

	return (
		<NavigationTreeItem
			ref={ref}
			id={isSidebar ? null : group?.id ?? null}
			isTab={false}
			isLinkedGroup={!!linkedFolder}
			title={isEditing ? titleEditor : title}
			isRenaming={isEditing}
			onClick={handleHeaderClick}
			onContextMenu={(e) => buildMenu().showAtMouseEvent(e.nativeEvent)}
			dataType={type}
			toolbar={toolbar}
			icon="right-triangle"
			color={groupColor}
			iconRevision={activeFileTick}
			onIconRender={onIconRender}
			isCollapsed={isCollapsed && !isSingleGroupInView && !headless} // Single group should not be collapsed
			isSidebar={isSidebar}
			isSingleGroup={isSingleGroupInView || !!headless}
			isActiveGroup={isActiveGroup}
			classNames={{
				"is-active-group": isActiveGroup,
				"is-sub-group": !!nested,
				"is-shown-pane": isShown && !isSidebar,
				"is-split-pane": isSplit && !!nested,
			}}
		>
			{!!linkedFolder && (
				<LinkedGroupButton
					title={`Unlink "${linkedFolder.folder.path}"`}
					icon="unlink"
					onClick={unlinkGroup}
				/>
			)}
			{children && children(isSingleGroupInView || !!headless, viewType)}
			{hasMore && (
				<LinkedGroupButton
					title="Load more"
					icon="ellipsis"
					onClick={loadMore}
				/>
			)}
		</NavigationTreeItem>
	);
};
