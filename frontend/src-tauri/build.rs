fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        // objc 0.2 expands this legacy feature check in every msg_send! caller.
        println!("cargo:rustc-check-cfg=cfg(feature, values(\"cargo-clippy\"))");
        println!("cargo:rerun-if-changed=src/orbi_audio.m");
        cc::Build::new()
            .file("src/orbi_audio.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("orbi_audio");
        println!("cargo:rustc-link-lib=framework=AVFoundation");
    }
    tauri_build::build();
}
