// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { parseHosts } from "./CsvImport";
import { MosaicBar, panes } from "./Mosaic";
import { fresh, type Tab } from "./model";
import { decide } from "./Dialogs";
import { Versions } from "./versions";
vi.mock("./Dialogs", () => ({ decide: vi.fn() }));
vi.mock("./runtime", () => ({ invoke: vi.fn().mockResolvedValue(undefined) }));
import { invoke } from "./runtime";

it("importa CSV con comillas y descarta secretos, duplicados y destinos incompatibles", () => {
	const csv =
		'nombre;host;usuario;puerto;grupo;password;protocol\r\n"web; 1";srv;ana;;qa;secret;ssh\r\nx;SRV;ana;22;;;\nx;a;b;65536;;;\nx;a;b;22;;;rdp';
	const result = parseHosts(csv, []);
	expect(result).toMatchObject({
		invalid: 2,
		duplicates: 1,
		hosts: [
			{
				name: "web; 1",
				address: "srv",
				user: "ana",
				port: 22,
				group: "qa",
				identity: "",
			},
		],
	});
	expect(JSON.stringify(result)).not.toContain("secret");
	expect(parseHosts("address,username\nsrv,ana", result.hosts).duplicates).toBe(
		1,
	);
	expect(() => parseHosts("name,password\na,b", [])).toThrow();
});
it("conserva versiones por ruta y sesión, con límites y limpieza", () => {
	const v = new Versions(8, 2);
	for (const text of ["a", "b", "c", "c"]) v.keep("a", "/x", text);
	expect(v.list("a", "/x").map((x) => x.text)).toEqual(["c", "b"]);
	v.keep("b", "/x", "xyz");
	expect(v.list("a", "/x").map((x) => x.text)).toEqual(["c"]);
	expect(v.list("b", "/y")).toEqual([]);
	v.prune(["a"]);
	expect(v.list("b", "/x")).toEqual([]);
});
const tabs: Tab[] = Array.from({ length: 7 }, (_, i) => ({
	id: String(i),
	h: { ...fresh(), name: i === 0 ? "prod" : "host" + i },
}));
it("mantiene la terminal seleccionada y excluye sesiones cerradas y SFTP", () => {
	expect(
		panes(
			[
				...tabs,
				{ ...tabs[0], id: "x", closed: true },
				{ ...tabs[0], id: "s", kind: "SFTP" },
			],
			"6",
		).map((t) => t.id),
	).toEqual(["3", "4", "5", "6"]);
	expect(panes(tabs, "missing")).toEqual([]);
});
it("requiere confirmación y envía solo a sesiones marcadas y listas", async () => {
	render(
		<MosaicBar
			tabs={tabs.slice(0, 3)}
			ready={["0", "1"]}
			tiled
			toggle={() => {}}
		/>,
	);
	const boxes = screen.getAllByRole("checkbox");
	expect((boxes[2] as HTMLInputElement).disabled).toBe(true);
	fireEvent.click(boxes[0]);
	fireEvent.change(screen.getByRole("textbox"), {
		target: { value: "uptime" },
	});
	vi.mocked(decide).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
	const button = screen.getByText("Enviar (1)");
	fireEvent.click(button);
	await waitFor(() =>
		expect((button as HTMLButtonElement).disabled).toBe(false),
	);
	expect(invoke).not.toHaveBeenCalled();
	expect(decide).toHaveBeenCalledWith(
		expect.anything(),
		expect.stringContaining("[PROD]"),
		"Enviar",
		"danger",
	);
	fireEvent.click(button);
	await screen.findByText("Enviado a 1");
	expect(invoke).toHaveBeenCalledTimes(1);
	expect(invoke).toHaveBeenCalledWith(
		"input",
		expect.objectContaining({ id: "0", data: "uptime\r" }),
	);
});
