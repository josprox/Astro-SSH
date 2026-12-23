// @vitest-environment jsdom
import { it, vi, expect, afterEach } from "vitest";
import {
	render,
	screen,
	fireEvent,
	waitFor,
	cleanup,
} from "@testing-library/react";
import { IdentityForm, Vault } from "./Keyring";
import { fresh } from "./model";
import { invoke } from "@tauri-apps/api/core";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});
const picked = {
	token: "single-use",
	name: "example-v5-private.ppk",
	format: "PuTTY · PPK 3",
	locked: true,
};
const item = { name: "", id: "", kind: "key" };
it("conserva la selección y permite corregir la frase sin volver a buscar el archivo", async () => {
	const done = vi.fn(async () => {});
	vi.mocked(invoke)
		.mockRejectedValueOnce("Frase inválida")
		.mockResolvedValue("");
	render(
		<IdentityForm
			item={item}
			done={done}
			initial="import"
			picked={picked}
			hosts={[{ ...fresh(), name: "Servidor", id: "target" }]}
		/>,
	);
	expect(screen.getByDisplayValue("example-v5-private")).toBeTruthy();
	fireEvent.change(screen.getByRole("combobox"), {
		target: { value: "target" },
	});
	const input = screen.getByLabelText("Frase de acceso del archivo");
	fireEvent.change(input, { target: { value: "bad" } });
	fireEvent.click(screen.getByText("Importar clave"));
	await screen.findByText("Frase inválida");
	expect(done).not.toHaveBeenCalled();
	fireEvent.change(input, { target: { value: "example" } });
	fireEvent.click(screen.getByText("Importar clave"));
	await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
	expect(invoke).toHaveBeenCalledWith("identity", {
		action: "import",
		item: { ...item, name: "example-v5-private" },
		password: "example",
		token: picked.token,
		host: "target",
	});
});
it("abre el selector directamente desde Claves SSH", () => {
	const launch = vi.fn();
	render(
		<Vault
			keys
			query=""
			identities={[]}
			hosts={[]}
			launch={launch}
			view={vi.fn()}
			busy={false}
			refresh={vi.fn()}
			assign={vi.fn()}
		/>,
	);
	fireEvent.click(screen.getByText("Importar archivo"));
	expect(launch).toHaveBeenCalledWith("import");
});
it("descarta la clave pendiente al cancelar", () => {
	const view = render(
		<IdentityForm
			item={item}
			initial="import"
			done={vi.fn()}
			picked={picked}
		/>,
	);
	view.unmount();
	expect(invoke).toHaveBeenCalledWith("discard_key", { token: picked.token });
});
