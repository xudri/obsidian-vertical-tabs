import {
	App,
	Menu,
	Notice,
	TFile,
	WorkspaceLeaf,
	WorkspaceParent,
	WorkspaceSplit,
} from "obsidian";
import { DEFAULT_GROUP_TITLE } from "src/constants/Predefined";
import { Identifier } from "src/models/VTWorkspace";
import {
	activateSpace,
	dissolveSpace,
	ensureRecentFilesSpaceMeta,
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

/** Every group of the main window, with Recent files pinned on top, in canonical user order. */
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

	const result: SpaceSummary[] = [
		{
			id: RECENT_FILES_SPACE,
			title: meta[RECENT_FILES_SPACE]?.title || t("recentFiles"),
			color: meta[RECENT_FILES_SPACE]?.color || "#8b5cf6",
			paneIDs: panesBySpace.get(RECENT_FILES_SPACE) ?? [],
		},
	];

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

/**
 * Populate and switch to the dedicated "Recent files" group in Vertical Tabs
 * so recently opened files appear directly as vertical tabs.
 */
export async function openRecentFilesSpace(app: App): Promise<void> {
	ensureRecentFilesSpaceMeta();
	const files = app.workspace
		.getLastOpenFiles()
		.map((path) => app.vault.getAbstractFileByPath(path))
		.filter((file): file is TFile => file instanceof TFile)
		.slice(0, RECENT_FILES_GROUP_LIMIT);

	let pane = getPanesOfSpace(app, RECENT_FILES_SPACE).find((p) =>
		isInMainWindow(app, p)
	);

	if (!pane) {
		if (files.length === 0) {
			new Notice(t("noRecentFiles"));
			return;
		}
		const anchor = app.workspace.getMostRecentLeaf(app.workspace.rootSplit);
		if (!anchor) return;
		expectPaneIn(RECENT_FILES_SPACE, false, anchor.parent?.id);
		const createdLeaf = runWithCanSplit(() =>
			app.workspace.createLeafBySplit(anchor, "vertical")
		);
		pane = createdLeaf.parent ?? undefined;
		reconcileSpaces(app, createdLeaf);
	}

	if (!pane) return;

	if (files.length === 0) {
		activateSpace(app, RECENT_FILES_SPACE);
		new Notice(t("noRecentFiles"));
		return;
	}

	const existing = [...pane.children];
	const targetLeaves: WorkspaceLeaf[] = [];

	for (let i = 0; i < files.length; i++) {
		const file = files[i];
		if (!file) continue;
		const leaf =
			existing[i] ??
			app.workspace.createLeafInParent(
				pane as unknown as WorkspaceSplit,
				i
			);
		targetLeaves.push(leaf);
		const currentPath = (
			leaf.getViewState().state as { file?: string } | undefined
		)?.file;
		if (currentPath !== file.path) {
			await leaf.setViewState({
				type: "markdown",
				state: { file: file.path },
				active: i === 0,
			});
		}
	}

	for (let i = existing.length - 1; i >= files.length; i--) {
		existing[i]?.detach();
	}

	void tabCacheStore
		.getActions()
		.saveGroupMetadata(pane.id, { title: t("recentFiles") });

	const topLeaf = targetLeaves[0] ?? pane.children[0];
	if (topLeaf) {
		pane.selectTab(topLeaf);
		showLeaf(app, topLeaf, true);
	} else {
		activateSpace(app, RECENT_FILES_SPACE);
	}
	tabCacheStore.getActions().refresh(app);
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
