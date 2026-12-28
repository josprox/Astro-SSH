# Run from the repository root on a disposable Windows runner.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$target = $env:TAURI_TARGET
$version = $env:TAG.Substring(1)
$cpu = $target.Split('-')[0]
$bin = "src-tauri/target/$target/release"
$prefix = "AstroSSH-$env:TAG-windows-$env:ARCH"
$base = "https://github.com/$env:GITHUB_REPOSITORY/releases/download/$env:TAG"
$stable = $env:PUBLISH_STABLE -eq 'true'
$store = $env:STORE_SIGNING -eq 'true'
$signed = !!($env:WINDOWS_PFX_BASE64 -and $env:WINDOWS_PFX_PASSWORD)
$updater = !!($env:ASTROSSH_UPDATER_PUBLIC_KEY -and $env:TAURI_SIGNING_PRIVATE_KEY)
if ($store -and !$signed) { throw 'Partner Center requiere un certificado de firma de confianza.' }
if ($stable -and (!$updater -or $version -notmatch '^\d+\.\d+\.\d+$')) {
    throw 'Publicación estable requiere versión X.Y.Z y claves Tauri. Consulta docs/DISTRIBUTION.md.'
}
if (!$updater) { $env:ASTROSSH_UPDATER_PUBLIC_KEY = '' }
$bundle = @{ createUpdaterArtifacts = $updater }
New-Item -ItemType Directory -Force -Path out-win | Out-Null
$pfx = Join-Path $env:RUNNER_TEMP "astrossh-$cpu.pfx"
try {
    if ($signed) {
        [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:WINDOWS_PFX_BASE64))
        $password = ConvertTo-SecureString $env:WINDOWS_PFX_PASSWORD -AsPlainText -Force
        $cert = Import-PfxCertificate -FilePath $pfx -CertStoreLocation Cert:\CurrentUser\My -Password $password |
            Where-Object HasPrivateKey | Select-Object -First 1
        if (!$cert) { throw 'PFX sin clave privada' }
        $bundle.windows = @{
            certificateThumbprint = $cert.Thumbprint
            digestAlgorithm = 'sha256'
            timestampUrl = 'http://timestamp.digicert.com'
            tsp = $true
        }
    }
    bun run tauri build --target $target --no-bundle
    $bins = @("$bin/ferrosh.exe","$bin/astrossh.exe")
    if ($signed) {
        $tool = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin\*\x64\signtool.exe" |
            Sort-Object FullName -Descending | Select-Object -First 1
        # Tauri patches and signs the GUI separately for MSI and NSIS.
        & $tool.FullName sign /sha1 $cert.Thumbprint /fd SHA256 /tr $bundle.windows.timestampUrl /td SHA256 $bins[1]
    }
    # Tauri packages both Cargo bins. Use a separate marker for each installer.
    foreach ($kind in 'msi','exe') {
        $format = if ($kind -eq 'msi') { 'msi' } else { 'nsis' }
        $suffix = if ($kind -eq 'msi') { 'store.msi' } else { 'setup.exe' }
        $name = "$prefix-$suffix"
        Set-Content src-tauri/astrossh-channel.txt $kind -Encoding ascii
        $bundle.resources = @('astrossh-channel.txt')
        $settings = @{bundle=$bundle}
        if ($updater) {
            $settings.plugins = @{updater=@{pubkey=$env:ASTROSSH_UPDATER_PUBLIC_KEY.Trim()}}
        }
        $config = $settings | ConvertTo-Json -Depth 6 -Compress
        bun run tauri bundle --target $target --bundles $format --config $config --ci
        $files = @(Get-ChildItem "$bin/bundle/$format/*.$kind" -File)
        if ($files.Count -ne 1) { throw "Se esperaba un instalador $kind" }
        $file = $files[0].FullName
        Copy-Item $file "out-win/$name"
        if ($signed) {
            foreach ($path in ($bins + @($file))) {
                $auth = Get-AuthenticodeSignature -LiteralPath $path
                if ($auth.SignerCertificate.Thumbprint -ne $cert.Thumbprint -or $auth.Status -ne 'Valid') {
                    throw "Firma incorrecta en $path ($($auth.Status))"
                }
            }
        }
        if ($updater) {
            $signature = (Get-Content "$file.sig" -Raw).Trim()
            $comment = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($signature))
            if (($comment -split "[\t\r\n]") -notcontains "version:$version") {
                throw 'La firma Tauri debe incluir la versión publicada'
            }
            @{ version=$version; url="$base/$name"; signature=$signature } |
                ConvertTo-Json | Set-Content "out-win/update-$cpu-$kind.json" -Encoding utf8NoBOM
        }
    }
    Compress-Archive -LiteralPath $bins -DestinationPath "out-win/$prefix-portable.zip" -Force
    if ($stable -and $store) {
        "### Partner Center · $env:ARCH · MSI · /qn" >> $env:GITHUB_STEP_SUMMARY
        "$base/$prefix-store.msi" >> $env:GITHUB_STEP_SUMMARY
    }
} finally {
    if (Test-Path $pfx) { Remove-Item -LiteralPath $pfx -Force }
    if ($cert) { Remove-Item -LiteralPath "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey }
    Remove-Item -LiteralPath src-tauri/astrossh-channel.txt -ErrorAction SilentlyContinue
}
