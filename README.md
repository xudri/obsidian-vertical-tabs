# Vertical Tabs X *for Obsidian*

**A fork of [Vertical Tabs](https://github.com/oxdc/obsidian-vertical-tabs) by [oxdc](https://github.com/oxdc)**, rebuilt around Chrome-style tab groups, an All Tabs overview, a two-mode tab switcher, and a lighter, faster core. It installs as a separate plugin (`id: vertical-tabs-x`) next to the original; do not enable both at once, because they register the same kind of sidebar view.

- Based on Vertical Tabs **0.18.6** (MIT). All credit for the original design goes to oxdc.
- Current version: **1.9.12** · desktop, tablet, and phone · English and Indonesian interface (follows Obsidian's language).

---

## Contents

- [Features](#features)
  - [Groups and sub-groups](#groups-and-sub-groups)
  - [Sidebar](#sidebar)
  - [All Tabs overview](#all-tabs-overview)
  - [Quick tab switcher](#quick-tab-switcher)
  - [Recent files](#recent-files)
  - [Sync groups between devices](#sync-groups-between-devices)
  - [Mobile](#mobile)
  - [Startup and performance](#startup-and-performance)
  - [Kept from the original](#kept-from-the-original)
- [What changed from the original](#what-changed-from-the-original)
- [Installation](#installation)
- [Building from source](#building-from-source)
- [Credits and licence](#credits-and-licence)

---

## Features

### Groups and sub-groups

- **Independent top-level groups.** Only the open group is shown in the editor area; every other group stays out of the way until you open it. Switching groups is one click in the group dropdown.
- **Sub-groups.** Each pane (Obsidian tab group) of a group is a sub-group in the sidebar. A sub-group is shown **alone** or **as a split** beside the other split sub-groups (toggle on the sub-group header: *Turn on split / Turn off split*).
- **Splits stay where they belong.** A split made in any way (Obsidian's split commands, dragging a tab to a pane edge, the plugin's *Split right/down*) joins the sub-group of the pane it sits next to. Dragging a tab into the middle of another pane merges it there, and the emptied pane closes.
- **Chrome-style colours.** Every group gets a colour; sub-group headers are drawn as solid coloured pills with readable (contrast-checked) text, and a coloured bar runs down their tabs. *Change color* opens a picker with presets, a colour wheel, *Random*, and *No color*; a sub-group can override its group's colour.
- **Split dividers.** Inside a sub-group made of several split panes, a thin line in the sub-group colour marks where one pane's tabs end and the next begin.
- **Menus.** Group and sub-group menus offer rename, change colour, new sub-group, split right/down, move to its own group, move into another group, view modes, bookmark, copy links, and close. A tab's right-click menu has three parts: **File** (the file explorer's own menu, including other plugins' items such as Iconic's *Change icon*), **Tab** (Obsidian's tab menu), and **Vertical Tabs** (move, view, links, zoom).
- **Predictable closing.** Closing a sub-group or group always lands on the topmost remaining tab, so there is always a valid active tab.

### Sidebar

- **Group dropdown** at the top: colour dot and name of the open group, a menu of all groups (drag the grip to reorder), **+** for a new group, a grid button for **All Tabs**, and **⋮** for group options.
- **Drag to arrange** tabs and sub-groups by their grips; the order is the same in the dropdown, the sidebar, and All Tabs.
- **Toolbar:** auto-hide horizontal tabs, hide sidebar panels, sort tabs, Recent files, collapse/expand all, and (phones) allow workspace split. Toggled buttons use the theme's own active highlight.
- **Tab icons** are copied live from the horizontal tab headers, so icons from Obsidian and other plugins (Iconic and similar) appear in the sidebar too.
- Close and rename buttons are always visible; tab titles come from the open file, so tabs are never stuck as "Untitled".

### All Tabs overview

An overlay over the editor area that shows **every group, sub-group, and tab as cards with live previews** (rendered Markdown, images, and snapshots of other views).

- Opens from the grid button in the dropdown, a button in each note's tab header, the **Open All Tabs** command (default `Ctrl+Shift+Tab`), or the tab button on phones.
- **Navigation:** `↑ ↓ ← →` move between cards in two dimensions, `Tab`/`Shift+Tab` cycle, `Enter` or a click opens, `Esc` closes and returns to where you were.
- **Folding:** parent groups fold and unfold individually, and a **fold/unfold-all** button sits in the title bar. Folding mode is a setting: *Always fold inactive groups* (default), *Remember last fold*, or *Always open*.
- **Organise from the overview:** drag grips reorder groups, sub-groups, and cards; close buttons close a card, a sub-group, or a whole group without leaving All Tabs.
- **Looks like your theme:** the overlay takes the corner radius, shadow, border, background, and frame padding of the active theme's panes. The Obsidian logo animates gently beside the title (still when the system asks for reduced motion). The highlight of the selected card follows the theme accent, or a colour you pick with a colour wheel in the settings.
- **Phones:** two compact cards per row, the title bar covers the status bar, and the content stops above Obsidian's navigation bar.

### Quick tab switcher

Two commands, both re-bindable in *Settings → Hotkeys*:

- **Quick tab switcher** (`Ctrl+Tab`): hold to cycle tabs in most-recently-used order and release to switch; a quick tap (< 150 ms) jumps straight to the previous tab; `Shift+Tab` goes backwards.
- **Open All Tabs** (`Ctrl+Shift+Tab`): opens the overview and keeps it open.

### Recent files

A **Recent files** section at the top of the sidebar (toolbar button with the history icon) lists the five most recently opened files as plain shortcuts, drawn like the file explorer and folded by default. Nothing is loaded until you click one; it then opens in the current tab (Ctrl/Cmd-click or middle-click: a new tab).

### Sync groups between devices

Optional (*Settings → Device & system → Sync groups between devices*, off by default). Each device writes its groups, sub-groups, tabs, colours, order, and titles to `groups-sync.json` in the plugin folder, which your vault's own sync carries to your other devices. When Obsidian opens or returns to the foreground, it takes another device's groups if they are newer (the most recent change wins) and rebuilds the layout, keeping separate panes even on phones.

### Mobile

- The dropdown, toolbar, and lists are adapted to phone drawers (no covered labels, matching insets, room above the bottom toolbar).
- **The tab button opens All Tabs** (setting, on by default); with it off, Obsidian's own tab switcher shows only the open group's tabs.
- All Tabs stays open while the drawer is swiped and opens centred over the editor.
- Touch drag works on every grip (sidebar, dropdown, All Tabs).
- Split controls on sub-groups appear on phones only when *Allow workspace split* is on.

### Startup and performance

- **Groups work like saved workspaces.** When you open another group, the tabs of the one you left go back to unloaded; opening a group loads only the tabs on screen, and the rest load when clicked.
- **Opens like plain Obsidian.** Panes of groups you are not looking at are hidden while Obsidian rebuilds the layout, so the first frame shows only the open group, and the tabs of hidden groups stay unloaded until you open them. Fewer loaded views also make theme changes cheaper.
- **Clean startup snapshot.** Obsidian 1.15 paints a saved snapshot of the window while it loads; the plugin removes nested buttons from it (left by some toolbar plugins) so it does not collapse into squeezed columns, and it keeps the sidebar on Vertical Tabs instead of flipping to the file explorer.
- **Lighter code:** Preact instead of React and removed dead code (the bundle shrank from 433 KB in this fork's 1.7.0 to 296 KB).
- Tab and sub-group titles are stored in the vault's local storage instead of IndexedDB (migrated automatically; the old database is only read).

### Kept from the original

Per-tab zoom, tab navigation presets (Obsidian, Obsidian+, IDE, Explorer, Notebook, Prefer new tab, Custom), ephemeral (preview) tabs, tab deduplication, smart group-aware navigation, sorting strategies, scrollable and auto-hidden horizontal tabs, numbered `Ctrl/Cmd+1–9` tab jumping, column view, background mode, *Open folder in new group*, and *Disable on this device*.

---

## What changed from the original

**Added**

- Independent top-level groups with sub-groups, split marks, and the group dropdown (replacing the original's single tree of groups).
- Chrome-style group and sub-group colours with a colour picker and per-sub-group overrides.
- All Tabs overview (cards with previews, 2D arrow navigation, folding, fold/unfold all, drag to arrange, close buttons, theme-matched frame, configurable highlight colour, Obsidian logo).
- Two-mode quick tab switcher (MRU hold-and-release, and All Tabs).
- Recent files list in the sidebar (file shortcuts, nothing loaded until clicked).
- Groups that unload their tabs when you leave them.
- Split dividers and layout-aware placement of new splits.
- Sync groups between devices.
- Mobile: All Tabs as the tab switcher, an open-group-only tab switcher, touch drag, phone layout fixes.
- English and Indonesian interface.
- Tab menu built from Obsidian's own file and tab menus.

**Changed**

- The sidebar always uses the dropdown layout; the tree layout was removed.
- Settings were regrouped into seven sections and each is defined once for both the old and the Obsidian 1.13+ settings API.
- Closing a tab selects the topmost tab of its sub-group by default.
- Startup hides other groups' panes during layout restore and leaves their tabs unloaded.
- React replaced by Preact; titles moved from IndexedDB to local storage.

**Removed**

- Zen mode, the tab history browser, continuous view, the per-pane Mission Control grid (superseded by All Tabs), the update check, the beta programme / donation / roadmap links (a credit line to the original remains), the "Edit tabs" mobile mode (actions are always shown), and per-tab custom colours and icons (icons now mirror Obsidian's tab icons).

---

## Installation

Vertical Tabs X is not in the community plugin list. Install it manually or with BRAT:

- **Manual:** download `main.js`, `styles.css`, and `manifest.json` from the [latest release](../../releases/latest) into `<your vault>/.obsidian/plugins/vertical-tabs-x/`, then enable **Vertical Tabs X** in *Settings → Community plugins*.
- **BRAT:** add this repository in the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin.

Disable the original Vertical Tabs first if you use it.

## Building from source

```bash
npm install
npm run build:production
npm run test:spaces
```

The build writes `dist/main.js`, `dist/styles.css`, and `dist/manifest.json`.

## Credits and licence

- Original plugin: [Vertical Tabs](https://github.com/oxdc/obsidian-vertical-tabs) by oxdc, MIT licence.
- Vertical Tabs X changes by xudri, under the same [MIT licence](LICENSE).
- The Obsidian name and logo are trademarks of Dynalist Inc.; this project is not affiliated with or endorsed by Obsidian.
