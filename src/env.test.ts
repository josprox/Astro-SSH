import { describe, expect, it } from "vitest";
import { classifyEnv, isDangerousCommand } from "./env";

describe("classifyEnv", () => {
	it("detecta entornos prod, staging y dev", () => {
		expect(classifyEnv({ tags: "prod, api" }).kind).toBe("prod");
		expect(classifyEnv({ name: "web-production" }).kind).toBe("prod");
		expect(classifyEnv({ group: "Staging" }).kind).toBe("staging");
		expect(classifyEnv({ tags: "dev" }).kind).toBe("dev");
		expect(classifyEnv({ name: "nas-casa", tags: "storage" }).kind).toBe(
			"none",
		);
	});
});

describe("isDangerousCommand", () => {
	it("identifica comandos potencialmente destructivos", () => {
		expect(isDangerousCommand("rm -rf /var/log/old")).toBe(true);
		expect(isDangerousCommand("systemctl restart nginx")).toBe(true);
		expect(isDangerousCommand("DROP TABLE users;")).toBe(true);
		expect(isDangerousCommand("reboot")).toBe(true);
		expect(isDangerousCommand("ls -la /var/log")).toBe(false);
		expect(isDangerousCommand("systemctl status nginx")).toBe(false);
	});
});
