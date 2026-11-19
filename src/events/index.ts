import ObsidianVerticalTabs from "src/main";
import { registerReactiveUIEvents } from "./ReactiveUI";
import { registerVerticalTabsEvents } from "./VerticalTabs";
import { registerScrollableTabsEvents } from "./ScrollableTabs";
import { registerKeyboardTabSwitchEvents } from "./KeyboardTabSwitch";
import { registerFileMenuEvents } from "./FileMenu";
import { registerEphemeralTabsEvents } from "./EphemeralTabs";
import { registerTabDeduplicationEvents } from "./TabDeduplication";
import { registerQuickTabSwitcherEvents } from "./QuickTabSwitcher";

export function registerEvents(plugin: ObsidianVerticalTabs) {
	registerReactiveUIEvents(plugin);
	registerVerticalTabsEvents(plugin);
	registerScrollableTabsEvents(plugin);
	registerKeyboardTabSwitchEvents(plugin);
	registerFileMenuEvents(plugin);
	registerEphemeralTabsEvents(plugin);
	registerTabDeduplicationEvents(plugin);
	registerQuickTabSwitcherEvents(plugin);
}
