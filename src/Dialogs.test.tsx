// @vitest-environment jsdom
import { it, expect } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { DialogHost, decide, askText } from "./Dialogs";
it("mantiene separadas las decisiones pendientes y cancela la verificación SSH con Escape", async () => {
	const view = render(<DialogHost />);
	let trust!: Promise<boolean>, path!: Promise<string | null>;
	act(() => {
		trust = decide(
			"Verificar servidor SSH",
			"Huella de prueba",
			"Confiar y guardar",
			"ssh",
		);
		path = askText({
			title: "Guardar como",
			field: "Ruta",
			initial: "prueba.txt",
			accept: "Guardar",
		});
	});
	expect(screen.getByText("Huella de prueba")).toBeTruthy();
	expect(screen.queryByText("Guardar como")).toBeNull();
	fireEvent.keyDown(document, { key: "Escape" });
	await expect(trust).resolves.toBe(false);
	expect(
		((await screen.findByLabelText("Ruta")) as HTMLInputElement).value,
	).toBe("prueba.txt");
	fireEvent.click(screen.getByText("Guardar"));
	await expect(path).resolves.toBe("prueba.txt");
	expect(screen.queryByRole("dialog")).toBeNull();
	view.unmount();
});
