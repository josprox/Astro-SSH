// @vitest-environment jsdom
import { expect, vi, it } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { fresh } from "./model";

vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
	invoke: vi.fn(),
	isTauri: () => true,
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("./Terminal", () => ({ Console: () => null, login: vi.fn() }));

it("mantiene Túneles al elegir el servidor, conectar y volver desde la barra", async () => {
	const data = {
		hosts: [{ ...fresh(), name: "Prueba", address: "localhost", user: "test" }],
		identities: [],
		groups: [],
		snippets: [],
		settings: { theme: "dark", font: 14, lines: 5000, limit: 2, parallel: 2 },
	};
	vi.mocked(invoke).mockImplementation(async (name) =>
		name === "snapshot" ? { data, known: [], history: [] } : undefined,
	);
	document.body.innerHTML = '<div id="root"></div>';
	await import("./main");
	fireEvent.click(
		within(await screen.findByRole("navigation")).getByTitle("Túneles"),
	);
	fireEvent.click(screen.getByRole("button", { name: /Prueba/ }));
	await screen.findByText("Estableciendo la conexión SSH…");
	const button = screen.getByTitle("Túneles · test@localhost");
	const id = button.closest<HTMLElement>("[data-session]")?.dataset.session;
	expect(id).toBeTruthy();
	fireEvent(window, new CustomEvent("connected", { detail: id }));
	await screen.findByRole("button", { name: "Activar en Prueba" });
	fireEvent.click(screen.getByRole("button", { name: "Conexiones" }));
	fireEvent.click(button);
	expect(
		screen.getByRole("button", { name: "Activar en Prueba" }),
	).toBeTruthy();
	expect(document.querySelector(".insession")).toBeNull();
});
