import { TabNavigationStrategy } from "./TabNavigation";
import { NewTabButtonPlacement } from "./NewTab";
import { TabClosingBehavior } from "src/services/CloseTabs";

export type AllTabsGroupFoldMode = "auto-fold" | "remember" | "always-open";

interface ObsidianVerticalTabsSettings {
	showActiveTabs: boolean;
	autoUncollapseGroup: boolean;
	hideSidebars: boolean;
	trimTabNames: boolean;
	showMoreButtons: boolean;
	useTabEditing: boolean;
	enableTabZoom: boolean;
	enhancedKeyboardTabSwitch: boolean;
	alwaysOpenInNewTab: boolean;
	deduplicateTabs: boolean;
	ephemeralTabs: boolean;
	smartNavigation: boolean;
	navigationStrategy: TabNavigationStrategy;
	autoCloseEphemeralTabs: boolean;
	deduplicateSameGroupTabs: boolean;
	deduplicateSidebarTabs: boolean;
	deduplicatePopupTabs: boolean;
	linkedFolderLimit: number;
	linkedFolderSortStrategy: string;
	columnViewMinWidth: number;
	showMissionControlToggle: boolean;
	allTabsGroupFoldMode: AllTabsGroupFoldMode;
	/** Highlight of the selected card/group in All Tabs; "" follows the theme accent. */
	allTabsHighlightColor: string;
	quickTabSwitcher: boolean;
	mobileAllTabsSwitcher: boolean;
	syncGroupsAcrossDevices: boolean;
	backgroundMode: boolean;
	scrollableTabs: boolean;
	autoCenterActiveTab: boolean;
	scrollableTabsMinWidth: number;
	autoHideHorizontalTabs: boolean;
	disableOnThisDevice: boolean;
	allowWorkspaceSplitOnPhone: boolean;
	newTabButtonPlacement: NewTabButtonPlacement;
	tabClosingBehavior: TabClosingBehavior;
}

export const DEFAULT_SETTINGS: ObsidianVerticalTabsSettings = {
	showActiveTabs: false,
	autoUncollapseGroup: false,
	hideSidebars: true,
	trimTabNames: false,
	showMoreButtons: false,
	// Vertical Tabs X: tab actions are always shown; the "Edit tabs" mode is gone
	useTabEditing: false,
	enableTabZoom: false,
	enhancedKeyboardTabSwitch: false,
	quickTabSwitcher: true,
	mobileAllTabsSwitcher: true,
	syncGroupsAcrossDevices: false,
	alwaysOpenInNewTab: false,
	deduplicateTabs: false,
	ephemeralTabs: false,
	smartNavigation: true,
	navigationStrategy: TabNavigationStrategy.ObsidianPlus,
	autoCloseEphemeralTabs: true,
	deduplicateSameGroupTabs: false,
	deduplicateSidebarTabs: false,
	deduplicatePopupTabs: false,
	linkedFolderLimit: 5,
	linkedFolderSortStrategy: "fileNameAToZ",
	columnViewMinWidth: 300,
	showMissionControlToggle: true,
	allTabsGroupFoldMode: "auto-fold",
	allTabsHighlightColor: "",
	backgroundMode: false,
	scrollableTabs: true,
	autoCenterActiveTab: true,
	scrollableTabsMinWidth: 100,
	autoHideHorizontalTabs: false,
	disableOnThisDevice: false,
	allowWorkspaceSplitOnPhone: false,
	newTabButtonPlacement: NewTabButtonPlacement.GroupToolbar,
	tabClosingBehavior: TabClosingBehavior.ActiveTop,
};

export type Settings = ObsidianVerticalTabsSettings;
export type SettingsMutation = Settings | Partial<Settings>;
export type SettingsMutatorFn = (settings: Settings) => SettingsMutation;
export type SettingsMutator = SettingsMutation | SettingsMutatorFn;

// prettier-ignore
export function validateAndNormalizeSettings(settings: unknown): Settings {
	const normalized: Settings = { ...DEFAULT_SETTINGS };

	if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
		return normalized;
	}

	const input = settings as Record<string, unknown>;

	if ("showActiveTabs" in input && typeof input.showActiveTabs === "boolean") {
		normalized.showActiveTabs = input.showActiveTabs;
	}
	if ("autoUncollapseGroup" in input && typeof input.autoUncollapseGroup === "boolean") {
		normalized.autoUncollapseGroup = input.autoUncollapseGroup;
	}
	if ("hideSidebars" in input && typeof input.hideSidebars === "boolean") {
		normalized.hideSidebars = input.hideSidebars;
	}
	if ("trimTabNames" in input && typeof input.trimTabNames === "boolean") {
		normalized.trimTabNames = input.trimTabNames;
	}
	if ("showMoreButtons" in input && typeof input.showMoreButtons === "boolean") {
		normalized.showMoreButtons = input.showMoreButtons;
	}
	if ("enableTabZoom" in input && typeof input.enableTabZoom === "boolean") {
		normalized.enableTabZoom = input.enableTabZoom;
	}
	if ("enhancedKeyboardTabSwitch" in input && typeof input.enhancedKeyboardTabSwitch === "boolean") {
		normalized.enhancedKeyboardTabSwitch = input.enhancedKeyboardTabSwitch;
	}
	if ("alwaysOpenInNewTab" in input && typeof input.alwaysOpenInNewTab === "boolean") {
		normalized.alwaysOpenInNewTab = input.alwaysOpenInNewTab;
	}
	if ("deduplicateTabs" in input && typeof input.deduplicateTabs === "boolean") {
		normalized.deduplicateTabs = input.deduplicateTabs;
	}
	if ("ephemeralTabs" in input && typeof input.ephemeralTabs === "boolean") {
		normalized.ephemeralTabs = input.ephemeralTabs;
	}
	if ("smartNavigation" in input && typeof input.smartNavigation === "boolean") {
		normalized.smartNavigation = input.smartNavigation;
	}
	if ("autoCloseEphemeralTabs" in input && typeof input.autoCloseEphemeralTabs === "boolean") {
		normalized.autoCloseEphemeralTabs = input.autoCloseEphemeralTabs;
	}
	if ("deduplicateSameGroupTabs" in input && typeof input.deduplicateSameGroupTabs === "boolean") {
		normalized.deduplicateSameGroupTabs = input.deduplicateSameGroupTabs;
	}
	if ("deduplicateSidebarTabs" in input && typeof input.deduplicateSidebarTabs === "boolean") {
		normalized.deduplicateSidebarTabs = input.deduplicateSidebarTabs;
	}
	if ("deduplicatePopupTabs" in input && typeof input.deduplicatePopupTabs === "boolean") {
		normalized.deduplicatePopupTabs = input.deduplicatePopupTabs;
	}
	if ("quickTabSwitcher" in input && typeof input.quickTabSwitcher === "boolean") {
		normalized.quickTabSwitcher = input.quickTabSwitcher;
	}
	if ("mobileAllTabsSwitcher" in input && typeof input.mobileAllTabsSwitcher === "boolean") {
		normalized.mobileAllTabsSwitcher = input.mobileAllTabsSwitcher;
	}
	if ("syncGroupsAcrossDevices" in input && typeof input.syncGroupsAcrossDevices === "boolean") {
		normalized.syncGroupsAcrossDevices = input.syncGroupsAcrossDevices;
	}
	if ("backgroundMode" in input && typeof input.backgroundMode === "boolean") {
		normalized.backgroundMode = input.backgroundMode;
	}
	if ("scrollableTabs" in input && typeof input.scrollableTabs === "boolean") {
		normalized.scrollableTabs = input.scrollableTabs;
	}
	if ("autoCenterActiveTab" in input && typeof input.autoCenterActiveTab === "boolean") {
		normalized.autoCenterActiveTab = input.autoCenterActiveTab;
	}
	if ("autoHideHorizontalTabs" in input && typeof input.autoHideHorizontalTabs === "boolean") {
		normalized.autoHideHorizontalTabs = input.autoHideHorizontalTabs;
	}
	if ("disableOnThisDevice" in input && typeof input.disableOnThisDevice === "boolean") {
		normalized.disableOnThisDevice = input.disableOnThisDevice;
	}
	if ("allowWorkspaceSplitOnPhone" in input && typeof input.allowWorkspaceSplitOnPhone === "boolean") {
		normalized.allowWorkspaceSplitOnPhone = input.allowWorkspaceSplitOnPhone;
	}
	if ("showMissionControlToggle" in input && typeof input.showMissionControlToggle === "boolean") {
		normalized.showMissionControlToggle = input.showMissionControlToggle;
	}
	if (
		"allTabsGroupFoldMode" in input &&
		(input.allTabsGroupFoldMode === "auto-fold" ||
			input.allTabsGroupFoldMode === "remember" ||
			input.allTabsGroupFoldMode === "always-open")
	) {
		normalized.allTabsGroupFoldMode = input.allTabsGroupFoldMode;
	}
	if (
		"allTabsHighlightColor" in input &&
		typeof input.allTabsHighlightColor === "string" &&
		(input.allTabsHighlightColor === "" ||
			/^#[0-9a-f]{6}$/i.test(input.allTabsHighlightColor))
	) {
		normalized.allTabsHighlightColor = input.allTabsHighlightColor;
	}
	if ("tabClosingBehavior" in input && typeof input.tabClosingBehavior === "string") {
		const validBehaviors = Object.values(TabClosingBehavior);
		if (validBehaviors.includes(input.tabClosingBehavior as TabClosingBehavior)) {
			normalized.tabClosingBehavior = input.tabClosingBehavior as TabClosingBehavior;
		}
	}
	if ("newTabButtonPlacement" in input && typeof input.newTabButtonPlacement === "string") {
		const validPlacements = Object.values(NewTabButtonPlacement);
		if (validPlacements.includes(input.newTabButtonPlacement as NewTabButtonPlacement)) {
			normalized.newTabButtonPlacement = input.newTabButtonPlacement as NewTabButtonPlacement;
		}
	}
	if ("linkedFolderLimit" in input) {
		const value = Number(input.linkedFolderLimit);
		if (isFinite(value) && !isNaN(value)) {
			normalized.linkedFolderLimit = value;
		}
	}
	if ("columnViewMinWidth" in input) {
		const value = Number(input.columnViewMinWidth);
		if (isFinite(value) && !isNaN(value)) {
			normalized.columnViewMinWidth = value;
		}
	}
	if ("scrollableTabsMinWidth" in input) {
		const value = Number(input.scrollableTabsMinWidth);
		if (isFinite(value) && !isNaN(value)) {
			normalized.scrollableTabsMinWidth = value;
		}
	}
	if ("navigationStrategy" in input && typeof input.navigationStrategy === "string") {
		const validStrategies = Object.values(TabNavigationStrategy);
		if (validStrategies.includes(input.navigationStrategy as TabNavigationStrategy)) {
			normalized.navigationStrategy = input.navigationStrategy as TabNavigationStrategy;
		}
	}
	if ("linkedFolderSortStrategy" in input && typeof input.linkedFolderSortStrategy === "string") {
		normalized.linkedFolderSortStrategy = input.linkedFolderSortStrategy;
	}

	return normalized;
}
