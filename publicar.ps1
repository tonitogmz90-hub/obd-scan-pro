# OBD Scan Pro — publicación en GitHub Pages con un clic.
# 1) Inicia sesión en GitHub (solo la primera vez, en tu navegador)
# 2) Crea el repositorio "obd-scan-pro" y sube el código
# 3) Activa GitHub Pages y te da la URL https para el teléfono
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path -Parent $MyInvocation.MyCommand.Path)

# Localiza gh.exe aunque la consola sea vieja y no tenga el PATH actualizado
$gh = 'gh'
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    $candidate = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
    if (Test-Path $candidate) { $gh = $candidate }
    else { Write-Host 'No encuentro GitHub CLI (gh). Instálalo con: winget install GitHub.cli'; pause; exit 1 }
}

$repo = 'obd-scan-pro'

# --- 1. Sesión ---------------------------------------------------------------
& $gh auth status -h github.com 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host ''
    Write-Host '=== Inicia sesion en GitHub ==============================' -ForegroundColor Cyan
    Write-Host 'Se va a abrir tu navegador. Copia el codigo que aparece aqui'
    Write-Host 'abajo, pegalo en la pagina de GitHub y autoriza.'
    Write-Host '==========================================================='
    & $gh auth login --hostname github.com --git-protocol https --web
    if ($LASTEXITCODE -ne 0) { Write-Host 'No se completo el inicio de sesion.'; pause; exit 1 }
}
$user = (& $gh api user --jq .login).Trim()
Write-Host "Sesion iniciada como: $user" -ForegroundColor Green

# --- 2. Repositorio + push ---------------------------------------------------
& $gh repo view "$user/$repo" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Creando repositorio publico $user/$repo..."
    & $gh repo create $repo --public --source . --remote origin --push
    if ($LASTEXITCODE -ne 0) { Write-Host 'Fallo la creacion del repositorio.'; pause; exit 1 }
} else {
    if (-not (git remote | Select-String -Quiet '^origin$')) { git remote add origin "https://github.com/$user/$repo.git" }
    Write-Host 'Subiendo cambios...'
    git push -u origin main
}

# --- 3. GitHub Pages ---------------------------------------------------------
& $gh api "repos/$user/$repo/pages" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Activando GitHub Pages...'
    & $gh api "repos/$user/$repo/pages" -X POST -f 'source[branch]=main' -f 'source[path]=/' | Out-Null
}

$url = "https://$user.github.io/$repo/"
Write-Host ''
Write-Host '=== LISTO ================================================' -ForegroundColor Green
Write-Host "Tu app quedara disponible en 1-2 minutos en:"
Write-Host "  $url" -ForegroundColor Cyan
Write-Host ''
Write-Host 'En el iPhone: instala el navegador "Bluefy" (App Store) y'
Write-Host 'abre esa direccion ahi. En Android: abrela en Chrome normal.'
Write-Host '=========================================================='
Start-Process $url
pause
