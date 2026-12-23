import { mobile } from "./runtime";
import { decide } from "./Dialogs";
import { useEffect, useState, useRef } from "react";
import { invoke } from "./runtime";
import {
	ArrowRight,
	Check,
	Copy,
	FileKey2,
	KeyRound,
	LockKeyhole,
	ShieldCheck,
	Upload,
	Server,
	Plus,
	Eye,
	EyeOff,
	Link2,
	Unlink,
	Trash2,
	PenLine,
} from "lucide-react";
import { type Host, type Identity, match, run } from "./model";
import { Modal } from "./Forms";

export type Picked = {
	name: string;
	format: string;
	locked: boolean;
	token: string;
};
export type Mode = "save" | "import" | "generate";
export type Launch = (action: Mode, item?: Identity) => void;
const suggested = (file: Picked) => file.name.replace(/\.(pem|ppk|key)$/i, "");
export function IdentityForm({
	item,
	done,
	initial = "save",
	picked,
	hosts = [],
}: {
	item: Identity;
	done: (key: string) => Promise<void>;
	initial?: Mode;
	picked?: Picked;
	hosts?: Host[];
}) {
	const [name, N] = useState(item.name || (picked ? suggested(picked) : "")),
		[action, A] = useState(initial),
		[password, P] = useState(""),
		[busy, B] = useState(false),
		[error, E] = useState(""),
		[file, F] = useState(picked),
		[show, Show] = useState(false),
		[host, H] = useState("");
	const active = useRef(true);
	useEffect(() => {
		active.current = true;
		return () => {
			active.current = false;
		};
	}, []);
	useEffect(
		() => () => {
			if (file) run(invoke("discard_key", { token: file.token }));
		},
		[file],
	);
	async function pick() {
		E("");
		B(true);
		try {
			const next = await invoke<Picked | null>("pick_key");
			if (!next) return;
			if (!active.current) {
				run(invoke("discard_key", { token: next.token }));
				return;
			}
			if (!name || (file && name === suggested(file))) N(suggested(next));
			F(next);
			P("");
		} catch (e) {
			E(String(e));
		} finally {
			B(false);
		}
	}
	const linked = hosts.find((h) => h.id === host);
	const used = hosts.filter((h) => h.identity === item.id && item.id);
	const key = item.kind === "key" || action !== "save";
	const importing = action === "import";
	const needsPass = importing ? !!file?.locked : action === "save" && !item.id;
	async function save() {
		if (busy) return;
		if (
			linked?.identity &&
			linked.identity !== item.id &&
			!(await decide(
				"Actualizar identidad",
				"¿Cambiar la identidad de " +
					linked.name +
					"? La anterior seguirá disponible.",
				"Cambiar",
			))
		)
			return;
		if (
			item.id &&
			used.length &&
			(password || action !== "save") &&
			!(await decide(
				"Actualizar identidad",
				"¿Actualizar el acceso de " + used.map((h) => h.name).join(", ") + "?",
				"Actualizar",
			))
		)
			return;
		B(true);
		E("");
		try {
			const result = await invoke<string>("identity", {
				item: { ...item, name: name.trim() },
				action,
				password,
				...(importing && file ? { token: file.token } : {}),
				...(host ? { host } : {}),
			});
			P("");
			await done(result);
		} catch (e) {
			E(String(e));
		} finally {
			B(false);
		}
	}
	return (
		<form
			className="stack credentialForm"
			onSubmit={(e) => {
				e.preventDefault();
				run(save());
			}}
		>
			{item.id && item.kind === "key" && (
				<label>
					Operación
					<select
						value={action}
						onChange={(e) => {
							A(e.target.value as Mode);
							P("");
							E("");
						}}
					>
						<option value="save">Conservar clave y editar nombre</option>
						<option value="import">Reemplazar desde archivo</option>
						<option value="generate">Reemplazar por una nueva Ed25519</option>
					</select>
				</label>
			)}
			{importing && (
				<button
					type="button"
					disabled={busy}
					className="picked"
					onClick={() => run(pick())}
				>
					<FileKey2 />
					<span className="grow truncate">
						{file?.name || "Elegir archivo privado"}
						<small>
							{file
								? file.format + (file.locked ? " · Cifrada" : "")
								: "PuTTY, OpenSSH o PEM"}
						</small>
					</span>
					{file ? "Cambiar" : "Examinar"}
				</button>
			)}
			{action === "generate" && (
				<p>
					Se generará un par Ed25519. Después podrás copiar la clave pública
					para instalarla en el servidor.
				</p>
			)}
			<label>
				Nombre
				<input
					required
					maxLength={120}
					placeholder={
						key ? "Ej. Acceso a producción" : "Ej. Administrador VPS"
					}
					value={name}
					onChange={(e) => N(e.target.value)}
				/>
			</label>
			{!(key && action === "save") && (
				<div className="secretfield">
					<label>
						{key
							? needsPass
								? "Frase de acceso del archivo"
								: "Frase de acceso (opcional)"
							: item.id
								? "Nueva contraseña (vacío conserva la actual)"
								: "Contraseña"}
						<input
							required={needsPass}
							type={show ? "text" : "password"}
							autoComplete="new-password"
							value={password}
							onChange={(e) => P(e.target.value)}
						/>
					</label>
					<button
						type="button"
						title={show ? "Ocultar" : "Mostrar"}
						onClick={() => Show(!show)}
					>
						{show ? <EyeOff /> : <Eye />}
					</button>
				</div>
			)}
			{hosts.length > 0 && (
				<label>
					Usar en servidor
					<select value={host} onChange={(e) => H(e.target.value)}>
						<option value="">Sin cambiar asignaciones</option>
						{hosts.map((h) => (
							<option key={h.id} value={h.id}>
								{h.name} · {h.user}@{h.address}
							</option>
						))}
					</select>
				</label>
			)}
			{used.length > 0 && (
				<small>En uso por {used.map((h) => h.name).join(", ")}</small>
			)}
			<small className="row">
				<ShieldCheck />
				Protección local con el llavero del sistema.
			</small>
			{error && (
				<div className="formError" role="alert">
					{error}
				</div>
			)}
			<button
				type="submit"
				className="primary"
				disabled={busy || !name.trim() || (importing && !file)}
			>
				{busy
					? "Procesando…"
					: importing
						? "Importar clave"
						: action === "generate"
							? "Generar clave"
							: "Guardar identidad"}
			</button>
		</form>
	);
}

export function PublicKey({
	value,
	close,
}: {
	value: string;
	close: () => void;
}) {
	const [copied, C] = useState(false);
	return (
		<Modal title="Clave pública SSH" close={close}>
			<div className="stack">
				<p>
					Para autorizar el acceso, añade esta línea al archivo authorized_keys
					del usuario remoto.
				</p>
				<textarea
					readOnly
					rows={5}
					value={value}
					onFocus={(e) => e.target.select()}
				/>
				<button
					type="button"
					className="primary"
					onClick={() =>
						run(navigator.clipboard.writeText(value).then(() => C(true)))
					}
				>
					{copied ? <Check /> : <Copy />}
					{copied ? "Copiada" : "Copiar clave pública"}
				</button>
			</div>
		</Modal>
	);
}

export function Vault({
	keys,
	identities,
	hosts,
	query,
	launch,
	refresh,
	view,
	assign,
	busy,
}: {
	keys: boolean;
	identities: Identity[];
	hosts: Host[];
	query: string;
	launch: Launch;
	refresh: () => Promise<unknown>;
	view: (s: string) => void;
	assign: (h: Host, i: string) => Promise<void>;
	busy: boolean;
}) {
	const [filter, Q] = useState(""),
		[link, L] = useState<Identity>();
	const items = identities.filter(
		(i) =>
			(!keys || i.kind === "key") &&
			match(
				query || filter,
				i.name,
				...hosts.filter((h) => h.identity === i.id).map((h) => h.name),
			),
	);
	async function act(i: Identity, action: string) {
		const res = await invoke<string>("identity", {
			action,
			item: i,
			password: "",
		});
		if (action === "public") view(res);
		else await refresh();
	}
	return (
		<div className="vault">
			<div className="sectionLead">
				<div>
					<h2>
						{keys ? "Claves SSH" : "Identidades"}
						<span>{items.length}</span>
					</h2>
					<p>
						{keys
							? "Importa una clave existente o genera una nueva para acceder a tus servidores."
							: "Guarda el acceso una vez y reutilízalo en varios servidores."}
					</p>
				</div>
				<div className="row wrap">
					{!keys && (
						<button type="button" onClick={() => launch("save")}>
							<LockKeyhole />
							Nueva contraseña
						</button>
					)}
					{keys && (
						<button type="button" onClick={() => launch("generate")}>
							<Plus />
							Generar clave
						</button>
					)}
					<button
						type="button"
						disabled={busy}
						className="primary"
						onClick={() => launch("import")}
					>
						<Upload />
						{busy ? "Eligiendo…" : "Importar archivo"}
					</button>
				</div>
			</div>
			{!query && identities.some((i) => !keys || i.kind === "key") && (
				<input
					className="filterKeys"
					placeholder="Filtrar por nombre o servidor"
					value={filter}
					onChange={(e) => Q(e.target.value)}
				/>
			)}
			{!items.length &&
				(query || filter ? (
					<p>Sin coincidencias.</p>
				) : (
					<div className="keyChoices">
						<button
							type="button"
							disabled={busy}
							onClick={() => launch("import")}
						>
							<span className="glyph">
								<FileKey2 />
							</span>
							<b>Ya tengo una clave</b>
							<p>
								Selecciona tu archivo privado. Si está protegido, podrás
								introducir la frase de acceso.
							</p>
							<small>PuTTY .ppk · OpenSSH · PEM</small>
							<strong>
								Elegir archivo <ArrowRight />
							</strong>
						</button>
						<button
							type="button"
							onClick={() => launch(keys ? "generate" : "save")}
						>
							<span className="glyph violet">
								{keys ? <KeyRound /> : <LockKeyhole />}
							</span>
							<b>{keys ? "Necesito una clave nueva" : "Uso una contraseña"}</b>
							<p>
								{keys
									? "Crea un par de claves Ed25519 y copia la parte pública para tu servidor."
									: "Guarda una contraseña local y asígnala al servidor que elijas."}
							</p>
							<small>{keys ? "Ed25519 · SSH" : "Contraseña · SSH"}</small>
							<strong>
								{keys ? "Generar par" : "Crear identidad"} <ArrowRight />
							</strong>
						</button>
					</div>
				))}
			<div className="keyList">
				{items.map((i) => {
					const used = hosts.filter((h) => h.identity === i.id);
					return (
						<div className="keyRow" key={i.id}>
							<span className="glyph">
								{i.kind === "key" ? <KeyRound /> : <LockKeyhole />}
							</span>
							<div className="grow truncate">
								<b>{i.name}</b>
								<p className="truncate">
									{i.kind === "key" ? "Clave SSH" : "Contraseña"} ·{" "}
									{used.map((h) => h.name).join(", ") || "Sin asignar"}
								</p>
							</div>
							<button type="button" onClick={() => L(i)}>
								<Link2 />
								Asignar
							</button>
							{i.kind === "key" && (
								<button type="button" onClick={() => run(act(i, "public"))}>
									Clave pública
								</button>
							)}
							<button
								type="button"
								title="Editar"
								onClick={() => launch("save", i)}
							>
								<PenLine />
							</button>
							<button
								type="button"
								title="Duplicar"
								onClick={() =>
									run(act({ ...i, name: i.name + " (copia)" }, "duplicate"))
								}
							>
								<Copy />
							</button>
							<button
								type="button"
								title={
									used.length ? "Desvincula primero los servidores" : "Eliminar"
								}
								disabled={!!used.length}
								onClick={async () => {
									if (
										await decide(
											"Eliminar del llavero",
											i.name,
											"Eliminar",
											"danger",
										)
									)
										run(act(i, "delete"));
								}}
							>
								<Trash2 />
							</button>
						</div>
					);
				})}
			</div>
			{link && (
				<Modal title={"Asignar · " + link.name} close={() => L(undefined)}>
					<div className="stack">
						{!hosts.length && (
							<p>Crea un servidor y elige esta identidad en Conexión SSH.</p>
						)}
						{hosts.map((h) => {
							const current = h.identity === link.id;
							return (
								<div className="row" key={h.id}>
									<Server />
									<div className="grow truncate">
										{h.name}
										<p>
											{identities.find((i) => i.id === h.identity)?.name ||
												(mobile ? "Sin identidad" : "Agente SSH")}
										</p>
									</div>
									<button
										type="button"
										onClick={async () => {
											if (
												!h.identity ||
												(await decide(
													"Cambiar acceso",
													current
														? (mobile
																? "¿Desvincular la identidad de "
																: "¿Usar el agente SSH del sistema en ") +
																h.name +
																"?"
														: "¿Cambiar la identidad de " + h.name + "?",
													current ? "Desvincular" : "Asignar",
												))
											)
												run(assign(h, current ? "" : link.id));
										}}
									>
										{current ? <Unlink /> : <Link2 />}
										{current ? "Desvincular" : "Asignar"}
									</button>
								</div>
							);
						})}
					</div>
				</Modal>
			)}
		</div>
	);
}
