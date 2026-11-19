import { App, setIcon, setTooltip, WorkspaceParent } from "obsidian";
import { t } from "src/i18n";
import { toggleMissionControlOverview } from "src/events/QuickTabSwitcher";

// Vertical Tabs X: the note-header grid button opens the unified All Tabs
// overlay; the old per-pane zoom grid view was removed in 1.8.0.
const BUTTON_CLASS = "vt-mission-control-toggle-button";
// Buttons made by this plugin instance; a button left behind by an earlier
// instance (before a reload) still carries that instance's click handler.
const ownButtons = new WeakSet<Element>();

export function addMissionControlToggle(
	app: App,
	group: WorkspaceParent | null
) {
	if (!group || !group.tabHeaderContainerEl) return;

	const spacer = group.tabHeaderContainerEl.querySelector(
		".workspace-tab-header-spacer"
	);
	if (!spacer) return;

	const existingToggleBtn = group.tabHeaderContainerEl.querySelector(
		`.${BUTTON_CLASS}`
	);
	if (existingToggleBtn && ownButtons.has(existingToggleBtn)) return;
	existingToggleBtn?.remove();

	const toggleBtn = group.tabHeaderContainerEl.createDiv({
		cls: `workspace-tab-header-tab-list ${BUTTON_CLASS}`,
	});
	ownButtons.add(toggleBtn);
	const icon = toggleBtn.createSpan({ cls: "clickable-icon" });
	setIcon(icon, "layout-grid");
	setTooltip(toggleBtn, t("missionControlView"));
	spacer.after(toggleBtn);

	toggleBtn.addEventListener("click", () =>
		toggleMissionControlOverview(app)
	);
}

export function removeMissionControlToggle(group: WorkspaceParent | null) {
	if (!group || !group.tabHeaderContainerEl) return;
	const existingToggleBtn = group.tabHeaderContainerEl.querySelector(
		`.${BUTTON_CLASS}`
	);
	existingToggleBtn?.remove();
}

export function removeAllMissionControlToggles() {
	activeDocument
		.querySelectorAll(`.${BUTTON_CLASS}`)
		.forEach((el) => el.remove());
}
