// @vitest-environment jsdom
import { expect, it } from "vitest";
import { isMobileClient } from "./runtime";

it.each([
	["Android 16; Pixel", 5, true],
	["iPhone; CPU iPhone OS", 5, true],
	["iPad; CPU OS", 5, true],
	["Macintosh; Intel Mac OS X", 5, true],
	["Macintosh; Intel Mac OS X", 0, false],
	["Windows NT 10.0; Win64; x64", 10, false],
	["X11; Linux x86_64", 0, false],
] as const)("detecta %s con %i puntos táctiles", (agent, points, expected) => {
	expect(isMobileClient(agent, points)).toBe(expected);
});
