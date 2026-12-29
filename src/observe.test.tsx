// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { render, act, fireEvent } from "@testing-library/react";
import { sample, inventory, rates, directory } from "./observe";
import { MonitorPanel } from "./ObservePanel";
import { invoke } from "./runtime";
vi.mock("./runtime", () => ({ invoke: vi.fn() }));
const raw =
	"cpu 10 0 10 80 0 0 0 0 1 0\nMemTotal: 1000\nMemAvailable: 400\ndisk 200 80\nnet 20 30\ntime 4";
it("calcula tasas por tiempo del servidor y descarta reinicios", () => {
	const first = sample(raw);
	expect(first.used).toBe(600);
	expect(first.ticks).toBe(100);
	expect(rates(first)).toEqual({});
	const next = { ...first, ticks: 200, idle: 130, time: 6, net: [60, 50] };
	expect(rates(next, first)).toEqual({ cpu: 50, rx: 20, tx: 10 });
	expect(rates(first, next)).toEqual({});
	expect(() => sample("permission denied")).toThrow();
});
it("distingue motores ausentes, denegados, vacíos y contenedores parados", () => {
	const [docker, podman, pct] = inventory(
		"begin docker\nabc123|db|postgres:17|Exited (0)\nok docker\nmissing podman\nbegin pct\nVMID Status Lock Name\n103 running     web\nok pct",
	);
	expect(docker.items[0]).toMatchObject({ name: "db", state: "Exited (0)" });
	expect(podman.status).toBe("No instalado");
	expect(pct.items[0]).toMatchObject({ id: "103", name: "web" });
	const failed = inventory(
		"begin docker\nerror docker\nbegin podman\nok podman",
	);
	expect(failed[0].status).toContain("Sin acceso");
	expect(failed[1].status).toBe("Sin contenedores");
});
it("acepta OSC 7 local a la sesión y rechaza rutas ambiguas", () => {
	expect(directory("file://HOST/a%20b/%25", "host")).toBe("/a b/%");
	expect(directory("file:///tmp", "10.0.0.1")).toBe("/tmp");
	for (const data of [
		"file://other/tmp",
		"file:///a/%2e%2e/x",
		"file:///a%00",
		"file:////share",
		"file:///%ff",
		"https://host/tmp",
	])
		expect(directory(data, "host")).toBeUndefined();
});
it("pausa y termina el muestreo sin enviar datos a la terminal", async () => {
	vi.useFakeTimers();
	vi.mocked(invoke).mockResolvedValue(raw);
	const view = render(<MonitorPanel id="a" />);
	try {
		await act(() => vi.advanceTimersByTimeAsync(3100));
		expect(invoke).toHaveBeenCalledTimes(2);
		expect(invoke).toHaveBeenCalledWith("observe", {
			id: "a",
			query: "metrics",
		});
		fireEvent.click(view.getByTitle("Pausar"));
		await act(() => vi.advanceTimersByTimeAsync(9000));
		expect(invoke).toHaveBeenCalledTimes(2);
		fireEvent.click(view.getByTitle("Reanudar"));
		await act(() => vi.advanceTimersByTimeAsync(1));
		view.unmount();
		await vi.advanceTimersByTimeAsync(9000);
		expect(invoke).toHaveBeenCalledTimes(3);
	} finally {
		view.unmount();
		vi.useRealTimers();
	}
});
