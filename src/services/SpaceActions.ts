import {
	App,
	Menu,
	Notice,
	TFile,
	View,
	ViewState,
	WorkspaceLeaf,
	WorkspaceParent,
	WorkspaceSplit,
} from "obsidian";
import { DEFAULT_GROUP_TITLE } from "src/constants/Predefined";
import { Identifier } from "src/models/VTWorkspace";
import {
	activateSpace,
	dissolveSpace,
	expectPaneIn,
	getPanesOfSpace,
	isInMainWindow,
	RECENT_FILES_SPACE,
	reconcileSpaces,
	setPaneColor,
	setPaneSplit,
	setSpaceMeta,
	showLeaf,
	spaceStore,
} from "src/stores/SpaceStore";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { ColorPickerModal } from "src/views/ColorPickerModal";
import { GroupNameModal } from "src/views/GroupNameModal";
import { runWithCanSplit } from "./PlatformCanSplit";
import { t } from "src/i18n";

/* Vertical Tabs X: what can be done to a top-level group ("space"). */

export interface SpaceSummary {
	id: Identifier;
	title: string;
	color?: string;
	paneIDs: Identifier[];
}

/** Title of a group: its own name, else its first sub-group's. */
export function getSpaceTitle(
	space: Identifier,
	firstPane: Identifier | undefined
): string {
	if (space === RECENT_FILES_SPACE) {
		return spaceStore.getState().meta[space]?.title || t("recentFiles");
	}
	const meta = spaceStore.getState().meta[space];
	const paneTitle = firstPane
		? tabCacheStore.getState().groupMetadata.get(firstPane)?.title
		: undefined;
	return meta?.title || paneTitle || DEFAULT_GROUP_TITLE;
}

/** Every group of the main window, in canonical user order. */
export function listSpaces(app: App): SpaceSummary[] {
	const { paneToSpace, meta, spaceOrder } = spaceStore.getState();
	const { groupIDs } = tabCacheStore.getState();
	const panesBySpace = new Map<Identifier, Identifier[]>();

	for (const paneID of groupIDs) {
		const space = paneToSpace[paneID];
		if (!space) continue;
		const panes = getPanesOfSpace(app, space);
		const first = panes[0];
		if (!first || !isInMainWindow(app, first)) continue;
		if (!panesBySpace.has(space)) {
			panesBySpace.set(
				space,
				panes.map((p) => p.id)
			);
		}
	}

	const result: SpaceSummary[] = [];

	const orderedUserSpaces = [
		...spaceOrder.filter(
			(s) => s !== RECENT_FILES_SPACE && panesBySpace.has(s)
		),
		...Array.from(panesBySpace.keys()).filter(
			(s) => s !== RECENT_FILES_SPACE && !spaceOrder.includes(s)
		),
	];

	for (const space of orderedUserSpaces) {
		const paneIDs = panesBySpace.get(space) ?? [];
		const title = getSpaceTitle(space, paneIDs[0]);
		result.push({
			id: space,
			title,
			color: meta[space]?.color || undefined,
			paneIDs,
		});
	}
	return result;
}

/**
 * Open a new pane inside a group. With `split`, the new pane and the pane
 * it was split from are shown side by side; without, it is shown alone.
 */
export function createSubGroup(
	app: App,
	space: Identifier,
	options: {
		split?: boolean;
		direction?: "vertical" | "horizontal";
		source?: Identifier;
	} = {}
): WorkspaceLeaf | null {
	const panes = getPanesOfSpace(app, space);
	const preferred = options.source ?? spaceStore.getState().activePane[space];
	const pane = panes.find((p) => p.id === preferred) ?? panes[0];
	const source = pane?.children[pane.currentTab] ?? pane?.children[0];
	if (!pane || !source) return null;
	const { clientHeight, clientWidth } = pane.containerEl;
	const auto = clientHeight > clientWidth ? "horizontal" : "vertical";
	const split = !!options.split;
	if (split) setPaneSplit(app, pane.id, true);
	expectPaneIn(space, split, pane.id);
	const leaf = runWithCanSplit(() =>
		app.workspace.createLeafBySplit(source, options.direction ?? auto)
	);
	showLeaf(app, leaf);
	return leaf;
}

/** Open a new blank tab directly inside `pane` so it appears in the same horizontal tab bar. */
export function createNewTabInPane(
	app: App,
	pane: WorkspaceParent
): WorkspaceLeaf {
	const leaf = app.workspace.createLeafInParent(
		pane as unknown as WorkspaceSplit,
		pane.children.length
	);
	pane.selectTab(leaf);
	showLeaf(app, leaf, true);
	tabCacheStore.getActions().refresh(app);
	return leaf;
}

const RECENT_FILES_GROUP_LIMIT = 5;

type DeferredViewCtor = new (
	leaf: WorkspaceLeaf,
	type: string,
	icon: string,
	title: string
) => View;
type OpenableLeaf = WorkspaceLeaf & {
	open(view: View): Promise<void>;
	updateHeader?(): void;
};
/** Obsidian's own class for an unloaded ("deferred") tab view. */
let deferredViewCtor: DeferredViewCtor | null = null;

/**
 * A new tab for `file` that stays unloaded until it is shown. Obsidian
 * defers a view when its state carries an icon and title and the tab is not
 * on screen, so the new tab is hidden before its file is set.
 */
async function createDeferredLeaf(
	app: App,
	pane: WorkspaceParent,
	index: number,
	file: TFile
): Promise<WorkspaceLeaf> {
	const leaf = app.workspace.createLeafInParent(
		pane as unknown as WorkspaceSplit,
		index
	);
	leaf.containerEl.hide();
	await leaf.setViewState({
		type: app.viewRegistry.getTypeByExtension(file.extension) ?? "markdown",
		state: { file: file.path },
		icon: recentFileIcon(file),
		title: file.basename,
	} as ViewState);
	if (leaf.isDeferred && !deferredViewCtor) {
		deferredViewCtor = leaf.view.constructor as DeferredViewCtor;
	}
	return leaf;
}

/**
 * Vertical Tabs X: groups work like saved workspaces. When another group is
 * opened, the tabs of the group you left go back to the unloaded ("deferred")
 * state Obsidian uses for tabs restored at startup; each reloads, with its
 * scroll position, when it is shown again. Only panes that are hidden are
 * touched, and empty tabs are left alone.
 */
export async function unloadSpaceTabs(
	app: App,
	space: Identifier
): Promise<void> {
	if (!deferredViewCtor) {
		// take Obsidian's class from a tab that is already unloaded
		app.workspace.iterateAllLeaves((leaf) => {
			if (!deferredViewCtor && leaf.isDeferred) {
				deferredViewCtor = leaf.view.constructor as DeferredViewCtor;
			}
		});
	}
	const focused = app.workspace.activeLeaf;
	try {
		await unloadPanes(app, space);
	} finally {
		// never let the unload move focus to the group that was left
		if (
			focused &&
			app.workspace.activeLeaf !== focused &&
			focused.getRoot() === app.workspace.rootSplit
		) {
			app.workspace.setActiveLeaf(focused, { focus: false });
		}
	}
}

async function unloadPanes(app: App, space: Identifier): Promise<void> {
	for (const pane of getPanesOfSpace(app, space)) {
		if (pane.containerEl.isShown()) continue;
		for (const leaf of [...pane.children]) {
			// the focused tab is left alone: changing it would make Obsidian
			// report it as the active tab again and bring its group back
			if (
				leaf.isDeferred ||
				leaf === app.workspace.activeLeaf ||
				(leaf as { working?: boolean }).working
			) {
				continue;
			}
			const viewState = leaf.getViewState();
			if (!viewState.type || viewState.type === "empty") continue;
			const icon = leaf.view.getIcon();
			const title = leaf.view.getDisplayText();
			if (!deferredViewCtor) {
				// learn the class from a throwaway tab in this hidden pane
				const file = app.workspace.getActiveFile() ??
					app.vault.getMarkdownFiles()[0];
				if (!file) return;
				const probe = await createDeferredLeaf(
					app,
					pane,
					pane.children.length,
					file
				);
				probe.detach();
				if (!deferredViewCtor) return;
			}
			try {
				const ephemeral = leaf.getEphemeralState();
				const view = new deferredViewCtor(
					leaf,
					viewState.type,
					icon,
					title
				) as View & { setEphemeralState(state: unknown): void };
				await view.setState(viewState.state ?? {}, { history: false });
				view.setEphemeralState(ephemeral);
				await (leaf as OpenableLeaf).open(view);
				(leaf as OpenableLeaf).updateHeader?.();
			} catch (error) {
				console.error("[VerticalTabsX] unload tab failed:", error);
				return;
			}
		}
	}
}

function recentFileIcon(file: TFile): string {
	const ext = file.extension.toLowerCase();
	if (ext === "canvas") return "lucide-layout-dashboard";
	if (ext === "pdf") return "lucide-file-text";
	if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"].includes(ext))
		return "lucide-image";
	return "lucide-file";
}

/** The most recently opened files that still exist, newest first. */
export function getRecentFiles(app: App): TFile[] {
	return app.workspace
		.getLastOpenFiles()
		.map((path) => app.vault.getAbstractFileByPath(path))
		.filter((file): file is TFile => file instanceof TFile)
		.slice(0, RECENT_FILES_GROUP_LIMIT);
}

/**
 * Before 1.9.9 Recent files was a group of real tabs; it is now a list of
 * file shortcuts in the sidebar. Close the old group's tabs once, and again
 * if group sync brings one back from a device on an older version.
 */
export function closeLegacyRecentFilesGroup(app: App) {
	const panes = getPanesOfSpace(app, RECENT_FILES_SPACE);
	if (panes.length === 0) return;
	panes.forEach((pane) => pane.detach());
	reconcileSpaces(app);
}

export function renameSpace(app: App, space: Identifier, current: string) {
	new GroupNameModal(
		app,
		(name) => setSpaceMeta(space, { title: name }),
		t("rename"),
		current
	).open();
}

export function pickSpaceColor(app: App, space: Identifier) {
	const current = spaceStore.getState().meta[space]?.color;
	new ColorPickerModal(app, current, (color) =>
		setSpaceMeta(space, { color })
	).open();
}

export function pickPaneColor(
	app: App,
	pane: Identifier,
	fallbackColor?: string
) {
	const current = spaceStore.getState().paneColors[pane] ?? fallbackColor;
	new ColorPickerModal(app, current, (color) =>
		setPaneColor(pane, color)
	).open();
}

export function closeSpace(app: App, space: Identifier) {
	getPanesOfSpace(app, space).forEach((pane) => pane.detach());
}

/** Menu items shared by every place a group can be right-clicked. */
export function addSpaceMenuItems(
	menu: Menu,
	app: App,
	space: Identifier,
	rename: () => void
) {
	const paneCount = getPanesOfSpace(app, space).length;
	menu.addItem((item) =>
		item
			.setSection("space")
			.setTitle(t("rename"))
			.setIcon("lucide-pencil")
			.onClick(rename)
	);
	menu.addItem((item) =>
		item
			.setSection("space")
			.setTitle(t("changeColor"))
			.setIcon("lucide-palette")
			.onClick(() => pickSpaceColor(app, space))
	);
	if (space !== RECENT_FILES_SPACE) {
		menu.addSeparator();
		menu.addItem((item) =>
			item
				.setSection("sub-groups")
				.setTitle(t("newSubGroup"))
				.setIcon("lucide-list-plus")
				.onClick(() => createSubGroup(app, space))
		);
		if (paneCount > 1) {
			menu.addItem((item) =>
				item
					.setSection("sub-groups")
					.setTitle(t("separateSubGroups"))
					.setIcon("lucide-ungroup")
					.onClick(() => dissolveSpace(app, space))
			);
		}
	}
	menu.addSeparator();
	menu.addItem((item) =>
		item
			.setSection("close")
			.setTitle(t("closeGroup"))
			.setIcon("lucide-x")
			.onClick(() => closeSpace(app, space))
	);
}
