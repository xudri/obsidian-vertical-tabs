import { debounce, Notice, normalizePath, Platform } from "obsidian";
import ObsidianVerticalTabs from "src/main";
import { STORAGE_KEYS } from "src/constants/StorageKeys";
import { t } from "src/i18n";
import { useSettings } from "src/models/PluginContext";
import { localStorageService } from "src/stores/LocalStorageService";
import {
	getPersistedSpaces,
	PersistedSpaces,
	reconcileSpaces,
	replacePersistedSpaces,
	setSpaceSyncSuspended,
	spaceStore,
} from "src/stores/SpaceStore";
import { tabCacheStore } from "src/stores/TabCacheStore";
import { metadataService } from "src/stores/TabMetadataService";
import { autoRefresh } from "./Refresh";
import { closeLegacyRecentFilesGroup } from "./SpaceActions";
import {
	disableUniversalCanSplit,
	enableUniversalCanSplit,
} from "./PlatformCanSplit";
import {
	contentOf,
	parsePayload,
	shouldApplyRemote,
	SyncBody,
	SyncPayload,
	SYNC_FILE,
} from "./GroupSyncCore";

// Vertical Tabs X: share groups between devices through the vault. Each
// device writes its groups (editor-area layout, groups, colours, order,
// titles) to groups-sync.json in the plugin folder, which the vault's own
// sync carries to the other devices. On startup and when Obsidian comes back
// to the foreground, a device rebuilds its groups from that file if another
// device saved something newer. The most recent change wins.

const DEVICE_KEY = "vertical-tabs-x:device-id";
const APPLIED_KEY = "vertical-tabs-x:sync-applied-at";
const EXPORTED_KEY = "vertical-tabs-x:sync-exported-at";
const EXPORT_DELAY_MS = 3000;
const CHECK_THROTTLE_MS = 3000;

export function registerGroupSync(plugin: ObsidianVerticalTabs): {
	start: () => Promise<void>;
} {
	const app = plugin.app;
	const path = normalizePath(`${plugin.manifest.dir ?? ""}/${SYNC_FILE}`);
	const enabled = () => !!useSettings.getState().syncGroupsAcrossDevices;

	const readNumber = (key: string) =>
		Number(app.loadLocalStorage(key) ?? 0) || 0;
	let deviceId = app.loadLocalStorage(DEVICE_KEY) as string | null;
	if (!deviceId) {
		deviceId = `${Date.now().toString(36)}-${Math.random()
			.toString(36)
			.slice(2, 10)}`;
		app.saveLocalStorage(DEVICE_KEY, deviceId);
	}
	const myId: string = deviceId;
	const deviceName = Platform.isPhone
		? "phone"
		: Platform.isMobile
			? "tablet"
			: "desktop";

	let started = false;
	let applying = false;
	let lastContent: string | null = null;
	let lastCheck = 0;

	const currentBody = (): SyncBody => ({
		main: (app.workspace.getLayout() as { main?: unknown }).main,
		spaces: getPersistedSpaces() as unknown as Record<string, unknown>,
		groupOrder:
			localStorageService.load<string[]>(STORAGE_KEYS.GROUP_ORDER) ?? [],
		titles: metadataService.exportAll(),
	});

	const exportNow = async () => {
		if (!started || !enabled() || applying || !app.workspace.layoutReady) {
			return;
		}
		const body = currentBody();
		const content = contentOf(body);
		if (content === lastContent) return;
		lastContent = content;
		const savedAt = Date.now();
		const payload: SyncPayload = {
			version: 1,
			savedAt,
			deviceId: myId,
			deviceName,
			...body,
		};
		try {
			await app.vault.adapter.write(path, JSON.stringify(payload));
			app.saveLocalStorage(EXPORTED_KEY, String(savedAt));
		} catch (error) {
			console.error("[VerticalTabsX] group sync write failed:", error);
		}
	};
	const scheduleExport = debounce(
		() => void exportNow(),
		EXPORT_DELAY_MS,
		true
	);

	const applyRemote = async (remote: SyncPayload) => {
		applying = true;
		try {
			replacePersistedSpaces(remote.spaces);
			localStorageService.save(STORAGE_KEYS.GROUP_ORDER, remote.groupOrder);
			await metadataService.importAll(
				remote.titles as Parameters<typeof metadataService.importAll>[0]
			);
			const layout = app.workspace.getLayout();
			layout.main = remote.main;
			delete layout.active;
			// Phones refuse splits; the groups need their own panes
			setSpaceSyncSuspended(true);
			enableUniversalCanSplit();
			try {
				await app.workspace.changeLayout(layout);
			} finally {
				disableUniversalCanSplit();
				setSpaceSyncSuspended(false);
			}
			reconcileSpaces(app);
			closeLegacyRecentFilesGroup(app);
			autoRefresh(plugin);
			new Notice(
				t("groupSyncApplied").replace("{device}", remote.deviceName)
			);
		} catch (error) {
			console.error("[VerticalTabsX] group sync apply failed:", error);
		} finally {
			app.saveLocalStorage(APPLIED_KEY, String(remote.savedAt));
			lastContent = contentOf(currentBody());
			applying = false;
		}
	};

	const checkRemote = async () => {
		if (!enabled() || applying) return;
		const now = Date.now();
		if (now - lastCheck < CHECK_THROTTLE_MS) return;
		lastCheck = now;
		if (!(await app.vault.adapter.exists(path))) return;
		const remote = parsePayload(await app.vault.adapter.read(path));
		if (!remote) return;
		const remoteContent = contentOf(remote);
		if (remoteContent === contentOf(currentBody())) {
			// Same groups already: nothing to rebuild, nothing to re-send
			lastContent = remoteContent;
			if (remote.savedAt > readNumber(APPLIED_KEY)) {
				app.saveLocalStorage(APPLIED_KEY, String(remote.savedAt));
			}
			return;
		}
		const apply = shouldApplyRemote(remote, {
			deviceId: myId,
			appliedAt: readNumber(APPLIED_KEY),
			exportedAt: readNumber(EXPORTED_KEY),
		});
		if (apply) await applyRemote(remote);
	};

	// Local changes are written a few seconds after they settle
	plugin.register(spaceStore.subscribe(() => scheduleExport()));
	plugin.register(tabCacheStore.subscribe(() => scheduleExport()));
	plugin.registerEvent(
		app.workspace.on("layout-change", () => scheduleExport())
	);

	// Coming back to Obsidian: look for newer groups from the other device;
	// leaving it: write pending changes now
	plugin.registerDomEvent(activeDocument, "visibilitychange", () => {
		if (activeDocument.visibilityState === "visible") void checkRemote();
		else scheduleExport.run();
	});
	plugin.registerDomEvent(window, "focus", () => void checkRemote());
	plugin.register(() => scheduleExport.run());

	// Turning the setting on applies or shares right away
	let wasEnabled = enabled();
	plugin.register(
		useSettings.subscribe(() => {
			const now = enabled();
			if (now && !wasEnabled && started) {
				lastCheck = 0;
				void checkRemote().then(() => exportNow());
			}
			wasEnabled = now;
		})
	);

	return {
		/** Called once the layout and the plugin's own restore are done. */
		start: async () => {
			try {
				await checkRemote();
			} finally {
				started = true;
				if (enabled()) scheduleExport();
			}
		},
	};
}
