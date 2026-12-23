import { mobile } from "./runtime";
import { inform } from "./Dialogs";
import * as Dialog from "@radix-ui/react-dialog";
import { useState, useEffect, type ReactNode } from "react";
import { ServerMark } from "./Desktop";
import { X, Plus, FileKey2 } from "lucide-react";
import { invoke } from "./runtime";
import { run, type Host, type Identity, type Data } from "./model";
export function Modal({
	title,
	close,
	children,
}: {
	title: string;
	close: () => void;
	children: ReactNode;
}) {
	return (
		<Dialog.Root
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<Dialog.Portal>
				<Dialog.Overlay className="shade" />
				<Dialog.Content
					className="modal"
					aria-describedby={undefined}
					onPointerDownOutside={(e) => e.preventDefault()}
				>
					<div className="row">
						<Dialog.Title className="grow">{title}</Dialog.Title>
						<Dialog.Close>
							<X />
						</Dialog.Close>
					</div>
					{children}
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
export function HostForm({
	host,
	selectedIdentity,
	preview,
	d,
	save,
	add,
}: {
	host: Host;
	selectedIdentity?: string;
	d: Data;
	preview?: (h: Host) => void;
	save: (h: Host, open?: boolean) => Promise<void>;
	add: (mode: "save" | "import" | "generate") => void;
}) {
	const [h, H] = useState(host);
	useEffect(() => {
		preview?.(h);
	}, [h, preview]);
	const [saving, Busy] = useState(false);
	useEffect(() => {
		if (selectedIdentity) H((old) => ({ ...old, identity: selectedIdentity }));
	}, [selectedIdentity]);
	function field(
		k: keyof Host,
		label: string,
		required = false,
		min = 0,
		max = 65535,
	) {
		const number = typeof h[k] === "number";
		return (
			<label>
				{label}
				<input
					required={required}
					type={number ? "number" : k === "color" ? "color" : "text"}
					min={min}
					max={max}
					placeholder={
						k === "address"
							? "IP o dominio"
							: k === "user"
								? "Usuario SSH"
								: k === "name"
									? "Nombre del servidor"
									: undefined
					}
					value={String(h[k])}
					onChange={(e) =>
						H({ ...h, [k]: number ? Number(e.target.value) : e.target.value })
					}
				/>
			</label>
		);
	}
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				if (saving) return;
				Busy(true);
				const open =
					(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
					"connect";
				run(save(h, open).finally(() => Busy(false)));
			}}
			className="hostform"
		>
			<div className="editScroll">
				<section>
					<div className="row address">
						<ServerMark host={h} />
						{field("address", "Hostname o IP", true)}
					</div>
					{field("name", "Nombre", true)}
				</section>
				<section>
					<h3>Conexión SSH</h3>
					<div className="connectionfields">
						{field("user", "Usuario", true)}
						{field("port", "Puerto", true, 1)}
					</div>
					<label>
						Autenticación
						<select
							value={h.identity}
							onChange={(e) => H({ ...h, identity: e.target.value })}
						>
							<option value="">
								{mobile ? "Sin credencial asignada" : "Agente SSH del sistema"}
							</option>
							{d.identities.map((i) => (
								<option value={i.id} key={i.id}>
									{i.name} · {i.kind === "key" ? "Clave SSH" : "Contraseña"}
								</option>
							))}
						</select>
					</label>
					<div className="credentialShortcuts">
						<button type="button" onClick={() => add("import")}>
							<FileKey2 />
							Importar clave
						</button>
						<button type="button" onClick={() => add("save")}>
							<Plus />
							Contraseña
						</button>
					</div>
					<small>
						{h.identity
							? "Esta identidad se usará al conectar."
							: mobile
								? "Asigna una clave o contraseña antes de conectar."
								: "Si no usas un agente, importa una clave o añade una contraseña."}
					</small>
				</section>
				<section>
					<h3>Organización</h3>
					<label>
						Grupo
						<select
							value={h.group}
							onChange={(e) => H({ ...h, group: e.target.value })}
						>
							<option value="">Sin grupo</option>
							{d.groups.map((g) => (
								<option key={g}>{g}</option>
							))}
						</select>
					</label>
					{field("tags", "Etiquetas separadas por comas")}
					{field("description", "Descripción")}
					<label className="row">
						<input
							type="checkbox"
							checked={h.favorite}
							onChange={(e) => H({ ...h, favorite: e.target.checked })}
						/>
						Favorito
					</label>
				</section>
				<section>
					<details>
						<summary>Opciones avanzadas</summary>
						<label>
							Icono
							<select
								value={h.icon}
								onChange={(e) => H({ ...h, icon: e.target.value })}
							>
								<option value="server">Servidor</option>
								<option value="database">Base de datos</option>
								<option value="cloud">Nube</option>
							</select>
						</label>
						{field("color", "Color")}
						{field("timeout", "Tiempo de espera (s)", true, 1, 120)}
						{field("keepalive", "Keepalive (s)", true, 0, 3600)}
					</details>
				</section>
			</div>
			<div className="savebar">
				<button type="submit" disabled={saving}>
					Guardar servidor
				</button>
				<button
					type="submit"
					disabled={saving}
					value="connect"
					className="primary"
				>
					Guardar y conectar
				</button>
			</div>
		</form>
	);
}
export function Backups({ d, refresh }: { d: Data; refresh: () => void }) {
	const [format, F] = useState("json"),
		[password, P] = useState(""),
		[keys, K] = useState(false),
		[selected, S] = useState(d.hosts.map((h) => h.id)),
		[view, V] = useState<{ data: Data; count: number }>(),
		[extras, E] = useState(true),
		[settings, T] = useState(false),
		[busy, B] = useState(false);
	async function operate(op: string) {
		B(true);
		try {
			if (op === "preview" || op === "openssh") {
				const v = await invoke<{ data: Data; count: number }>("preview", {
					openssh: op === "openssh",
					password,
				});
				V(v);
				E(op !== "openssh");
				T(false);
				if (op === "openssh")
					await inform(
						"Importar desde OpenSSH",
						mobile
							? "Asigna una clave o contraseña para conectar."
							: "Se usará el agente SSH hasta que asignes una identidad. IdentityFile, ForwardAgent y ServerAliveCountMax se anotan sin activar.",
					);
				S(v.data.hosts.filter((h) => !duplicate(h)).map((h) => h.id));
			} else if (op === "export") {
				await invoke(op, { format, password, keys, hosts: selected });
				await inform(
					"Copia guardada",
					"La exportación se completó correctamente.",
				);
			} else {
				await invoke("restore", {
					hosts: op === "cancel" ? null : selected,
					extras,
					settings,
				});
				V(undefined);
				S(d.hosts.map((h) => h.id));
				refresh();
			}
		} finally {
			B(false);
			P("");
		}
	}
	const duplicate = (h: Host) =>
		d.hosts.some(
			(x) =>
				x.id === h.id ||
				(x.address === h.address && x.port === h.port && x.user === h.user),
		);
	const data = view?.data ?? d;
	return (
		<div className="panel stack backupactions">
			<h2>{view ? "Revisar importación" : "Copias y restauración"}</h2>
			{!view ? (
				<>
					<div className="row">
						<select value={format} onChange={(e) => F(e.target.value)}>
							<option value="json">JSON</option>
							<option value="zip">ZIP</option>
							<option value="fsh">Cifrada · FSH</option>
						</select>
						<input
							className="grow"
							type="password"
							autoComplete="off"
							placeholder="Contraseña para importar o exportar FSH"
							value={password}
							onChange={(e) => P(e.target.value)}
						/>
						<button
							type="button"
							disabled={busy}
							onClick={() => run(operate("preview"))}
						>
							Abrir copia
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={() => run(operate("openssh"))}
						>
							OpenSSH
						</button>
					</div>
					{format === "fsh" ? (
						<label>
							<input
								type="checkbox"
								checked={keys}
								onChange={(e) => K(e.target.checked)}
							/>{" "}
							Incluir también las claves privadas
						</label>
					) : (
						<p>
							JSON y ZIP omiten el llavero. Revisa los comandos y las notas
							antes de compartir.
						</p>
					)}
					<small>
						Incluye grupos, preferencias, snippets y todas las identidades. FSH
						incluye sus contraseñas.
					</small>
				</>
			) : (
				<>
					<p>
						{view.count} secretos · Se crearán copias independientes. Vuelve a
						introducir los secretos ausentes antes de conectar.
					</p>
					<label>
						<input
							type="checkbox"
							checked={extras}
							onChange={(e) => E(e.target.checked)}
						/>{" "}
						Incluir {data.groups.length} grupos, {data.identities.length}{" "}
						identidades y {data.snippets.length} snippets además de las
						referencias necesarias
					</label>
					<label>
						<input
							type="checkbox"
							checked={settings}
							onChange={(e) => T(e.target.checked)}
						/>{" "}
						Reemplazar preferencias
					</label>
				</>
			)}
			{data.hosts.map((h) => (
				<label key={h.id}>
					<input
						type="checkbox"
						checked={selected.includes(h.id)}
						onChange={(e) =>
							S(
								e.target.checked
									? [...selected, h.id]
									: selected.filter((x) => x !== h.id),
							)
						}
					/>{" "}
					{h.name} · {h.user}@{h.address}:{h.port}{" "}
					{view && duplicate(h) && " · duplicado"}
				</label>
			))}
			<div className="row">
				{view && (
					<button
						type="button"
						disabled={busy}
						onClick={() => run(operate("cancel"))}
					>
						Cancelar
					</button>
				)}
				<button
					type="button"
					className="primary"
					disabled={busy}
					onClick={() => run(operate(view ? "restore" : "export"))}
				>
					{busy
						? "Procesando…"
						: view
							? "Confirmar importación"
							: "Exportar selección"}
				</button>
			</div>
		</div>
	);
}
