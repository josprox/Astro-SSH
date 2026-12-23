use crate::{credentials::entry, sftp::create, ssh::login, storage::*};
use anyhow::{ensure, Result};
use tokio::io::AsyncWriteExt;
#[tokio::test]
#[ignore = "tests/loopback.py"]
async fn loopback() -> Result<()> {
    let db = init(rusqlite::Connection::open_in_memory()?)?;
    let mut d = load(&db.0.lock().unwrap())?;
    let id = uuid::Uuid::new_v4().to_string();
    let h = Host {
        address: "127.0.0.1".into(),
        port: std::env::var("FERRO_TEST_PORT")?.parse()?,
        user: "test".into(),
        identity: id.clone(),
        ..Default::default()
    };
    d.identities.push(Identity {
        name: "test".into(),
        kind: "password".into(),
        id: id.clone(),
    });
    save(&db.0.lock().unwrap(), &d)?;
    let fp = std::env::var("FERRO_TEST_FP")?;
    ensure!(login(&db, &h, None)
        .await
        .err()
        .unwrap()
        .to_string()
        .ends_with(&fp));
    let e = entry(&id)?;
    e.set_password(&std::env::var("FERRO_TEST_PASSWORD")?)?;
    let result = tokio::join!(login(&db, &h, Some(fp.clone())), login(&db, &h, Some(fp)));
    e.delete_credential()?;
    // RustCrypto's public test vectors, never a user's private file.
    let fixtures = std::path::PathBuf::from(std::env::var("FERRO_PPK")?);
    let check: Result<()> = async {
        d.identities[0].kind = "key".into();
        for name in [
            "id_rsa_3072.ppk",
            "id_rsa_3072_enc.ppk2",
            "id_rsa_3072_enc.ppk",
        ] {
            let file = std::fs::read_to_string(fixtures.join(name))?;
            ensure!(crate::credentials::inspect(&file)?.1 == name.contains("_enc"));
            let pass = if name.contains("_enc") { "123" } else { "" };
            let raw = format!("{pass}\n{file}");
            ensure!(raw.encode_utf16().count() * 2 > 2560);
            let pubkey = crate::credentials::key(&raw)?.public_key().to_openssh()?;
            let c = db.0.lock().unwrap();
            let tx = c.unchecked_transaction()?;
            save(&tx, &d)?;
            crate::vault::commit(tx, &[(&id, &raw)])?;
            let back = crate::vault::read(&c, &id)?;
            ensure!(back.as_str() == raw);
            ensure!(crate::credentials::key(&back)?.public_key().to_openssh()? == pubkey);
        }
        let client = login(&db, &h, None).await?.0;
        client
            .disconnect(russh::Disconnect::ByApplication, "", "en")
            .await?;
        Ok(())
    }
    .await;
    crate::vault::forget(&id)?;
    check?;
    let a = result.0?.0;
    let b = result.1?.0;
    ensure!(crate::platform::detect(&a).await.as_deref() == Some("Debian"));
    let mut ch = a.channel_open_session().await?;
    ch.request_pty(true, "xterm", 80, 24, 0, 0, &[]).await?;
    ch.request_shell(true).await?;
    ch.data_bytes(b"echo-test\n".to_vec()).await?;
    let mut output = vec![];
    while let Some(m) = ch.wait().await {
        if let russh::ChannelMsg::Data { data } = m {
            output.extend_from_slice(&data)
        }
    }
    ensure!(String::from_utf8(output)?.contains("ready"));
    let c = a.channel_open_session().await?;
    c.request_subsystem(true, "sftp").await?;
    let fs = russh_sftp::client::SftpSession::new(c.into_stream()).await?;
    fs.create_dir("/test").await?;
    let mut f = create(&fs, "/test/x").await?;
    f.write_all(b"original").await?;
    f.shutdown().await?;
    ensure!(create(&fs, "/test/x").await.is_err());
    ensure!(fs.read("/test/x").await? == b"original");
    let request = serde_json::from_value(
        serde_json::json!({"op":"save","path":"/test/x","body":"edited","original":"original"}),
    )?;
    crate::sftp::run(&fs, request, 1024).await?;
    ensure!(fs.read("/test/x").await? == b"edited");
    let listing = serde_json::from_value(serde_json::json!({"op":"list","path":"/test"}))?;
    let view = crate::sftp::run(&fs, listing, 1024).await?;
    ensure!(view["files"][0]["name"] == "x");
    let conflict = serde_json::from_value(
        serde_json::json!({"op":"save","path":"/test/x","body":"lost","original":"old"}),
    )?;
    ensure!(
        crate::sftp::run(&fs, conflict, 1024)
            .await
            .unwrap_err()
            .to_string()
            == "CONFLICT"
    );
    ensure!(fs.read("/test/x").await? == b"edited");
    for (op, path, target) in [
        ("copy", "/test/x", "/test/y"),
        ("move", "/test/y", "/test/z"),
        ("delete", "/test/z", ""),
        ("delete", "/test/x", ""),
        ("delete", "/test", ""),
    ] {
        let request =
            serde_json::from_value(serde_json::json!({"op":op,"path":path,"target":target}))?;
        crate::sftp::run(&fs, request, 1024).await?;
    }
    fs.close().await?;
    a.disconnect(russh::Disconnect::ByApplication, "", "en")
        .await?;
    b.disconnect(russh::Disconnect::ByApplication, "", "en")
        .await?;
    db.0.lock()
        .unwrap()
        .execute("update known set fingerprint='changed'", [])?;
    ensure!(login(&db, &h, None)
        .await
        .err()
        .unwrap()
        .to_string()
        .contains("cambiada"));
    Ok(())
}
