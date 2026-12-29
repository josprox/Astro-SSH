fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("ios") {
        println!("cargo:rerun-if-changed=ios/Documents.m");
        cc::Build::new()
            .file("ios/Documents.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("astro_documents");
        println!("cargo:rustc-link-lib=framework=UIKit");
        println!("cargo:rustc-link-lib=framework=Foundation");
    }
    tauri_build::build()
}
