export interface ArrangeTarget {
	id: string;
	el: HTMLElement;
	axis: "y" | "2d";
}

interface StartPointerArrangeOptions {
	event: PointerEvent;
	sourceId: string;
	sourceEl: HTMLElement;
	getTargets: () => ArrangeTarget[];
	onDrop: (sourceId: string, targetId: string, insertAfter: boolean) => void;
}

/**
 * Shared pointer-based drag-to-arrange handler triggered from grip handles
 * in the group dropdown picker and Unified Mission Control overlay.
 */
export function startPointerArrange(options: StartPointerArrangeOptions) {
	const { event, sourceId, sourceEl, getTargets, onDrop } = options;
	if (event.button !== 0) return;

	event.preventDefault();
	event.stopPropagation();

	const doc = sourceEl.ownerDocument ?? activeDocument;
	const win = doc.defaultView ?? activeWindow;
	const startX = event.clientX;
	const startY = event.clientY;
	let dragging = false;
	let activeTarget: ArrangeTarget | null = null;
	let insertAfter = false;

	const clearIndicators = () => {
		sourceEl.classList.remove("vt-arrange-dragging");
		getTargets().forEach((t) =>
			t.el.classList.remove("vt-drop-before", "vt-drop-after")
		);
	};

	const updateTarget = (clientX: number, clientY: number) => {
		const targets = getTargets().filter((t) => t.id !== sourceId);
		let best: ArrangeTarget | null = null;
		let bestDist = Infinity;
		let nextAfter = false;

		for (const target of targets) {
			const rect = target.el.getBoundingClientRect();
			const inside =
				clientX >= rect.left &&
				clientX <= rect.right &&
				clientY >= rect.top &&
				clientY <= rect.bottom;
			const cx = rect.left + rect.width / 2;
			const cy = rect.top + rect.height / 2;
			const dist = inside
				? -1
				: Math.hypot(clientX - cx, clientY - cy);
			if (dist < bestDist) {
				bestDist = dist;
				best = target;
				nextAfter =
					target.axis === "2d" ? clientX > cx : clientY > cy;
			}
		}

		if (
			activeTarget &&
			(activeTarget.el !== best?.el || insertAfter !== nextAfter)
		) {
			activeTarget.el.classList.remove("vt-drop-before", "vt-drop-after");
		}
		activeTarget = best;
		insertAfter = nextAfter;
		if (activeTarget) {
			activeTarget.el.classList.toggle("vt-drop-before", !insertAfter);
			activeTarget.el.classList.toggle("vt-drop-after", insertAfter);
		}
	};

	const onMove = (moveEvt: PointerEvent) => {
		if (!dragging) {
			if (
				Math.hypot(
					moveEvt.clientX - startX,
					moveEvt.clientY - startY
				) < 4
			) {
				return;
			}
			dragging = true;
			sourceEl.classList.add("vt-arrange-dragging");
		}
		updateTarget(moveEvt.clientX, moveEvt.clientY);
	};

	const finish = () => {
		win.removeEventListener("pointermove", onMove, true);
		win.removeEventListener("pointerup", finish, true);
		win.removeEventListener("pointercancel", cancel, true);
		const droppedTarget = activeTarget;
		const after = insertAfter;
		clearIndicators();
		if (dragging && droppedTarget && droppedTarget.id !== sourceId) {
			onDrop(sourceId, droppedTarget.id, after);
		}
	};

	const cancel = () => {
		win.removeEventListener("pointermove", onMove, true);
		win.removeEventListener("pointerup", finish, true);
		win.removeEventListener("pointercancel", cancel, true);
		clearIndicators();
	};

	win.addEventListener("pointermove", onMove, true);
	win.addEventListener("pointerup", finish, true);
	win.addEventListener("pointercancel", cancel, true);
}
