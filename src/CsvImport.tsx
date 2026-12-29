import { useState } from "react";
import { fresh, run, type Host } from "./model";

function rows(text: string) {
	const first = text.split(/\r?\n/, 1)[0];
	const delimiter = [",", ";", "\t"].sort(
		(a, b) => first.split(b).length - first.split(a).length,
	)[0];
	const output: string[][] = [];
	let row: string[] = [],
		value = "",
		quoted = false;
	for (let i = 0; i <= text.length; i++) {
		const char = text[i] ?? "\n";
		if (char === '"') {
			if (quoted && text[i + 1] === '"') {
				value += '"';
				i++;
			} else quoted = !quoted;
		} else if (!quoted && (char === delimiter || char === "\n")) {
			row.push(value.trim());
			value = "";
			if (char === "\n") {
				if (row.some(Boolean)) output.push(row);
				row = [];
			}
		} else value += char;
	}
	if (quoted) throw Error("El CSV contiene comillas sin cerrar.");
	return output;
}

export function parseHosts(text: string, existing: Host[]) {
	const [header = [], ...lines] = rows(text.trim());
	const columns = header.map((s) => s.toLowerCase().replace(/[ _-]/g, ""));
	const column = (...names: string[]) =>
		names.map((n) => columns.indexOf(n)).find((i) => i >= 0) ?? -1;
	const address = column(
		"address",
		"dirección",
		"direccion",
		"ip",
		"hostname",
		"host",
	);
	const user = column("user", "usuario", "username", "login");
	if (address < 0 || user < 0)
		throw Error("El CSV necesita columnas host y usuario.");
	const name = column("name", "nombre", "alias"),
		port = column("port", "puerto"),
		group = column("group", "grupo", "folder"),
		tags = column("tags", "etiquetas"),
		protocol = column("protocol", "protocolo", "type");
	const key = (h: Host) =>
		JSON.stringify([h.address.toLowerCase(), h.user, h.port]);
	const seen = new Set(existing.map(key));
	const hosts: Host[] = [];
	let invalid = 0,
		duplicates = 0;
	for (const row of lines) {
		const endpoint = row[address] || "",
			login = row[user] || "",
			number = row[port] || "22";
		const title = row[name] || endpoint;
		if (
			row.length !== header.length ||
			!/^([a-z0-9_.:-]+)$/i.test(endpoint) ||
			endpoint.startsWith("-") ||
			!login ||
			/\p{Cc}/u.test(login) ||
			!/^\d+$/.test(number) ||
			+number < 1 ||
			+number > 65535 ||
			new TextEncoder().encode(title).length >= 512 ||
			!/^(ssh2?|sftp)?$/i.test(row[protocol] || "")
		) {
			invalid++;
			continue;
		}
		const host = {
			...fresh(),
			name: title,
			user: login,
			address: endpoint,
			port: +number,
			group: row[group] || "",
			tags: row[tags] || "",
		};
		if (seen.has(key(host))) {
			duplicates++;
			continue;
		}
		seen.add(key(host));
		hosts.push(host);
	}
	return { hosts, invalid, duplicates };
}

export function CsvImport({
	existing,
	save,
}: {
	existing: Host[];
	save: (hosts: Host[]) => Promise<void>;
}) {
	const [preview, setPreview] = useState<ReturnType<typeof parseHosts>>();
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	async function read(file: File) {
		setBusy(true);
		setPreview(undefined);
		setMessage("");
		try {
			if (file.size > 2 * 1024 * 1024) throw Error("El CSV supera los 2 MiB.");
			setPreview(parseHosts(await file.text(), existing));
		} finally {
			setBusy(false);
		}
	}
	async function commit() {
		if (!preview) return;
		setBusy(true);
		try {
			await save(preview.hosts);
			setMessage("Servidores añadidos: " + preview.hosts.length);
			setPreview(undefined);
		} finally {
			setBusy(false);
		}
	}
	return (
		<section className="panel stack">
			<h2>Importar servidores desde CSV</h2>
			<small>
				Usa host y usuario. Puedes añadir nombre, puerto, grupo, etiquetas y
				protocolo. Solo SSH y SFTP. Se omiten las credenciales y los destinos
				repetidos.
			</small>
			<input
				type="file"
				aria-label="Seleccionar CSV"
				accept=".csv,.tsv"
				disabled={busy}
				onChange={(e) => {
					const file = e.target.files?.[0];
					e.target.value = "";
					if (file) run(read(file));
				}}
			/>
			{preview && (
				<>
					<small>
						{preview.hosts.length} nuevos · {preview.duplicates} repetidos ·{" "}
						{preview.invalid} inválidos o incompatibles
					</small>
					<div style={{ maxHeight: 180, overflow: "auto" }}>
						{preview.hosts.map((h) => (
							<div key={h.id}>
								{h.name} · {h.user}@{h.address}:{h.port} {h.group}
							</div>
						))}
					</div>
					<div className="row">
						<button
							type="button"
							className="primary"
							disabled={busy || !preview.hosts.length}
							onClick={() => run(commit())}
						>
							Añadir al inventario
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={() => setPreview(undefined)}
						>
							Cancelar
						</button>
					</div>
				</>
			)}
			{message && <small role="status">{message}</small>}
		</section>
	);
}
