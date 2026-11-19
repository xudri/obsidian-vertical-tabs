import { usePlugin, useSettings } from "src/models/PluginContext";
import { IconButton } from "./IconButton";
import { Menu, Platform } from "obsidian";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { sortStrategies } from "src/services/SortTabs";
import { useViewState } from "src/models/ViewState";
import { RECENT_FILES_SPACE, spaceStore } from "src/stores/SpaceStore";
import { openRecentFilesSpace } from "src/services/SpaceActions";
import { t } from "src/i18n";

interface NavigationHeaderProps {
	container: HTMLElement | null;
}

export const NavigationHeader = (props: NavigationHeaderProps) => {
	const plugin = usePlugin();
	const app = plugin.app;
	const { hasOnlyOneGroup } = tabCacheStore.getActions();
	const { setSettings } = useSettings();
	const autoHideHorizontalTabs = useSettings.use.autoHideHorizontalTabs();
	const hideSidebars = useSettings.use.hideSidebars();
	const allowWorkspaceSplit = useSettings.use.allowWorkspaceSplitOnPhone();
	const sortStrategy = tabCacheStore((state) => state.sortStrategy);
	const { setSortStrategy } = tabCacheStore.getActions();
	const { setAllCollapsed, setAllExpanded } = useViewState();
	const globalCollapseState = useViewState(
		(state) => state.globalCollapseState
	);
	const isSingleGroup = hasOnlyOneGroup() && hideSidebars;
	const activeSpace = spaceStore((state) => state.activeSpace);

	const toggleTabVisibility = () =>
		setSettings({ autoHideHorizontalTabs: !autoHideHorizontalTabs });
	const toggleSidebarVisibility = () =>
		setSettings({ hideSidebars: !hideSidebars });

	const toggleAllowWorkspaceSplit = () => {
		setSettings({ allowWorkspaceSplitOnPhone: !allowWorkspaceSplit });
	};

	const sortMenu = new Menu();
	sortMenu.addItem((item) => {
		item.setTitle(t("sortNone")).onClick(() => setSortStrategy(null));
	});
	sortMenu.addItem((item) => {
		item.setTitle(t("sortTitleAZ"))
			.onClick(() => setSortStrategy(sortStrategies.titleAToZ))
			.setChecked(sortStrategy === sortStrategies.titleAToZ);
	});
	sortMenu.addItem((item) => {
		item.setTitle(t("sortTitleZA"))
			.onClick(() => setSortStrategy(sortStrategies.titleZToA))
			.setChecked(sortStrategy === sortStrategies.titleZToA);
	});
	sortMenu.addSeparator();
	sortMenu.addItem((item) => {
		item.setTitle(t("sortPinnedTop"))
			.onClick(() => setSortStrategy(sortStrategies.pinnedAtTop))
			.setChecked(sortStrategy === sortStrategies.pinnedAtTop);
	});
	sortMenu.addItem((item) => {
		item.setTitle(t("sortPinnedBottom"))
			.onClick(() => setSortStrategy(sortStrategies.pinnedAtBottom))
			.setChecked(sortStrategy === sortStrategies.pinnedAtBottom);
	});
	sortMenu.addSeparator();
	sortMenu.addItem((item) => {
		item.setTitle(t("sortRecentTop"))
			.onClick(() => setSortStrategy(sortStrategies.recentOnTop))
			.setChecked(sortStrategy === sortStrategies.recentOnTop);
	});
	sortMenu.addItem((item) => {
		item.setTitle(t("sortRecentBottom"))
			.onClick(() => setSortStrategy(sortStrategies.recentOnBottom))
			.setChecked(sortStrategy === sortStrategies.recentOnBottom);
	});
	sortMenu.addSeparator();
	sortMenu.addItem((item) => {
		item.setTitle(t("sortOldestTop"))
			.onClick(() => setSortStrategy(sortStrategies.oldestOnTop))
			.setChecked(sortStrategy === sortStrategies.oldestOnTop);
	});
	sortMenu.addItem((item) => {
		item.setTitle(t("sortOldestBottom"))
			.onClick(() => setSortStrategy(sortStrategies.oldestOnBottom))
			.setChecked(sortStrategy === sortStrategies.oldestOnBottom);
	});

	return (
		<div className="nav-header obsidian-vertical-tabs-toolbar">
			<div className="nav-buttons-container">
				<IconButton
					icon="app-window"
					action="toggle-tab"
					tooltip={t("toggleTabTooltip")}
					onClick={toggleTabVisibility}
					isActive={autoHideHorizontalTabs}
					isNavAction={true}
				/>
				<IconButton
					icon="panel-left"
					action="toggle-sidebar"
					tooltip={t("toggleSidebarTooltip")}
					onClick={toggleSidebarVisibility}
					isActive={hideSidebars}
					isNavAction={true}
				/>
				<IconButton
					icon="arrow-up-narrow-wide"
					action="sort-tabs"
					tooltip={t("sortTabsTooltip")}
					onClick={(e) => sortMenu.showAtMouseEvent(e.nativeEvent)}
					isActive={sortStrategy !== null}
					isNavAction={true}
				/>
				<IconButton
					icon="history"
					action="recent-files"
					tooltip={t("recentFiles")}
					onClick={() => void openRecentFilesSpace(app)}
					isActive={activeSpace === RECENT_FILES_SPACE}
					isNavAction={true}
				/>
				<IconButton
					icon={
						globalCollapseState
							? "chevrons-up-down"
							: "chevrons-down-up"
					}
					action="global-collapse"
					tooltip={
						globalCollapseState
							? t("expandAllTooltip")
							: t("collapseAllTooltip")
					}
					disabled={isSingleGroup}
					onClick={() =>
						globalCollapseState
							? setAllExpanded()
							: setAllCollapsed()
					}
					isNavAction={true}
				/>
				{Platform.isPhone && (
					<IconButton
						icon="layout-panel-left"
						action="allow-workspace-split"
						tooltip={
							allowWorkspaceSplit
								? t("disableWorkspaceSplitTooltip")
								: t("enableWorkspaceSplitTooltip")
						}
						onClick={toggleAllowWorkspaceSplit}
						isActive={allowWorkspaceSplit}
						isNavAction={true}
					/>
				)}
			</div>
		</div>
	);
};
