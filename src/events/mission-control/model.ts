import { App, WorkspaceLeaf } from "obsidian";
import { Identifier } from "src/models/VTWorkspace";
import { getGroupTitle } from "src/services/Customization";
import { listSpaces } from "src/services/SpaceActions";
import { getPanesOfSpace, getSubGroupId, spaceStore } from "src/stores/SpaceStore";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { SwitcherGroupEntry, SwitcherItem, SwitcherPaneEntry } from "./types";

// Vertical Tabs X: builds the canonical Recent files -> spaceOrder -> groupIDs
// -> leafIDs model shared by the dropdown, All Tabs, and the sidebar.
export function buildSwitcherModel(app: App): {
	groups: SwitcherGroupEntry[];
	allPanes: SwitcherPaneEntry[];
	items: SwitcherItem[];
} {
	const state = spaceStore.getState();
	const cacheState = tabCacheStore.getState();
	const groupOrderMap = new Map<string, number>();
	cacheState.groupIDs.forEach((id, idx) => groupOrderMap.set(id, idx));

	// Mirror exact Dropdown & Recent-files-on-top parent group order
	const orderedSummaries = listSpaces(app).filter(
		(s) => s.paneIDs.length > 0
	);

	const groups: SwitcherGroupEntry[] = [];
	const allPanes: SwitcherPaneEntry[] = [];
	const items: SwitcherItem[] = [];

	orderedSummaries.forEach((summary) => {
		const rawPanes = getPanesOfSpace(app, summary.id);
		if (rawPanes.length === 0) return;

		// Mirror exact sidebar GROUP_ORDER for sub-groups
		const sortedPanes = [...rawPanes].sort((a, b) => {
			const ra = groupOrderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
			const rb = groupOrderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
			return ra - rb;
		});

		const groupIdx = groups.length;
		const paneEntries: SwitcherPaneEntry[] = [];
		const bySubGroup = new Map<Identifier, SwitcherPaneEntry>();

		sortedPanes.forEach((pane) => {
			const cachedEntry = cacheState.groups.get(pane.id);
			const leafOrderIds = cachedEntry?.leafIDs;
			const leaves =
				leafOrderIds && leafOrderIds.length > 0
					? leafOrderIds
							.map((id) =>
								pane.children.find((l) => l.id === id)
							)
							.filter((l): l is WorkspaceLeaf => !!l)
					: [...pane.children];
			for (const l of pane.children) {
				if (!leaves.includes(l)) leaves.push(l);
			}
			if (leaves.length === 0) return;

			const sgId = getSubGroupId(state, pane.id);
			let paneEntry = bySubGroup.get(sgId);
			if (!paneEntry) {
				const paneIdx = allPanes.length;
				const color =
					state.paneColors[sgId] ??
					state.paneColors[pane.id] ??
					summary.color;
				paneEntry = {
					pane,
					paneIds: [pane.id],
					subGroupId: sgId,
					space: summary.id,
					title: getGroupTitle(sgId),
					color,
					leaves: [],
				};
				bySubGroup.set(sgId, paneEntry);
				paneEntries.push(paneEntry);
				allPanes.push(paneEntry);
				const entryRef = paneEntry;
				leaves.forEach((leaf) => {
					entryRef.leaves.push(leaf);
					items.push({
						groupIdx,
						paneIdx,
						leaf,
						pane,
						space: summary.id,
						cardEl: null,
					});
				});
			} else {
				const paneIdx = allPanes.indexOf(paneEntry);
				const entryRef = paneEntry;
				entryRef.paneIds.push(pane.id);
				leaves.forEach((leaf) => {
					entryRef.leaves.push(leaf);
					items.push({
						groupIdx,
						paneIdx,
						leaf,
						pane,
						space: summary.id,
						cardEl: null,
					});
				});
			}
		});

		if (paneEntries.length > 0) {
			groups.push({
				space: summary.id,
				title: summary.title,
				color: summary.color,
				panes: paneEntries,
			});
		}
	});

	return { groups, allPanes, items };
}

export function buildMruOrder(
	items: SwitcherItem[],
	activeLeaf: WorkspaceLeaf | null,
	leafMru: Map<string, number>
): number[] {
	const activeIdx = activeLeaf
		? items.findIndex((it) => it.leaf === activeLeaf)
		: -1;
	const indices = items.map((_, idx) => idx);
	return indices.sort((aIdx, bIdx) => {
		if (aIdx === activeIdx && bIdx !== activeIdx) return -1;
		if (bIdx === activeIdx && aIdx !== activeIdx) return 1;
		const leafA = items[aIdx]?.leaf;
		const leafB = items[bIdx]?.leaf;
		const seqA = leafA ? (leafMru.get(leafA.id) ?? 0) : 0;
		const seqB = leafB ? (leafMru.get(leafB.id) ?? 0) : 0;
		if (seqA !== seqB) return seqB - seqA;
		const timeA = leafA?.activeTime ?? 0;
		const timeB = leafB?.activeTime ?? 0;
		if (timeA !== timeB) return timeB - timeA;
		return aIdx - bIdx;
	});
}
