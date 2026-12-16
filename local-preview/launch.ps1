$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    foreach ($frontend in @('includes\uhub', 'includes\pantry-finder')) {
        Push-Location $frontend
        try {
            & npm.cmd run build
            if ($LASTEXITCODE -ne 0) { throw "Frontend build failed: $frontend" }
        } finally {
            Pop-Location
        }
    }
    # 22.008 (Quest 70): the preview's sign-in secret lives in the git-ignored .env file, not in the public repo.
    # Made once with a random value; delete the PREVIEW_JWT_SECRET line to get a new one (everyone in the preview signs in again).
    $envFile = Join-Path (Get-Location) '.env'
    if (-not ((Test-Path $envFile) -and (Select-String -Path $envFile -Pattern '^PREVIEW_JWT_SECRET=.{32,}' -Quiet))) {
        $bytes = New-Object byte[] 48
        [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        $secret = [Convert]::ToBase64String($bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=')
        Add-Content -Path $envFile -Value "PREVIEW_JWT_SECRET=$secret" -Encoding ascii
    }
    & docker compose -f docker-compose.preview.yml up -d --build --wait
    if ($LASTEXITCODE -ne 0) { throw 'Local preview startup failed. Check docker compose -f docker-compose.preview.yml logs.' }
    & docker compose -f docker-compose.preview.yml run --rm wp-cli wp core is-installed
    if ($LASTEXITCODE -ne 0) {
        & docker compose -f docker-compose.preview.yml run --rm wp-cli wp core install --url=http://localhost:4002 --title=UminionPreview --admin_user=preview-admin --admin_password=local-preview-only --admin_email=preview@example.invalid --skip-email
        if ($LASTEXITCODE -ne 0) { throw 'Local WordPress installation failed.' }
    }
    & docker compose -f docker-compose.preview.yml run --rm wp-cli wp theme is-installed astra
    if ($LASTEXITCODE -ne 0) {
        & docker compose -f docker-compose.preview.yml run --rm wp-cli wp theme install astra
        if ($LASTEXITCODE -ne 0) { throw 'Astra parent-theme installation failed.' }
    }
    & docker compose -f docker-compose.preview.yml run --rm wp-cli wp theme activate astra-child
    if ($LASTEXITCODE -ne 0) { throw 'Local child-theme activation failed.' }
    # README 21.015 (V3.06, Salem S): the preview gets WooCommerce and the Stripe gateway too (the image carries copies; see
    # Dockerfile.preview). Stripe stays without keys here, so it can't take real money; test orders use Cash on delivery.
    foreach ($plugin in @('woocommerce', 'woocommerce-gateway-stripe')) {
        & docker compose -f docker-compose.preview.yml run --rm wp-cli wp plugin is-installed $plugin
        if ($LASTEXITCODE -ne 0) {
            & docker compose -f docker-compose.preview.yml run --rm wp-cli wp plugin install $plugin
            if ($LASTEXITCODE -ne 0) { throw "Plugin installation failed: $plugin" }
        }
        & docker compose -f docker-compose.preview.yml run --rm wp-cli wp plugin is-active $plugin
        if ($LASTEXITCODE -ne 0) {
            & docker compose -f docker-compose.preview.yml run --rm wp-cli wp plugin activate $plugin
            if ($LASTEXITCODE -ne 0) { throw "Plugin activation failed: $plugin" }
        }
    }
    $response = Invoke-WebRequest -Uri 'http://localhost:4002/' -UseBasicParsing -TimeoutSec 30
    if ($response.StatusCode -ne 200) { throw 'Local preview did not respond successfully.' }
    $bundle = Invoke-WebRequest -Uri 'http://localhost:4002/uhub/dist/uhub.js' -UseBasicParsing -TimeoutSec 30
    if ($bundle.StatusCode -ne 200 -or -not $bundle.Content.Contains('Coming Soon This Week!!!')) {
        throw 'Local preview is not serving the expected Testing002 frontend bundle.'
    }
    Write-Output 'Testing002 live preview is ready: http://localhost:4002/ (refresh the shared browser).'
} finally {
    Pop-Location
}
