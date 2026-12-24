import { useCallback, useEffect, useState } from "react";
import {
	ArrowLeft,
	ArrowRight,
	ArrowUp,
	ChevronRight,
	HardDrive,
	Pencil,
	RefreshCw,
	Search,
	Upload,
} from "lucide-react";
import { invoke } from "./runtime";
import { bytes, date, match, report, run } from "./model";
import { FileGlyph, fileTypeLabel } from "./sftpIcons";

export type LocalFile = {
	name: string;
	path: string;
	dir: boolean;
	size: number;
	time: number;
};

type LocalListing = {
	path: string;
	parent: string | null;
	home: string;
	files: LocalFile[];
};

export const LOCAL_DRAG_MIME = "application/x-astro-local";
export const REMOTE_DRAG_MIME = "application/x-astro-remote";

export type DragItem = {
	source: "local" | "remote";
	path: string;
	dir: boolean;
	name: string;
};

let currentDrag: DragItem | null = null;
export const setDragItem = (item: DragItem | null) => {
	currentDrag = item;
};
export const getDragItem = () => currentDrag;

export function LocalPane({
	connected,
	onUpload,
	onDropRemote,
}: {
	connected: boolean;
	onUpload: (localPath: string, isDir: boolean) => void;
	onDropRemote: (remotePath: string, localDir: string, isDir: boolean) => void;
}) {
	const [listing, setListing] = useState<LocalListing>({
		path: "",
		parent: null,
		home: "",
		files: [],
	});
	const [q, setQ] = useState("");
	const [busy, setBusy] = useState(false);
	const [sel, setSel] = useState<LocalFile>();
	const [dropOver, setDropOver] = useState(false);
	const [dropFolder, setDropFolder] = useState<string | null>(null);
	const [editingPath, setEditingPath] = useState(false);
	const [pathDraft, setPathDraft] = useState("");
	const [hist, setHist] = useState<{ paths: string[]; index: number }>({
		paths: [],
		index: -1,
	});

	const load = useCallback(async (target?: string, histIndex?: number) => {
		setBusy(true);
		try {
			const data = await invoke<LocalListing>("local_list", {
				path: target || null,
			});
			setListing(data);
			setPathDraft(data.path);
			setSel(undefined);
			setEditingPath(false);
			try {
				localStorage.setItem("astro.local_dir", data.path);
			} catch {}
			setHist((prev) => {
				if (typeof histIndex === "number") {
					return { paths: prev.paths, index: histIndex };
				}
				if (prev.paths[prev.index] === data.path) return prev;
				const next = prev.paths.slice(0, prev.index + 1);
				next.push(data.path);
				return { paths: next, index: next.length - 1 };
			});
		} catch (e) {
			report(e);
		} finally {
			setBusy(false);
		}
	}, []);

	useEffect(() => {
		let saved: string | undefined;
		try {
			saved = localStorage.getItem("astro.local_dir") || undefined;
		} catch {}
		run(load(saved));
	}, [load]);

	const visible = listing.files.filter(
		(f) => !q.trim() || match(q, f.name),
	);

	const joinHome = (sub: string) => {
		if (!listing.home) return "";
		const sep = listing.home.includes("\\") ? "\\" : "/";
		return `${listing.home.replace(/[\\/]+$/, "")}${sep}${sub}`;
	};

	const sep = listing.path.includes("\\") ? "\\" : "/";
	const rawParts = listing.path
		? listing.path.split(/[\\/]+/).filter(Boolean)
		: [];
	const crumbs = rawParts.map((label, idx) => {
		const isWinDrive = idx === 0 && /^[A-Za-z]:$/.test(label);
		const full = listing.path.startsWith("/")
			? "/" + rawParts.slice(0, idx + 1).join("/")
			: isWinDrive
				? `${label}\\`
				: rawParts.slice(0, idx + 1).join(sep);
		return { label, full };
	});

	return (
		<section
			aria-label="Explorador local"
			className={"sftpPane sftpLocalPane " + (dropOver ? "dropActive" : "")}
			onDragOver={(e) => {
				const drag = getDragItem();
				if (
					drag?.source === "remote" ||
					e.dataTransfer.types.includes(REMOTE_DRAG_MIME)
				) {
					e.preventDefault();
					e.dataTransfer.dropEffect = "copy";
					if (!dropOver) setDropOver(true);
				}
			}}
			onDragLeave={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
					setDropOver(false);
					setDropFolder(null);
				}
			}}
			onDrop={(e) => {
				setDropOver(false);
				setDropFolder(null);
				const drag = getDragItem();
				const raw = e.dataTransfer.getData(REMOTE_DRAG_MIME);
				if (!listing.path) return;
				if (drag?.source === "remote") {
					e.preventDefault();
					setDragItem(null);
					onDropRemote(drag.path, listing.path, drag.dir);
					return;
				}
				if (!raw) return;
				e.preventDefault();
				try {
					const payload = JSON.parse(raw) as { path: string; dir: boolean };
					onDropRemote(payload.path, listing.path, payload.dir);
				} catch {}
			}}
		>
			<div className="sftpPaneHead">
				<span className="sftpHostBadge">
					<HardDrive size={15} color="var(--mint)" />
					<span className="truncate">Este equipo</span>
				</span>
				<div className="sftpPaneActions">
					{sel && connected && (
						<button
							type="button"
							title={`Subir ${sel.name} al servidor`}
							onClick={() => onUpload(sel.path, sel.dir)}
						>
							<Upload size={14} />
							Subir →
						</button>
					)}
					<button
						type="button"
						className="iconbtn"
						title="Carpeta superior"
						disabled={!listing.parent}
						onClick={() => listing.parent && run(load(listing.parent))}
					>
						<ArrowUp size={15} />
					</button>
					<button
						type="button"
						className="iconbtn"
						title="Actualizar local"
						onClick={() => run(load(listing.path))}
					>
						<RefreshCw size={15} />
					</button>
				</div>
			</div>

			<div className="sftpPathBar">
				<button
					type="button"
					title="Atrás"
					disabled={hist.index <= 0}
					onClick={() => {
						const prev = hist.index - 1;
						run(load(hist.paths[prev], prev));
					}}
				>
					<ArrowLeft size={15} />
				</button>
				<button
					type="button"
					title="Adelante"
					disabled={hist.index >= hist.paths.length - 1}
					onClick={() => {
						const next = hist.index + 1;
						run(load(hist.paths[next], next));
					}}
				>
					<ArrowRight size={15} />
				</button>
				<button
					type="button"
					title="Carpeta superior"
					disabled={!listing.parent}
					onClick={() => listing.parent && run(load(listing.parent))}
				>
					<ArrowUp size={15} />
				</button>
				{editingPath ? (
					<input
						ref={(el) => {
							if (el) el.focus();
						}}
						className="sftpPathInput"
						aria-label="Ruta local"
						value={pathDraft}
						onChange={(e) => setPathDraft(e.target.value)}
						onBlur={() => setEditingPath(false)}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								const target = pathDraft.trim();
								if (target) run(load(target));
							} else if (e.key === "Escape") {
								setPathDraft(listing.path);
								setEditingPath(false);
							}
						}}
					/>
				) : (
					/* biome-ignore lint/a11y/noStaticElementInteractions: doble clic opcional para editar ruta local */
					<div
						className="sftpCrumbs"
						title="Doble clic para escribir ruta"
						onDoubleClick={() => {
							setPathDraft(listing.path);
							setEditingPath(true);
						}}
					>
						{crumbs.map((c, idx) => (
							<span
								key={c.full}
								style={{ display: "inline-flex", alignItems: "center", gap: 2 }}
							>
								{idx > 0 && <ChevronRight size={13} className="sep" />}
								<button type="button" onClick={() => run(load(c.full))}>
									{c.label}
								</button>
							</span>
						))}
					</div>
				)}
				<button
					type="button"
					title="Escribir ruta"
					onClick={() => {
						setPathDraft(listing.path);
						setEditingPath((v) => !v);
					}}
				>
					<Pencil size={14} />
				</button>
			</div>

			<div className="sftpQuickPins">
				{listing.home && (
					<>
						<button
							type="button"
							className={listing.path === listing.home ? "active" : ""}
							onClick={() => run(load(listing.home))}
						>
							Inicio
						</button>
						<button
							type="button"
							onClick={() => run(load(joinHome("Desktop")))}
						>
							Escritorio
						</button>
						<button
							type="button"
							onClick={() => run(load(joinHome("Downloads")))}
						>
							Descargas
						</button>
						<button
							type="button"
							onClick={() => run(load(joinHome("Documents")))}
						>
							Documentos
						</button>
					</>
				)}
				<span className="grow" />
				<div className="sftpLocalFilter">
					<Search size={12} />
					<input
						placeholder="Filtrar…"
						value={q}
						onChange={(e) => setQ(e.target.value)}
					/>
				</div>
			</div>

			<div className="sftpTableHead sftpLocalHead">
				<span>Nombre</span>
				<span style={{ textAlign: "right" }}>Tamaño</span>
			</div>

			<div className="sftpList">
				{dropOver && (
					<div className="sftpDropBanner">
						Suelta aquí para descargar en {dropFolder ?? listing.path}
					</div>
				)}
				{busy ? (
					<div className="sftpEmpty">Leyendo carpeta local…</div>
				) : !visible.length ? (
					<div className="sftpEmpty">
						<span>{q ? "Sin coincidencias" : "Carpeta vacía"}</span>
					</div>
				) : (
					visible.map((f) => (
						<button
							key={f.path}
							type="button"
							draggable
							onDragStart={(e) => {
								setDragItem({
									source: "local",
									path: f.path,
									dir: f.dir,
									name: f.name,
								});
								e.dataTransfer.setData(
									LOCAL_DRAG_MIME,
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
												drag?.source === "remote" ||
												e.dataTransfer.types.includes(REMOTE_DRAG_MIME)
											) {
												e.preventDefault();
												e.stopPropagation();
												e.dataTransfer.dropEffect = "copy";
												setDropOver(true);
												setDropFolder(f.path);
											}
										}
									: undefined
							}
							onDragLeave={
								f.dir
									? () => {
											if (dropFolder === f.path) setDropFolder(null);
										}
									: undefined
							}
							onDrop={
								f.dir
									? (e) => {
											const drag = getDragItem();
											const raw = e.dataTransfer.getData(REMOTE_DRAG_MIME);
											if (drag?.source !== "remote" && !raw) return;
											e.preventDefault();
											e.stopPropagation();
											setDropOver(false);
											setDropFolder(null);
											if (drag?.source === "remote") {
												setDragItem(null);
												onDropRemote(drag.path, f.path, drag.dir);
												return;
											}
											try {
												const payload = JSON.parse(raw) as {
													path: string;
													dir: boolean;
												};
												onDropRemote(payload.path, f.path, payload.dir);
											} catch {}
										}
									: undefined
							}
							className={
								"sftpRow sftpLocalRow " +
								(sel?.path === f.path ? "chosen " : "") +
								(dropFolder === f.path ? "dropTargetFolder" : "")
							}
							onClick={() => setSel(f)}
							onDoubleClick={() => {
								if (f.dir) run(load(f.path));
								else if (connected) onUpload(f.path, false);
							}}
						>
							<span className="sftpName">
								<FileGlyph name={f.name} dir={f.dir} size={18} />
								<span className="truncate">{f.name}</span>
							</span>
							<small
								title={`${fileTypeLabel(f.name, f.dir)} · ${date(f.time)}`}
								style={{ textAlign: "right" }}
							>
								{f.dir ? "Carpeta" : bytes(f.size)}
							</small>
						</button>
					))
				)}
			</div>

			<div className="sftpFooter">
				<span>
					{visible.length} {visible.length === 1 ? "elemento" : "elementos"}
					{sel ? ` · ${sel.name}` : ""}
				</span>
				<span className="grow" />
				<small className="truncate" style={{ maxWidth: "55%", fontFamily: "var(--font-mono)" }}>
					{listing.path}
				</small>
			</div>
		</section>
	);
}
