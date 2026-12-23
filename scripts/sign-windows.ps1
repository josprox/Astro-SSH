<#
.SYNOPSIS
  Signs Windows executables/installers (.exe, .msi) for AstroSSH using the local
  PFX certificate and DPAPI password XML stored outside the repository.
#>
param(
  [Parameter(Mandatory = $true)]
  [string[]]$Path,

  [string]$CertDir = "C:\Users\joss\Documents\proyectos",
  [string]$PfxName = "Josprox-Windows-Pruebas.pfx",
  [string]$PasswordXmlName = "Josprox-Windows-Pruebas.password.xml",
  [string]$TimestampUrl = "http://timestamp.digicert.com"
)

$ErrorActionPreference = "Stop"

$pfxPath = Join-Path $CertDir $PfxName
$passXmlPath = Join-Path $CertDir $PasswordXmlName

if (-not (Test-Path -LiteralPath $pfxPath)) {
  throw "No se encontró el certificado PFX: $pfxPath"
}
if (-not (Test-Path -LiteralPath $passXmlPath)) {
  throw "No se encontró el archivo de contraseña XML: $passXmlPath"
}

$signtool = Get-Command signtool.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $signtool) {
  $signtool = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin" -Recurse -Filter signtool.exe -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match '\\x64\\signtool\.exe$' } |
    Sort-Object FullName -Descending |
    Select-Object -First 1 -ExpandProperty FullName
}
if (-not $signtool) {
  throw "No se encontró signtool.exe. Instala Windows SDK o agrégalo al PATH."
}

$imported = Import-Clixml -LiteralPath $passXmlPath
if ($imported -is [System.Security.SecureString]) {
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($imported)
  try { $plainPass = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
} elseif ($imported -is [pscredential]) {
  $plainPass = $imported.GetNetworkCredential().Password
} else {
  $plainPass = [string]$imported
}

try {
  foreach ($pattern in $Path) {
    $files = Get-Item -Path $pattern -ErrorAction Stop
    foreach ($file in $files) {
      Write-Host "Firmando: $($file.FullName)" -ForegroundColor Cyan
      & $signtool sign /f $pfxPath /p $plainPass /fd SHA256 /tr $TimestampUrl /td SHA256 $file.FullName
      if ($LASTEXITCODE -ne 0) {
        throw "Error al firmar $($file.FullName) (código $LASTEXITCODE)"
      }
      Write-Host "Firmado correctamente: $($file.Name)" -ForegroundColor Green
    }
  }
} finally {
  $plainPass = $null
}
