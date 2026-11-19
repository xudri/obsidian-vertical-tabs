// Logic test for SpaceStore with a fake workspace. Bundled and run from the repo root.
import {
	reconcileSpaces,
	expectPaneIn,
	movePaneToSpace,
	dissolveSpace,
	setPaneColor,
	setPaneSplit,
	setSpaceMeta,
	hydrateSpaceStore,
	ensureRecentFilesSpaceMeta,
	getSubGroupId,
	reorderSpaces,
	findLayoutNeighbor,
	computeHiddenPaneIds,
	spaceStore,
	NEW_SPACE,
	RECENT_FILES_SPACE,
} from "src/stores/SpaceStore";
import { localStorageService } from "src/stores/LocalStorageService";
import { unnestButtons } from "src/services/StartupSnapshot";
import { contentOf, parsePayload, shouldApplyRemote } from "src/services/GroupSyncCore";

const g = globalThis as any;
g.window = { setTimeout, clearTimeout };

const rootSplit = { name: "root" };
const floatingSplit = { name: "floating" };
type Pane = any;
let panes: Pane[] = [];

function makePane(id: string, root: any = rootSplit): Pane {
	const classes = new Set<string>();
	const pane: Pane = {
		id,
		children: [] as any[],
		currentTab: 0,
		getRoot: () => root,
		selectTab: (leaf: any) => {
			const idx = pane.children.indexOf(leaf);
			if (idx >= 0) pane.currentTab = idx;
		},
		containerEl: {
			classList: {
				contains: (c: string) => classes.has(c),
				toggle: (c: string, on: boolean) =>
					on ? classes.add(c) : classes.delete(c),
			},
		},
		hidden: () => classes.has("vt-space-hidden"),
	};
	pane.children.push({ id: id + "-leaf", parent: pane, getRoot: () => root });
	panes.push(pane);
	return pane;
}

const storage: Record<string, string> = {};
const app: any = {
	saveLocalStorage: (k: string, v: string) => (storage[k] = v),
	loadLocalStorage: (k: string) => storage[k],
	workspace: {
		rootSplit,
		floatingSplit,
		layoutReady: true,
		activeLeaf: null as any,
		iterateLeaves: (root: any, cb: (leaf: any) => void) =>
			panes
				.filter((p) => p.getRoot() === root)
				.forEach((p) => p.children.forEach(cb)),
		getMostRecentLeaf: () => null,
		requestResize: () => {},
		setActiveLeaf: (leaf: any) => {
			app.workspace.activeLeaf = leaf;
		},
	},
};
localStorageService.init(app);

let failed = 0;
function check(name: string, ok: boolean) {
	console.log((ok ? "PASS  " : "FAIL  ") + name);
	if (!ok) failed++;
}
const st = () => spaceStore.getState();
const spaceOf = (p: Pane) => st().paneToSpace[p.id] as string;
// The user clicks a tab of this pane
const focus = (p: Pane) => {
	app.workspace.activeLeaf = p.children[0];
	reconcileSpaces(app, p.children[0]);
};
const shown = (...ps: Pane[]) => ps.every((p) => !p.hidden());
const hidden = (...ps: Pane[]) => ps.every((p) => p.hidden());

// 1. First run: existing panes each become their own group, with a colour
const a = makePane("A");
const b = makePane("B");
focus(a);
check("first run: A and B are separate groups", spaceOf(a) !== spaceOf(b));
check("first run: A shown, B hidden", shown(a) && hidden(b));
check(
	"first run: new group gets a random hex colour",
	/^#[0-9a-f]{6}$/i.test(st().meta[spaceOf(a)]?.color ?? "")
);

// 2. A native split while in A joins A's group; both are shown side by side
const a2 = makePane("A2");
focus(a2);
check("split: new pane joins the active group", spaceOf(a2) === spaceOf(a));
check("split: both marked as split", !!st().splitPanes[a.id] && !!st().splitPanes[a2.id]);
check("split: both shown, B hidden", shown(a, a2) && hidden(b));

// 3. Switching groups by clicking a tab in a hidden group
focus(b);
check("switch: B shown, A and A2 hidden", shown(b) && hidden(a, a2));
focus(a);
check("switch back: A and A2 shown again", shown(a, a2) && hidden(b));

// 4. Clicking the sidebar itself must not change the group
app.workspace.activeLeaf = { parent: { id: "sidebar" }, getRoot: () => ({}) };
reconcileSpaces(app, app.workspace.activeLeaf);
check("sidebar focus: group unchanged", shown(a, a2) && hidden(b));
reconcileSpaces(app); // a layout change with focus still in the sidebar
check("layout change: group unchanged", shown(a, a2) && hidden(b));

// 5. A sub-group that is not a split is shown alone
expectPaneIn(spaceOf(a), false);
const a3 = makePane("A3");
focus(a3);
check("sub-group: joins A's group, not marked split", spaceOf(a3) === spaceOf(a) && !st().splitPanes[a3.id]);
check("sub-group: shown alone", shown(a3) && hidden(a, a2, b));
focus(a2);
check("sub-group: back on a split pane, the splits show", shown(a, a2) && hidden(a3, b));

// 6. Toggling "show as split"
setPaneSplit(app, a3.id, true);
check("toggle on: three panes side by side", shown(a, a2, a3));
setPaneSplit(app, a3.id, false);
check("toggle off: A3 leaves the split", shown(a, a2) && hidden(a3));
focus(a3);
check("toggle off: A3 is shown alone when used", shown(a3) && hidden(a, a2));

// 7. "New group" starts a separate group
expectPaneIn(NEW_SPACE);
const c = makePane("C");
focus(c);
check("new group: C is its own group", spaceOf(c) !== spaceOf(a) && spaceOf(c) !== spaceOf(b));
check("new group: only C shown", shown(c) && hidden(a, a2, a3, b));

// 8. Popout windows are never hidden and do not change the main window
const pop = makePane("POP", floatingSplit);
reconcileSpaces(app, pop.children[0]);
check("popout: not hidden, main window unchanged", shown(pop, c) && hidden(a, b));

// 9. Move a pane out and back
movePaneToSpace(app, a3.id, NEW_SPACE);
check("move out: A3 has its own group", spaceOf(a3) !== spaceOf(a));
movePaneToSpace(app, a3.id, spaceOf(a));
check("move in: A3 is back and marked split", spaceOf(a3) === spaceOf(a) && !!st().splitPanes[a3.id]);

// 10. Meta and pane colours survive and are saved
setSpaceMeta(spaceOf(a), { title: "Research", color: "#3366ff" });
setPaneColor(a2.id, "#ff5500");
const saved = JSON.parse(storage["vertical-tabs-x:spaces"]);
check(
	"persist: title and colour saved",
	saved.meta[spaceOf(a)].title === "Research" &&
		saved.meta[spaceOf(a)].color === "#3366ff"
);
check("persist: sub-group colour saved", saved.paneColors[a2.id] === "#ff5500");
check("persist: split marks saved", saved.splitPanes[a2.id] === true);
setSpaceMeta(spaceOf(a), { color: "" });
setPaneColor(a2.id, undefined);
reconcileSpaces(app);
check(
	"meta: group colour can be cleared while title stays",
	st().meta[spaceOf(a)]?.color === "" && st().meta[spaceOf(a)]?.title === "Research"
);
check(
	"meta: sub-group colour override can be removed",
	st().paneColors[a2.id] === undefined
);
setPaneColor(a2.id, "#00aa88");

// 11. Closing every pane of the active group falls back to another group
focus(a);
const spaceA = spaceOf(a);
panes = panes.filter((p) => ![a, a2, a3].includes(p));
app.workspace.activeLeaf = null;
reconcileSpaces(app);
check("close group: another group becomes active", st().activeSpace === spaceOf(b) || st().activeSpace === spaceOf(c));
check(
	"close group: its data and pane colours are forgotten",
	spaceOf(a) === undefined &&
		st().meta[spaceA] === undefined &&
		st().paneColors[a2.id] === undefined
);
check("close group: exactly one of B, C is shown", b.hidden() !== c.hidden());

// 12. Separate sub-groups into groups
focus(b);
expectPaneIn(spaceOf(b), false);
const b2 = makePane("B2");
focus(b2);
dissolveSpace(app, spaceOf(b));
check("dissolve: B and B2 are separate groups, no split marks", spaceOf(b2) !== spaceOf(b) && !st().splitPanes[b.id] && !st().splitPanes[b2.id]);

// 13. Data saved by the first release (titles only) still loads
storage["vertical-tabs-x:spaces"] = JSON.stringify({ paneToSpace: { X: "s1" }, titles: { s1: "Old" }, collapsed: [], activeSpace: "s1" });
hydrateSpaceStore();
check("migration: 1.1.0 titles become group names", st().meta["s1"]?.title === "Old" && st().paneToSpace["X"] === "s1");

// 14. Data saved with folder/icon keeps title and colour while dropping folder/icon
storage["vertical-tabs-x:spaces"] = JSON.stringify({
	paneToSpace: { X: "s1" },
	meta: { s1: { title: "Kept", color: "#123456", folder: "07. Books", icon: "book" } },
	paneColors: { X: "#abcdef" },
	collapsed: [],
	activeSpace: "s1",
});
hydrateSpaceStore();
const migrated = st().meta["s1"] as Record<string, unknown>;
check(
	"migration: title, colour, and paneColours stay while folder and icon are dropped",
	migrated.title === "Kept" &&
		migrated.color === "#123456" &&
		!("folder" in migrated) &&
		!("icon" in migrated) &&
		st().paneColors["X"] === "#abcdef"
);

// 15. expectPaneIn(space, true, source) keeps split source active instead of jumping to topmost sub-group
panes = [];
delete storage["vertical-tabs-x:spaces"];
delete storage["vertical-tabs-x:group-order"];
hydrateSpaceStore();
const sTop = makePane("S_TOP");
focus(sTop);
const spMain = spaceOf(sTop);
// Put sBottom in the same space as a non-split sub-group
expectPaneIn(spMain, false);
const sBottom = makePane("S_BOTTOM");
reconcileSpaces(app, sBottom.children[0]);
storage["vertical-tabs-x:group-order"] = JSON.stringify([sTop.id, sBottom.id]);
focus(sBottom);
// Split right/down from sBottom
expectPaneIn(spMain, true, sBottom.id);
const sSplit = makePane("S_SPLIT");
reconcileSpaces(app, sSplit.children[0]);
check(
	"split source: new pane joins same sub-group and splits from bottom source, not topmost",
	spaceOf(sSplit) === spMain &&
		getSubGroupId(st(), sSplit.id) === getSubGroupId(st(), sBottom.id) &&
		getSubGroupId(st(), sBottom.id) !== getSubGroupId(st(), sTop.id) &&
		!!st().splitPanes[sBottom.id] &&
		!!st().splitPanes[sSplit.id] &&
		!st().splitPanes[sTop.id] &&
		st().activePane[spMain] === sSplit.id &&
		app.workspace.activeLeaf === sSplit.children[0]
);

// 16. Close one split inside a sub-group -> stays on sibling pane; close whole sub-group -> topmost sub-group; close parent -> topmost group
const otherGroup = makePane("OTHER_TOP");
expectPaneIn(NEW_SPACE);
reconcileSpaces(app, otherGroup.children[0]);
const spOther = spaceOf(otherGroup);
storage["vertical-tabs-x:group-order"] = JSON.stringify([otherGroup.id, sTop.id, sBottom.id, sSplit.id]);
// Focus sSplit back in spMain, then close sSplit (sister pane sBottom remains in same sub-group)
focus(sSplit);
panes = panes.filter((p) => p !== sSplit);
app.workspace.activeLeaf = null;
reconcileSpaces(app);
check(
	"close split in sub-group: stays on sibling pane in same sub-group",
	st().activeSpace === spMain &&
		st().activePane[spMain] === sBottom.id &&
		app.workspace.activeLeaf === sBottom.children[0]
);
// Now close sBottom (the entire active sub-group), expect topmost remaining sub-group (sTop)
panes = panes.filter((p) => p !== sBottom);
app.workspace.activeLeaf = null;
reconcileSpaces(app);
check(
	"close sub-group: selects topmost remaining sub-group and its topmost tab",
	st().activeSpace === spMain &&
		st().activePane[spMain] === sTop.id &&
		app.workspace.activeLeaf === sTop.children[0]
);
// Now close all panes in spMain (the parent group), expect topmost live group (otherGroup)
panes = panes.filter((p) => p !== sTop);
app.workspace.activeLeaf = null;
reconcileSpaces(app);
check(
	"close parent group: selects topmost remaining group and its topmost tab",
	st().activeSpace === spOther &&
		st().activePane[spOther] === otherGroup.id &&
		app.workspace.activeLeaf === otherGroup.children[0]
);

// 17. RECENT_FILES_SPACE meta persistence
ensureRecentFilesSpaceMeta();
const savedRecent = JSON.parse(storage["vertical-tabs-x:spaces"]);
check(
	"recent files: ensureRecentFilesSpaceMeta persists metadata for RECENT_FILES_SPACE",
	!!st().meta[RECENT_FILES_SPACE]?.color &&
		!!st().meta[RECENT_FILES_SPACE]?.title &&
		savedRecent.meta[RECENT_FILES_SPACE]?.color === st().meta[RECENT_FILES_SPACE]?.color
);

// 18. reorderSpaces maintains canonical parent group order and ignores RECENT_FILES_SPACE
panes = [];
delete storage["vertical-tabs-x:spaces"];
hydrateSpaceStore();
const p1 = makePane("ORD1");
focus(p1);
const sp1 = spaceOf(p1);
expectPaneIn(NEW_SPACE);
const p2 = makePane("ORD2");
focus(p2);
const sp2 = spaceOf(p2);
expectPaneIn(NEW_SPACE);
const p3 = makePane("ORD3");
focus(p3);
const sp3 = spaceOf(p3);
reorderSpaces(sp3, sp1, false);
reorderSpaces(RECENT_FILES_SPACE, sp1, false);
const savedOrder = JSON.parse(storage["vertical-tabs-x:spaces"]).spaceOrder;
check(
	"reorderSpaces: reorders parent groups persistently and keeps RECENT_FILES_SPACE pinned",
	st().spaceOrder[0] === sp3 &&
		st().spaceOrder[1] === sp1 &&
		st().spaceOrder[2] === sp2 &&
		savedOrder[0] === sp3 &&
		!st().spaceOrder.includes(RECENT_FILES_SPACE)
);

// Layout neighbour: a pane dropped beside B (left of it) joins B, even when
// a hidden pane of another group sits on its other side.
{
	const tree: any = { children: [] };
	const hiddenX: any = { id: "x", parent: tree };
	const split: any = { parent: tree, children: [] };
	const newPane: any = { id: "new", parent: split };
	const b: any = { id: "b", parent: split };
	const c: any = { id: "c", parent: split };
	split.children = [newPane, b, c];
	tree.children = [hiddenX, split];
	const visible = new Set(["b", "c"]);
	check(
		"findLayoutNeighbor: picks the adjoining visible pane",
		findLayoutNeighbor(newPane, (id) => visible.has(id)) === "b"
	);
	const nested: any = { parent: split, children: [] };
	const d: any = { id: "d", parent: nested };
	const e: any = { id: "e", parent: nested };
	nested.children = [d, e];
	split.children = [b, nested];
	const lone: any = { id: "lone", parent: tree };
	tree.children = [split, lone];
	visible.add("d").add("e");
	check(
		"findLayoutNeighbor: climbs up and takes the nearest edge pane",
		findLayoutNeighbor(lone, (id) => visible.has(id)) === "e"
	);
}

// Startup: panes of other groups are hidden while the layout is rebuilt
{
	spaceStore.setState({
		paneToSpace: { p1: "s1", p2: "s1", p3: "s2", p4: "s1" },
		paneSubGroup: {},
		splitPanes: { p1: true, p2: true },
		activeSpace: "s1",
		activePane: { s1: "p1", s2: "p3" },
	});
	const layout = {
		type: "split",
		children: [
			{ type: "tabs", id: "p1" },
			{ type: "split", children: [{ type: "tabs", id: "p2" }, { type: "tabs", id: "p3" }] },
			{ type: "tabs", id: "p4" },
			{ type: "tabs", id: "unknown" },
		],
	};
	const hidden = computeHiddenPaneIds(layout);
	check(
		"computeHiddenPaneIds: hides other groups and unshown sub-groups only",
		!!hidden && hidden.has("p3") && hidden.has("p4") && !hidden.has("p1") && !hidden.has("p2") && !hidden.has("unknown")
	);
	spaceStore.setState({ activePane: { s1: "gone", s2: "p3" }, splitPanes: {} });
	check(
		"computeHiddenPaneIds: never hides every pane",
		computeHiddenPaneIds({ type: "split", children: [{ type: "tabs", id: "p1" }, { type: "tabs", id: "p4" }] }) === null
	);
}

// Startup snapshot: nested buttons are written as spans so they parse back intact
check(
	"unnestButtons: inner buttons become spans, outer buttons stay",
	unnestButtons('<div><button class="a"><button x>1</button><button>2</button></button><button>3</button></div>') ===
		'<div><button class="a"><span x>1</span><span>2</span></button><button>3</button></div>'
);

// Group sync between devices: the most recent change wins
{
	const body = { main: { type: "split", children: [] }, spaces: { activeSpace: "a" }, groupOrder: ["p1"], titles: { tabs: {}, groups: {} } };
	const remote = parsePayload(JSON.stringify({ version: 1, savedAt: 200, deviceId: "phone", deviceName: "phone", ...body }));
	check("parsePayload: reads a valid sync file", !!remote && remote.savedAt === 200 && remote.groupOrder[0] === "p1");
	check("parsePayload: rejects broken or foreign files", parsePayload("{oops") === null && parsePayload(JSON.stringify({ version: 2 })) === null);
	if (remote) {
		check("shouldApplyRemote: newer groups from another device are applied", shouldApplyRemote(remote, { deviceId: "desk", appliedAt: 100, exportedAt: 150 }));
		check("shouldApplyRemote: own file is never applied", !shouldApplyRemote(remote, { deviceId: "phone", appliedAt: 0, exportedAt: 0 }));
		check("shouldApplyRemote: a newer local change wins", !shouldApplyRemote(remote, { deviceId: "desk", appliedAt: 0, exportedAt: 250 }));
		check("shouldApplyRemote: an already applied file is not applied again", !shouldApplyRemote(remote, { deviceId: "desk", appliedAt: 200, exportedAt: 0 }));
		check("contentOf: ignores save time and device", contentOf(remote) === contentOf(body));
	}
}

console.log(failed === 0 ? "\nALL PASSED" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
