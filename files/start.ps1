param(
  [switch]$Remove,
  [string[]]$Folders = @("$env:LOCALAPPDATA\Programs\Python", "$env:ProgramFiles", "$env:SystemDrive\"),
  [string[]]$Registry = @("HKCU:\Software\Python\PythonCore", "HKLM:\Software\Python\PythonCore")
)
$ErrorActionPreference = "SilentlyContinue"

function Test-Python($exe) {
  if (-not $exe -or $exe -like "*\WindowsApps\*" -or -not (Test-Path -LiteralPath $exe -PathType Leaf)) { return $false }
  if (-not (Test-Path -LiteralPath (Join-Path (Split-Path $exe) "pythonw.exe"))) { return $false }
  & $exe -I -c "import sys, sqlite3, ctypes, ssl; sys.exit(0 if sys.version_info >= (3, 12) and sys.maxsize > 2 ** 32 else 1)" 2>$null | Out-Null
  return $LASTEXITCODE -eq 0
}

function Find-Python {
  $found = @()
  $used = Join-Path $env:USERPROFILE ".startup-helpers\t3-addon-updater\python.txt"
  if (Test-Path -LiteralPath $used) { $found += (Get-Content -LiteralPath $used -Raw -Encoding UTF8).Trim() }
  foreach ($root in $Registry) {
    foreach ($version in @(Get-ChildItem -Path $root | Sort-Object { [int](($_.PSChildName -replace '^\d+\.?', '' -replace '\D.*$', '') + '') })) {
      $place = Get-Item -LiteralPath (Join-Path $version.PSPath "InstallPath")
      if ($place) {
        $exe = $place.GetValue("ExecutablePath")
        if (-not $exe -and $place.GetValue("")) { $exe = Join-Path $place.GetValue("") "python.exe" }
        $found += $exe
      }
    }
  }
  foreach ($root in $Folders) {
    foreach ($folder in @(Get-ChildItem -LiteralPath $root -Directory -Filter "Python3*")) { $found += Join-Path $folder.FullName "python.exe" }
  }
  foreach ($exe in $found) { if (Test-Python $exe) { return $exe } }
  return $null
}

if ($Remove -and -not (Test-Path -LiteralPath (Join-Path $env:USERPROFILE ".startup-helpers\t3-addon-updater") -PathType Container)) {
  Write-Host "The add-on was not set up on this PC. Nothing to do."
  exit 0
}
$python = Find-Python
if (-not $python) {
  Write-Host "Python is missing on this PC. Installing it. This takes about 2 minutes..."
  $winget = Join-Path $env:LOCALAPPDATA "Microsoft\WindowsApps\winget.exe"
  if (-not (Test-Path -LiteralPath $winget)) { $winget = (Get-Command winget -CommandType Application | Select-Object -First 1).Source }
  if ($winget) { & $winget install --exact --id Python.Python.3.12 --source winget --scope user --silent --accept-package-agreements --accept-source-agreements | Out-Host }
  $python = Find-Python
  if (-not $python) {
    Write-Host ""
    Write-Host "Python could not be installed. Nothing else was changed."
    Write-Host "Install Python 3.12 from python.org, then open Set up T3 add-on in the setup folder."
    exit 1
  }
}
$more = @()
if ($Remove) { $more += "--remove" }
& $python -I -B (Join-Path $PSScriptRoot "setup_t3_addon.py") @more
exit $LASTEXITCODE
