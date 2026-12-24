import { useEffect, useMemo, useRef, useState } from "react";
import {
	ArrowRight,
	KeyRound,
	Plus,
	Search,
	Server,
	TerminalSquare,
	X,
} from "lucide-react";
import { type Data, type Host, match } from "./model";
import "./CommandPalette.css";

export type PaletteItem = {
	id: string;
	label: string;
	detail: string;
	group: "Servidores" | "Secciones" | "Snippets" | "Acciones";
	run: () => void;
};

type Props = {
	open: boolean;
	close: () => void;
	data: Data;
	sections: readonly (readonly [string, unknown])[];
	connect: (host: Host) => void;
	go: (section: string) => void;
	newHost: () => void;
	openBackups: () => void;
};

export function CommandPalette({
	open,
	close,
	data,
	sections,
	connect,
	go,
	newHost,
	openBackups,
}: Props) {
	const [query, setQuery] = useState("");
	const [index, setIndex] = useState(0);
	const inputRef = useRef<HTMLInputElement>(null);
	const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

	useEffect(() => {
		if (!open) return;
		setQuery("");
		setIndex(0);
		requestAnimationFrame(() => inputRef.current?.focus());
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const el = itemRefs.current[index];
		if (el && typeof el.scrollIntoView === "function") {
			el.scrollIntoView({ block: "nearest" });
		}
	}, [index, open]);

	const items = useMemo<PaletteItem[]>(() => {
		const list: PaletteItem[] = [
			...data.hosts.map((h) => ({
				id: `host-${h.id}`,
				label: h.name || h.address,
				detail: `${h.user}@${h.address}:${h.port}`,
				group: "Servidores" as const,
				run: () => connect(h),
			})),
			...data.snippets.map((s) => ({
				id: `snip-${s.id}`,
				label: s.name,
				detail: s.command,
				group: "Snippets" as const,
				run: () => go("Snippets"),
			})),
			...sections.map(([name]) => ({
				id: `sec-${name}`,
				label: name,
				detail: "Ir a sección",
				group: "Secciones" as const,
				run: () => go(name),
			})),
			{
				id: "act-new-host",
				label: "Nuevo servidor",
				detail: "Crear conexión SSH · Ctrl+N",
				group: "Acciones",
				run: newHost,
			},
			{
				id: "act-backup",
				label: "Copias e importación",
				detail: "Exportar o restaurar inventario (.fsh / JSON / ZIP)",
				group: "Acciones",
				run: openBackups,
			},
		];
		if (!query.trim()) return list.slice(0, 12);
		return list
			.filter((item) => match(query, item.label, item.detail, item.group))
			.slice(0, 20);
	}, [
		data.hosts,
		data.snippets,
		sections,
		query,
		connect,
		go,
		newHost,
		openBackups,
	]);

	useEffect(() => {
		setIndex((prev) => (items.length ? Math.min(prev, items.length - 1) : 0));
	}, [items.length]);

	if (!open) return null;

	function trigger(item: PaletteItem | undefined) {
		if (!item) return;
		close();
		item.run();
	}

	return (
		<div
			className="palette-backdrop"
			role="dialog"
			aria-modal="true"
			aria-label="Paleta de comandos"
			onClick={(e) => {
				if (e.target === e.currentTarget) close();
			}}
			onKeyDown={(e) => {
				if (e.key === "Escape") close();
			}}
		>
			<div className="palette-card">
				<div className="palette-search">
					<Search size={16} />
					<input
						ref={inputRef}
						aria-label="Buscar comando o servidor"
						placeholder="Buscar servidor, sección, snippet o acción…"
						value={query}
						onChange={(e) => {
							setQuery(e.target.value);
							setIndex(0);
						}}
						onKeyDown={(e) => {
							if (e.key === "Escape") {
								e.preventDefault();
								e.stopPropagation();
								close();
							} else if (e.key === "ArrowDown") {
								e.preventDefault();
								setIndex((i) => (items.length ? (i + 1) % items.length : 0));
							} else if (e.key === "ArrowUp") {
								e.preventDefault();
								setIndex((i) =>
									items.length ? (i - 1 + items.length) % items.length : 0,
								);
							} else if (e.key === "Enter") {
								e.preventDefault();
								trigger(items[index]);
							}
						}}
					/>
					<button
						type="button"
						className="palette-close"
						aria-label="Cerrar paleta"
						onClick={close}
					>
						<X size={16} />
					</button>
				</div>
				<div className="palette-list">
					{!items.length && (
						<div className="palette-empty">
							Sin coincidencias para «{query}»
						</div>
					)}
					{items.map((item, i) => (
						<button
							key={item.id}
							ref={(el) => {
								itemRefs.current[i] = el;
							}}
							type="button"
							className={i === index ? "palette-item active" : "palette-item"}
							onMouseEnter={() => setIndex(i)}
							onClick={() => trigger(item)}
						>
							<span className="palette-item-main">
								<span className="palette-item-icon">
									{item.group === "Servidores" ? (
										<Server size={15} />
									) : item.group === "Snippets" ? (
										<TerminalSquare size={15} />
									) : item.group === "Acciones" ? (
										<Plus size={15} />
									) : (
										<KeyRound size={15} />
									)}
								</span>
								<span className="palette-item-text">
									<strong>{item.label}</strong>
									<small>{item.detail}</small>
								</span>
							</span>
							<span className="palette-item-group">{item.group}</span>
							<ArrowRight size={13} />
						</button>
					))}
				</div>
				<div className="palette-footer">
					<span>
						<kbd>↑</kbd> <kbd>↓</kbd> navegar
					</span>
					<span>
						<kbd>Enter</kbd> abrir
					</span>
					<span>
						<kbd>Esc</kbd> cerrar
					</span>
				</div>
			</div>
		</div>
	);
}
