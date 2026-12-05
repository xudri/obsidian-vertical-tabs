import { tabCacheStore } from "src/stores/TabCacheStore";
import { Tab } from "./Tab";
import { Group } from "./Group";
import {
	closestCenter,
	DndContext,
	DragEndEvent,
	DragOverlay,
	DragStartEvent,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { useApp, useSettings } from "src/models/PluginContext";
import { Fragment, useState } from "react";
import { CssClasses, toClassName } from "src/utils/CssClasses";
import { SortableContext } from "@dnd-kit/sortable";
import { createPortal } from "react-dom";
import {
	moveTab,
	moveTabToEnd,
	moveTabToNewGroup,
	moveMultipleTabs,
	moveMultipleTabsToEnd,
	moveMultipleTabsToNewGroup,
} from "src/services/MoveTab";
import { GroupSlot } from "./GroupSlot";
import { Identifier } from "src/models/VTWorkspace";
import { Platform, WorkspaceLeaf } from "obsidian";
import { makeLeafNonEphemeral } from "src/services/EphemeralTabs";
import { TabSlot } from "./TabSlot";
import { useTabSelection } from "src/stores/TabSelectionStore";
import {
	getSubGroupId,
	isInMainWindow,
	RECENT_FILES_SPACE,
	spaceStore,
} from "src/stores/SpaceStore";
import { SpaceSwitcher } from "./SpaceSwitcher";
import { RecentFiles } from "./RecentFiles";
import { t } from "src/i18n";

export const NavigationContent = () => {
	const groupIDs = tabCacheStore((state) => state.groupIDs);
	const groups = tabCacheStore((state) => state.groups);
	const leaves = tabCacheStore((state) => state.leaves);
	const { moveGroupBefore, moveGroupToEnd } = tabCacheStore.getActions();
	const { getSelectedTabs, isTabSelected, clearTabSelection } =
		useTabSelection();
	const app = useApp();
	const paneToSpace = spaceStore((state) => state.paneToSpace);
	const paneSubGroup = spaceStore((state) => state.paneSubGroup);
	const activePaneMap = spaceStore((state) => state.activePane);
	const activeSpace = spaceStore((state) => state.activeSpace);
	// A dropped tab becomes a sub-group of the open group
	const newPaneSpace = activeSpace ?? undefined;
	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
	);
	const [isDragging, setIsDragging] = useState(false);
	const [isDraggingGroup, setIsDraggingGroup] = useState(false);

	const handleDragStart = (event: DragStartEvent) => {
		setIsDragging(true);
		const { active } = event;
		const isActiveTab = (active.data.current as { isTab: boolean }).isTab;
		setIsDraggingGroup(!isActiveTab);
	};

	const handleDragEnd = async (event: DragEndEvent) => {
		setIsDragging(false);
		setIsDraggingGroup(false);
		const { active, over } = event;
		const activeID = active.id as Identifier;
		// Vertical Tabs X: a tab dropped outside the window moves to a new window
		const start = event.activatorEvent as Partial<PointerEvent> | null;
		if (
			Platform.isDesktopApp &&
			(active.data.current as { isTab: boolean }).isTab &&
			typeof start?.clientX === "number" &&
			typeof start?.clientY === "number"
		) {
			const x = start.clientX + event.delta.x;
			const y = start.clientY + event.delta.y;
			const win = activeWindow;
			const isOutside =
				x < 0 || y < 0 || x > win.innerWidth || y > win.innerHeight;
			const leaf = isOutside ? app.workspace.getLeafById(activeID) : null;
			if (leaf) {
				app.workspace.moveLeafToPopout(leaf, {
					x: win.screenX + x,
					y: win.screenY + y,
				});
				return;
			}
		}
		if (!over) return;
		const overID = over.id as Identifier;
		const isActiveTab = (active.data.current as { isTab: boolean }).isTab;
		const isOverTab = (over.data.current as { isTab: boolean }).isTab;

		// prettier-ignore
		if (isActiveTab) {
			const selectedTabs = getSelectedTabs();
			const hasMultipleSelection =
				selectedTabs.length > 1 && isTabSelected(activeID);

			let movedTabs: WorkspaceLeaf[] = [];

			if (hasMultipleSelection) {
				// Handle multiple tab movement
				if (isOverTab) {
					movedTabs = moveMultipleTabs(app, selectedTabs, overID);
				} else {
					const groupID = overID.startsWith("slot") ? overID.slice(5) : overID;
					if (groupID === "new") {
						movedTabs = await moveMultipleTabsToNewGroup(app, selectedTabs, newPaneSpace);
					} else {
						const parent = groups.get(groupID)?.group;
						if (parent) movedTabs = moveMultipleTabsToEnd(app, selectedTabs, parent);
					}
				}
				clearTabSelection();
			} else {
				// Handle single tab movement
				let movedTab: WorkspaceLeaf | null = null;
				if (isOverTab) {
					movedTab = moveTab(app, activeID, overID);
				} else {
					const groupID = overID.startsWith("slot") ? overID.slice(5) : overID;
					if (groupID === "new") {
						movedTab = await moveTabToNewGroup(app, activeID, newPaneSpace);
					} else {
						const parent = groups.get(groupID)?.group;
						if (parent) movedTab = moveTabToEnd(app, activeID, parent);
					}
				}
				if (movedTab) movedTabs = [movedTab];
			}

			// Make moved tabs non-ephemeral if setting is enabled
			if (movedTabs.length > 0 && useSettings.getState().ephemeralTabs) {
				for (const tab of movedTabs) {
					makeLeafNonEphemeral(tab);
				}
			}
		} else {
			if (isOverTab) {
				const leaf = app.workspace.getLeafById(overID);
				if (!leaf) return;
				moveGroupBefore(activeID, leaf.parent.id);
			} else {
				if (overID === "slot-new") {
					moveGroupToEnd(activeID);
				} else {
					moveGroupBefore(activeID, overID);
				}
			}
		}
		// Refresh synchronously right after drag-and-drop to eliminate snap-back lag
		tabCacheStore.getActions().refresh(app);
	};

	const rootContainerClasses: CssClasses = {
		"obsidian-vertical-tabs-container": true,
		"is-dragging-group": isDraggingGroup,
	};

	const containerClasses: CssClasses = {
		"is-dragging": isDragging,
	};

	// prettier-ignore
	const renderGroup = (
		groupID: Identifier,
		nested = false,
		headless = false,
		subGroupID?: Identifier,
		memberGroupIDs?: Identifier[]
	) => {
		const groupEntry = groups.get(groupID);
		if (!groupEntry) return null;
		const effectiveID = subGroupID ?? groupID;
		const memberIDs = memberGroupIDs ?? [groupID];
		const combinedLeafIDs: Identifier[] = [];
		const seenLeaves = new Set<Identifier>();
		// Vertical Tabs X: which split pane each tab lives in, for the dividers
		const leafPane = new Map<Identifier, Identifier>();
		for (const mid of memberIDs) {
			const entry = groups.get(mid);
			if (!entry) continue;
			for (const lid of entry.leafIDs) {
				if (!seenLeaves.has(lid)) {
					seenLeaves.add(lid);
					combinedLeafIDs.push(lid);
					leafPane.set(lid, mid);
				}
			}
		}
		const showSplitDividers = memberIDs.length > 1;
		const activePaneId = activeSpace
			? activePaneMap[activeSpace]
			: undefined;
		const slotGroup =
			(activePaneId && memberIDs.includes(activePaneId)
				? groups.get(activePaneId)?.group
				: undefined) ?? groupEntry.group;
		return (
			<Group
				key={effectiveID}
				type={groupEntry.groupType}
				group={groupEntry.group}
				nested={nested}
				headless={headless}
				subGroupID={effectiveID}
				memberGroupIDs={memberIDs}
			>
				{(isSingleGroup, viewType) => (
					<SortableContext items={[...combinedLeafIDs, `slot-${effectiveID}`]}>
						{combinedLeafIDs.map((leafID, index, array) => {
							const isLast = index === array.length - 1;
							const leaf = leaves.get(leafID)?.leaf;
							if (!leaf) return null;
							const prevID = index > 0 ? array[index - 1] : undefined;
							const startsNewPane =
								showSplitDividers &&
								prevID !== undefined &&
								leafPane.get(prevID) !== leafPane.get(leafID);
							return (
								<Fragment key={leafID}>
									{startsNewPane && (
										<div
											className="vt-split-divider"
											role="separator"
											aria-label={t("splitDividerLabel")}
										/>
									)}
									<Tab
										leaf={leaf}
										index={index + 1}
										isLast={isLast}
										isSingleGroup={isSingleGroup}
										viewType={viewType}
									/>
								</Fragment>
							)}
						)}
						<TabSlot group={slotGroup} groupID={effectiveID} forceNewTab={headless} />
					</SortableContext>
				)}
			</Group>
		);
	};

	// Vertical Tabs X: only the sub-groups of the open group are listed.
	// Multiple split panes sharing the same sub-group ID stay grouped under one header.
	const renderTopLevel = (groupID: Identifier) => {
		const spaceID = paneToSpace[groupID];
		if (!spaceID) return renderGroup(groupID);
		const pane = groups.get(groupID)?.group;
		if (pane && !isInMainWindow(app, pane)) return renderGroup(groupID);
		if (spaceID !== activeSpace) return null;

		const sgId = getSubGroupId({ paneSubGroup }, groupID);
		const spacePaneIDs = groupIDs.filter(
			(id) => paneToSpace[id] === spaceID && groups.has(id)
		);
		const memberGroupIDs = spacePaneIDs.filter(
			(id) => getSubGroupId({ paneSubGroup }, id) === sgId
		);
		if (memberGroupIDs[0] !== groupID) return null;

		const distinctSubGroups = new Set(
			spacePaneIDs.map((id) => getSubGroupId({ paneSubGroup }, id))
		);
		return renderGroup(
			groupID,
			true,
			distinctSubGroups.size === 1 || spaceID === RECENT_FILES_SPACE,
			sgId,
			memberGroupIDs
		);
	};

	// prettier-ignore
	return (
		<div className={toClassName(rootContainerClasses)}>
			<SpaceSwitcher />
			<div className={toClassName(containerClasses)}>
				<RecentFiles />
				<DndContext
					sensors={sensors}
					collisionDetection={closestCenter}
					onDragStart={handleDragStart}
					onDragEnd={(event) => void handleDragEnd(event)}
				>
					<SortableContext items={[...groupIDs, "slot-new"]}>
						{groupIDs.map(renderTopLevel)}
						<GroupSlot space={newPaneSpace} />
					</SortableContext>
					{createPortal(<DragOverlay />, activeDocument.body)}
				</DndContext>
			</div>
		</div>
	);
};
