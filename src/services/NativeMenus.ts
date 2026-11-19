import { App, Menu, MenuItem, TAbstractFile, WorkspaceLeaf } from "obsidian";

/*
 * Vertical Tabs X: reuse Obsidian's own context menus.
 *
 * Instead of rebuilding "Rename", "Pin", "Bookmark", "Split right" and the
 * like, the sidebar asks Obsidian to build the very menu it shows in the
 * file explorer and on a horizontal tab, catches it before it is displayed,
 * and hangs it under one of our menu items as a submenu. Whatever Obsidian
 * or another plugin puts in those menus is therefore there, once.
 */

interface FileExplorerLike {
	onFileContextMenu?: (event: MouseEvent, file: TAbstractFile) => void;
}

interface LeafWithTabMenu {
	onOpenTabHeaderMenu?: (event: MouseEvent, el: HTMLElement) => void;
}

interface IconicLike {
	menuManager?: {
		menu: Menu | null;
		queuedActions: unknown[];
		runQueuedActions: () => void;
	};
}

function fakeContextEvent(): MouseEvent {
	return new MouseEvent("contextmenu", { bubbles: false, cancelable: true });
}

/**
 * Iconic does not add its items when a menu is built: it queues them for
 * the next menu that is displayed. Hand them to the menu they were meant for.
 */
function flushIconicInto(app: App, menu: Menu) {
	try {
		const iconic = app.plugins.plugins["iconic"] as unknown as
			| IconicLike
			| undefined;
		const manager = iconic?.menuManager;
		if (!manager || !manager.queuedActions?.length) return;
		manager.menu = menu;
		manager.runQueuedActions();
	} catch (e) {
		console.error(e);
	}
}

/** The menu the file explorer shows for a file or folder, not displayed. */
export function captureFileMenu(app: App, file: TAbstractFile): Menu | null {
	const explorer = app.workspace.getLeavesOfType("file-explorer")[0]
		?.view as unknown as FileExplorerLike | undefined;
	if (typeof explorer?.onFileContextMenu !== "function") return null;
	let captured: Menu | null = null;
	// The one place the menu is caught instead of shown; restored right below
	// eslint-disable-next-line @typescript-eslint/unbound-method -- kept only to be put back
	const original = Menu.prototype.showAtMouseEvent;
	Menu.prototype.showAtMouseEvent = function (this: Menu) {
		// eslint-disable-next-line @typescript-eslint/no-this-alias -- the menu being shown is what is caught
		captured = this;
		return this;
	};
	try {
		explorer.onFileContextMenu(fakeContextEvent(), file);
	} catch (e) {
		console.error(e);
	} finally {
		Menu.prototype.showAtMouseEvent = original;
	}
	if (captured) flushIconicInto(app, captured);
	return captured;
}

/** The menu Obsidian shows on the horizontal tab of a leaf, not displayed. */
export function captureTabMenu(app: App, leaf: WorkspaceLeaf): Menu | null {
	const target = leaf as unknown as LeafWithTabMenu;
	if (typeof target.onOpenTabHeaderMenu !== "function") return null;
	if (!leaf.tabHeaderEl) return null;
	const event = fakeContextEvent();
	try {
		target.onOpenTabHeaderMenu(event, leaf.tabHeaderEl);
	} catch (e) {
		console.error(e);
		return null;
	}
	// Obsidian keeps one menu per event and shows it on the next tick
	const menu = Menu.forEvent(event);
	const instance = menu as unknown as {
		showAtMouseEvent?: (event: MouseEvent) => Menu;
	};
	instance.showAtMouseEvent = () => menu;
	window.setTimeout(() => delete instance.showAtMouseEvent);
	flushIconicInto(app, menu);
	return menu;
}

/** Hang an existing menu under a menu item, to open when the item is hovered. */
export function attachSubmenu(item: MenuItem, submenu: Menu) {
	item.setSubmenu();
	(item as unknown as { submenu: Menu }).submenu = submenu;
}

/** Show the file explorer's own menu for a file (used where submenus do not exist). */
export function showFileMenu(app: App, file: TAbstractFile, event: MouseEvent) {
	const explorer = app.workspace.getLeavesOfType("file-explorer")[0]
		?.view as unknown as FileExplorerLike | undefined;
	explorer?.onFileContextMenu?.(event, file);
}

/** Show the horizontal tab's own menu for a leaf (used where submenus do not exist). */
export function showTabMenu(leaf: WorkspaceLeaf, event: MouseEvent) {
	const target = leaf as unknown as LeafWithTabMenu;
	if (leaf.tabHeaderEl) target.onOpenTabHeaderMenu?.(event, leaf.tabHeaderEl);
}
