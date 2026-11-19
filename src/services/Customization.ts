import { WorkspaceLeaf } from "obsidian";
import { DEFAULT_GROUP_TITLE } from "src/constants/Predefined";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { Identifier } from "src/models/VTWorkspace";

export const getGroupTitle = (groupId: Identifier) =>
	tabCacheStore.getState().groupMetadata.get(groupId)?.title ??
	DEFAULT_GROUP_TITLE;

export const setGroupTitle = (groupId: Identifier, title: string) =>
	tabCacheStore.getActions().saveGroupMetadata(groupId, { title });

export const removeColor = (element: HTMLElement | undefined) => {
	if (!element) return;
	delete element.dataset.color;
	element.style.removeProperty("--vt-custom-color");
};

/** Pick dark or white foreground text for a group pill background. */
export const getGroupContrastColor = (color?: string): string | undefined => {
	if (!color) return undefined;
	if (color === "var(--color-yellow)") return "#1f1f1f";
	const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
	const [, rHex, gHex, bHex] = match ?? [];
	if (!rHex || !gHex || !bHex) return "#ffffff";
	const r = parseInt(rHex, 16) / 255;
	const g = parseInt(gHex, 16) / 255;
	const b = parseInt(bHex, 16) / 255;
	const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return lum > 0.6 ? "#1f1f1f" : "#ffffff";
};

import { getOpenFileOfLeaf } from "./GetTabs";

export const applyTabTitle = (leaf: WorkspaceLeaf) => {
	const title = tabCacheStore.getState().tabMetadata.get(leaf.id)?.title;
	if (!title) return;
	const openFile = leaf.app ? getOpenFileOfLeaf(leaf.app, leaf) : null;
	if (
		openFile &&
		/^untitled(\s+\d+)?$/i.test(title.trim()) &&
		openFile.basename.toLowerCase() !== "untitled"
	) {
		return;
	}
	leaf.tabHeaderInnerTitleEl?.setText(title);
};
