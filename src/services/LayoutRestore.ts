import { around } from "monkey-around";
import { Platform, Workspace, WorkspaceItem, WorkspaceLeaf } from "obsidian";
import {
	computeHiddenPaneIds,
	HIDDEN_CLASS,
	spaceStore,
} from "src/stores/SpaceStore";

// Vertical Tabs X: when Obsidian rebuilds the saved layout (app start, or a
// saved workspace being loaded), the panes of groups that are not on screen
// get the hidden class as soon as they are built. They never paint, so the
// first frame looks like Obsidian without the plugin, and Obsidian leaves
// their tabs unloaded until the group is opened.

type LayoutJson = {
	type?: string;
	id?: string;
	currentTab?: number;
	children?: LayoutJson[];
};
type SavedLayout = { main?: unknown; left?: LayoutJson; right?: LayoutJson };
type BuiltItem = WorkspaceItem & {
	containerEl?: HTMLElement;
	children?: BuiltItem[];
};
// Obsidian internals (not in the public API), typed only as far as used here
type LayoutWorkspace = {
	setLayout(layout: SavedLayout): Promise<void>;
	deserializeLayout(
		json: LayoutJson,
		kind: string | null
	): Promise<BuiltItem | null>;
};

let hiddenIds: Set<string> | null = null;

const isHidden = (item: BuiltItem) =>
	!!item.containerEl?.classList.contains(HIDDEN_CLASS);

/** The saved `currentTab` of the sidebar tab group holding `leafId`. */
function savedSidebarTab(layout: SavedLayout, leafId: string): number | undefined {
	let found: number | undefined;
	const walk = (node: LayoutJson | undefined) => {
		if (!node || found !== undefined) return;
		if (node.type === "tabs" && node.children?.some((c) => c.id === leafId)) {
			found = node.currentTab ?? 0;
			return;
		}
		node.children?.forEach(walk);
	};
	walk(layout.left);
	walk(layout.right);
	return found;
}

/** The tab that was selected in the open group's active sub-group. */
function rememberedEditorLeaf(workspace: Workspace): WorkspaceLeaf | null {
	const { activeSpace, activePane } = spaceStore.getState();
	const paneId = activeSpace ? activePane[activeSpace] : undefined;
	if (!paneId) return null;
	let found: WorkspaceLeaf | null = null;
	workspace.iterateRootLeaves((leaf) => {
		if (found || leaf.parent?.id !== paneId) return;
		const pane = leaf.parent;
		found = pane.children[pane.currentTab] ?? leaf;
	});
	return found;
}

/**
 * Obsidian ends a layout restore by focusing the leaf that was active last.
 * When that is a sidebar leaf (for example the file explorer) it also flips
 * that sidebar to it, a second after the saved tab (Vertical Tabs) was shown.
 * Keep the saved tab and give focus to the editor instead.
 */
function keepSavedSidebarTab(workspace: Workspace, layout: SavedLayout) {
	const active = workspace.activeLeaf;
	if (!active) return;
	const root = active.getRoot();
	if (root !== workspace.leftSplit && root !== workspace.rightSplit) return;
	const saved = savedSidebarTab(layout, active.id);
	const group = active.parent as unknown as {
		children: unknown[];
		selectTabIndex?: (index: number) => void;
	};
	if (saved === undefined || !group.children[saved]) return;
	if (group.children[saved] === active) return;
	group.selectTabIndex?.(saved);
	const editorLeaf =
		rememberedEditorLeaf(workspace) ??
		workspace.getMostRecentLeaf(workspace.rootSplit);
	if (editorLeaf) workspace.setActiveLeaf(editorLeaf, { focus: true });
}

export function patchLayoutRestore(): () => void {
	if (Platform.isPhone) return () => {};
	return around(Workspace.prototype as unknown as LayoutWorkspace, {
		setLayout(old) {
			return async function (this: LayoutWorkspace, layout) {
				hiddenIds = computeHiddenPaneIds(layout?.main);
				try {
					await old.call(this, layout);
					if (layout) {
						keepSavedSidebarTab(this as unknown as Workspace, layout);
					}
				} finally {
					hiddenIds = null;
				}
			};
		},
		deserializeLayout(old) {
			return async function (this: LayoutWorkspace, json, kind) {
				const item = await old.call(this, json, kind);
				if (!hiddenIds || !item || !json) return item;
				if (json.type === "tabs" && json.id && hiddenIds.has(json.id)) {
					item.containerEl?.classList.add(HIDDEN_CLASS);
				} else if (
					json.type === "split" &&
					kind !== "root" &&
					item.children &&
					item.children.length > 0 &&
					item.children.every(isHidden)
				) {
					item.containerEl?.classList.add(HIDDEN_CLASS);
				}
				return item;
			};
		},
	});
}
