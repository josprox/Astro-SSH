import { useState } from "react";
import { Check } from "lucide-react";
import { report } from "./model";
import type { ITheme } from "@xterm/xterm";

function scheme(name: string, colors: string, light = false) {
	const [
		background,
		foreground,
		cursor,
		red,
		green,
		yellow,
		blue,
		magenta,
		cyan,
	] = colors.split(" ").map((c) => "#" + c);
	const vivid = (c: string) =>
		"#" +
		c
			.slice(1)
			.match(/../g)!
			.map((x) =>
				Math.round(parseInt(x, 16) * 0.82 + (light ? 0 : 46))
					.toString(16)
					.padStart(2, "0"),
			)
			.join("");
	const theme: ITheme = {
		background,
		foreground,
		cursor,
		cursorAccent: background,
		selectionBackground: blue + "55",
		black: light ? "#252836" : "#161922",
		brightBlack: light ? "#555967" : "#8993a7",
		white: light ? "#dadde5" : foreground,
		brightWhite: "#ffffff",
		red,
		green,
		yellow,
		blue,
		magenta,
		cyan,
		brightRed: vivid(red),
		brightGreen: vivid(green),
		brightBlue: vivid(blue),
		brightMagenta: vivid(magenta),
		brightCyan: vivid(cyan),
		brightYellow: vivid(yellow),
	};
	return {
		name,
		theme,
		light,
		background,
		foreground,
		cursor,
		red,
		green,
		yellow,
		blue,
		magenta,
		cyan,
	};
}
export const schemes = [
	scheme(
		"Ferro",
		"0d121b dee7f6 58ebcb ff7789 54e2ab f9cc76 75abff c19aff 6ce1ef",
	),
	scheme(
		"Monokai",
		"191a16 f8f8f2 fd971f f92672 a6e22e e6db74 75bfff ae81ff 66d9ef",
	),
	scheme(
		"Dracula",
		"282a36 f8f8f2 ff79c6 ff5555 50fa7b f1fa8c bd93f9 ff79c6 8be9fd",
	),
	scheme(
		"Nord",
		"2e3440 e5e9f0 88c0d0 d57781 a3be8c ebcb8b 81a1c1 b48ead 8fbcbb",
	),
	scheme(
		"Grafito",
		"0b0b0c ececef ffc065 ff726a 7fd678 ffd568 89bbff d596f6 68dbef",
	),
	scheme(
		"Abisal",
		"002b36 93a1a1 2aa198 ee6259 9abc36 ddb02c 399ae0 d76da1 45caba",
	),
	scheme(
		"Kioto",
		"1a1b26 c0caf5 7dcfff f7768e 9ece6a e0af68 7aa2f7 bb9af7 7dcfff",
	),
	scheme(
		"Cobre",
		"291a1d f3dcd1 ff975a ff756b bacd83 f5bc6e 87b4e2 eb91bb 80d6bf",
	),
	scheme(
		"Marfil",
		"fff8e7 384451 b74a16 bd3130 457411 966207 1263a2 973a83 007671",
		true,
	),
	scheme(
		"Nieve",
		"edf2fa 243044 3253b9 b72548 117049 895d00 255acc 7f35a2 00677f",
		true,
	),
];
const fonts = ["Cascadia Mono", "Consolas", "Courier New", "Lucida Console"];
const cursors = ["block", "bar", "underline"] as const;
type Pref = { name: string; font: string; cursor: (typeof cursors)[number] };
const key = "ferro.appearance";
export function useAppearance() {
	const [pref, update] = useState<Pref>(() => {
		const base: Pref = { name: "Ferro", font: fonts[0], cursor: "block" };
		try {
			const p = JSON.parse(localStorage.getItem(key) || "null");
			if (
				p &&
				fonts.includes(p.font) &&
				cursors.includes(p.cursor) &&
				schemes.some((s) => s.name === p.name)
			)
				return p;
		} catch {}
		return base;
	});
	return {
		pref,
		palette: schemes.find((s) => s.name === pref.name)!,
		change: (patch: Partial<Pref>) => {
			const next = { ...pref, ...patch };
			update(next);
			try {
				localStorage.setItem(key, JSON.stringify(next));
			} catch {
				report("No se pudo guardar la apariencia local");
			}
		},
	};
}
export type Look = ReturnType<typeof useAppearance> & {
	size: number;
	resize: (n: number) => void;
};
export const family = (font: string) => '"' + font + '", Consolas, monospace';
export function Appearance({ look }: { look: Look }) {
	const { palette: p, pref, change, size, resize } = look;
	return (
		<div className="appearance">
			<div
				className="sample"
				style={{
					background: p.background,
					color: p.foreground,
					fontFamily: family(pref.font),
					fontSize: size,
				}}
			>
				<b style={{ color: p.green }}>dev@ferro</b>:
				<span style={{ color: p.blue }}>~/app</span> $ ls
				<br />
				<span style={{ color: p.cyan }}>src/</span> README.md
				<br />${" "}
				<span style={{ color: p.cursor }}>
					{pref.cursor === "block" ? "█" : pref.cursor === "bar" ? "▏" : "_"}
				</span>
			</div>
			<div className="typecontrols">
				<label>
					Fuente
					<select
						value={pref.font}
						onChange={(e) => change({ font: e.target.value })}
					>
						{fonts.map((f) => (
							<option key={f}>{f}</option>
						))}
					</select>
				</label>
				<label>
					Tamaño
					<select value={size} onChange={(e) => resize(Number(e.target.value))}>
						{Array.from({ length: 23 }, (_, i) => i + 10).map((px) => (
							<option key={px} value={px}>
								{px} px
							</option>
						))}
					</select>
				</label>
			</div>
			<label className="cursorline">
				Cursor
				<select
					value={pref.cursor}
					onChange={(e) => change({ cursor: e.target.value as Pref["cursor"] })}
				>
					{cursors.map((c, i) => (
						<option key={c} value={c}>
							{["Bloque", "Barra", "Subrayado"][i]}
						</option>
					))}
				</select>
			</label>
			<h3>Temas de terminal</h3>
			<div className="palettes">
				{schemes.map((s) => (
					<button
						type="button"
						key={s.name}
						aria-pressed={pref.name === s.name}
						onClick={() => change({ name: s.name })}
					>
						<span
							className="swatch"
							style={{ background: s.background, color: s.foreground }}
						>
							<span style={{ color: s.green }}>❯</span> ssh{" "}
							<span style={{ color: s.blue }}>dev</span>
							<span className="spectrum">
								{[s.red, s.yellow, s.green, s.cyan, s.blue, s.magenta].map(
									(c) => (
										<i key={c} style={{ background: c }} />
									),
								)}
							</span>
						</span>
						{s.name}
						{pref.name === s.name && <Check />}
					</button>
				))}
			</div>
		</div>
	);
}
