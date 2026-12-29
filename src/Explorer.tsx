import {
	getDragItem,
	LOCAL_DRAG_MIME,
	LocalPane,
	REMOTE_DRAG_MIME,
	setDragItem,
} from "./LocalPane";
import { FileGlyph, fileTypeLabel } from "./sftpIcons";
import { Versions } from "./versions";
import { mobile, invoke, listen } from "./runtime";
import { decide, askText, inform } from "./Dialogs";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { showMenu } from "./ContextMenu";
import { ServerMark } from "./Desktop";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
	ArrowUp,
	ArrowLeft,
	ArrowLeftRight,
	ArrowRight,
	Upload,
	Download,
	RefreshCw,
	FolderPlus,
	FilePlus,
	Folder,
	FileText,
	LayoutGrid,
	List,
	X,
	ChevronRight,
	Search,
	Server,
	Pencil,
	Trash2,
	Copy,
	KeyRound,
	Info,
	FolderOpen,
} from "lucide-react";
import CodeMirror from "@uiw/react-codemirror";
import { languages } from "@codemirror/language-data";
import type { LanguageSupport } from "@codemirror/language";
import {
	run,
	report,
	bytes,
	date,
	match,
	type Tab,
	type Host,
} from "./model";
import "./sftp.css";

type FileInfo = {
	name: string;
	path: string;
	size: number;
	time: number;
	dir: boolean;
	link: boolean;
	uid: number;
	gid: number;
	mode: string;
};
type Listing = { path: string; files: FileInfo[] };
type Job = {
	job: string;
	id: string;
	up: boolean;
	dir: boolean;
	source: string;
	path: string;
	local: string;
	start: number;
	size: number;
	done: number;
	status: string;
};
type Edit = { path: string; text: string; original: string };

function isLightTheme(theme: string) {
	if (theme === "light") return true;
	if (theme === "dark") return false;
	return (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-color-scheme: light)").matches
	);
}

export function Explorer({
	visible,
	target,
	tabs,
	hosts,
	current,
	limit,
	theme,
	onConnectHost,
	refresh,
}: {
	tabs: Tab[];
	visible: boolean;
	target?: string;
	hosts: Host[];
	current: string;
	limit: number;
	theme: string;
	onConnectHost: (h: Host) => void;
	refresh: () => void;
}) {
	const [versions] = useState(() => new Versions());
	useEffect(() => versions.prune(tabs.map(t => t.id)), [tabs, versions]);
	const [id, I] = useState(""),
		[listing, L] = useState<Listing>({ path: ".", files: [] }),
		[sel, S] = useState<FileInfo>(),
		[grid, G] = useState(() => {
			try {
				return localStorage.getItem("astro.sftp_grid") === "1";
			} catch {
				return false;
			}
		}),
		[showLocal, setShowLocal] = useState(() => {
			if (mobile) return false;
			try {
				const saved = localStorage.getItem("astro.sftp_show_local");
				return saved === null ? true : saved === "1";
			} catch {
				return true;
			}
		}),
		[dropRemote, setDropRemote] = useState(false),
		[dropFolder, setDropFolder] = useState<string | null>(null),
		[showJobs, setShowJobs] = useState(false),
		[q, Q] = useState(""),
		[hostQuery, setHostQuery] = useState(""),
		[editingPath, setEditingPath] = useState(false),
		[busy, B] = useState(false),
		[edit, E] = useState<Edit>(),
		[language, A] = useState<LanguageSupport>(),
		[jobs, J] = useState<Job[]>([]),
		[nav, N] = useState({ paths: ["."], index: 0 });
	const pending = useRef(new Set<string>()),
		generation = useRef(0);
	const path = listing.path;
	const activeTab = tabs.find((t) => t.id === id);
	const dirtyPath = edit && edit.text !== edit.original ? edit.path : null;

	useEffect(() => {
		if (dirtyPath && !mobile) {
			const win = getCurrentWindow();
			let asking = false,
				allowed = false;
			const stop = win.onCloseRequested(async (event) => {
				if (allowed) return;
				event.preventDefault();
				if (asking) return;
				asking = true;
				if (
					await decide(
						"Salir de AstroSSH",
						"Se perderán los cambios sin guardar en " + dirtyPath + ".",
						"Descartar y salir",
						"danger",
					)
				) {
					allowed = true;
					run(win.close());
				}
				asking = false;
			});
			return () => {
				run(stop.then((unlisten) => unlisten()));
			};
		}
	}, [dirtyPath]);

	const call = <T,>(
		op: string,
		p: string,
		target?: string,
		body?: string,
		original?: string,
		sid = id,
	) =>
		invoke<T>("remote", {
			id: sid,
			request: { op, path: p, target, body, original },
		});

	async function load(p = path, index?: number, sid = id) {
		if (!sid) return;
		const token = ++generation.current;
		B(true);
		setEditingPath(false);
		try {
			const v = await call<Listing>(
				"list",
				p,
				undefined,
				undefined,
				undefined,
				sid,
			);
			if (token !== generation.current) return;
			L(v);
			S(undefined);
			Q("");
			if (sid !== id) N({ paths: [v.path], index: 0 });
			else if (index !== undefined) N({ ...nav, index });
			else if (v.path !== path)
				N({
					paths: [...nav.paths.slice(0, nav.index + 1), v.path],
					index: nav.index + 1,
				});
		} finally {
			if (token === generation.current) B(false);
		}
	}

	const opened = useRef("");
	async function switchTo(sid: string) {
		if (
			edit &&
			edit.original !== edit.text &&
			!(await decide("Descartar cambios", edit.path, "Descartar", "danger"))
		)
			return;
		E(undefined);
		I(sid);
		L({ path: ".", files: [] });
		S(undefined);
		const destination = tabs.find(t => t.id === sid);
		opened.current = sid === id ? "" : sid;
		run(load(destination?.follow && destination.cwd ? destination.cwd : ".", undefined, sid));
	}

	const requested = tabs.find(t => t.id === target) ?? tabs.find(t => t.id === current);
	const requestedId = requested?.id;
	// Honor a terminal's explicit request only on entry, leaving manual tab selection intact.
	const enterSession = useEffectEvent((sid: string, explicit: boolean) => {
		if (sid === id) return;
		if (explicit || (!edit && (!activeTab || requested?.follow || requested?.kind === "SFTP")))
			void switchTo(sid);
	});
	useEffect(() => {
		if (visible && requestedId) enterSession(requestedId, !!target);
	}, [visible, requestedId, target]);

	const folder = activeTab?.follow ? activeTab.cwd : undefined;
	// Follow changes from this shell only. Manual navigation stays put until the next cd.
	const followPath = useEffectEvent((next: string) => {
		if (next !== path && !opened.current) run(load(next));
	});
	const editing = !!edit;
	useEffect(() => {
		if (opened.current === id) {
			opened.current = "";
			return;
		}
		if (visible && !editing && folder) followPath(folder);
	}, [visible, id, folder, editing]);

	useEffect(() => {
		A(undefined);
		const ext = edit?.path.split(".").pop();
		if (ext) {
			const lang = languages.find((l) => l.extensions.includes(ext));
			if (lang) {
				let valid = true;
				run(
					lang.load().then((v) => {
						if (valid) A(v);
					}),
				);
				return () => {
					valid = false;
				};
			}
		}
	}, [edit?.path]);

	function patch(job: string, v: Partial<Job>) {
		J((old) => old.map((j) => (j.job === job ? { ...j, ...v } : j)));
	}

	function enqueue(up: boolean, dir: boolean, source = path, sid = id) {
		J((old) => [
			...old,
			{
				job: crypto.randomUUID(),
				id: sid,
				up,
				dir,
				source,
				path: source,
				local: "",
				start: Date.now(),
				size: 0,
				done: 0,
				status: "Pendiente",
			},
		]);
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: el ciclo de vida depende del identificador o estado indicado, no de callbacks recreados en cada render.
	useEffect(() => {
		for (const j of jobs) {
			// Mobile document providers present one system picker at a time.
			if (pending.current.size >= (mobile ? 1 : limit)) break;
			if (j.status !== "Pendiente" || pending.current.has(j.job)) continue;
			const { job, id: sid, up, dir, source } = j;
			pending.current.add(job);
			const token = generation.current;
			patch(job, { status: "En curso" });
			run(
				(async () => {
					let off: (() => void) | undefined;
					try {
						off = await listen<Pick<Job, "path" | "local" | "size" | "done">>(
							"progress-" + job,
							(e) =>
								patch(job, {
									...e.payload,
									...(e.payload.done === 0 ? { start: Date.now() } : {}),
								}),
						);
						await invoke("transfer", { id: sid, job, path: source, up, dir });
						patch(job, { status: "Completada" });
						refresh();
						if (up && generation.current === token) run(load());
					} catch (e) {
						patch(job, { status: String(e) });
						if (String(e) !== "Cancelada") report(e);
					} finally {
						off?.();
						pending.current.delete(job);
					}
				})(),
			);
		}
	}, [jobs, limit]);

	async function action(op: string, file = sel) {
		if (op === "upload") {
			enqueue(true, false);
			return;
		}
		if (op === "refresh") return load();
		if (op === "mkdir" || op === "new") {
			const n = await askText({
				title: op === "mkdir" ? "Nueva carpeta" : "Nuevo archivo",
				field: "Nombre",
				accept: "Crear",
				message: path,
			});
			if (!n) return;
			if (n.includes("/") || n.includes("\\")) throw Error("Nombre inválido");
			await call(op, path.replace(/\/$/, "") + "/" + n);
			return load();
		}
		if (!file) return;
		const p = file.path;
		if (op === "open") {
			if (file.dir) return load(p);
			const text = await call<string>("read", p);
			E({ path: p, text, original: text });
			return;
		}
		if (op === "path") return navigator.clipboard.writeText(p);
		if (op === "download") return enqueue(false, file.dir, p);
		if (op === "delete") {
			if (
				!(await decide(
					file.dir ? "Eliminar carpeta" : "Eliminar archivo",
					p,
					"Eliminar",
					"danger",
				))
			)
				return;
			await call(op, p);
		} else if (op === "properties")
			return inform(
				"Propiedades",
				p +
					"\nUID " +
					file.uid +
					" · GID " +
					file.gid +
					" · " +
					file.mode +
					"\n" +
					bytes(file.size) +
					" · " +
					date(file.time),
			);
		else {
			const t = await askText({
				title:
					op === "chmod"
						? "Cambiar permisos"
						: op === "copy"
							? "Copiar archivo"
							: "Renombrar o mover",
				field: op === "chmod" ? "Permisos octales" : "Ruta de destino",
				initial: op === "chmod" ? file.mode : p,
				accept: op === "copy" ? "Copiar" : "Aplicar",
			});
			if (!t) return;
			await call(op, p, t);
		}
		return load();
	}

	async function save(as: boolean) {
		if (!edit) return;
		const p = as
			? await askText({
					title: "Guardar como",
					field: "Nueva ruta",
					initial: edit.path,
					accept: "Guardar",
				})
			: edit.path;
		if (!p) return;
		let previous = as ? undefined : edit.original;
		try {
			await call(
				"save",
				p,
				undefined,
				edit.text,
				as ? undefined : edit.original,
			);
		} catch (e) {
			if (
				e !== "CONFLICT" ||
				!(await decide(
					"Conflicto de edición",
					"Cambió el archivo remoto. ¿Sobrescribir los cambios externos?",
					"Sobrescribir",
					"danger",
				))
			)
				throw e;
			const latest = await call<string>("read", p);
			await call("save", p, undefined, edit.text, latest);
			previous = latest;
		}
		if (previous !== undefined && previous !== edit.text)
			versions.keep(id, p, previous);
		E(current => current && current.path === edit.path
			? { ...current, path: p, original: edit.text } : current);
		await load();
	}

	const ops = [
		["open", "Abrir", FolderOpen],
		["download", "Descargar", Download],
		["move", "Renombrar", Pencil],
		["copy", "Copiar", Copy],
		["chmod", "Permisos", KeyRound],
		["properties", "Propiedades", Info],
		["delete", "Eliminar", Trash2],
	] as const;

	function directTransfer(
		remotePath: string,
		localPath: string,
		up: boolean,
		dir: boolean,
	) {
		if (!id) {
			report("Selecciona o conecta un servidor primero.");
			return;
		}
		const job = crypto.randomUUID();
		const targetSession = id;
		J((old) => [
			...old,
			{
				job,
				id: targetSession,
				path: remotePath,
				source: remotePath,
				local: localPath,
				up,
				dir,
				size: 0,
				done: 0,
				start: Date.now(),
				status: "En curso",
			},
		]);
		run(
			(async () => {
				let off = () => {};
				try {
					off = await listen<Pick<Job, "path" | "local" | "size" | "done">>(
						"progress-" + job,
						(e) =>
							J((old) =>
								old.map((j) =>
									j.job === job ? { ...j, ...e.payload } : j,
								),
							),
					);
					await invoke("local_transfer", {
						id: targetSession,
						job,
						remote: remotePath,
						local: localPath,
						up,
						dir,
					});
					J((old) =>
						old.map((j) =>
							j.job === job ? { ...j, status: "Completada" } : j,
						),
					);
					if (up) await load();
				} catch (e) {
					J((old) =>
						old.map((j) =>
							j.job === job ? { ...j, status: String(e) } : j,
						),
					);
					report(e);
				} finally {
					off();
				}
			})(),
		);
	}
	const visibleFiles = listing.files
		.filter((f) => match(q, f.name))
		.sort(
			(a, b) =>
				Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name),
		);

	const segments = path === "." ? [] : path.split("/").filter(Boolean);
	const filteredHosts = hosts.filter((h) =>
		match(hostQuery, h.name, h.address, h.user, h.group, h.os),
	);
	const filteredTabs = tabs.filter((t) =>
		match(hostQuery, t.h.name, t.h.address, t.h.user),
	);

	return (
		<div className="sftpShell">
			{/* Top Horizontal Host & Session Chips Bar */}
			<section className="sftpHostBar" aria-label="Servidores SFTP">
				<div className="sftpHostChips">
					{filteredTabs.map((t) => (
						<button
							key={t.id}
							type="button"
							title={`${t.h.user}@${t.h.address}`}
							className={"sftpHostChip " + (id === t.id ? "current" : "")}
							onClick={() => switchTo(t.id)}
						>
							<ServerMark host={t.h} />
							<span>{t.h.name}</span>
							<span className="dot" />
						</button>
					))}
					{filteredHosts
						.filter((h) => !tabs.some((t) => t.h.id === h.id))
						.map((h) => (
							<button
								key={h.id}
								type="button"
								title={`Conectar a ${h.user}@${h.address}`}
								className="sftpHostChip"
								onClick={() => onConnectHost(h)}
							>
								<ServerMark host={h} />
								<span>{h.name}</span>
							</button>
						))}
					{!filteredTabs.length && !filteredHosts.length && (
						<small style={{ padding: "0 8px" }}>Sin hosts</small>
					)}
				</div>
				<div className="sftpHostBarSearch">
					<Search size={13} />
					<input
						placeholder="Filtrar host…"
						aria-label="Filtrar hosts SFTP"
						value={hostQuery}
						onChange={(e) => setHostQuery(e.target.value)}
					/>
				</div>
				<button
					type="button"
					className={
						"sftpJobsTrigger" +
						(jobs.some((j) => j.status === "En curso" || j.status === "Pendiente")
							? " active"
							: "")
					}
					onClick={() => setShowJobs(true)}
					title="Ver historial de transferencias"
				>
					<ArrowLeftRight size={14} />
					<span>Transferencias</span>
					{jobs.length > 0 && (
						<span className="sftpJobsBadge">{jobs.length}</span>
					)}
				</button>
			</section>

			<div className={showLocal ? "sftpSplit dual" : "sftpSplit single"}>
				{showLocal && (
					<LocalPane
						connected={Boolean(id)}
						onUpload={(localPath, isDir) =>
							directTransfer(path, localPath, true, isDir)
						}
						onDropRemote={(remotePath, localDir, isDir) =>
							directTransfer(remotePath, localDir, false, isDir)
						}
					/>
				)}
				{/* Main Pane: Remote Browser or Editor */}
				<section
					aria-label="Explorador SFTP remoto"
					className={"sftpPane " + (dropRemote ? "dropActive" : "")}
					onDragOver={(e) => {
						const drag = getDragItem();
						if (
							id &&
							(drag?.source === "local" ||
								e.dataTransfer.types.includes(LOCAL_DRAG_MIME))
						) {
							e.preventDefault();
							e.dataTransfer.dropEffect = "copy";
							if (!dropRemote) setDropRemote(true);
						}
					}}
					onDragLeave={(e) => {
						if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
							setDropRemote(false);
							setDropFolder(null);
						}
					}}
					onDrop={(e) => {
						setDropRemote(false);
						setDropFolder(null);
						if (!id) return;
						const drag = getDragItem();
						if (drag?.source === "local") {
							e.preventDefault();
							setDragItem(null);
							directTransfer(path, drag.path, true, drag.dir);
							return;
						}
						const raw = e.dataTransfer.getData(LOCAL_DRAG_MIME);
						if (!raw) return;
						e.preventDefault();
						try {
							const payload = JSON.parse(raw) as { path: string; dir: boolean };
							directTransfer(path, payload.path, true, payload.dir);
						} catch {}
					}}
				>
					{edit ? (
						<>
							<div className="sftpEditHead">
								<FileText />
								<b className="grow truncate" style={{ fontFamily: "var(--font-mono)", fontSize: 13 }}>
									{edit.path}
									{edit.text !== edit.original ? " •" : ""}
								</b>
								{versions.list(id, edit.path).length > 0 && (
									<select aria-label="Restaurar versión anterior" value=""
										onChange={async event => {
											const version = versions.list(id, edit.path).find(v => v.number === Number(event.target.value));
											if (!version) return;
											if (edit.text !== edit.original && !await decide("Restaurar versión", "Se perderán los cambios sin guardar. El servidor seguirá intacto hasta que guardes.", "Restaurar", "danger")) return;
											E(current => current === edit ? {...edit, text: version.text} : current);
										}}>
										<option value="" disabled>Versiones anteriores</option>
										{versions.list(id, edit.path).map(v => <option key={v.number} value={v.number}>#{v.number} · {v.time.toLocaleString()}</option>)}
									</select>
								)}
								<button type="button" className="primary" onClick={() => run(save(false))}>
									Guardar
								</button>
								<button type="button" onClick={() => run(save(true))}>
									Guardar como
								</button>
								<button
									type="button"
									title="Cerrar editor"
									onClick={async () => {
										if (
											edit.text === edit.original ||
											(await decide(
												"Descartar cambios",
												edit.path,
												"Descartar",
												"danger",
											))
										)
											E(undefined);
									}}
								>
									<X />
								</button>
							</div>
							<CodeMirror
								theme={isLightTheme(theme) ? "light" : "dark"}
								height="54vh"
								extensions={language ? [language] : []}
								value={edit.text}
								onChange={(text) => E({ ...edit, text })}
							/>
						</>
					) : (
						<>
							<div className="sftpPaneHead">
								{activeTab ? (
									<div className="sftpHostBadge">
										<ServerMark host={activeTab.h} />
										<span className="truncate">{activeTab.h.name}</span>
										<span className="dot" />
										{activeTab.follow && <small title={activeTab.cwd || "Esperando OSC 7"}>Sigue terminal</small>}
									</div>
								) : (
									<div className="sftpHostBadge">
										<Server />
										<span>SFTP</span>
									</div>
								)}
								{activeTab && (
									<div className="sftpPaneActions">
										<input
											className="sftpFilterInput"
											placeholder="Filtrar archivos…"
											value={q}
											onChange={(e) => Q(e.target.value)}
										/>
										<button
											type="button"
											title="Subir archivo"
											onClick={() => enqueue(true, false)}
										>
											<Upload />
											Subir
										</button>
										<button
											type="button"
											title="Subir carpeta"
											onClick={() => enqueue(true, true)}
										>
											<FolderPlus />
											Carpeta
										</button>
										<button
											type="button"
											className="iconbtn"
											title="Nuevo archivo"
											onClick={() => run(action("new"))}
										>
											<FilePlus />
										</button>
										{!mobile && <button
											type="button"
											className={showLocal ? "active" : ""}
											title="Mostrar/ocultar explorador local"
											onClick={() =>
												setShowLocal((v) => {
													const next = !v;
													try {
														localStorage.setItem(
															"astro.sftp_show_local",
															next ? "1" : "0",
														);
													} catch {}
													return next;
												})
											}
										>
											{showLocal ? "Ocultar local" : "Panel local"}
										</button>}
										<button
											type="button"
											className="iconbtn"
											title="Cambiar vista"
											onClick={() =>
												G((v) => {
													const next = !v;
													try {
														localStorage.setItem(
															"astro.sftp_grid",
															next ? "1" : "0",
														);
													} catch {}
													return next;
												})
											}
										>
											{grid ? <List /> : <LayoutGrid />}
										</button>
									</div>
								)}
							</div>

							{!id ? (
								<div className="sftpEmpty">
									<Server />
									<b>Selecciona un servidor a la derecha</b>
									<span>
										Haz clic en una sesión abierta o en un host guardado para
										explorar sus archivos por SFTP.
									</span>
								</div>
							) : (
								<>
									<div className="sftpPathBar">
										<button
											type="button"
											title="Atrás"
											disabled={!nav.index}
											onClick={() =>
												run(load(nav.paths[nav.index - 1], nav.index - 1))
											}
										>
											<ArrowLeft />
										</button>
										<button
											type="button"
											title="Adelante"
											disabled={nav.index === nav.paths.length - 1}
											onClick={() =>
												run(load(nav.paths[nav.index + 1], nav.index + 1))
											}
										>
											<ArrowRight />
										</button>
										<button
											type="button"
											title="Subir nivel"
											onClick={() =>
												run(load(path.slice(0, path.lastIndexOf("/")) || "/"))
											}
										>
											<ArrowUp />
										</button>

										{editingPath ? (
											<input
												ref={(el) => {
													if (el) el.focus();
												}}
												key={path}
												className="sftpPathInput"
												defaultValue={path}
												onBlur={() => setEditingPath(false)}
												onKeyDown={(e) => {
													if (e.key === "Enter")
														run(load(e.currentTarget.value));
													if (e.key === "Escape") setEditingPath(false);
												}}
											/>
										) : (
											/* biome-ignore lint/a11y/noStaticElementInteractions: doble clic opcional para editar ruta */
											<div
												className="sftpCrumbs"
												onDoubleClick={() => setEditingPath(true)}
												title="Doble clic para editar ruta"
											>
												<button type="button" onClick={() => run(load("/"))}>
													/
												</button>
												{segments.map((seg, i) => {
													const target = "/" + segments.slice(0, i + 1).join("/");
													return (
														<span key={target} className="row" style={{ gap: 2 }}>
															<ChevronRight className="sep" size={14} />
															<button
																type="button"
																onClick={() => run(load(target))}
															>
																{seg}
															</button>
														</span>
													);
												})}
											</div>
										)}

										<button
											type="button"
											title="Editar ruta"
											onClick={() => setEditingPath(!editingPath)}
										>
											<Pencil />
										</button>
										<button
											type="button"
											title="Crear carpeta"
											onClick={() => run(action("mkdir"))}
										>
											<FolderPlus />
										</button>
										<button
											type="button"
											title="Actualizar"
											onClick={() => run(load())}
										>
											<RefreshCw />
										</button>
									</div>

									<div className="sftpQuickPins">
										{[
											["/", "Raíz"],
											[".", "Home"],
											["/etc", "/etc"],
											["/var/log", "/var/log"],
											["/opt", "/opt"],
											["/tmp", "/tmp"],
										].map(([target, label]) => (
											<button
												key={target}
												type="button"
												className={path === target ? "active" : ""}
												onClick={() => run(load(target))}
											>
												{label}
											</button>
										))}
									</div>

									{!grid && (
										<div className="sftpTableHead">
											<span>Nombre</span>
											<span>Modificado</span>
											<span>Tipo</span>
											<span style={{ textAlign: "right" }}>Tamaño</span>
										</div>
									)}

									<fieldset
										aria-label="Archivos remotos"
										className={"sftpList " + (grid ? "cards" : "")}
										onContextMenu={(e) =>
											showMenu(e, path, [
												["Crear carpeta", () => run(action("mkdir"))],
												["Crear archivo", () => run(action("new"))],
												["Subir archivo", () => enqueue(true, false)],
												["Subir carpeta", () => enqueue(true, true)],
												[
													"Copiar ruta",
													() => run(navigator.clipboard.writeText(path)),
												],
												["Actualizar", () => run(load())],
											])
										}
									>
										{dropRemote && (
											<div className="sftpDropBanner">
												Suelta aquí para subir a {dropFolder ?? path}
											</div>
										)}
										{busy ? (
											<div className="sftpEmpty">Leyendo directorio…</div>
										) : !visibleFiles.length ? (
											<div className="sftpEmpty">
												<Folder size={34} color="#f5b942" fill="#f5b94226" />
												<span>
													{q
														? "Sin coincidencias para este filtro"
														: "Directorio vacío"}
												</span>
											</div>
										) : (
											visibleFiles.map((f) => (
												<button
													type="button"
													draggable
													onDragStart={(e) => {
														setDragItem({
															source: "remote",
															path: f.path,
															dir: f.dir,
															name: f.name,
														});
														e.dataTransfer.setData(
															REMOTE_DRAG_MIME,
															JSON.stringify({ path: f.path, dir: f.dir }),
														);
														e.dataTransfer.setData("text/plain", f.path);
														e.dataTransfer.effectAllowed = "copy";
													}}
													onDragEnd={() => {
														setDragItem(null);
														setDropFolder(null);
													}}
													onDragOver={
														f.dir
															? (e) => {
																	const drag = getDragItem();
																	if (
																		id &&
																		(drag?.source === "local" ||
																			e.dataTransfer.types.includes(
																				LOCAL_DRAG_MIME,
																			))
																	) {
																		e.preventDefault();
																		e.stopPropagation();
																		e.dataTransfer.dropEffect = "copy";
																		setDropRemote(true);
																		setDropFolder(f.path);
																	}
																}
															: undefined
													}
													onDragLeave={
														f.dir
															? () => {
																	if (dropFolder === f.path)
																		setDropFolder(null);
																}
															: undefined
													}
													onDrop={
														f.dir
															? (e) => {
																	const drag = getDragItem();
																	const raw =
																		e.dataTransfer.getData(LOCAL_DRAG_MIME);
																	if (!id || (drag?.source !== "local" && !raw))
																		return;
																	e.preventDefault();
																	e.stopPropagation();
																	setDropRemote(false);
																	setDropFolder(null);
																	if (drag?.source === "local") {
																		setDragItem(null);
																		directTransfer(
																			f.path,
																			drag.path,
																			true,
																			drag.dir,
																		);
																		return;
																	}
																	try {
																		const payload = JSON.parse(raw) as {
																			path: string;
																			dir: boolean;
																		};
																		directTransfer(
																			f.path,
																			payload.path,
																			true,
																			payload.dir,
																		);
																	} catch {}
																}
															: undefined
													}
													key={f.path}
													className={
														"sftpRow " +
														(sel === f ? "chosen " : "") +
														(dropFolder === f.path ? "dropTargetFolder" : "")
													}
													onClick={() => S(f)}
													onDoubleClick={() => run(action("open", f))}
													onContextMenu={(e) => {
														S(f);
														showMenu(e, f.name, [
															...ops.map(
																([op, label]) =>
																	[label, () => run(action(op, f))] as [
																		string,
																		() => void,
																	],
															),
															["Copiar ruta", () => run(action("path", f))],
															["Actualizar", () => run(load())],
														]);
													}}
												>
													<span className="sftpName">
														<FileGlyph
															name={f.name}
															dir={f.dir}
															size={grid ? 32 : 19}
														/>
														<span className="truncate">{f.name}</span>
													</span>
													<small className="hide-sm">{date(f.time)}</small>
													<small className="hide-sm sftpTypeCell">
														{fileTypeLabel(f.name, f.dir)}
													</small>
													<small style={{ textAlign: "right" }}>
														{f.dir ? "—" : bytes(f.size)}
													</small>
												</button>
											))
										)}
									</fieldset>

									{sel && (
										<div className="sftpDetailBar">
											<FileGlyph name={sel.name} dir={sel.dir} size={18} />
											<b className="truncate" style={{ maxWidth: 220 }}>
												{sel.name}
											</b>
											<small style={{ fontFamily: "var(--font-mono)" }}>
												{sel.mode}
											</small>
											<span className="grow" />
											{ops.map(([v, label, Icon]) => (
												<button
													type="button"
													key={v}
													className={v === "delete" ? "danger" : ""}
													onClick={() => run(action(v))}
												>
													<Icon size={14} />
													{label}
												</button>
											))}
											<button
												type="button"
												title="Cerrar selección"
												onClick={() => S(undefined)}
											>
												<X size={14} />
											</button>
										</div>
									)}

									<div className="sftpFooter">
										<span>
											{visibleFiles.length}{" "}
											{visibleFiles.length === 1 ? "elemento" : "elementos"}
											{sel
												? ` · 1 seleccionado${sel.dir ? " (carpeta)" : ` · ${bytes(sel.size)}`}`
												: ""}
										</span>
										<span className="grow" />
										<small style={{ fontFamily: "var(--font-mono)" }}>
											{sel ? `${sel.mode} · ` : ""}
											{path}
										</small>
									</div>
								</>
							)}
						</>
					)}
				</section>
			</div>

			{showJobs && (
				<div
					className="sftpModalBackdrop"
					role="dialog"
					aria-modal="true"
					aria-label="Historial de transferencias"
					onClick={(e) => {
						if (e.target === e.currentTarget) setShowJobs(false);
					}}
					onKeyDown={(e) => {
						if (e.key === "Escape") setShowJobs(false);
					}}
				>
					<div className="sftpModalCard">
						<div className="sftpModalHead">
							<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
								<ArrowLeftRight size={16} color="var(--mint)" />
								<h2>Transferencias</h2>
								<small>
									{jobs.length
										? `${jobs.length} en esta sesión`
										: "Sin actividad"}
								</small>
							</div>
							<div style={{ display: "flex", alignItems: "center", gap: 6 }}>
								{jobs.some(
									(j) => j.status !== "En curso" && j.status !== "Pendiente",
								) && (
									<button
										type="button"
										onClick={() =>
											J((old) =>
												old.filter(
													(j) =>
														j.status === "En curso" || j.status === "Pendiente",
												),
											)
										}
									>
										Limpiar finalizadas
									</button>
								)}
								<button
									type="button"
									aria-label="Cerrar transferencias"
									onClick={() => setShowJobs(false)}
								>
									<X size={16} />
								</button>
							</div>
						</div>
						<div className="sftpModalBody">
							{!jobs.length ? (
								<div className="sftpEmpty" style={{ minHeight: 160 }}>
									<ArrowLeftRight size={28} />
									<span>No hay transferencias registradas en esta sesión.</span>
								</div>
							) : (
								jobs
									.slice()
									.reverse()
									.map((j) => {
										const speed =
											(j.done * 1000) / Math.max(Date.now() - j.start, 1);
										return (
											<div className="sftpJobCard" key={j.job}>
												<div className="grow truncate">
													<b style={{ fontSize: 13 }}>
														{j.up
															? j.local + " → " + j.path
															: j.path + " → " + j.local}
													</b>
													<br />
													<small>
														{j.status} · {bytes(j.done)} / {bytes(j.size)}{" "}
														{j.status === "En curso" &&
															speed > 0 &&
															" · " +
																bytes(speed) +
																"/s · " +
																Math.ceil((j.size - j.done) / speed) +
																" s"}
													</small>
												</div>
												<progress value={j.done} max={j.size || 1} />
												{j.status === "En curso" ? (
													<button
														type="button"
														onClick={() =>
															run(invoke("cancel", { job: j.job }))
														}
													>
														Cancelar
													</button>
												) : j.status === "Pendiente" ? (
													<button
														type="button"
														onClick={() => patch(j.job, { status: "Cancelada" })}
													>
														Cancelar
													</button>
												) : (
													j.status !== "Completada" && (
														<button
															type="button"
															onClick={() =>
																enqueue(j.up, j.dir, j.source, j.id)
															}
														>
															Reintentar
														</button>
													)
												)}
											</div>
										);
									})
							)}
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
