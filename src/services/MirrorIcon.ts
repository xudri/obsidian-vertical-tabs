import { EVENTS } from "src/constants/Events";

/*
 * Vertical Tabs X: no tab icon system of its own.
 *
 * A tab copies the icon another plugin (Iconic, or any other) has already
 * drawn on its horizontal tab header. The copy is a clone of the element,
 * so its shape and colour stay in sync with whatever that plugin drew.
 */

export const REFRESH_ICONS_EVENT = EVENTS.REFRESH_ICONS;

const STRIPPED_CLASSES = [
	"collapse-icon",
	"is-collapsed",
	"workspace-tab-header-inner-icon",
	"tree-item-icon",
];

/** Put a copy of `source` into `target`. Returns false when there is nothing to copy. */
export function mirrorIconInto(
	target: HTMLElement,
	source: HTMLElement | null | undefined
): boolean {
	if (!source || source.childNodes.length === 0) return false;
	if (source.style.display === "none") return false;
	const clone = source.cloneNode(true) as HTMLElement;
	clone.classList.remove(...STRIPPED_CLASSES);
	clone.classList.add("vt-mirrored-icon");
	clone.removeAttribute("aria-label");
	clone.removeAttribute("data-tooltip-position");
	target.replaceChildren(clone);
	return true;
}

/** Call `onChange` whenever the icon element is redrawn. Returns the stop function. */
export function observeIcon(source: HTMLElement, onChange: () => void) {
	let frameId: number | null = null;
	const win = source.ownerDocument?.defaultView ?? window;
	const schedule = () => {
		if (frameId !== null) return;
		frameId = win.requestAnimationFrame(() => {
			frameId = null;
			onChange();
		});
	};
	const observer = new MutationObserver(schedule);
	observer.observe(source, {
		childList: true,
		subtree: true,
		attributeFilter: ["class", "style", "d", "fill", "stroke", "viewBox"],
	});
	return () => {
		if (frameId !== null) {
			win.cancelAnimationFrame(frameId);
			frameId = null;
		}
		observer.disconnect();
	};
}
