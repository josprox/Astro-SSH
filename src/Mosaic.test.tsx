// @vitest-environment jsdom
import { vi, it, expect } from "vitest";
import { render, fireEvent, waitFor } from "@testing-library/react";
import { useState } from "react";
import { MosaicBar, panes, type SnapLayout } from "./Mosaic";
import { fresh, type Tab } from "./model";
import { invoke } from "./runtime";
vi.mock("./runtime", () => ({
	invoke: vi.fn(async (cmd: string) =>
		cmd === "observe"
			? "cpu 10 10 5 20\nMemTotal: 100\nMemAvailable: 60\ntime 100\ndisk 1000 300"
			: undefined,
	),
}));
vi.mock("./Dialogs", () => ({ decide: vi.fn().mockResolvedValue(true) }));
const tabs: Tab[] = Array.from({ length: 6 }, (_, i) => ({
	id: "host" + i,
	h: { ...fresh(), name: "Servidor " + i },
	closed: i === 5,
}));
function Demo() {
	const [overview, show] = useState(false),
		[layout, snap] = useState<SnapLayout>("auto");
	return (
		<MosaicBar
			tabs={panes(tabs, "host0")}
			allTabs={tabs}
			ready={tabs.slice(0, 5).map((t) => t.id)}
			tiled
			toggle={() => {}}
			overview={overview}
			showOverview={show}
			layout={layout}
			setLayout={snap}
			visit={() => show(false)}
		/>
	);
}
it("cambia de disposición sin perder el borrador y limita el envío rápido a destinos visibles", async () => {
	const view = render(<Demo />);
	try {
		fireEvent.change(view.getByRole("textbox"), {
			target: { value: "uptime" },
		});
		fireEvent.click(view.getByTitle("Distribución de ventanas"));
		fireEvent.click(view.getByText("Filas"));
		expect(view.getByTitle("Distribución de ventanas").textContent).toContain(
			"Filas",
		);
		fireEvent.click(view.getByText("Todas (6)"));
		expect(view.getByText("5 de 6 conectadas")).toBeTruthy();
		expect((view.getByRole("textbox") as HTMLInputElement).value).toBe(
			"uptime",
		);
		expect(
			(view.getByLabelText("Seleccionar Servidor 5") as HTMLInputElement)
				.disabled,
		).toBe(true);
		await waitFor(() => expect(view.getAllByText("40.0 %")).toHaveLength(5));
		fireEvent.click(view.getByText("Seleccionar conectadas"));
		expect(view.getByText("Enviar (5)")).toBeTruthy();
		fireEvent.click(view.getByText("Volver"));
		fireEvent.click(view.getByText("Enviar (4)"));
		await view.findByText("Enviado a 4");
		expect(
			vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "input"),
		).toHaveLength(4);
	} finally {
		view.unmount();
	}
});
it("envía desde Todas a una terminal fuera del mosaico", async () => {
	const view = render(<Demo />);
	try {
		fireEvent.click(view.getByText("Todas (6)"));
		fireEvent.click(view.getByLabelText("Seleccionar Servidor 4"));
		fireEvent.change(view.getByRole("textbox"), { target: { value: "pwd" } });
		fireEvent.click(view.getByText("Enviar (1)"));
		await view.findByText("Enviado a 1");
		expect(invoke).toHaveBeenCalledWith(
			"input",
			expect.objectContaining({ id: "host4", data: "pwd\r" }),
		);
	} finally {
		view.unmount();
	}
});
