// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import {
	act,
	render,
	screen,
	fireEvent,
	waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { Console } from "./Terminal";
import { useAppearance, schemes } from "./Appearance";
import { fresh } from "./model";
const mocks = vi.hoisted(() => ({
	open: vi.fn(),
	input: vi.fn(),
	retry: vi.fn(),
	write: vi.fn(),
	dispose: vi.fn(),
	connect: vi.fn(),
	events: new Map<string, (e: { payload: unknown }) => void>(),
}));
vi.mock("@tauri-apps/api/core", () => ({
	invoke: async (name: string, args: { data?: string }) => {
		if (name === "input" && args.data) mocks.input(args);
		if (name === "connect") await mocks.connect();
	},
}));
vi.mock("@tauri-apps/api/event", () => ({
	listen: async (name: string, cb: (e: { payload: unknown }) => void) => {
		mocks.events.set(name, cb);
		return () => mocks.events.delete(name);
	},
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));
vi.mock("@xterm/xterm", () => ({
	Terminal: class {
		options = {};
		open = mocks.open;
		hasSelection = () => false;
		write = mocks.write;
		dispose = mocks.dispose;
		focus = vi.fn();
		loadAddon = vi.fn();
		onResize = vi.fn();
		onData = vi.fn();
		attachCustomKeyEventHandler = vi.fn();
	},
}));
vi.mock("@xterm/addon-fit", () => ({
	FitAddon: class {
		fit = vi.fn();
	},
}));
vi.mock("@xterm/addon-search", () => ({ SearchAddon: class {} }));
const h = { ...fresh(), name: "Local", address: "localhost", user: "dev" };
function Test() {
	const [closed, finish] = useState(false);
	const look = { ...useAppearance(), size: 14, resize: vi.fn() };
	return (
		<Console
			tab={{ id: "demo", h, closed }}
			host={h}
			active
			settings={{
				font: 14,
				lines: 500,
				theme: "dark",
				parallel: 1,
				limit: 2,
			}}
			end={() => finish(true)}
			look={look}
			history={[]}
			snippets={[
				{ id: "1", command: "pwd", name: "Carpeta", category: "" },
				{ id: "2", command: "echo {{texto}}", name: "Texto", category: "" },
			]}
			create={vi.fn()}
			close={vi.fn()}
			files={vi.fn()}
			retry={mocks.retry}
		/>
	);
}
it("aplica temas sin perder la sesión ni recrear xterm y recuerda la selección", async () => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe = vi.fn();
			disconnect = vi.fn();
		},
	);
	let resolve!: () => void;
	mocks.connect.mockReturnValue(
		new Promise<void>((r) => {
			resolve = r;
		}),
	);
	const view = render(<Test />);
	await waitFor(() => expect(mocks.connect).toHaveBeenCalledTimes(1));
	act(() => mocks.events.get("stage-demo")?.({ payload: 1 }));
	expect(screen.getByRole("status").textContent).toContain("Autenticando");
	await act(async () => resolve());
	act(() => mocks.events.get("out-demo")?.({ payload: [65] }));
	expect(mocks.write).toHaveBeenCalledOnce();
	expect(screen.getByTitle("Ejecutar Carpeta")).toBeTruthy();
	fireEvent.click(screen.getAllByTitle("Apariencia")[0]);
	for (const s of schemes.slice(1)) {
		fireEvent.click(screen.getByText(s.name, { selector: ".palettes button" }));
		expect(
			view.container
				.querySelector<HTMLElement>(".studio")
				?.style.getPropertyValue("--paper"),
		).toBe(s.background);
	}
	expect(localStorage.getItem("ferro.appearance")).toContain("Nieve");
	expect(mocks.open).toHaveBeenCalledOnce();
	expect(mocks.connect).toHaveBeenCalledOnce();
	expect(mocks.dispose).not.toHaveBeenCalled();
	view.unmount();
	expect(mocks.dispose).toHaveBeenCalledOnce();
	vi.unstubAllGlobals();
});

it("ejecuta en la pestaña activa, sustituye variables y conserva la salida tras salir", async () => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe = vi.fn();
			disconnect = vi.fn();
		},
	);
	mocks.connect.mockResolvedValue(undefined);
	const view = render(<Test />);
	await screen.findByTitle("Archivos SFTP");
	const surface = view.container.querySelector(".emulator")!;
	const area = document.createElement("textarea");
	area.className = "xterm-helper-textarea";
	surface.append(area);
	expect(fireEvent.contextMenu(area, { clientX: 990, clientY: 750 })).toBe(
		false,
	);
	expect(
		screen.getByRole("menuitem", { name: /Copiar/ }).hasAttribute("disabled"),
	).toBe(true);
	fireEvent.keyDown(window, { key: "Escape" });
	expect(screen.queryByRole("menu")).toBeNull();
	fireEvent.contextMenu(surface);
	fireEvent.click(screen.getByRole("menuitem", { name: "Snippets" }));
	fireEvent.click(screen.getByTitle("Ejecutar Carpeta"));
	expect(mocks.input).toHaveBeenCalledWith({
		id: "demo",
		data: "pwd\r",
		size: undefined,
	});
	fireEvent.click(screen.getByTitle("Ejecutar Texto"));
	expect(mocks.input).toHaveBeenCalledTimes(1);
	fireEvent.change(screen.getByLabelText("texto"), {
		target: { value: "prueba" },
	});
	fireEvent.click(screen.getByText("Ejecutar"));
	expect(mocks.input).toHaveBeenLastCalledWith({
		id: "demo",
		data: "echo prueba\r",
		size: undefined,
	});
	act(() => mocks.events.get("end-demo")?.({ payload: null }));
	expect(screen.getByText("Sesión finalizada")).toBeTruthy();
	fireEvent.click(screen.getByText("Ver salida"));
	expect(view.container.querySelector(".emulator")).toBe(surface);
	fireEvent.contextMenu(surface);
	expect(
		screen.getByRole("menuitem", { name: /Pegar/ }).hasAttribute("disabled"),
	).toBe(true);
	fireEvent.keyDown(window, { key: "Escape" });
	fireEvent.click(screen.getByText("Ver resumen"));
	fireEvent.click(screen.getByText("Reconectar"));
	expect(mocks.retry).toHaveBeenCalledOnce();
	view.unmount();
	vi.unstubAllGlobals();
}, 15000);

it("reconecta ante una caída aunque antes se hubiera desactivado y mantiene el temporizador al renderizar", async () => {
	localStorage.setItem("astro.auto_reconnect", "0");
	mocks.retry.mockClear();
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe = vi.fn();
			disconnect = vi.fn();
		},
	);
	mocks.connect.mockResolvedValue(undefined);
	const view = render(<Test />);
	try {
		await screen.findByTitle("Ejecutar Carpeta");
		vi.useFakeTimers();
		act(() =>
			mocks.events.get("end-demo")?.({ payload: "Conexión SSH perdida" }),
		);
		expect(screen.getByText("Reconectando en 3 s")).toBeTruthy();
		act(() => vi.advanceTimersByTime(2000));
		view.rerender(<Test />);
		act(() => vi.advanceTimersByTime(1000));
		expect(mocks.retry).toHaveBeenCalledOnce();
	} finally {
		view.unmount();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	}
});
