// Vertical Tabs X: Obsidian keeps a startup snapshot of the window (the page
// HTML, saved on close and when the window loses focus) and paints it while
// the vault loads. Some plugins (Editing Toolbar) put <button> elements inside
// other buttons. That is fine in a live page, but when the snapshot HTML is
// parsed back the outer button is closed early, the inner buttons spill into
// the editor area as full-height columns, and the panes look squeezed until
// the real layout replaces the snapshot. Inner buttons are written as <span>
// in the snapshot only; the live page is never touched.

const SNAPSHOT_CHANNEL = "startup-snapshot-save";

/** Rename every <button> that sits inside another <button> to <span>. */
export function unnestButtons(html: string): string {
	const stack: string[] = [];
	return html.replace(/<(\/?)button\b/gi, (_match, slash: string) => {
		if (!slash) {
			const tag = stack.length > 0 ? "span" : "button";
			stack.push(tag);
			return `<${tag}`;
		}
		return `</${stack.pop() ?? "button"}`;
	});
}

type IpcSend = (channel: string, ...args: unknown[]) => void;

export function patchStartupSnapshot(): () => void {
	const ipc = (
		window as unknown as { electron?: { ipcRenderer?: { send?: IpcSend } } }
	).electron?.ipcRenderer;
	const original = ipc?.send;
	if (!ipc || !original) return () => {};
	const patched: IpcSend = function (this: unknown, channel, ...args) {
		const payload = args[0] as { html?: unknown } | undefined;
		if (
			channel === SNAPSHOT_CHANNEL &&
			payload &&
			typeof payload.html === "string"
		) {
			try {
				args[0] = { ...payload, html: unnestButtons(payload.html) };
			} catch {
				// Keep Obsidian's own snapshot if anything goes wrong
			}
		}
		return original.call(this, channel, ...args);
	};
	ipc.send = patched;
	return () => {
		if (ipc.send === patched) ipc.send = original;
	};
}
