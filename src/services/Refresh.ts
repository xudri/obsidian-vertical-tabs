import ObsidianVerticalTabs from "src/main";
import { EVENTS } from "src/constants/Events";
import { useSettings } from "src/models/PluginContext";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { useViewState } from "src/models/ViewState";
import {
	moveSelfToDefaultLocation,
	selfIsNotInTheSidebar,
} from "src/services/MoveTab";
import { byPinned } from "./SortTabs";
import { eventBindingService } from "src/stores/EventBindingService";
import { removeNewTabs } from "./DeduplicateTab";

const sortIfPinned = (sort: () => void) => {
	if (tabCacheStore.getState().sortStrategy?.compareFn === byPinned) sort();
};

let pendingRefreshTimer: number | null = null;

export function autoRefresh(plugin: ObsidianVerticalTabs) {
	const app = plugin.app;
	const { refresh, sort } = tabCacheStore.getActions();
	const { setLatestActiveLeaf } = useViewState.getState();
	const { updateEphemeralTabs } = useSettings.getState();

	setLatestActiveLeaf(plugin);
	if (selfIsNotInTheSidebar(app)) {
		void moveSelfToDefaultLocation(app);
	}
	if (useSettings.getState().deduplicateTabs) {
		app.workspace.trigger(EVENTS.DEDUPLICATE_TABS);
	}
	if (pendingRefreshTimer !== null) {
		window.clearTimeout(pendingRefreshTimer);
	}
	pendingRefreshTimer = window.setTimeout(() => {
		pendingRefreshTimer = null;
		updateEphemeralTabs(app);
		refresh(app);
		removeNewTabs();
		sort();

		tabCacheStore.getState().leaves.forEach((entry) => {
			eventBindingService.bind(
				"tab-pinning",
				entry.leaf,
				() => sortIfPinned(sort),
				{ scope: "refresh", once: true }
			);
		});
	});
}
