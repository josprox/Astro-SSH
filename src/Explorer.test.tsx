// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { render, fireEvent, waitFor } from "@testing-library/react";
import { Explorer } from "./Explorer";
import { fresh } from "./model";
const remote = vi.hoisted(() =>
	vi.fn(
		async (
			_cmd: string,
			{ request }: { request?: { op: string; path: string }; dir?: boolean },
		): Promise<unknown> =>
			request?.op === "read"
				? "original"
				: {
						path: request?.path,
						files: [
							{
								path: "/a/config",
								name: "config",
								dir: false,
								time: 123,
								size: 8,
								mode: "644",
							},
						],
					},
	),
);
const device = vi.hoisted(() => ({ mobile: false }));
vi.mock("./runtime", () => ({
	get mobile() {
		return device.mobile;
	},
	invoke: remote,
	listen: vi.fn(),
}));
vi.mock("@tauri-apps/api/window", () => ({
	getCurrentWindow: () => ({ onCloseRequested: async () => () => {} }),
}));
vi.mock("@uiw/react-codemirror", () => ({
	default: ({
		value,
		onChange,
	}: {
		value: string;
		onChange: (s: string) => void;
	}) => (
		<textarea
			aria-label="editor"
			value={value}
			onChange={(e) => onChange(e.target.value)}
		/>
	),
}));
it("sigue solo la sesión elegida, espera mientras se edita y respeta la pausa", async () => {
	localStorage.setItem("astro.sftp_show_local", "0");
	const h = { ...fresh(), name: "test", user: "ana", address: "host" };
	const show = (cwd: string, visible = true, follow = true) => (
		<Explorer
			current="one"
			target="two"
			visible={visible}
			hosts={[h]}
			tabs={[
				{ id: "one", h, cwd: "/other", follow: true },
				{ id: "two", h, cwd, follow },
			]}
			limit={1}
			theme="dark"
			onConnectHost={vi.fn()}
			refresh={vi.fn()}
		/>
	);
	const view = render(show("/a"));
	const file = await view.findByText("config");
	expect(remote).toHaveBeenCalledTimes(1);
	expect(remote).toHaveBeenCalledWith(
		"remote",
		expect.objectContaining({
			id: "two",
			request: expect.objectContaining({ path: "/a" }),
		}),
	);
	fireEvent.doubleClick(file);
	const editor = await view.findByLabelText("editor");
	fireEvent.change(editor, { target: { value: "borrador" } });
	view.rerender(show("/b"));
	expect((editor as HTMLTextAreaElement).value).toBe("borrador");
	expect(remote).toHaveBeenCalledTimes(2);
	fireEvent.change(editor, { target: { value: "original" } });
	fireEvent.click(view.getByTitle("Cerrar editor"));
	await waitFor(() => expect(remote).toHaveBeenCalledTimes(3));
	expect(remote).toHaveBeenLastCalledWith(
		"remote",
		expect.objectContaining({
			id: "two",
			request: expect.objectContaining({ path: "/b" }),
		}),
	);
	view.rerender(show("/c", false));
	view.rerender(show("/d", true, false));
	expect(remote).toHaveBeenCalledTimes(3);
	view.unmount();
});

it("en móvil abre un selector a la vez para archivos y carpetas", async () => {
	device.mobile = true;
	let finish!: () => void;
	const first = new Promise<void>((resolve) => {
		finish = resolve;
	});
	const requests: boolean[] = [];
	const original = remote.getMockImplementation()!;
	remote.mockImplementation(async (cmd, args) => {
		if (cmd === "transfer") {
			requests.push(Boolean(args.dir));
			if (requests.length === 1) await first;
			return "ok";
		}
		return original(cmd, args);
	});
	const h = { ...fresh(), name: "test", user: "ana", address: "host" };
	const view = render(
		<Explorer
			current="one"
			target="one"
			visible
			hosts={[h]}
			tabs={[{ id: "one", h }]}
			limit={3}
			theme="dark"
			onConnectHost={vi.fn()}
			refresh={vi.fn()}
		/>,
	);
	try {
		await view.findByText("config");
		expect(view.queryByTitle("Mostrar/ocultar explorador local")).toBeNull();
		fireEvent.click(view.getByTitle("Subir archivo"));
		await waitFor(() => expect(requests).toEqual([false]));
		fireEvent.click(view.getByTitle("Subir carpeta"));
		fireEvent.click(view.getByText("Transferencias"));
		await view.findByText(/^Pendiente ·/);
		expect(requests).toEqual([false]);
		finish();
		await waitFor(() => expect(requests).toEqual([false, true]));
	} finally {
		finish();
		view.unmount();
		remote.mockImplementation(original);
		device.mobile = false;
	}
});
