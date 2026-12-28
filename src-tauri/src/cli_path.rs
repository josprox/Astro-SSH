use crate::{err, Reply};
use anyhow::{ensure, Result};
use std::path::{Path, PathBuf};

/// Resolves the directory containing the `astrossh` CLI executable.
pub fn cli_dir(explicit: Option<&Path>) -> Result<PathBuf> {
    if let Some(d) = explicit {
        return Ok(d.to_path_buf());
    }
    let exe = std::env::current_exe()?;
    let parent = exe
        .parent()
        .ok_or_else(|| anyhow::anyhow!("No se pudo determinar la carpeta del ejecutable"))?;
    Ok(parent.to_path_buf())
}

/// Checks whether `dir` is currently listed in the process `PATH`.
pub fn is_in_path(dir: &Path) -> bool {
    let Some(path_var) = std::env::var_os("PATH") else {
        return false;
    };
    let target = normalize_for_compare(dir);
    std::env::split_paths(&path_var).any(|p| normalize_for_compare(&p) == target)
}

fn normalize_for_compare(p: &Path) -> String {
    let s = p.to_string_lossy().trim_end_matches(['\\', '/']).to_string();
    #[cfg(target_os = "windows")]
    {
        return s.to_lowercase();
    }
    #[cfg(not(target_os = "windows"))]
    {
        s
    }
}

/// Registers the `astrossh` CLI directory in the user's `PATH`.
pub fn install_in_path(explicit_dir: Option<&Path>) -> Result<String> {
    #[cfg(windows)]
    if crate::updates::MSIX {
        return Ok("Microsoft Store administra el alias astrossh.exe en Configuración de Windows.".into());
    }
    let dir = cli_dir(explicit_dir)?;
    #[cfg(target_os = "windows")]
    {
        let bin = dir.join("astrossh.exe");
        ensure!(
            bin.exists(),
            "No se encontró astrossh.exe en {}",
            dir.display()
        );
        let dir_str = dir.to_string_lossy().to_string();
        let script = r#"
$target = $env:ASTRO_CLI_DIR.TrimEnd('\')
$current = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($null -eq $current) { $current = '' }
$parts = $current -split ';' | Where-Object { $_ -ne '' }
$exists = $parts | Where-Object { $_.TrimEnd('\').ToLower() -eq $target.ToLower() }
if (-not $exists) {
  $updated = (@($parts) + $target) -join ';'
  [Environment]::SetEnvironmentVariable('Path', $updated, 'User')
  Write-Output "ADDED:$target"
} else {
  Write-Output "ALREADY:$target"
}
"#;
        let output = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .env("ASTRO_CLI_DIR", &dir_str)
            .output()?;
        ensure!(
            output.status.success(),
            "No se pudo actualizar PATH de usuario: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        return if stdout.starts_with("ALREADY:") {
            Ok(format!("astrossh ya está registrado en PATH ({dir_str})."))
        } else {
            Ok(format!(
                "astrossh agregado al PATH de usuario ({dir_str}). Abre una nueva terminal para usarlo."
            ))
        };
    }

    #[cfg(target_os = "macos")]
    {
        let bin = dir.join("astrossh");
        ensure!(bin.exists(), "No se encontró astrossh en {}", dir.display());
        let candidates = ["/opt/homebrew/bin/astrossh", "/usr/local/bin/astrossh"];
        for dest_str in candidates {
            let dest = Path::new(dest_str);
            if let Some(parent) = dest.parent() {
                if parent.exists() {
                    let _ = std::fs::remove_file(dest);
                    if std::os::unix::fs::symlink(&bin, dest).is_ok() {
                        return Ok(format!("Enlace creado: {dest_str} -> {}", bin.display()));
                    }
                }
            }
        }
        anyhow::bail!(
            "No se pudo crear el enlace en /opt/homebrew/bin o /usr/local/bin. Ejecuta con permisos o añade {} a tu PATH.",
            dir.display()
        );
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let bin = dir.join("astrossh");
        ensure!(bin.exists(), "No se encontró astrossh en {}", dir.display());
        let home = std::env::var_os("HOME")
            .map(PathBuf::from)
            .ok_or_else(|| anyhow::anyhow!("Variable HOME no definida"))?;
        let local_bin = home.join(".local/bin");
        std::fs::create_dir_all(&local_bin)?;
        let dest = local_bin.join("astrossh");
        let _ = std::fs::remove_file(&dest);
        std::os::unix::fs::symlink(&bin, &dest)?;
        let note = if is_in_path(&local_bin) {
            ""
        } else {
            " Asegúrate de incluir ~/.local/bin en tu PATH (~/.bashrc o ~/.zshrc)."
        };
        Ok(format!(
            "Enlace creado: {} -> {}.{}",
            dest.display(),
            bin.display(),
            note
        ))
    }

    #[cfg(not(any(target_os = "windows", unix)))]
    {
        anyhow::bail!("Plataforma no soportada para registro automático en PATH.")
    }
}

#[tauri::command]
pub fn cli_install_path() -> Reply<String> {
    install_in_path(None).map_err(err)
}
