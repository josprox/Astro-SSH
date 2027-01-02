# Assemble a Store upload with Windows SDK tools. No signing key is needed.
param(
    [Parameter(Mandatory)][string]$BinaryRoot,
    [string]$Output = 'entregas/msix'
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path $PSScriptRoot -Parent
$version = (Get-Content "$root/VERSION" -Raw).Trim()
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Se necesita una versión estable X.Y.Z.' }
# Store versions must start above zero, and the fourth part is reserved.
$parts = [version]$version
$storeVersion = "$($parts.Major + 1).$($parts.Minor).$($parts.Build).0"
$sdk = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\*\x64\makeappx.exe' |
    Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
if (!$sdk) { throw 'Instala el SDK de Windows 10 u 11 con MakeAppx.' }
$work = Join-Path $Output ([guid]::NewGuid().ToString())
$packages = Join-Path $work 'packages'
New-Item -ItemType Directory -Path $packages -Force | Out-Null
$makepri = Join-Path $sdk.DirectoryName 'makepri.exe'
$config = Join-Path (Resolve-Path $work) 'priconfig.xml'
& $makepri createconfig /cf $config /dq es-ES /o
if ($LASTEXITCODE) { throw 'No se pudo configurar MakePri.' }
foreach ($arch in 'x64','arm64') {
    $stage = Join-Path $work $arch
    New-Item -ItemType Directory -Path "$stage/Assets" -Force | Out-Null
    foreach ($icon in 'StoreLogo','Square44x44Logo','Square150x150Logo') {
        Copy-Item -LiteralPath "$root/src-tauri/icons/$icon.png" -Destination "$stage/Assets"
    }
    # Windows shell surfaces select unplated resources through resources.pri.
    $icons = @{32='32x32'; 44='Square44x44Logo'; 64='64x64'; 128='128x128'; 256='128x128@2x'}
    foreach ($size in $icons.Keys) {
        foreach ($variant in '', '_altform-unplated', '_altform-lightunplated') {
            Copy-Item -LiteralPath "$root/src-tauri/icons/$($icons[$size]).png" `
                -Destination "$stage/Assets/Square44x44Logo.targetsize-$size$variant.png"
        }
    }
    foreach ($binary in 'ferrosh.exe','astrossh.exe') {
        $file = Get-Item -LiteralPath "$BinaryRoot/$arch/$binary"
        $reader = [IO.BinaryReader]::new($file.OpenRead())
        try {
            $reader.BaseStream.Position = 0x3c
            $reader.BaseStream.Position = $reader.ReadInt32()
            $machine = if ($arch -eq 'x64') { 0x8664 } else { 0xaa64 }
            if ($reader.ReadUInt32() -ne 0x4550 -or $reader.ReadUInt16() -ne $machine) {
                throw "Arquitectura inválida para $arch en $binary"
            }
        } finally { $reader.Dispose() }
        Copy-Item -LiteralPath $file.FullName -Destination $stage
    }
    [xml]$xml = Get-Content "$root/distribution/windows/AppxManifest.xml" -Raw
    $identity = $xml.Package.Identity
    $identity.SetAttribute('Version',$storeVersion)
    $identity.SetAttribute('ProcessorArchitecture',$arch)
    $xml.Save((Join-Path (Resolve-Path $stage) 'AppxManifest.xml'))
    $stagePath = (Resolve-Path $stage).Path
    & $makepri new /pr $stagePath /cf $config /mn "$stagePath/AppxManifest.xml" /of "$stagePath/resources.pri" /o
    if ($LASTEXITCODE) { throw "No se pudo indexar el icono de $arch." }
    & $sdk.FullName pack /o /d $stage /p "$packages/AstroSSH-$arch.msix"
}
& $sdk.FullName bundle /o /bv $storeVersion /d $packages /p "$Output/AstroSSH-$version.msixbundle"
Write-Host "AstroSSH $version · Microsoft Store $storeVersion"
