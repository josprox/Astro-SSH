$ErrorActionPreference="Stop"
$PSNativeCommandUseErrorActionPreference=$true
$bin="$env:ANDROID_HOME/ndk/28.2.13676358/toolchains/llvm/prebuilt/windows-x86_64/bin"
$env:PATH="$bin;$env:PATH"
foreach($arch in "x86_64","aarch64"){
 $target="$arch-linux-android"
 $key=$target.Replace("-","_")
 $cc="$bin/$($target)28-clang.cmd"
 Set-Item "env:CC_$key" $cc
 Set-Item "env:AR_$key" "$bin/llvm-ar.exe"
 Set-Item "env:CARGO_TARGET_$($key.ToUpper())_LINKER" $cc
 Set-Item "env:CARGO_TARGET_$($key.ToUpper())_RUSTFLAGS" "-C link-arg=-Wl,-z,max-page-size=16384"
}
$env:TAURI_ANDROID_PROJECT_PATH=(Resolve-Path "$PSScriptRoot/../src-tauri/gen/android").Path
$env:WRY_ANDROID_KOTLIN_FILES_OUT_DIR="$env:TAURI_ANDROID_PROJECT_PATH/app/src/main/java/com/josprox/astrossh"
$env:WRY_ANDROID_PACKAGE="com.josprox.astrossh"
$env:WRY_ANDROID_LIBRARY="ferrocore"
$env:TAURI_ANDROID_PACKAGE_UNESCAPED="com.josprox.astrossh"
$env:TAURI_ANDROID_PACKAGE_PREFIX="com_josprox"
$env:TAURI_ANDROID_PACKAGE_NAME="astrossh"
cargo build --features tauri/custom-protocol --manifest-path "$PSScriptRoot/../src-tauri/Cargo.toml" --lib --target x86_64-linux-android --target aarch64-linux-android --profile phone -j 6


