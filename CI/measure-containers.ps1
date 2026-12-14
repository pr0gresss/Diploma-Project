param([string]$EnvFile = 'CI/.env')
$ErrorActionPreference = 'Stop'
$report = Join-Path $PWD ('container-measurements-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $report | Out-Null
function Docker-Checked { & docker @args; if ($LASTEXITCODE -ne 0) { throw 'Docker command failed' } }
Docker-Checked version | Out-File "$report/host.txt"
Docker-Checked compose version | Out-File "$report/host.txt" -Append
git rev-parse HEAD | Out-File "$report/host.txt" -Append
$targets = @(@('backend','CI/backend.Dockerfile','runtime'), @('migrate','CI/backend.Dockerfile','migrate'), @('frontend','CI/frontend.Dockerfile','runtime'), @('heroku-backend','CI/heroku/backend.Dockerfile','runtime'), @('heroku-migrate','CI/heroku/backend.Dockerfile','migrate'), @('heroku-tika','CI/heroku/tika.Dockerfile','runtime'))
foreach ($target in $targets) {
  $tag = 'container-review:' + $target[0]
  foreach ($mode in @('uncached','warm')) {
    $options = @(); if ($mode -eq 'uncached') { $options = @('--no-cache','--pull') }
    $elapsed = Measure-Command { Docker-Checked build @options --progress plain -f $target[1] --target $target[2] -t $tag . *> "$report/$($target[0])-$mode.log" }
    "$($target[0]),$mode,$($elapsed.TotalSeconds)" | Out-File "$report/build-times.csv" -Append
  }
  Docker-Checked image inspect $tag | Out-File "$report/$($target[0])-inspect.json"
  $bytes = [long](Docker-Checked image inspect $tag --format '{{.Size}}')
  if (($target[0] -in @('backend','heroku-backend') -and $bytes -ge 1000000000) -or ($target[0] -eq 'frontend' -and $bytes -ge 500000000)) { throw "Image size exceeds target: $tag" }
}
Docker-Checked compose --env-file $EnvFile config --quiet
Write-Output "Build evidence saved to $report. Uncached includes pull time but is not proof of a clean host. Follow MEASUREMENTS.md for isolated startup/load/shutdown experiments."
