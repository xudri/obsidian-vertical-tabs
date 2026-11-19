import { around } from "monkey-around";
import { App, Platform, WorkspaceParent } from "obsidian";
import ObsidianVerticalTabs from "src/main";
import { toggleMissionControlOverview } from "src/events/QuickTabSwitcher";
import { useSettings } from "src/models/PluginContext";
import { getPanesOfSpace, isInMainWindow, spaceStore } from "src/stores/SpaceStore";

// Vertical Tabs X: on mobile, Obsidian's tab switcher (the tab button in the
// bottom bar) builds a preview card for every tab of every group, which is
// slow with many groups. While it renders, it is shown only the panes of
// the open group, and the tab count in the bottom bar counts only those tabs.

type SwitcherProto = {
	render(...args: unknown[]): unknown;
	show(...args: unknown[]): unknown;
};

type MobileApp = App & {
	mobileTabSwitcher?: {
		render(...args: unknown[]): unknown;
		show(...args: unknown[]): unknown;
	};
	mobileNavbar?: { tabButtonEl?: HTMLElement };
};

function openGroupPanes(app: App): WorkspaceParent[] {
	const { activeSpace } = spaceStore.getState();
	if (!activeSpace) return [];
	return getPanesOfSpace(app, activeSpace).filter((pane) =>
		isInMainWindow(app, pane)
	);
}

/** Run `fn` while the workspace's root holds only the open group's panes. */
function withOpenGroupOnly<T>(app: App, fn: () => T): T {
	const panes = openGroupPanes(app);
	if (panes.length === 0) return fn();
	const workspace = app.workspace as unknown as { rootSplit: object };
	const real = workspace.rootSplit;
	const scoped = Object.create(real) as object;
	Object.defineProperty(scoped, "children", { value: panes });
	workspace.rootSplit = scoped;
	try {
		return fn();
	} finally {
		workspace.rootSplit = real;
	}
}

function updateTabCount(app: App) {
	const el = (app as MobileApp).mobileNavbar?.tabButtonEl;
	const panes = openGroupPanes(app);
	if (!el || panes.length === 0) return;
	const count = panes.reduce((sum, pane) => sum + pane.children.length, 0);
	el.setText(String(count));
}

export function registerMobileTabSwitcher(plugin: ObsidianVerticalTabs) {
	if (!Platform.isMobile) return;
	const app = plugin.app;
	const switcher = (app as MobileApp).mobileTabSwitcher;
	if (switcher) {
		plugin.register(
			around(Object.getPrototypeOf(switcher) as SwitcherProto, {
				render(old) {
					return function (this: unknown, ...args: unknown[]) {
						return withOpenGroupOnly(app, () => old.apply(this, args));
					};
				},
				// The tab button (and Obsidian's "show tab switcher" command)
				// opens All Tabs instead, unless the setting is off
				show(old) {
					return function (this: unknown, ...args: unknown[]) {
						if (!useSettings.getState().mobileAllTabsSwitcher) {
							return old.apply(this, args);
						}
						toggleMissionControlOverview(app);
						return undefined;
					};
				},
			})
		);
	}
	const refresh = () => updateTabCount(app);
	plugin.registerEvent(app.workspace.on("layout-change", refresh));
	plugin.registerEvent(app.workspace.on("active-leaf-change", refresh));
	plugin.register(spaceStore.subscribe(refresh));
	app.workspace.onLayoutReady(refresh);
}
