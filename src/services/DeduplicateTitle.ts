import { App, WorkspaceLeaf } from "obsidian";
import { getOpenFileOfLeaf } from "./GetTabs";

function hideExtension(file: string) {
	const dot = file.lastIndexOf(".");
	return dot === -1 ? file : file.slice(0, dot);
}

export function deduplicateTitle(app: App, leaf: WorkspaceLeaf) {
	const workspace = app.workspace;
	const openFile = getOpenFileOfLeaf(app, leaf);
	const viewState = leaf.getViewState();
	const myDefaultTitle = openFile ? openFile.basename : leaf.getDisplayText();
	if (viewState.type !== "markdown" && !openFile) return myDefaultTitle;
	const file = openFile?.path ?? (viewState.state?.file as string | undefined);
	if (!file) return myDefaultTitle;
	let hasDuplicates = false;
	workspace.getLeavesOfType("markdown").forEach((other: WorkspaceLeaf) => {
		if (other.id === leaf.id) return;
		const otherFile = getOpenFileOfLeaf(app, other);
		const otherPath =
			otherFile?.path ??
			(other.getViewState().state?.file as string | undefined);
		const otherTitle = otherFile
			? otherFile.basename
			: other.getDisplayText();
		if (otherPath !== file && otherTitle === myDefaultTitle) {
			hasDuplicates = true;
		}
	});
	return hasDuplicates ? hideExtension(file) : myDefaultTitle;
}
