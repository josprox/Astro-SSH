import {
	useState,
	useLayoutEffect,
	useRef,
	useEffect,
	type PointerEvent,
} from "react";
import type { SnapLayout } from "./Mosaic";
import { isTerminal, type Tab } from "./model";
import { arrange, geometry, shape, type Rect } from "./deck";

const storage = "astrossh.deck.v1";
type Preferences = {
	layout: SnapLayout;
	mosaic: boolean;
	order: string[];
	sizes: Record<string, number[]>;
};
function read(): Preferences {
	const defaults: Preferences = {
		layout: "auto",
		mosaic: true,
		order: [],
		sizes: {},
	};
	try {
		const p = JSON.parse(localStorage.getItem(storage) || "null");
		if (
			p &&
			["auto", "grid", "columns", "rows", "main"].includes(p.layout) &&
			Array.isArray(p.order) &&
			typeof p.mosaic === "boolean" &&
			p.sizes
		)
			return p;
	} catch {}
	return defaults;
}
function target(el: Element | null) {
	const node = el?.closest<HTMLElement>("[data-deck-id],.sessiontab");
	return node?.dataset.deckId || node?.dataset.session;
}
export function useDeck(raw: Tab[]) {
	const [pref, save] = useState(read);
	useEffect(() => {
		const persist = () => {
			try {
				localStorage.setItem(storage, JSON.stringify(pref));
			} catch {}
		};
		const timer = setTimeout(persist, 120);
		window.addEventListener("pagehide", persist);
		return () => {
			clearTimeout(timer);
			window.removeEventListener("pagehide", persist);
		};
	}, [pref]);
	const { tabs, swap } = arrange(raw, pref.order);
	const drag = useRef<{
		id: string;
		x: number;
		y: number;
		pointer: number;
		moved: boolean;
	} | null>(null);
	const [over, highlight] = useState("");
	const props = {
		"data-dragging": !!over,
		onPointerDownCapture(e: PointerEvent) {
			if (e.button !== 0 || !e.isPrimary) return;
			const button = (e.target as Element).closest(
				".paneTitle,.sessiontab > button:first-child",
			);
			const id = target(button);
			if (!id || !button) return;
			// A finger swipe on the tab strip belongs to the native scroller.
			if (e.pointerType === "touch" && button.closest(".windowtabs")) return;
			drag.current = {
				id,
				x: e.clientX,
				y: e.clientY,
				pointer: e.pointerId,
				moved: false,
			};
			button.setPointerCapture(e.pointerId);
		},
		onPointerMove(e: PointerEvent) {
			const d = drag.current;
			if (!d || d.pointer !== e.pointerId) return;
			if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
			d.moved = true;
			const id = target(document.elementFromPoint(e.clientX, e.clientY));
			highlight(id && id !== d.id ? id : "");
		},
		onPointerUp(e: PointerEvent) {
			const d = drag.current;
			if (!d || d.pointer !== e.pointerId) return;
			drag.current = null;
			highlight("");
			if (!d.moved) return;
			const id = target(document.elementFromPoint(e.clientX, e.clientY));
			if (id && id !== d.id) save({ ...pref, order: swap(d.id, id) });
		},
		onLostPointerCapture(e: PointerEvent) {
			if (drag.current?.pointer === e.pointerId) {
				drag.current = null;
				highlight("");
			}
		},
	};
	return {
		tabs,
		props,
		over,
		...pref,
		setLayout: (layout: SnapLayout) => save({ ...pref, layout }),
		setMosaic: (mosaic: boolean) => save({ ...pref, mosaic }),
		resize: (key: string, values: number[]) =>
			save({ ...pref, sizes: { ...pref.sizes, [key]: values } }),
	};
}

const pct = (n: number) => n * 100 + "%";
export function bounds(box?: Rect) {
	if (!box) return {};
	return {
		position: "absolute" as const,
		left: pct(box.x),
		top: pct(box.y),
		width:
			"calc(" + pct(box.w) + " - " + (box.x + box.w < 0.999 ? 3 : 0) + "px)",
		height:
			"calc(" + pct(box.h) + " - " + (box.y + box.h < 0.999 ? 3 : 0) + "px)",
	};
}
export function useSplits(
	deck: ReturnType<typeof useDeck>,
	n: number,
	visible: boolean,
) {
	const ref = useRef<HTMLDivElement>(null);
	const [[w, h], measure] = useState([1200, 800]);
	useLayoutEffect(() => {
		const el = ref.current;
		if (!visible || !el) return;
		const update = () => {
			if (el.clientWidth && el.clientHeight)
				measure([el.clientWidth, el.clientHeight]);
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		return () => observer.disconnect();
	}, [visible]);
	const mode = shape(
		deck.layout,
		n ||
			Math.min(
				4,
				deck.tabs.filter((t) => !t.closed && isTerminal(t)).length,
			),
		w,
		h,
	);
	const key = [deck.layout, mode, n].join("-");
	const { boxes, bars } = geometry(mode, n, w, h, deck.sizes[key] || []);
	const handles = bars.map(({ vertical, value, min, max, start, end }, i) => {
		function move(v: number) {
			const values = bars.map((b) => b.value);
			values[i] = Math.min(max, Math.max(min, v));
			// Keep adjoining panes above their minimum size.
			const next = bars[i + 1];
			if (
				next &&
				next.vertical === vertical &&
				next.start === start &&
				next.end === end
			)
				values[i] = Math.min(values[i], next.value - (next.min - value));
			deck.resize(key, values);
		}
		return (
			<hr
				// biome-ignore lint/suspicious/noArrayIndexKey: the ordered split positions are fixed for each layout.
				key={key + i}
				className="deckSplit"
				tabIndex={0}
				aria-label={vertical ? "Ancho de terminal" : "Alto de terminal"}
				aria-orientation={vertical ? "vertical" : "horizontal"}
				aria-valuenow={Math.round(value * 100)}
				title="Arrastra o usa las flechas para ajustar · Doble clic para restablecer tamaños"
				style={
					vertical
						? { left: pct(value), top: pct(start), height: pct(end - start) }
						: { top: pct(value), left: pct(start), width: pct(end - start) }
				}
				onDoubleClick={() => deck.resize(key, [])}
				onPointerDown={(e) => {
					if (e.button === 0) {
						e.preventDefault();
						e.currentTarget.setPointerCapture(e.pointerId);
					}
				}}
				onPointerMove={(e) => {
					if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
					const r = ref.current!.getBoundingClientRect();
					move(
						vertical
							? (e.clientX - r.left) / r.width
							: (e.clientY - r.top) / r.height,
					);
				}}
				onKeyDown={(e) => {
					const delta =
						e.key === (vertical ? "ArrowLeft" : "ArrowUp")
							? -1
							: e.key === (vertical ? "ArrowRight" : "ArrowDown")
								? 1
								: 0;
					if (delta) {
						e.preventDefault();
						move(value + 0.02 * delta);
					}
				}}
			/>
		);
	});
	return { ref, mode, boxes, handles, reset: () => deck.resize(key, []) };
}
