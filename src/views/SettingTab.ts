import {
	App,
	DropdownComponent,
	Notice,
	Platform,
	PluginSettingTab,
	requireApiVersion,
	setIcon,
	Setting,
	SettingDefinitionGroup,
	SettingDefinitionItem,
	SettingControl,
	SettingGroup,
	SliderComponent,
} from "obsidian";
import ObsidianVerticalTabs from "../main";
import { ResetModal } from "./ResetModal";
import { loadDisableOnThisDevice, useSettings } from "../models/PluginContext";
import { EVENTS } from "../constants/Events";
import {
	TabNavigationPresets,
	TabNavigationStrategy,
	TabNavigationStrategySettings,
} from "../models/TabNavigation";
import { VERTICAL_TABS_VIEW } from "./VerticalTabsView";
import { tabCacheStore } from "../stores/TabCacheStore";
import {
	serializeSortStrategy,
	deserializeSortStrategy,
} from "../services/SortTabs";
import {
	getLinkedFolderSortStrategyOptions,
	getNewTabButtonPlacementOptions,
	getSortStrategyOptions,
	getTabClosingBehaviorOptions,
	getTabNavigationCopyOptions,
	getTabNavigationStrategyDescriptions,
	getTabNavigationStrategyOptions,
	t,
} from "src/i18n";

interface SliderSpec {
	value: {
		currentValue: number;
		defaultValue: number;
		limits: { min: number; max: number; step: number };
	};
	onChange: (value: number) => void;
	onReset?: () => void;
}

interface DropdownSpec {
	options: Record<string, string>;
	value: {
		currentValue: string;
		defaultValue: string;
	};
	disabled?: boolean;
	onChange: (value: string) => void;
	onReset?: () => void;
}

interface WarningBannerProps {
	prefix: string;
	action: string;
	suffix: string;
	onClick: () => void;
}

const isShown = (visible?: boolean | (() => boolean)) =>
	typeof visible === "function" ? visible() : visible !== false;

export class ObsidianVerticalTabsSettingTab extends PluginSettingTab {
	plugin: ObsidianVerticalTabs;
	currentNavigationPreset: string | null = null;
	debugToolsVisible = false;

	constructor(app: App, plugin: ObsidianVerticalTabs) {
		super(app, plugin);
		this.plugin = plugin;
		if (requireApiVersion("1.11.0")) {
			this.icon = "vertical-tabs";
		}
	}

	private refresh() {
		if (requireApiVersion("1.13.0")) {
			this.update();
		} else {
			const scrollTop = this.containerEl.scrollTop;
			this.render();
			this.containerEl.scrollTop = scrollTop;
		}
	}

	display(): void {
		this.render();
	}

	// Vertical Tabs X: Obsidian 1.13+ renders getSettingDefinitions() itself.
	// Older versions walk the same table here, so every setting is defined once.
	render(): void {
		const { containerEl } = this;
		containerEl.empty();
		for (const entry of this.getSettingDefinitions()) {
			if (!("type" in entry) || entry.type !== "group") continue;
			const item: SettingDefinitionGroup = entry;
			if (!isShown(item.visible)) continue;
			const groupEl = containerEl.createDiv();
			const group = this.createSettingGroup(groupEl, item.heading);
			const groupLike = { groupEl } as unknown as SettingGroup;
			for (const def of item.items ?? []) {
				if ("type" in def || !isShown(def.visible)) continue;
				const setting = this.createSetting(group);
				setting.setName(def.name);
				if (def.desc) setting.setDesc(def.desc);
				if (def.control) this.addLegacyControl(setting, def.control);
				else if (def.render) def.render(setting, groupLike);
			}
		}
	}

	private addLegacyControl(setting: Setting, control: SettingControl) {
		const value = this.getControlValue(control.key);
		const onChange = (next: unknown) => {
			void Promise.resolve(this.setControlValue(control.key, next)).then(
				() => this.refresh()
			);
		};
		if (control.type === "toggle") {
			setting.addToggle((toggle) =>
				toggle.setValue(Boolean(value)).onChange(onChange)
			);
		} else if (control.type === "dropdown") {
			setting.addDropdown((dropdown) =>
				dropdown
					.addOptions(control.options)
					.setValue(String(value))
					.onChange(onChange)
			);
		}
	}

	getControlValue(key: string): unknown {
		return (this.plugin.settings as unknown as Record<string, unknown>)[key];
	}

	// Setting Components

	private createSettingGroup(parentEl: HTMLElement, name?: string) {
		if (requireApiVersion("1.11.0")) {
			const group = new SettingGroup(parentEl);
			if (name) group.setHeading(name);
			return group;
		} else {
			if (name) new Setting(parentEl).setName(name).setHeading();
			return parentEl;
		}
	}

	// prettier-ignore
	private createSetting(parentEl: HTMLElement | SettingGroup, callback?: (setting: Setting) => void) {
		if (requireApiVersion("1.11.0") && parentEl instanceof SettingGroup) {
			let setting: Setting | undefined;
			parentEl.addSetting((s) => { setting = s; if(callback) callback(s); });
			if (!setting) throw new Error("Failed to create setting");
			return setting;
		} else if (parentEl instanceof HTMLElement) {
			const setting = new Setting(parentEl);
			if(callback) callback(setting);
			return setting;
		} else {
			throw new Error("Invalid parent element or unsupported API version");
		}
	}

	private setSlider(setting: Setting, spec: SliderSpec) {
		const { value, onChange, onReset } = spec;
		const { currentValue, defaultValue, limits } = value;
		const { min, max, step } = limits;
		let sliderEl: SliderComponent | null = null;
		const resetHandler = onReset ?? (() => onChange(defaultValue));
		const resetHandlerWrapper = () => {
			resetHandler();
			sliderEl?.setValue(defaultValue);
		};
		setting.addExtraButton((button) => {
			button
				.setIcon("reset")
				.setTooltip(t("resetToDefaultTooltip"))
				.onClick(resetHandlerWrapper);
		});
		setting.addSlider((slider) => {
			sliderEl = slider;
			slider
				.setLimits(min, max, step)
				.setValue(currentValue)
				.setDynamicTooltip()
				.onChange(onChange);
		});
	}

	private setDropdown(setting: Setting, spec: DropdownSpec) {
		const { options, value, disabled, onChange, onReset } = spec;
		const { currentValue, defaultValue } = value;
		let dropdownEl: DropdownComponent | null = null;
		const resetHandler = onReset ?? (() => onChange(defaultValue));
		const resetHandlerWrapper = () => {
			resetHandler();
			dropdownEl?.setValue(defaultValue);
		};
		setting.addExtraButton((button) => {
			button
				.setIcon("reset")
				.setTooltip(t("resetToDefaultTooltip"))
				.setDisabled(!!disabled)
				.onClick(resetHandlerWrapper);
		});
		setting.addDropdown((dropdown) => {
			dropdownEl = dropdown;
			dropdown
				.addOptions(options)
				.setValue(currentValue)
				.setDisabled(!!disabled)
				.onChange(onChange);
		});
		return dropdownEl;
	}

	// Warning Banners

	private displayBackgroundModeWarningBanner(containerEl: HTMLElement) {
		this.createWarningBanner(containerEl, {
			prefix: t("bgBannerPrefix"),
			action: t("bgBannerAction"),
			suffix: t("bgBannerSuffix"),
			onClick: () => void this.toggleBackgroundMode(false),
		});
	}

	private displayPluginDisabledWarningBanner(containerEl: HTMLElement) {
		this.createWarningBanner(containerEl, {
			prefix: t("disabledBannerPrefix"),
			action: t("disabledBannerAction"),
			suffix: t("disabledBannerSuffix"),
			onClick: () => void this.toggleDisableOnThisDevice(false),
		});
	}

	private createWarningBanner(
		containerEl: HTMLElement,
		props: WarningBannerProps
	) {
		const { prefix, action, suffix, onClick } = props;
		const warning = containerEl.createDiv({ cls: "vt-warning-banner" });
		if (requireApiVersion("1.11.0")) warning.addClass("new-design");
		warning.appendText(`* ${t("warningPrefix")}${prefix}`);
		const linkButton = warning.createEl("a", { text: action });
		warning.appendText(suffix);
		linkButton.onclick = () => {
			onClick();
			this.refresh();
		};
	}

	// Navigation & tab behaviour actions
	private updateNavigationStrategy(name: string) {
		useSettings.getState().setTabNavigationStrategy(this.app, name);
		this.refresh();
	}

	private copyNavigationStrategy(name: string) {
		if (name === "--copy--") return;
		const preset = name as TabNavigationStrategy;
		useSettings
			.getState()
			.setTabNavigationStrategy(
				this.app,
				TabNavigationStrategy.Custom,
				TabNavigationPresets[preset]
			);
		this.refresh();
	}

	private resetCustomNavigationStrategy() {
		useSettings
			.getState()
			.setTabNavigationStrategy(this.app, TabNavigationStrategy.Custom);
		this.refresh();
	}

	private toggleEphemeralTabs(isEnabled: boolean) {
		useSettings.getState().setSettings({
			ephemeralTabs: isEnabled,
			autoCloseEphemeralTabs: true,
		});
		if (isEnabled) {
			this.app.workspace.trigger(EVENTS.EPHEMERAL_TABS_INIT, true);
		} else {
			this.app.workspace.trigger(EVENTS.EPHEMERAL_TABS_DEINIT);
		}
		this.refresh();
	}

	private updateEphemeralTabsOptions(
		settings: Partial<TabNavigationStrategySettings>
	) {
		const value = settings.autoCloseEphemeralTabs;
		useSettings.getState().setSettings(settings);
		this.app.workspace.trigger(EVENTS.EPHEMERAL_TABS_UPDATE, true, value);
	}

	private toggleTabDeduplication(isEnabled: boolean) {
		useSettings.getState().setSettings({
			deduplicateTabs: isEnabled,
			deduplicateSameGroupTabs: false,
			deduplicateSidebarTabs: false,
			deduplicatePopupTabs: false,
		});
		if (isEnabled) this.app.workspace.trigger(EVENTS.DEDUPLICATE_TABS);
		this.refresh();
	}

	private updateDeduplicationOptions(
		settings: Partial<TabNavigationStrategySettings>
	) {
		useSettings.getState().setSettings(settings);
		this.app.workspace.trigger(EVENTS.DEDUPLICATE_TABS);
	}

	private async toggleDisableOnThisDevice(isDisabled: boolean) {
		useSettings.getState().toggleDisableOnThisDevice(isDisabled);
		if (isDisabled) {
			this.app.workspace
				.getLeavesOfType(VERTICAL_TABS_VIEW)
				.forEach((leaf) => leaf.detach());
		}
		new Notice(t("noticeDisabled"), 0);
	}

	private async toggleBackgroundMode(isBackgroundMode: boolean) {
		useSettings.getState().toggleBackgroundMode(this.app, isBackgroundMode);
		new Notice(t("noticeBgEnabled"), 0);
	}

	// Credits and Debug

	private displaySupportSection(parentEl: HTMLElement) {
		if (parentEl.querySelector(".vt-support")) return;
		const containerEl = parentEl.createDiv({ cls: "vt-support" });
		this.displayCredits(containerEl);
		this.displayDebugTools(containerEl);
	}

	private displayCredits(parentEl: HTMLElement) {
		const containerEl = parentEl.createDiv({ cls: "bug-report" });
		containerEl.appendText(t("creditsPrefix"));
		containerEl.createEl("a", {
			text: t("creditsAuthor"),
			attr: {
				href: "https://github.com/oxdc/obsidian-vertical-tabs",
				target: "_blank",
			},
		});
		containerEl.appendText(t("creditsSuffix"));
	}

	private displayDebugTools(parentEl: HTMLElement) {
		const toggleEl = parentEl.createDiv({ cls: "debugging-toggle" });
		const toggleLabelEl = toggleEl.createSpan({
			cls: "debugging-toggle-label",
		});
		const updateToggleLabel = () =>
			toggleLabelEl.setText(
				this.debugToolsVisible ? t("hideDebugTools") : t("showDebugTools")
			);
		updateToggleLabel();

		const containerEl = parentEl.createDiv({
			cls: "debugging-helper",
		});
		if (!this.debugToolsVisible) containerEl.addClass("is-hidden");

		toggleEl.onclick = () => {
			this.debugToolsVisible = !this.debugToolsVisible;
			containerEl.toggleClass("is-hidden", !this.debugToolsVisible);
			updateToggleLabel();
			this.containerEl.scrollTop =
				this.containerEl.scrollHeight - this.containerEl.clientHeight;
		};

		this.createDebugButton(
			containerEl,
			{ icon: "copy", text: t("copyPluginSettings") },
			() => void this.copyPluginSettingsToClipboard()
		);

		this.createDebugButton(
			containerEl,
			{ icon: "bug", text: t("showDebugInfo") },
			() => this.app.commands.executeCommandById("app:show-debug-info")
		);

		if (Platform.isDesktopApp) {
			this.createDebugButton(
				containerEl,
				{ icon: "square-terminal", text: t("openDevConsole") },
				() => this.openDevConsole()
			);

			this.createDebugButton(
				containerEl,
				{ icon: "flask-conical", text: t("openSandboxVault") },
				() =>
					this.app.commands.executeCommandById(
						"app:open-sandbox-vault"
					)
			);
		}

		this.createConfirmationButton(
			containerEl,
			{
				icon: "app-window-mac",
				text: t("reloadObsidian"),
				destructive: true,
				countdownSeconds: 5,
			},
			() => this.app.commands.executeCommandById("app:reload")
		);

		this.createConfirmationButton(
			containerEl,
			{
				icon: "eraser",
				text: t("resetDataSettings"),
				destructive: true,
				countdownSeconds: 5,
			},
			() => new ResetModal(this.app, this.plugin).open()
		);
	}

	private createDebugButton(
		parentEl: HTMLElement,
		props: { icon: string; text: string },
		onClick?: () => void
	) {
		const buttonEl = parentEl.createEl("button");
		const iconEl = buttonEl.createSpan();
		const textEl = buttonEl.createSpan();
		setIcon(iconEl, props.icon);
		textEl.setText(props.text);
		if (onClick) buttonEl.onclick = onClick;
		return { buttonEl, iconEl, textEl };
	}

	private createConfirmationButton(
		parentEl: HTMLElement,
		props: {
			icon: string;
			text: string;
			destructive?: boolean;
			countdownSeconds?: number;
			delaySeconds?: number;
			confirmationTextFormat?: (countdown: number) => string;
		},
		onClick: () => void
	) {
		let clickedOnce = false;
		let firstClickTime = 0;
		let countdownInterval: number;
		const countdownSeconds = props.countdownSeconds ?? 5;
		const delaySeconds = props.delaySeconds ?? 1;

		const confirmationTextFormat = (countdown: number) => {
			return props.confirmationTextFormat
				? props.confirmationTextFormat(countdown)
				: t("confirmCountdown").replace("{s}", String(countdown));
		};

		const updateButtonText = (text: string, icon = "timer") => {
			setIcon(iconEl, icon);
			textEl.setText(text);
		};

		const button = this.createDebugButton(parentEl, props);
		const { buttonEl, iconEl, textEl } = button;
		if (props.destructive) buttonEl.classList.add("mod-destructive");

		buttonEl.onclick = () => {
			const currentTime = Date.now();
			if (!clickedOnce) {
				clickedOnce = true;
				firstClickTime = currentTime;
				let countdown = countdownSeconds;
				updateButtonText(confirmationTextFormat(countdown));
				countdownInterval = window.setInterval(() => {
					countdown--;
					if (countdown > 0) {
						updateButtonText(confirmationTextFormat(countdown));
					} else {
						window.clearInterval(countdownInterval);
						clickedOnce = false;
						firstClickTime = 0;
						updateButtonText(props.text, props.icon);
					}
				}, 1000);
			} else {
				const timeSinceFirstClick = currentTime - firstClickTime;
				if (timeSinceFirstClick >= delaySeconds * 1000) {
					window.clearInterval(countdownInterval);
					onClick();
				}
			}
		};

		return { buttonEl, iconEl, textEl };
	}

	private async copyPluginSettingsToClipboard() {
		const settings = { ...this.plugin.settings };
		const version = this.plugin.manifest.version;
		const pluginInfo = { version, settings };
		const json = JSON.stringify(pluginInfo, null, 2);
		const markdown = "```json\n" + json + "\n```";
		await navigator.clipboard.writeText(markdown);
		new Notice(t("noticeSettingsCopied"));
	}

	private openDevConsole() {
		try {
			const electronWindow = window as Window & {
				require?(module: string): unknown;
			};
			if (!electronWindow.require) return;
			const { remote } = electronWindow.require("electron") as {
				remote: { getCurrentWebContents(): { openDevTools(): void } };
			};
			remote.getCurrentWebContents().openDevTools();
		} catch (error) {
			console.error(error);
		}
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		switch (key) {
			case "navigationStrategy":
				this.updateNavigationStrategy(value as TabNavigationStrategy);
				break;
			case "ephemeralTabs":
				this.toggleEphemeralTabs(value as boolean);
				break;
			case "autoCloseEphemeralTabs":
				this.updateEphemeralTabsOptions({
					autoCloseEphemeralTabs: value as boolean,
				});
				break;
			case "deduplicateTabs":
				this.toggleTabDeduplication(value as boolean);
				break;
			case "deduplicateSameGroupTabs":
				this.updateDeduplicationOptions({
					deduplicateSameGroupTabs: value as boolean,
				});
				break;
			case "deduplicateSidebarTabs":
				this.updateDeduplicationOptions({
					deduplicateSidebarTabs: value as boolean,
				});
				break;
			case "deduplicatePopupTabs":
				this.updateDeduplicationOptions({
					deduplicatePopupTabs: value as boolean,
				});
				break;
			case "enhancedKeyboardTabSwitch":
				useSettings
					.getState()
					.toggleEnhancedKeyboardTabSwitch(this.app, value as boolean);
				break;
			default:
				useSettings.getState().setSettings({ [key]: value });
		}
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const descriptions = getTabNavigationStrategyDescriptions();
		const sortStrategy = tabCacheStore.getState().sortStrategy;
		const currentSortValue = sortStrategy
			? serializeSortStrategy(sortStrategy)
			: "none";

		return [
			// Warning banners
			{
				type: "group",
				visible: () =>
					this.plugin.settings.backgroundMode ||
					loadDisableOnThisDevice(),
				items: [
					{
						name: "",
						searchable: false,
						render: (setting, group) => {
							setting.settingEl.addClass("vt-dummy-item");
							group.groupEl.addClass("vt-dummy-group");
							if (this.plugin.settings.backgroundMode) {
								this.displayBackgroundModeWarningBanner(
									group.groupEl
								);
							}
							if (loadDisableOnThisDevice()) {
								this.displayPluginDisabledWarningBanner(
									group.groupEl
								);
							}
						},
					},
				],
			},

			// 1. Sidebar appearance & behavior
			{
				type: "group",
				heading: t("headingAppearanceBehavior"),
				visible: () =>
					!loadDisableOnThisDevice() &&
					!this.plugin.settings.backgroundMode,
				items: [
					{
						name: t("hideSidebarsName"),
						desc: t("hideSidebarsDesc"),
						control: { type: "toggle", key: "hideSidebars" },
					},
					{
						name: t("trimTabNamesName"),
						desc: t("trimTabNamesDesc"),
						control: { type: "toggle", key: "trimTabNames" },
					},
					{
						name: t("autoUncollapseGroupName"),
						desc: t("autoUncollapseGroupDesc"),
						control: { type: "toggle", key: "autoUncollapseGroup" },
					},
					{
						name: t("tabClosingBehaviorName"),
						desc: t("tabClosingBehaviorDesc"),
						control: {
							type: "dropdown",
							key: "tabClosingBehavior",
							options: getTabClosingBehaviorOptions(),
						},
					},
					{
						name: this.plugin.settings.alwaysOpenInNewTab
							? t("newNoteButtonPlacementName")
							: t("newTabButtonPlacementName"),
						desc: this.plugin.settings.alwaysOpenInNewTab
							? t("newNoteButtonPlacementDesc")
							: t("newTabButtonPlacementDesc"),
						control: {
							type: "dropdown",
							key: "newTabButtonPlacement",
							options: getNewTabButtonPlacementOptions(),
						},
					},
					{
						name: t("showMoreButtonsName"),
						desc: t("showMoreButtonsDesc"),
						control: { type: "toggle", key: "showMoreButtons" },
					},
					{
						name: t("enableTabZoomName"),
						desc: t("enableTabZoomDesc"),
						control: { type: "toggle", key: "enableTabZoom" },
					},
				],
			},

			// 2. Top tab bar (horizontal tabs)
			{
				type: "group",
				heading: t("headingHorizontalTabs"),
				visible: () => !loadDisableOnThisDevice(),
				items: [
					{
						name: t("showActiveTabsName"),
						desc: t("showActiveTabsDesc"),
						visible: () => !this.plugin.settings.backgroundMode,
						control: { type: "toggle", key: "showActiveTabs" },
					},
					{
						name: t("autoHideHorizontalTabsName"),
						desc: t("autoHideHorizontalTabsDesc"),
						visible: () => !this.plugin.settings.backgroundMode,
						control: {
							type: "toggle",
							key: "autoHideHorizontalTabs",
						},
					},
					{
						name: t("tabSortingName"),
						desc: t("tabSortingDesc"),
						render: (setting) => {
							this.setDropdown(setting, {
								options: getSortStrategyOptions(),
								value: {
									currentValue: currentSortValue,
									defaultValue: "none",
								},
								onChange: (value) => {
									const strategy =
										value === "none"
											? null
											: deserializeSortStrategy(value);
									tabCacheStore
										.getActions()
										.setSortStrategy(strategy);
								},
								onReset: () => {
									tabCacheStore
										.getActions()
										.setSortStrategy(null);
									this.refresh();
								},
							});
						},
					},
					{
						name: t("scrollableTabsName"),
						desc: t("scrollableTabsDesc"),
						visible: () => !this.plugin.settings.showActiveTabs,
						control: { type: "toggle", key: "scrollableTabs" },
					},
					{
						name: t("autoCenterActiveTabName"),
						desc: t("autoCenterActiveTabDesc"),
						visible: () =>
							!this.plugin.settings.showActiveTabs &&
							this.plugin.settings.scrollableTabs,
						control: { type: "toggle", key: "autoCenterActiveTab" },
					},
					{
						name: t("scrollableTabsMinWidthName"),
						desc: t("scrollableTabsMinWidthDesc"),
						visible: () =>
							!this.plugin.settings.showActiveTabs &&
							this.plugin.settings.scrollableTabs,
						render: (setting) => {
							this.setSlider(setting, {
								value: {
									currentValue:
										this.plugin.settings
											.scrollableTabsMinWidth,
									defaultValue: 100,
									limits: { min: 50, max: 300, step: 10 },
								},
								onChange: (value: number) =>
									useSettings
										.getState()
										.setScrollableTabsMinWidth(value),
							});
						},
					},
				],
			},

			// 3. Keyboard shortcuts & quick switcher
			{
				type: "group",
				heading: t("headingKeyboardSwitcher"),
				visible: () =>
					!loadDisableOnThisDevice() &&
					!this.plugin.settings.backgroundMode,
				items: [
					{
						name: t("quickTabSwitcherName"),
						desc: t("quickTabSwitcherDesc"),
						control: { type: "toggle", key: "quickTabSwitcher" },
					},
					{
						name: t("enhancedKeyboardTabSwitchName"),
						desc: t("enhancedKeyboardTabSwitchDesc"),
						control: {
							type: "toggle",
							key: "enhancedKeyboardTabSwitch",
						},
					},
				],
			},

			// 4. Link & note opening behavior
			{
				type: "group",
				heading: t("headingNavigation"),
				visible: () => !loadDisableOnThisDevice(),
				items: [
					{
						name: t("navigationStrategyName"),
						desc: t("navigationStrategyDesc"),
						control: {
							type: "dropdown",
							key: "navigationStrategy",
							options: getTabNavigationStrategyOptions(),
						},
					},
					{
						name: t("explanationName"),
						searchable: false,
						visible: () =>
							this.plugin.settings.navigationStrategy !==
							TabNavigationStrategy.Custom,
						render: (setting) => {
							setting.setDesc(
								descriptions[
									this.plugin.settings.navigationStrategy
								] ?? ""
							);
							setting.addButton((button) =>
								button
									.setButtonText(t("customizeBtn"))
									.onClick(() => {
										this.currentNavigationPreset =
											this.plugin.settings.navigationStrategy;
										this.copyNavigationStrategy(
											this.currentNavigationPreset
										);
									})
							);
						},
					},
					{
						name: t("copyPresetName"),
						visible: () =>
							this.plugin.settings.navigationStrategy ===
							TabNavigationStrategy.Custom,
						render: (setting) => {
							this.setDropdown(setting, {
								options: getTabNavigationCopyOptions(),
								value: {
									currentValue:
										this.currentNavigationPreset ??
										"--copy--",
									defaultValue: "--copy--",
								},
								onChange: (value) =>
									this.copyNavigationStrategy(value),
								onReset: () =>
									this.resetCustomNavigationStrategy(),
							});
							this.currentNavigationPreset = null;
						},
					},
					{
						name: t("alwaysOpenInNewTabName"),
						desc: t("alwaysOpenInNewTabDesc"),
						visible: () =>
							this.plugin.settings.navigationStrategy ===
							TabNavigationStrategy.Custom,
						control: { type: "toggle", key: "alwaysOpenInNewTab" },
					},
					{
						name: t("smartNavigationName"),
						desc: t("smartNavigationDesc"),
						visible: () =>
							this.plugin.settings.navigationStrategy ===
								TabNavigationStrategy.Custom &&
							!this.plugin.settings.alwaysOpenInNewTab,
						control: { type: "toggle", key: "smartNavigation" },
					},
					{
						name: t("ephemeralTabsName"),
						desc: t("ephemeralTabsDesc"),
						visible: () =>
							this.plugin.settings.navigationStrategy ===
								TabNavigationStrategy.Custom &&
							!this.plugin.settings.alwaysOpenInNewTab,
						control: { type: "toggle", key: "ephemeralTabs" },
					},
					{
						name: t("autoCloseEphemeralTabsName"),
						desc: t("autoCloseEphemeralTabsDesc"),
						visible: () =>
							this.plugin.settings.navigationStrategy ===
								TabNavigationStrategy.Custom &&
							!this.plugin.settings.alwaysOpenInNewTab &&
							this.plugin.settings.ephemeralTabs,
						control: {
							type: "toggle",
							key: "autoCloseEphemeralTabs",
						},
					},
					{
						name: t("deduplicateTabsName"),
						desc: t("deduplicateTabsDesc"),
						visible: () =>
							this.plugin.settings.navigationStrategy ===
							TabNavigationStrategy.Custom,
						control: { type: "toggle", key: "deduplicateTabs" },
					},
					{
						name: t("deduplicateSameGroupTabsName"),
						desc: t("deduplicateSameGroupTabsDesc"),
						visible: () =>
							this.plugin.settings.navigationStrategy ===
								TabNavigationStrategy.Custom &&
							this.plugin.settings.deduplicateTabs,
						control: {
							type: "toggle",
							key: "deduplicateSameGroupTabs",
						},
					},
					{
						name: t("deduplicateSidebarTabsName"),
						desc: t("deduplicateSidebarTabsDesc"),
						visible: () =>
							this.plugin.settings.navigationStrategy ===
								TabNavigationStrategy.Custom &&
							this.plugin.settings.deduplicateTabs,
						control: {
							type: "toggle",
							key: "deduplicateSidebarTabs",
						},
					},
					{
						name: t("deduplicatePopupTabsName"),
						desc: t("deduplicatePopupTabsDesc"),
						visible: () =>
							this.plugin.settings.navigationStrategy ===
								TabNavigationStrategy.Custom &&
							this.plugin.settings.deduplicateTabs,
						control: {
							type: "toggle",
							key: "deduplicatePopupTabs",
						},
					},
				],
			},

			// 5. Group & Mission Control views
			{
				type: "group",
				heading: t("headingGroupView"),
				visible: () => !loadDisableOnThisDevice(),
				items: [
					{
						name: t("columnViewMinWidthName"),
						desc: t("columnViewMinWidthDesc"),
						render: (setting) => {
							this.setSlider(setting, {
								value: {
									currentValue:
										this.plugin.settings.columnViewMinWidth,
									defaultValue: 300,
									limits: { min: 200, max: 1000, step: 10 },
								},
								onChange: (value: number) =>
									useSettings
										.getState()
										.setGroupViewOptions(this.app, {
											columnViewMinWidth: value,
										}),
							});
						},
					},
					{
						name: t("allTabsGroupFoldModeName"),
						desc: t("allTabsGroupFoldModeDesc"),
						control: {
							type: "dropdown",
							key: "allTabsGroupFoldMode",
							options: {
								"auto-fold": t("allTabsGroupFoldAuto"),
								remember: t("allTabsGroupFoldRemember"),
								"always-open": t("allTabsGroupFoldOpen"),
							},
						},
					},
					{
						name: t("allTabsHighlightName"),
						desc: t("allTabsHighlightDesc"),
						render: (setting) => {
							const accent =
								getComputedStyle(activeDocument.body)
									.getPropertyValue("--color-accent")
									.trim() || "#7c3aed";
							setting.addExtraButton((button) =>
								button
									.setIcon("reset")
									.setTooltip(t("allTabsHighlightReset"))
									.onClick(() => {
										useSettings
											.getState()
											.setSettings({ allTabsHighlightColor: "" });
										this.refresh();
									})
							);
							setting.addColorPicker((picker) =>
								picker
									.setValue(
										this.plugin.settings.allTabsHighlightColor ||
											(/^#[0-9a-f]{6}$/i.test(accent) ? accent : "#7c3aed")
									)
									.onChange((value) =>
										useSettings
											.getState()
											.setSettings({ allTabsHighlightColor: value })
									)
							);
						},
					},
					{
						name: t("showMissionControlToggleName"),
						desc: t("showMissionControlToggleDesc"),
						control: {
							type: "toggle",
							key: "showMissionControlToggle",
						},
					},
					{
						name: t("mobileAllTabsSwitcherName"),
						desc: t("mobileAllTabsSwitcherDesc"),
						visible: () => Platform.isMobile,
						control: {
							type: "toggle",
							key: "mobileAllTabsSwitcher",
						},
					},
				],
			},

			// 6. Folder as group
			{
				type: "group",
				heading: t("headingLinkedFolder"),
				visible: () =>
					!this.plugin.settings.backgroundMode &&
					!loadDisableOnThisDevice(),
				items: [
					{
						name: t("linkedFolderSortName"),
						desc: t("linkedFolderSortDesc"),
						control: {
							type: "dropdown",
							key: "linkedFolderSortStrategy",
							options: getLinkedFolderSortStrategyOptions(),
						},
					},
					{
						name: t("linkedFolderLimitName"),
						desc: t("linkedFolderLimitDesc"),
						render: (setting) => {
							this.setSlider(setting, {
								value: {
									currentValue:
										this.plugin.settings.linkedFolderLimit,
									defaultValue: 5,
									limits: { min: 5, max: 50, step: 1 },
								},
								onChange: (value: number) =>
									useSettings.getState().setSettings({
										linkedFolderLimit: value,
									}),
							});
						},
					},
				],
			},

			// 7. Device & system
			{
				type: "group",
				heading: t("headingDeviceSystem"),
				items: [
					{
						name: t("disableOnThisDeviceName"),
						desc: t("disableOnThisDeviceDesc"),
						render: (setting) => {
							setting.addToggle((toggle) =>
								toggle
									.setValue(loadDisableOnThisDevice())
									.onChange((value) =>
										this.toggleDisableOnThisDevice(value)
									)
							);
						},
					},
					{
						name: t("syncGroupsName"),
						desc: t("syncGroupsDesc"),
						control: { type: "toggle", key: "syncGroupsAcrossDevices" },
					},
					{
						name: t("backgroundModeName"),
						desc: t("backgroundModeDesc"),
						render: (setting) => {
							setting.addToggle((toggle) =>
								toggle
									.setValue(
										this.plugin.settings.backgroundMode
									)
									.onChange((value) =>
										this.toggleBackgroundMode(value)
									)
							);
						},
					},
				],
			},

			// Support section
			{
				type: "group",
				items: [
					{
						name: "",
						searchable: false,
						render: (setting, group) => {
							setting.settingEl.addClass("vt-dummy-item");
							this.displaySupportSection(group.groupEl);
						},
					},
				],
			},
		];
	}
}
