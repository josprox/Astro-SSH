import type { SnapLayout } from "./Mosaic";
import { isTerminal, type Tab } from "./model";

export function shape(layout: SnapLayout, n: number, w: number, h: number) {
	if (layout !== "auto") return layout;
	if (n === 3)
		return w <= h ? "top" : w >= 1250 && w >= 2.5 * h ? "columns" : "main";
	return n === 2 && w <= h ? "rows" : "grid";
}

export function rotation(tabs: Tab[], tiled: boolean, mode: string) {
	if (!tiled) return tabs;
	const live = tabs.filter((t) => !t.closed && isTerminal(t));
	const result: Tab[] = [];
	for (let i = 0; i < live.length; i += 4) {
		const group = live.slice(i, i + 4);
		if (group.length === 4 && mode === "grid")
			group.push(...group.splice(2, 1));
		if (group.length === 3 && mode === "top") group.push(...group.splice(1, 1));
		result.push(...group);
	}
	return result.concat(tabs.filter((t) => t.closed || !isTerminal(t)));
}

export function arrange(raw: Tab[], order: string[]) {
	const counts = new Map<string, number>();
	const keys = new Map<string, string>();
	for (const t of raw) {
		const base = JSON.stringify([
			t.h.id,
			t.kind ?? "Terminal",
			t.destination?.engine,
			t.destination?.id,
		]);
		const index = counts.get(base) ?? 0;
		counts.set(base, index + 1);
		keys.set(t.id, base + index);
	}
	const rank = (t: Tab) => {
		const i = order.indexOf(keys.get(t.id)!);
		return i < 0 ? Infinity : i;
	};
	const tabs = raw.slice().sort((a, b) => rank(a) - rank(b));
	function swap(source: string, target: string) {
		const a = keys.get(source),
			b = keys.get(target);
		if (!a || !b) return order;
		const all = Array.from(new Set([...order, ...keys.values()]));
		return all.map((k) => (k === a ? b : k === b ? a : k));
	}
	return { tabs, swap };
}

export type Rect = { x: number; y: number; w: number; h: number };
export type Divider = {
	vertical: boolean;
	value: number;
	min: number;
	max: number;
	start: number;
	end: number;
};
export function geometry(
	mode: string,
	n: number,
	width: number,
	height: number,
	saved: number[],
) {
	const boxes: Rect[] = [],
		bars: Divider[] = [];
	function split(
		vertical: boolean,
		count: number,
		start = 0,
		end = 1,
		initial = 1 / count,
	) {
		const gap = Math.min(vertical ? 225 / width : 140 / height, 0.85 / count);
		const points = [0];
		for (let i = 1; i < count; i++) {
			const min = points[i - 1] + gap,
				max = 1 - gap * (count - i);
			const v = saved[bars.length];
			const value = Math.max(
				min,
				Math.min(max, Number.isFinite(v) ? v : initial * i),
			);
			bars.push({ vertical, value, min, max, start, end });
			points.push(value);
		}
		points.push(1);
		return points;
	}
	if (n < 2) return { boxes, bars };
	if (mode === "rows" || mode === "columns" || n === 2) {
		const vertical = mode !== "rows";
		const p = split(vertical, n, 0, 1, mode === "main" ? 2 / 3 : 1 / n);
		for (let i = 0; i < n; i++) {
			const size = p[i + 1] - p[i];
			boxes.push(
				vertical
					? { x: p[i], y: 0, w: size, h: 1 }
					: { x: 0, y: p[i], w: 1, h: size },
			);
		}
	} else if (mode === "main") {
		const x = split(true, 2)[1],
			p = split(false, n - 1, x);
		boxes.push({ x: 0, y: 0, w: x, h: 1 });
		for (let i = 0; i < n - 1; i++)
			boxes.push({ x, y: p[i], w: 1 - x, h: p[i + 1] - p[i] });
	} else if (n === 3) {
		const top = mode === "top";
		const y = split(false, 2)[1],
			x = split(true, 2, top ? y : 0, top ? 1 : y)[1];
		boxes.push(
			{ x: 0, y: top ? y : 0, w: x, h: top ? 1 - y : y },
			{ x, y: top ? y : 0, w: 1 - x, h: top ? 1 - y : y },
		);
		const full = { x: 0, y: top ? 0 : y, w: 1, h: top ? y : 1 - y };
		if (top) boxes.unshift(full);
		else boxes.push(full);
	} else {
		const x = split(true, 2)[1],
			a = split(false, 2, 0, x)[1],
			b = split(false, 2, x)[1];
		boxes.push(
			{ x: 0, y: 0, w: x, h: a },
			{ x, y: 0, w: 1 - x, h: b },
			{ x: 0, y: a, w: x, h: 1 - a },
			{ x, y: b, w: 1 - x, h: 1 - b },
		);
	}
	return { boxes, bars };
}
