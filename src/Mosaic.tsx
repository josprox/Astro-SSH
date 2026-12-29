import { useState, useEffect } from "react";
import {
	ArrowLeft,
	Columns2,
	LayoutGrid,
	Maximize2,
	Send,
	PanelsTopLeft,
	Monitor,
	Rows2,
	Columns3,
	SquareTerminal,
} from "lucide-react";
import { decide } from "./Dialogs";
import { classifyEnv, isDangerousCommand } from "./env";
import { run, send, isTerminal, tabName, type Tab } from "./model";

import { Fleet } from "./Fleet";
import "./mosaic.css";

const layouts = [
	["auto", "Automático", Monitor],
	["grid", "Cuadrícula", LayoutGrid],
	["columns", "Columnas", Columns3],
	["rows", "Filas", Rows2],
	["main", "Principal a la izquierda", PanelsTopLeft],
] as const;
export type SnapLayout = (typeof layouts)[number][0];

export function panes(tabs: Tab[], active: string) {
	const terminals = tabs.filter((t) => isTerminal(t) && !t.closed);
	const index = terminals.findIndex((t) => t.id === active);
	if (index < 0) return [];
	const start = Math.max(
		0,
		Math.min(Math.floor(index / 4) * 4, terminals.length - 4),
	);
	return terminals.slice(start, start + 4);
}

export function MosaicBar({
	allTabs,
	overview = false,
	showOverview,
	visit,
	layout = "auto",
	setLayout,
	resetSizes,
	tabs,
	ready,
	tiled,
	toggle,
}: {
	tabs: Tab[];
	allTabs?: Tab[];
	overview?: boolean;
	showOverview?: (value: boolean) => void;
	visit?: (id: string) => void;
	layout?: SnapLayout;
	resetSizes?: () => void;
	setLayout?: (value: SnapLayout) => void;
	ready: string[];
	tiled: boolean;
	toggle: () => void;
}) {
	const [selected, select] = useState<string[]>([]);
	const [command, setCommand] = useState("");
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState("");
	const scope = overview && allTabs ? allTabs : tabs;
	const scopeKey = JSON.stringify(scope.map((t) => t.id));
	useEffect(() => {
		const ids: string[] = JSON.parse(scopeKey);
		select((old) => old.filter((id) => ids.includes(id)));
	}, [scopeKey]);
	const [picker, setPicker] = useState(false);
	useEffect(() => {
		if (!picker && !overview) return;
		function closeOnEscape(e: KeyboardEvent) {
			if (e.key !== "Escape" || document.querySelector('[role="dialog"]'))
				return;
			if (picker) setPicker(false);
			else showOverview?.(false);
		}
		document.addEventListener("keydown", closeOnEscape);
		return () => document.removeEventListener("keydown", closeOnEscape);
	}, [overview, picker, showOverview]);
	const targets = scope.filter(
		(t) => !t.closed && ready.includes(t.id) && selected.includes(t.id),
	);
	const label = (t: Tab) =>
		scope.indexOf(t) +
		1 +
		". " +
		tabName(t) +
		" · " +
		t.h.user +
		"@" +
		t.h.address +
		":" +
		t.h.port +
		(classifyEnv(t.h).kind === "prod" ? " [PROD]" : "");
	async function dispatch() {
		if (!targets.length || !command.trim() || busy) return;
		setBusy(true);
		setResult("");
		try {
			const danger = isDangerousCommand(command);
			if (
				!(await decide(
					danger
						? "Comando potencialmente destructivo"
						: "Confirmar envío múltiple",
					targets.map(label).join("\n") +
						"\n\n" +
						command +
						"\n\nSe enviará Enter a cada terminal. Comprueba que estén en el intérprete de comandos. Evita enviar contraseñas.",
					"Enviar",
					danger || targets.some((t) => classifyEnv(t.h).kind === "prod")
						? "danger"
						: "ssh",
				))
			)
				return;
			const results = await Promise.allSettled(
				targets.map((t) => send(t.id, command + "\r")),
			);
			const failed = targets.filter((_, i) => results[i].status === "rejected");
			setResult(
				failed.length
					? "Falló el envío a " + failed.map(label).join(", ")
					: "Enviado a " + targets.length,
			);
			select(failed.map((t) => t.id));
			if (!failed.length) setCommand("");
		} finally {
			setBusy(false);
		}
	}
	const Icon = tiled ? Maximize2 : tabs.length === 2 ? Columns2 : LayoutGrid;

	const canSend =
		!busy &&
		targets.length > 0 &&
		!!command.trim() &&
		!/\p{Cc}/u.test(command);
	const editor = (
		<div className="fleetComposer">
			<SquareTerminal />
			<input
				type="text"
				spellCheck={false}
				autoCorrect="off"
				disabled={busy}
				autoComplete="off"
				aria-label="Comando compartido"
				placeholder={
					overview
						? "Escribe un comando para las terminales seleccionadas"
						: "Comando compartido"
				}
				value={command}
				onChange={(e) => {
					setCommand(e.target.value);
					setResult("");
				}}
				onKeyDown={(e) => {
					if (e.key === "Enter" && !e.nativeEvent.isComposing && canSend) {
						e.preventDefault();
						run(dispatch());
					}
				}}
			/>
			<button type="button" disabled={!canSend} onClick={() => run(dispatch())}>
				<Send />
				Enviar ({targets.length})
			</button>
		</div>
	);
	if (overview && allTabs && visit)
		return (
			<section className="fleetView">
				<div className="fleetHeading">
					<button type="button" onClick={() => showOverview?.(false)}>
						<ArrowLeft />
						Volver
					</button>
					<h2>Máquinas y comandos</h2>
					<span>{allTabs.length} terminales</span>
				</div>
				<Fleet
					tabs={allTabs}
					ready={ready}
					selected={selected}
					busy={busy}
					select={select}
					visit={visit}
				/>
				<div className="fleetBottom">
					<div>
						<b>{targets.length} seleccionadas</b>
						<small role="status">
							{result ||
								"Revisa los destinos antes de confirmar. No envíes contraseñas."}
						</small>
					</div>
					{editor}
				</div>
			</section>
		);
	if (tabs.length < 2) return null;
	return (
		<div className="mosaicBar">
			<button
				type="button"
				onClick={toggle}
				title={tiled ? "Ampliar activa" : "Mostrar mosaico"}
			>
				<Icon />
				{tiled ? "Ampliar activa" : "Mosaico (" + tabs.length + ")"}
			</button>
			{tiled && setLayout && (
				<fieldset
					className="snapChoice"
					aria-label="Distribución"
					onBlur={(e) => {
						if (!e.currentTarget.contains(e.relatedTarget)) setPicker(false);
					}}
				>
					<button
						type="button"
						aria-expanded={picker}
						title="Distribución de ventanas"
						onClick={() => setPicker(!picker)}
					>
						<LayoutGrid />
						{layouts.find((l) => l[0] === layout)?.[1]}
					</button>
					{picker && (
						<div className="snapOptions">
							{layouts.map(([value, name, Graphic]) => (
								<button
									type="button"
									key={value}
									aria-pressed={layout === value}
									onClick={() => {
										setLayout(value);
										setPicker(false);
									}}
								>
									<Graphic />
									{name}
								</button>
							))}
							<button
								type="button"
								onClick={() => {
									resetSizes?.();
									setPicker(false);
								}}
							>
								Restablecer tamaños
							</button>
							<small>
								Ctrl+Tab · Rotar
								<br />
								Ctrl+Shift+Tab · Volver
								<br />
								Ctrl+1…9 · Ir a pestaña
								<br />
								Ctrl+W · Cerrar
								<br />
								Ctrl+Shift+M · Mosaico
							</small>
						</div>
					)}
				</fieldset>
			)}
			{tiled && (
				<>
					<div className="quickTargets">
						{tabs.map((t, i) => (
							<label key={t.id} title={label(t)}>
								<input
									type="checkbox"
									disabled={busy || !ready.includes(t.id)}
									checked={selected.includes(t.id)}
									onChange={() =>
										select((ids) =>
											ids.includes(t.id)
												? ids.filter((id) => id !== t.id)
												: [...ids, t.id],
										)
									}
								/>
								<span className="truncate">
									{i + 1}. {tabName(t)}
								</span>
								{classifyEnv(t.h).kind === "prod" && <strong>PROD</strong>}
							</label>
						))}
					</div>
					{editor}
				</>
			)}
			{showOverview && (
				<button
					type="button"
					className="fleetOpen"
					onClick={() => showOverview(true)}
				>
					<PanelsTopLeft />
					Todas ({allTabs?.length})
				</button>
			)}
			{result && <small role="status">{result}</small>}
		</div>
	);
}
