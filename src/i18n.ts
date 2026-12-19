export type AppLocale = "en" | "id";

export function getLocale(): AppLocale {
	try {
		if (typeof window !== "undefined") {
			const lang = window.localStorage?.getItem?.("language");
			if (lang?.toLowerCase().startsWith("id")) return "id";
			const momentLocale = (
				window as unknown as {
					moment?: { locale?: () => string };
				}
			).moment?.locale?.();
			if (momentLocale?.toLowerCase().startsWith("id")) return "id";
		}
	} catch {
		// Fall back to English when localStorage is unavailable (e.g. unit tests)
	}
	return "en";
}

const EN = {
	// UI & menus
	recentFiles: "Recent files",
	noRecentFiles: "No recent files",
	subgroupOptions: "Sub-group options",
	groupOptions: "Group options",
	newGroup: "New group",
	splitDividerLabel: "Split: tabs below are in the next pane",
	group: "Group",
	rename: "Rename",
	changeColor: "Change color",
	showAsSplit: "Show as split",
	shownAsSplitTooltip: "Turn off split (show this sub-group alone)",
	shownAloneTooltip: "Turn on split (show beside other split sub-groups)",
	newSubGroup: "New sub-group",
	splitRight: "Split right",
	splitDown: "Split down",
	moveToOwnGroup: "Move to its own group",
	moveToGroup: "Move to group",
	newGroupWithName: "New group with name...",
	moveIntoGroup: "Move into group",
	separateSubGroups: "Separate sub-groups into groups",
	closeGroup: "Close group",
	groupView: "Group view",
	defaultView: "Default view",
	columnView: "Column view",
	missionControlView: "All Tabs",
	missionControlHint: "Arrows / Tab to navigate • Enter or click to open • Esc to close",
	newTab: "New tab",
	toggleTabTooltip: "Auto-hide horizontal tabs",
	toggleSidebarTooltip: "Hide sidebars",
	sortTabsTooltip: "Sort tabs",
	expandAllTooltip: "Expand all",
	collapseAllTooltip: "Collapse all",
	editTabsTooltip: "Edit tabs",
	enableWorkspaceSplitTooltip: "Enable workspace split",
	disableWorkspaceSplitTooltip: "Disable workspace split",
	disableSort: "Disable sorting",

	// Sort menu options
	sortNone: "Disable",
	sortTitleAZ: "Title name (A to Z)",
	sortTitleZA: "Title name (Z to A)",
	sortPinnedTop: "Pinned at top/left",
	sortPinnedBottom: "Pinned at bottom/right",
	sortRecentTop: "Recent on top/left",
	sortRecentBottom: "Recent on bottom/right",
	sortOldestTop: "Oldest on top/left",
	sortOldestBottom: "Oldest on bottom/right",

	// Tab closing options
	closeBehaviorTop: "Topmost tab in sub-group (recommended)",
	closeBehaviorLeft: "Previous tab (above / left)",
	closeBehaviorRight: "Next tab (below / right)",
	closeBehaviorRecent: "Most recently active tab",

	// New tab button placement options
	newTabNone: "Hidden",
	newTabToolbar: "Sub-group header (+)",
	newTabSlot: "Bottom of each sub-group",
	newTabBoth: "Both header and bottom",

	// Linked folder sort options
	lfFileNameAZ: "File name A to Z",
	lfFileNameZA: "File name Z to A",
	lfExtAZ: "Extension A to Z",
	lfExtZA: "Extension Z to A",
	lfCreatedOldest: "Created time oldest first",
	lfCreatedNewest: "Created time newest first",
	lfModifiedOldest: "Modified time oldest first",
	lfModifiedNewest: "Modified time newest first",
	lfSizeSmallest: "File size smallest first",
	lfSizeLargest: "File size largest first",

	// Navigation strategy presets & descriptions
	navObsidianPlus: "Obsidian+",
	navObsidian: "Obsidian",
	navIDE: "IDE",
	navExplorer: "Explorer",
	navNotebook: "Notebook",
	navPreferNewTab: "Prefer new tab",
	navCustom: "Custom",
	navCopyPreset: "-- Choose a preset --",
	navDescObsidianPlus:
		"Improves Obsidian's default behavior so links stay inside the right sub-group and pane.",
	navDescObsidian:
		"Uses Obsidian's built-in tab navigation rules with no extra routing.",
	navDescIDE:
		"VSCode-style: opens clicked notes in a reusable preview tab and avoids duplicate tabs.",
	navDescExplorer:
		"Uses temporary preview tabs that replace each other until you edit or double-click them.",
	navDescNotebook:
		"Always opens notes in a new tab unless that exact note is already open.",
	navDescPreferNewTab:
		"Every clicked note opens in a brand-new tab instead of replacing the current tab.",

	// Settings headings
	headingAppearanceBehavior: "Sidebar appearance & behavior",
	headingHorizontalTabs: "Top tab bar (horizontal tabs)",
	headingKeyboardSwitcher: "Keyboard shortcuts & quick switcher",
	headingNavigation: "Link & note opening behavior",
	headingLinkedFolder: "Folder as group",
	headingGroupView: "Groups & All Tabs",
	headingDeviceSystem: "Device & system",

	// Settings names & concise descriptions
	hideSidebarsName: "Hide sidebar panels",
	hideSidebarsDesc:
		"Hides left and right sidebar panels from the Vertical Tabs list so only your note groups appear.",
	trimTabNamesName: "Single-line tab names",
	trimTabNamesDesc:
		"Shortens long note titles with '...' instead of wrapping onto multiple lines.",
	autoUncollapseGroupName: "Auto-expand active sub-group",
	autoUncollapseGroupDesc:
		"Automatically expands a collapsed sub-group when you switch to one of its tabs.",
	tabClosingBehaviorName: "After closing active tab",
	tabClosingBehaviorDesc:
		"Which tab is selected automatically after you close the current tab (falls back to the topmost group/tab if the sub-group becomes empty).",
	newTabButtonPlacementName: "New tab button location",
	newTabButtonPlacementDesc:
		"Where to place the '+' button for opening a blank tab inside a sub-group.",
	newNoteButtonPlacementName: "New note button location",
	newNoteButtonPlacementDesc:
		"Where to place the '+' button for creating a new note inside a sub-group.",
	showMoreButtonsName: "Show quick-toggle icons in toolbar",
	showMoreButtonsDesc:
		"Displays quick toggle buttons in the top toolbar to hide horizontal tabs and sidebars.",
	enableTabZoomName: "Per-tab zoom level",
	enableTabZoomDesc:
		"Lets each tab remember its own zoom level independently via right-click -> Zoom.",
	mobileActionPrefName: "Mobile toolbar buttons",
	mobileActionPrefEditingDesc:
		"Tap the Edit icon in the toolbar to show tab close and action buttons.",
	mobileActionPrefAllDesc:
		"Always show close and action buttons directly on each tab row.",
	mobileShowAll: "Show all buttons",
	mobileTabEditing: "Enable tab editing mode",

	showActiveTabsName: "Show only the active tab in top bar",
	showActiveTabsDesc:
		"Hides inactive tabs from Obsidian's native horizontal tab bar to keep the editor header clean.",
	autoHideHorizontalTabsName: "Auto-hide native horizontal tabs",
	autoHideHorizontalTabsDesc:
		"Automatically hides Obsidian's horizontal tab bar while Vertical Tabs X is open and visible.",
	tabSortingName: "Automatic tab sort order",
	tabSortingDesc:
		"Automatically keeps tabs sorted inside every sub-group by title, pinned status, or recent use.",
	scrollableTabsName: "Scrollable horizontal tab bar",
	scrollableTabsDesc:
		"Scrolls the top horizontal tab bar sideways instead of shrinking tab widths too small.",
	autoCenterActiveTabName: "Center active tab when scrolling",
	autoCenterActiveTabDesc:
		"Smoothly centers the active horizontal tab whenever it goes out of view.",
	scrollableTabsMinWidthName: "Minimum horizontal tab width",
	scrollableTabsMinWidthDesc:
		"Minimum width (in pixels) for each tab before horizontal scrolling kicks in.",

	mobileAllTabsSwitcherName: "Use All Tabs as the mobile tab switcher",
	mobileAllTabsSwitcherDesc:
		"The tab button in the bottom bar opens All Tabs instead of Obsidian's tab switcher. Long-press still opens Obsidian's tab menu.",
	quickTabSwitcherName: "Quick switcher (Ctrl+Tab)",
	quickTabSwitcherDesc:
		"Two-mode tab switcher: hold Ctrl+Tab to cycle recently used (MRU) tabs and release to switch (quick tap <150ms switches immediately), or press Ctrl+Shift+Tab to open All Tabs with 2D spatial arrow navigation. Customize hotkeys in Obsidian Settings -> Hotkeys.",
	cmdQuickSwitcherTabs: "Quick tab switcher",
	cmdMissionControlOverview: "Open All Tabs",
	enhancedKeyboardTabSwitchName: "Numbered tab jump cues (Ctrl/Cmd + 1–9)",
	enhancedKeyboardTabSwitchDesc:
		"Hold Ctrl/Cmd to display 1–9 number badges on tabs so you can jump directly to any tab in the active sub-group.",

	navigationStrategyName: "Tab navigation preset",
	navigationStrategyDesc:
		"Controls whether clicking a note replaces the current tab, opens a new tab, or jumps to an already-open tab.",
	explanationName: "What this preset does",
	customizeBtn: "Customize",
	copyPresetName: "Load settings from preset",
	alwaysOpenInNewTabName: "Always open notes in a new tab",
	alwaysOpenInNewTabDesc:
		"Opens every clicked note or link in a fresh tab instead of reusing the current tab.",
	smartNavigationName: "Smart group-aware navigation",
	smartNavigationDesc:
		"Stops sidebar clicks from overwriting tabs in the wrong sub-group or split pane.",
	ephemeralTabsName: "Preview (ephemeral) tabs",
	ephemeralTabsDesc:
		"Clicking a file reuses a single temporary preview tab until you edit it or double-click it.",
	autoCloseEphemeralTabsName: "Auto-close unused preview tabs",
	autoCloseEphemeralTabsDesc:
		"Automatically closes temporary preview tabs when you leave them to keep your list tidy.",
	deduplicateTabsName: "Prevent duplicate tabs",
	deduplicateTabsDesc:
		"Jumps to an already-open tab instead of opening the same file twice.",
	deduplicateSameGroupTabsName: "Only within same sub-group",
	deduplicateSameGroupTabsDesc:
		"Allows the same file in different sub-groups, preventing duplicates only in the same sub-group.",
	deduplicateSidebarTabsName: "Include sidebar tabs",
	deduplicateSidebarTabsDesc:
		"Also checks left and right sidebar panels when preventing duplicate tabs.",
	deduplicatePopupTabsName: "Include pop-out windows",
	deduplicatePopupTabsDesc:
		"Also checks separate pop-out Obsidian windows when preventing duplicate tabs.",

	linkedFolderSortName: "Folder file sort order",
	linkedFolderSortDesc:
		"Order used when loading notes from a folder via 'Open folder in new group'.",
	linkedFolderLimitName: "Files loaded per batch",
	linkedFolderLimitDesc:
		"Number of notes opened at a time when opening a folder as a tab group.",

	columnViewMinWidthName: "Column view minimum width",
	columnViewMinWidthDesc:
		"Minimum width (in pixels) for each side-by-side column in Column view.",
	showMissionControlToggleName: "Show All Tabs button in note header",
	showMissionControlToggleDesc:
		"Adds a grid button to each note's top header bar that opens All Tabs.",
	allTabsGroupFoldModeName: "All tabs group folding",
	allTabsGroupFoldModeDesc:
		"Controls how parent groups fold and expand in All Tabs.",
	allTabsGroupFoldAuto: "Always fold inactive groups (Default)",
	allTabsGroupFoldRemember: "Remember last fold",
	allTabsGroupFoldOpen: "Always open",
	allTabsHighlightName: "All Tabs highlight colour",
	allTabsHighlightDesc:
		"Outline colour of the selected card and group in All Tabs. Reset to follow your theme's accent colour.",
	allTabsHighlightReset: "Use theme accent colour",

	disableOnThisDeviceName: "Disable on this device only",
	disableOnThisDeviceDesc:
		"Turns off Vertical Tabs X only on this computer/device without syncing to your other devices.",
	syncGroupsName: "Sync groups between devices",
	syncGroupsDesc:
		"Shares groups, sub-groups, tabs, colours, order, and titles with your other devices through the vault (file groups-sync.json in the plugin folder). When Obsidian opens or comes back to the foreground, newer groups from another device replace this device's; the most recent change wins.",
	backgroundModeName: "Background mode (hide sidebar UI)",
	backgroundModeDesc:
		"Runs navigation, deduplication, and switching rules in the background without showing the Vertical Tabs sidebar.",
	resetToDefaultTooltip: "Reset to default",

	// Banners & Notices
	warningPrefix: "Warning: ",
	bgBannerPrefix: "Background mode is enabled. To see Vertical Tabs X, ",
	bgBannerAction: "disable",
	bgBannerSuffix: " it first.",
	disabledBannerPrefix:
		"Vertical Tabs X is disabled on this device. To use its features, ",
	disabledBannerAction: "enable",
	disabledBannerSuffix: " it first.",
	noticeDisabled:
		"Vertical Tabs X has been disabled on this device. Reload Obsidian for full effect.",
	noticeBgEnabled:
		"Background mode updated. Reload Obsidian if the sidebar layout needs resetting.",
	noticeSettingsCopied: "Plugin settings copied to clipboard",

	// Credits & Debug
	creditsPrefix: "Vertical Tabs X is a fork of ",
	creditsAuthor: "Vertical Tabs by oxdc",
	creditsSuffix: ".",
	showDebugTools: "Show debugging tools",
	hideDebugTools: "Hide debugging tools",
	copyPluginSettings: "Copy plugin settings",
	showDebugInfo: "Show debug info",
	openDevConsole: "Open dev console",
	openSandboxVault: "Open sandbox vault",
	reloadObsidian: "Reload Obsidian without saving",
	resetDataSettings: "Reset data and settings",
	confirmCountdown: "Click again to confirm ({s}s)",
};

const ID: Record<keyof typeof EN, string> = {
	// UI & menus
	recentFiles: "File terbaru",
	noRecentFiles: "Tidak ada file terbaru",
	subgroupOptions: "Opsi sub-grup",
	groupOptions: "Opsi grup",
	newGroup: "Grup baru",
	splitDividerLabel: "Split: tab di bawah ada di panel berikutnya",
	group: "Grup",
	rename: "Ubah nama",
	changeColor: "Ubah warna",
	showAsSplit: "Tampilkan sebagai split",
	shownAsSplitTooltip: "Matikan split (tampilkan sub-grup ini sendiri)",
	shownAloneTooltip: "Nyalakan split (tampilkan di samping sub-grup split lain)",
	newSubGroup: "Sub-grup baru",
	splitRight: "Bagi ke kanan",
	splitDown: "Bagi ke bawah",
	moveToOwnGroup: "Pindahkan ke grup sendiri",
	moveToGroup: "Pindahkan ke grup",
	newGroupWithName: "Grup baru dengan nama...",
	moveIntoGroup: "Pindahkan ke grup",
	separateSubGroups: "Pisahkan sub-grup menjadi grup",
	closeGroup: "Tutup grup",
	groupView: "Tampilan grup",
	defaultView: "Tampilan default",
	columnView: "Tampilan kolom",
	missionControlView: "Semua Tab",
	missionControlHint: "Panah / Tab untuk memilih • Enter atau klik untuk buka • Esc untuk tutup",
	newTab: "Tab baru",
	toggleTabTooltip: "Sembunyikan tab horizontal otomatis",
	toggleSidebarTooltip: "Sembunyikan sidebar",
	sortTabsTooltip: "Urutkan tab",
	expandAllTooltip: "Bentangkan semua",
	collapseAllTooltip: "Ciutkan semua",
	editTabsTooltip: "Edit tab",
	enableWorkspaceSplitTooltip: "Aktifkan split workspace",
	disableWorkspaceSplitTooltip: "Nonaktifkan split workspace",
	disableSort: "Matikan pengurutan",

	// Sort menu options
	sortNone: "Nonaktif",
	sortTitleAZ: "Judul (A ke Z)",
	sortTitleZA: "Judul (Z ke A)",
	sortPinnedTop: "Disematkan di atas/kiri",
	sortPinnedBottom: "Disematkan di bawah/kanan",
	sortRecentTop: "Terbaru di atas/kiri",
	sortRecentBottom: "Terbaru di bawah/kanan",
	sortOldestTop: "Terlama di atas/kiri",
	sortOldestBottom: "Terlama di bawah/kanan",

	// Tab closing options
	closeBehaviorTop: "Tab paling atas di sub-grup (disarankan)",
	closeBehaviorLeft: "Tab sebelumnya (atas / kiri)",
	closeBehaviorRight: "Tab berikutnya (bawah / kanan)",
	closeBehaviorRecent: "Tab yang terakhir aktif",

	// New tab button placement options
	newTabNone: "Tersembunyi",
	newTabToolbar: "Header sub-grup (+)",
	newTabSlot: "Bagian bawah setiap sub-grup",
	newTabBoth: "Header dan bagian bawah",

	// Linked folder sort options
	lfFileNameAZ: "Nama file A ke Z",
	lfFileNameZA: "Nama file Z ke A",
	lfExtAZ: "Ekstensi A ke Z",
	lfExtZA: "Ekstensi Z ke A",
	lfCreatedOldest: "Waktu dibuat terlama dulu",
	lfCreatedNewest: "Waktu dibuat terbaru dulu",
	lfModifiedOldest: "Waktu diubah terlama dulu",
	lfModifiedNewest: "Waktu diubah terbaru dulu",
	lfSizeSmallest: "Ukuran file terkecil dulu",
	lfSizeLargest: "Ukuran file terbesar dulu",

	// Navigation strategy presets & descriptions
	navObsidianPlus: "Obsidian+",
	navObsidian: "Obsidian",
	navIDE: "IDE",
	navExplorer: "Explorer",
	navNotebook: "Notebook",
	navPreferNewTab: "Selalu tab baru",
	navCustom: "Kustom",
	navCopyPreset: "-- Pilih preset --",
	navDescObsidianPlus:
		"Menyempurnakan navigasi bawaan Obsidian agar link terbuka di sub-grup dan panel yang tepat.",
	navDescObsidian:
		"Menggunakan aturan navigasi tab bawaan Obsidian tanpa pengarahan tambahan.",
	navDescIDE:
		"Gaya VSCode: membuka catatan yang diklik di tab pratinjau sementara dan mencegah tab ganda.",
	navDescExplorer:
		"Menggunakan tab pratinjau sementara yang saling menggantikan sampai Anda mengedit atau klik dua kali.",
	navDescNotebook:
		"Selalu membuka catatan di tab baru, kecuali jika catatan itu sudah terbuka di tab lain.",
	navDescPreferNewTab:
		"Setiap catatan yang diklik selalu dibuka di tab baru tanpa menimpa tab saat ini.",

	// Settings headings
	headingAppearanceBehavior: "Tampilan & perilaku sidebar",
	headingHorizontalTabs: "Bar tab atas (tab horizontal)",
	headingKeyboardSwitcher: "Pintasan keyboard & pengalih cepat",
	headingNavigation: "Perilaku buka link & catatan",
	headingLinkedFolder: "Folder sebagai grup",
	headingGroupView: "Grup & Semua Tab",
	headingDeviceSystem: "Perangkat & sistem",

	// Settings names & concise descriptions
	hideSidebarsName: "Sembunyikan panel sidebar",
	hideSidebarsDesc:
		"Menyembunyikan panel sidebar kiri dan kanan dari daftar Vertical Tabs agar hanya grup catatan yang tampil.",
	trimTabNamesName: "Nama tab satu baris",
	trimTabNamesDesc:
		"Memotong judul catatan panjang dengan '...' agar tetap rapi dalam satu baris.",
	autoUncollapseGroupName: "Buka sub-grup aktif otomatis",
	autoUncollapseGroupDesc:
		"Membuka sub-grup yang diciutkan secara otomatis saat Anda berpindah ke salah satu tab di dalamnya.",
	tabClosingBehaviorName: "Setelah menutup tab aktif",
	tabClosingBehaviorDesc:
		"Menentukan tab mana yang dipilih otomatis setelah menutup tab saat ini (pindah ke grup/tab paling atas jika sub-grup kosong).",
	newTabButtonPlacementName: "Lokasi tombol tab baru",
	newTabButtonPlacementDesc:
		"Menentukan letak tombol '+' untuk membuka tab kosong di dalam sub-grup.",
	newNoteButtonPlacementName: "Lokasi tombol catatan baru",
	newNoteButtonPlacementDesc:
		"Menentukan letak tombol '+' untuk membuat catatan baru di dalam sub-grup.",
	showMoreButtonsName: "Tampilkan ikon pintasan cepat di toolbar",
	showMoreButtonsDesc:
		"Menampilkan tombol cepat di toolbar atas untuk menyembunyikan tab horizontal dan sidebar.",
	enableTabZoomName: "Zoom per tab",
	enableTabZoomDesc:
		"Mengizinkan setiap tab menyimpan tingkat zoom tersendiri melalui klik kanan -> Zoom.",
	mobileActionPrefName: "Tombol toolbar seluler",
	mobileActionPrefEditingDesc:
		"Ketuk ikon Edit di toolbar untuk menampilkan tombol tutup dan aksi tab.",
	mobileActionPrefAllDesc:
		"Selalu tampilkan tombol tutup dan aksi langsung di setiap baris tab.",
	mobileShowAll: "Tampilkan semua tombol",
	mobileTabEditing: "Aktifkan mode edit tab",

	showActiveTabsName: "Tampilkan tab aktif saja di bar atas",
	showActiveTabsDesc:
		"Menyembunyikan tab tidak aktif dari bar tab horizontal bawaan Obsidian agar tampilan editor bersih.",
	autoHideHorizontalTabsName: "Sembunyikan tab horizontal otomatis",
	autoHideHorizontalTabsDesc:
		"Menyembunyikan bar tab horizontal bawaan Obsidian secara otomatis saat Vertical Tabs X terbuka dan terlihat.",
	tabSortingName: "Urutan tab otomatis",
	tabSortingDesc:
		"Menjaga urutan tab di setiap sub-grup secara otomatis berdasarkan judul, pin, atau waktu akses.",
	scrollableTabsName: "Bar tab horizontal bisa digulir",
	scrollableTabsDesc:
		"Menggulir bar tab horizontal ke samping saat tab terlalu banyak alih-alih mengecilkan ukurannya.",
	autoCenterActiveTabName: "Pusatkan tab aktif saat digulir",
	autoCenterActiveTabDesc:
		"Menggulir tab aktif ke tengah secara halus setiap kali keluar dari area pandang.",
	scrollableTabsMinWidthName: "Lebar minimum tab horizontal",
	scrollableTabsMinWidthDesc:
		"Lebar minimum (dalam piksel) setiap tab sebelum pengguliran horizontal aktif.",

	mobileAllTabsSwitcherName: "Pakai Semua Tab sebagai pengalih tab di ponsel",
	mobileAllTabsSwitcherDesc:
		"Tombol tab di bilah bawah membuka Semua Tab alih-alih pengalih tab Obsidian. Tekan lama tetap membuka menu tab Obsidian.",
	quickTabSwitcherName: "Pengalih cepat (Ctrl+Tab)",
	quickTabSwitcherDesc:
		"Pengalih tab dua mode: tahan Ctrl+Tab untuk berpindah tab terakhir (MRU) dan lepaskan untuk beralih (ketuk singkat <150md langsung pindah), atau tekan Ctrl+Shift+Tab untuk membuka Semua Tab dengan navigasi panah 2D. Atur pintasan di Pengaturan Obsidian -> Pintasan.",
	cmdQuickSwitcherTabs: "Pengalih tab cepat",
	cmdMissionControlOverview: "Buka Semua Tab",
	enhancedKeyboardTabSwitchName: "Penanda angka tab (Ctrl/Cmd + 1–9)",
	enhancedKeyboardTabSwitchDesc:
		"Tahan Ctrl/Cmd untuk menampilkan angka 1–9 pada tab agar Anda bisa langsung melompat ke tab tertentu di sub-grup aktif.",

	navigationStrategyName: "Preset navigasi tab",
	navigationStrategyDesc:
		"Mengatur apakah mengklik catatan akan menimpa tab saat ini, membuka tab baru, atau pindah ke tab yang sudah terbuka.",
	explanationName: "Penjelasan preset",
	customizeBtn: "Sesuaikan",
	copyPresetName: "Salin pengaturan dari preset",
	alwaysOpenInNewTabName: "Selalu buka catatan di tab baru",
	alwaysOpenInNewTabDesc:
		"Membuka setiap catatan atau link yang diklik di tab baru tanpa mengganti tab saat ini.",
	smartNavigationName: "Navigasi pintar sesuai grup",
	smartNavigationDesc:
		"Mencegah klik di sidebar mengganti tab di sub-grup atau split yang salah.",
	ephemeralTabsName: "Tab pratinjau sementara (ephemeral)",
	ephemeralTabsDesc:
		"Mengklik file akan memakai ulang satu tab pratinjau sementara hingga Anda mengedit atau mengklik dua kali.",
	autoCloseEphemeralTabsName: "Tutup tab pratinjau tak terpakai otomatis",
	autoCloseEphemeralTabsDesc:
		"Menutup tab pratinjau sementara secara otomatis saat Anda meninggalkannya.",
	deduplicateTabsName: "Cegah tab ganda",
	deduplicateTabsDesc:
		"Berpindah ke tab yang sudah terbuka alih-alih membuka file yang sama dua kali.",
	deduplicateSameGroupTabsName: "Hanya dalam sub-grup yang sama",
	deduplicateSameGroupTabsDesc:
		"Mengizinkan file yang sama di sub-grup berbeda, hanya mencegah duplikat di sub-grup yang sama.",
	deduplicateSidebarTabsName: "Sertakan tab sidebar",
	deduplicateSidebarTabsDesc:
		"Juga memeriksa panel sidebar kiri dan kanan saat mencegah tab ganda.",
	deduplicatePopupTabsName: "Sertakan jendela pop-out",
	deduplicatePopupTabsDesc:
		"Juga memeriksa jendela Obsidian pop-out yang terpisah saat mencegah tab ganda.",

	linkedFolderSortName: "Urutan file folder",
	linkedFolderSortDesc:
		"Urutan saat membuka isi folder melalui menu 'Open folder in new group'.",
	linkedFolderLimitName: "Jumlah file per muatan",
	linkedFolderLimitDesc:
		"Jumlah catatan yang dimuat sekaligus saat membuka folder sebagai grup tab.",

	columnViewMinWidthName: "Lebar minimum tampilan kolom",
	columnViewMinWidthDesc:
		"Lebar minimum (dalam piksel) untuk tiap kolom berdampingan di tampilan kolom.",
	showMissionControlToggleName: "Tampilkan tombol Semua Tab di header catatan",
	showMissionControlToggleDesc:
		"Menambahkan tombol kisi di header atas catatan untuk membuka Semua Tab.",
	allTabsGroupFoldModeName: "Pelipatan grup di Semua Tab",
	allTabsGroupFoldModeDesc:
		"Mengatur cara grup induk dilipat dan dibuka di Semua Tab.",
	allTabsGroupFoldAuto: "Selalu lipat grup tidak aktif (Default)",
	allTabsGroupFoldRemember: "Ingat lipatan terakhir",
	allTabsGroupFoldOpen: "Selalu buka semua",
	allTabsHighlightName: "Warna sorotan Semua Tab",
	allTabsHighlightDesc:
		"Warna garis tepi kartu dan grup yang dipilih di Semua Tab. Atur ulang untuk mengikuti warna aksen tema.",
	allTabsHighlightReset: "Pakai warna aksen tema",

	disableOnThisDeviceName: "Nonaktifkan di perangkat ini saja",
	disableOnThisDeviceDesc:
		"Mematikan Vertical Tabs X hanya di perangkat ini tanpa memengaruhi perangkat lain lewat sinkronisasi.",
	syncGroupsName: "Sinkronkan grup antar perangkat",
	syncGroupsDesc:
		"Berbagi grup, sub-grup, tab, warna, urutan, dan judul dengan perangkat lain lewat vault (berkas groups-sync.json di folder plugin). Saat Obsidian dibuka atau kembali ke depan, grup yang lebih baru dari perangkat lain menggantikan grup di perangkat ini; perubahan terakhir yang berlaku.",
	backgroundModeName: "Mode latar belakang (sembunyikan UI sidebar)",
	backgroundModeDesc:
		"Menjalankan aturan navigasi, anti-duplikat, dan pengalih tab di latar belakang tanpa menampilkan sidebar Vertical Tabs.",
	resetToDefaultTooltip: "Kembalikan ke default",

	// Banners & Notices
	warningPrefix: "Peringatan: ",
	bgBannerPrefix:
		"Mode latar belakang aktif. Untuk melihat Vertical Tabs X, ",
	bgBannerAction: "nonaktifkan",
	bgBannerSuffix: " terlebih dahulu.",
	disabledBannerPrefix:
		"Vertical Tabs X dinonaktifkan di perangkat ini. Untuk menggunakan fiturnya, ",
	disabledBannerAction: "aktifkan",
	disabledBannerSuffix: " terlebih dahulu.",
	noticeDisabled:
		"Vertical Tabs X telah dinonaktifkan di perangkat ini. Muat ulang Obsidian agar perubahan berlaku.",
	noticeBgEnabled:
		"Mode latar belakang diperbarui. Muat ulang Obsidian jika tata letak perlu disetel ulang.",
	noticeSettingsCopied: "Pengaturan plugin disalin ke papan klip",

	// Credits & Debug
	creditsPrefix: "Vertical Tabs X merupakan fork dari ",
	creditsAuthor: "Vertical Tabs oleh oxdc",
	creditsSuffix: ".",
	showDebugTools: "Tampilkan alat debug",
	hideDebugTools: "Sembunyikan alat debug",
	copyPluginSettings: "Salin pengaturan plugin",
	showDebugInfo: "Tampilkan info debug",
	openDevConsole: "Buka konsol pengembang",
	openSandboxVault: "Buka vault sandbox",
	reloadObsidian: "Muat ulang Obsidian tanpa menyimpan",
	resetDataSettings: "Reset data dan pengaturan",
	confirmCountdown: "Klik lagi untuk konfirmasi ({s}d)",
};

export type I18nKey = keyof typeof EN;

export function t(key: I18nKey): string {
	return getLocale() === "id" ? ID[key] : EN[key];
}

export function getTabClosingBehaviorOptions(): Record<string, string> {
	return {
		"active-top": t("closeBehaviorTop"),
		"active-left": t("closeBehaviorLeft"),
		"active-right": t("closeBehaviorRight"),
		"active-recent": t("closeBehaviorRecent"),
	};
}

export function getNewTabButtonPlacementOptions(): Record<string, string> {
	return {
		none: t("newTabNone"),
		"group-toolbar": t("newTabToolbar"),
		"tab-slot": t("newTabSlot"),
		both: t("newTabBoth"),
	};
}

export function getTabNavigationPresetOptions(): Record<string, string> {
	return {
		"obsidian-plus": t("navObsidianPlus"),
		obsidian: t("navObsidian"),
		ide: t("navIDE"),
		explorer: t("navExplorer"),
		notebook: t("navNotebook"),
		"prefer-new-tab": t("navPreferNewTab"),
	};
}

export function getTabNavigationStrategyOptions(): Record<string, string> {
	return {
		...getTabNavigationPresetOptions(),
		custom: t("navCustom"),
	};
}

export function getTabNavigationCopyOptions(): Record<string, string> {
	return {
		"--copy--": t("navCopyPreset"),
		...getTabNavigationPresetOptions(),
	};
}

export function getTabNavigationStrategyDescriptions(): Record<string, string> {
	return {
		"obsidian-plus": t("navDescObsidianPlus"),
		obsidian: t("navDescObsidian"),
		ide: t("navDescIDE"),
		explorer: t("navDescExplorer"),
		notebook: t("navDescNotebook"),
		"prefer-new-tab": t("navDescPreferNewTab"),
	};
}

export function getSortStrategyOptions(): Record<string, string> {
	return {
		none: t("sortNone"),
		titleAToZ: t("sortTitleAZ"),
		titleZToA: t("sortTitleZA"),
		pinnedAtTop: t("sortPinnedTop"),
		pinnedAtBottom: t("sortPinnedBottom"),
		recentOnTop: t("sortRecentTop"),
		recentOnBottom: t("sortRecentBottom"),
		oldestOnTop: t("sortOldestTop"),
		oldestOnBottom: t("sortOldestBottom"),
	};
}

export function getLinkedFolderSortStrategyOptions(): Record<string, string> {
	return {
		fileNameAToZ: t("lfFileNameAZ"),
		fileNameZToA: t("lfFileNameZA"),
		extensionAToZ: t("lfExtAZ"),
		extensionZToA: t("lfExtZA"),
		createdTimeOldestFirst: t("lfCreatedOldest"),
		createdTimeNewestFirst: t("lfCreatedNewest"),
		modifiedTimeOldestFirst: t("lfModifiedOldest"),
		modifiedTimeNewestFirst: t("lfModifiedNewest"),
		fileSizeSmallestFirst: t("lfSizeSmallest"),
		fileSizeLargestFirst: t("lfSizeLargest"),
	};
}
