& {
  $ErrorActionPreference = "Stop"
  $from = "https://codeload.github.com/dgao93/t3-code-addon/zip/refs/heads/setup"
  $folder = Join-Path $env:USERPROFILE "T3 add-on setup"
  $me = New-Object Security.Principal.WindowsPrincipal ([Security.Principal.WindowsIdentity]::GetCurrent())
  $always = (Get-ItemProperty -LiteralPath "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System" -ErrorAction SilentlyContinue).EnableLUA -eq 0 -or $me.Identity.User.Value -like "*-500"
  if ($me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -and -not $always) {
    Write-Host "This window runs as administrator, and T3 would then too. Nothing was changed."
    Write-Host "Open PowerShell the normal way, not as administrator, and paste the line again."
    return
  }
  $said = "The setup could not be fetched"
  $then = "Check the internet connection and paste the line again."
  $work = Join-Path ([IO.Path]::GetTempPath()) ("t3-addon-" + [Guid]::NewGuid().ToString("N"))
  try {
    Write-Host "Getting the T3 add-on setup..."
    New-Item -ItemType Directory -Path $work | Out-Null
    (New-Object Net.WebClient).DownloadFile($from, (Join-Path $work "setup.zip"))
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $work "setup.zip"), (Join-Path $work "out"))
    $new = @(Get-ChildItem -LiteralPath (Join-Path $work "out") -Directory)
    if ($new.Count -ne 1 -or -not (Test-Path -LiteralPath (Join-Path $new[0].FullName "files\start.ps1") -PathType Leaf)) { throw "the download is not complete" }
    $said = "The setup was fetched, and could not be put in $folder"
    $then = "Close what is open from that folder, and paste the line again."
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    Get-ChildItem -LiteralPath $new[0].FullName -Force | Copy-Item -Destination $folder -Recurse -Force
  } catch {
    Write-Host "${said}: $($_.Exception.Message)"
    Write-Host "Nothing in T3 was changed. $then"
    return
  } finally {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
  }
  Write-Host "The setup folder is $folder. Keep it: Set up T3 add-on and Remove T3 add-on are in there."
  $shell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
  & $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $folder "files\start.ps1")
}
