import * as Dialog from "@radix-ui/react-dialog";
import { useState, useSyncExternalStore } from "react";
import {
	FolderTree,
	ShieldCheck,
	Info,
	TriangleAlert,
	SquareTerminal,
	Pencil,
	X,
	Trash2,
} from "lucide-react";
import "./dialogs.css";

type Request = {
	title: string;
	message?: string;
	accept: string;
	kind?: "group" | "ssh" | "danger" | "info" | "command";
	field?: string;
	initial?: string;
	placeholder?: string;
	validate?: (value: string) => string;
};
type Pending = Request & {
	resolve: (result: string | null) => void;
	id: number;
};
let seq = 0;
const queue: Pending[] = [];
const listeners = new Set<() => void>();
const notify = () => {
	for (const fn of listeners) fn();
};
function subscribe(fn: () => void) {
	listeners.add(fn);
	return () => {
		listeners.delete(fn);
	};
}
function request(config: Request) {
	return new Promise<string | null>((resolve) => {
		queue.push({ ...config, resolve, id: ++seq });
		notify();
	});
}
export const askText = (config: Request & { field: string }) => request(config);
export const decide = async (
	title: string,
	message: string,
	accept: string,
	kind?: Request["kind"],
) => (await request({ title, message, accept, kind })) !== null;
export const inform = (title: string, message: string) =>
	request({ title, message, accept: "Entendido", kind: "info" });
export function DialogHost() {
	const active = useSyncExternalStore(subscribe, () => queue[0]);
	return active ? <Prompt key={active.id} config={active} /> : null;
}
function Prompt({ config: c }: { config: Pending }) {
	const [value, setValue] = useState(c.initial ?? "");
	const problem = c.validate?.(value.trim()) || "";
	function finish(answer: string | null) {
		if (queue[0] !== c) return;
		queue.shift();
		notify();
		c.resolve(answer);
	}
	const Icon =
		c.kind === "group"
			? FolderTree
			: c.kind === "ssh"
				? ShieldCheck
				: c.kind === "command"
					? SquareTerminal
					: c.kind === "danger"
						? c.accept === "Eliminar"
							? Trash2
							: TriangleAlert
						: c.kind === "info"
							? Info
							: Pencil;
	return (
		<Dialog.Root
			open
			onOpenChange={(open) => {
				if (!open) finish(null);
			}}
		>
			<Dialog.Portal>
				<Dialog.Overlay className="shade promptshade" />
				<Dialog.Content
					className={"modal ferroPrompt " + (c.kind || "")}
					aria-describedby={c.message ? "ferro-prompt-body" : undefined}
					onOpenAutoFocus={(e) => {
						const input = (e.target as HTMLElement).querySelector("input");
						if (input) {
							e.preventDefault();
							input.focus();
							input.select();
						}
					}}
					onPointerDownOutside={(e) => e.preventDefault()}
				>
					<div className="prompthead">
						<span>
							<Icon />
						</span>
						<Dialog.Title>{c.title}</Dialog.Title>
						<Dialog.Close title="Cerrar" aria-label="Cerrar">
							<X />
						</Dialog.Close>
					</div>
					<form
						onSubmit={(e) => {
							e.preventDefault();
							if (!problem) finish(value);
						}}
					>
						{c.message && (
							<Dialog.Description id="ferro-prompt-body">
								{c.message}
							</Dialog.Description>
						)}
						{c.field && (
							<label>
								{c.field}
								<input
									value={value}
									onChange={(e) => setValue(e.target.value)}
									autoComplete="off"
									spellCheck={false}
									placeholder={c.placeholder}
									aria-invalid={!!problem}
								/>
							</label>
						)}
						{problem && <small role="alert">{problem}</small>}
						<div className="promptactions">
							{c.kind !== "info" && (
								<button type="button" onClick={() => finish(null)}>
									Cancelar
								</button>
							)}
							<button
								className="primary"
								type="submit"
								disabled={!!problem || (!!c.field && !value.trim())}
							>
								{c.accept}
							</button>
						</div>
					</form>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
