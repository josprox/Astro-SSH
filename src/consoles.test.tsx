// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { Containers, Sessions } from "./ObservePanel";
import { available, multiplexers } from "./observe";
import { invoke } from "./runtime";
vi.mock("./runtime", () => ({ invoke: vi.fn() }));

it("abre solo contenedores y VM activos por identificador", async () => {
	const open = vi.fn();
	vi.mocked(invoke).mockResolvedValueOnce(
		"begin docker\n123456abcdef|web|alpine|Up 2 hours\nok docker\nmissing podman\nbegin pct\n102 stopped db\nok pct\nbegin qm\n VMID NAME STATUS MEM(MB) BOOTDISK(GB) PID\n 104 api running 2048 32.00 401\n 105 other stopped 0 0 0\nok qm",
	);
	const view = render(<Containers id="host" open={open} />);
	try {
		fireEvent.click(await view.findByText("Abrir terminal"));
		expect(open).toHaveBeenCalledWith({
			engine: "docker",
			id: "123456abcdef",
			label: "Docker · web",
		});
		fireEvent.click(view.getByText("Abrir consola serie"));
		expect(open).toHaveBeenCalledWith({
			engine: "qm",
			id: "104",
			label: "Proxmox VM · api",
		});
		expect(available("podman", "abcdef123456", "Up 2 hours (Paused)")).toBe(
			false,
		);
		expect(available("pct", "102", "running")).toBe(true);
	} finally {
		view.unmount();
	}
});
it("recupera sesiones sin usar los nombres como comandos", async () => {
	const open = vi.fn();
	vi.mocked(invoke).mockResolvedValueOnce(
		"begin tmux\n$0 1 deploy data\n$not-an-id 0 ignore\nok tmux\nbegin screen\n  1345.logs (12/01/26 12:00:00) (Detached)\n  201.a (Attached)\n  300.old (Dead)\nok screen",
	);
	const view = render(<Sessions id="host" open={open} />);
	try {
		const buttons = await view.findAllByText("Retomar sesión");
		expect(buttons.length).toBe(3);
		for (const button of buttons) fireEvent.click(button);
		expect(open.mock.calls.map(([d]) => d.id)).toEqual(["$0", "1345", "201"]);
		expect(
			multiplexers(
				"begin tmux\nno server running on /tmp/tmux\nerror tmux\nmissing screen",
			).map((g) => g.status),
		).toEqual(["Sin sesiones", "No instalado"]);
	} finally {
		view.unmount();
	}
});

it("distingue el rechazo del socket de un inventario vacío y conserva sudo al abrir Docker", async () => {
	const open = vi.fn(),
		change = vi.fn();
	const denied =
		"begin docker\nWARNING: Error loading config file: permission denied\npermission denied while trying to connect to the docker API at unix:///var/run/docker.sock\nerror docker\nmissing podman\nmissing pct\nmissing qm";
	vi.mocked(invoke)
		.mockResolvedValueOnce(denied)
		.mockResolvedValueOnce(
			"begin docker\nsudo: a password is required\nerror docker",
		)
		.mockResolvedValueOnce(
			"begin docker\n123456abcdef|db|postgres|Up 1 hour\nok docker",
		);
	const view = render(<Containers id="host" open={open} changeSudo={change} />);
	try {
		await view.findByText("Permiso denegado");
		expect(view.queryByText("0")).toBeNull();
		fireEvent.click(view.getByText("Usar sudo para Docker"));
		expect(change).toHaveBeenCalledWith(true);
		view.rerender(
			<Containers key="sudo" id="host" open={open} changeSudo={change} sudo />,
		);
		const password = await view.findByPlaceholderText("Contraseña de sudo");
		fireEvent.change(password, { target: { value: "test-value" } });
		fireEvent.click(view.getByText("Consultar una vez"));
		fireEvent.click(await view.findByText("Abrir terminal"));
		expect(open).toHaveBeenCalledWith(
			expect.objectContaining({
				sudo: true,
				engine: "docker",
				id: "123456abcdef",
			}),
		);
		expect(view.getByText(/En pausa/)).toBeTruthy();
	} finally {
		view.unmount();
	}
});
