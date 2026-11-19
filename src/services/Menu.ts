import { Menu, MenuItem } from "obsidian";

export function createVTMenu(attribute: string) {
	const menu = new Menu();
	menu.isVTMenu = true;
	menu.VTMenuAttribute = attribute;
	menu.dom.classList.add("vt-menu");
	return menu;
}

// Vertical Tabs X: every item of the plugin's menus has an icon, as the
// items of Obsidian's own menus do.
const MENU_ICONS: Record<string, string> = {
	rename: "lucide-pencil",
	"set-color": "lucide-palette",
	"default-view": "lucide-rows-3",
	"column-view": "lucide-columns-3",
	"mission-control-view": "lucide-layout-grid",
	"bookmark-all": "lucide-bookmark",
	"bookmark-and-close-all": "lucide-bookmark-check",
	"close-all": "lucide-x",
	"copy-as-internal-link": "lucide-link",
	"copy-as-internal-links": "lucide-link",
	"copy-as-list": "lucide-list",
	"copy-as-embed": "lucide-file-symlink",
	"copy-as-embeds": "lucide-file-symlink",
	"insert-as-internal-link": "lucide-text-cursor-input",
	"insert-as-internal-links": "lucide-text-cursor-input",
	"insert-as-list": "lucide-list-plus",
	"insert-as-embed": "lucide-file-input",
	"insert-as-embeds": "lucide-file-input",
	"move-tab": "lucide-folder-input",
	"move-to-group": "lucide-folder",
	"new-group": "lucide-folder-plus",
	"new-group-with-name": "lucide-folder-pen",
	zoom: "lucide-zoom-in",
	"zoom-in": "lucide-zoom-in",
	"zoom-out": "lucide-zoom-out",
	"reset-zoom": "lucide-rotate-ccw",
};

/** Give the items of a menu, and of its submenus, the icon of their action. */
export function applyMenuIcons(menu: Menu) {
	for (const item of menu.items) {
		if (!(item instanceof MenuItem)) continue;
		const icon = item.VTMenuAction
			? MENU_ICONS[item.VTMenuAction]
			: undefined;
		if (icon) item.setIcon(icon);
		const submenu = (item as unknown as { submenu?: Menu }).submenu;
		if (submenu?.isVTMenu) applyMenuIcons(submenu);
	}
}
