import { Identifier } from "src/models/VTWorkspace";
import { NavigationTreeItem } from "./NavigationTreeItem";
import { useApp, useSettings } from "src/models/PluginContext";
import { createNewTabInPane } from "src/services/SpaceActions";
import { WorkspaceParent } from "obsidian";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { NewTabButtonPlacement } from "src/models/NewTab";

interface TabSlotProps {
	group: WorkspaceParent | null;
	groupID: Identifier;
	/** The pane has no header, so its "new tab" button is shown here. */
	forceNewTab?: boolean;
}

export const TabSlot = ({ group, groupID, forceNewTab }: TabSlotProps) => {
	const app = useApp();
	const newTabButtonPlacement = useSettings(
		(state) => state.newTabButtonPlacement
	);
	const { hasOnlyOneGroup } = tabCacheStore.getActions();
	const alwaysOpenInNewTab = useSettings((state) => state.alwaysOpenInNewTab);
	const shouldShowNewTabButton =
		newTabButtonPlacement === NewTabButtonPlacement.TabSlot ||
		newTabButtonPlacement === NewTabButtonPlacement.Both;
	const asNewTabButton =
		(shouldShowNewTabButton || hasOnlyOneGroup() || !!forceNewTab) &&
		!!group &&
		!alwaysOpenInNewTab &&
		newTabButtonPlacement !== NewTabButtonPlacement.None;

	const onClick = () => {
		if (asNewTabButton && group) {
			createNewTabInPane(app, group);
		}
	};

	return (
		<NavigationTreeItem
			classNames={{ "as-new-tab-button": asNewTabButton }}
			title={asNewTabButton ? "New tab" : ""}
			icon={asNewTabButton ? "plus" : "slot"}
			id={`slot-${groupID}`}
			isTab={true}
			isTabSlot={true}
			onClick={onClick}
		/>
	);
};
