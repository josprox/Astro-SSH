import { useCallback, useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "./runtime";
import { Download, X } from "lucide-react";
import "./updates.css";

type Status = {
	current: string;
	latest: string;
	available: boolean;
	important: boolean;
	url: string;
	installer: "msi" | "exe" | null;
};

export function useUpdates(busy: boolean) {
	const [info, setInfo] = useState<Status>();
	const [message, setMessage] = useState("");
	const [checking, setChecking] = useState(false);
	const [installing, setInstalling] = useState(false);
	const [visible, show] = useState(false);
	const [auto, setAuto] = useState(
		() => localStorage.getItem("astro.autoInstall") === "yes",
	);
	const active = useRef(false);
	const native = isTauri();
	const store = import.meta.env.VITE_ASTROSSH_MSIX === "1";

	const install = useCallback(
		async (update: Status) => {
			if (active.current || busy || !update.installer) return;
			active.current = true;
			setInstalling(true);
			setMessage("Descargando y verificando la actualización…");
			try {
				await invoke("install_update", { version: update.latest });
			} catch (error) {
				setMessage("No se pudo instalar. " + String(error));
			} finally {
				active.current = false;
				setInstalling(false);
			}
		},
		[busy],
	);

	async function check(force: boolean) {
		if (active.current) return;
		active.current = true;
		setChecking(true);
		setMessage("");
		try {
			const result = await invoke<Status | null>("check_updates", { force });
			if (!result) return;
			setInfo(result);
			show(!force && result.available);
			if (force && !result.available)
				setMessage("Sin actualizaciones para esta plataforma.");
		} catch {
			if (force)
				setMessage("No se pudo consultar Astriom. Inténtalo más tarde.");
		} finally {
			active.current = false;
			setChecking(false);
		}
	}

	// Only automatic startup checks may schedule an installation.
	const startup = useRef(check);
	useEffect(() => {
		if (native) void startup.current(false);
	}, [native]);

	const [scheduled, schedule] = useState(() => auto);
	const pending = scheduled && visible && info?.installer && !busy;
	useEffect(() => {
		if (!pending || !info) return;
		const timer = setTimeout(() => {
			schedule(false);
			void install(info);
		}, 30000);
		return () => clearTimeout(timer);
	}, [pending, info, install]);

	const actions = info?.available && (
		<>
			<strong>
				AstroSSH {info.latest} disponible{info.important ? " · Importante" : ""}
			</strong>
			{info.installer && (
				<>
					<small>
						{busy
							? "Cierra las pestañas antes de instalar."
							: pending
								? "Se instalará en 30 segundos. Pulsa Más tarde para cancelar."
								: "Al instalar se cerrará AstroSSH."}
					</small>
					<button
						type="button"
						disabled={busy || checking || installing}
						onClick={() => {
							schedule(false);
							void install(info);
						}}
					>
						<Download size={15} /> Actualizar ahora
					</button>
				</>
			)}
			<button
				type="button"
				onClick={() => {
					schedule(false);
					void invoke("open_download", { version: info.latest }).catch(() =>
						setMessage(info.url),
					);
				}}
			>
				{store
					? "Abrir Microsoft Store"
					: info.installer
						? "Descarga manual"
						: info.url.endsWith(".apk")
							? "Descargar APK"
							: "Ver descargas"}
			</button>
		</>
	);

	return {
		toast: native && visible && info?.available && (
			<aside
				className="astroUpdateToast panel stack"
				aria-label="Actualización disponible"
			>
				{actions}
				{message && <small role="status">{message}</small>}
				<button type="button" disabled={installing} onClick={() => show(false)}>
					<X size={14} /> Más tarde
				</button>
			</aside>
		),
		panel: native && (
			<div className="panel stack" style={{ marginTop: 14 }}>
				<h2>Actualizaciones{info && " · " + info.current}</h2>
				<p>
					AstroSSH consulta Astriom al iniciar y reutiliza el resultado durante
					seis horas.
				</p>
				{info?.installer && (
					<label className="row">
						<input
							type="checkbox"
							checked={auto}
							onChange={(e) => {
								localStorage.setItem(
									"astro.autoInstall",
									e.target.checked ? "yes" : "no",
								);
								setAuto(e.target.checked);
								schedule(false);
							}}
						/>
						Instalar automáticamente al iniciar sin conexiones activas (a partir
						del próximo inicio)
					</label>
				)}
				{store ? (
					<button
						type="button"
						onClick={() =>
							void invoke("open_download", { version: "" }).catch(() =>
								setMessage("Abre Biblioteca en Microsoft Store."),
							)
						}
					>
						Actualizaciones de Microsoft Store
					</button>
				) : (
					<button
						type="button"
						disabled={checking || installing}
						onClick={() => void check(true)}
					>
						{checking ? "Consultando…" : "Buscar actualizaciones"}
					</button>
				)}
				{actions}
				{message && <small role="status">{message}</small>}
			</div>
		),
	};
}
