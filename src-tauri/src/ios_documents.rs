use std::path::{Path, PathBuf};

pub struct Handle(PathBuf);

impl Handle {
    pub fn path(&self) -> &Path {
        &self.0
    }
    pub fn file_name(&self) -> String {
        self.0
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_string()
    }
}

pub struct FileDialog;

impl FileDialog {
    pub fn new() -> Self {
        Self
    }
    pub fn set_file_name(self, _name: impl AsRef<str>) -> Self {
        self
    }
    pub fn pick_file(self) -> Option<PathBuf> {
        None
    }
    pub fn save_file(self) -> Option<PathBuf> {
        None
    }
}

pub struct AsyncFileDialog;

impl AsyncFileDialog {
    pub fn new() -> Self {
        Self
    }
    pub fn set_title(self, _title: impl AsRef<str>) -> Self {
        self
    }
    pub fn set_file_name(self, _name: impl AsRef<str>) -> Self {
        self
    }
    pub async fn pick_file(self) -> Option<Handle> {
        None
    }
    pub async fn pick_folder(self) -> Option<Handle> {
        None
    }
    pub async fn save_file(self) -> Option<Handle> {
        None
    }
}
