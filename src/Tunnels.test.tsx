// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
	waitFor,
} from "@testing-library/react";
import { Tunnels } from "./Tunnels";
import { invoke } from "@tauri-apps/api/core";
import { fresh, type Tab } from "./model";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => {}) }));
vi.mock("@tauri-apps/api/event", () => ({
	listen: vi.fn(async () => () => {}),
}));

afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.clearAllMocks();
});

describe("Tunnels", () => {
	it("comprueba y copia únicamente la dirección de escucha y pide abrir la web al motor", async () => {
		const writeText = vi.fn(async () => {});
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		render(<Tunnels tab={a} tabs={[a]} />);
		fireEvent.click(screen.getByText("Usar ejemplo"));
		fireEvent.click(screen.getByText("Activar en Uno"));
		await screen.findByText("Probar");
		expect(screen.queryByText("Abrir en navegador")).toBeNull();
		fireEvent.change(screen.getByLabelText("Protocolo de prueba"), {
			target: { value: "http" },
		});
		fireEvent.click(screen.getByText("Copiar dirección"));
		await screen.findByText("Copiada");
		expect(writeText).toHaveBeenCalledWith("http://127.0.0.1:8080");
		vi.mocked(invoke).mockRejectedValueOnce("Sin respuesta web");
		fireEvent.click(screen.getByText("Probar"));
		await screen.findByText("Sin respuesta web");
		expect(invoke).toHaveBeenLastCalledWith("check_tunnel", {
			id: "a",
			kind: "local",
			bind: 8080,
			protocol: "http",
			open: false,
		});
		vi.mocked(invoke).mockResolvedValueOnce("HTTP 200");
		fireEvent.click(screen.getByText("Abrir en navegador"));
		await screen.findByText("HTTP 200");
		expect(invoke).toHaveBeenLastCalledWith("check_tunnel", {
			id: "a",
			kind: "local",
			bind: 8080,
			protocol: "http",
			open: true,
		});
		Reflect.deleteProperty(navigator, "clipboard");
	});
	const a: Tab = { id: "a", h: { ...fresh(), id: "one", name: "Uno" } };
	const b: Tab = { id: "b", h: { ...fresh(), id: "two", name: "Dos" } };
	const preset = {
		key: "one:local:8080",
		hostId: "one",
		hostName: "Uno",
		kind: "local",
		bind: 8080,
		target: "127.0.0.1",
		port: 80,
		autoStart: true,
	};
	it("agrupa los túneles de sesiones conectadas y usa el servidor elegido en el ejemplo remoto", async () => {
		localStorage.setItem("astro.tunnel_presets", JSON.stringify([preset]));
		const view = render(<Tunnels tabs={[]} hosts={[a.h, b.h]} />);
		view.rerender(<Tunnels tab={a} tabs={[a, b]} />);
		const panel = within(
			screen.getByText("Túneles activos").closest("section")!,
		);
		await panel.findByText("Local");
		fireEvent.change(screen.getByLabelText("Servidor SSH"), {
			target: { value: "two" },
		});
		fireEvent.click(screen.getByText("Remoto"));
		expect(screen.getByText("Compartir una web de tu PC con Dos")).toBeTruthy();
		fireEvent.click(screen.getByText("Usar ejemplo"));
		expect(invoke).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByText("Activar en Dos"));
		await panel.findByText("Remoto");
		expect(panel.getByText("En el servidor")).toBeTruthy();
		expect(panel.getAllByLabelText("Protocolo de prueba")).toHaveLength(1);
		expect(invoke).toHaveBeenLastCalledWith("tunnel", {
			id: "b",
			kind: "remote",
			bind: 8080,
			target: "127.0.0.1",
			port: 80,
			start: true,
		});
		expect(panel.getByText("Uno")).toBeTruthy();
		expect(panel.getByText("Dos")).toBeTruthy();
		view.rerender(<Tunnels tab={b} tabs={[b]} />);
		expect(panel.queryByText("Uno")).toBeNull();
		expect(panel.getByText("Dos")).toBeTruthy();
	});
	it("edita una regla sin conexión, evita duplicados y conserva el original al cancelar", () => {
		const other = { ...preset, key: "one:local:9000", bind: 9000 };
		localStorage.setItem(
			"astro.tunnel_presets",
			JSON.stringify([preset, other]),
		);
		render(<Tunnels tabs={[]} hosts={[a.h, b.h]} />);
		fireEvent.click(screen.getAllByText("Editar")[0]);
		fireEvent.change(screen.getByLabelText("Puerto de escucha"), {
			target: { value: "9000" },
		});
		fireEvent.click(screen.getByText("Guardar cambios"));
		expect(screen.getByRole("alert").textContent).toContain("Ya hay");
		fireEvent.click(screen.getByText("Cancelar"));
		expect(JSON.parse(localStorage.getItem("astro.tunnel_presets")!)).toEqual([
			preset,
			other,
		]);
		fireEvent.click(screen.getAllByText("Editar")[0]);
		fireEvent.change(screen.getByLabelText("Servidor SSH"), {
			target: { value: "two" },
		});
		fireEvent.change(screen.getByLabelText("Puerto de destino"), {
			target: { value: "81" },
		});
		fireEvent.click(screen.getByText("Guardar cambios"));
		expect(JSON.parse(localStorage.getItem("astro.tunnel_presets")!)).toEqual([
			{
				...preset,
				hostId: "two",
				hostName: "Dos",
				key: "two:local:8080",
				port: 81,
			},
			other,
		]);
		expect(invoke).not.toHaveBeenCalled();
	});
	it("invierte los extremos en remoto y oculta el destino para SOCKS5", async () => {
		const tab: Tab = { id: "demo", h: { ...fresh(), name: "Prueba" } };
		const view = render(<Tunnels tab={tab} tabs={[tab]} />);
		const nodes = () =>
			Array.from(
				view.container.querySelectorAll(".tunnelMap strong"),
				(el) => el.textContent,
			);
		expect(nodes()).toEqual(["Este equipo", "Prueba"]);
		fireEvent.click(screen.getByRole("button", { name: "Remoto" }));
		expect(nodes()).toEqual(["Prueba", "Este equipo"]);
		fireEvent.change(screen.getByLabelText("Puerto de escucha"), {
			target: { value: "1080" },
		});
		expect(screen.getByText("127.0.0.1:1080")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "SOCKS5" }));
		expect(screen.queryByLabelText("Destino")).toBeNull();
		fireEvent.click(screen.getByText("Guardar regla"));
		fireEvent.click(screen.getByText("Activar en Prueba"));
		await screen.findByText("Desactivar");
		expect(invoke).toHaveBeenCalledWith("tunnel", {
			id: "demo",
			kind: "dynamic",
			bind: 1080,
			target: "",
			port: 1,
			start: true,
		});
		expect(localStorage.getItem("astro.tunnel_presets")).toBeNull();
	});
	it("guarda una regla de túnel por host en localStorage y permite eliminarla", async () => {
		const tab: Tab = {
			id: "sess-1",
			h: { ...fresh(), name: "DB", address: "10.0.0.2", user: "root" },
		};
		render(<Tunnels tab={tab} tabs={[tab]} />);
		fireEvent.change(screen.getByLabelText("Puerto de escucha"), {
			target: { value: "5432" },
		});
		fireEvent.change(screen.getByLabelText("Puerto de destino"), {
			target: { value: "5432" },
		});
		fireEvent.click(screen.getByText("Activar en DB"));
		await waitFor(() =>
			expect(invoke).toHaveBeenCalledWith("tunnel", {
				id: "sess-1",
				kind: "local",
				bind: 5432,
				target: "127.0.0.1",
				port: 5432,
				start: true,
			}),
		);
		await screen.findByText("Reglas guardadas");
		expect(localStorage.getItem("astro.tunnel_presets")).toContain("5432");
		fireEvent.click(screen.getByText("Eliminar"));
		expect(screen.queryByText("Reglas guardadas")).toBeNull();
	});
});
