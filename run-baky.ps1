$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$exe = Join-Path $root '.build\electron\Baky Code.exe'

if (-not (Test-Path $exe)) {
	throw "Missing executable: $exe"
}

Get-Process 'Baky Code' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1

$env:NODE_ENV = 'development'
$env:VSCODE_DEV = '1'
$env:VSCODE_CLI = '1'
$env:ELECTRON_ENABLE_LOGGING = '1'
$env:ELECTRON_ENABLE_STACK_DUMPING = '1'

Start-Process -FilePath $exe -WorkingDirectory $root -ArgumentList @(
	'.',
	'--disable-extension=vscode.vscode-api-tests',
	'--disable-gpu',
	'--user-data-dir',
	'.tmp-user-data-baky-devrun',
	'--new-window'
)
