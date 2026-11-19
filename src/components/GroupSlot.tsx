import { useApp } from "src/models/PluginContext";
import { NavigationTreeItem } from "./NavigationTreeItem";
import { runWithCanSplit } from "src/services/PlatformCanSplit";
import { expectPaneIn, NEW_SPACE, showLeaf } from "src/stores/SpaceStore";
import { createSubGroup } from "src/services/SpaceActions";
import { Identifier } from "src/models/VTWorkspace";

interface GroupSlotProps {
	/** When set, the slot adds a sub-group to this group instead of a new group. */
	space?: Identifier | null;
}

export const GroupSlot = ({ space }: GroupSlotProps) => {
	const app = useApp();
	const workspace = app.workspace;

	const createLeafNewGroupAndOpen = () => {
		if (space) {
			createSubGroup(app, space);
			return;
		}
		const source = workspace.getMostRecentLeaf(workspace.rootSplit);
		if (!source) return;
		const { clientHeight, clientWidth } = source.parent.containerEl;
		const direction =
			clientHeight > clientWidth ? "horizontal" : "vertical";
		expectPaneIn(NEW_SPACE);
		const leaf = runWithCanSplit(() =>
			workspace.createLeafBySplit(source, direction)
		);
		showLeaf(app, leaf);
	};

	return (
		<NavigationTreeItem
			title={space ? "New sub-group" : "New group"}
			icon="plus"
			id={`slot-new`}
			isTab={false}
			isGroupSlot={true}
			onClick={createLeafNewGroupAndOpen}
		/>
	);
};
