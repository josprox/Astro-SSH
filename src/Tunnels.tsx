import { useState, useEffect } from "react";
import { invoke } from "./runtime";
import { listen } from "./runtime";
import { run, report, type Tab } from "./model";
type Rule = {
	id: string;
	kind: string;
	bind: number;
	target: string;
	port: number;
};
export function Tunnels({ tab, tabs }: { tab?: Tab; tabs: Tab[] }) {
	const [rules, R] = useState<Rule[]>([]),
		[kind, K] = useState("local");
	useEffect(() => {
		const sub = listen<string>("tunnel-error", (e) => report(e.payload));
		return () => {
			sub.then((f) => f()).catch(report);
		};
	}, []);
	async function change(rule: Rule, start: boolean) {
		await invoke("tunnel", { ...rule, start });
		R((old) => (start ? [...old, rule] : old.filter((r) => r !== rule)));
	}
	return (
		<div className="stack">
			<p>
				Escucha limitada a 127.0.0.1. El túnel se cierra al finalizar la sesión.
				SOCKS5 permite conexiones TCP locales sin autenticación.
			</p>
			{tab ? (
				<form
					className="panel fields"
					onSubmit={(e) => {
						e.preventDefault();
						const form = new FormData(e.currentTarget);
						run(
							change(
								{
									kind,
									id: tab.id,
									bind: Number(form.get("bind")),
									target: String(form.get("target") || ""),
									port: Number(form.get("port") || 1),
								},
								true,
							),
						);
					}}
				>
					<label>
						Tipo
						<select value={kind} onChange={(e) => K(e.target.value)}>
							<option value="local">Local</option>
							<option value="remote">Remoto</option>
							<option value="dynamic">Dinámico SOCKS5</option>
						</select>
					</label>
					<label>
						Puerto de escucha
						<input required name="bind" type="number" min="1" max="65535" />
					</label>
					{kind !== "dynamic" && (
						<>
							<label>
								Destino
								<input required name="target" defaultValue="127.0.0.1" />
							</label>
							<label>
								Puerto de destino
								<input required type="number" min="1" max="65535" name="port" />
							</label>
						</>
					)}
					<button type="submit" className="primary">
						Activar en {tab.h.name}
					</button>
				</form>
			) : (
				<p>Abre una sesión SSH para activar un túnel.</p>
			)}
			{rules
				.filter((r) => tabs.some((t) => t.id === r.id))
				.map((r) => (
					<div key={r.id + r.kind + r.bind} className="item">
						{tabs.find((t) => t.id === r.id)?.h.name} · {r.kind} · {r.bind}{" "}
						{r.target && " → " + r.target + ":" + r.port}
						<button type="button" onClick={() => run(change(r, false))}>
							Desactivar
						</button>
					</div>
				))}
		</div>
	);
}
