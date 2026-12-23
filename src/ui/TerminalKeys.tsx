import { Keyboard } from "lucide-react";

const keys = {
	Esc: "\x1b",
	Tab: "\t",
	"Ctrl C": "\x03",
	"↑": "\x1b[A",
	"↓": "\x1b[B",
	"←": "\x1b[D",
	"→": "\x1b[C",
	"↵": "\r",
};
export function TerminalKeys({
	focus,
	input,
}: {
	focus: () => void;
	input: (value: string) => void;
}) {
	return (
		<div className="touchkeys" role="toolbar" aria-label="Teclas de terminal">
			<button type="button" aria-label="Mostrar teclado" onClick={focus}>
				<Keyboard />
			</button>
			{Object.entries(keys).map(([label, key]) => (
				<button
					key={label}
					type="button"
					onPointerDown={(e) => e.preventDefault()}
					onClick={() => input(key)}
				>
					{label}
				</button>
			))}
		</div>
	);
}
