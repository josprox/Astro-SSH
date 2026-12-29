//! Keep the provider's URL in UIKit. Rust sees only private staged files.
use anyhow::{ensure, Context, Result};
use std::path::{Path, PathBuf};
use tempfile::TempDir;

pub struct Document {
    directory: TempDir,
    path: PathBuf,
}

impl AsRef<Path> for Document {
    fn as_ref(&self) -> &Path {
        self.path()
    }
}

impl Document {
    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn file_name(&self) -> String {
        self.path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned()
    }

    pub fn output(name: &str) -> Result<Self> {
        crate::sftp::child("/", name)?;
        ensure!(
            Path::new(name).file_name() == Some(name.as_ref()),
            "Nombre inválido"
        );
        let directory = tempfile::tempdir()?;
        let path = directory.path().join(name);
        Ok(Self { directory, path })
    }

    fn selected(directory: TempDir, folder: bool, limit: u64) -> Result<Self> {
        let mut files = directory.path().read_dir()?;
        let path = files.next().context("No se recibió el archivo")??.path();
        ensure!(files.next().is_none(), "Selecciona un solo elemento");
        let meta = path.symlink_metadata()?;
        ensure!(
            if folder {
                meta.is_dir()
            } else {
                meta.is_file()
            },
            "Tipo de archivo inválido"
        );
        ensure!(folder || meta.len() <= limit, "Archivo demasiado grande");
        Ok(Self { directory, path })
    }

    fn validate_output(&self) -> Result<()> {
        let meta = self.path.symlink_metadata()?;
        ensure!(
            self.path.parent() == Some(self.directory.path()) && (meta.is_file() || meta.is_dir()),
            "Destino inválido"
        );
        Ok(())
    }
}

#[cfg(target_os = "ios")]
pub use native::open_url;

#[cfg(target_os = "ios")]
mod native {
    use super::*;
    use anyhow::bail;
    use std::ffi::{c_char, CString};

    extern "C" {
        fn astro_document(operation: i32, path: *const c_char, limit: u64) -> i32;
        fn astro_open_url(address: *const c_char) -> i32;
    }

    pub async fn open_url(url: String) -> crate::Reply<()> {
        let address = CString::new(url).map_err(crate::err)?;
        let opened = tokio::task::spawn_blocking(move || {
            // SAFETY: the bridge copies the UTF-8 URL before dispatching to UIKit.
            unsafe { astro_open_url(address.as_ptr()) }
        })
        .await
        .map_err(crate::err)?;
        if opened == 1 {
            Ok(())
        } else {
            Err("No se pudo abrir el navegador.".into())
        }
    }

    // Matches AstroOperation in ios/Documents.m.
    #[repr(i32)]
    enum Operation {
        File,
        Folder,
        Export,
    }

    fn show(operation: Operation, path: &Path, limit: u64) -> Result<bool> {
        let path = CString::new(path.to_str().context("Ruta inválida")?)?;
        // SAFETY: the synchronous bridge copies this valid UTF-8 string before
        // dispatching to UIKit and never stores the pointer.
        match unsafe { astro_document(operation as i32, path.as_ptr(), limit) } {
            0 => Ok(false),
            1 => Ok(true),
            2 => bail!("No se pudo abrir Archivos. Cierra otros diálogos e inténtalo de nuevo."),
            4 => bail!("El archivo supera el límite de {} KiB", limit / 1024),
            _ => {
                bail!("No se pudo leer el documento. Comprueba el acceso y el espacio disponible.")
            }
        }
    }

    impl Document {
        // Call only from a blocking worker, never from the UIKit or async thread.
        pub fn pick(folder: bool, limit: u64) -> Result<Option<Self>> {
            let directory = tempfile::tempdir()?;
            let op = if folder {
                Operation::Folder
            } else {
                Operation::File
            };
            if !show(op, directory.path(), limit)? {
                return Ok(None);
            }
            Self::selected(directory, folder, limit).map(Some)
        }

        pub fn commit(self) -> Result<()> {
            self.validate_output()?;
            ensure!(show(Operation::Export, self.path(), 0)?, "Cancelada");
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn output_is_private_and_removed_on_drop() -> Result<()> {
        for invalid in ["", ".", "..", "../key", "dir/key", "dir\\key", "/key"] {
            assert!(Document::output(invalid).is_err());
        }
        let doc = Document::output("copia.fsh")?;
        let path = doc.path().to_owned();
        assert!(doc.validate_output().is_err());
        std::fs::write(&path, b"test")?;
        doc.validate_output()?;
        assert_eq!(doc.file_name(), "copia.fsh");
        drop(doc);
        assert!(!path.exists());
        Ok(())
    }

    #[test]
    fn imports_enforce_size_type_and_single_selection() -> Result<()> {
        for (folder, limit, count, valid) in [
            (false, 4, 1, true),
            (false, 3, 1, false),
            (true, 4, 1, false),
            (false, 4, 2, false),
            (false, 4, 0, false),
        ] {
            let dir = tempfile::tempdir()?;
            for i in 0..count {
                std::fs::write(dir.path().join(i.to_string()), b"test")?;
            }
            assert_eq!(Document::selected(dir, folder, limit).is_ok(), valid);
        }
        let dir = tempfile::tempdir()?;
        std::fs::create_dir(dir.path().join("Fotos"))?;
        assert_eq!(Document::selected(dir, true, 0)?.file_name(), "Fotos");
        Ok(())
    }
}
