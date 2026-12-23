import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import {
	Copy,
	Clipboard,
	Scissors,
	TextSelect,
	Trash2,
	Pencil,
	Play,
	Plus,
	ArrowUpRight,
	Link2,
	X,
	FolderOpen,
	Download,
	Upload,
	RefreshCw,
	KeyRound,
	Check,
	type LucideIcon,
} from "lucide-react";
import { run } from "./model";
import "./context.css";

export type Action = [
	label: string,
	perform: () => void,
	Icon?: LucideIcon,
	disabled?: boolean,
];
type Popup = {
	x: number;
	y: number;
	title: string;
	actions: Action[];
	anchor: Element;
	modal: HTMLElement | null;
};
export function showMenu(e: MouseEvent, title: string, actions: Action[]) {
	e.preventDefault();
	e.stopPropagation();
	const anchor = e.target as Element;
	const rect = anchor.getBoundingClientRect();
	const keyboard = !e.clientX && !e.clientY;
	window.dispatchEvent(
		new CustomEvent<Popup>("ferro-menu", {
			detail: {
				x: keyboard ? rect.left + 8 : e.clientX,
				y: keyboard ? rect.bottom : e.clientY,
				title,
				actions,
				anchor,
				modal:
					anchor.closest<HTMLElement>(".modal") ||
					document.querySelector<HTMLElement>(".modal"),
			},
		}),
	);
}
function iconFor(label: string) {
	if (/eliminar|borrar/i.test(label)) return Trash2;
	if (/cerrar|cancelar|desactivar/i.test(label)) return X;
	if (/copiar|duplicar/i.test(label)) return Copy;
	if (/editar|renombrar/i.test(label)) return Pencil;
	if (/ejecutar|conectar|activar/i.test(label)) return Play;
	if (/asignar|vincular/i.test(label)) return Link2;
	if (/nuevo|crear|añadir/i.test(label)) return Plus;
	if (/guardar|aplicar/i.test(label)) return Check;
	if (/descargar/i.test(label)) return Download;
	if (/subir/i.test(label)) return Upload;
	if (/actualizar/i.test(label)) return RefreshCw;
	if (/clave|permisos/i.test(label)) return KeyRound;
	if (/abrir|carpeta/i.test(label)) return FolderOpen;
	return ArrowUpRight;
}
export function buttonActions(group: Element): Action[] {
	return Array.from(group.querySelectorAll<HTMLButtonElement>("button"))
		.filter((b) => !b.closest("[hidden],[role=menu]"))
		.flatMap((b): Action[] => {
			const label =
				b.title || b.getAttribute("aria-label") || b.textContent?.trim();
			return label
				? [
						[
							label,
							() => {
								if (b.isConnected && !b.disabled) b.click();
							},
							undefined,
							b.disabled,
						],
					]
				: [];
		});
}
export function fieldMenu(e: MouseEvent) {
	const field = (e.target as Element).closest<HTMLElement>(
		"input,textarea,[contenteditable=true]",
	);
	if (!field) return false;
	if (
		field instanceof HTMLInputElement &&
		["checkbox", "radio", "color", "range", "file", "button"].includes(
			field.type,
		)
	)
		return false;
	const native =
		field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
	const secret = native && field.type === "password";
	const locked = native && (field.readOnly || field.disabled);
	const from = native ? field.selectionStart : null,
		to = native ? field.selectionEnd : null;
	const selection = window.getSelection();
	const range =
		!native && selection?.rangeCount && field.contains(selection.anchorNode)
			? selection.getRangeAt(0).cloneRange()
			: null;
	const selected =
		from !== null && to !== null && native
			? from !== to
			: !!range && !range.collapsed;
	const restore = () => {
		if (!field.isConnected) return false;
		field.focus();
		if (native && from !== null && to !== null)
			field.setSelectionRange(from, to);
		if (range) {
			selection?.removeAllRanges();
			selection?.addRange(range);
		}
		return true;
	};
	function command(name: string) {
		if (restore()) document.execCommand(name);
	}
	showMenu(e, secret ? "Contraseña" : "Edición", [
		["Cortar", () => command("cut"), Scissors, secret || locked || !selected],
		["Copiar", () => command("copy"), Copy, secret || !selected],
		[
			"Pegar",
			() =>
				run(
					navigator.clipboard.readText().then((text) => {
						if (restore()) document.execCommand("insertText", false, text);
					}),
				),
			Clipboard,
			locked,
		],
		[
			"Seleccionar todo",
			() => {
				if (native) {
					field.focus();
					field.select();
				} else command("selectAll");
			},
			TextSelect,
		],
	]);
	return true;
}
export function MenuHost() {
	const [popup, set] = useState<Popup>();
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const open = (event: Event) => set((event as CustomEvent<Popup>).detail);
		const prevent = (event: Event) => event.preventDefault();
		window.addEventListener("ferro-menu", open);
		document.addEventListener("contextmenu", prevent, true);
		return () => {
			window.removeEventListener("ferro-menu", open);
			document.removeEventListener("contextmenu", prevent, true);
		};
	}, []);
	useLayoutEffect(() => {
		if (!popup || !ref.current) return;
		const root = ref.current,
			modal = popup.modal;
		const rect = modal?.getBoundingClientRect();
		const w = modal?.clientWidth || innerWidth,
			h = modal?.clientHeight || innerHeight;
		root.style.maxHeight = Math.max(60, h - 12) + "px";
		root.style.left =
			(modal?.scrollLeft || 0) +
			Math.max(
				6,
				Math.min(w - root.offsetWidth - 6, popup.x - (rect?.left || 0)),
			) +
			"px";
		root.style.top =
			(modal?.scrollTop || 0) +
			Math.max(
				6,
				Math.min(h - root.offsetHeight - 6, popup.y - (rect?.top || 0)),
			) +
			"px";
		const buttons = Array.from(
			root.querySelectorAll<HTMLButtonElement>("button:enabled"),
		);
		const previous = document.activeElement;
		buttons[0]?.focus({ preventScroll: true });
		const dismiss = () => set(undefined);
		function outside(e: Event) {
			if (!root.contains(e.target as Node)) dismiss();
		}
		function keys(e: KeyboardEvent) {
			if (["Tab", "Escape"].includes(e.key)) {
				e.preventDefault();
				e.stopPropagation();
				dismiss();
				if (previous instanceof HTMLElement)
					previous.focus({ preventScroll: true });
				return;
			}
			if (
				!buttons.length ||
				!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)
			)
				return;
			e.preventDefault();
			e.stopPropagation();
			const index = buttons.indexOf(
				document.activeElement as HTMLButtonElement,
			);
			buttons[
				e.key === "Home"
					? 0
					: e.key === "End"
						? buttons.length - 1
						: (index + buttons.length + (e.key === "ArrowDown" ? 1 : -1)) %
							buttons.length
			]?.focus();
		}
		window.addEventListener("pointerdown", outside, true);
		window.addEventListener("scroll", outside, true);
		window.addEventListener("blur", dismiss);
		window.addEventListener("resize", dismiss);
		window.addEventListener("keydown", keys, true);
		return () => {
			window.removeEventListener("pointerdown", outside, true);
			window.removeEventListener("scroll", outside, true);
			window.removeEventListener("blur", dismiss);
			window.removeEventListener("resize", dismiss);
			window.removeEventListener("keydown", keys, true);
		};
	}, [popup]);
	if (!popup) return null;
	return createPortal(
		<div
			ref={ref}
			role="menu"
			aria-label={popup.title}
			className="ferromenu"
			onContextMenu={(e) => {
				e.preventDefault();
				e.stopPropagation();
			}}
		>
			<div className="truncate">{popup.title}</div>
			{popup.actions.map(
				([label, perform, Icon = iconFor(label), disabled], i) => (
					<button
						type="button"
						role="menuitem"
						key={label + "-" + String(i)}
						disabled={disabled}
						className={
							/^Eliminar|^Desactivar|^Desconectar/.test(label) ? "danger" : ""
						}
						onClick={() => {
							set(undefined);
							if (popup.anchor.isConnected) perform();
						}}
					>
						<Icon />
						<span className="truncate">{label}</span>
					</button>
				),
			)}
		</div>,
		popup.modal || document.body,
	);
}
