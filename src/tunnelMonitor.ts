import { useEffect, useRef, useState } from "react";
import { invoke, listen } from "./runtime";
import { report, type Tab } from "./model";

export type Rule = {
	id: string;
	kind: string;
	bind: number;
	target: string;
	port: number;
};
export type Status = "waiting" | "retry" | "checking" | "healthy" | "stopping";
type Entry = {
	rule: Rule;
	owner: string;
	hostId: string;
	name: string;
	status: Status;
	error: string;
	updated: number;
	delay: number;
	failures: number;
	installed: boolean;
	timer?: ReturnType<typeof setTimeout>;
	task?: Promise<void>;
};
export type TunnelNotice = {
	sequence: number;
	time: number;
	text: string;
	down: boolean;
};
const owner = (t: Tab) => t.tunnelOwner ?? t.id;
const same = (a: Rule, b: Pick<Rule, "id" | "kind" | "bind">) =>
	a.id === b.id && a.kind === b.kind && a.bind === b.bind;
const interval = 10000;
const wire = (rule: Rule, start: boolean) =>
	invoke<void>("tunnel", { ...rule, start });

// The owner survives an SSH retry. The wire id belongs only to the current transport.
class Monitor {
	private sequence = 0;
	entries = new Set<Entry>();
	live: Tab[] = [];
	running = false;
	starting = new Set<string>();
	constructor(
		private redraw: () => void,
		private notify: (n: TunnelNotice) => void,
	) {}
	private announce(entry: Entry, down: boolean) {
		const type =
			entry.rule.kind === "local"
				? "local"
				: entry.rule.kind === "remote"
					? "remoto"
					: "SOCKS5";
		this.notify({
			sequence: ++this.sequence,
			time: Date.now(),
			down,
			text:
				entry.name +
				" · " +
				type +
				" :" +
				entry.rule.bind +
				" · " +
				(down ? "Conexión interrumpida. " + entry.error : "Túnel recuperado."),
		});
	}
	private schedule(entry: Entry, ms: number) {
		clearTimeout(entry.timer);
		entry.delay = ms;
		if (this.running && this.entries.has(entry))
			entry.timer = setTimeout(() => this.tick(entry), ms);
		this.redraw();
	}
	private fail(entry: Entry, error: string) {
		entry.status = "retry";
		entry.error = error;
		entry.updated = Date.now();
		entry.failures++;
		if (entry.failures === 1) this.announce(entry, true);
		this.schedule(
			entry,
			Math.min(60000, 3000 * 2 ** Math.min(5, entry.failures - 1)),
		);
	}
	private healthy(entry: Entry) {
		entry.status = "healthy";
		entry.error = "";
		entry.updated = Date.now();
		if (entry.failures) this.announce(entry, false);
		entry.failures = 0;
		this.schedule(entry, interval);
	}
	private tick(entry: Entry) {
		if (
			!this.running ||
			!this.entries.has(entry) ||
			entry.task ||
			entry.status === "waiting" ||
			entry.status === "stopping"
		)
			return;
		entry.status = "checking";
		this.redraw();
		const rule = entry.rule;
		const valid = () =>
			this.running &&
			this.entries.has(entry) &&
			entry.rule === rule &&
			entry.status === "checking";
		const work = async () => {
			if (!entry.installed) {
				await wire(rule, true);
				if (entry.rule !== rule) return;
				entry.installed = true;
				if (!valid()) return;
			}
			const { id, kind, bind } = rule;
			const result = await invoke<string>("check_tunnel", {
				id,
				kind,
				bind,
				protocol: entry.failures ? "repair" : "monitor",
				open: false,
			});
			if (!valid()) return;
			if (result === "missing") {
				entry.installed = false;
				this.fail(entry, "Se perdió la escucha.");
				return;
			}
			if (result !== "ok") throw Error("No se pudo verificar la conexión.");
			this.healthy(entry);
		};
		entry.task = work()
			.catch((e) => {
				if (valid()) this.fail(entry, String(e));
			})
			.finally(() => {
				if (entry.rule === rule) entry.task = undefined;
			});
	}
	ended(id: string, kind: string, bind: number, error: string) {
		const entry = this.find({ id, kind, bind });
		if (!entry || !entry.installed || entry.status === "stopping") return;
		entry.installed = false;
		// Invalidate a probe that was still running when the listener exited.
		entry.rule = { ...entry.rule };
		entry.task = undefined;
		this.fail(entry, error || "Se perdió la escucha.");
	}
	find(rule: Pick<Rule, "id" | "kind" | "bind">) {
		return [...this.entries].find((e) => same(e.rule, rule));
	}
	sync(live: Tab[], retained: Tab[]) {
		this.live = live;
		for (const entry of this.entries) {
			const matches = (t: Tab) =>
				owner(t) === entry.owner && entry.hostId === t.h.id;
			const tab = live.find(matches);
			if (tab?.id === entry.rule.id && entry.status !== "waiting") continue;
			clearTimeout(entry.timer);
			if ((!tab && !retained.some(matches)) || entry.status === "stopping") {
				this.entries.delete(entry);
				this.redraw();
				continue;
			}
			if (!tab && entry.status === "waiting") continue;
			entry.rule = { ...entry.rule, id: tab?.id ?? entry.rule.id };
			entry.installed = false;
			entry.task = undefined;
			if (!entry.failures) {
				entry.error = "Sesión SSH interrumpida.";
				this.announce(entry, true);
				entry.failures = 1;
			}
			if (tab) {
				entry.status = "retry";
				this.schedule(entry, 0);
			} else {
				entry.status = "waiting";
				entry.updated = Date.now();
				this.redraw();
			}
		}
	}
	async change(rule: Rule, start: boolean, automatic = false) {
		const existing = this.find(rule);
		if (!start) {
			if (!existing || existing.status === "stopping") return;
			clearTimeout(existing.timer);
			existing.status = "stopping";
			this.redraw();
			await existing.task;
			try {
				if (existing.installed) await wire(rule, false);
				this.entries.delete(existing);
				this.redraw();
			} catch (e) {
				if (this.entries.has(existing)) {
					existing.status = "retry";
					this.schedule(existing, interval);
				}
				throw e;
			}
			return;
		}
		const tab = this.live.find((t) => t.id === rule.id);
		if (!tab) throw Error("La sesión SSH ya no está disponible.");
		const key = JSON.stringify([rule.id, rule.kind, rule.bind]);
		if (existing || this.starting.has(key))
			throw Error("Este túnel ya está en uso o recuperándose.");
		this.starting.add(key);
		const entry: Entry = {
			rule,
			hostId: tab.h.id,
			owner: owner(tab),
			name: tab.h.name,
			updated: Date.now(),
			status: "healthy",
			installed: false,
			error: "",
			failures: 0,
			delay: 0,
		};
		try {
			await wire(rule, true);
			if (!this.running || !this.live.some((t) => t.id === rule.id)) return;
			entry.installed = true;
			this.entries.add(entry);
			this.healthy(entry);
		} catch (e) {
			if (!automatic) throw e;
			if (this.running && this.live.some((t) => t.id === rule.id)) {
				this.entries.add(entry);
				this.fail(entry, String(e));
			}
		} finally {
			this.starting.delete(key);
		}
	}
	resume() {
		// Mobile WebViews may suspend timers while the app is in the background.
		for (const e of this.entries) {
			if (
				(e.status === "healthy" || e.status === "retry") &&
				!e.task &&
				Date.now() - e.updated >= e.delay
			) {
				clearTimeout(e.timer);
				this.tick(e);
			}
		}
	}
	dispose() {
		this.running = false;
		for (const e of this.entries) clearTimeout(e.timer);
	}
}

export function useTunnelMonitor(live: Tab[], retained: Tab[]) {
	const [, draw] = useState(0);
	const [events, setEvents] = useState<TunnelNotice[]>([]);
	const ref = useRef<Monitor | null>(null);
	if (!ref.current)
		ref.current = new Monitor(
			() => draw((x) => x + 1),
			(n) => setEvents((old) => [n, ...old].slice(0, 30)),
		);
	const monitor = ref.current;
	useEffect(() => {
		monitor.running = true;
		const resume = () => {
			if (!document.hidden) monitor.resume();
		};
		document.addEventListener("visibilitychange", resume);
		window.addEventListener("pageshow", resume);
		const sub = listen<[string, string, number, string]>(
			"tunnel-ended",
			(event) => monitor.ended(...event.payload),
		);
		return () => {
			document.removeEventListener("visibilitychange", resume);
			window.removeEventListener("pageshow", resume);
			monitor.dispose();
			sub.then((stop) => stop()).catch(report);
		};
	}, [monitor]);
	useEffect(() => monitor.sync(live, retained), [monitor, live, retained]);
	return { monitor, events, entries: [...monitor.entries] };
}
