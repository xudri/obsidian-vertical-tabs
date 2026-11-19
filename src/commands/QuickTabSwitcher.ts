import ObsidianVerticalTabs from "src/main";
import { triggerQuickSwitcher } from "src/events/QuickTabSwitcher";
import { t } from "src/i18n";

export function registerQuickTabSwitcherCommands(plugin: ObsidianVerticalTabs) {
	return [
		plugin.addCommand({
			id: "quick-switcher-tabs",
			name: t("cmdQuickSwitcherTabs"),
			callback: () =>
				triggerQuickSwitcher(
					plugin.app,
					"hold",
					`${plugin.manifest.id}:quick-switcher-tabs`
				),
		}),
		plugin.addCommand({
			id: "mission-control-overview",
			name: t("cmdMissionControlOverview"),
			callback: () =>
				triggerQuickSwitcher(
					plugin.app,
					"overview",
					`${plugin.manifest.id}:mission-control-overview`
				),
		}),
	];
}
