import {
	FileArchive,
	FileCode2,
	FileCog,
	FileImage,
	FileText,
	Folder,
} from "lucide-react";

const CODE_EXT = new Set([
	"ts",
	"tsx",
	"js",
	"jsx",
	"mjs",
	"cjs",
	"py",
	"rs",
	"go",
	"java",
	"kt",
	"c",
	"cpp",
	"h",
	"php",
	"rb",
	"sh",
	"bash",
	"zsh",
	"sql",
	"html",
	"css",
	"scss",
]);
const CONFIG_EXT = new Set([
	"json",
	"yaml",
	"yml",
	"toml",
	"ini",
	"conf",
	"cfg",
	"env",
	"xml",
	"properties",
	"service",
]);
const ARCHIVE_EXT = new Set(["zip", "tar", "gz", "tgz", "bz2", "xz", "7z", "rar"]);
const IMAGE_EXT = new Set([
	"png",
	"jpg",
	"jpeg",
	"webp",
	"svg",
	"gif",
	"ico",
	"bmp",
]);

function extOf(name: string): string {
	const dot = name.lastIndexOf(".");
	return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function fileTypeLabel(name: string, dir: boolean): string {
	if (dir) return "Carpeta";
	const ext = extOf(name);
	if (!ext) return "Archivo";
	if (CODE_EXT.has(ext)) return `Código ${ext.toUpperCase()}`;
	if (CONFIG_EXT.has(ext)) return `Config ${ext.toUpperCase()}`;
	if (ARCHIVE_EXT.has(ext)) return `Archivo ${ext.toUpperCase()}`;
	if (IMAGE_EXT.has(ext)) return `Imagen ${ext.toUpperCase()}`;
	return `${ext.toUpperCase()}`;
}

export function FileGlyph({
	name,
	dir,
	size = 18,
}: {
	name: string;
	dir: boolean;
	size?: number;
}) {
	if (dir) {
		return <Folder size={size} color="#f5b942" fill="#f5b9422b" />;
	}
	const ext = extOf(name);
	if (CODE_EXT.has(ext)) return <FileCode2 size={size} color="#38bdf8" />;
	if (CONFIG_EXT.has(ext)) return <FileCog size={size} color="#a78bfa" />;
	if (ARCHIVE_EXT.has(ext)) return <FileArchive size={size} color="#fb923c" />;
	if (IMAGE_EXT.has(ext)) return <FileImage size={size} color="#34d399" />;
	return <FileText size={size} color="var(--soft)" />;
}
