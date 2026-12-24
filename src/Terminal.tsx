import { TerminalKeys } from "./ui/TerminalKeys";
import { mobile } from "./runtime";
import { decide } from "./Dialogs";
import { classifyEnv, HEALTH_CHECK_CMD, isDangerousCommand } from "./env";
import { SnippetAction, TerminalMenu, SessionSummary } from "./SessionActions";
import { useCallback, useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import "@xterm/xterm/css/xterm.css";
import { invoke } from "./runtime";
import { listen } from "./runtime";
import { type Settings, type Host, type Tab, send, report, run } from "./model";
export async function login(h: Host, id: string, test = false) {
	try {
		await invoke("connect", { host: h.id, id, test });
	} catch (e) {
		const [code, endpoint, fp] = String(e).split("|");
		if (code !== "VERIFY") throw e;
		if (
			!(await decide(
				"Verificar servidor SSH",
				endpoint +
					"\n\n" +
					fp +
					"\n\nComprueba la huella por otro medio antes de continuar.",
				"Confiar y guardar",
				"ssh",
			))
		)
			throw Error("Conexión cancelada");
		await invoke("connect", { host: h.id, id, test, accept: fp });
	}
}
import { Appearance, family, type Look } from "./Appearance";
import { ServerMark } from "./Desktop";
import {
	Activity,
	Braces,
	Palette,
	Search,
	X,
	Plus,
	FolderOpen,
	Check,
	ChevronUp,
	ChevronDown,
	Plug,
	ShieldCheck,
	Monitor,
	SquareTerminal,
	RotateCw,
	Clock3,
} from "lucide-react";
import { type Snippet, type Snapshot, date } from "./model";
import type { CSSProperties } from "react";
import "./session.css";
const stages = [
	"Verificando servidor",
	"Autenticando",
	"Detectando sistema",
	"Abriendo terminal",
];
const icons = [Plug, ShieldCheck, Monitor, SquareTerminal];
const panels = [
	["Sesión", Activity],
	["Snippets", Braces],
	["Historial", Clock3],
	["Apariencia", Palette],
] as const;
type Props = {
	tab: Tab;
	settings: Settings;
	active: boolean;
	end: (e: string) => void;
	look: Look;
	host: Host;
	history: Snapshot["history"];
	snippets: Snippet[];
	create: () => void;
	files: () => void;
	close: () => void;
	retry: () => void;
};
function elapsed(seconds: number) {
	return [
		Math.floor(seconds / 3600),
		Math.floor(seconds / 60) % 60,
		seconds % 60,
	]
		.map((n) => String(n).padStart(2, "0"))
		.join(":");
}
export function Console({
	tab,
	settings,
	active,
	end,
	look,
	host,
	history,
	snippets,
	create,
	files,
	close,
	retry,
}: Props) {
	const ref = useRef<HTMLDivElement>(null),
		instance = useRef<{
			term: Terminal;
			fit: FitAddon;
			find: SearchAddon;
		} | null>(null);
	const [stage, Stage] = useState(0),
		[error, ErrorText] = useState(""),
		[logs, Logs] = useState(false),
		[panel, Panel] = useState("Snippets"),
		[search, SearchOpen] = useState(false),
		[q, Q] = useState(""),
		[started, Start] = useState(0),
		[duration, Duration] = useState(0),
		[size, Size] = useState(""),
		[miss, Miss] = useState(false);
	const { palette: p, pref } = look;
	const [menu, Menu] = useState<{ x: number; y: number }>();
	const [endedAt, EndedAt] = useState(0),
		[review, Review] = useState(false),
		[autoReconnect, SetAutoReconnect] = useState(() => {
			try {
				return localStorage.getItem("astro.auto_reconnect") === "1";
			} catch {
				return false;
			}
		}),
		[countdown, SetCountdown] = useState<number | null>(null);
	const dismissMenu = useCallback(() => Menu(undefined), []);
	const env = classifyEnv(host);
	useEffect(() => {
		if (!active) Menu(undefined);
	}, [active]);
	const summary = Boolean(started && tab.closed && !review);
	const ready = started > 0 && !tab.closed;
	useEffect(() => {
		if (!autoReconnect || !started || !tab.closed || !error) {
			SetCountdown(null);
			return;
		}
		SetCountdown(3);
		let remaining = 3;
		const timer = setInterval(() => {
			remaining -= 1;
			if (remaining <= 0) {
				clearInterval(timer);
				SetCountdown(null);
				retry();
			} else {
				SetCountdown(remaining);
			}
		}, 1000);
		return () => clearInterval(timer);
	}, [autoReconnect, started, tab.closed, error, retry]);
	useEffect(() => {
		if (!ready || !active) return;
		const tick = () => Duration(Math.floor((Date.now() - started) / 1000));
		tick();
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	}, [started, active, ready]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: La conexión vive hasta que se cierra su pestaña.
	useEffect(() => {
		const { id, h } = tab;
		const term = new Terminal({
			cursorBlink: true,
			lineHeight: 1.19,
			scrollback: settings.lines,
			fontSize: settings.font,
			fontFamily: family(pref.font),
			cursorStyle: pref.cursor,
			theme: p.theme,
		});
		const fit = new FitAddon(),
			find = new SearchAddon();
		instance.current = { term, fit, find };
		term.loadAddon(fit);
		term.loadAddon(find);
		term.open(ref.current!);
		let alive = true,
			connected = false,
			ended = false;
		function resize() {
			if (ref.current?.clientWidth && ref.current.clientHeight) fit.fit();
		}
		const obs = new ResizeObserver(resize);
		obs.observe(ref.current!);
		term.onResize(({ cols, rows }) => {
			Size(cols + " × " + rows);
			if (connected) run(send(id, undefined, [cols, rows]));
		});
		term.onData((v) => {
			if (connected) run(send(id, v));
		});
		term.attachCustomKeyEventHandler((e) => {
			if (
				e.ctrlKey &&
				e.shiftKey &&
				["KeyC", "KeyV", "KeyF"].includes(e.code)
			) {
				if (e.type === "keydown") {
					e.preventDefault();
					if (e.code === "KeyF") SearchOpen(true);
					else if (e.code === "KeyC")
						run(navigator.clipboard.writeText(term.getSelection()));
					else run(navigator.clipboard.readText().then((t) => term.paste(t)));
				}
				return false;
			}
			return true;
		});
		function finish(message: string) {
			if (!alive || ended) return;
			ended = true;
			connected = false;
			term.options.disableStdin = true;
			EndedAt(Date.now());
			Menu(undefined);
			SearchOpen(false);
			Panel("");
			ErrorText(message || "");
			end(message || "");
		}
		const listeners = [
			listen<number[]>("out-" + id, (e) => {
				if (alive) term.write(Uint8Array.from(e.payload));
			}),
			listen<string>("end-" + id, (e) => finish(e.payload)),
			listen<number>("stage-" + id, (e) => {
				if (alive) Stage(e.payload);
			}),
		];
		Promise.all(listeners)
			.then(async () => {
				if (!alive) return;
				await login(h, id);
				if (ended) return;
				if (!alive) {
					run(send(id));
					return;
				}
				connected = true;
				Start(Date.now());
				resize();
				Size(term.cols + " × " + term.rows);
				run(send(id, undefined, [term.cols, term.rows]));
				window.dispatchEvent(new CustomEvent("connected", { detail: id }));
			})
			.catch((e) => finish(String(e)));
		return () => {
			alive = false;
			obs.disconnect();
			for (const l of listeners) l.then((f) => f()).catch(report);
			instance.current = null;
			term.dispose();
		};
	}, [tab.id]);
	useEffect(() => {
		const x = instance.current;
		if (!x) return;
		x.term.options = {
			fontFamily: family(pref.font),
			cursorStyle: pref.cursor,
			fontSize: settings.font,
			scrollback: settings.lines,
			theme: p.theme,
		};
		if (active && ref.current?.clientWidth) x.fit.fit();
	}, [pref.font, pref.cursor, p, settings.font, settings.lines, active]);
	useEffect(() => {
		if (!mobile && active && ready && !search) instance.current?.term.focus();
	}, [active, ready, search]);
	function findText(back = false) {
		const addon = instance.current?.find;
		if (!addon) return;
		Miss(!(back ? addon.findPrevious(q) : addon.findNext(q)));
	}
	const runtime = elapsed(
		endedAt ? Math.max(0, Math.floor((endedAt - started) / 1000)) : duration,
	);
	const address = tab.h.user + "@" + tab.h.address + ":" + tab.h.port;
	const style = {
		"--paper": p.background,
		"--ink": p.foreground,
		"--accent": p.light ? p.blue : p.green,
		colorScheme: p.light ? "light" : "dark",
	} as CSSProperties;
	const events = history.filter((v) => v.host === tab.h.name);
	return (
		<section
			className="console studio"
			onContextMenuCapture={(e) => {
				if (!(e.target as Element).closest(".screenpane")) return;
				if (
					(e.target as HTMLElement).closest(
						".termfind,input,select,textarea:not(.xterm-helper-textarea)",
					)
				)
					return;
				e.preventDefault();
				if (!started || summary || !active || !instance.current) return;
				e.stopPropagation();
				SearchOpen(false);
				Menu({ x: e.clientX, y: e.clientY });
			}}
			style={{ ...style, display: active ? "flex" : "none" }}
		>
			{menu && instance.current && active && (
				<TerminalMenu
					pos={menu}
					term={instance.current.term}
					ready={ready}
					dismiss={dismissMenu}
					search={() => SearchOpen(true)}
					panel={Panel}
					files={files}
					retry={retry}
				/>
			)}
			{summary && (
				<SessionSummary
					host={host}
					address={address}
					duration={runtime}
					ended={endedAt}
					error={error}
					retry={retry}
					close={close}
					review={() => Review(true)}
				/>
			)}
			{!started && (
				<div className="handshake">
					<div>
						<div className="sessionrow">
							<ServerMark host={host} />
							<div className="grow">
								<strong>{tab.h.name}</strong>
								<small>SSH · {address}</small>
							</div>
							<button type="button" onClick={() => Logs(!logs)}>
								{logs ? "Ocultar" : "Ver registro"}
							</button>
						</div>
						<div className="stages">
							{icons.map((Icon, i) => (
								<div
									key={stages[i]}
									className={
										i < stage
											? "done"
											: i === stage
												? tab.closed
													? "failed"
													: "pending"
												: ""
									}
								>
									{i < stage ? <Check /> : <Icon />}
								</div>
							))}
						</div>
						<div className="sessionrow" role="status">
							<b className="grow">
								{tab.closed ? "Conexión interrumpida" : stages[stage] + "…"}
							</b>
							{tab.closed && (
								<button type="button" onClick={retry}>
									<RotateCw />
									Reintentar
								</button>
							)}
							<button type="button" onClick={close}>
								{tab.closed ? "Cerrar" : "Cancelar"}
							</button>
						</div>
						{error && <div className="sessionerror">{error}</div>}
						{logs && (
							<ol>
								{stages.slice(0, stage + 1).map((s, i) => (
									<li key={s}>
										{i < stage ? "✓" : tab.closed ? "×" : "…"} {s}
									</li>
								))}
							</ol>
						)}
					</div>
				</div>
			)}
			<div
				className="sessionbody"
				style={{ visibility: started && !summary ? "visible" : "hidden" }}
			>
				<div className="screenpane">
					<div ref={ref} className="emulator" />
					{search && (
						<div className="termfind sessionrow">
							<input
								ref={(el) => {
									if (el && active) el.focus();
								}}
								placeholder="Buscar en terminal"
								value={q}
								onChange={(e) => {
									Q(e.target.value);
									Miss(false);
								}}
								onKeyDown={(e) => {
									if (e.key === "Enter") findText(e.shiftKey);
									if (e.key === "Escape") SearchOpen(false);
								}}
							/>
							{miss && <small>Sin resultados</small>}
							<button
								type="button"
								title="Anterior"
								onClick={() => findText(true)}
							>
								<ChevronUp />
							</button>
							<button
								type="button"
								title="Siguiente"
								onClick={() => findText()}
							>
								<ChevronDown />
							</button>
							<button
								type="button"
								title="Cerrar búsqueda"
								onClick={() => SearchOpen(false)}
							>
								<X />
							</button>
						</div>
					)}
				</div>
				{panel && (
					<div className="sessionpanel" data-panel={panel}>
						<div className="sessionrow paneltabs">
							{panels.map(([name, Icon]) => (
								<button
									key={name}
									type="button"
									title={name}
									aria-pressed={panel === name}
									onClick={() => Panel(name)}
								>
									<Icon />
								</button>
							))}
							<span className="grow" />
							<button
								type="button"
								title="Ocultar panel"
								onClick={() => Panel("")}
							>
								<X />
							</button>
						</div>
						<div className="panelcontent" key={panel}>
							<div className="sessionrow">
								<strong className="grow">{panel}</strong>
								{panel === "Snippets" && (
									<button type="button" onClick={create}>
										<Plus />
										Nuevo
									</button>
								)}
							</div>
							{panel === "Apariencia" && <Appearance look={look} />}
							{panel === "Sesión" && (
								<>
									<div className="sessionrow">
										<ServerMark host={host} />
										<b className="grow">{tab.h.name}</b>
										{env.kind !== "none" && (
											<span
												style={{
													fontSize: 10,
													fontWeight: 700,
													padding: "2px 6px",
													borderRadius: 6,
													border: `1px solid ${env.color}`,
													color: env.color,
												}}
											>
												{env.label}
											</span>
										)}
									</div>
									{[
										["Servidor", tab.h.address],
										["Usuario", tab.h.user],
										["Puerto SSH", tab.h.port],
										["Sistema", host.os || "Sin identificar"],
										["Duración", runtime],
										["Dimensiones", size],
									].map(([label, v]) => (
										<div key={label} className="sessionrow datum">
											<small className="grow">{label}</small>
											{v}
										</div>
									))}
									<label className="sessionrow" style={{ gap: 8 }}>
										<input
											type="checkbox"
											checked={autoReconnect}
											onChange={(e) => {
												const next = e.target.checked;
												SetAutoReconnect(next);
												try {
													localStorage.setItem(
														"astro.auto_reconnect",
														next ? "1" : "0",
													);
												} catch {}
											}}
										/>
										<small>Reconectar automáticamente al caer</small>
									</label>
									<button
										type="button"
										disabled={!ready}
										onClick={() => {
											instance.current?.term.focus();
											run(send(tab.id, HEALTH_CHECK_CMD + "\r"));
										}}
									>
										<Activity />
										Estado rápido
									</button>
									<button type="button" disabled={!ready} onClick={files}>
										<FolderOpen />
										Abrir SFTP
									</button>
								</>
							)}
							{panel === "Historial" && (
								<>
									{!events.length && <small>Sin conexiones registradas</small>}
									{events.map((v) => (
										<div className="datum" key={v.id}>
											{v.event}
											<small>
												{date(v.started)}{" "}
												{v.ended ? " · " + elapsed(v.ended - v.started) : ""}
											</small>
										</div>
									))}
								</>
							)}
							{panel === "Snippets" && (
								<>
									<small>
										{ready ? "Ejecutar en " + tab.h.name : "Sesión cerrada"}
									</small>
									{!snippets.length && (
										<button type="button" onClick={create}>
											<Plus />
											Crear primer snippet
										</button>
									)}
									{snippets.map((s) => (
										<SnippetAction
											key={s.id}
											snippet={s}
											enabled={ready && active}
											execute={(cmd) => {
												if (!ready || !active || !cmd.trim()) return;
												run(
													(async () => {
														if (
															env.kind === "prod" &&
															isDangerousCommand(cmd) &&
															!(await decide(
																"Confirmar comando en PROD",
																`Vas a ejecutar un comando potencialmente destructivo en ${tab.h.name} (PROD):\n\n${cmd}`,
																"Ejecutar",
																"danger",
															))
														)
															return;
														SearchOpen(false);
														instance.current?.term.focus();
														await send(
															tab.id,
															cmd
																.replace(/\r?\n/g, "\r")
																.replace(/\r+$/, "") + "\r",
														);
													})(),
												);
											}}
										/>
									))}
								</>
							)}
						</div>
					</div>
				)}
			</div>
			{mobile && ready && !summary && (
				<TerminalKeys
					focus={() => instance.current?.term.focus()}
					input={(value) => run(send(tab.id, value))}
				/>
			)}
			{started > 0 && !summary && (
				<div className="sessionrow statusline">
					<span className={ready ? "lit" : ""}>●</span>
					{env.kind !== "none" && (
						<small
							style={{
								fontWeight: 700,
								color: env.color,
								padding: "0 4px",
							}}
						>
							{env.label}
						</small>
					)}
					<span className="truncate">{address}</span>
					<small>{runtime}</small>
					<span className="grow" />
					{tab.closed ? (
						<>
							{countdown !== null && (
								<button type="button" onClick={() => SetAutoReconnect(false)}>
									Reconectando en {countdown}s · Cancelar
								</button>
							)}
							<button
								type="button"
								onClick={() => {
									Review(false);
									SearchOpen(false);
								}}
							>
								Ver resumen
							</button>
							<button type="button" onClick={retry}>
								<RotateCw />
								Reconectar
							</button>
						</>
					) : (
						<small>{size}</small>
					)}
					<button
						type="button"
						title="Buscar · Ctrl + Shift + F"
						onClick={() => SearchOpen(!search)}
					>
						<Search />
					</button>
					<button
						type="button"
						disabled={!ready}
						title="Archivos SFTP"
						onClick={files}
					>
						<FolderOpen />
					</button>
					{panels.map(([name, Icon]) => (
						<button
							key={name}
							type="button"
							title={name}
							aria-pressed={panel === name}
							onClick={() => Panel(panel === name ? "" : name)}
						>
							<Icon />
							{name === "Apariencia" && p.name}
						</button>
					))}
				</div>
			)}
		</section>
	);
}
