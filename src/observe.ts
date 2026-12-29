// Append to Bash's existing prompt hooks. The path is data, never shell code.
export const bashIntegration = String.raw`__astro_pwd() { [[ "$PWD" =~ [[:cntrl:]] ]] || printf '\033]7;file://%s\007' "${"${PWD//%/%25}"}"; }; PROMPT_COMMAND+=(__astro_pwd)`;

export function sample(text: string) {
	const fields = new Map<string, number[]>();
	for (const line of text.trim().split(/\r?\n/)) {
		const [tag, ...parts] = line.trim().split(/\s+/);
		const values = parts.map(Number);
		if (values.every((n) => Number.isFinite(n) && n >= 0))
			fields.set(tag, values);
	}
	const cpu = fields.get("cpu")?.slice(0, 8);
	const total = fields.get("MemTotal:")?.[0],
		available = fields.get("MemAvailable:")?.[0];
	const time = fields.get("time")?.[0],
		net = fields.get("net"),
		disk = fields.get("disk");
	if (
		!cpu ||
		cpu.length < 4 ||
		!total ||
		available === undefined ||
		available > total ||
		time === undefined
	)
		throw Error("Se necesita Linux con /proc y MemAvailable.");
	return {
		time,
		total,
		used: total - available,
		disk: disk?.length === 2 && disk[0] > 0 ? disk : undefined,
		ticks: cpu.reduce((a, b) => a + b, 0),
		idle: cpu[3] + (cpu[4] ?? 0),
		net,
	};
}
export type Sample = ReturnType<typeof sample>;
export function rates(now: Sample, prev?: Sample) {
	if (!prev || now.time <= prev.time) return {};
	const ticks = now.ticks - prev.ticks,
		idle = now.idle - prev.idle;
	const speed = (i: number) => {
		const a = now.net?.[i],
			b = prev.net?.[i];
		return a !== undefined && b !== undefined && a >= b
			? (a - b) / (now.time - prev.time)
			: undefined;
	};
	return {
		cpu:
			ticks > 0 && idle >= 0 && idle <= ticks
				? (100 * (ticks - idle)) / ticks
				: undefined,
		rx: speed(0),
		tx: speed(1),
	};
}

export function inventory(text: string) {
	const groups = [];
	for (const engine of ["docker", "podman", "pct", "qm"] as const) {
		const lines = text.split(/\r?\n/);
		const start = lines.indexOf("begin " + engine),
			end = lines.indexOf("ok " + engine, start + 1);
		const items = [];
		if (start >= 0 && end > start)
			for (const line of lines.slice(start + 1, end)) {
				if (engine === "qm") {
					const match = line
						.trim()
						.match(
							/^(\d+)\s+(\S+)\s+(running|stopped|paused|suspended|unknown)\b/i,
						);
					if (match)
						items.push({
							id: match[1],
							name: match[2],
							state: match[3],
							image: "",
						});
				} else if (engine === "pct") {
					const match = line
						.trim()
						.match(
							/^(\d+)\s+(running|stopped|paused|mounted|unknown)\s+.*?(\S+)$/i,
						);
					if (match)
						items.push({
							id: match[1],
							state: match[2],
							name: match[3],
							image: "",
						});
				} else {
					const [id, name, image, state] = line.split("|");
					if (/^[a-f0-9]{6,64}$/i.test(id) && name && state)
						items.push({ id, name, image, state });
				}
			}
		const failed = lines.indexOf("error " + engine, start + 1);
		const diagnostic =
			start >= 0 && failed > start
				? lines.slice(start + 1, failed).join(" ")
				: "";
		const passwordRequired =
			/password is required|password.*incorrect|incorrect password|no password was provided|a terminal is required|se requiere una contraseña|contraseña incorrecta/i.test(
				diagnostic,
			);
		const denied =
			/permission denied|access denied|not allowed|not in the sudoers|operation not permitted/i.test(
				diagnostic,
			);
		const status = lines.includes("missing " + engine)
			? "No instalado"
			: passwordRequired
				? "sudo requiere autenticación. Comprueba la contraseña."
				: denied
					? "Permiso denegado"
					: /cannot connect|connection refused|daemon running/i.test(diagnostic)
						? "Servicio inaccesible"
						: start < 0 || end < 0
							? "Sin acceso o servicio inactivo"
							: items.length
								? ""
								: engine === "qm"
									? "Sin máquinas virtuales"
									: "Sin contenedores";
		groups.push({
			kind: engine,
			passwordRequired,
			denied,
			known: start >= 0 && end > start,
			engine:
				engine === "qm"
					? "Proxmox VM"
					: engine === "pct"
						? "Proxmox LXC"
						: engine === "docker"
							? "Docker"
							: "Podman",
			status,
			items,
		});
	}
	if (!/^(begin|missing) (docker|podman|pct|qm)\r?$/m.test(text))
		throw Error("El servidor no admite la detección de contenedores.");
	return groups;
}

export function available(kind: string, id: string, state: string) {
	if (kind === "docker" || kind === "podman")
		return (
			/^[a-f0-9]{12,64}$/i.test(id) &&
			/^(up|running)\b/i.test(state) &&
			!/\bpaused\b/i.test(state)
		);
	return /^[1-9]\d{0,9}$/.test(id) && /^running$/i.test(state);
}

export function multiplexers(text: string) {
	const lines = text.split(/\r?\n/);
	return (["tmux", "screen"] as const).map((kind) => {
		const start = lines.indexOf("begin " + kind);
		const end = lines.findIndex(
			(line, i) =>
				i > start && (line === "ok " + kind || line === "error " + kind),
		);
		const rows = start >= 0 && end > start ? lines.slice(start + 1, end) : [];
		const items: { id: string; name: string; state: string }[] = [];
		for (const line of rows) {
			if (kind === "tmux") {
				const m = line.match(/^(\$\d{1,10}) (\d+) (.+)$/);
				if (m)
					items.push({
						id: m[1],
						name: m[3],
						state:
							m[2] === "0" ? "Desconectada" : "Clientes conectados · " + m[2],
					});
			} else {
				const m = line
					.trim()
					.match(
						/^([1-9]\d{0,9})\.(.+?)\s+(?:\([^)]*\)\s+)?\((Attached|Detached|Multi, attached|Multi, detached)\)$/i,
					);
				if (m)
					items.push({
						id: m[1],
						name: m[2],
						state: /detached/i.test(m[3]) ? "Desconectada" : "Conectada",
					});
			}
		}
		const empty = rows.some((line) =>
			/no server running|no sessions|no sockets found|no such file or directory/i.test(
				line,
			),
		);
		const status = items.length
			? ""
			: lines.includes("missing " + kind)
				? "No instalado"
				: empty || lines[end] === "ok " + kind
					? "Sin sesiones"
					: "No se pudo consultar";
		return { kind, items, status };
	});
}

export function directory(data: string, address: string) {
	if (data.length > 12288) return;
	const match = data.match(/^file:\/\/([^/]*)(\/.*)$/i);
	if (!match) return;
	const host = match[1].toLowerCase();
	if (
		host &&
		host !== address.toLowerCase() &&
		host !== "[" + address.toLowerCase() + "]"
	)
		return;
	try {
		const path = decodeURIComponent(match[2]);
		if (
			path.length > 4096 ||
			path.startsWith("//") ||
			/\p{Cc}/u.test(path) ||
			path.split("/").includes("..")
		)
			return;
		return path;
	} catch {
		return;
	}
}
