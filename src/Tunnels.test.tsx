// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
