import {
	Activity,
	Copy,
	ExternalLink,
	Pencil,
	Save,
	ArrowLeftRight,
	Bookmark,
	BookmarkPlus,
	Cable,
	Globe,
	Info,
	LockKeyhole,
	Monitor,
	Power,
	Server,
	Square,
	Trash2,
} from "lucide-react";
import "./tunnels.css";
import { useState, useEffect, useRef } from "react";
import { invoke, listen, mobile } from "./runtime";
import { run, report, type Tab, type Host } from "./model";

import {
	useTunnelMonitor,
	type Rule,
	type TunnelNotice,
} from "./tunnelMonitor";
import { createPortal } from "react-dom";

function TunnelAlert({ notice }: { notice: TunnelNotice }) {
	const [visible, show] = useState(true);
	useEffect(() => {
		const timer = setTimeout(() => show(false), 9000);
		return () => clearTimeout(timer);
	}, []);
	return visible
		? createPortal(
				<div
					className="toast tunnelAlert"
					data-down={notice.down}
					role={notice.down ? "alert" : "status"}
				>
					<Activity />
					{notice.text}
					<button
						type="button"
						aria-label="Cerrar aviso"
						onClick={() => show(false)}
					>
						×
					</button>
				</div>,
				document.body,
			)
		: null;
}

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

function TunnelCheck({ rule }: { rule: Rule }) {
	const { id, kind, bind } = rule;
	const [protocol, select] = useState("tcp");
	const [result, message] = useState("");
	const [failed, fail] = useState(false);
	const [pending, wait] = useState(false);
	const [copied, copy] = useState(false);
	const local = kind === "local";
	const web = local && protocol !== "tcp";
	const address =
		(web ? protocol + "://" : kind === "dynamic" ? "socks5://" : "") +
		"127.0.0.1:" +
		bind;
	async function test(open = false) {
		wait(true);
		message("");
		fail(false);
		try {
			message(
				await invoke<string>("check_tunnel", {
					id,
					kind,
					bind,
					protocol,
					open,
				}),
			);
		} catch (e) {
			fail(true);
			message(String(e));
		} finally {
			wait(false);
		}
	}
	return (
		<div className="tunnelCheck">
			<div>
				<code>{address}</code>
				<small>{kind === "remote" ? "En el servidor" : "En este equipo"}</small>
			</div>
			<div>
				{local && (
					<select
						aria-label="Protocolo de prueba"
						disabled={pending}
						value={protocol}
						onChange={(e) => {
							select(e.target.value);
							message("");
							fail(false);
							copy(false);
						}}
					>
						<option value="tcp">TCP</option>
						<option value="http">HTTP</option>
						<option value="https">HTTPS</option>
					</select>
				)}
				<button type="button" disabled={pending} onClick={() => test()}>
					<Activity />
					{pending ? "Probando…" : "Probar"}
				</button>
				<button
					type="button"
					onClick={() =>
						run(navigator.clipboard.writeText(address).then(() => copy(true)))
					}
				>
					<Copy />
					{copied ? "Copiada" : "Copiar dirección"}
				</button>
				{web && (
					<button
						type="button"
						disabled={pending}
						onClick={() => test(true)}
						title="Verificar la respuesta web y abrir en el navegador"
					>
						<ExternalLink />
						Abrir en navegador
					</button>
				)}
			</div>
			{web && mobile && (
				<small>
					El sistema puede suspender el túnel al cambiar de aplicación.
				</small>
			)}
			{local && !web && (
				<small>Para abrir una web, selecciona HTTP o HTTPS.</small>
			)}
			{result && <small role={failed ? "alert" : "status"}>{result}</small>}
		</div>
	);
}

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

export function Tunnels({
	tab: current,
	tabs,
	hosts = [],
	pending = [],
	retained = [],
	onConnect,
}: {
	tab?: Tab;
	tabs: Tab[];
	hosts?: Host[];
	pending?: Tab[];
	retained?: Tab[];
	onConnect?: (host: Host) => void;
}) {
	const { monitor, events, entries } = useTunnelMonitor(tabs, retained);
	const rules = entries.map((e) => e.rule);
	const change = monitor.change.bind(monitor);
	const [presets, SetPresets] = useState<SavedTunnel[]>(loadPresets),
		[kind, K] = useState("local"),
		[saveRule, SetSaveRule] = useState(true),
		[autoStart, SetAutoStart] = useState(false);

	useEffect(() => {
		const sub = listen<string>("tunnel-error", (e) => report(e.payload));
		return () => {
			sub.then((f) => f()).catch(report);
		};
	}, []);
	const seen = useRef(new Set<string>());
	useEffect(() => {
		const connected = tabs.filter((t) => !t.closed);
		const now = new Set(connected.map((t) => t.id));
		const prior = seen.current;
		seen.current = now;
		const started = new Set<string>();
		for (const t of connected) {
			if (prior.has(t.id) || t.tunnelOwner) continue;
			for (const p of presets) {
				if (!p.autoStart || p.hostId !== t.h.id || started.has(p.key)) continue;
				if (
					entries.some(
						({ rule: r }) =>
							r.kind === p.kind &&
							r.bind === p.bind &&
							connected.some((s) => s.id === r.id && s.h.id === p.hostId),
					)
				)
					continue;
				started.add(p.key);
				run(
					change(
						{
							id: t.id,
							kind: p.kind,
							bind: p.bind,
							target: p.target,
							port: p.port,
						},
						true,
						true,
					),
				);
			}
		}
	}, [tabs, presets, entries, change]);

	const [chosen, choose] = useState("");
	const [editing, edit] = useState<SavedTunnel>();
	const [error, showError] = useState("");
	const formRef = useRef<HTMLFormElement>(null);
	const sessions = tabs.filter((t) => !t.closed);
	const connectedHosts = Array.from(
		new Map(sessions.map((t) => [t.h.id, t.h])).values(),
	);
	const machines = Array.from(
		new Map(
			[...hosts, ...sessions.map((t) => t.h)].map((h) => [h.id, h]),
		).values(),
	);
	const selected =
		machines.some((h) => h.id === chosen) || editing?.hostId === chosen
			? chosen
			: (current?.h.id ?? machines[0]?.id);
	const host =
		machines.find((h) => h.id === selected) ??
		(editing && editing.hostId === selected
			? { id: editing.hostId, name: editing.hostName }
			: undefined);
	const tab =
		sessions.find((t) => t.h.id === selected && t.id === current?.id) ??
		sessions.find((t) => t.h.id === selected);
	const connecting = pending.some((t) => t.h.id === selected);
	const hostId = current?.h.id;
	useEffect(() => {
		if (!editing && hostId) choose(hostId);
	}, [hostId, editing]);
	function finishEdit() {
		edit(undefined);
		showError("");
		setBind("");
		setPort("");
		setTarget("127.0.0.1");
		K("local");
		SetSaveRule(true);
		SetAutoStart(false);
	}
	function startEdit(p: SavedTunnel) {
		edit(p);
		choose(p.hostId);
		showError("");
		K(p.kind);
		setBind(String(p.bind));
		setPort(p.kind === "dynamic" ? "" : String(p.port));
		setTarget(p.target || "127.0.0.1");
		SetSaveRule(true);
		SetAutoStart(p.autoStart);
		formRef.current?.scrollIntoView?.({ block: "nearest" });
		formRef.current
			?.querySelector<HTMLInputElement>('input[name="bind"]')
			?.focus();
	}
	function save(item: SavedTunnel, previous?: string) {
		const next = previous
			? presets.map((p) => (p.key === previous ? item : p))
			: [...presets.filter((p) => p.key !== item.key), item];
		return persist(next);
	}
	function persist(next: SavedTunnel[]) {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
		} catch {
			showError("No se pudo guardar la regla en este equipo.");
			return false;
		}
		SetPresets(next);
		return true;
	}
	function toggleAuto(key: string) {
		persist(
			presets.map((p) =>
				p.key === key ? { ...p, autoStart: !p.autoStart } : p,
			),
		);
	}

	function removePreset(key: string) {
		persist(presets.filter((p) => p.key !== key));
	}

	const [bind, setBind] = useState("");
	const [target, setTarget] = useState("127.0.0.1");
	const [port, setPort] = useState("");
	const [busy, setBusy] = useState(false);
	const remote = kind === "remote",
		dynamic = kind === "dynamic";
	const live = rules.filter((r) =>
		tabs.some((t) => t.id === r.id && !t.closed),
	);
	const Start = remote ? Server : Monitor;
	const End = remote ? Monitor : dynamic ? Globe : Server;
	const modes = [
		["local", "Local", Monitor],
		["remote", "Remoto", Server],
		["dynamic", "SOCKS5", Globe],
	] as const;
	const label = (type: string) =>
		modes.find(([key]) => key === type)?.[1] ?? type;
	const route = (r: Rule | SavedTunnel) => (
		<code>
			:{r.bind} → {r.kind === "dynamic" ? "SOCKS5" : r.target + ":" + r.port}
		</code>
	);
	return (
		<div className="tunnelDesk">
			{events[0] && <TunnelAlert key={events[0].sequence} notice={events[0]} />}
			<div className="tunnelLayout">
				{host ? (
					<form
						ref={formRef}
						className="tunnelCard tunnelForm"
						onSubmit={(e) => {
							e.preventDefault();
							if (busy) return;
							const item: SavedTunnel = {
								key: [host.id, kind, Number(bind)].join(":"),
								hostId: host.id,
								hostName: host.name,
								kind,
								bind: Number(bind),
								target: dynamic ? "" : target.trim(),
								port: dynamic ? 1 : Number(port),
								autoStart,
							};
							showError("");
							if (editing) {
								if (
									presets.some(
										(p) => p.key === item.key && p.key !== editing.key,
									)
								) {
									showError(
										"Ya hay una regla de este tipo con ese puerto de escucha en " +
											host.name +
											". Elige otro puerto.",
									);
									return;
								}
								if (save(item, editing.key)) finishEdit();
								return;
							}
							if (!tab) return;
							setBusy(true);
							run(
								change(
									{
										id: tab.id,
										kind,
										bind: item.bind,
										target: item.target,
										port: item.port,
									},
									true,
								)
									.then(() => {
										if (saveRule) save(item);
									})
									.finally(() => setBusy(false)),
							);
						}}
					>
						<div className="tunnelHeading">
							<h2>
								<ArrowLeftRight />
								{editing ? "Editar regla" : "Nuevo túnel"}
							</h2>
							{editing ? (
								<button type="button" onClick={finishEdit}>
									Cancelar
								</button>
							) : tab ? (
								<span className="tunnelHost">
									<i />
									Conectado
								</span>
							) : (
								<small>
									{connecting
										? "Estableciendo la conexión SSH…"
										: "Sin conexión"}
								</small>
							)}
						</div>
						<div className="tunnelServer">
							<label>
								Servidor SSH
								<select
									value={selected}
									onChange={(e) => {
										choose(e.target.value);
										showError("");
									}}
								>
									{!machines.some((h) => h.id === selected) && (
										<option value={selected}>{host.name} · Sin conexión</option>
									)}
									{machines.map((h) => (
										<option key={h.id} value={h.id}>
											{h.name} · {h.user}@{h.address}:{h.port}
											{sessions.some((t) => t.h.id === h.id)
												? " · Conectado"
												: ""}
										</option>
									))}
								</select>
							</label>
							{!tab && !editing && onConnect && (
								<button
									type="button"
									disabled={connecting}
									onClick={() => {
										const h = hosts.find((h) => h.id === selected);
										if (h) onConnect(h);
									}}
								>
									<Power />
									Conectar a {host.name}
								</button>
							)}
						</div>
						<fieldset className="tunnelModes" aria-label="Tipo de túnel">
							{modes.map(([key, name, Icon]) => (
								<button
									key={key}
									type="button"
									aria-pressed={kind === key}
									onClick={() => K(key)}
								>
									<Icon />
									{name}
								</button>
							))}
						</fieldset>
						<div className="tunnelMap">
							<div>
								<span>
									<Start />
								</span>
								<strong>{remote ? host.name : "Este equipo"}</strong>
								<code>127.0.0.1:{bind || "…"}</code>
							</div>
							<div className="tunnelLink">
								<LockKeyhole />
								SSH
							</div>
							<div>
								<span>
									<End />
								</span>
								<strong>{remote ? "Este equipo" : host.name}</strong>
								<code>
									{dynamic
										? "Proxy SOCKS5"
										: (target || "…") + ":" + (port || "…")}
								</code>
							</div>
						</div>
						<div className="tunnelExample">
							<div>
								<strong>
									{remote
										? "Compartir una web de tu PC con " + host.name
										: dynamic
											? "Usar " + host.name + " como proxy"
											: "Abrir en tu PC una web de " + host.name}
								</strong>
								<button
									type="button"
									onClick={() => {
										setBind(dynamic ? "1080" : "8080");
										if (!dynamic) {
											setTarget("127.0.0.1");
											setPort("80");
										}
									}}
								>
									Usar ejemplo
								</button>
							</div>
							<p>
								{remote ? (
									<>
										Si tu web corre en el puerto 80 de tu PC, elige escucha{" "}
										<b>8080</b> y destino <code>127.0.0.1:80</code>. Tras
										activar el túnel, ejecuta{" "}
										<code>curl http://127.0.0.1:8080</code> en {host.name} para
										consultarla.
									</>
								) : dynamic ? (
									<>
										Elige escucha <b>1080</b>. Tras activar el túnel, configura
										tu navegador en este equipo con el proxy SOCKS5{" "}
										<code>127.0.0.1:1080</code>. Las solicitudes del navegador
										saldrán por {host.name}. El proxy local no pide contraseña.
									</>
								) : (
									<>
										Si {host.name} sirve una web en el puerto 80, elige escucha{" "}
										<b>8080</b> y destino <code>127.0.0.1:80</code>. Tras
										activar el túnel, abre <code>http://127.0.0.1:8080</code> en
										tu PC para verla.
									</>
								)}
							</p>
						</div>
						<div className="tunnelInputs">
							<label>
								Puerto de escucha
								<input
									required
									name="bind"
									type="number"
									min="1"
									max="65535"
									placeholder={dynamic ? "1080" : "8080"}
									value={bind}
									onChange={(e) => setBind(e.target.value)}
								/>
							</label>
							{!dynamic && (
								<>
									<label>
										Destino
										<input
											required
											name="target"
											pattern="\S+"
											spellCheck={false}
											value={target}
											onChange={(e) => setTarget(e.target.value)}
										/>
									</label>
									<label>
										Puerto de destino
										<input
											required
											type="number"
											min="1"
											max="65535"
											name="port"
											placeholder="80"
											value={port}
											onChange={(e) => setPort(e.target.value)}
										/>
									</label>
								</>
							)}
						</div>
						<div className="tunnelOptions">
							<label>
								<input
									type="checkbox"
									disabled={!!editing}
									checked={saveRule}
									onChange={(e) => SetSaveRule(e.target.checked)}
								/>
								Guardar regla
							</label>
							<label>
								<input
									type="checkbox"
									disabled={!saveRule}
									checked={saveRule && autoStart}
									onChange={(e) => SetAutoStart(e.target.checked)}
								/>
								Activar al conectar
							</label>
						</div>
						{error && <p role="alert">{error}</p>}
						<div className="tunnelFoot">
							<small>
								<Info />
								{editing
									? "Los cambios se aplicarán en la próxima activación. Los túneles abiertos se mantienen."
									: dynamic
										? "Se reserva el puerto local y se comprueba SOCKS5. Cada aplicación elige su destino."
										: "Primero se prueba la conexión TCP al destino. Si falla o el puerto de escucha está ocupado, el túnel no se activa."}
							</small>
							{editing ? (
								<button className="primary" type="submit">
									<Save />
									Guardar cambios
								</button>
							) : tab ? (
								<button type="submit" disabled={busy} className="primary">
									<Power />
									{busy ? "Comprobando…" : "Activar en " + host.name}
								</button>
							) : null}
						</div>
					</form>
				) : (
					<p>Abre una sesión SSH para activar un túnel.</p>
				)}
				<div className="tunnelLists">
					<section className="tunnelCard">
						<div className="tunnelHeading">
							<h2>
								<Activity />
								Túneles activos
							</h2>
							<b>{entries.filter((e) => e.installed).length}</b>
						</div>
						{!sessions.length && (
							<div className="tunnelEmpty">
								<Cable />
								<strong>Sin servidores conectados</strong>
								<p>Aquí podrás ver y detener los reenvíos de tus sesiones.</p>
							</div>
						)}
						<p className="tunnelScope">
							Supervisión cada 10 s · {connectedHosts.length}{" "}
							{connectedHosts.length === 1 ? "equipo" : "equipos"}
						</p>
						{entries
							.filter((e) => e.status === "waiting")
							.map((e) => (
								<div
									key={e.owner + e.rule.kind + e.rule.bind}
									className="tunnelEntry"
								>
									<div>
										<strong>
											{e.name} · {label(e.rule.kind)}
										</strong>
										{route(e.rule)}
										<small>Esperando la sesión SSH</small>
									</div>
									<button
										type="button"
										onClick={() => run(change(e.rule, false))}
									>
										Cancelar reintentos
									</button>
								</div>
							))}
						{connectedHosts.map((h) => {
							const routes = live.filter((r) =>
								sessions.some((t) => t.h.id === h.id && t.id === r.id),
							);
							return (
								<div className="tunnelGroup" key={h.id}>
									<h3>
										<Server />
										{h.name}
										<small>
											{h.user}@{h.address}
										</small>
										<b>{routes.length}</b>
									</h3>
									{!routes.length && (
										<p className="tunnelScope">Sin túneles activos</p>
									)}
									{routes.map((r) => {
										const entry = monitor.find(r)!;
										return (
											<div className="tunnelEntry" key={r.id + r.kind + r.bind}>
												<div>
													<strong>
														<i data-state={entry.status} />
														{label(r.kind)}
													</strong>
													{route(r)}
												</div>
												<button
													type="button"
													disabled={entry.status === "stopping"}
													onClick={() => run(change(r, false))}
												>
													<Square />
													{entry.installed
														? "Desactivar"
														: "Cancelar reintentos"}
												</button>
												<div
													className="tunnelHealth"
													data-state={entry.status}
													role="status"
												>
													<strong>
														{entry.status === "retry"
															? "Reintento en " + entry.delay / 1000 + " s"
															: entry.status === "checking"
																? entry.failures
																	? "Reconectando…"
																	: "Comprobando…"
																: entry.status === "stopping"
																	? "Deteniendo…"
																	: "En línea"}
													</strong>
													<time>
														{new Date(entry.updated).toLocaleTimeString()}
													</time>
													{entry.error && <small>{entry.error}</small>}
												</div>
												{entry.installed && <TunnelCheck rule={r} />}
											</div>
										);
									})}
								</div>
							);
						})}
					</section>
					<section className="tunnelCard">
						<div className="tunnelHeading">
							<h2>
								<Bookmark />
								{presets.length ? "Reglas guardadas" : "Reglas"}
							</h2>
							<b>{presets.length}</b>
						</div>
						{!presets.length && (
							<div className="tunnelEmpty">
								<BookmarkPlus />
								<strong>Sin reglas guardadas</strong>
								<p>
									Marca «Guardar regla» al activar un túnel para reutilizarlo.
								</p>
							</div>
						)}
						{presets.map((p) => {
							const sessions = tabs.filter(
								(t) => t.h.id === p.hostId && !t.closed,
							);
							const active = live.find(
								(r) =>
									sessions.some((t) => t.id === r.id) &&
									r.kind === p.kind &&
									r.bind === p.bind,
							);
							const session =
								sessions.find((t) => t.id === tab?.id) ?? sessions[0];
							return (
								<div key={p.key} className="tunnelEntry">
									<div>
										<strong>
											{p.hostName} · {label(p.kind)}
										</strong>
										{route(p)}
										{active &&
											(active.target !== p.target ||
												active.port !== p.port) && (
												<small>
													Destino actualizado. Desactiva el túnel y vuelve a
													activarlo para aplicar el cambio.
												</small>
											)}
									</div>
									<div className="tunnelActions">
										<button
											type="button"
											disabled={busy || !!editing}
											onClick={() => startEdit(p)}
										>
											<Pencil />
											Editar
										</button>
										<label title="Activar al conectar">
											<input
												type="checkbox"
												disabled={busy || editing?.key === p.key}
												checked={p.autoStart}
												onChange={() => toggleAuto(p.key)}
											/>
											Auto
										</label>
										{session ? (
											<button
												type="button"
												onClick={() =>
													run(
														change(
															active ?? {
																id: session.id,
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
										) : (
											<small>Sin conexión</small>
										)}
										<button
											type="button"
											disabled={busy || editing?.key === p.key}
											className="tunnelDelete"
											onClick={() => removePreset(p.key)}
										>
											<Trash2 />
											Eliminar
										</button>
									</div>
								</div>
							);
						})}
					</section>
					{events.length > 0 && (
						<details className="tunnelCard tunnelHistory">
							<summary>Actividad reciente · {events.length}</summary>
							{events.map((event) => (
								<p key={event.sequence}>
									<time>{new Date(event.time).toLocaleTimeString()}</time>{" "}
									{event.text}
								</p>
							))}
						</details>
					)}
				</div>
			</div>
		</div>
	);
}
