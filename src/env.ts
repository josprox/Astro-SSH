export type EnvKind = "prod" | "staging" | "dev" | "none";

export type EnvBadge = {
	kind: EnvKind;
	label: string;
	color: string;
};

export function classifyEnv(host: {
	tags?: string;
	name?: string;
	group?: string;
}): EnvBadge {
	const text = `${host.tags ?? ""} ${host.name ?? ""} ${host.group ?? ""}`
		.toLowerCase()
		.trim();
	const has = (re: RegExp) => re.test(text);
	if (has(/\b(prod|production|producción|produccion)\b/)) {
		return { kind: "prod", label: "PROD", color: "#f87171" };
	}
	if (has(/\b(staging|stage|preprod|qa)\b/)) {
		return { kind: "staging", label: "STAGING", color: "#fbbf24" };
	}
	if (has(/\b(dev|development|local|desarrollo|sandbox)\b/)) {
		return { kind: "dev", label: "DEV", color: "#34d399" };
	}
	return { kind: "none", label: "", color: "" };
}

const DANGER_PATTERNS = [
	/\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)\b/i,
	/\bsystemctl\s+(stop|restart|disable|mask)\b/i,
	/\b(reboot|shutdown|poweroff|halt)\b/i,
	/\bdrop\s+(table|database|schema)\b/i,
	/\bmkfs(\.[a-z0-9]+)?\b/i,
	/\bdd\s+if=/i,
	/:\(\)\s*\{/,
];

export function isDangerousCommand(command: string): boolean {
	return DANGER_PATTERNS.some((pattern) => pattern.test(command));
}

export const HEALTH_CHECK_CMD =
	"uname -sr; uptime; (free -h 2>/dev/null || vm_stat 2>/dev/null | head -n 5 || true); df -h /";
