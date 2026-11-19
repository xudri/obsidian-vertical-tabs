import { App, MarkdownRenderer, setIcon, TFile, WorkspaceLeaf } from "obsidian";
import { getOpenFileOfLeaf } from "src/services/GetTabs";
import { SwitcherSession } from "./types";

// Vertical Tabs X: preview cards of Mission Control (All tabs).
const PREVIEW_MAX_CHARS = 750;
const MAX_PREVIEW_CACHE = 60;
const IMAGE_EXTENSIONS = new Set([
	"png",
	"jpg",
	"jpeg",
	"gif",
	"webp",
	"svg",
	"bmp",
]);

function stripFrontmatterAndTrim(text: string): string {
	const cleaned = text.replace(
		/^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/,
		""
	);
	return cleaned.trim().slice(0, PREVIEW_MAX_CHARS);
}

function cloneRenderedElementSafe(source: Element): HTMLElement {
	const clone = source.cloneNode(true) as HTMLElement;
	clone.removeAttribute("id");
	clone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
	clone
		.querySelectorAll("script, iframe, webview")
		.forEach((el) => el.remove());

	const origCanvases = source.querySelectorAll("canvas");
	const clonedCanvases = clone.querySelectorAll("canvas");
	origCanvases.forEach((origCanvas, idx) => {
		const targetCanvas = clonedCanvases[idx];
		if (
			targetCanvas &&
			origCanvas.width > 0 &&
			origCanvas.height > 0
		) {
			try {
				const ctx = targetCanvas.getContext("2d");
				ctx?.drawImage(origCanvas, 0, 0);
			} catch {
				// Ignore tainted/unreadable canvas contexts
			}
		}
	});
	return clone;
}

/** Rendered markdown snippets keyed by path, invalidated by mtime. */
export class PreviewCache {
	private entries = new Map<string, { mtime: number; html: string }>();

	get(file: TFile): string | null {
		const cached = this.entries.get(file.path);
		if (!cached) return null;
		if (cached.mtime !== file.stat.mtime) {
			this.entries.delete(file.path);
			return null;
		}
		// Refresh recency so the oldest unused preview is evicted first
		this.entries.delete(file.path);
		this.entries.set(file.path, cached);
		return cached.html;
	}

	set(file: TFile, html: string) {
		this.entries.delete(file.path);
		if (this.entries.size >= MAX_PREVIEW_CACHE) {
			const oldestKey = this.entries.keys().next().value;
			if (oldestKey !== undefined) this.entries.delete(oldestKey);
		}
		this.entries.set(file.path, { mtime: file.stat.mtime, html });
	}

	forget(path: string) {
		this.entries.delete(path);
	}

	clear() {
		this.entries.clear();
	}
}

export async function renderCardPreview(
	app: App,
	cache: PreviewCache,
	current: SwitcherSession,
	leaf: WorkspaceLeaf,
	bodyEl: HTMLElement,
	viewIcon: string
) {
	if (current.disposed || !bodyEl.isConnected) return;
	const doc = bodyEl.ownerDocument ?? activeDocument;
	const openFile = getOpenFileOfLeaf(app, leaf);
	const ext = openFile?.extension.toLowerCase() ?? "";

	if (openFile && IMAGE_EXTENSIONS.has(ext)) {
		const img = doc.createElement("img");
		img.className = "vt-umc-preview-image";
		img.src = app.vault.getResourcePath(openFile);
		bodyEl.replaceChildren(img);
		bodyEl.classList.remove("is-empty-preview");
		return;
	}

	const existingPreview = leaf.view?.containerEl?.querySelector(
		".markdown-preview-view"
	);
	if (
		existingPreview &&
		existingPreview.childElementCount > 0 &&
		existingPreview.textContent?.trim()
	) {
		const stageEl = cloneRenderedElementSafe(existingPreview);
		stageEl.classList.add("vt-umc-preview-stage");
		bodyEl.replaceChildren(stageEl);
		bodyEl.classList.remove("is-empty-preview");
		return;
	}

	if (openFile && ext === "md") {
		const cachedHtml = cache.get(openFile);
		if (cachedHtml !== null) {
			const stageEl = doc.createElement("div");
			stageEl.className =
				"vt-umc-preview-stage markdown-preview-view markdown-rendered";
			stageEl.innerHTML = cachedHtml;
			bodyEl.replaceChildren(stageEl);
			bodyEl.classList.remove("is-empty-preview");
			return;
		}

		const content = await app.vault.cachedRead(openFile);
		const renderComp = current.renderComponent;
		if (current.disposed || !bodyEl.isConnected || !renderComp) return;
		const snippet = stripFrontmatterAndTrim(content);
		if (!snippet) {
			bodyEl.classList.add("is-empty-preview");
			setIcon(bodyEl, viewIcon);
			return;
		}
		const stageEl = doc.createElement("div");
		stageEl.className =
			"vt-umc-preview-stage markdown-preview-view markdown-rendered";
		bodyEl.replaceChildren(stageEl);
		bodyEl.classList.remove("is-empty-preview");
		await MarkdownRenderer.render(
			app,
			snippet,
			stageEl,
			openFile.path,
			renderComp
		);
		if (!current.disposed && stageEl.innerHTML) {
			cache.set(openFile, stageEl.innerHTML);
		}
		return;
	}

	const existingViewContent =
		leaf.view?.containerEl?.querySelector(".view-content");
	if (existingViewContent && existingViewContent.childElementCount > 0) {
		const stageEl = cloneRenderedElementSafe(existingViewContent);
		stageEl.classList.add("vt-umc-preview-stage");
		bodyEl.replaceChildren(stageEl);
		bodyEl.classList.remove("is-empty-preview");
		return;
	}

	bodyEl.classList.add("is-empty-preview");
	setIcon(bodyEl, viewIcon);
}
