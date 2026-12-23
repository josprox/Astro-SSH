use crate::platform_call;
use serde_json::json;
pub struct Entry(String);
#[derive(Debug)]
pub enum Error {
    NoEntry,
    Failed,
}
impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(f, "No se pudo acceder al llavero de Android")
    }
}
impl std::error::Error for Error {}
impl Entry {
    pub fn new(_: &str, id: &str) -> anyhow::Result<Self> {
        Ok(Self(id.into()))
    }
    pub fn get_password(&self) -> anyhow::Result<String> {
        anyhow::bail!("No existe una identidad anterior")
    }
    pub fn get_secret(&self) -> anyhow::Result<Vec<u8>> {
        Ok(serde_json::from_str(&platform_call(
            "unwrap",
            json!([self.0]),
        )?)?)
    }
    pub fn set_secret(&self, bytes: &[u8]) -> anyhow::Result<()> {
        platform_call("wrap", json!([self.0, bytes]))?;
        Ok(())
    }
    pub fn delete_credential(&self) -> Result<(), Error> {
        match platform_call("remove", json!([self.0])) {
            Ok(v) if v == "missing" => Err(Error::NoEntry),
            Ok(_) => Ok(()),
            Err(_) => Err(Error::Failed),
        }
    }
}
