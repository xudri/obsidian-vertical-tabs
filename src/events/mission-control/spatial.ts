import { Identifier } from "src/models/VTWorkspace";
import { SwitcherItem } from "./types";

// Vertical Tabs X: pure 2D geometry for arrow-key navigation between cards.
export type Direction = "up" | "down" | "left" | "right";

export interface CardBox {
	cx: number;
	cy: number;
	w: number;
	h: number;
}

export interface CardCandidate {
	item: SwitcherItem;
	idx: number;
	box: CardBox;
}

export function getCardBox(
	item: SwitcherItem,
	collapsedSpaces: Set<Identifier>
): CardBox | null {
	if (!item.cardEl || collapsedSpaces.has(item.space)) return null;
	const r = item.cardEl.getBoundingClientRect();
	if (r.width === 0 || r.height === 0) return null;
	return {
		cx: r.left + r.width / 2,
		cy: r.top + r.height / 2,
		w: r.width,
		h: r.height,
	};
}

export function collectCandidates(
	items: SwitcherItem[],
	collapsedSpaces: Set<Identifier>,
	include: (item: SwitcherItem, idx: number) => boolean
): CardCandidate[] {
	const result: CardCandidate[] = [];
	items.forEach((item, idx) => {
		if (!include(item, idx)) return;
		const box = getCardBox(item, collapsedSpaces);
		if (box) result.push({ item, idx, box });
	});
	return result;
}

const byHorizontalDistance =
	(origin: CardBox) => (a: CardCandidate, b: CardCandidate) =>
		Math.abs(a.box.cx - origin.cx) - Math.abs(b.box.cx - origin.cx);

/** The nearest visible card from `origin` in `dir`, or null at an edge. */
export function findSpatialNeighbor(
	origin: CardBox,
	candidates: CardCandidate[],
	dir: Direction
): CardCandidate | null {
	if (dir === "left" || dir === "right") {
		const rowTol = Math.max(24, origin.h * 0.55);
		const sameRow = candidates
			.filter(({ box }) => {
				if (Math.abs(box.cy - origin.cy) > rowTol) return false;
				return dir === "right"
					? box.cx > origin.cx + 4
					: box.cx < origin.cx - 4;
			})
			.sort(byHorizontalDistance(origin));
		return sameRow[0] ?? null;
	}

	const yThreshold = Math.max(16, origin.h * 0.35);
	const vertical = candidates.filter(({ box }) =>
		dir === "down"
			? box.cy > origin.cy + yThreshold
			: box.cy < origin.cy - yThreshold
	);
	if (vertical.length === 0) return null;
	let minDy = Infinity;
	for (const entry of vertical) {
		minDy = Math.min(minDy, Math.abs(entry.box.cy - origin.cy));
	}
	const bandTol = Math.max(20, origin.h * 0.45);
	const nearestRow = vertical
		.filter(({ box }) => Math.abs(box.cy - origin.cy) <= minDy + bandTol)
		.sort(byHorizontalDistance(origin));
	return nearestRow[0] ?? null;
}

/** The card to land on when entering a group from above or below. */
export function findEntryCard(
	origin: CardBox,
	targetCards: CardCandidate[],
	dir: "up" | "down"
): CardCandidate | null {
	if (targetCards.length === 0) return null;
	const ys = targetCards.map((c) => c.box.cy);
	const extremeY = dir === "down" ? Math.min(...ys) : Math.max(...ys);
	const rowCards = targetCards
		.filter((c) => Math.abs(c.box.cy - extremeY) <= 24)
		.sort(byHorizontalDistance(origin));
	return rowCards[0] ?? targetCards[0] ?? null;
}
