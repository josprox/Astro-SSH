import { bounds } from "./useDeck";
import type { Rect } from "./deck";
import { GripHorizontal } from "lucide-react";
import { TerminalKeys } from "./ui/TerminalKeys";
import { directory, bashIntegration } from "./observe";
import { Containers, MonitorPanel, Sessions } from "./ObservePanel";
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
import {
	type Settings,
	type Host,
	type Tab,
	type Destination,
	tabName,
	send,
	report,
	run,
} from "./model";
export async function login(
	h: Host,
	id: string,
	test = false,
	target?: Destination,
) {
	const destination = target && {
		engine: target.engine,
		id: target.id,
		address: h.address,
		port: h.port,
		user: h.user,
		sudo: !!target.sudo,
	};
	try {
		await invoke("connect", { host: h.id, id, test, destination });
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
		await invoke("connect", { host: h.id, id, test, destination, accept: fp });
	}
}
import { Appearance, family, type Look } from "./Appearance";
import { ServerMark } from "./Desktop";
import {
	Activity,
	Maximize2,
	Minimize2,
	LockKeyhole,
	Boxes,
	PanelsTopLeft,
	LayoutDashboard,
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
	["Contenedores", Boxes],
	["tmux y screen", PanelsTopLeft],
	["Snippets", Braces],
	["Historial", Clock3],
	["Apariencia", Palette],
] as const;
type Props = {
	tab: Tab;
	settings: Settings;
	active: boolean;
	box?: Rect;
	dropTarget?: boolean;
	pane?: number;
	overview?: () => void;
	maximize?: () => void;
	activate?: () => void;
	openDestination?: (destination: Destination) => void;
	directoryChanged?: (cwd: string) => void;
	followChanged?: (follow: boolean) => void;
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
	box, dropTarget,
	pane = 0,
	overview,
	maximize,
	activate,
	openDestination,
	directoryChanged,
	followChanged,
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
		[singlePanel, setSinglePanel] = useState("Snippets"),
		[search, SearchOpen] = useState(false),
		[q, Q] = useState(""),
		[started, Start] = useState(0),
		[duration, Duration] = useState(0),
		[size, Size] = useState(""),
		[miss, Miss] = useState(false);
	const { palette: p, pref } = look;
	const [menu, Menu] = useState<{ x: number; y: number }>();
	const [panePanel, setPanePanel] = useState("");
	const [focused, setFocused] = useState(false);
	const [large, setLarge] = useState(false);
	const panel = pane ? panePanel : focused ? "" : singlePanel;
	const selectPanel = (name: string) => {
		if (!name) setLarge(false);
		if (pane) setPanePanel(name);
		else {
			if (name) setFocused(false);
			setSinglePanel(name);
		}
	};
	const [endedAt, EndedAt] = useState(0),
		[review, Review] = useState(false),
		[countdown, SetCountdown] = useState<number | null>(null);
	const retryRef = useRef(retry);
	retryRef.current = retry;
	const [sudoDocker, setSudoDocker] = useState(false);
	const dismissMenu = useCallback(() => Menu(undefined), []);
	const env = classifyEnv(host);
	useEffect(() => {
		if (!active) {
			Menu(undefined);
			setLarge(false);
		}
	}, [active]);
	const summary = Boolean(started && tab.closed && !review);
	const ready = started > 0 && !tab.closed;
	useEffect(() => {
		if (
			!tab.closed ||
			!error ||
			(!started && !tab.attempt) ||
			/clave cambiada|huella|modificada|autenticación|rechazad|cancelada|terminó con código|inválido|destino SSH cambió|servidor desconocido|identidad ausente/i.test(
				error,
			)
		) {
			SetCountdown(null);
			return;
		}
		let remaining = started ? 3 : Math.min(30, 3 * 2 ** (tab.attempt ?? 0));
		SetCountdown(remaining);
		const timer = setInterval(() => {
			remaining -= 1;
			if (remaining <= 0) {
				clearInterval(timer);
				SetCountdown(null);
				retryRef.current();
			} else {
				SetCountdown(remaining);
			}
		}, 1000);
		return () => clearInterval(timer);
	}, [started, tab.closed, tab.attempt, error]);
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
			lineHeight: 1.24,
			fontWeight: 400,
			fontWeightBold: 600,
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
		let folderTimer: ReturnType<typeof setTimeout> | undefined;
		const osc = term.parser?.registerOscHandler(7, (data) => {
			const cwd = directory(data, h.address);
			if (cwd && directoryChanged) {
				clearTimeout(folderTimer);
				folderTimer = setTimeout(() => directoryChanged(cwd), 120);
			}
			return true;
		});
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
			selectPanel("");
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
				await login(h, id, false, tab.destination);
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
			clearTimeout(folderTimer);
			osc?.dispose();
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
		"--sky": p.blue,
		"--violet": p.magenta,
		"--amber": p.yellow,
		"--ink": p.foreground,
		"--accent": p.light ? p.blue : p.green,
		colorScheme: p.light ? "light" : "dark",
	} as CSSProperties;
	const events = history.filter((v) => v.host === tab.h.name);
	return (
		<section
			className="console studio"
			data-deck-id={tab.id}
			data-drop={dropTarget}
			data-pane={pane}
			data-large={large && !!panel && active && ready}
			data-current={active}
			data-focus={focused && !pane}
			onPointerDownCapture={() => {
				if (pane && !active) activate?.();
			}}
			onFocusCapture={() => {
				if (pane && !active) activate?.();
			}}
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
			style={{ ...style, ...bounds(large && panel && active && ready ? undefined : box), display: active || pane ? "flex" : "none" }}
		>
			{pane > 0 && (
				<button
					type="button"
					className="paneTitle"
					title="Arrastra para intercambiar · Doble clic para ampliar"
					onDoubleClick={maximize}
					onClick={() => instance.current?.term.focus()}
				>
					<GripHorizontal size={15} />
					<span className="truncate">
						{pane}. {tabName(tab)} · {address}
					</span>
					{env.kind !== "none" && (
						<strong style={{ color: env.color }}>{env.label}</strong>
					)}
				</button>
			)}
			{menu && instance.current && active && (
				<TerminalMenu
					pos={menu}
					term={instance.current.term}
					ready={ready}
					dismiss={dismissMenu}
					search={() => SearchOpen(true)}
					panel={selectPanel}
					files={files}
					retry={retry}
				/>
			)}
			{summary && (
				<SessionSummary
					countdown={countdown}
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
								<strong>{tabName(tab)}</strong>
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
						{countdown !== null && <small>Reconectando en {countdown} s</small>}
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
					{!pane && (
						<div className="terminalHead sessionrow">
							<SquareTerminal />
							<b className="truncate">{tabName(tab)}</b>
							<small className="truncate">
								{tab.cwd && !tab.destination ? tab.cwd : host.os}
							</small>
							<span className="grow" />
							<button
								type="button"
								title="Buscar · Ctrl + Shift + F"
								onClick={() => SearchOpen(!search)}
							>
								<Search />
							</button>
							<button
								type="button"
								title={ready ? "Archivos SFTP" : "SFTP no disponible"}
								disabled={!ready}
								onClick={files}
							>
								<FolderOpen /> SFTP
							</button>
							<button
								type="button"
								title={focused ? "Mostrar herramientas" : "Modo concentración"}
								onClick={() => setFocused(!focused)}
							>
								{focused ? <Minimize2 /> : <Maximize2 />}
							</button>
						</div>
					)}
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
						<div className="panelHeading sessionrow">
							<strong className="grow">{panel}</strong>
							<button
								type="button"
								title={large ? "Restaurar panel" : "Ampliar panel"}
								aria-pressed={large}
								onClick={() => setLarge(!large)}
							>
								{large ? <Minimize2 /> : <Maximize2 />}
							</button>
							{panel === "Snippets" && (
								<button type="button" onClick={create}>
									<Plus />
									Nuevo
								</button>
							)}
							<button
								type="button"
								title="Ocultar panel"
								onClick={() => selectPanel("")}
							>
								<X />
							</button>
						</div>
						<div className="panelcontent" key={panel}>
							{panel === "Apariencia" && <Appearance look={look} />}
							{panel === "Contenedores" &&
								(ready && active && openDestination ? (
									<Containers
										key={String(sudoDocker)}
										id={tab.id}
										open={openDestination}
										sudo={sudoDocker}
										changeSudo={setSudoDocker}
									/>
								) : (
									<small>
										Activa la sesión para consultar los contenedores.
									</small>
								))}
							{panel === "tmux y screen" &&
								(ready && active && openDestination ? (
									<Sessions id={tab.id} open={openDestination} />
								) : (
									<small>Activa la sesión para consultar tmux y screen.</small>
								))}
							{panel === "Sesión" && (
								<>
									<div className="sessionrow hostIdentity">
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
									{ready && active && <MonitorPanel id={tab.id} />}
									{tab.destination ? (
										<small>
											{tab.destination.label} · SFTP y las métricas corresponden
											al servidor SSH original.
										</small>
									) : (
										<label className="sessionrow">
											<input
												type="checkbox"
												disabled={!ready}
												checked={!!tab.follow}
												onChange={(e) => followChanged?.(e.target.checked)}
											/>
											Seguir directorio en SFTP
										</label>
									)}
									{tab.follow && (
										<small>
											{tab.cwd ||
												"Esperando el directorio de la terminal (OSC 7)…"}
										</small>
									)}
									{ready && tab.follow && !tab.cwd && (
										<button
											type="button"
											onClick={() =>
												run(
													(async () => {
														if (
															await decide(
																"Activar en Bash 5.1 o superior",
																"Comprueba que estás en el prompt de Bash del servidor original. Se añadirá un aviso de directorio a PROMPT_COMMAND durante esta sesión, sin modificar archivos.\n\n" +
																	bashIntegration,
																"Activar",
																"command",
															)
														)
															await send(tab.id, bashIntegration + "\r");
													})(),
												)
											}
										>
											Activar avisos en Bash
										</button>
									)}
									<div className="hostFacts">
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
									</div>
									<div className="autoStatus">
										<RotateCw />
										Reconexión automática activa
									</div>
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
										{ready ? "Ejecutar en " + tabName(tab) : "Sesión cerrada"}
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
															cmd.replace(/\r?\n/g, "\r").replace(/\r+$/, "") +
																"\r",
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
				<div className="toolRail">
					{overview && (
						<button
							type="button"
							className="overviewTool"
							title="Todas las máquinas y comandos"
							onClick={overview}
						>
							<LayoutDashboard />
							<span>Todas</span>
						</button>
					)}
					{panels.map(([name, Icon], i) => (
						<button
							type="button"
							key={name}
							title={name}
							aria-pressed={panel === name}
							onClick={() => selectPanel(panel === name ? "" : name)}
						>
							<Icon />
							<span>
								{
									[
										"Sesión",
										"Docker / VM",
										"tmux",
										"Snippets",
										"Historial",
										"Tema",
									][i]
								}
							</span>
						</button>
					))}
				</div>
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
					<LockKeyhole />
					<b>SSH</b>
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
					<span className="truncate">
						{tab.destination && tab.destination.label + " · "}
						{address}
					</span>
					<small>{runtime}</small>
					<span className="grow" />
					{tab.closed ? (
						<>
							{countdown !== null && (
								<small>Reconectando en {countdown} s</small>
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
					{pane > 0 && (
						<>
							<button
								type="button"
								title="Buscar · Ctrl + Shift + F"
								onClick={() => SearchOpen(!search)}
							>
								<Search />
							</button>
							<button
								type="button"
								title="Archivos SFTP"
								disabled={!ready}
								onClick={files}
							>
								<FolderOpen />
							</button>
						</>
					)}
					<small className="themeName">{p.name}</small>
				</div>
			)}
		</section>
	);
}
