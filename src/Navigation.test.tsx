// @vitest-environment jsdom
import { expect, vi, it } from "vitest";
import { screen, fireEvent, within, waitFor } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import type { Data } from "./model";

vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
	invoke: vi.fn(),
	isTauri: () => true,
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("./Terminal", () => ({ Console: () => null, login: vi.fn() }));

it("navega, guarda, filtra y elimina un servidor mediante el puente de inventario", async () => {
	let data: Data = {
		hosts: [],
		identities: [],
		groups: [],
		snippets: [],
		settings: { theme: "dark", font: 14, lines: 5000, limit: 2, parallel: 2 },
	};
	vi.mocked(invoke).mockImplementation(async (name, args) => {
		if (name === "snapshot") return { data, known: [], history: [] };
		if (name === "update" && args && "data" in args) {
			data = args.data as Data;
			return;
		}
		throw Error("Comando inesperado");
	});
	document.body.innerHTML = '<div id="root"></div>';
	await import("./main");
	await screen.findByText("Añade tu primer servidor");
	fireEvent.click(screen.getByRole("button", { name: "Servidores" }));
	await screen.findByText("Añade tu primer servidor");
	expect(
		fireEvent.contextMenu(screen.getByText("Añade tu primer servidor")),
	).toBe(false);
	expect(await screen.findByRole("menuitem", { name: "Nuevo grupo" })).toBeTruthy();
	fireEvent.keyDown(window, { key: "Escape" });
	expect(screen.queryByRole("menu")).toBeNull();
	fireEvent.click(screen.getAllByText("Nuevo servidor")[0]);
	const form = within(await screen.findByRole("dialog"));
	for (const [label, value] of [
		["Nombre", "Prueba"],
		["Hostname o IP", "localhost"],
		["Usuario", "testing"],
	]) {
		fireEvent.change(form.getByLabelText(label), { target: { value } });
	}
	const user = form.getByLabelText("Usuario") as HTMLInputElement;
	fireEvent.contextMenu(user);
	fireEvent.click(screen.getByRole("menuitem", { name: "Seleccionar todo" }));
	expect(user.selectionEnd).toBe(user.value.length);
	expect(user.selectionStart).toBe(0);
	fireEvent.click(form.getByText("Guardar servidor"));
	await screen.findByText("Eliminar servidor");
	expect(data.hosts).toHaveLength(1);
	fireEvent.contextMenu(document.querySelector(".servercell b")!);
	expect(screen.getByRole("menuitem", { name: "Abrir SFTP" })).toBeTruthy();
	fireEvent.click(screen.getByRole("menuitem", { name: "Añadir a favoritos" }));
	await waitFor(() => expect(data.hosts[0].favorite).toBe(true));
	fireEvent.contextMenu(screen.getByLabelText("Buscar en AstroSSH"));
	expect(screen.getByRole("menuitem", { name: "Pegar" })).toBeTruthy();
	fireEvent.pointerDown(document.body);
	expect(screen.queryByRole("menu")).toBeNull();
	fireEvent.change(screen.getByLabelText("Buscar en AstroSSH"), {
		target: { value: "nada" },
	});
	await screen.findByText("Sin coincidencias");
	fireEvent.click(
		within(screen.getByRole("navigation")).getByTitle("Servidores"),
	);
	fireEvent.click(screen.getByText("Eliminar servidor"));
	fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
	expect(data.hosts).toHaveLength(1);
	fireEvent.click(screen.getByText("Eliminar servidor"));
	fireEvent.click(
		within(screen.getByRole("dialog")).getByRole("button", {
			name: "Eliminar",
		}),
	);
	await waitFor(() => expect(data.hosts).toHaveLength(0));
	fireEvent.click(screen.getByTitle("Crear grupo"));
	const group = within(screen.getByRole("dialog"));
	fireEvent.change(group.getByLabelText("Nombre del grupo"), {
		target: { value: "Producción" },
	});
	fireEvent.click(group.getByRole("button", { name: "Crear grupo" }));
	await waitFor(() => expect(data.groups).toEqual(["Producción"]));
	fireEvent.click(screen.getByTitle("Crear grupo"));
	const again = within(screen.getByRole("dialog"));
	fireEvent.change(again.getByLabelText("Nombre del grupo"), {
		target: { value: "Producción" },
	});
	expect(again.getByRole("alert").textContent).toContain("Ya existe");
	expect(
		again.getByRole("button", { name: "Crear grupo" }).hasAttribute("disabled"),
	).toBe(true);
	fireEvent.click(again.getByText("Cancelar"));
	const nav = within(screen.getByRole("navigation"));
	fireEvent.click(nav.getByTitle("Inicio"));
	await screen.findByText("Transferencias");
	fireEvent.click(nav.getByTitle("Ajustes"));
	fireEvent.click(screen.getByText("Copias e importación"));
	expect(screen.getByText("Abrir copia")).toBeTruthy();
	fireEvent.contextMenu(nav.getByTitle("Claves SSH"));
	expect(
		screen.getByRole("menuitem", { name: "Importar archivo" }),
	).toBeTruthy();
	fireEvent.click(screen.getByRole("menuitem", { name: "Abrir Claves SSH" }));
	await screen.findByText("Ya tengo una clave");
	fireEvent.click(screen.getByText("Generar clave"));
	await screen.findByText("Generar clave Ed25519");
	const secret = document.querySelector<HTMLInputElement>(
		"input[type=password]",
	)!;
	fireEvent.change(secret, { target: { value: "temporal" } });
	secret.select();
	fireEvent.contextMenu(secret);
	const keyDialog = within(secret.closest<HTMLElement>(".modal")!);
	for (const name of ["Copiar", "Cortar"])
		expect(
			keyDialog.getByRole("menuitem", { name }).hasAttribute("disabled"),
		).toBe(true);
	expect(
		keyDialog.getByRole("menuitem", { name: "Pegar" }).hasAttribute("disabled"),
	).toBe(false);
	fireEvent.keyDown(window, { key: "Escape" });
	expect(screen.queryByRole("menu")).toBeNull();
	expect(secret.isConnected).toBe(true);
}, 30000);
