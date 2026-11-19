import { App } from "obsidian";
import { Identifier } from "src/models/VTWorkspace";
import {
	DB_STORE_NAMES,
	getDBName,
	GroupMetadata,
	GroupMetadataMap,
	GroupResult,
	GroupUpdates,
	Metadata,
	PartialMetadata,
	TabMetadata,
	TabMetadataMap,
	TabResult,
	TabUpdates,
} from "./TabMetadataDB";

// Vertical Tabs X (1.8.0): tab and sub-group titles are kept in the vault's
// local storage instead of IndexedDB. The old database is read once to
// migrate, and left in place because the original Vertical Tabs plugin
// uses the same database name.
const STORAGE_KEY = "vertical-tabs-x:metadata";

type Records<T extends Metadata> = Record<Identifier, Omit<T, "id">>;

interface StoredMetadata {
	version: 1;
	tabs: Records<TabMetadata>;
	groups: Records<GroupMetadata>;
}

type Kind = "tabs" | "groups";

function emptyStore(): StoredMetadata {
	return { version: 1, tabs: {}, groups: {} };
}

async function readLegacyDatabase(
	app: App
): Promise<Pick<StoredMetadata, Kind> | null> {
	const name = getDBName(app);
	if (typeof indexedDB === "undefined") return null;
	// Do not create the database just to find out that it does not exist
	if (typeof indexedDB.databases === "function") {
		const existing = await indexedDB.databases();
		if (!existing.some((db) => db.name === name)) return null;
	}
	const db = await new Promise<IDBDatabase | null>((resolve) => {
		const request = indexedDB.open(name);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => resolve(null);
		request.onblocked = () => resolve(null);
	});
	if (!db) return null;
	try {
		const readAll = (store: (typeof DB_STORE_NAMES)[number]) =>
			new Promise<Metadata[]>((resolve) => {
				if (!db.objectStoreNames.contains(store)) return resolve([]);
				const request = db
					.transaction(store, "readonly")
					.objectStore(store)
					.getAll();
				request.onsuccess = () => resolve(request.result as Metadata[]);
				request.onerror = () => resolve([]);
			});
		const [tabs, groups] = await Promise.all([
			readAll("tabMetadata"),
			readAll("groupMetadata"),
		]);
		const toRecords = (list: Metadata[]) => {
			const records: Records<Metadata> = {};
			for (const { id, ...rest } of list) {
				if (typeof id === "string" && rest.title) records[id] = rest;
			}
			return records;
		};
		return { tabs: toRecords(tabs), groups: toRecords(groups) };
	} finally {
		db.close();
	}
}

class MetadataService {
	private app: App | null = null;
	private data: StoredMetadata = emptyStore();
	private ready: Promise<void> = Promise.resolve();

	setApp(app: App) {
		this.app = app;
		const stored: unknown = app.loadLocalStorage(STORAGE_KEY);
		if (stored && typeof stored === "object" && "version" in stored) {
			const parsed = stored as StoredMetadata;
			this.data = {
				version: 1,
				tabs: parsed.tabs ?? {},
				groups: parsed.groups ?? {},
			};
			return;
		}
		this.ready = this.migrate(app);
	}

	private async migrate(app: App) {
		try {
			const legacy = await readLegacyDatabase(app);
			if (legacy) {
				// Anything written while the migration ran wins
				this.data.tabs = { ...legacy.tabs, ...this.data.tabs };
				this.data.groups = { ...legacy.groups, ...this.data.groups };
			}
		} catch (error) {
			console.error("[VerticalTabsX] metadata migration failed:", error);
		}
		this.persist();
	}

	private persist() {
		this.app?.saveLocalStorage(STORAGE_KEY, this.data);
	}

	private async get<T extends Metadata>(kind: Kind, id: Identifier) {
		await this.ready;
		const record = this.data[kind][id];
		return record ? ({ ...record, id } as T) : undefined;
	}

	private async batchGet<T extends Metadata>(kind: Kind, ids: Identifier[]) {
		await this.ready;
		const result = new Map<Identifier, T>();
		for (const id of ids) {
			const record = this.data[kind][id];
			if (record) result.set(id, { ...record, id } as T);
		}
		return result;
	}

	private async set<T extends Metadata>(
		kind: Kind,
		id: Identifier,
		updates: PartialMetadata<T>
	) {
		await this.ready;
		const next = { ...this.data[kind][id], ...updates };
		this.data[kind] = { ...this.data[kind], [id]: next };
		this.persist();
		return { ...next, id } as T;
	}

	private async delete(kind: Kind, id: Identifier) {
		await this.ready;
		if (!(id in this.data[kind])) return;
		const { [id]: _removed, ...rest } = this.data[kind];
		this.data[kind] = rest;
		this.persist();
	}

	private async cleanup(kind: Kind, activeIDs: Identifier[]) {
		await this.ready;
		const active = new Set(activeIDs);
		const records = this.data[kind];
		const kept: Records<Metadata> = {};
		let removed = false;
		for (const [id, record] of Object.entries(records)) {
			if (active.has(id)) kept[id] = record;
			else removed = true;
		}
		if (!removed) return;
		this.data[kind] = kept;
		this.persist();
	}

	getTabMetadata(id: Identifier): TabResult {
		return this.get<TabMetadata>("tabs", id);
	}

	batchGetTabMetadata(ids: Identifier[]): Promise<TabMetadataMap> {
		return this.batchGet<TabMetadata>("tabs", ids);
	}

	setTabMetadata(id: Identifier, data: TabUpdates): TabResult {
		return this.set<TabMetadata>("tabs", id, data);
	}

	deleteTabMetadata(id: Identifier): Promise<void> {
		return this.delete("tabs", id);
	}

	cleanupStaleTabMetadata(activeIDs: Identifier[]): Promise<void> {
		return this.cleanup("tabs", activeIDs);
	}

	getGroupMetadata(id: Identifier): GroupResult {
		return this.get<GroupMetadata>("groups", id);
	}

	batchGetGroupMetadata(ids: Identifier[]): Promise<GroupMetadataMap> {
		return this.batchGet<GroupMetadata>("groups", ids);
	}

	setGroupMetadata(id: Identifier, data: GroupUpdates): GroupResult {
		return this.set<GroupMetadata>("groups", id, data);
	}

	deleteGroupMetadata(id: Identifier): Promise<void> {
		return this.delete("groups", id);
	}

	cleanupStaleGroupMetadata(activeIDs: Identifier[]): Promise<void> {
		return this.cleanup("groups", activeIDs);
	}

	/** Vertical Tabs X: all titles, for syncing between devices. */
	exportAll(): Pick<StoredMetadata, Kind> {
		return { tabs: this.data.tabs, groups: this.data.groups };
	}

	async importAll(data: Partial<Pick<StoredMetadata, Kind>>): Promise<void> {
		await this.ready;
		this.data = {
			version: 1,
			tabs: data.tabs ?? {},
			groups: data.groups ?? {},
		};
		this.persist();
	}

	async clearAllMetadata(): Promise<void> {
		await this.ready;
		this.data = emptyStore();
		this.persist();
	}
}

export const metadataService = new MetadataService();
