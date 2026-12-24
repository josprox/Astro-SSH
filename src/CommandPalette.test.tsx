// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CommandPalette } from "./CommandPalette";
import { fresh, type Data } from "./model";

const host = {
	...fresh(),
	name: "API Prod",
	user: "deploy",
	address: "10.0.0.5",
};
const data: Data = {
	hosts: [host],
	groups: ["Producción"],
	identities: [],
	snippets: [{ id: "s1", name: "Ver logs", category: "Ops", command: "tail -f /var/log/app.log" }],
	settings: { theme: "dark", font: 12, lines: 500, limit: 2, parallel: 2 },
};

afterEach(cleanup);

describe("CommandPalette", () => {
	it("filtra servidores y ejecuta conexión con Enter", () => {
		const connect = vi.fn();
		const close = vi.fn();
		render(
			<CommandPalette
				open
				close={close}
				data={data}
				sections={[["Servidores", null], ["Ajustes", null]]}
				connect={connect}
				go={vi.fn()}
				newHost={vi.fn()}
				openBackups={vi.fn()}
			/>,
		);
		const input = screen.getByLabelText("Buscar comando o servidor");
		fireEvent.change(input, { target: { value: "API Prod" } });
		fireEvent.keyDown(input, { key: "Enter" });
		expect(close).toHaveBeenCalledTimes(1);
		expect(connect).toHaveBeenCalledWith(host);
	});

	it("cierra con Escape", () => {
		const close = vi.fn();
		render(
			<CommandPalette
				open
				close={close}
				data={data}
				sections={[["Servidores", null]]}
				connect={vi.fn()}
				go={vi.fn()}
				newHost={vi.fn()}
				openBackups={vi.fn()}
			/>,
		);
		fireEvent.keyDown(screen.getByLabelText("Buscar comando o servidor"), {
			key: "Escape",
		});
		expect(close).toHaveBeenCalledTimes(1);
	});
});
