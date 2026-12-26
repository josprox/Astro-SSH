import { mobile } from "./runtime";
import { inform } from "./Dialogs";
import * as Dialog from "@radix-ui/react-dialog";
import { useState, useEffect, type ReactNode } from "react";
import { ServerMark } from "./Desktop";
import {
	X,
	Plus,
	FileKey2,
	DatabaseBackup,
	Download,
	Upload,
	Lock,
	FileJson,
	FileArchive,
	ShieldCheck,
	Eye,
	EyeOff,
	Server,
	FolderOpen,
	KeyRound,
	Terminal,
	AlertTriangle,
	Info,
	Layers,
	CheckCircle2,
} from "lucide-react";
import { invoke } from "./runtime";
import { run, type Host, type Identity, type Data } from "./model";
import "./backups.css";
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
		[showPass, SP] = useState(false),
		[keys, K] = useState(true),
		[selected, S] = useState(d.hosts.map((h) => h.id)),
		[view, V] = useState<{
			data: Data;
			count: number;
			keysIncluded?: number;
			keysMissing?: number;
			passwordsIncluded?: number;
		}>(),
		[extras, E] = useState(true),
		[settings, T] = useState(false),
		[busy, B] = useState(false);

	useEffect(() => {
		if (!view) {
			S((prev) => {
				const valid = prev.filter((id) => d.hosts.some((h) => h.id === id));
				return valid.length || !d.hosts.length
					? valid
					: d.hosts.map((h) => h.id);
			});
		}
	}, [d.hosts, view]);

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
				P("");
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
				P("");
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
				P("");
				S(d.hosts.map((h) => h.id));
				refresh();
			}
		} finally {
			B(false);
		}
	}
	const duplicate = (h: Host) =>
		d.hosts.some(
			(x) =>
				x.id === h.id ||
				(x.address === h.address && x.port === h.port && x.user === h.user),
		);
	const data = view?.data ?? d;
	const selectedCount = data.hosts.filter((h) => selected.includes(h.id)).length;
	const dupCount = view ? data.hosts.filter(duplicate).length : 0;
	const passLen = Array.from(password).length;
	const passReady = passLen >= 12;

	return (
		<div className="backupsView backupactions">
			<div className="backupsHero">
				<div className="backupsHeroMain">
					<div className="backupsHeroIcon">
						{view ? <ShieldCheck size={22} /> : <DatabaseBackup size={22} />}
					</div>
					<div className="backupsHeroText">
						<h2>{view ? "Revisar importación" : "Copias y restauración"}</h2>
						<p>
							{view
								? "Verifica qué servidores, extras y preferencias deseas agregar antes de confirmar."
								: "Respalda tus servidores y configuraciones o importa una copia desde otro dispositivo."}
						</p>
					</div>
				</div>
				<div className="backupsStats">
					<span className="backupsStatPill">
						<Server size={13} />
						{data.hosts.length}{" "}
						{data.hosts.length === 1 ? "servidor" : "servidores"}
					</span>
					<span className="backupsStatPill">
						<KeyRound size={13} />
						{data.identities.length}{" "}
						{data.identities.length === 1 ? "identidad" : "identidades"}
					</span>
					<span className="backupsStatPill">
						<Layers size={13} />
						{data.groups.length}{" "}
						{data.groups.length === 1 ? "grupo" : "grupos"}
					</span>
					{view ? (
						<span className="backupsStatPill accent">
							<Lock size={13} />
							{view.count} {view.count === 1 ? "secreto" : "secretos"}
						</span>
					) : (
						<span className="backupsStatPill">
							<Terminal size={13} />
							{data.snippets.length}{" "}
							{data.snippets.length === 1 ? "snippet" : "snippets"}
						</span>
					)}
				</div>
			</div>

			{!view ? (
				<div className="backupsGrid">
					<section className="backupsCard">
						<div className="backupsCardHead">
							<div className="backupsCardIcon">
								<Upload size={17} />
							</div>
							<div>
								<h3>Importar configuración</h3>
								<span>Trae servidores desde otro equipo o celular</span>
							</div>
						</div>
						<div className="backupsField">
							<div className="backupsFieldLabel">
								<span>Contraseña de copia cifrada (.FSH)</span>
								{passLen > 0 && (
									<span
										className={`backupsPassHint ${passReady ? "ok" : "warn"}`}
									>
										{passLen} caracteres
									</span>
								)}
							</div>
							<div className="backupsPassWrap">
								<input
									type={showPass ? "text" : "password"}
									autoComplete="off"
									placeholder="Contraseña para importar o exportar FSH"
									value={password}
									onChange={(e) => P(e.target.value)}
								/>
								<button
									type="button"
									className="backupsEyeBtn"
									aria-label={
										showPass ? "Ocultar contraseña" : "Mostrar contraseña"
									}
									onClick={() => SP((v) => !v)}
								>
									{showPass ? <EyeOff size={16} /> : <Eye size={16} />}
								</button>
							</div>
						</div>
						<div className="backupsBtnRow">
							<button
								type="button"
								className="primary"
								disabled={busy}
								onClick={() => run(operate("preview"))}
							>
								<FolderOpen size={15} />
								Abrir copia
							</button>
							<button
								type="button"
								disabled={busy}
								onClick={() => run(operate("openssh"))}
							>
								<Terminal size={15} />
								OpenSSH
							</button>
						</div>
						<div className="backupsNote">
							<Info size={15} />
							<span>
								Acepta archivos <strong>.json</strong>, <strong>.zip</strong>,
								copias cifradas <strong>.fsh</strong> o archivos{" "}
								<strong>config</strong> de OpenSSH.
							</span>
						</div>
					</section>

					<section className="backupsCard">
						<div className="backupsCardHead">
							<div className="backupsCardIcon">
								<Download size={17} />
							</div>
							<div>
								<h3>Exportar copia</h3>
								<span>Elige el formato y qué datos incluir</span>
							</div>
						</div>
						<div className="backupsFormatGrid" role="radiogroup" aria-label="Formato de copia">
							{(
								[
									{
										id: "json",
										label: "JSON",
										sub: "Texto plano",
										Icon: FileJson,
									},
									{
										id: "zip",
										label: "ZIP",
										sub: "Comprimido",
										Icon: FileArchive,
									},
									{
										id: "fsh",
										label: "FSH",
										sub: "Cifrada AES",
										Icon: Lock,
									},
								] as const
							).map(({ id, label, sub, Icon }) => (
								<button
									key={id}
									type="button"
									aria-pressed={format === id}
									className={`backupsFormatBtn${format === id ? " active" : ""}`}
									onClick={() => F(id)}
								>
									<span className="backupsFormatTitle">
										<Icon size={14} />
										{label}
									</span>
									<span className="backupsFormatSub">{sub}</span>
								</button>
							))}
						</div>
						{format === "fsh" ? (
							<>
								<div className="backupsField">
									<div className="backupsFieldHead">
										<label htmlFor="backups-export-pass">
											Contraseña de exportación (.FSH)
										</label>
										<small
											style={{
												color: passReady ? "var(--online)" : "var(--amber)",
											}}
										>
											{password.length} / 12 caracteres
										</small>
									</div>
									<div className="backupsPassWrap">
										<input
											id="backups-export-pass"
											type={showPass ? "text" : "password"}
											autoComplete="new-password"
											placeholder="Mínimo 12 caracteres para cifrar"
											value={password}
											onChange={(e) => P(e.target.value)}
										/>
										<button
											type="button"
											className="backupsEyeBtn"
											aria-label={
												showPass ? "Ocultar contraseña" : "Mostrar contraseña"
											}
											onClick={() => SP((v) => !v)}
										>
											{showPass ? <EyeOff size={16} /> : <Eye size={16} />}
										</button>
									</div>
								</div>
								<div className="backupsNote">
									<ShieldCheck size={15} />
									<span>
										Cifrada con Argon2id + AES-256-GCM.{" "}
										<strong
											style={{
												color: passReady ? "var(--online)" : "var(--amber)",
											}}
										>
											{passReady
												? "Contraseña válida (12+ caracteres)."
												: "Requiere mínimo 12 caracteres."}
										</strong>
									</span>
								</div>
								<label className="backupsToggleCard">
									<input
										type="checkbox"
										checked={keys}
										onChange={(e) => K(e.target.checked)}
									/>
									<span className="backupsToggleText">
										<strong>Incluir también las claves privadas</strong>
										<small>
											Guarda tus llaves SSH cifradas dentro del archivo .fsh
											para migrarlas sin volver a copiarlas.
										</small>
									</span>
								</label>
							</>
						) : (
							<div className="backupsNote warn">
								<AlertTriangle size={15} />
								<span>
									JSON y ZIP omiten el llavero. Revisa los comandos y las notas
									antes de compartir.
								</span>
							</div>
						)}
						<small style={{ color: "var(--soft)", fontSize: "11.5px" }}>
							Incluye grupos, preferencias, snippets y todas las identidades.
							FSH incluye sus contraseñas.
						</small>
					</section>
				</div>
			) : (
				<section className="backupsCard">
					<div className="backupsNote">
						<CheckCircle2 size={15} />
						<span>
							<strong>{view.count} secretos</strong> encontrados · Se crearán
							copias independientes sin sobrescribir tus registros actuales.
							Vuelve a introducir los secretos ausentes antes de conectar.
						</span>
					</div>
					<div className="backupsGrid">
						<label className="backupsToggleCard">
							<input
								type="checkbox"
								checked={extras}
								onChange={(e) => E(e.target.checked)}
							/>
							<span className="backupsToggleText">
								<strong>Incluir datos complementarios</strong>
								<small>
									{data.groups.length} grupos, {data.identities.length}{" "}
									identidades y {data.snippets.length} snippets además de las
									referencias necesarias.
								</small>
							</span>
						</label>
						<label className="backupsToggleCard warn">
							<input
								type="checkbox"
								checked={settings}
								onChange={(e) => T(e.target.checked)}
							/>
							<span className="backupsToggleText">
								<strong>Reemplazar preferencias</strong>
								<small>
									Sustituye la configuración general actual por la de la copia.
								</small>
							</span>
						</label>
					</div>
					{typeof view.keysIncluded === "number" && (
						<p className="backupsHint">
							{view.count} secretos ({view.keysIncluded} claves SSH,{" "}
							{view.passwordsIncluded ?? 0} contraseñas)
							{(view.keysMissing ?? 0) > 0
								? ` · Faltan ${view.keysMissing} clave(s) SSH privadas en esta copia; exporta como FSH con "Incluir también las claves privadas SSH" activo.`
								: "."}
						</p>
					)}
				</section>
			)}

			<section className="backupsCard">
				<div className="backupsServersHead">
					<h3>
						{view ? "Servidores en la copia" : "Servidores a exportar"}{" "}
						<span style={{ color: "var(--soft)", fontWeight: 500 }}>
							({selectedCount} de {data.hosts.length})
						</span>
						{dupCount > 0 && (
							<span className="backupsBadgeDup" style={{ marginLeft: 8 }}>
								{dupCount} {dupCount === 1 ? "ya existente" : "ya existentes"}
							</span>
						)}
					</h3>
					{data.hosts.length > 0 && (
						<div className="backupsQuickActions">
							<button
								type="button"
								onClick={() => S(data.hosts.map((h) => h.id))}
							>
								Todos
							</button>
							<button type="button" onClick={() => S([])}>
								Ninguno
							</button>
						</div>
					)}
				</div>
				{data.hosts.length === 0 ? (
					<div className="backupsEmpty">
						No hay servidores disponibles en esta lista.
					</div>
				) : (
					<div className="backupsServerList">
						{data.hosts.map((h) => {
							const isChecked = selected.includes(h.id);
							const isDup = Boolean(view && duplicate(h));
							return (
								<label
									key={h.id}
									className={`backupsServerRow${isChecked ? " checked" : ""}`}
								>
									<input
										type="checkbox"
										checked={isChecked}
										onChange={(e) =>
											S(
												e.target.checked
													? [...selected, h.id]
													: selected.filter((x) => x !== h.id),
											)
										}
									/>
									<div className="backupsServerMeta">
										<div className="backupsServerName">
											<span>{h.name}</span>
											{isDup && (
												<span className="backupsBadgeDup">duplicado</span>
											)}
										</div>
										<div className="backupsServerAddr">
											{h.user}@{h.address}:{h.port}
										</div>
									</div>
								</label>
							);
						})}
					</div>
				)}
			</section>

			<div className="backupsFooter">
				<span className="backupsFooterSummary">
					{view ? (
						<>
							Se importarán <strong>{selectedCount}</strong>{" "}
							{selectedCount === 1 ? "servidor" : "servidores"}
							{extras ? " con grupos, identidades y snippets" : ""}
							{settings ? " y se reemplazarán preferencias" : ""}.
						</>
					) : (
						<>
							Se exportarán <strong>{selectedCount}</strong>{" "}
							{selectedCount === 1 ? "servidor" : "servidores"} en formato{" "}
							<strong>{format.toUpperCase()}</strong>.
						</>
					)}
				</span>
				<div className="backupsFooterActions">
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
						{busy ? (
							"Procesando…"
						) : view ? (
							<>
								<CheckCircle2 size={15} />
								Confirmar importación
							</>
						) : (
							<>
								<Download size={15} />
								Exportar selección
							</>
						)}
					</button>
				</div>
			</div>
		</div>
	);
}
