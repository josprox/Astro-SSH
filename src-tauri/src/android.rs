use crate::storage::{self, Db};
use jni::{
    objects::{GlobalRef, JObject, JString, JValue},
    JNIEnv, JavaVM,
};
use serde_json::{json, Value};
use std::sync::OnceLock;

struct System {
    vm: JavaVM,
    bridge: GlobalRef,
    old: Value,
}
static SYSTEM: OnceLock<System> = OnceLock::new();

pub(crate) fn platform_call(method: &str, args: Value) -> anyhow::Result<String> {
    let system = SYSTEM
        .get()
        .ok_or_else(|| anyhow::anyhow!("Motor no disponible"))?;
    let mut env = system.vm.attach_current_thread()?;
    env.with_local_frame(8, |env| -> anyhow::Result<String> {
        let payload = env.new_string(json!([method, args]).to_string())?;
        let value = match env.call_static_method(
            &system.bridge,
            "service",
            "(Ljava/lang/String;)Ljava/lang/String;",
            &[JValue::Object(&payload)],
        ) {
            Ok(v) => v.l()?,
            Err(e) => {
                if env.exception_check().unwrap_or(false) {
                    let _ = env.exception_describe();
                    let _ = env.exception_clear();
                }
                return Err(e.into());
            }
        };
        anyhow::ensure!(!value.is_null(), "Android no pudo completar la operación");
        let result: String = env.get_string(&JString::from(value))?.into();
        Ok(result)
    })
}
pub fn migrate(db: &Db) -> anyhow::Result<()> {
    let Some(sys) = SYSTEM.get() else {
        return Ok(());
    };
    let old = &sys.old;
    let mut conn = db.0.lock().unwrap();
    let c = conn.transaction()?;
    c.execute_batch("CREATE TABLE IF NOT EXISTS android_meta (name TEXT PRIMARY KEY)")?;
    if c.execute("INSERT OR IGNORE INTO android_meta VALUES('legacy')", [])? == 1 {
        let mut data = storage::load(&c)?;
        if let Some(items) = old["profiles"].as_array() {
            for i in items {
                let address = i["host"].as_str().unwrap_or_default();
                let name = i["label"]
                    .as_str()
                    .filter(|v| !v.is_empty())
                    .unwrap_or(address);
                data.hosts.push(storage::Host {
                    id: uuid::Uuid::new_v4().to_string(),
                    address: address.into(),
                    name: name.into(),
                    user: i["user"].as_str().unwrap_or_default().into(),
                    port: i["port"].as_u64().unwrap_or(22) as u16,
                    timeout: 18,
                    keepalive: 30,
                    ..Default::default()
                });
                if storage::validate(&data).is_err() {
                    data.hosts.pop();
                }
            }
        }
        if let Some(pins) = old["pins"].as_object() {
            for (endpoint, fp) in pins {
                if let Some(f) = fp.as_str() {
                    c.execute("INSERT OR IGNORE INTO known VALUES(?,?)", (endpoint, f))?;
                }
            }
        }
        storage::save(&c, &data)?;
    }
    c.commit()?;
    Ok(())
}
fn boot_inner(mut env: JNIEnv, obj: JObject, old: JString) -> jni::sys::jboolean {
    if SYSTEM.get().is_some() {
        return 1;
    }
    let init = || -> anyhow::Result<()> {
        let old: String = env.get_string(&old)?.into();
        let sys = System {
            vm: env.get_java_vm()?,
            bridge: env.new_global_ref(obj)?,
            old: serde_json::from_str(&old)?,
        };
        let _ = SYSTEM.set(sys);
        Ok(())
    };
    init().is_ok() as _
}
#[no_mangle]
pub extern "system" fn Java_app_ferrosh_mobile_Main_boot(
    env: JNIEnv,
    obj: JObject,
    old: JString,
) -> jni::sys::jboolean {
    boot_inner(env, obj, old)
}
#[no_mangle]
pub extern "system" fn Java_com_josprox_astrossh_Main_boot(
    env: JNIEnv,
    obj: JObject,
    old: JString,
) -> jni::sys::jboolean {
    boot_inner(env, obj, old)
}
