// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";

afterEach(() => {
	document.body.replaceChildren();
	vi.resetModules();
	vi.doUnmock("./main");
});

function shell() {
	document.body.innerHTML =
		'<div id="startup"><div id="startup-message"></div></div><div id="root"></div>';
	return document.getElementById("startup")!;
}

it("mantiene un diagnóstico visible si falla la carga del frontend", async () => {
	const status = shell();
	vi.doMock("./main", () => {
		throw new Error("Fallo de carga");
	});
	await import("./start");
	await waitFor(() =>
		expect(status.textContent).toContain("No se pudo iniciar AstroSSH"),
	);
	expect(status.hidden).toBe(false);
});

it("oculta el arranque cuando la aplicación ya tiene contenido", async () => {
	const status = shell();
	vi.doMock("./main", () => {
		document.getElementById("root")!.append(document.createElement("main"));
		return {};
	});
	await import("./start");
	await waitFor(() => expect(status.hidden).toBe(true));
});
