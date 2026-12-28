// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { invoke } from "./runtime";
import { useUpdates } from "./Updates";

vi.mock("./runtime", () => ({
	isTauri: () => true,
	mobile: false,
	invoke: vi.fn(),
}));
const info = {
	current: "0.3.4",
	latest: "0.4.0",
	available: true,
	installer: "msi",
	url: "https://github.com/josprox/Astro-SSH/releases/tag/v0.4.0",
};

function Preview({ busy = false }) {
	const updates = useUpdates(busy);
	return (
		<>
			{updates.toast}
			{updates.panel}
		</>
	);
}

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
	localStorage.clear();
});

it("muestra el APK de Android sin ejecutar el instalador de Windows", async () => {
	vi.mocked(invoke).mockResolvedValue({
		...info,
		installer: null,
		url: "https://github.com/josprox/Astro-SSH/releases/download/v0.4.0/astro.apk",
	});
	render(<Preview />);
	fireEvent.click((await screen.findAllByText("Descargar APK"))[0]);
	expect(invoke).toHaveBeenCalledWith("open_download", { version: "0.4.0" });
	expect(screen.queryByText("Actualizar ahora")).toBeNull();
});

it("ofrece la instalación bajo demanda y respeta Más tarde", async () => {
	vi.mocked(invoke).mockResolvedValue(info);
	render(<Preview />);
	fireEvent.click(await screen.findByText("Más tarde"));
	expect(screen.queryByRole("complementary")).toBeNull();
	expect(invoke).toHaveBeenCalledTimes(1);
	fireEvent.click(screen.getByText("Actualizar ahora"));
	expect(invoke).toHaveBeenCalledWith("install_update", { version: "0.4.0" });
	await act(async () => {});
});

it("cancela la instalación programada si se abre una sesión", async () => {
	vi.useFakeTimers();
	localStorage.setItem("astro.autoInstall", "yes");
	vi.mocked(invoke).mockResolvedValue(info);
	const view = render(<Preview />);
	await act(async () => {});
	view.rerender(<Preview busy />);
	await act(async () => {
		await vi.advanceTimersByTimeAsync(31000);
	});
	expect(invoke).toHaveBeenCalledTimes(1);
});

it("solo programa la actualización al activarla y sin sesiones", async () => {
	vi.useFakeTimers();
	localStorage.setItem("astro.autoInstall", "yes");
	vi.mocked(invoke).mockResolvedValue(info);
	render(<Preview />);
	await act(async () => {});
	await act(async () => {
		await vi.advanceTimersByTimeAsync(30000);
	});
	expect(invoke).toHaveBeenCalledWith("install_update", { version: "0.4.0" });
});
