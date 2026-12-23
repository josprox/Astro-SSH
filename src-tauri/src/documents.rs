//! Stage Android document providers in a private per-operation directory.
use crate::platform_call;
use serde_json::json;
use std::path::{Path, PathBuf};
pub struct Document(PathBuf);
impl Document {
    pub fn path(&self) -> &Path {
        &self.0
    }
    pub fn file_name(&self) -> String {
        self.0
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned()
    }
    pub fn commit(&self) -> anyhow::Result<()> {
        platform_call("commit", json!([self.0]))?;
        Ok(())
    }
}
impl AsRef<Path> for Document {
    fn as_ref(&self) -> &Path {
        self.path()
    }
}
impl Drop for Document {
    fn drop(&mut self) {
        let _ = platform_call("release", json!([self.0]));
    }
}
fn choose(kind: &str, name: &str) -> Option<Document> {
    let file = platform_call("choose", json!([kind, name])).ok()?;
    (!file.is_empty()).then(|| Document(file.into()))
}
#[derive(Default)]
pub struct FileDialog(String);
impl FileDialog {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn set_file_name(self, name: String) -> Self {
        Self(name)
    }
    pub fn save_file(self) -> Option<Document> {
        choose("save", &self.0)
    }
    pub fn pick_file(self) -> Option<Document> {
        choose("open", "")
    }
}
#[derive(Default)]
pub struct AsyncFileDialog(String);
impl AsyncFileDialog {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn set_title(self, _: &str) -> Self {
        Self("key".into())
    }
    pub fn set_file_name(self, name: impl Into<String>) -> Self {
        Self(name.into())
    }
    pub async fn save_file(self) -> Option<Document> {
        choose("save", &self.0)
    }
    pub async fn pick_file(self) -> Option<Document> {
        choose("open", &self.0)
    }
    pub async fn pick_folder(self, up: bool) -> Option<Document> {
        choose(if up { "tree" } else { "destination" }, "")
    }
}
