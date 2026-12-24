// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import {
	fireEvent,
	render,
	screen,
	cleanup,
	waitFor,
} from "@testing-library/react";
import { IdentityForm } from "./Keyring";
import { HostForm, Backups } from "./Forms";
import { invoke } from "@tauri-apps/api/core";
import { fresh, type Data } from "./model";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const host = { ...fresh(), name: "Test", user: "dev", address: "localhost" };
const data: Data = {
	groups: [],
	hosts: [host],
	snippets: [],
	identities: [],
	settings: { theme: "dark", lines: 500, font: 12, limit: 2, parallel: 2 },
};
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});
it("guarda el puerto predeterminado y el favorito", () => {
	const save = vi.fn(async () => {});
	render(<HostForm host={host} d={data} save={save} add={vi.fn()} />);
	fireEvent.click(screen.getByLabelText("Favorito"));
	fireEvent.click(screen.getByText("Guardar servidor"));
	expect(save).toHaveBeenCalledWith(
		{ ...host, favorite: true, port: 22 },
		false,
	);
});
it("envía el secreto únicamente al comando identity", async () => {
	vi.mocked(invoke).mockResolvedValue("");
	const done = vi.fn(async () => {});
	render(
		<IdentityForm
			item={{ name: "test", id: "", kind: "password" }}
			done={done}
		/>,
	);
	fireEvent.change(screen.getByLabelText("Contraseña"), {
		target: { value: "dummy" },
	});
	fireEvent.click(screen.getByText("Guardar identidad"));
	await waitFor(() => expect(done).toHaveBeenCalled());
	expect(invoke).toHaveBeenCalledWith("identity", {
		action: "save",
		item: { name: "test", id: "", kind: "password" },
		password: "dummy",
	});
});
it("omite duplicados y espera confirmación al restaurar", async () => {
	vi.mocked(invoke).mockResolvedValue({ data, count: 0 });
	render(<Backups d={data} refresh={vi.fn()} />);
	fireEvent.click(screen.getByText("Abrir copia"));
	await screen.findByText(/duplicado/);
	expect(invoke).toHaveBeenCalledTimes(1);
	fireEvent.click(screen.getByText("Confirmar importación"));
	await waitFor(() =>
		expect(invoke).toHaveBeenCalledWith("restore", {
			hosts: [],
			extras: true,
			settings: false,
		}),
	);
});
it("incluye claves privadas SSH por defecto al exportar FSH y muestra claves faltantes al abrir copia", async () => {
	vi.mocked(invoke).mockResolvedValue({
		data,
		count: 1,
		keysIncluded: 0,
		keysMissing: 2,
		passwordsIncluded: 1,
	});
	render(<Backups d={data} refresh={vi.fn()} />);
	fireEvent.click(screen.getByRole("button", { name: /FSH/i }));
	const checkbox = screen.getByLabelText(
		/Incluir también las claves privadas/i,
	) as HTMLInputElement;
	expect(checkbox.checked).toBe(true);
	fireEvent.click(screen.getByText("Abrir copia"));
	await screen.findByText(/Faltan 2 clave\(s\) SSH privadas/i);
	expect(
		screen.getByText(/\(0 claves SSH, 1 contraseñas\)/i),
	).toBeTruthy();
});
