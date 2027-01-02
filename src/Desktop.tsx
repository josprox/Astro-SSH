import { getCurrentWindow } from "@tauri-apps/api/window";
import {
	X,
	Minus,
	Square,
	PanelLeft,
	FolderOpen,
	TerminalSquare,
	Unplug,
	ArrowLeftRight,
	Plus,
	Layers,
	Database,
	Cloud,
	Server,
	Monitor,
	Sun,
	Moon,
} from "lucide-react";
import logo from "../logo.svg";
import { run, tabName, type Host, type Tab } from "./model";

function revealTab(tab: HTMLElement | null) {
	tab?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

export function WindowBar({
	dropTarget,
	tabs,
	active,
	page,
	theme,
	setTheme,
	go,
	select,
	close,
	toggle,
	create,
}: {
	dropTarget?: string;
	tabs: Tab[];
	active: string;
	page: string;
	theme: string;
	setTheme: (next: "light" | "dark" | "system") => void;
	go: (p: string) => void;
	select: (id: string) => void;
	close: (t: Tab) => void;
	toggle: () => void;
	create: () => void;
}) {
	const files = page === "SFTP",
		terminal = page === "Terminal";
	const connections = !files && !terminal && page !== "Túneles";
	return (
		<div className="windowbar">
			<button type="button" title="Panel lateral" onClick={toggle}>
				<PanelLeft />
			</button>
			<div className="wordmark" data-tauri-drag-region>
				<img src={logo} alt="" />
				AstroSSH
			</div>
			<div className="windowtabs">
				<button
					type="button"
					ref={connections ? revealTab : undefined}
					className={connections ? "current" : ""}
					onClick={() => go("Servidores")}
				>
					<Layers />
					Conexiones
				</button>
				<button
					type="button"
					ref={files && !tabs.some(t => t.id === active && t.kind === "SFTP") ? revealTab : undefined}
					className={files ? "current" : ""}
					onClick={() => go("SFTP")}
				>
					<FolderOpen />
					SFTP
				</button>
				{tabs.map((t) => {
					const kind = t.kind ?? "Terminal";
					const isSftp = kind === "SFTP";
					const isCurrent =
						t.id === active && kind === page;
					return (
						<div
							className={
								"sessiontab " +
								(t.closed ? "ended " : "") +
								(isCurrent ? "current" : "")
							}
							key={t.id}
							ref={isCurrent ? revealTab : undefined}
							data-session={t.id}
							data-drop={dropTarget === t.id}
						>
							<button
								type="button"
								title={
									((t.destination?.label ?? kind) + " · ") +
									t.h.user +
									"@" +
									t.h.address
								}
								onClick={() => {
									select(t.id);
									go(kind);
								}}
							>
								{t.closed ? (
									<Unplug />
								) : kind === "Túneles" ? (
									<ArrowLeftRight />
								) : isSftp ? (
									<FolderOpen />
								) : (
									<TerminalSquare />
								)}
								<span className="truncate">{tabName(t)}</span>
							</button>
							<button
								type="button"
								title="Cerrar sesión"
								onClick={() => close(t)}
							>
								<X />
							</button>
						</div>
					);
				})}
			</div>
			<button type="button" title="Nueva conexión · Ctrl+N" onClick={create}>
				<Plus />
			</button>
			<div className="dragspace" data-tauri-drag-region />
			<fieldset
				className="themeswitch"
				style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
				aria-label="Tema de la aplicación"
			>
				{(
					[
						["light", Sun, "Tema claro"],
						["dark", Moon, "Tema oscuro"],
						["system", Monitor, "Tema automático"],
					] as const
				).map(([value, Icon, label]) => (
					<button
						key={value}
						type="button"
						title={label}
						aria-label={label}
						aria-pressed={theme === value}
						onClick={() => setTheme(value)}
					>
						<Icon />
					</button>
				))}
			</fieldset>
			<div className="winbuttons">
				<button
					type="button"
					title="Minimizar"
					onClick={() => run(getCurrentWindow().minimize())}
				>
					<Minus />
				</button>
				<button
					type="button"
					title="Maximizar o restaurar"
					onClick={() => run(getCurrentWindow().toggleMaximize())}
				>
					<Square />
				</button>
				<button
					type="button"
					title="Cerrar AstroSSH"
					onClick={() => run(getCurrentWindow().close())}
				>
					<X />
				</button>
			</div>
		</div>
	);
}

export function ServerMark({ host }: { host: Host }) {
	const names: Record<string, string> = {
		Ubuntu: "#df633b",
		Debian: "#c33f72",
		Windows: "#337dd6",
		Fedora: "#427ebd",
		CentOS: "#8759b7",
		"Arch Linux": "#228cca",
		Linux: "#b78a2b",
		macOS: "#697c9a",
		"Rocky Linux": "#2c9985",
	};
	const Icon =
		host.icon === "cloud"
			? Cloud
			: host.icon === "database"
				? Database
				: host.os === "Windows" || host.os === "macOS"
					? Monitor
					: Server;
	return (
		<span
			className="servermark"
			style={{ background: names[host.os] || host.color }}
			title={host.os || "SSH"}
		>
			{host.os &&
			host.icon === "server" &&
			!["Windows", "macOS"].includes(host.os) ? (
				<span>{host.os.slice(0, 2)}</span>
			) : (
				<Icon />
			)}
		</span>
	);
}
export function EmptyGraphic() {
	return (
		<svg
			aria-hidden="true"
			className="network"
			viewBox="0 0 280 146"
			fill="none"
		>
			<defs>
				<pattern id="mesh" width="14" height="14" patternUnits="userSpaceOnUse">
					<circle cx="7" cy="7" r=".9" fill="currentColor" opacity=".32" />
				</pattern>
				<radialGradient id="fade">
					<stop stopColor="white" />
					<stop offset="1" stopColor="white" stopOpacity="0" />
				</radialGradient>
				<mask id="ellipse">
					<ellipse cx="140" cy="73" rx="145" ry="75" fill="url(#fade)" />
				</mask>
				<linearGradient id="face" x1="0" x2="1" y1="0" y2="1">
					<stop stopColor="#4e627f" />
					<stop offset="1" stopColor="#293954" />
				</linearGradient>
			</defs>
			<path fill="url(#mesh)" mask="url(#ellipse)" d="M0 0h280v146H0z" />
			<g stroke="currentColor" strokeLinejoin="round">
				<path
					opacity=".46"
					d="M20 85h39l24 14h38M179 62h33l18-11h29"
					strokeDasharray="4 4"
				/>
				<circle cx="30" cy="85" r="3" />
				<circle cx="245" cy="51" r="3" />
				{[48, 24, 0].map((y) => (
					<g transform={"translate(0 " + y + ")"} key={y}>
						<path
							d="M87 39l45-23 56 24v16l-45 24-56-25z"
							fill="url(#face)"
							stroke="#7990b3"
						/>
						<path d="M87 39l56 24 45-23M143 63v17" stroke="#93a9cd" />
						<path d="M144 64l43-22v13l-43 23z" fill="#1e2c43" stroke="none" />
						<path
							d="M96 51l16 7"
							stroke="#8df8dc"
							strokeWidth="3"
							strokeLinecap="round"
						/>
						<circle cx="133" cy="67" r="1.5" fill="#8df8dc" />
					</g>
				))}
				<rect
					x="158"
					y="70"
					width="54"
					height="42"
					rx="8"
					fill="#11262e"
					stroke="#64dfbf"
					strokeWidth="1.6"
				/>
				<path
					d="M171 84l8 7-8 7m13 0h12"
					stroke="#76e3ca"
					strokeWidth="3"
					strokeLinecap="round"
				/>
			</g>
		</svg>
	);
}
export function quickTarget(value: string) {
	const m =
		/^(?:ssh\s+)?([\w.-]+)@([\w.-]+|\[[a-fA-F0-9:]+\])(?::(\d+))?$/.exec(
			value.trim(),
		);
	if (!m) return;
	const port = Number(m[3] ?? 22);
	if (port < 1 || port > 65535) return;
	return { user: m[1], address: m[2].replace(/[\[\]]/g, ""), port };
}
