import { useLayoutEffect, useRef, useState } from "react";
import type { Terminal } from "@xterm/xterm";
import {
	Copy,
	Clipboard,
	TextSelect,
	Search,
	Eraser,
	Braces,
	FolderOpen,
	Palette,
	Play,
	RotateCw,
	Unplug,
	Clock3,
	SquareTerminal,
	X,
	TriangleAlert,
} from "lucide-react";
import { run, type Snippet, type Host } from "./model";
import { ServerMark } from "./Desktop";

export function SnippetAction({
	snippet,
	enabled,
	execute,
}: {
	snippet: Snippet;
	enabled: boolean;
	execute: (cmd: string) => void;
}) {
	const [expanded, expand] = useState(false);
	const vars = [
		...new Set(
			Array.from(snippet.command.matchAll(/\{\{(\w+)\}\}/g), (m) => m[1]),
		),
	];
	return (
		<form
			className="runline"
			onSubmit={(e) => {
				e.preventDefault();
				if (!enabled) return;
				if (vars.length && !expanded) {
					expand(true);
					return;
				}
				const fields = new FormData(e.currentTarget);
				execute(
					snippet.command.replace(/\{\{(\w+)\}\}/g, (_, name) =>
						String(fields.get(name)),
					),
				);
				expand(false);
			}}
		>
			<div className="sessionrow">
				<div className="grow truncate" title={snippet.command}>
					<b>{snippet.name}</b>
					<code>{snippet.command}</code>
				</div>
				<button
					type="submit"
					title={"Ejecutar " + snippet.name}
					disabled={!enabled}
					aria-label={"Ejecutar " + snippet.name}
				>
					<Play fill="currentColor" />
				</button>
			</div>
			{expanded &&
				vars.map((name) => (
					<label key={name}>
						{name}
						<input required name={name} autoComplete="off" />
					</label>
				))}
			{expanded && (
				<div className="sessionrow">
					<button type="button" onClick={() => expand(false)}>
						Cancelar
					</button>
					<button disabled={!enabled} type="submit">
						Ejecutar
					</button>
				</div>
			)}
		</form>
	);
}
type MenuProps = {
	pos: { x: number; y: number };
	term: Terminal;
	ready: boolean;
	dismiss: () => void;
	search: () => void;
	panel: (name: string) => void;
	files: () => void;
	retry: () => void;
};
export function TerminalMenu({
	pos,
	term,
	ready,
	dismiss,
	search,
	panel,
	files,
	retry,
}: MenuProps) {
	const root = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const el = root.current!;
		el.style.left =
			Math.max(6, Math.min(pos.x, innerWidth - el.offsetWidth - 6)) + "px";
		el.style.top =
			Math.max(6, Math.min(pos.y, innerHeight - el.offsetHeight - 6)) + "px";
		const items = Array.from(
			el.querySelectorAll<HTMLButtonElement>("button:enabled"),
		);
		items[0]?.focus();
		function outside(e: Event) {
			if (!el.contains(e.target as Node)) dismiss();
		}
		function keys(e: KeyboardEvent) {
			if (e.key === "Escape" || e.key === "Tab") {
				e.preventDefault();
				dismiss();
				term.focus();
			}
			if (e.key === "ArrowDown" || e.key === "ArrowUp") {
				e.preventDefault();
				items[
					(items.indexOf(document.activeElement as HTMLButtonElement) +
						(e.key === "ArrowDown" ? 1 : -1) +
						items.length) %
						items.length
				]?.focus();
			}
		}
		window.addEventListener("pointerdown", outside, true);
		window.addEventListener("blur", dismiss);
		window.addEventListener("resize", dismiss);
		window.addEventListener("keydown", keys, true);
		return () => {
			window.removeEventListener("pointerdown", outside, true);
			window.removeEventListener("blur", dismiss);
			window.removeEventListener("resize", dismiss);
			window.removeEventListener("keydown", keys, true);
		};
	}, [pos, term, dismiss]);
	const actions = [
		[
			Copy,
			"Copiar",
			() => run(navigator.clipboard.writeText(term.getSelection())),
			!term.hasSelection(),
			"Ctrl ⇧ C",
		],
		[
			Clipboard,
			"Pegar",
			() =>
				run(navigator.clipboard.readText().then((text) => term.paste(text))),
			!ready,
			"Ctrl ⇧ V",
		],
		[TextSelect, "Seleccionar todo", () => term.selectAll()],
		[Search, "Buscar", search, false, "Ctrl ⇧ F"],
		[Eraser, "Limpiar pantalla", () => term.clear(), !ready],
		[Braces, "Snippets", () => panel("Snippets"), !ready],
		[FolderOpen, "Abrir SFTP", files, !ready],
		[Palette, "Apariencia", () => panel("Apariencia")],
	] as const;
	return (
		<div
			ref={root}
			role="menu"
			aria-label="Terminal SSH"
			className="terminalmenu"
		>
			{actions.map(([Icon, label, action, disabled, shortcut]) => (
				<button
					type="button"
					role="menuitem"
					key={label}
					disabled={disabled}
					onClick={() => {
						dismiss();
						term.focus();
						action();
					}}
				>
					<Icon />
					{label}
					<span className="grow" />
					{shortcut && <small>{shortcut}</small>}
				</button>
			))}
			{!ready && (
				<button type="button" role="menuitem" onClick={retry}>
					<RotateCw />
					Reconectar
				</button>
			)}
		</div>
	);
}
export function SessionSummary({
	countdown,
	host,
	address,
	duration,
	ended,
	error,
	retry,
	close,
	review,
}: {
	host: Host;
	address: string;
	duration: string;
	ended: number;
	countdown?: number | null;
	error: string;
	retry: () => void;
	close: () => void;
	review: () => void;
}) {
	return (
		<div className="endview">
			<div className="receipt">
				<div className="endhead sessionrow">
					<ServerMark host={host} />
					<div className="grow truncate">
						<strong>{host.name}</strong>
						<small className="truncate" title={address}>
							{address}
						</small>
					</div>
					<span>SSH</span>
				</div>
				<div className={"endhero" + (error ? " interrupted" : "")}>
					<div className="endglyph">
						{error ? <TriangleAlert /> : <Unplug />}
					</div>
					<strong role="status">
						{error ? "Conexión interrumpida" : "Sesión finalizada"}
					</strong>
					<small>
						<Clock3 /> {duration} <span>·</span> Fin{" "}
						{new Date(ended).toLocaleTimeString()}
					</small>
					{error && <div className="sessionerror">{error}</div>}
					{countdown != null && <small>Reconectando en {countdown} s</small>}
				</div>
				<div className="endbuttons">
					<button type="button" onClick={retry}>
						<RotateCw />
						Reconectar
					</button>
					<button type="button" onClick={review}>
						<SquareTerminal />
						Ver salida
					</button>
					<button type="button" onClick={close}>
						<X />
						Cerrar pestaña
					</button>
				</div>
			</div>
		</div>
	);
}
