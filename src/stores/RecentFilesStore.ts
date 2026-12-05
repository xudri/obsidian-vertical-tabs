import { create } from "zustand";

/* Vertical Tabs X: whether the Recent files list is shown in the sidebar and
 * whether it is folded. Kept per device in Obsidian's local storage. */

// per vault: local storage is shared by every vault of the app
let KEY = "vertical-tabs-x:recent-files";

interface RecentFilesState {
	visible: boolean;
	collapsed: boolean;
}

function load(): RecentFilesState {
	try {
		const raw = window.localStorage.getItem(KEY);
		if (raw) return { visible: false, collapsed: true, ...JSON.parse(raw) };
	} catch {
		/* ignore */
	}
	return { visible: false, collapsed: true };
}

export const recentFilesStore = create<RecentFilesState>(() => ({
	visible: false,
	collapsed: true,
}));

export function initRecentFiles(appId: string) {
	KEY = `${appId}-vertical-tabs-x:recent-files`;
	recentFilesStore.setState(load());
}

function update(patch: Partial<RecentFilesState>) {
	recentFilesStore.setState(patch);
	try {
		window.localStorage.setItem(
			KEY,
			JSON.stringify(recentFilesStore.getState())
		);
	} catch {
		/* ignore */
	}
}

export const toggleRecentFiles = () =>
	update({
		visible: !recentFilesStore.getState().visible,
		// folded each time it is turned on
		collapsed: true,
	});
export const showRecentFiles = () => update({ visible: true });
export const toggleRecentFilesFold = () =>
	update({ collapsed: !recentFilesStore.getState().collapsed });
