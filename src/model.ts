import { invoke } from "./runtime";
export type Identity = { id: string; name: string; kind: string };
export type Host = {
	id: string;
	name: string;
	address: string;
	user: string;
	port: number;
	group: string;
	tags: string;
	os: string;
	description: string;
	icon: string;
	color: string;
	identity: string;
	favorite: boolean;
	timeout: number;
	keepalive: number;
};
export type Snippet = {
	id: string;
	name: string;
	category: string;
	command: string;
};
export type Settings = {
	theme: string;
	font: number;
	lines: number;
	parallel: number;
	limit: number;
};
export type Data = {
	hosts: Host[];
	groups: string[];
	identities: Identity[];
	settings: Settings;
	snippets: Snippet[];
};
export type Snapshot = {
	data: Data;
	history: {
		id: number;
		host: string;
		event: string;
		started: number;
		ended: number | null;
	}[];
	known: [string, string][];
};
export type Destination = {
	sudo?: boolean;
	engine: "docker" | "podman" | "pct" | "qm" | "tmux" | "screen";
	id: string;
	label: string;
};
export type Tab = {
	tunnelOwner?: string;
	interrupted?: boolean;
	attempt?: number;
	destination?: Destination;
	id: string;
	h: Host;
	closed?: boolean;
	kind?: "Terminal" | "SFTP" | "Túneles";
	cwd?: string;
	follow?: boolean;
};
export const isTerminal = (t: Tab) => (t.kind ?? "Terminal") === "Terminal";
export const tabName = (t: Tab) =>
	t.destination ? t.destination.label + " · " + t.h.name : t.h.name;
export const fresh = (): Host => ({
	id: crypto.randomUUID(),
	name: "",
	address: "",
	port: 22,
	user: "",
	identity: "",
	favorite: false,
	color: "#49c4ac",
	group: "",
	tags: "",
	os: "",
	description: "",
	icon: "server",
	timeout: 20,
	keepalive: 30,
});
export function match(q: string, ...fields: string[]) {
	return fields.join(" ").toLowerCase().includes(q.toLowerCase().trim());
}
export function date(t: number) {
	return new Date(t * 1000).toLocaleString();
}
export const send = (id: string, data?: string, size?: number[]) =>
	invoke("input", { id, data, size });
export const report = (error: unknown) =>
	window.dispatchEvent(new CustomEvent("failure", { detail: String(error) }));
export const run = (f: Promise<unknown>) => void f.catch(report);
export const bytes = (n: number) =>
	n < 1024
		? n + " B"
		: n < 1048576
			? (n / 1024).toFixed(1) + " KB"
			: (n / 1048576).toFixed(1) + " MB";
