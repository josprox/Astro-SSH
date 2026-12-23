<#
.SYNOPSIS
  Signs Android packages (.apk or .aab) for AstroSSH using the local keystore
  stored outside the repository.
#>
param(
  [Parameter(Mandatory = $true)]
  [string[]]$Path,

  [string]$KeystorePath = "C:\Users\joss\Documents\proyectos\jossestrada.keystore",

  [string]$KeyAlias = $env:ANDROID_KEY_ALIAS,
  [string]$StorePassword = $env:ANDROID_KEYSTORE_PASSWORD,
  [string]$KeyPassword = $env:ANDROID_KEY_PASSWORD
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $KeystorePath)) {
  throw "No se encontró el keystore: $KeystorePath"
}

if (-not $KeyAlias) {
  $KeyAlias = Read-Host "Alias de la clave en $KeystorePath"
}
if (-not $StorePassword) {
  $sec = Read-Host "Contraseña del keystore" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { $StorePassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
if (-not $KeyPassword) {
  $KeyPassword = $StorePassword
}

try {
  foreach ($pattern in $Path) {
    $files = Get-Item -Path $pattern -ErrorAction Stop
    foreach ($file in $files) {
      Write-Host "Firmando: $($file.FullName)" -ForegroundColor Cyan
      if ($file.Extension -ieq ".apk") {
        $apksigner = Get-Command apksigner -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
        if (-not $apksigner -and $env:ANDROID_HOME) {
          $apksigner = Get-ChildItem "$env:ANDROID_HOME\build-tools" -Recurse -Filter "apksigner.bat" -ErrorAction SilentlyContinue |
            Sort-Object FullName -Descending |
            Select-Object -First 1 -ExpandProperty FullName
        }
        if (-not $apksigner) {
          throw "No se encontró apksigner. Configura ANDROID_HOME o agrégalo al PATH."
        }
        $env:ASTRO_KS_PASS = $StorePassword
        $env:ASTRO_KEY_PASS = $KeyPassword
        & $apksigner sign --ks $KeystorePath --ks-pass "env:ASTRO_KS_PASS" --ks-key-alias $KeyAlias --key-pass "env:ASTRO_KEY_PASS" $file.FullName
        if ($LASTEXITCODE -ne 0) {
          throw "apksigner falló en $($file.FullName)"
        }
        & $apksigner verify $file.FullName
      } elseif ($file.Extension -ieq ".aab") {
        $jarsigner = Get-Command jarsigner -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
        if (-not $jarsigner) {
          throw "No se encontró jarsigner. Instala JDK 21 o agrégalo al PATH."
        }
        & $jarsigner -sigalg SHA256withRSA -digestalg SHA-256 -keystore $KeystorePath -storepass $StorePassword -keypass $KeyPassword $file.FullName $KeyAlias
        if ($LASTEXITCODE -ne 0) {
          throw "jarsigner falló en $($file.FullName)"
        }
      } else {
        Write-Warning "Extensión no compatible para firma Android: $($file.Name)"
        continue
      }
      Write-Host "Firmado correctamente: $($file.Name)" -ForegroundColor Green
    }
  }
} finally {
  Remove-Item Env:ASTRO_KS_PASS -ErrorAction SilentlyContinue
  Remove-Item Env:ASTRO_KEY_PASS -ErrorAction SilentlyContinue
  $StorePassword = $null
  $KeyPassword = $null
}
