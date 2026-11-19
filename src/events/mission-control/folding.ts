import { App } from "obsidian";
import { useSettings } from "src/models/PluginContext";
import { Identifier } from "src/models/VTWorkspace";
import { ALL_TABS_FOLDED_KEY, SwitcherGroupEntry } from "./types";

export function loadRememberedFoldedSpaces(app: App): Set<Identifier> {
	try {
		const raw = app.loadLocalStorage(ALL_TABS_FOLDED_KEY);
		if (Array.isArray(raw)) {
			return new Set(
				raw.filter((id): id is Identifier => typeof id === "string")
			);
		}
		if (typeof raw === "string" && raw.trim()) {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) {
				return new Set(
					parsed.filter(
						(id): id is Identifier => typeof id === "string"
					)
				);
			}
		}
	} catch {
		// Ignore malformed storage
	}
	return new Set();
}

export function saveRememberedFoldedSpaces(
	app: App,
	folded: Set<Identifier>
) {
	try {
		app.saveLocalStorage(ALL_TABS_FOLDED_KEY, Array.from(folded));
	} catch {
		// Ignore storage quota errors
	}
}

export function computeInitialCollapsedSpaces(
	app: App,
	groups: SwitcherGroupEntry[],
	activeSpace: Identifier | undefined,
	forCycleMode: boolean
): Set<Identifier> {
	const mode =
		useSettings.getState().allTabsGroupFoldMode ?? "auto-fold";
	if (mode === "always-open") {
		return new Set();
	}
	if (mode === "remember") {
		const valid = new Set(groups.map((g) => g.space));
		const remembered = new Set(
			Array.from(loadRememberedFoldedSpaces(app)).filter((id) =>
				valid.has(id)
			)
		);
		if (forCycleMode && activeSpace) {
			remembered.delete(activeSpace);
		}
		return remembered;
	}
	return new Set(
		groups.map((g) => g.space).filter((space) => space !== activeSpace)
	);
}
