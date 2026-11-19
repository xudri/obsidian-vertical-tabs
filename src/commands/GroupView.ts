import ObsidianVerticalTabs from "src/main";
import { useViewState } from "src/models/ViewState";
import { GroupViewType } from "src/models/VTGroupView";
import { toggleMissionControlOverview } from "src/events/QuickTabSwitcher";

export function registerGroupViewCommands(plugin: ObsidianVerticalTabs) {
	const { setGroupViewTypeForCurrentGroup: setGroupView } =
		useViewState.getState();
	return [
		plugin.addCommand({
			id: "set-current-group-default-view",
			name: "Set current group as default view",
			callback: () => setGroupView(GroupViewType.Default),
		}),
		plugin.addCommand({
			id: "set-current-group-column-view",
			name: "Set current group as column view",
			callback: () => setGroupView(GroupViewType.ColumnView),
		}),
		plugin.addCommand({
			id: "set-current-group-mission-control-view",
			// Kept for hotkeys assigned before 1.8.0
			name: "Open All Tabs (old command)",
			// Vertical Tabs X: kept for existing hotkeys; opens the All Tabs overlay
			callback: () => toggleMissionControlOverview(plugin.app),
		}),
	];
}
