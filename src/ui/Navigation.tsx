import type { LucideIcon } from "lucide-react";

type Destination = readonly [string, LucideIcon];
type Route = { page: string; go: (name: string) => void };
export function NavigationButton({
	destination: [name, Icon],
	page,
	go,
	compact,
	count,
}: Route & {
	destination: Destination;
	compact?: boolean;
	count?: number;
}) {
	const active = name === page || (name === "Servidores" && page === "Buscar");
	return (
		<button
			type="button"
			title={name}
			aria-label={name}
			aria-pressed={active}
			className={active ? "chosen" : ""}
			onClick={() => go(name)}
		>
			<Icon />
			{!compact && name}
			{!compact && count !== undefined && <small>{count}</small>}
		</button>
	);
}

const pinned = new Set(["Servidores", "Claves SSH", "Snippets", "Ajustes"]);
export function NavigationDock({
	items,
	...route
}: Route & { items: readonly Destination[] }) {
	return (
		<div className="dock" role="navigation" aria-label="Accesos rápidos">
			{items
				.filter(([name]) => pinned.has(name))
				.map((item) => (
					<NavigationButton key={item[0]} destination={item} {...route} />
				))}
		</div>
	);
}
