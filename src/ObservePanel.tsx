import { useEffect, useState } from "react";
import {
	Pause,
	Play,
	RefreshCw,
	Search,
	Box,
	Server,
	ShieldCheck,
	ArrowDownLeft,
	ArrowUpRight,
	SquareTerminal,
} from "lucide-react";
import { invoke } from "./runtime";
import { bytes, type Destination } from "./model";
import {
	available,
	inventory,
	multiplexers,
	rates,
	sample,
	type Sample,
} from "./observe";

export function useQuery<T>(
	id: string,
	query: "metrics" | "containers" | "containerssudo" | "multiplexers",
	parse: (text: string) => T,
	suspended = false,
) {
	const [paused, pause] = useState(false);
	const [hidden, hide] = useState(document.hidden);
	const [revision, refresh] = useState(0);
	const [error, fail] = useState("");
	const [data, update] = useState<{ value: T; previous?: T; at: Date }>();
	const [pending, wait] = useState(false);
	const seconds = query === "metrics" ? 3 : query === "multiplexers" ? 10 : 20;
	useEffect(() => {
		const onChange = () => hide(document.hidden);
		document.addEventListener("visibilitychange", onChange);
		return () => document.removeEventListener("visibilitychange", onChange);
	}, []);
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision restarts polling when the user requests a refresh.
	useEffect(() => {
		if (hidden || paused || suspended) return;
		let done = false,
			timer: ReturnType<typeof setTimeout>;
		let last: T | undefined;
		async function poll() {
			wait(true);
			let delay = seconds;
			try {
				const output = await invoke<string>("observe", { id, query });
				if (done) return;
				const value = parse(output);
				update({ value, previous: last, at: new Date() });
				last = value;
				fail("");
			} catch (e) {
				if (done) return;
				last = undefined;
				fail(String(e));
				delay = 60;
			} finally {
				if (!done) {
					wait(false);
					timer = setTimeout(poll, delay * 1000);
				}
			}
		}
		void poll();
		return () => {
			done = true;
			clearTimeout(timer);
		};
	}, [id, query, parse, seconds, hidden, paused, revision, suspended]);
	const controls = (
		<>
			<div className="sessionrow queryTools">
				<small className="grow">
					{paused
						? "En pausa"
						: error
							? "Reintento en 60 s"
							: "Cada " + seconds + " s"}
					{data && " · " + data.at.toLocaleTimeString()}
				</small>
				<button
					type="button"
					title={paused ? "Reanudar" : "Pausar"}
					onClick={() => pause(!paused)}
				>
					{paused ? <Play /> : <Pause />}
				</button>
				<button
					type="button"
					title="Actualizar ahora"
					disabled={pending && !paused}
					onClick={() => {
						pause(false);
						refresh((n) => n + 1);
					}}
				>
					<RefreshCw />
				</button>
			</div>
			{error ? (
				<small role="alert">{error}</small>
			) : (
				!data && !paused && <small>Consultando…</small>
			)}
		</>
	);
	return { controls, data: error ? undefined : data, pause, paused, error };
}

function Meter({
	name,
	value,
	detail,
}: {
	name: string;
	value?: number;
	detail?: string;
}) {
	return (
		<div className="resourceMeter" data-resource={name}>
			<div className="sessionrow">
				<b className="grow">{name}</b>
				<span>{value === undefined ? "—" : value.toFixed(1) + " %"}</span>
			</div>
			<progress aria-label={name} max="100" value={value ?? 0} />
			{detail && <small>{detail}</small>}
		</div>
	);
}

function Metrics({ now, prev }: { now: Sample; prev?: Sample }) {
	const { cpu, rx, tx } = rates(now, prev);
	const usage = (used: number, total: number) =>
		total >= 1048576
			? (used / 1048576).toFixed(1) +
				" de " +
				(total / 1048576).toFixed(1) +
				" GiB"
			: bytes(used * 1024) + " de " + bytes(total * 1024);
	const speed = (n?: number) =>
		n === undefined ? "—" : bytes(Math.round(n)) + "/s";
	return (
		<div className="metricsGrid">
			<Meter name="CPU" value={cpu} />
			<Meter
				name="Memoria"
				value={(100 * now.used) / now.total}
				detail={usage(now.used, now.total)}
			/>
			{now.disk && (
				<Meter
					name="Disco /"
					value={(100 * now.disk[1]) / now.disk[0]}
					detail={usage(now.disk[1], now.disk[0])}
				/>
			)}
			<div className="networkStats">
				<span>
					<small>
						<ArrowDownLeft />
						Entrada
					</small>
					{speed(rx)}
				</span>
				<span>
					<small>
						<ArrowUpRight />
						Salida
					</small>
					{speed(tx)}
				</span>
			</div>
			{!prev && (
				<small>
					La siguiente muestra dará el uso de CPU y la velocidad de red.
				</small>
			)}
		</div>
	);
}
export function MonitorPanel({ id }: { id: string }) {
	const { controls, data } = useQuery(id, "metrics", sample);
	return (
		<>
			<strong>Recursos del servidor</strong>
			{controls}
			{data && <Metrics now={data.value} prev={data.previous} />}
		</>
	);
}
type InventoryProps = { id: string; open: (destination: Destination) => void };

export function Sessions({ id, open }: InventoryProps) {
	const { controls, data } = useQuery(id, "multiplexers", multiplexers);
	return (
		<>
			{controls}
			<small>
				Retoma una sesión del usuario conectado. Los demás clientes seguirán
				conectados.
			</small>
			{data?.value.map(({ kind, status, items }) => (
				<div className="containerGroup" key={kind}>
					<strong>
						{kind} · {items.length}
					</strong>
					{status && <small>{status}</small>}
					{items.map((item) => (
						<div className="datum" key={item.id}>
							<b>{item.name}</b>
							<small>
								{item.state} · {item.id}
							</small>
							<button
								type="button"
								onClick={() =>
									open({
										engine: kind,
										id: item.id,
										label: kind + " · " + item.name,
									})
								}
							>
								Retomar sesión
							</button>
						</div>
					))}
				</div>
			))}
		</>
	);
}

export function Containers({
	id,
	open,
	sudo = false,
	changeSudo,
}: InventoryProps & { sudo?: boolean; changeSudo?: (value: boolean) => void }) {
	const { controls, data, pause, paused } = useQuery(
		id,
		sudo ? "containerssudo" : "containers",
		inventory,
	);
	const [filter, filterBy] = useState("");
	const [once, setOnce] = useState<ReturnType<typeof inventory>>();
	const [waiting, setWaiting] = useState(false);
	const [problem, setProblem] = useState("");
	useEffect(() => {
		if (!paused) setOnce(undefined);
	}, [paused]);
	const groups = paused && once ? once : data?.value;
	const query = filter.trim().toLowerCase();
	const visible = groups
		?.map((group) => ({
			...group,
			items: group.items.filter((item) =>
				[item.id, item.name, item.image, item.state, group.engine].some(
					(field) => field.toLowerCase().includes(query),
				),
			),
		}))
		.filter((group) => !query || group.items.length);
	async function authenticate(password: string) {
		pause(true);
		setWaiting(true);
		setProblem("");
		try {
			const result = inventory(
				await invoke<string>("observe", {
					id,
					query: "containerssudo",
					password,
				}),
			);
			setOnce(result);
			if (result[0].passwordRequired)
				setProblem("No se pudo autenticar con sudo.");
		} catch (e) {
			setProblem(String(e));
		} finally {
			setWaiting(false);
		}
	}
	return (
		<>
			{controls}
			<label className="containerSearch">
				<Search />
				<input
					type="search"
					placeholder="Buscar nombre, imagen o ID"
					value={filter}
					onChange={(e) => filterBy(e.target.value)}
				/>
			</label>
			{!visible?.length && groups && <small>Sin coincidencias</small>}
			{visible?.map(
				({ kind, engine, status, items, known, passwordRequired, denied }) => (
					<div className="containerGroup" key={kind}>
						<div className="sessionrow engineHead">
							{kind === "qm" || kind === "pct" ? <Server /> : <Box />}
							<strong className="grow">{engine}</strong>
							{known && <span>{items.length}</span>}
							{!known && status === "No instalado" && <small>{status}</small>}
						</div>
						{status && status !== "No instalado" && (
							<small className={known ? "" : "queryWarning"}>{status}</small>
						)}
						{kind === "docker" && changeSudo && status !== "No instalado" && (
							<>
								{denied && !sudo && (
									<small>
										El panel consulta Docker con el usuario SSH. El cambio a
										root en la terminal no se comparte.
									</small>
								)}
								<button
									type="button"
									className="sudoChoice"
									aria-pressed={sudo}
									onClick={() => changeSudo(!sudo)}
								>
									<ShieldCheck />
									{sudo
										? "sudo activo · Volver al usuario SSH"
										: "Usar sudo para Docker"}
								</button>
								{sudo && passwordRequired && (
									<form
										className="dockerAuth"
										onSubmit={(e) => {
											e.preventDefault();
											const input = e.currentTarget.elements.namedItem(
												"secret",
											) as HTMLInputElement;
											const password = input.value;
											input.value = "";
											void authenticate(password);
										}}
									>
										<small>
											Consulta única en este servidor. La contraseña no se
											guarda y la actualización automática quedará en pausa.
										</small>
										<input
											type="password"
											name="secret"
											placeholder="Contraseña de sudo"
											autoComplete="off"
											required
											disabled={waiting}
										/>
										<button type="submit" disabled={waiting}>
											Consultar una vez
										</button>
										{problem && <small role="alert">{problem}</small>}
									</form>
								)}
							</>
						)}
						{items.map((item) => {
							const active = available(kind, item.id, item.state);
							return (
								<div key={item.id} className="guestRow">
									<div className="sessionrow">
										<i data-active={active} />
										<b className="truncate" title={item.name}>
											{item.name}
										</b>
									</div>
									{item.image && (
										<small className="truncate" title={item.image}>
											{item.image}
										</small>
									)}
									<small>
										{item.id} · {item.state}
									</small>
									{active && (
										<>
											{kind === "qm" && (
												<small>
													Requiere un puerto serie configurado en la VM.
												</small>
											)}
											<button
												type="button"
												onClick={() =>
													open({
														engine: kind,
														id: item.id,
														label: engine + " · " + item.name,
														...(kind === "docker" && sudo
															? { sudo: true }
															: {}),
													})
												}
											>
												<SquareTerminal />
												{kind === "qm"
													? "Abrir consola serie"
													: "Abrir terminal"}
											</button>
										</>
									)}
								</div>
							);
						})}
					</div>
				),
			)}
		</>
	);
}
