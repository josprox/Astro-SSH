// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { useTunnelMonitor } from "./tunnelMonitor";
import { fresh, type Tab } from "./model";
import { invoke } from "./runtime";

vi.mock("./runtime", () => ({
	invoke: vi.fn(),
	listen: vi.fn(async () => () => {}),
}));
const call = vi.mocked(invoke);
const tab: Tab = { h: { ...fresh(), name: "Uno" }, id: "a" };
const rule = {
	id: "a",
	kind: "local",
	bind: 12345,
	port: 80,
	target: "127.0.0.1",
};
beforeEach(() => {
	vi.useFakeTimers();
	call.mockImplementation(async (cmd) =>
		cmd === "check_tunnel" ? "ok" : undefined,
	);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
});
async function setup() {
	const hook = renderHook(
		({ live, retained }: { live: Tab[]; retained: Tab[] }) =>
			useTunnelMonitor(live, retained),
		{ initialProps: { live: [tab], retained: [] as Tab[] } },
	);
	await act(async () => hook.result.current.monitor.change(rule, true));
	return hook;
}
const tick = async (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
it("al volver de suspensión comprueba una sola vez los túneles pendientes", async () => {
	const { result } = await setup();
	vi.setSystemTime(Date.now() + 65000);
	await act(async () => {
		window.dispatchEvent(new Event("pageshow"));
		window.dispatchEvent(new Event("pageshow"));
	});
	expect(call).toHaveBeenCalledTimes(2);
	expect(result.current.entries[0].status).toBe("healthy");
	await tick(10000);
	expect(call).toHaveBeenCalledTimes(3);
});
it("reabre la escucha perdida y avisa solo al caer y al recuperarse", async () => {
	const { result } = await setup();
	call.mockResolvedValueOnce("missing");
	await tick(10000);
	expect(result.current.entries[0].installed).toBe(false);
	expect(result.current.events[0].down).toBe(true);
	call.mockRejectedValueOnce("Puerto ocupado");
	await tick(3000);
	expect(result.current.events).toHaveLength(1);
	await tick(5999);
	expect(call).toHaveBeenCalledTimes(3);
	await tick(1);
	expect(call).toHaveBeenNthCalledWith(4, "tunnel", { ...rule, start: true });
	expect(result.current.events.map((e) => e.down)).toEqual([false, true]);
	expect(result.current.entries[0].status).toBe("healthy");
});
it("conserva la escucha si el destino no responde y deja de sondear al desactivar", async () => {
	const { result } = await setup();
	call.mockRejectedValueOnce("Destino sin respuesta");
	await tick(10000);
	await tick(3000);
	expect(call).toHaveBeenLastCalledWith(
		"check_tunnel",
		expect.objectContaining({ protocol: "repair", open: false }),
	);
	expect(call.mock.calls.filter(([cmd]) => cmd === "tunnel")).toHaveLength(1);
	await act(async () => result.current.monitor.change(rule, false));
	await tick(90000);
	expect(call).toHaveBeenCalledTimes(4);
	expect(result.current.entries).toHaveLength(0);
});
it("espera la reconexión SSH y recupera incluso una regla temporal en su propia sesión", async () => {
	const { result, rerender } = await setup();
	rerender({
		live: [{ ...tab, id: "other" }],
		retained: [{ ...tab, closed: true }],
	});
	expect(result.current.entries[0].status).toBe("waiting");
	await tick(60000);
	expect(call).toHaveBeenCalledTimes(1);
	rerender({ live: [{ ...tab, id: "new", tunnelOwner: "a" }], retained: [] });
	await tick(1);
	expect(call).toHaveBeenNthCalledWith(2, "tunnel", {
		...rule,
		id: "new",
		start: true,
	});
	expect(result.current.events.map((e) => e.down)).toEqual([false, true]);
	rerender({ live: [], retained: [] });
	await tick(90000);
	expect(call).toHaveBeenCalledTimes(3);
});
it("permite cancelar la recuperación iniciada por un cierre inesperado", async () => {
	const { result } = await setup();
	act(() =>
		result.current.monitor.ended("a", "local", 12345, "Escucha cerrada"),
	);
	await act(async () => result.current.monitor.change(rule, false));
	await tick(60000);
	expect(call).toHaveBeenCalledTimes(1);
	expect(result.current.events).toHaveLength(1);
});
