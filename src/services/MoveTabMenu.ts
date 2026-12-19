import { App, Menu, Platform, WorkspaceLeaf, WorkspaceParent } from "obsidian";
import { DEFAULT_SUB_GROUP_TITLE } from "src/constants/Predefined";
import { Identifier } from "src/models/VTWorkspace";
import { listSpaces } from "src/services/SpaceActions";
import { moveTabToEnd, moveTabToNewGroup } from "src/services/MoveTab";
import { getSubGroupId, setSpaceMeta, spaceStore } from "src/stores/SpaceStore";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { GroupNameModal } from "src/views/GroupNameModal";
import { t } from "src/i18n";

/*
 * Vertical Tabs X: the "Move to group" part of a tab's menu, built from the
 * same list as the group dropdown, so it always shows the real groups with
 * their names and order. A group with several sub-groups opens a submenu of
 * them (on phones: one line per sub-group); the sub-group the tab is in is
 * checked and cannot be chosen.
 */

interface SubGroupTarget {
	id: Identifier;
	title: string;
	pane: WorkspaceParent;
}

function subGroupsOf(paneIDs: Identifier[]): SubGroupTarget[] {
	const { paneSubGroup } = spaceStore.getState();
	const { groups, groupMetadata } = tabCacheStore.getState();
	const result: SubGroupTarget[] = [];
	const seen = new Map<Identifier, SubGroupTarget>();
	for (const paneID of paneIDs) {
		const id = getSubGroupId({ paneSubGroup }, paneID);
		const title = groupMetadata.get(paneID)?.title;
		const known = seen.get(id);
		if (known) {
			if (known.title === DEFAULT_SUB_GROUP_TITLE && title) {
				known.title = title;
			}
			continue;
		}
		const pane = groups.get(paneID)?.group;
		if (!pane) continue;
		const entry = { id, title: title || DEFAULT_SUB_GROUP_TITLE, pane };
		seen.set(id, entry);
		result.push(entry);
	}
	return result;
}

export function addMoveTabMenuItems(
	menu: Menu,
	app: App,
	leaf: WorkspaceLeaf
) {
	const { paneSubGroup } = spaceStore.getState();
	const currentPane = leaf.parent?.id;
	const currentSubGroup = currentPane
		? getSubGroupId({ paneSubGroup }, currentPane)
		: undefined;
	const nested = !Platform.isPhone;

	for (const space of listSpaces(app)) {
		const subGroups = subGroupsOf(space.paneIDs);
		if (subGroups.length === 0) continue;
		const only = subGroups.length === 1 ? subGroups[0] : undefined;
		if (only) {
			const isHere = only.id === currentSubGroup;
			menu.addItem((item) =>
				item
					.setTitle(space.title)
					.setChecked(isHere ? true : null)
					.setDisabled(isHere)
					.onClick(() => moveTabToEnd(app, leaf.id, only.pane))
			);
			continue;
		}
		if (nested) {
			menu.addItem((item) => {
				item.setTitle(space.title).setChecked(
					subGroups.some((s) => s.id === currentSubGroup)
						? true
						: null
				);
				const submenu = item.setSubmenu();
				submenu.isVTMenu = true;
				for (const sub of subGroups) {
					const isHere = sub.id === currentSubGroup;
					submenu.addItem((subitem) =>
						subitem
							.setTitle(sub.title)
							.setChecked(isHere ? true : null)
							.setDisabled(isHere)
							.onClick(() => moveTabToEnd(app, leaf.id, sub.pane))
					);
				}
			});
		} else {
			for (const sub of subGroups) {
				const isHere = sub.id === currentSubGroup;
				menu.addItem((item) =>
					item
						.setTitle(`${space.title} › ${sub.title}`)
						.setChecked(isHere ? true : null)
						.setDisabled(isHere)
						.onClick(() => moveTabToEnd(app, leaf.id, sub.pane))
				);
			}
		}
	}

	menu.addSeparator();
	menu.addItem((item) => {
		item.setTitle(t("newGroup")).onClick(() =>
			moveTabToNewGroup(app, leaf.id)
		);
		item.VTMenuAction = "new-group";
	});
	menu.addItem((item) => {
		item.setTitle(t("newGroupWithName")).onClick(() => {
			new GroupNameModal(app, (groupName) => {
				void moveTabToNewGroup(app, leaf.id).then((movedLeaf) => {
					if (!movedLeaf) return;
					// the new group exists once the layout has settled
					window.setTimeout(() => {
						const pane = movedLeaf.parent?.id;
						const space = pane
							? spaceStore.getState().paneToSpace[pane]
							: undefined;
						if (space) setSpaceMeta(space, { title: groupName });
					}, 100);
				});
			}).open();
		});
		item.VTMenuAction = "new-group-with-name";
	});
}
