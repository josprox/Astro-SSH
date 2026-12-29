$ErrorActionPreference="Stop"
$PSNativeCommandUseErrorActionPreference=$true
$key="$PSScriptRoot/build/test.keystore"
if(!(Test-Path $key)){keytool -genkeypair -keystore $key -alias ferrotest -keyalg RSA -keysize 3072 -validity 3650 -dname "CN=FerroSH Local Test" -storepass android -keypass android}
$b="$env:ANDROID_HOME/build-tools/36.0.0"
$version=(Get-Content -Raw "$PSScriptRoot/../VERSION").Trim()
if($version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?$'){throw "Versión inválida"}
$out="$PSScriptRoot/../entregas/FerroSH-Android-$version-prueba.apk"
$apk=Get-ChildItem "$PSScriptRoot/build/outputs/apk/release/*-unsigned.apk" | Select-Object -First 1
if(!$apk){throw "No se generó el APK"}
& "$b/apksigner.bat" sign --v4-signing-enabled false --ks $key --ks-pass pass:android --out $out $apk.FullName
& "$b/apksigner.bat" verify --verbose $out
& "$b/zipalign.exe" -c -P 16 4 $out
Get-FileHash $out
