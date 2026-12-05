import { CSSProperties, MouseEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Menu, setIcon } from "obsidian";
import { useApp } from "src/models/PluginContext";
import { tabCacheStore } from "src/stores/TabCacheStore";
import {
	activateSpace,
	expectPaneIn,
	NEW_SPACE,
	reorderSpaces,
	showLeaf,
	spaceStore,
} from "src/stores/SpaceStore";
import { startPointerArrange } from "src/utils/PointerArrange";
import {
	addSpaceMenuItems,
	listSpaces,
	renameSpace,
} from "src/services/SpaceActions";
import { runWithCanSplit } from "src/services/PlatformCanSplit";
import { toClassName } from "src/utils/CssClasses";
import { IconButton } from "./IconButton";
import {
	toggleMissionControlOverview,
	unifiedMissionControlStore,
} from "src/events/QuickTabSwitcher";
import { t } from "src/i18n";
import { showRecentFiles } from "src/stores/RecentFilesStore";

interface MenuRect {
	top: number;
	left: number;
	width: number;
	maxHeight: number;
}

/**
 * Vertical Tabs X: the group picker at the top of the sidebar.
 *
 * Renders a dropdown button and popup menu with each group's colour dot
 * inside both the closed control and the open menu list.
 */
export const SpaceSwitcher = () => {
	const app = useApp();
	const activeSpace = spaceStore((state) => state.activeSpace);
	const isOverviewOpen = unifiedMissionControlStore((state) => state.isOpen);
	// Subscribed so the picker follows renames, colours, order, and new groups
	spaceStore((state) => state.meta);
	spaceStore((state) => state.paneColors);
	spaceStore((state) => state.paneToSpace);
	spaceStore((state) => state.spaceOrder);
	tabCacheStore((state) => state.groupIDs);
	tabCacheStore((state) => state.groupMetadata);

	const [isOpen, setIsOpen] = useState(false);
	const [menuRect, setMenuRect] = useState<MenuRect | null>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);

	const spaces = listSpaces(app);
	const current = spaces.find((space) => space.id === activeSpace);

	useEffect(() => {
		if (!isOpen) return;
		const doc = triggerRef.current?.ownerDocument ?? activeDocument;
		const win = doc.defaultView ?? activeWindow;
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target as Node | null;
			if (
				triggerRef.current?.contains(target) ||
				menuRef.current?.contains(target)
			) {
				return;
			}
			setIsOpen(false);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") setIsOpen(false);
		};
		// Phones resize the viewport for the keyboard and toolbars; only a width
		// change moves the dropdown button
		let lastWidth = win.innerWidth;
		const onResize = () => {
			if (win.innerWidth === lastWidth) return;
			lastWidth = win.innerWidth;
			setIsOpen(false);
		};
		doc.addEventListener("pointerdown", onPointerDown, true);
		doc.addEventListener("keydown", onKeyDown, true);
		win.addEventListener("resize", onResize);
		return () => {
			doc.removeEventListener("pointerdown", onPointerDown, true);
			doc.removeEventListener("keydown", onKeyDown, true);
			win.removeEventListener("resize", onResize);
		};
	}, [isOpen]);

	const toggleMenu = () => {
		if (isOpen) {
			setIsOpen(false);
			return;
		}
		const rect = triggerRef.current?.getBoundingClientRect();
		if (rect) {
			const viewHeight =
				triggerRef.current?.ownerDocument.defaultView?.innerHeight ??
				activeWindow.innerHeight;
			setMenuRect({
				top: rect.bottom + 4,
				left: rect.left,
				width: rect.width,
				// A long group list scrolls instead of running off a phone screen
				maxHeight: Math.max(120, viewHeight - rect.bottom - 16),
			});
		}
		setIsOpen(true);
	};

	const createGroup = () => {
		const source = app.workspace.getMostRecentLeaf(app.workspace.rootSplit);
		if (!source) return;
		const { clientHeight, clientWidth } = source.parent.containerEl;
		const direction =
			clientHeight > clientWidth ? "horizontal" : "vertical";
		expectPaneIn(NEW_SPACE);
		const leaf = runWithCanSplit(() =>
			app.workspace.createLeafBySplit(source, direction)
		);
		showLeaf(app, leaf);
	};

	const openOptionsMenu = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
		if (!current) return;
		setIsOpen(false);
		const menu = new Menu();
		addSpaceMenuItems(menu, app, current.id, () =>
			renameSpace(app, current.id, current.title)
		);
		menu.showAtMouseEvent(event.nativeEvent);
	};

	const portalTarget = triggerRef.current?.ownerDocument.body ?? activeDocument.body;

	return (
		<div
			className="vt-group-picker"
			onContextMenu={openOptionsMenu}
			data-color={current?.color || undefined}
			style={
				{
					"--vt-custom-color": current?.color || undefined,
				} as CSSProperties
			}
		>
			<button
				ref={triggerRef}
				type="button"
				className="dropdown vt-group-picker-trigger"
				aria-label={t("group")}
				aria-expanded={isOpen}
				onClick={toggleMenu}
			>
				<span
					className="vt-group-picker-dot"
					style={{
						backgroundColor: current?.color || "transparent",
					}}
				/>
				<span className="vt-group-picker-label">
					{current?.title ?? ""}
				</span>
			</button>
			<div className="nav-buttons-container vt-group-picker-actions">
				<IconButton
					icon="plus"
					action="new-group"
					tooltip={t("newGroup")}
					onClick={createGroup}
					isNavAction={true}
				/>
				<IconButton
					icon="layout-grid"
					action="mission-control"
					tooltip={t("missionControlView")}
					isActive={isOverviewOpen}
					onClick={() => toggleMissionControlOverview(app)}
					isNavAction={true}
				/>
				<IconButton
					icon="more-vertical"
					action="group-options"
					tooltip={t("groupOptions")}
					onClick={openOptionsMenu}
					isNavAction={true}
				/>
			</div>
			{isOpen &&
				menuRect &&
				createPortal(
					<div
						ref={menuRef}
						className="menu vt-group-picker-menu"
						style={{
							position: "fixed",
							top: menuRect.top,
							left: menuRect.left,
							minWidth: menuRect.width,
							maxHeight: menuRect.maxHeight,
							overflowY: "auto",
						}}
					>
						<div
							className="menu-item vt-group-picker-item vt-group-picker-recent"
							onClick={() => {
								showRecentFiles();
								setIsOpen(false);
							}}
						>
							<span
								className="menu-item-icon vt-group-picker-recent-icon"
								ref={(el) => {
									if (el && !el.hasChildNodes()) {
										setIcon(el, "history");
									}
								}}
							/>
							<span className="menu-item-title vt-group-picker-label">
								{t("recentFiles")}
							</span>
						</div>
						{spaces.map((space) => (
							<div
								key={space.id}
								data-space-id={space.id}
								data-movable="true"
								className={toClassName({
									"menu-item": true,
									"vt-group-picker-item": true,
									"is-selected": space.id === activeSpace,
								})}
								onClick={() => {
									activateSpace(app, space.id);
									setIsOpen(false);
								}}
							>
								<span
										className="vt-picker-drag-handle"
										aria-hidden="true"
										ref={(el) => {
											if (el && !el.hasChildNodes()) {
												setIcon(el, "grip-vertical");
											}
										}}
										onClick={(e) => e.stopPropagation()}
										onPointerDown={(e) => {
											const rowEl =
												e.currentTarget.closest(
													".vt-group-picker-item"
												) as HTMLElement | null;
											const menuEl = menuRef.current;
											if (!rowEl || !menuEl) return;
											startPointerArrange({
												event: e.nativeEvent,
												sourceId: space.id,
												sourceEl: rowEl,
												getTargets: () =>
													Array.from(
														menuEl.querySelectorAll<HTMLElement>(
															'.vt-group-picker-item[data-movable="true"]'
														)
													).map((el) => ({
														id:
															el.dataset.spaceId ||
															"",
														el,
														axis: "y" as const,
													})),
												onDrop: (
													sourceId,
													targetId,
													insertAfter
												) =>
													reorderSpaces(
														sourceId,
														targetId,
														insertAfter
													),
											});
										}}
									/>
								<span
									className="vt-group-picker-dot"
									style={{
										backgroundColor:
											space.color || "transparent",
									}}
								/>
								<span className="menu-item-title vt-group-picker-label">
									{space.title}
								</span>
							</div>
						))}
					</div>,
					portalTarget
				)}
		</div>
	);
};
