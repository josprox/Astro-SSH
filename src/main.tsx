import { NavigationButton, NavigationDock } from "./ui/Navigation";
import { invoke, isTauri, mobile, isNarrowViewport, useNarrow } from "./runtime";
import { DialogHost, decide, askText } from "./Dialogs";
import {
	MenuHost,
	showMenu,
	fieldMenu,
	buttonActions,
	type Action,
} from "./ContextMenu";
import { Check, Copy, RefreshCw, Pencil } from "lucide-react";
import { WindowBar, ServerMark, EmptyGraphic, quickTarget } from "./Desktop";
import "./style.css";
import "./desktop.css";
import { Tunnels } from "./Tunnels";
import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import {
	LayoutDashboard,
	FolderOpen,
	FileKey2,
	PanelTop,
	SlidersHorizontal,
	Server,
	FolderTree,
	KeyRound,
	ShieldCheck,
	TerminalSquare,
	History,
	Settings,
	Search,
	Plus,
	Star,
	FolderPlus,
	PanelRight,
	LayoutGrid,
	List,
	Play,
	X,
	ChevronsRight,
	Activity,
	HardDrive,
	ArrowUpRight,
	ArrowLeftRight,
	Scale,
} from "lucide-react";
import {
	type Data,
	type Identity,
	type Snapshot,
	type Host,
	type Tab,
	type Destination,
	tabName,
	type Snippet,
	fresh,
	match,
	run,
	report,
	send,
	date,
} from "./model";
import "./library.css";
import { Appearance, useAppearance } from "./Appearance";
import { useUpdates } from "./Updates";
import {
	IdentityForm,
	PublicKey,
	Vault,
	type Picked,
	type Mode,
} from "./Keyring";
import { Modal, HostForm, Backups } from "./Forms";
import { CommandPalette } from "./CommandPalette";
import { Console, login } from "./Terminal";
import { useDeck, useSplits } from "./useDeck";
import { isTerminal } from "./model";
import { rotation } from "./deck";
import { MosaicBar, panes } from "./Mosaic";
import { CsvImport } from "./CsvImport";
const Explorer = lazy(() =>
	import("./Explorer").then((m) => ({ default: m.Explorer })),
);
const sections = [
	["Servidores", Server],
	["Grupos", FolderTree],
	["Identidades", ShieldCheck],
	["Claves SSH", KeyRound],

	["Túneles", ArrowLeftRight],
	["Snippets", TerminalSquare],
	["Historial", History],
	["Inicio", LayoutDashboard],
	["Ajustes", Settings],
] as const;
const appPalettes = [
	{ id: "astro", label: "Astro", color: "linear-gradient(135deg,#38bdf8,#818cf8)" },
	{ id: "nebulosa", label: "Nebulosa", color: "linear-gradient(135deg,#a78bfa,#f472b6)" },
	{ id: "oceano", label: "Océano", color: "linear-gradient(135deg,#22d3ee,#0284c7)" },
	{ id: "aurora", label: "Aurora", color: "linear-gradient(135deg,#4edea3,#10b981)" },
	{ id: "solar", label: "Solar", color: "linear-gradient(135deg,#fbbf24,#fb923c)" },
	{ id: "grafito", label: "Grafito", color: "linear-gradient(135deg,#93c5fd,#64748b)" },
] as const;
const empty: Identity = { id: "", name: "", kind: "password" };
function App() {
	const narrow = useNarrow();
	const [appPalette, setAppPalette] = useState(() => {
		try {
			const saved = localStorage.getItem("astro.ui_theme");
			if (saved && appPalettes.some((p) => p.id === saved)) return saved;
		} catch {}
		return "astro";
	});
	const [snapshot, V] = useState<Snapshot>(),
		[error, Err] = useState(""),
		[notice, Info] = useState(""),
		[page, P] = useState("Inicio"),
		[side, Side] = useState(() => !isNarrowViewport()),
		[right, Right] = useState(false),
		[q, Q] = useState(""),
		[group, G] = useState(""),
		[fav, F] = useState(false),
		[grid, Grid] = useState(true),
		[order, O] = useState("name"),
		[selected, S] = useState(""),
		[host, H] = useState<Host>(),
		[identity, I] = useState<Identity>(),
		[snippet, U] = useState<Snippet>(),
		[rawTabs, T] = useState<Tab[]>([]),
		[active, A] = useState(""),
		[explore, Explore] = useState(false);
	const deck = useDeck(rawTabs);
	const {tabs,mosaic,setMosaic,layout,setLayout} = deck;
	const updates = useUpdates(tabs.length > 0 || !snapshot);
	const [editorIdentity, SetEditorIdentity] = useState<string>();
	const [ready, Ready] = useState<string[]>([]);
	const [overview, setOverview] = useState(false);
	const terminals = tabs.filter(isTerminal);
	const [fileTarget, setFileTarget] = useState<string>();
	const visibleTabs = page === "Terminal" && !narrow ? panes(tabs, active) : [];
	const tiled = mosaic && visibleTabs.length > 1;
	const splits = useSplits(deck, tiled ? visibleTabs.length : 0, tiled && !overview && !!snapshot);
	// biome-ignore lint/correctness/useExhaustiveDependencies: leaving the page or selecting another tab exits the fleet view.
	useEffect(() => {
		setOverview(false);
	}, [page, active]);
	const [picked, Pick] = useState<Picked>(),
		[mode, ModeSet] = useState<Mode>("save"),
		[choosing, Choosing] = useState(false),
		[publicKey, View] = useState(""),
		[fromEditor, FromEditor] = useState(false),
		[settingsTab, SettingsTab] = useState("General"),
		[paletteOpen, SetPaletteOpen] = useState(false),
		[knownQuery, SetKnownQuery] = useState("");
	function launch(action: Mode, item?: Identity, inside = false) {
		if (choosing) return;
		run(
			(async () => {
				Choosing(true);
				try {
					const file =
						action === "import"
							? await invoke<Picked | null>("pick_key")
							: undefined;
					if (file === null) return;
					Err("");
					Pick(file);
					ModeSet(action);
					FromEditor(inside);
					I(item ?? { ...empty, kind: action === "save" ? "password" : "key" });
				} finally {
					Choosing(false);
				}
			})(),
		);
	}
	const [draft, D] = useState<Host>();
	async function edit(h: Host) {
		if (narrow) {
			Side(false);
			showNav(false);
		}
		if (
			host &&
			host.id !== h.id &&
			!(await decide(
				"Descartar edición",
				"Los cambios sin guardar se perderán.",
				"Descartar",
				"danger",
			))
		)
			return false;
		if (host?.id === h.id) {
			P("Servidores");
			return true;
		}
		SetEditorIdentity(undefined);
		H(h);
		D(h);
		Right(false);
		P("Servidores");
		return true;
	}
	function dismiss() {
		H(undefined);
		D(undefined);
	}
	const appearance = useAppearance();
	const [terminalNav, showNav] = useState(false);
	const search = useRef<HTMLInputElement>(null);
	async function refresh() {
		const v = await invoke<Snapshot>("snapshot");
		V(v);
		return v;
	}
	function go(p: string) {
		if (p !== "SFTP") setFileTarget(undefined);
		if (narrow) {
			Side(false);
			showNav(false);
		}
		P(p);
		Q("");
		G("");
		F(false);
		if (p === "SFTP") Explore(true);
		if (p === "Servidores" || p === "Historial" || p === "Inicio")
			run(refresh());
	}
	// biome-ignore lint/correctness/useExhaustiveDependencies: el ciclo de vida depende del identificador o estado indicado, no de callbacks recreados en cada render.
	useEffect(() => {
		const failure = (e: Event) => Err((e as CustomEvent).detail);
		const keys = (e: KeyboardEvent) => {
			if (
				document.querySelector(".modal") ||
				(e.target instanceof HTMLElement && e.target.closest(".studio"))
			)
				return;
			if (e.key === "Escape" && document.querySelector(".editor")) {
				dismiss();
				return;
			}
			if (document.querySelector(".editor")) return;
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
				e.preventDefault();
				SetPaletteOpen((open) => !open);
				return;
			}
			if (e.ctrlKey && e.key === "n") {
				e.preventDefault();
				edit(fresh());
			}
		};
		const sync = (e: Event) => {
			const id = (e as CustomEvent<string>).detail;
			Ready((old) => [...old, id]);
			T(old => old.map(t => t.id === id && t.attempt ? { ...t, attempt: 0 } : t));
			run(refresh());
		};
		window.addEventListener("connected", sync);
		window.addEventListener("failure", failure);
		window.addEventListener("keydown", keys);
		if (isTauri()) run(refresh());
		else
			Err(
				"Abre AstroSSH desde la aplicación de escritorio. En desarrollo usa bun run tauri:dev.",
			);
		return () => {
			window.removeEventListener("connected", sync);
			window.removeEventListener("failure", failure);
			window.removeEventListener("keydown", keys);
		};
	}, []);
	useEffect(() => {
		document.documentElement.dataset.theme =
			snapshot?.data.settings.theme ?? "system";
	}, [snapshot]);
	useEffect(() => {
		document.documentElement.dataset.palette = appPalette;
		try {
			localStorage.setItem("astro.ui_theme", appPalette);
		} catch {}
	}, [appPalette]);
	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(() => Info(""), 3500);
		return () => clearTimeout(timer);
	}, [notice]);
	useEffect(() => {
		if (narrow) {
			Side(false);
			showNav(false);
		}
	}, [narrow]);
	useEffect(() => {
		if (!mobile) return;
		window.ferroBack = () => {
			if (
				document.querySelector(
					'[role="dialog"],[role="alertdialog"],.menu,.contextMenu',
				)
			) {
				document.dispatchEvent(
					new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
				);
				return;
			}
			if (side || terminalNav) {
				Side(false);
				showNav(false);
				return;
			}
			const close = document.querySelector<HTMLButtonElement>(
				".inspector:not([hidden]) .paneTitle button,.details .row button",
			);
			if (close) {
				close.click();
				return;
			}
			if (page !== "Servidores") {
				go("Servidores");
				return;
			}
			void invoke("background");
		};
		return () => {
			delete window.ferroBack;
		};
	});
	const banner = (error || notice) && (
		<div className={"toast " + (error ? "danger" : "")} role="alert">
			{error || notice}
			<button
				type="button"
				onClick={() => {
					Err("");
					Info("");
				}}
			>
				<X />
			</button>
		</div>
	);
	useEffect(() => {
		function shortcut(e: KeyboardEvent) {
			if (!e.ctrlKey || e.altKey || e.metaKey || !tabs.length || !snapshot) return;
			const k = e.key.toLowerCase();
			const cycle = k === "tab";
			const direct = !e.shiftKey && /^[1-9]$/.test(k);
			const toggle = e.shiftKey && k === "m" && page === "Terminal";
			const closing = !e.shiftKey && k === "w";
			if (!cycle && !direct && !toggle && !closing) return;
			e.preventDefault();
			e.stopPropagation();
			if (paletteOpen || document.querySelector('.modal,.editor,[role="dialog"],[role="alertdialog"]')) return;
			if (closing) {
				if (e.repeat || overview) return;
				if (e.target instanceof HTMLElement && e.target.closest('input,textarea:not(.xterm-helper-textarea),[contenteditable=true]')) return;
				const t = tabs.find(x => x.id === active);
				if (t && (t.kind ?? "Terminal") === page && (page !== "SFTP" || !document.querySelector(".sftpEditHead"))) close(t);
				return;
			}
			if (toggle) {
				if (!e.repeat) { setOverview(false); setMosaic(!mosaic); }
				return;
			}
			const list = rotation(tabs, cycle && mosaic && !narrow && !overview, splits.mode);
			const i = list.findIndex(t => t.id === active);
			const next = list[direct ? Number(k)-1 : (i + (e.shiftKey ? -1 : 1) + list.length) % list.length];
			if (next) { A(next.id); setOverview(false); go(next.kind ?? "Terminal"); }
		}
		window.addEventListener("keydown", shortcut, true);
		return () => window.removeEventListener("keydown", shortcut, true);
	});
	if (!snapshot)
		return (
			<main>
				{banner}
				<h1>AstroSSH</h1>
				{error ? (
					<button type="button" onClick={() => run(refresh())}>
						Reintentar
					</button>
				) : (
					"Abriendo inventario local…"
				)}
			</main>
		);
	const { data: d, history, known } = snapshot;
	const { hosts, settings, identities, snippets } = d;
	const live = tabs.filter((t) => !t.closed && ready.includes(t.id)),
		cur = live.find((t) => t.id === active) ?? live[0];
	async function save(patch: Partial<Data>) {
		await invoke("update", { data: { ...d, ...patch } });
		await refresh();
	}
	const look = {
		...appearance,
		size: settings.font,
		resize: (font: number) => run(save({ settings: { ...settings, font } })),
	};
	const put = (h: Host) =>
		save({ hosts: [...hosts.filter((x) => x.id !== h.id), h] });
	function connect(h: Host, workspace = "Terminal", destination?: Destination) {
		const id = crypto.randomUUID();
		const kind = workspace === "SFTP" || workspace === "Túneles" ? workspace : "Terminal";
		T((old) => [...old, { id, h, kind, destination }]);
		A(id);
		go(kind);
	}
	function close(t: Tab) {
		if (!t.closed && ready.includes(t.id)) run(send(t.id));
		Ready((old) => old.filter((id) => id !== t.id));
		T((old) => old.filter((x) => x.id !== t.id));
		if (t.id === active) {
			const index = tabs.indexOf(t);
			const other = tabs[index+1] ?? tabs[index-1];
			A(other?.id || "");
			if (!other) go("Servidores");
			else if (page === "Terminal" || page === "SFTP" || page === "Túneles") go(other.kind ?? "Terminal");
		}
	}
	async function groupEdit(prev?: string) {
		const name = (
			await askText({
				title: prev ? "Renombrar grupo" : "Nuevo grupo",
				kind: "group",
				field: "Nombre del grupo",
				initial: prev,
				placeholder: "Ej. Producción",
				accept: prev ? "Guardar cambios" : "Crear grupo",
				validate: (value) =>
					value !== prev && d.groups.includes(value)
						? "Ya existe un grupo con este nombre."
						: "",
			})
		)?.trim();
		if (!name || name === prev) return;
		run(
			save({
				groups: [...d.groups.filter((g) => g !== prev), name],
				hosts: hosts.map((h) => (h.group === prev ? { ...h, group: name } : h)),
			}),
		);
	}
	const filtered = hosts
		.filter(
			(h) =>
				(!fav || h.favorite) &&
				(!group || h.group === group) &&
				match(
					q,
					h.name,
					h.address,
					h.user + "@" + h.address,
					h.tags,
					h.group,
					h.user,
					h.os,
					h.description,
				),
		)
		.sort((a, b) =>
			order === "name"
				? a.name.localeCompare(b.name)
				: order === "address"
					? a.address.localeCompare(b.address)
					: Number(b.favorite) - Number(a.favorite),
		);
	const sel = filtered.find((h) => h.id === selected) ?? filtered[0];
	const online = (h: Host) => live.filter((t) => t.h.id === h.id);
	const heading = sections.find(([v]) => v === page)?.[0] ?? page;
	const historyList = (list: Snapshot["history"]) =>
		list.length ? (
			list.map((v) => (
				<div key={v.id} className="item historyrow">
					<Activity />
					<b>{v.host}</b>
					<span className="truncate grow">{v.event}</span>
					<small>
						{date(v.started)}{" "}
						{v.ended ? " · " + (v.ended - v.started) + " s" : ""}
					</small>
				</div>
			))
		) : (
			<p>Aún no hay actividad registrada.</p>
		);
	const groups = d.groups
		.filter((g) => match(q, g))
		.map((g) => (
			<div className="item groupRow" key={g}>
				<FolderTree />
				<button
					type="button"
					className="grow"
					onClick={() => {
						go("Servidores");
						G(g);
					}}
				>
					{g} · {hosts.filter((h) => h.group === g).length}
				</button>
				<button type="button" onClick={() => groupEdit(g)}>
					Renombrar
				</button>
				<button
					type="button"
					disabled={hosts.some((h) => h.group === g)}
					onClick={async () => {
						if (await decide("Eliminar grupo", g, "Eliminar", "danger"))
							run(save({ groups: d.groups.filter((x) => x !== g) }));
					}}
				>
					Eliminar
				</button>
			</div>
		));
	const commands = snippets
		.filter((s) => match(q, s.name, s.category, s.command))
		.map((s) => (
			<div className="item snippetrow" key={s.id}>
				<TerminalSquare />
				<div className="grow truncate">
					<b>
						{s.category ? s.category + " / " : ""}
						{s.name}
					</b>
					<p>{s.command}</p>
				</div>
				<button
					type="button"
					disabled={!cur}
					onClick={async () => {
						if (!cur) return;
						try {
							const values = new Map<string, string>();
							for (const [, key] of s.command.matchAll(/\{\{(\w+)\}\}/g)) {
								if (values.has(key)) continue;
								const input = await askText({
									title: "Variable del snippet",
									message: s.name,
									field: key,
									accept: "Continuar",
									kind: "command",
								});
								if (input === null) return;
								values.set(key, input);
							}
							const cmd = s.command.replace(
								/\{\{(\w+)\}\}/g,
								(_, key) => values.get(key) ?? "",
							);
							if (
								await decide(
									"Ejecutar en " + cur.h.name,
									cmd,
									"Ejecutar",
									"command",
								)
							) {
								run(send(cur.id, cmd + "\r"));
								A(cur.id);
								go("Terminal");
							}
						} catch (e) {
							report(e);
						}
					}}
				>
					Ejecutar
				</button>
				<button type="button" onClick={() => U(s)}>
					Editar
				</button>
				<button
					type="button"
					onClick={async () => {
						if (await decide("Eliminar snippet", s.name, "Eliminar", "danger"))
							run(save({ snippets: snippets.filter((x) => x.id !== s.id) }));
					}}
				>
					Eliminar
				</button>
			</div>
		));
	const dashboard = page === "Inicio";
	const keysPage = page === "Claves SSH" || page === "Identidades";
	const hostsPage = page === "Servidores" || page === "Buscar";
	const target = quickTarget(q);
	const quick = target
		? hosts.find(
				(v) =>
					v.address === target.address &&
					v.port === target.port &&
					v.user === target.user,
			)
		: filtered.length === 1
			? filtered[0]
			: (filtered.find(
					(v) => v.name.toLowerCase() === q.trim().toLowerCase(),
				) ?? filtered.find((v) => v.id === selected));
	function quickOpen() {
		if (quick) connect(quick);
		else if (target) edit({ ...fresh(), ...target, name: target.address });
	}
	const tools = (
		<div className="tools">
			<button
				type="button"
				className="create"
				onClick={() => edit({ ...fresh(), group })}
			>
				<Plus />
				Nuevo servidor
			</button>
			<button type="button" onClick={() => groupEdit()} title="Crear grupo">
				<FolderPlus />
				<span>Nuevo grupo</span>
			</button>
			<div className="grow" />
			<button
				type="button"
				title="Solo favoritos"
				className={fav ? "chosen" : ""}
				onClick={() => F(!fav)}
			>
				<Star fill={fav ? "currentColor" : "none"} />
			</button>
			<select
				aria-label="Grupo"
				value={group}
				onChange={(e) => G(e.target.value)}
			>
				<option value="">Todos los grupos</option>
				{d.groups.map((g) => (
					<option key={g}>{g}</option>
				))}
			</select>
			<select
				aria-label="Ordenar por"
				value={order}
				onChange={(e) => O(e.target.value)}
			>
				<option value="name">Nombre</option>
				<option value="address">Dirección</option>
				<option value="favorite">Favoritos primero</option>
			</select>
			<button type="button" title="Cambiar vista" onClick={() => Grid(!grid)}>
				{grid ? <List /> : <LayoutGrid />}
			</button>
			<button
				type="button"
				title="Detalles"
				className={right ? "chosen" : ""}
				disabled={!sel || !!host}
				onClick={() => Right(!right)}
			>
				<PanelRight />
			</button>
		</div>
	);
	const working = hostsPage && host;
	const showDetails = (hostsPage || dashboard) && !working && right && sel;

	const inventory = (
		<section className="inventory">
			{dashboard && tools}
			<div className="inventoryTitle">
				<h2>{dashboard ? "Mis servidores" : group || "Servidores"}</h2>
				<span>{filtered.length}</span>
			</div>
			<div className={grid ? "servergrid" : "serverlist"}>
				{working && draft && !hosts.some((x) => x.id === draft.id) && (
					<div className="servercell selected">
						<ServerMark host={draft} />
						<div className="truncate">
							<b>{draft.name || draft.address || "Nuevo servidor"}</b>
							<small>SSH · {draft.user || "En edición"}</small>
						</div>
					</div>
				)}
				{!filtered.length && !working ? (
					<div className="blank">
						<EmptyGraphic />
						<h2>
							{hosts.length ? "Sin coincidencias" : "Añade tu primer servidor"}
						</h2>
						<p>
							{hosts.length
								? "Prueba con otra búsqueda o cambia los filtros."
								: "Guarda una conexión para abrir una terminal SSH y explorar archivos por SFTP."}
						</p>
						{hosts.length ? (
							<button
								type="button"
								className="create"
								onClick={() => go("Servidores")}
							>
								Limpiar filtros
							</button>
						) : (
							<div className="row">
								<button
									type="button"
									className="primary"
									onClick={() => edit(fresh())}
								>
									<Plus />
									Nuevo servidor
								</button>
								<button
									type="button"
									onClick={() => {
										SettingsTab("Copias e importación");
										go("Ajustes");
									}}
								>
									Importar
								</button>
							</div>
						)}
					</div>
				) : (
					filtered.map((h) => {
						const view = working && draft?.id === h.id ? draft : h;
						return (
							<div
								key={h.id}
								data-server={h.id}
								className={
									"servercell " +
									((working ? host.id === h.id : right && sel === h)
										? "selected"
										: "")
								}
							>
								<button
									className="cellbody"
									type="button"
									onClick={async () => {
										if (host && host.id !== h.id) {
											if (
												!(await decide(
													"Descartar edición",
													"Los cambios sin guardar se perderán.",
													"Descartar",
													"danger",
												))
											)
												return;
											dismiss();
										}
										S(h.id);
										Right(true);
									}}
									onDoubleClick={() => connect(h)}
								>
									<ServerMark host={view} />
									<span className="truncate grow">
										<b>{view.name}</b>
										<small>
											{view.os || "SSH"} · {view.user}
											{!grid && "@" + view.address + ":" + view.port}
										</small>
									</span>
								</button>
								{!grid && <small>{h.group}</small>}
								{online(h).length > 0 && <span className="dot" />}
								<button
									type="button"
									className={h.favorite ? "starred" : "cellaction"}
									title="Favorito"
									onClick={() => run(put({ ...h, favorite: !h.favorite }))}
								>
									<Star fill={h.favorite ? "currentColor" : "none"} />
								</button>
								<button
									type="button"
									className="cellaction"
									title="Conectar"
									onClick={() => connect(h)}
								>
									<Play />
								</button>
							</div>
						);
					})
				)}
			</div>
		</section>
	);
	const sessionPicker = (page === "SFTP" || (page === "Túneles" && !hosts.length)) &&
		!live.length && (
			<div className="sessionPicker">
				<span className="glyph">
					{page === "SFTP" ? <FolderOpen /> : <ArrowLeftRight />}
				</span>
				<h2>
					{page === "SFTP" ? "Explorar archivos remotos" : "Crear un túnel SSH"}
				</h2>
				{tabs.some((t) => !t.closed) ? (
					<p>Estableciendo la conexión SSH…</p>
				) : (
					<>
						<p>
							{hosts.length
								? "Elige el servidor al que quieres conectarte."
								: "Añade un servidor para abrir tu primera sesión."}
						</p>
						{hosts.map((h) => (
							<button type="button" key={h.id} onClick={() => connect(h, page)}>
								<ServerMark host={h} />
								<span className="grow truncate">
									{h.name}
									<small>
										{h.user}@{h.address}
									</small>
								</span>
								<ChevronsRight />
							</button>
						))}
						<button type="button" onClick={() => edit(fresh())}>
							<Plus />
							Nuevo servidor
						</button>
					</>
				)}
			</div>
		);
	function context(e: React.MouseEvent) {
		if (fieldMenu(e)) return;
		const el = e.target as Element;
		const open = (title: string, actions: Action[]) =>
			showMenu(e, title, actions);
		const copy = (value: string) => run(navigator.clipboard.writeText(value));
		const newSnippet: Action = [
			"Nuevo snippet",
			() => U({ id: crypto.randomUUID(), name: "", command: "", category: "" }),
			Plus,
		];
		const newServer: Action = [
			"Nuevo servidor",
			() => edit({ ...fresh(), group }),
			Plus,
		];
		const newGroup: Action = ["Nuevo grupo", () => groupEdit(), FolderPlus];
		const reload: Action = ["Actualizar", () => run(refresh()), RefreshCw];
		const select = el.closest("select");
		if (select && !select.disabled) {
			const choices = Array.from(select.options)
				.filter((o) => !o.hidden)
				.map(
					(o): Action => [
						o.label,
						() => {
							select.selectedIndex = o.index;
							select.dispatchEvent(new Event("change", { bubbles: true }));
						},
						o.selected ? Check : ArrowUpRight,
						o.disabled || o.selected,
					],
				);
			if (choices.length)
				return open(
					select.getAttribute("aria-label") || "Seleccionar",
					choices,
				);
		}
		const saved = hosts.find(
			(h) => h.id === el.closest<HTMLElement>("[data-server]")?.dataset.server,
		);
		if (saved) {
			const h = saved;
			return open(h.name, [
				["Conectar", () => connect(h), Play],
				[
					"Abrir SFTP",
					() => {
						const session = online(h)[0];
						if (session) {
							A(session.id);
							go("SFTP");
						} else connect(h, "SFTP");
					},
					FolderOpen,
				],
				[
					"Detalles",
					() =>
						el
							.closest("[data-server]")
							?.querySelector<HTMLButtonElement>(".cellbody")
							?.click(),
					PanelRight,
				],
				["Editar", () => edit(h), Pencil],
				[
					"Duplicar",
					() =>
						edit({ ...h, id: crypto.randomUUID(), name: h.name + " (copia)" }),
					Copy,
				],
				[
					h.favorite ? "Quitar de favoritos" : "Añadir a favoritos",
					() => run(put({ ...h, favorite: !h.favorite })),
					Star,
				],
				["Copiar dirección", () => copy(h.address), Copy],
				[
					"Ver historial",
					() => {
						go("Historial");
						Q(h.name);
					},
					History,
				],
			]);
		}
		const tab = tabs.find(
			(t) =>
				t.id === el.closest<HTMLElement>("[data-session]")?.dataset.session,
		);
		if (tab) {
			const h = hosts.find((h) => h.id === tab.h.id);
			const actions: Action[] = [
				[
					"Ver pestaña",
					() => {
						A(tab.id);
						go(tab.kind ?? "Terminal");
					},
					TerminalSquare,
				],
				[
					tab.closed ? "Reconectar" : "Nueva sesión",
					() => {
						if (h) connect(h, tab.kind);
					},
					Play,
					!h,
				],
				[
					"Abrir SFTP",
					() => {
						A(tab.id);
						go("SFTP");
					},
					FolderOpen,
					!ready.includes(tab.id),
				],
				["Copiar dirección", () => copy(tab.h.address), Copy],
				["Cerrar pestaña", () => close(tab), X],
			];
			return open(tab.h.name, actions);
		}
		const modal = el.closest(".modal");
		const row = el.closest(
			".keyRow,.item,.runline,.settingsTabs,.savebar,.endbuttons,.sessionPicker,.keyChoices,.paneltabs,.palettes,.details,.stats,.editor,.transferrow,.endview,.handshake,.sessionpanel .datum,.sessionpanel .sample,.appearance .palettes,.vault .sectionLead,.tools,.backupactions,.sftpeditbar",
		);
		if (row && !modal) {
			const title =
				row.querySelector("b,strong")?.textContent ||
				row.getAttribute("aria-label") ||
				page;
			const actions = buttonActions(row);
			if (row.matches(".runline")) actions.unshift(newSnippet);

			if (row.matches(".runline,.snippetrow")) {
				const command = row.querySelector("code,p")?.textContent || "";
				actions.push(["Copiar comando", () => copy(command), Copy]);
				if (row.matches(".snippetrow")) actions.push(newSnippet);
			}
			if (row.matches(".historyrow,.datum"))
				actions.push([
					"Copiar información",
					() =>
						copy(
							Array.from(row.children)
								.map((c) => c.textContent)
								.join(" · "),
						),
					Copy,
				]);
			if (row.matches(".groupRow")) actions.push(newGroup);
			if (actions.length) return open(title, actions);
		}
		if (modal || el.closest(".shade")) {
			const dialog = modal || document.querySelector(".modal");
			if (dialog?.matches(".ferroPrompt"))
				return open(
					dialog.querySelector("h2")?.textContent || "AstroSSH",
					buttonActions(dialog.querySelector("form")!),
				);
			if (dialog)
				return open(dialog.querySelector("h2")?.textContent || "Diálogo", [
					...buttonActions(dialog),
					[
						"Cerrar",
						() =>
							dialog.querySelector<HTMLButtonElement>(".row button")?.click(),
						X,
					],
				]);
		}
		const activeSection = el.closest("nav button")?.getAttribute("title");
		const section = activeSection || page;
		const actions: Action[] = [];
		if (activeSection)
			actions.push(["Abrir " + section, () => go(section), ArrowUpRight]);
		if (el.closest(".windowbar")) {
			return open("AstroSSH", [
				newServer,
				["Conexiones", () => go("Servidores"), Server],
				["SFTP", () => go("SFTP"), FolderOpen],
				...tabs.map(
					(t): Action => [
						tabName(t),
						() => {
							A(t.id);
							go(t.kind ?? "Terminal");
						},
						TerminalSquare,
					],
				),
			]);
		}
		if (el.closest(".sessionpanel,.statusline")) {
			const studio = el.closest(".studio")!;
			if (
				studio.querySelector(".sessionpanel .runline") ||
				studio.querySelector(".panelcontent strong")?.textContent === "Snippets"
			)
				actions.push(newSnippet);
			const controls = studio.querySelector(".statusline");
			if (controls) actions.push(...buttonActions(controls));
		} else if (
			section === "Servidores" ||
			section === "Inicio" ||
			section === "Buscar"
		) {
			actions.push(
				newServer,
				newGroup,
				[
					grid ? "Vista de lista" : "Vista de cuadrícula",
					() => Grid(!grid),
					grid ? List : LayoutGrid,
				],
				[fav ? "Mostrar todos" : "Solo favoritos", () => F(!fav), Star],
				reload,
			);
		} else if (section === "Grupos") actions.push(newGroup, newServer);
		else if (section === "Claves SSH" || section === "Identidades") {
			actions.push(
				["Importar archivo", () => launch("import"), FileKey2],
				["Generar clave", () => launch("generate"), KeyRound],
				["Nueva identidad", () => launch("save"), ShieldCheck],
			);
		} else if (section === "Snippets")
			actions.push(newSnippet, [
				"Ver servidores",
				() => go("Servidores"),
				Server,
			]);
		else if (section === "Ajustes") {
			for (const label of [
				"General",
				"Terminal",
				"Copias e importación",
				"Huellas SSH",
				"Acuerdos legales",
			])
				actions.push([
					label,
					() => {
						go("Ajustes");
						SettingsTab(label);
					},
					Settings,
				]);
		} else if (section === "Historial")
			actions.push(reload, [
				"Buscar en historial",
				() => {
					go("Historial");
					requestAnimationFrame(() => search.current?.focus());
				},
				Search,
			]);
		else if (section === "Túneles" || section === "SFTP") {
			actions.push(["Servidores", () => go("Servidores"), Server], newServer);
			if (el.closest("form"))
				actions.unshift(...buttonActions(el.closest("form")!));
		}
		if (el.closest("nav"))
			actions.push([
				side ? "Contraer barra lateral" : "Expandir barra lateral",
				() => Side(!side),
				PanelRight,
			]);
		if (!actions.length)
			actions.push(
				newServer,
				["Servidores", () => go("Servidores"), Server],
				["Ajustes", () => go("Ajustes"), Settings],
			);
		return open(section, actions);
	}
	const log = history.filter((v) => match(q, v.host, v.event));
	return (
		<div
			{...deck.props}
			role="application"
			aria-label="AstroSSH"
			onContextMenu={context}
			className={page === "Terminal" ? "shell insession" : "shell"}
		>
			<MenuHost />
			<DialogHost />
			{updates.toast}
			{banner}
			<WindowBar
				dropTarget={deck.over}
				tabs={tabs}
				active={active}
				page={page}
				theme={settings.theme}
				setTheme={(theme) => run(save({ settings: { ...settings, theme } }))}
				go={go}
				select={A}
				close={close}
				toggle={() => {
					if (narrow) {
						Side(!side);
						showNav(!side);
					} else if (page === "Terminal") showNav(!terminalNav);
					else Side(!side);
				}}
				create={() => edit(fresh())}
			/>
			<div className="panes">
				{narrow && side && (
					<button
						type="button"
						aria-label="Cerrar menú"
						className="veil"
						onClick={() => {
							Side(false);
							showNav(false);
						}}
					/>
				)}
				<nav
					style={{
						display: page === "Terminal" && !terminalNav ? "none" : undefined,
					}}
					className={side ? "" : "mini"}
				>
					{sections.map(([v, Icon], i) => (
						<div className={i === 7 ? "navbottom" : ""} key={v}>
							{i === 0 && (
								<div className="sectionname">{side ? "Biblioteca" : ""}</div>
							)}
							{i === 4 && (
								<div className="sectionname">{side ? "Herramientas" : ""}</div>
							)}
							<NavigationButton
								destination={[v, Icon]}
								go={go}
								page={page}
								compact={!side}
								count={v === "Servidores" ? hosts.length : undefined}
							/>
						</div>
					))}
				</nav>
				<div className="workspace">
					{(hostsPage || page === "Historial" || dashboard) && (
						<header>
							<div className="search">
								<Search />
								<input
									ref={search}
									aria-label="Buscar en AstroSSH"
									placeholder={
										page === "Historial"
											? "Filtrar por servidor o actividad"
											: "Buscar servidor o escribir usuario@host:puerto"
									}
									value={q}
									onChange={(e) => {
										Q(e.target.value);
										if (page === "Historial") return;
										P(e.target.value ? "Buscar" : "Servidores");
										G("");
										F(false);
									}}
									onKeyDown={(e) => {
										if (e.key === "Enter" && page !== "Historial") quickOpen();
										if (e.key === "Escape")
											page === "Historial" ? Q("") : go("Servidores");
									}}
								/>
								{q ? (
									<button
										type="button"
										title="Limpiar"
										onClick={() =>
											page === "Historial" ? Q("") : go("Servidores")
										}
									>
										<X />
									</button>
								) : (
									<kbd>Ctrl K</kbd>
								)}
								<button
									type="button"
									style={page === "Historial" ? { display: "none" } : undefined}
									className="quick"
									disabled={!quick && !target}
									onClick={quickOpen}
								>
									{target && !quick ? "Configurar" : "Conectar"}
									<ChevronsRight />
								</button>
							</div>
							{hostsPage && tools}
						</header>
					)}
					<main style={{ display: page === "Terminal" ? "none" : "block" }}>
						{!hostsPage && !keysPage && page !== "SFTP" && <h1>{heading}</h1>}
						{dashboard && (
							<>
								<div className="stats">
									{[
										[Server, "Servidores", hosts.length],
										[Star, "Favoritos", hosts.filter((h) => h.favorite).length],
										[Activity, "Sesiones activas", live.length],
										[
											FolderOpen,
											"Transferencias",
											history.filter((v) => v.event.startsWith("SFTP")).length,
										],
									].map(([Icon, label, n], i) => {
										const Pic = Icon as typeof Server;
										return (
											<button
												type="button"
												className="panel"
												key={String(label)}
												onClick={() => {
													go(
														[
															"Servidores",
															"Servidores",
															cur ? cur.kind ?? "Terminal" : "Servidores",
															"Historial",
														][i],
													);
													if (i === 1) F(true);
													if (i === 2 && cur) A(cur.id);
													if (i === 3) Q("SFTP");
												}}
											>
												<div className="row">
													<Pic />
													{String(label)}
													<ArrowUpRight className="ml-auto" />
												</div>
												<strong>{String(n)}</strong>
											</button>
										);
									})}
								</div>
							</>
						)}
						{["Inicio", "Servidores", "Buscar"].includes(page) && inventory}
						{(dashboard || page === "Historial" || page === "Buscar") && (
							<>
								<h2>Actividad reciente</h2>
								<div className="panel">
									{historyList(dashboard ? log.slice(0, 6) : log)}
								</div>
							</>
						)}
						{["Grupos", "Buscar"].includes(page) && (
							<>
								{page === "Buscar" && <h2>Grupos</h2>}
								<p className="helper">
									Organiza tus servidores por proyecto, entorno o cliente.
									Puedes elegir el grupo al editar un servidor.
								</p>
								<button type="button" onClick={() => groupEdit()}>
									Nuevo grupo
								</button>
								{groups}
							</>
						)}
						{(keysPage || page === "Buscar") && (
							<Vault
								key={page}
								keys={page === "Claves SSH"}
								identities={identities}
								hosts={hosts}
								query={q}
								launch={launch}
								refresh={refresh}
								view={View}
								busy={choosing}
								assign={async (h, identity) => {
									await put({ ...h, identity });
									Info(
										identity ? "Identidad asignada" : "Identidad desvinculada",
									);
								}}
							/>
						)}
						{["Snippets", "Buscar"].includes(page) && (
							<>
								{page === "Buscar" && <h2>Comandos guardados</h2>}
								<p className="helper">
									{cur
										? "Sesión de destino · " + cur.h.name
										: "Guarda comandos para reutilizarlos en una sesión SSH. Usa {{nombre}} para pedir un valor al ejecutar."}
								</p>
								<button
									type="button"
									onClick={() =>
										U({
											id: crypto.randomUUID(),
											name: "",
											command: "",
											category: "",
										})
									}
								>
									Nuevo snippet
								</button>
								{commands}
							</>
						)}
						{page === "Ajustes" && (
							<div className="stack">
								<div className="settingsTabs">
									{(
										[
											["General", SlidersHorizontal],
											["Terminal", TerminalSquare],
											["Copias e importación", PanelTop],
											["Huellas SSH", ShieldCheck],
											["Acuerdos legales", Scale],
										] as const
									).map(([label, Icon]) => (
										<button
											key={label}
											type="button"
											className={settingsTab === label ? "chosen" : ""}
											onClick={() => SettingsTab(label)}
										>
											<Icon />
											{label}
										</button>
									))}
								</div>
								{settingsTab === "Terminal" && (
									<div className="panel looksettings">
										<Appearance look={look} />
									</div>
								)}
								<div hidden={settingsTab !== "General"}>
									{updates.panel}
									<div className="panel fields">
										<label>
											Modo
											<select
												value={settings.theme}
												onChange={(e) =>
													run(
														save({
															settings: { ...settings, theme: e.target.value },
														}),
													)
												}
											>
												<option value="system">Automático (sistema)</option>
												<option value="dark">Oscuro</option>
												<option value="light">Claro</option>
											</select>
										</label>
										{(
											[
												["lines", "Líneas de terminal"],
												["limit", "Editor (MiB)"],
												["parallel", "Transferencias simultáneas"],
											] as const
										).map(([k, l]) => (
											<label key={k}>
												{l}
												<input
													type="number"
													key={settings[k]}
													defaultValue={settings[k]}
													onBlur={(e) => {
														const el = e.target;
														run(
															save({
																settings: {
																	...settings,
																	[k]: Number(el.value),
																},
															}).catch((err) => {
																el.value = String(settings[k]);
																throw err;
															}),
														);
													}}
												/>
											</label>
										))}
									</div>
									<div className="panel" style={{ marginTop: 14 }}>
										<h2>Paleta de la aplicación</h2>
										<p>
											Personaliza el tema visual de todo AstroSSH (barra
											superior, tarjetas, SFTP y paneles).
										</p>
										<div className="appPalettes">
											{appPalettes.map((p) => (
												<button
													key={p.id}
													type="button"
													className="appPaletteCard"
													aria-pressed={appPalette === p.id}
													onClick={() => setAppPalette(p.id)}
												>
													<span
														className="appPaletteDot"
														style={{ background: p.color }}
													/>
													<span className="grow">{p.label}</span>
													{appPalette === p.id && <Check size={15} />}
												</button>
											))}
										</div>
									</div>
									{!mobile && !import.meta.env.VITE_ASTROSSH_MSIX && (
										<div className="panel" style={{ marginTop: 14 }}>
											<h2>CLI (`astrossh`) y PATH</h2>
											<p>
												Usa AstroSSH desde tu terminal (<code>astrossh help</code>,{" "}
												<code>astrossh keygen</code>, <code>astrossh connect</code>,{" "}
												<code>astrossh doctor</code>).
											</p>
											<button
												type="button"
												onClick={() =>
													run(
														invoke<string>("cli_install_path").then((msg) => {
															Info(msg);
														}),
													)
												}
											>
												Instalar comando astrossh en PATH
											</button>
										</div>
									)}
								</div>
								<div hidden={settingsTab !== "Copias e importación"}>
									<Backups d={d} refresh={() => run(refresh())} />
									<CsvImport existing={hosts} save={incoming => save({
										hosts: [...hosts, ...incoming],
										groups: [...new Set([...d.groups, ...incoming.map(h => h.group).filter(Boolean)])],
									})} />
								</div>
								<div className="panel stack" hidden={settingsTab !== "Huellas SSH"}>
									<div className="row">
										<h2 className="grow">Huellas verificadas ({known.length})</h2>
										{known.length > 0 && (
											<input
												placeholder="Filtrar servidor o huella…"
												aria-label="Filtrar huellas SSH"
												value={knownQuery}
												onChange={(e) => SetKnownQuery(e.target.value)}
											/>
										)}
									</div>
									{!known.length && (
										<p>
											Las huellas aparecerán cuando confirmes la identidad de un
											servidor.
										</p>
									)}
									{known
										.filter(
											([endpoint, fp]) =>
												!knownQuery.trim() ||
												match(knownQuery, endpoint, fp),
										)
										.map(([endpoint, fp]) => (
											<div className="item row" key={endpoint}>
												<span className="grow">
													<strong>{endpoint}</strong>
													<br />
													<small>{fp}</small>
												</span>
												<button
													type="button"
													onClick={() => {
														run(navigator.clipboard.writeText(fp));
														Info("Huella SSH copiada");
													}}
												>
													<Copy size={14} /> Copiar
												</button>
												<button
													type="button"
													onClick={async () => {
														if (
															await decide(
																"Olvidar huella SSH",
																"Comprueba la nueva huella con el administrador antes de aceptarla.",
																"Olvidar",
																"danger",
															)
														)
															run(invoke("forget", { endpoint }).then(refresh));
													}}
												>
													Olvidar
												</button>
											</div>
										))}
								</div>
								<div className="panel stack" hidden={settingsTab !== "Acuerdos legales"}>
									<h2>Licencia de AstroSSH</h2>
									<p>
										<strong>AstroSSH Source-Available Non-Redistribution License</strong>{" "}
										— Copyright (c) 2026 Joss Estrada (Josprox).
									</p>
									<p>
										Puedes <strong>ver, estudiar, editar y modificar</strong> el
										código fuente para uso personal o interno.{" "}
										<strong>No se permite la redistribución</strong> del código
										ni de compilaciones derivadas (originales o modificadas) sin
										autorización previa por escrito del autor.
									</p>
									<h2>Licencias de componentes de terceros</h2>
									<p>
										AstroSSH integra las siguientes bibliotecas de código abierto,
										sujetas a sus respectivas licencias originales:
									</p>
									{[
										["React & React DOM", "MIT", "Interfaz de usuario"],
										["Tauri 2 (@tauri-apps/api)", "MIT / Apache-2.0", "Runtime nativo multiplataforma"],
										["xterm.js (+ addons fit/search)", "MIT", "Emulador de terminal SSH"],
										["CodeMirror 6 (@uiw/react-codemirror)", "MIT", "Editor remoto SFTP"],
										["Lucide Icons (lucide-react)", "ISC", "Iconografía"],
										["Tailwind CSS", "MIT", "Utilidades CSS"],
										["Radix UI Dialog", "MIT", "Diálogos accesibles"],
										["russh & russh-sftp", "Apache-2.0", "Protocolo SSH y SFTP en Rust"],
										["rusqlite (SQLite bundled)", "MIT", "Almacenamiento local"],
										["tokio", "MIT", "Runtime asíncrono"],
										["aes-gcm & argon2", "MIT / Apache-2.0", "Cifrado de respaldos .fsh"],
										["keyring", "MIT / Apache-2.0", "Llavero seguro del sistema"],
										["zip, serde, uuid, zeroize, anyhow, rfd", "MIT / Apache-2.0", "Utilidades del núcleo Rust"],
									].map(([name, license, role]) => (
										<div className="item" key={name}>
											<Scale />
											<div className="grow">
												<b>{name}</b>
												<br />
												<small>{role}</small>
											</div>
											<kbd>{license}</kbd>
										</div>
									))}
								</div>
							</div>
						)}
						{sessionPicker}
						<div hidden={page !== "Túneles" || (!live.length && !hosts.length)}>
							<Tunnels tab={tabs.find(t => t.id === active && !t.closed) ?? cur} tabs={live}
								retained={tabs.filter(t=>t.interrupted || (!t.closed && !ready.includes(t.id)))}
								hosts={hosts} pending={tabs.filter(t => !t.closed && !ready.includes(t.id))}
								onConnect={h => connect(h, "Túneles")} />
						</div>
						{explore && (
							<div
								hidden={
									page !== "SFTP" ||
									(!live.length && !tabs.some((t) => t.closed))
								}
							>
								<Suspense fallback="Cargando explorador…">
									<Explorer
										visible={page === "SFTP"}
										target={fileTarget}
										tabs={live}
										hosts={hosts}
										limit={settings.parallel}
										current={cur?.id || ""}
										theme={settings.theme}
										onConnectHost={(h) => connect(h, "SFTP")}
										refresh={() => run(refresh())}
									/>
								</Suspense>
							</div>
						)}
					</main>
					{page === "Terminal" && terminals.length > 0 && (
						<MosaicBar tabs={visibleTabs} ready={ready} tiled={tiled}
							allTabs={terminals} overview={overview} showOverview={setOverview}
							resetSizes={splits.reset} layout={layout} setLayout={setLayout} visit={id => {A(id); setOverview(false);}}
							toggle={() => setMosaic(!mosaic)} />
					)}
					<div ref={splits.ref} className={tiled ? "terminalDeck tiled" : "terminalDeck"}
						data-layout={layout} data-count={visibleTabs.length}
						style={{ display: page === "Terminal" && !overview ? undefined : "none" }}>
					{splits.handles}
					{rawTabs.map((t) => (
						<Console
							box={splits.boxes[visibleTabs.indexOf(t)]}
							dropTarget={deck.over === t.id}
							key={t.id}
							overview={() => setOverview(true)}
							maximize={() => { A(t.id); setMosaic(false); }}
							pane={tiled ? visibleTabs.indexOf(t) + 1 : 0}
							activate={() => A(t.id)}
							active={t.id === active && page === "Terminal" && !overview}
							tab={t}
							openDestination={(destination) => {
								const existing = tabs.find(x => !x.closed && x.h.id === t.h.id &&
									x.h.address === t.h.address && x.h.port === t.h.port && x.h.user === t.h.user &&
									x.destination?.engine === destination.engine && x.destination.id === destination.id &&
									!!x.destination.sudo === !!destination.sudo);
								if (existing) {
									A(existing.id);
									go("Terminal");
								} else connect(t.h, "Terminal", destination);
							}}
							directoryChanged={(cwd) => T(old => old.map(x =>
								x.id === t.id && x.cwd !== cwd ? { ...x, cwd } : x))}
							followChanged={(follow) => T(old => old.map(x =>
								x.id === t.id ? { ...x, follow } : x))}
							look={look}
							host={{
								...t.h,
								os: hosts.find((h) => h.id === t.h.id)?.os || t.h.os,
							}}
							history={history}
							snippets={snippets}
							files={() => { A(t.id); setFileTarget(t.id); go("SFTP"); }}
							close={() => close(t)}
							create={() =>
								U({
									id: crypto.randomUUID(),
									name: "",
									category: "",
									command: "",
								})
							}
							retry={() => {
								const next = crypto.randomUUID();
								const attempt = (t.attempt ?? 0) + 1;
								T(old => old.map(x => x.id === t.id ? {
									id: next, h: t.h, kind: t.kind, destination: t.destination, attempt, follow: t.follow,
									tunnelOwner: t.tunnelOwner ?? t.id,
								} : x));
								A(old => old === t.id ? next : old);
							}}
							settings={settings}
							end={(e) => {
								Ready((old) => old.filter((id) => id !== t.id));
								T((old) =>
									old.map((x) => (x.id === t.id ? { ...x, closed: true, interrupted: !!e } : x)),
								);
								if (e && !document.querySelector(".insession")) report(e);
								run(refresh());
							}}
						/>
					))}
					</div>
				</div>
				{showDetails && sel && (
					<aside className="inspector stack details">
						<div className="row">
							<ServerMark host={sel} />
							<b className="grow truncate">{sel.name}</b>
							<button type="button" onClick={() => Right(false)}>
								<X />
							</button>
						</div>
						<small>
							{online(sel).length
								? "Sesiones abiertas · " + online(sel).length
								: "Desconectado"}
						</small>
						<p>
							{sel.user}@{sel.address}:{sel.port}
							<br />
							{sel.os || "SO pendiente de detección"} ·{" "}
							{sel.group || "Sin grupo"}
							<br />
							{sel.tags}
							<br />
							{sel.description}
						</p>
						<small>
							{identities.find((i) => i.id === sel.identity)?.name ||
								(mobile ? "Asigna una identidad para conectar" : "Agente SSH")}
						</small>
						<button
							type="button"
							className="primary"
							onClick={() => connect(sel)}
						>
							Conectar
							<ChevronsRight />
						</button>
						<button
							type="button"
							onClick={async () => {
								if (!(await edit(sel))) return;
								launch("import", undefined, true);
							}}
						>
							<FileKey2 />
							Importar clave SSH
						</button>
						{online(sel).map((t) => (
							<button type="button" key={t.id} onClick={() => close(t)}>
								Desconectar {t.id.slice(0, 5)}
							</button>
						))}
						<button
							type="button"
							onClick={() =>
								run(
									login(sel, crypto.randomUUID(), true).then(() => {
										Info("Autenticación correcta");
										return refresh();
									}),
								)
							}
						>
							Probar conexión
						</button>
						<div className="row">
							<button type="button" onClick={() => edit(sel)}>
								Editar
							</button>
							<button
								type="button"
								onClick={() =>
									edit({
										...sel,
										id: crypto.randomUUID(),
										name: sel.name + " (copia)",
									})
								}
							>
								Duplicar
							</button>
						</div>
						<button
							type="button"
							onClick={() => {
								go("Historial");
								Q(sel.name);
							}}
						>
							Ver historial
						</button>
						<button
							type="button"
							className="danger"
							onClick={async () => {
								if (
									await decide(
										"Eliminar servidor",
										"Se eliminará " +
											sel.name +
											". Las identidades se conservarán.",
										"Eliminar",
										"danger",
									)
								)
									run(
										save({ hosts: hosts.filter((h) => h.id !== sel.id) }).then(
											() => Right(false),
										),
									);
							}}
						>
							Eliminar servidor
						</button>
					</aside>
				)}
				{host && (
					<aside
						hidden={!hostsPage}
						role="dialog"
						aria-label="Servidor SSH"
						className="inspector editor"
					>
						<div className="paneTitle">
							<b>
								{hosts.some((x) => x.id === host.id)
									? "Editar servidor"
									: "Nuevo servidor"}
							</b>
							<button type="button" title="Cerrar editor" onClick={dismiss}>
								<X />
							</button>
						</div>
						<HostForm
							key={host.id}
							host={host}
							d={d}
							preview={D}
							selectedIdentity={editorIdentity}
							add={(method) => launch(method, undefined, true)}
							save={async (h, open) => {
								await put(h);
								S(h.id);
								dismiss();
								Right(true);
								if (open) connect(h);
								else go("Servidores");
							}}
						/>
					</aside>
				)}
			</div>
			{narrow && page !== "Terminal" && (
				<NavigationDock items={sections} page={page} go={go} />
			)}
			<footer>
				<HardDrive />
				Almacenamiento local
				<span className="grow" />
				<Activity />
				{live.length} {live.length === 1 ? "sesión activa" : "sesiones activas"}
			</footer>
			{identity && (
				<Modal
					title={
						mode === "import"
							? "Importar clave SSH"
							: mode === "generate"
								? "Generar clave Ed25519"
								: identity.id
									? "Editar identidad"
									: "Nueva contraseña"
					}
					close={() => {
						I(undefined);
						Pick(undefined);
					}}
				>
					<IdentityForm
						initial={mode}
						picked={picked}
						hosts={fromEditor ? [] : hosts}
						item={identity}
						done={async (key) => {
							const updated = await refresh();
							if (fromEditor)
								SetEditorIdentity(
									updated.data.identities.find(
										(v) => !identities.some((i) => i.id === v.id),
									)?.id,
								);
							I(undefined);
							Pick(undefined);
							Info(
								mode === "import" ? "Clave importada" : "Identidad guardada",
							);
							if (key && mode === "generate") View(key);
						}}
					/>
				</Modal>
			)}
			{publicKey && <PublicKey value={publicKey} close={() => View("")} />}
			<CommandPalette
				open={paletteOpen}
				close={() => SetPaletteOpen(false)}
				data={d}
				sections={sections}
				connect={(h) => connect(h)}
				go={go}
				newHost={() => run(edit(fresh()))}
				openBackups={() => {
					SettingsTab("Copias e importación");
					go("Ajustes");
				}}
			/>
			{snippet && (
				<Modal title="Snippet" close={() => U(undefined)}>
					<form
						className="stack"
						onSubmit={(e) => {
							e.preventDefault();
							run(
								save({
									snippets: [
										...snippets.filter((s) => s.id !== snippet.id),
										snippet,
									],
								}).then(() => U(undefined)),
							);
						}}
					>
						<input
							required
							placeholder="Nombre"
							value={snippet.name}
							onChange={(e) => U({ ...snippet, name: e.target.value })}
						/>
						<input
							placeholder="Categoría"
							value={snippet.category}
							onChange={(e) => U({ ...snippet, category: e.target.value })}
						/>
						<textarea
							required
							placeholder="Comando con {{variable}} · No guardes secretos"
							value={snippet.command}
							onChange={(e) => U({ ...snippet, command: e.target.value })}
						/>
						<button type="submit" className="primary">
							Guardar
						</button>
					</form>
				</Modal>
			)}
		</div>
	);
}
createRoot(document.getElementById("root")!).render(<App />);
