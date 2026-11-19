import { Identifier } from "src/models/VTWorkspace";
import { App } from "obsidian";

export interface TabMetadata {
	id: Identifier;
	title?: string;
}

export interface GroupMetadata {
	id: Identifier;
	title?: string;
}

// Vertical Tabs X: only used to migrate titles out of the legacy IndexedDB
// database (shared by name with the original Vertical Tabs plugin).
export const DB_STORE_NAMES = ["tabMetadata", "groupMetadata"] as const;

export function getDBName(app: App): string {
	return `VerticalTabsMetadata-${app.appId}`;
}

export type Metadata = TabMetadata | GroupMetadata;
export type PartialMetadata<T extends Metadata> = Partial<Omit<T, "id">>;
export type TabUpdates = PartialMetadata<TabMetadata>;
export type GroupUpdates = PartialMetadata<GroupMetadata>;
export type TabMetadataMap = Map<Identifier, TabMetadata>;
export type GroupMetadataMap = Map<Identifier, GroupMetadata>;
export type TabResult = Promise<TabMetadata | undefined>;
export type GroupResult = Promise<GroupMetadata | undefined>;
