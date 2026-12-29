// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { arrange, geometry, rotation, shape } from "./deck";
import { useDeck, useSplits } from "./useDeck";
import type { Tab } from "./model";

const tabs = ["A", "B", "C", "D"].map(
	(id) => ({ id, h: { id, address: "private-address" } }) as Tab,
);
const ids = (list: Tab[]) => list.map((t) => t.id).join("");
it("rota en sentido horario en cuadrícula y en vertical, y alcanza las pestañas adicionales", () => {
	expect(ids(rotation(tabs, true, "grid"))).toBe("ABDC");
	expect(
		ids(rotation(tabs.slice(0, 3), true, shape("auto", 3, 500, 900))),
	).toBe("ACB");
	expect(ids(rotation(tabs, true, "main"))).toBe("ABCD");
	expect(
		ids(
			rotation(
				[
					...tabs,
					{ ...tabs[0], id: "E" },
					{ ...tabs[1], id: "S", kind: "SFTP" },
				],
				true,
				"grid",
			),
		),
	).toBe("ABDCES");
});
it("cubre todo el espacio sin solapamientos incluso con tamaños extremos", () => {
	for (const mode of ["main", "rows", "columns", "grid", "auto"] as const)
		for (const n of [2, 3, 4])
			for (const [w, h] of [
				[390, 760],
				[1200, 700],
				[2000, 600],
			]) {
				const { boxes, bars } = geometry(
					shape(mode, n, w, h),
					n,
					w,
					h,
					[1, -1, 0.8],
				);
				expect(boxes).toHaveLength(n);
				expect(bars).toHaveLength(n - 1);
				expect(boxes.reduce((sum, b) => sum + b.w * b.h, 0)).toBeCloseTo(1);
				for (const a of boxes) {
					expect(Math.min(a.w, a.h)).toBeGreaterThan(0);
					for (const b of boxes)
						if (a !== b)
							expect(
								Math.min(
									a.x + a.w - b.x,
									b.x + b.w - a.x,
									a.y + a.h - b.y,
									b.y + b.h - a.y,
								),
							).toBeLessThan(1e-8);
				}
			}
});
it("conserva el orden por máquina y distingue duplicados", () => {
	const raw = [...tabs, { ...tabs[0], id: "E" }];
	const order = arrange(raw, []).swap("B", "E");
	expect(ids(arrange(raw, order).tabs)).toBe("AECDB");
	expect(
		ids(
			arrange(
				tabs
					.slice()
					.reverse()
					.map((t) => ({ ...t, id: t.id.toLowerCase() })),
				order,
			).tabs,
		),
	).toBe("acdb");
	expect(JSON.stringify(order)).not.toContain("private-address");
});
function Demo() {
	const deck = useDeck(tabs);
	const splits = useSplits(deck, 4, false);
	return (
		<div {...deck.props}>
			<output>{ids(deck.tabs)}</output>
			{tabs.map((t) => (
				<div key={t.id} data-deck-id={t.id}>
					<button type="button" className="paneTitle">
						{t.id}
					</button>
				</div>
			))}
			{splits.handles}
		</div>
	);
}
it("intercambia al soltar y restaura las proporciones al reabrir", () => {
	const old = document.elementFromPoint;
	localStorage.clear();
	try {
		const view = render(<Demo />);
		const button = view.getByText("A");
		button.setPointerCapture = vi.fn();
		document.elementFromPoint = () => view.getByText("C");
		for (const type of ["pointerdown", "pointermove", "pointerup"]) {
			const e = new MouseEvent(type, {
				bubbles: true,
				clientX: type === "pointerdown" ? 0 : 100,
			});
			Object.assign(e, { isPrimary: true, pointerId: 1 });
			fireEvent(button, e);
		}
		view.getByText("CBAD");
		const handles = view.getAllByRole("separator");
		fireEvent.keyDown(handles[1], { key: "ArrowDown" });
		expect(handles[1].getAttribute("aria-valuenow")).toBe("52");
		expect(handles[2].getAttribute("aria-valuenow")).toBe("50");
		window.dispatchEvent(new Event("pagehide"));
		view.unmount();
		const restored = render(<Demo />);
		restored.getByText("CBAD");
		const bar = restored.getAllByRole("separator")[1];
		expect(bar.getAttribute("aria-valuenow")).toBe("52");
		fireEvent.doubleClick(bar);
		expect(bar.getAttribute("aria-valuenow")).toBe("50");
	} finally {
		document.elementFromPoint = old;
		cleanup();
		localStorage.clear();
	}
});
