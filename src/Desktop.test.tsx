// @vitest-environment jsdom
import { expect, it } from "vitest";
import { quickTarget, ServerMark } from "./Desktop";
import { fresh } from "./model";
import { render, screen } from "@testing-library/react";
it("interpreta destinos explícitos y rechaza parámetros de shell", () => {
	expect(quickTarget("dev@ssh.local")).toEqual({
		user: "dev",
		address: "ssh.local",
		port: 22,
	});
	expect(quickTarget("ssh user@[::1]:2222")).toEqual({
		user: "user",
		address: "::1",
		port: 2222,
	});
	expect(quickTarget("dev@ssh.local; id")).toBeUndefined();
	expect(quickTarget("dev@ssh.local:65536")).toBeUndefined();
});
it("identifica el SO detectado y tiene una alternativa genérica", () => {
	const h = fresh();
	const v = render(<ServerMark host={h} />);
	expect(screen.getByTitle("SSH")).toBeTruthy();
	v.rerender(<ServerMark host={{ ...h, os: "Debian" }} />);
	expect(screen.getByTitle("Debian").textContent).toBe("De");
});
