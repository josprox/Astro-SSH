import {
	Activity,
	ArrowUpRight,
	Clock3,
	Pause,
	Play,
	Server,
} from "lucide-react";
import { useEffect, useState } from "react";
import { type Tab, tabName, bytes } from "./model";
import { classifyEnv } from "./env";
import { useQuery } from "./ObservePanel";
import { rates, sample } from "./observe";

function Gauge({ title, value }: { title: string; value?: number }) {
	return (
		<div className="fleetGauge">
			<div>
				<span>{title}</span>
				<b>{value === undefined ? "—" : value.toFixed(1) + " %"}</b>
			</div>
			<progress aria-label={title} max={100} value={value ?? 0} />
		</div>
	);
}

function Resources({ id, paused }: { id: string; paused: boolean }) {
	const { data, error } = useQuery(id, "metrics", sample, paused);
	const [points, setPoints] = useState<
		{ cpu?: number; ram: number; time: number }[]
	>([]);
	useEffect(() => {
		if (!data) return;
		const { value, previous, at } = data;
		const time = at.getTime();
		const point = {
			time,
			cpu: rates(value, previous).cpu,
			ram: (100 * value.used) / value.total,
		};
		setPoints((old) => [
			...(previous
				? old.filter((p) => time - p.time < 60000 && p.time < time)
				: []),
			point,
		]);
	}, [data]);
	if (error)
		return (
			<div className="fleetBlank" title={error}>
				Métricas no disponibles
			</div>
		);
	if (!data)
		return (
			<div className="fleetBlank">
				{paused ? "En pausa" : "Consultando recursos…"}
			</div>
		);
	const { cpu, rx, tx } = rates(data.value, data.previous);
	const { used, total, disk } = data.value;
	const series = (key: "cpu" | "ram") =>
		points
			.flatMap((p) => {
				const value = p[key];
				return value === undefined
					? []
					: [300 - (data.at.getTime() - p.time) / 200 + "," + (100 - value)];
			})
			.join(" ");
	const speed = (n?: number) =>
		n === undefined ? "—" : bytes(Math.round(n)) + "/s";
	return (
		<>
			<div className="fleetGauges">
				<Gauge title="CPU" value={cpu} />
				<Gauge title="RAM" value={(100 * used) / total} />
				<Gauge
					title="Disco /"
					value={disk ? (100 * disk[1]) / disk[0] : undefined}
				/>
			</div>
			<div className="fleetTrend">
				<div>
					<span>CPU</span>
					<span>RAM</span>
					<small>Últimos 60 s</small>
				</div>
				<svg
					role="img"
					aria-label="Uso de CPU y memoria durante el último minuto"
					viewBox="0 0 300 100"
					preserveAspectRatio="none"
				>
					<polyline points={series("ram")} vectorEffect="non-scaling-stroke" />
					<polyline points={series("cpu")} vectorEffect="non-scaling-stroke" />
				</svg>
				{points.length < 2 && <small>Esperando la siguiente muestra…</small>}
			</div>
			<div className="fleetNetwork">
				<span>↓ {speed(rx)}</span>
				<span>↑ {speed(tx)}</span>
				<time>
					<Clock3 />
					{data.at.toLocaleTimeString()}
				</time>
			</div>
		</>
	);
}

type Props = {
	tabs: Tab[];
	ready: string[];
	selected: string[];
	busy: boolean;
	select: (ids: string[]) => void;
	visit: (id: string) => void;
};

export function Fleet({ tabs, ready, selected, busy, select, visit }: Props) {
	const [paused, pause] = useState(false);
	const ids = tabs
		.filter((t) => !t.closed && ready.includes(t.id))
		.map((t) => t.id);
	const all = ids.length > 0 && ids.every((id) => selected.includes(id));
	return (
		<>
			<div className="fleetTools">
				<div>
					<Activity />
					<b>
						{ids.length} de {tabs.length} conectadas
					</b>
				</div>
				<span>{paused ? "En pausa" : "Recursos del host · cada 3 s"}</span>
				<button type="button" onClick={() => pause(!paused)}>
					{paused ? <Play /> : <Pause />}
					{paused ? "Reanudar" : "Pausar"}
				</button>
				<button
					type="button"
					disabled={busy || !ids.length}
					onClick={() => select(all ? [] : ids)}
				>
					{all ? "Quitar selección" : "Seleccionar conectadas"}
				</button>
			</div>
			<div className="fleetGrid">
				{tabs.map((t) => {
					const connected = ids.includes(t.id),
						checked = connected && selected.includes(t.id);
					const env = classifyEnv(t.h);
					return (
						<article className="fleetCard" key={t.id} data-selected={checked}>
							<div className="fleetHost">
								<label>
									<input
										type="checkbox"
										disabled={busy || !connected}
										checked={checked}
										aria-label={"Seleccionar " + tabName(t)}
										onChange={() =>
											select(
												checked
													? selected.filter((id) => id !== t.id)
													: [...selected, t.id],
											)
										}
									/>
									<span className="fleetIcon">
										<Server />
									</span>
									<span className="fleetAddress">
										<b title={tabName(t)}>{tabName(t)}</b>
										<small>
											{t.h.user}@{t.h.address}:{t.h.port}
										</small>
									</span>
								</label>
								<button
									type="button"
									title={"Ver terminal de " + tabName(t)}
									onClick={() => visit(t.id)}
								>
									<ArrowUpRight />
								</button>
							</div>
							<div className="fleetState">
								<span data-live={connected}>
									{connected
										? "Conectada"
										: t.closed
											? "Desconectada"
											: "Conectando…"}
								</span>
								{env.kind !== "none" && (
									<strong style={{ color: env.color }}>{env.label}</strong>
								)}
								<small>{t.h.os}</small>
							</div>
							{connected ? (
								<Resources id={t.id} paused={paused} />
							) : (
								<div className="fleetBlank">Sin conexión activa</div>
							)}
						</article>
					);
				})}
			</div>
		</>
	);
}
