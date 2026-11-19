import { App, debounce, WorkspaceParent } from "obsidian";
import { Identifier } from "./VTWorkspace";
import { EVENTS } from "src/constants/Events";
import { sortLeafDomsInGroup } from "src/services/SortTabDom";
import { REFRESH_TIMEOUT_LONG } from "src/constants/Timeouts";

// Vertical Tabs X: the per-pane Mission Control grid was removed in 1.8.0;
// Mission Control lives only in the unified All Tabs overlay
// (src/events/QuickTabSwitcher.ts).
export enum GroupViewType {
	Default = "vt-default-view",
	ColumnView = "vt-column-view",
}

const LEGACY_VIEW_CLASSES = [
	"vt-mission-control-view",
	"vt-mc-entering",
	"vt-mc-exiting",
	"vt-continuous-view",
	"vt-continuous-view-show-metadata",
	"vt-continuous-view-show-backlinks",
];

function normalizeGroupViewType(
	el: HTMLElement | null,
	viewType: GroupViewType
) {
	if (!el) return;
	el.classList.add(viewType);
	Object.values(GroupViewType).forEach((targetType) => {
		if (targetType !== viewType) el.classList.remove(targetType);
	});
	el.classList.remove(...LEGACY_VIEW_CLASSES);
}

export function identifyGroupViewType(
	group: WorkspaceParent | null
): GroupViewType {
	if (!group || !group.containerEl) return GroupViewType.Default;
	const viewType = group.containerEl.classList.contains(
		GroupViewType.ColumnView
	)
		? GroupViewType.ColumnView
		: GroupViewType.Default;
	normalizeGroupViewType(group.containerEl, viewType);
	return viewType;
}

export function setGroupViewType(
	group: WorkspaceParent | null,
	viewType: GroupViewType
) {
	if (!group || !group.containerEl) return;
	normalizeGroupViewType(group.containerEl, viewType);
	group.trigger(EVENTS.GROUP_VIEW_CHANGE, viewType);
	group.setStacked(false);
	if (viewType === GroupViewType.ColumnView) sortLeafDomsInGroup(group);
}

export function refreshGroupViewTypes(app: App) {
	const processedGroups = new Set<Identifier>();
	app.workspace.iterateAllLeaves((leaf) => {
		const group = leaf.parent;
		if (!group || processedGroups.has(group.id)) return;
		identifyGroupViewType(group);
		processedGroups.add(group.id);
	});
}

export function syncUIForGroupView(group: WorkspaceParent | null) {
	if (!group) return;
	const viewType = identifyGroupViewType(group);
	if (viewType === GroupViewType.Default) return;
	sortLeafDomsInGroup(group);
}

export const setColumnViewMinWidth = debounce((value: number) => {
	activeDocument.body.style.setProperty(
		"--vt-column-view-min-width",
		`${value}px`
	);
}, REFRESH_TIMEOUT_LONG);
