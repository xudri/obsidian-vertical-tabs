import { Platform, setIcon } from "obsidian";
import {
	CSSProperties,
	forwardRef,
	MouseEvent,
	TouchEvent,
	ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import { CssClasses, toClassName } from "src/utils/CssClasses";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { IconButton } from "./IconButton";
import { mirrorIconInto, observeIcon } from "src/services/MirrorIcon";
import { Identifier } from "src/models/VTWorkspace";
import { ViewCueIndex } from "src/models/ViewState";
import { getGroupContrastColor } from "src/services/Customization";

interface NavigationTreeItemProps {
	id: Identifier | null;
	index?: ViewCueIndex;
	title: string | ReactNode;
	icon: string;
	webviewIcon?: string;
	isTab: boolean;
	isEphemeralTab?: boolean;
	isTabSlot?: boolean;
	isLinkedGroupBtn?: boolean;
	isGroupSlot?: boolean;
	isSingleGroup?: boolean;
	isLinkedGroup?: boolean;
	isActive?: boolean;
	isActiveGroup?: boolean;
	isRenaming?: boolean;
	isPinned?: boolean;
	isCollapsed?: boolean;
	isSidebar?: boolean;
	isHighlighted?: boolean;
	children?: ReactNode;
	toolbar?: ReactNode;
	onClick?: (event?: MouseEvent<HTMLDivElement>) => void;
	onTouchStart?: (event: TouchEvent<HTMLDivElement>) => void;
	onTouchMove?: (event: TouchEvent<HTMLDivElement>) => void;
	onTouchEnd?: (event: TouchEvent<HTMLDivElement>) => void;
	onAuxClick?: (event: MouseEvent<HTMLDivElement>) => void;
	onDoubleClick?: (event: MouseEvent<HTMLDivElement>) => void;
	onContextMenu?: (event: MouseEvent<HTMLDivElement>) => void;
	onMouseOver?: (event: MouseEvent<HTMLDivElement>) => void;
	dataType?: string;
	dataId?: string;
	selectedCount?: number;
	classNames?: Record<string, boolean>;
	color?: string;
	onIconRender?: (iconEl: HTMLElement) => void;
	iconRevision?: number;
	/** Vault path of the file (a tab) this item stands for. */
	dataPath?: string;
	/** Element whose icon is copied instead of drawing `icon`. */
	mirrorIcon?: () => HTMLElement | null | undefined;
}

export const NavigationTreeItem = forwardRef<
	HTMLDivElement,
	NavigationTreeItemProps
>((props, ref) => {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
		isOver,
	} = useSortable({
		id: props.id ?? "",
		data: { isTab: props.isTab && !props.isTabSlot },
		disabled: !props.id || props.isTabSlot || props.isGroupSlot,
	});

	const iconEl = useRef<HTMLDivElement>(null);
	const [height, setHeight] = useState(0);

	const itemElClasses: CssClasses = {
		"tree-item": true,
		"is-tab": props.isTab,
		"is-ephemeral-tab": props.isTab && props.isEphemeralTab,
		"is-group": !props.isTab,
		// Vertical Tabs X: the classes of the file explorer, so that themes,
		// snippets and other plugins style groups as folders and tabs as files
		"nav-folder": !props.isTab,
		"nav-file": props.isTab,
		"is-pinned": props.isPinned,
		"is-collapsed": props.isCollapsed,
		"is-sidebar": props.isSidebar,
		"is-being-dragged": isDragging,
		"vt-is-being-dragged-over": isOver,
		"is-tab-slot": props.isTabSlot,
		"is-linked-btn": props.isLinkedGroupBtn,
		"is-group-slot": props.isGroupSlot,
		"is-single-group": props.isSingleGroup,
		"is-active-group": props.isActiveGroup,
		"is-linked-group": props.isLinkedGroup,
		"is-slot": props.isTabSlot || props.isGroupSlot,
		"is-highlighted": props.isHighlighted,
		...props.classNames,
	};

	// A group with the default arrow folds like a folder
	const isCollapsible =
		!props.isTab && !props.isGroupSlot && props.icon === "right-triangle";
	const iconElClasses: CssClasses = {
		"tree-item-icon": true,
		"collapse-icon": isCollapsible,
		"is-collapsed": isCollapsible && props.isCollapsed,
	};
	const innerElClasses: CssClasses = {
		"tree-item-inner": true,
		"nav-folder-title-content": !props.isTab,
		"nav-file-title-content": props.isTab,
	};
	const childrenElClasses: CssClasses = {
		"tree-item-children": true,
		"nav-folder-children": !props.isTab,
	};

	const showGrip =
		!Platform.isMobile && !props.isTabSlot && !props.isGroupSlot && !!props.id;

	const selfElClasses: CssClasses = {
		"tree-item-self": true,
		"is-clickable": true,
		"nav-folder-title": !props.isTab,
		"mod-collapsible": isCollapsible,
		"nav-file-title": props.isTab,
		"is-active": props.isActive,
		"is-being-dragged": isDragging,
		"is-being-renamed": props.isRenaming,
		"has-vt-grip": showGrip,
	};

	useEffect(() => {
		if (iconEl && iconEl.current) {
			// Vertical Tabs X: copy the icon another plugin drew, and follow it
			const source = props.mirrorIcon?.();
			if (!props.webviewIcon && source) {
				const target = iconEl.current;
				const draw = () => {
					if (!mirrorIconInto(target, source))
						setIcon(target, props.icon);
				};
				draw();
				props.onIconRender?.(target);
				return observeIcon(source, draw);
			}
			if (props?.webviewIcon) {
				iconEl.current.replaceChildren(
					createEl("img", { attr: { src: props.webviewIcon } })
				);
			} else {
				setIcon(iconEl.current, props.icon);
			}
			props.onIconRender?.(iconEl.current);
		}
		return undefined;
	}, [props.icon, props?.webviewIcon, props.iconRevision]);

	useEffect(() => {
		if (props.children && props.children instanceof Array) {
			setHeight((props.children as Array<HTMLElement>).length * 20);
		}
	}, [props.isCollapsed]);

	const style = {
		minHeight: props.isCollapsed || isDragging ? 0 : height,
		transform: CSS.Transform.toString(transform),
		transition,
		"--vt-custom-color": props.color || undefined,
		"--vt-group-fg": getGroupContrastColor(props.color),
	} as CSSProperties;

	if (Platform.isMobile) {
		return (
			<div
				className={toClassName(itemElClasses)}
				data-type={props.dataType}
				data-id={props.dataId}
				data-selected-count={props.selectedCount}
				data-color={props.color || undefined}
				style={style}
				ref={ref}
			>
				<div
					className={toClassName(selfElClasses)}
					data-path={props.dataPath}
					onClick={props.onClick}
					onTouchStart={props.onTouchStart}
					onTouchMove={props.onTouchMove}
					onTouchEnd={props.onTouchEnd}
					onAuxClick={props.onAuxClick}
					onDoubleClick={props.onDoubleClick}
					onContextMenu={props.onContextMenu}
				>
					<div
						className={toClassName(iconElClasses)}
						ref={iconEl}
					></div>
					<div className={toClassName(innerElClasses)}>
						<div className="tree-item-inner-text">
							{props.title}
						</div>
					</div>
					<div
						className="tree-item-flair-outer"
						onClick={(e) => e.stopPropagation()}
					>
						{props.toolbar}
						<div
							className="drag-handle"
							ref={props.id ? setNodeRef : null}
							{...attributes}
							{...listeners}
						>
							<IconButton
								icon="grip-vertical"
								action="drag-handle"
							/>
						</div>
					</div>
				</div>
				{!props.isCollapsed && !isDragging && (
					<div className={toClassName(childrenElClasses)}>
						{props.children}
					</div>
				)}
			</div>
		);
	} else {
		return (
			<div
				className={toClassName(itemElClasses)}
				data-type={props.dataType}
				data-id={props.dataId}
				data-selected-count={props.selectedCount}
				data-color={props.color || undefined}
				style={style}
				ref={ref}
			>
				<div
					className={toClassName(selfElClasses)}
					data-path={props.dataPath}
					onClick={props.onClick}
					onAuxClick={props.onAuxClick}
					onDoubleClick={props.onDoubleClick}
					onContextMenu={props.onContextMenu}
					onMouseOver={props.onMouseOver}
					data-index={props.index}
					ref={props.id ? setNodeRef : null}
					{...attributes}
					{...listeners}
				>
					{showGrip && (
						<span
							className="vt-sidebar-grip"
							aria-hidden="true"
						>
							<IconButton
								icon="grip-vertical"
								action="drag-handle"
							/>
						</span>
					)}
					<div
						className={toClassName(iconElClasses)}
						ref={iconEl}
					></div>
					<div className={toClassName(innerElClasses)}>
						<div className="tree-item-inner-text">
							{props.title}
						</div>
					</div>
					<div
						className="tree-item-flair-outer"
						onClick={(e) => e.stopPropagation()}
					>
						{props.toolbar}
					</div>
				</div>
				{!props.isCollapsed && !isDragging && (
					<div className={toClassName(childrenElClasses)}>
						{props.children}
					</div>
				)}
			</div>
		);
	}
});
