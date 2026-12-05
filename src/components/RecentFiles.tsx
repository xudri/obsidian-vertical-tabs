import { useEffect, useState } from "react";
import { Keymap, Menu, PaneType, setIcon, TFile } from "obsidian";
import { useApp } from "src/models/PluginContext";
import {
	recentFilesStore,
	toggleRecentFilesFold,
} from "src/stores/RecentFilesStore";
import { getRecentFiles } from "src/services/SpaceActions";
import { toClassName } from "src/utils/CssClasses";
import { t } from "src/i18n";

const Icon = ({ icon }: { icon: string }) => (
	<span
		className="vt-recent-icon"
		ref={(el) => {
			if (el && el.dataset.icon !== icon) {
				el.empty();
				setIcon(el, icon);
				el.dataset.icon = icon;
			}
		}}
	/>
);

function fileIcon(file: TFile): string {
	const ext = file.extension.toLowerCase();
	if (ext === "canvas") return "lucide-layout-dashboard";
	if (ext === "base") return "lucide-table";
	if (ext === "pdf") return "lucide-file-text";
	if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"].includes(ext))
		return "lucide-image";
	return "lucide-file";
}

/**
 * Vertical Tabs X: Recent files as plain file shortcuts at the top of the
 * sidebar, drawn like the file explorer. Nothing is opened or loaded until a
 * file is clicked; it then opens in the current tab (Ctrl/Cmd-click or
 * middle-click: a new tab), exactly like a click in the file explorer.
 */
export const RecentFiles = () => {
	const app = useApp();
	const visible = recentFilesStore((s) => s.visible);
	const collapsed = recentFilesStore((s) => s.collapsed);
	const [, setTick] = useState(0);

	useEffect(() => {
		if (!visible) return;
		const bump = () => setTick((n) => n + 1);
		const refs = [
			app.workspace.on("file-open", bump),
			app.vault.on("rename", bump),
			app.vault.on("delete", bump),
		];
		return () => {
			app.workspace.offref(refs[0]!);
			app.vault.offref(refs[1]!);
			app.vault.offref(refs[2]!);
		};
	}, [app, visible]);

	if (!visible) return null;
	const files = getRecentFiles(app);
	const activePath = app.workspace.getActiveFile()?.path;

	const open = (file: TFile, where: PaneType | boolean) =>
		void app.workspace.getLeaf(where).openFile(file);

	return (
		<div className="tree-item nav-folder vt-recent-files">
			<div
				className={toClassName({
					"tree-item-self": true,
					"nav-folder-title": true,
					"is-clickable": true,
					"mod-collapsible": true,
					"vt-recent-files-header": true,
				})}
				onClick={toggleRecentFilesFold}
			>
				<div
					className={toClassName({
						"tree-item-icon": true,
						"collapse-icon": true,
						"is-collapsed": collapsed,
					})}
				>
					<Icon icon="right-triangle" />
				</div>
				<Icon icon="history" />
				<div className="tree-item-inner nav-folder-title-content">
					{t("recentFiles")}
				</div>
			</div>
			{!collapsed && (
				<div className="tree-item-children nav-folder-children">
					{files.length === 0 && (
						<div className="vt-recent-empty">{t("noRecentFiles")}</div>
					)}
					{files.map((file) => (
						<div key={file.path} className="tree-item nav-file">
							<div
								className={toClassName({
									"tree-item-self": true,
									"nav-file-title": true,
									"is-clickable": true,
									"is-active": file.path === activePath,
								})}
								aria-label={file.path}
								data-tooltip-position="right"
								onClick={(e) =>
									open(file, Keymap.isModEvent(e.nativeEvent))
								}
								onAuxClick={(e) => {
									if (e.button === 1) open(file, "tab");
								}}
								onContextMenu={(e) => {
									e.preventDefault();
									const menu = new Menu();
									app.workspace.trigger(
										"file-menu",
										menu,
										file,
										"file-explorer-context-menu",
										null
									);
									menu.showAtMouseEvent(e.nativeEvent);
								}}
							>
								<Icon icon={fileIcon(file)} />
								<div className="tree-item-inner nav-file-title-content">
									{file.basename}
								</div>
								{file.extension !== "md" && (
									<div className="nav-file-tag">
										{file.extension}
									</div>
								)}
							</div>
						</div>
					))}
				</div>
			)}
		</div>
	);
};
