[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$containerName = "deras-db-test-$([guid]::NewGuid().ToString('N').Substring(0, 10))"
$image = 'postgis/postgis:16-3.4'

function Invoke-DbTestCommand {
  param([string[]]$Arguments)
  & docker @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Docker command failed ($LASTEXITCODE): docker $($Arguments -join ' ')"
  }
}

try {
  Write-Host "Starting disposable DERAS database ($image)..."
  Invoke-DbTestCommand -Arguments @(
    'run', '--detach', '--name', $containerName,
    '--env', 'POSTGRES_USER=postgres',
    '--env', 'POSTGRES_PASSWORD=deras_test',
    '--env', 'POSTGRES_DB=deras_test',
    $image
  ) | Out-Null

  $ready = $false
  for ($attempt = 1; $attempt -le 60; $attempt++) {
    & docker exec $containerName pg_isready -U postgres -d deras_test 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
      $ready = $true
      break
    }
    Start-Sleep -Seconds 1
  }

  if (-not $ready) {
    & docker logs $containerName
    throw 'PostgreSQL did not become ready within 60 seconds.'
  }

  $files = [ordered] @{
    (Join-Path $root 'supabase/tests/00_test_bootstrap.sql') = '/tmp/00_test_bootstrap.sql'
  }
  $migrations = Get-ChildItem (Join-Path $root 'supabase/migrations') -Filter '*.sql' | Sort-Object Name
  $idx = 1
  foreach ($m in $migrations) {
    $files[$m.FullName] = ("/tmp/{0:D2}_{1}" -f $idx, $m.Name)
    $idx += 1
  }
  $files[(Join-Path $root 'supabase/seed.sql')] = '/tmp/90_seed.sql'
  $files[(Join-Path $root 'supabase/tests/risk_logic.sql')] = '/tmp/99_tests.sql'

  foreach ($source in $files.Keys) {
    Invoke-DbTestCommand -Arguments @('cp', $source, "${containerName}:$($files[$source])")
  }

  foreach ($sqlFile in $files.Values) {
    Write-Host "Running $sqlFile"
    Invoke-DbTestCommand -Arguments @(
      'exec', $containerName,
      'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'deras_test',
      '-f', $sqlFile
    )
  }

  Write-Host 'DERAS database validation completed successfully.' -ForegroundColor Green
}
catch {
  Write-Host 'DERAS database container diagnostics:' -ForegroundColor Yellow
  & docker inspect $containerName --format '{{json .State}}' 2>$null
  & cmd.exe /c "docker logs $containerName 2>&1"
  throw
}
finally {
  & docker rm --force $containerName 2>$null | Out-Null
}
