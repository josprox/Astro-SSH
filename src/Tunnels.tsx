import { useState, useEffect, useCallback } from "react";
import { invoke, listen } from "./runtime";
import { run, report, type Tab } from "./model";

type Rule = {
	id: string;
	kind: string;
	bind: number;
	target: string;
	port: number;
};

export type SavedTunnel = {
	key: string;
	hostId: string;
	hostName: string;
	kind: string;
	bind: number;
	target: string;
	port: number;
	autoStart: boolean;
};

const STORAGE_KEY = "astro.tunnel_presets";

function loadPresets(): SavedTunnel[] {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

function savePresets(list: SavedTunnel[]) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
	} catch {}
}

export function Tunnels({ tab, tabs }: { tab?: Tab; tabs: Tab[] }) {
	const [rules, R] = useState<Rule[]>([]),
		[presets, SetPresets] = useState<SavedTunnel[]>(loadPresets),
		[kind, K] = useState("local"),
		[saveRule, SetSaveRule] = useState(true),
		[autoStart, SetAutoStart] = useState(false);

	const change = useCallback(async (rule: Rule, start: boolean) => {
		await invoke("tunnel", { ...rule, start });
		R((old) =>
			start
				? [
						...old.filter(
							(r) =>
								!(
									r.id === rule.id &&
									r.kind === rule.kind &&
									r.bind === rule.bind
								),
						),
						rule,
					]
				: old.filter(
						(r) =>
							!(
								r.id === rule.id &&
								r.kind === rule.kind &&
								r.bind === rule.bind
							),
					),
		);
	}, []);

	useEffect(() => {
		const sub = listen<string>("tunnel-error", (e) => report(e.payload));
		return () => {
			sub.then((f) => f()).catch(report);
		};
	}, []);

	useEffect(() => {
		const onConnected = (e: Event) => {
			const sessionId = (e as CustomEvent<string>).detail;
			const connectedTab = tabs.find((t) => t.id === sessionId);
			if (!connectedTab) return;
			const auto = presets.filter(
				(p) => p.hostId === connectedTab.h.id && p.autoStart,
			);
			for (const p of auto) {
				run(
					change(
						{
							id: sessionId,
							kind: p.kind,
							bind: p.bind,
							target: p.target,
							port: p.port,
						},
						true,
					),
				);
			}
		};
		window.addEventListener("connected", onConnected);
		return () => window.removeEventListener("connected", onConnected);
	}, [tabs, presets, change]);

	function addPreset(item: SavedTunnel) {
		SetPresets((old) => {
			const next = [
				...old.filter((p) => p.key !== item.key),
				item,
			];
			savePresets(next);
			return next;
		});
	}

	function toggleAuto(key: string) {
		SetPresets((old) => {
			const next = old.map((p) =>
				p.key === key ? { ...p, autoStart: !p.autoStart } : p,
			);
			savePresets(next);
			return next;
		});
	}

	function removePreset(key: string) {
		SetPresets((old) => {
			const next = old.filter((p) => p.key !== key);
			savePresets(next);
			return next;
		});
	}

	return (
		<div className="stack">
			<p>
				Escucha limitada a 127.0.0.1. El túnel se cierra al finalizar la sesión.
				SOCKS5 permite conexiones TCP locales sin autenticación.
			</p>
			{tab ? (
				<form
					className="panel fields"
					onSubmit={(e) => {
						e.preventDefault();
						const form = new FormData(e.currentTarget);
						const rule: Rule = {
							kind,
							id: tab.id,
							bind: Number(form.get("bind")),
							target: String(form.get("target") || ""),
							port: Number(form.get("port") || 1),
						};
						run(
							change(rule, true).then(() => {
								if (saveRule) {
									addPreset({
										key: `${tab.h.id}:${rule.kind}:${rule.bind}`,
										hostId: tab.h.id,
										hostName: tab.h.name,
										kind: rule.kind,
										bind: rule.bind,
										target: rule.target,
										port: rule.port,
										autoStart,
									});
								}
							}),
						);
					}}
				>
					<label>
						Tipo
						<select value={kind} onChange={(e) => K(e.target.value)}>
							<option value="local">Local</option>
							<option value="remote">Remoto</option>
							<option value="dynamic">Dinámico SOCKS5</option>
						</select>
					</label>
					<label>
						Puerto de escucha
						<input required name="bind" type="number" min="1" max="65535" />
					</label>
					{kind !== "dynamic" && (
						<>
							<label>
								Destino
								<input required name="target" defaultValue="127.0.0.1" />
							</label>
							<label>
								Puerto de destino
								<input required type="number" min="1" max="65535" name="port" />
							</label>
						</>
					)}
					<label>
						<input
							type="checkbox"
							checked={saveRule}
							onChange={(e) => SetSaveRule(e.target.checked)}
						/>{" "}
						Guardar regla para {tab.h.name}
					</label>
					{saveRule && (
						<label>
							<input
								type="checkbox"
								checked={autoStart}
								onChange={(e) => SetAutoStart(e.target.checked)}
							/>{" "}
							Auto-activar al conectar
						</label>
					)}
					<button type="submit" className="primary">
						Activar en {tab.h.name}
					</button>
				</form>
			) : (
				<p>Abre una sesión SSH para activar un túnel.</p>
			)}
			{rules
				.filter((r) => tabs.some((t) => t.id === r.id))
				.map((r) => (
					<div key={r.id + r.kind + r.bind} className="item">
						{tabs.find((t) => t.id === r.id)?.h.name} · {r.kind} · {r.bind}{" "}
						{r.target && " → " + r.target + ":" + r.port}
						<button type="button" onClick={() => run(change(r, false))}>
							Desactivar
						</button>
					</div>
				))}
			{presets.length > 0 && (
				<div className="panel stack">
					<h3>Reglas guardadas</h3>
					{presets.map((p) => {
						const liveTab = tabs.find((t) => t.h.id === p.hostId && !t.closed);
						const active =
							liveTab &&
							rules.some(
								(r) =>
									r.id === liveTab.id &&
									r.kind === p.kind &&
									r.bind === p.bind,
							);
						return (
							<div key={p.key} className="item row">
								<span className="grow">
									<strong>{p.hostName}</strong> · {p.kind} · {p.bind}
									{p.target && ` → ${p.target}:${p.port}`}
								</span>
								<label>
									<input
										type="checkbox"
										checked={p.autoStart}
										onChange={() => toggleAuto(p.key)}
									/>{" "}
									Auto
								</label>
								{liveTab && (
									<button
										type="button"
										onClick={() =>
											run(
												change(
													{
														id: liveTab.id,
														kind: p.kind,
														bind: p.bind,
														target: p.target,
														port: p.port,
													},
													!active,
												),
											)
										}
									>
										{active ? "Desactivar" : "Activar"}
									</button>
								)}
								<button type="button" onClick={() => removePreset(p.key)}>
									Eliminar
								</button>
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}
