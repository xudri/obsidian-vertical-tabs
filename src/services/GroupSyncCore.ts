// Vertical Tabs X: pure rules of group sync between devices (no Obsidian
// imports, so the logic test can run them).

export const SYNC_FILE = "groups-sync.json";

export interface SyncBody {
	/** The editor area as `workspace.getLayout().main` returns it. */
	main: unknown;
	spaces: Record<string, unknown>;
	groupOrder: string[];
	titles: { tabs: Record<string, unknown>; groups: Record<string, unknown> };
}

export interface SyncPayload extends SyncBody {
	version: 1;
	savedAt: number;
	deviceId: string;
	deviceName: string;
}

export interface SyncMarks {
	deviceId: string;
	/** savedAt of the last payload this device applied. */
	appliedAt: number;
	/** savedAt of the last payload this device wrote. */
	exportedAt: number;
}

/** The part of a payload that decides whether two devices differ. */
export function contentOf(body: SyncBody): string {
	return JSON.stringify({
		main: body.main,
		spaces: body.spaces,
		groupOrder: body.groupOrder,
		titles: body.titles,
	});
}

export function parsePayload(text: string): SyncPayload | null {
	try {
		const data = JSON.parse(text) as Partial<SyncPayload>;
		if (
			data.version !== 1 ||
			typeof data.savedAt !== "number" ||
			typeof data.deviceId !== "string" ||
			!data.main ||
			typeof data.spaces !== "object" ||
			!data.spaces
		) {
			return null;
		}
		return {
			version: 1,
			savedAt: data.savedAt,
			deviceId: data.deviceId,
			deviceName: data.deviceName ?? "another device",
			main: data.main,
			spaces: data.spaces,
			groupOrder: Array.isArray(data.groupOrder) ? data.groupOrder : [],
			titles: data.titles ?? { tabs: {}, groups: {} },
		};
	} catch {
		return null;
	}
}

/**
 * Apply another device's groups only when they are newer than anything this
 * device has applied or written itself: the most recent change wins.
 */
export function shouldApplyRemote(
	remote: SyncPayload,
	marks: SyncMarks
): boolean {
	if (remote.deviceId === marks.deviceId) return false;
	return remote.savedAt > marks.appliedAt && remote.savedAt > marks.exportedAt;
}
