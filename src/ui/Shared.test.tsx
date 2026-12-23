// @vitest-environment jsdom
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Server, KeyRound } from "lucide-react";
import { NavigationButton, NavigationDock } from "./Navigation";
import { TerminalKeys } from "./TerminalKeys";
afterEach(cleanup);
it("comparte destino y estado entre barra y accesos táctiles", () => {
	const go = vi.fn();
	const items = [
		["Servidores", Server],
		["Claves SSH", KeyRound],
	] as const;
	render(
		<>
			<NavigationButton destination={items[0]} page="Buscar" go={go} compact />
			<NavigationDock items={items} page="Buscar" go={go} />
		</>,
	);
	expect(
		screen.getAllByRole("button", { name: "Servidores", pressed: true }),
	).toHaveLength(2);
	fireEvent.click(screen.getByRole("button", { name: "Claves SSH" }));
	expect(go).toHaveBeenCalledWith("Claves SSH");
});
it("envía teclas al terminal elegido y permite abrir el teclado", () => {
	const input = vi.fn(),
		focus = vi.fn();
	render(<TerminalKeys input={input} focus={focus} />);
	for (const name of ["Ctrl C", "↑", "↵", "Mostrar teclado"])
		fireEvent.click(screen.getByRole("button", { name }));
	expect(input.mock.calls).toEqual([["\x03"], ["\x1b[A"], ["\r"]]);
	expect(focus).toHaveBeenCalledOnce();
});
