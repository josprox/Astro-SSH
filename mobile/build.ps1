$ErrorActionPreference="Stop"
$PSNativeCommandUseErrorActionPreference=$true
Push-Location "$PSScriptRoot/.."
try {
 if(!$env:ANDROID_HOME){$env:ANDROID_HOME="$env:LOCALAPPDATA/Android/Sdk"}
 $env:NDK_HOME="$env:ANDROID_HOME/ndk/28.2.13676358"
 $env:ANDROID_NDK_HOME=$env:NDK_HOME
 $project="src-tauri/gen/android"
 if(!(Test-Path "$project/gradlew.bat")){bun run tauri android init --ci --skip-targets-install}
 $kt="$project/app/src/main/java/com/josprox/astrossh"
 New-Item -Force -ItemType Directory $kt | Out-Null
 Copy-Item mobile/Main.java,mobile/Documents.java,mobile/MainActivity.kt $kt -Force
 New-Item -Force -ItemType Directory mobile/res/drawable,mobile/build/native/arm64-v8a,mobile/build/native/x86_64,entregas | Out-Null
 Copy-Item src-tauri/icons/128x128.png mobile/res/drawable/ferro.png -Force
 bun run build
 & "$PSScriptRoot/native.ps1"
 Copy-Item src-tauri/target/aarch64-linux-android/phone/libferrocore.so mobile/build/native/arm64-v8a -Force
 Copy-Item src-tauri/target/x86_64-linux-android/phone/libferrocore.so mobile/build/native/x86_64 -Force
 $manifest=cargo metadata --locked --format-version 1 --manifest-path src-tauri/Cargo.toml --filter-platform aarch64-linux-android |ConvertFrom-Json -Depth 100
 $tauri=($manifest.packages | Where-Object name -eq tauri).manifest_path
 $env:FERRO_TAURI_ANDROID="$(Split-Path $tauri)/mobile/android"
 $wrapper="$project/gradle/wrapper/gradle-wrapper.properties"
 (Get-Content $wrapper -Raw) -replace 'gradle-[\d.]+-bin.zip','gradle-9.8.2-bin.zip'|Set-Content $wrapper
 & "$project/gradlew.bat" -p mobile assembleRelease
 & "$PSScriptRoot/sign.ps1"
} finally {Pop-Location}
