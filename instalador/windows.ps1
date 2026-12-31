# Busca Node 24 o posterior; si falta, ofrece descargar el oficial dentro de .runtime\.
# No pide permisos de administrador ni cambia nada fuera de esta carpeta.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$mirror = 'https://nodejs.org/dist/latest-v24.x'
$local = Join-Path $root '.runtime\node\node.exe'

function Test-Node($path) {
  if (-not $path -or -not (Test-Path -LiteralPath $path)) { return $false }
  try { return ((& $path -p 'Number(process.versions.node.split(String.fromCharCode(46))[0]) >= 24') -eq 'true') } catch { return $false }
}

function Get-Node {
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
  Write-Host ''
  Write-Host '  A tu equipo le falta Node.js, el motor que usa Monoficina.'
  Write-Host '  Podemos descargar la versión oficial de nodejs.org (unos 40 MB) y guardarla'
  Write-Host '  dentro de la carpeta de Monoficina, sin tocar el resto de tu equipo.'
  Write-Host ''
  $answer = Read-Host '  ¿Descargarla ahora? [S/n]'
  if ($answer -match '^[nN]') { throw 'No se descargó nada. También puedes instalar Node 24 desde https://nodejs.org' }

  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('monitos-' + [Guid]::NewGuid())
  New-Item -ItemType Directory -Path $tmp | Out-Null
  try {
    $sums = Join-Path $tmp 'sums.txt'
    Invoke-WebRequest -UseBasicParsing -Uri "$mirror/SHASUMS256.txt" -OutFile $sums
    $line = Get-Content -LiteralPath $sums | Where-Object { $_ -match "  node-v[0-9.]+-win-$arch\.zip$" } | Select-Object -First 1
    if (-not $line) { throw 'No encontramos una versión de Node para este equipo.' }
    $hash, $file = $line -split '\s+'
    $zip = Join-Path $tmp $file
    Write-Host "  Descargando $file. Puede tardar unos minutos."
    Invoke-WebRequest -UseBasicParsing -Uri "$mirror/$file" -OutFile $zip
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $hash) { throw 'El archivo descargado no coincide con el oficial. No se instaló nada.' }
    Expand-Archive -LiteralPath $zip -DestinationPath $tmp
    $runtime = Join-Path $root '.runtime'
    New-Item -ItemType Directory -Force -Path $runtime | Out-Null
    $target = Join-Path $runtime 'node'
    if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
    Move-Item -LiteralPath (Join-Path $tmp ([IO.Path]::GetFileNameWithoutExtension($file))) -Destination $target
  } finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
}

try {
  $found = Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1
  $node = if ($found) { $found.Source } else { $null }
  if (-not (Test-Node $node)) {
    if (-not (Test-Node $local)) { Get-Node }
    if (-not (Test-Node $local)) { throw 'Node se descargó, pero no funciona en este equipo. Instala Node 24 desde https://nodejs.org' }
    $node = $local
  }
  & $node 'bin\monoficina.mjs'
  exit $LASTEXITCODE
} catch {
  Write-Host ''
  Write-Host "  $($_.Exception.Message)"
  Write-Host ''
  exit 1
}
