import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const versionFile = path.join(root, "VERSION");
const arg = process.argv[2]?.trim();

let version = arg
	? arg.replace(/^[vV]/, "")
	: fs.readFileSync(versionFile, "utf8").trim().replace(/^[vV]/, "");

if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
	console.error(`Invalid semver version: "${version}"`);
	process.exit(1);
}

// 1. VERSION
fs.writeFileSync(versionFile, `${version}\n`, "utf8");

// 2. package.json
const pkgPath = path.join(root, "package.json");
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
pkg.version = version;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

// 3. src-tauri/tauri.conf.json
const tauriPath = path.join(root, "src-tauri", "tauri.conf.json");
const tauri = JSON.parse(fs.readFileSync(tauriPath, "utf8"));
tauri.version = version;
fs.writeFileSync(tauriPath, `${JSON.stringify(tauri, null, 2)}\n`, "utf8");

// 4. src-tauri/Cargo.toml ([package] version only)
const cargoPath = path.join(root, "src-tauri", "Cargo.toml");
const cargo = fs.readFileSync(cargoPath, "utf8");
const updatedCargo = cargo.replace(
	/(\[package\][\s\S]*?\bversion\s*=\s*")[^"]+(")/,
	`$1${version}$2`,
);
if (updatedCargo === cargo && !cargo.includes(`version="${version}"`) && !cargo.includes(`version = "${version}"`)) {
	console.error("Failed to update version in src-tauri/Cargo.toml");
	process.exit(1);
}
fs.writeFileSync(cargoPath, updatedCargo, "utf8");

// Keep --locked CI builds reproducible without touching third-party versions.
const lockPath = path.join(root, "src-tauri", "Cargo.lock");
const lock = fs.readFileSync(lockPath, "utf8");
const entry = /(\[\[package\]\]\r?\nname = "ferrosh"\r?\nversion = ")[^"]+(")/;
if (!entry.test(lock)) throw new Error("Missing ferrosh package in Cargo.lock");
fs.writeFileSync(lockPath, lock.replace(entry, (_, start, end) => start + version + end));

console.log(`Synced AstroSSH version to ${version}`);
