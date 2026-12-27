# umiRO on the local development server (Salem, 2026-12-27): the same game as the VPS, at http://localhost:4002 ("Play umiRO?").
# Run local-preview\launch.ps1 first (it starts the preview's WordPress and uHub API), then, from the repository root:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\local-preview\launch-umiro.ps1
# It makes umiro\.env once (random database and server passwords, like the VPS step in umiro/README.md), checks that the game data
# folder is there, and builds and starts the six umiRO containers on the preview's network (umiro/docker-compose.umiro.preview.yml).
# The first build takes 20 to 40 minutes. Stop it with:
#   docker compose -p umiro-preview -f umiro/docker-compose.umiro.yml -f umiro/docker-compose.umiro.preview.yml --env-file umiro/.env down
# (never "down -v": that would delete the preview's game accounts and characters).
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    function New-Secret([int]$bytes) {
        $buffer = New-Object byte[] $bytes
        [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
        return (($buffer | ForEach-Object { $_.ToString('x2') }) -join '')
    }
    $envFile = Join-Path (Get-Location) 'umiro\.env'
    if (-not (Test-Path $envFile)) {
        $lines = Get-Content 'umiro\.env.example'
        $lines = $lines | ForEach-Object {
            if ($_ -match '^(UMIRO_DB_ROOT_PASSWORD|UMIRO_DB_PASSWORD)=') { "$($Matches[1])=$(New-Secret 24)" }
            elseif ($_ -match '^(UMIRO_ODIN_SERVER_PASSWORD|UMIRO_LOKI_SERVER_PASSWORD|UMIRO_SALEM_SERVER_PASSWORD)=') { "$($Matches[1])=$(New-Secret 10)" }
            else { $_ }
        }
        Set-Content -Path $envFile -Value $lines -Encoding ascii
        Write-Output 'Made umiro\.env with new random passwords (it stays on this computer; git ignores it).'
    }
    # The game data folder (data.grf, DATA.INI, System\ and data\ with the English translation; umiro/README.md "Game data files").
    $dataLine = Select-String -Path $envFile -Pattern '^UMIRO_CLIENT_DATA=(.+)$' | Select-Object -First 1
    if (-not $dataLine) {
        throw 'Add a line UMIRO_CLIENT_DATA=C:\path\to\umiro-client-data to umiro\.env (the folder with data.grf; see umiro/README.md "Game data files").'
    }
    $dataDir = $dataLine.Matches[0].Groups[1].Value.Trim()
    if (-not (Test-Path (Join-Path $dataDir 'data.grf'))) {
        throw "No data.grf in $dataDir. Put the game data there first (umiro/README.md, Game data files)."
    }
    & docker network inspect uminion-preview_default *> $null
    if ($LASTEXITCODE -ne 0) { throw 'The preview is not running. Run local-preview\launch.ps1 first.' }
    & docker compose -p umiro-preview -f umiro/docker-compose.umiro.yml -f umiro/docker-compose.umiro.preview.yml --env-file umiro/.env up -d --build
    if ($LASTEXITCODE -ne 0) { throw 'umiRO did not start. Check: docker compose -p umiro-preview -f umiro/docker-compose.umiro.yml -f umiro/docker-compose.umiro.preview.yml --env-file umiro/.env logs --tail 50' }
    Write-Output 'umiRO is starting on the development server. In about 2 minutes, open http://localhost:4002/ and press "Play umiRO?".'
} finally {
    Pop-Location
}
