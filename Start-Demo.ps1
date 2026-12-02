$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    throw 'Node.js 24 or newer is required. Open this project in Codex or install Node.js 24.'
}
$version = [int]((& $node.Source --version).TrimStart('v').Split('.')[0])
if ($version -lt 24) {
    throw 'Install Node.js 24 or newer before starting ValueFindr.'
}
Write-Host 'Open http://127.0.0.1:4173 and select Open demo workspace.'
# Scope configuration to the child so the local demo never opens the live database.
& $node.Source -e "import {spawnSync} from 'node:child_process'; const checked=spawnSync(process.execPath,['server/main.mjs'],{stdio:'inherit',env:{...process.env,DEMO_DATA:'1',DATABASE_URL:'',ADMIN_EMAIL:'',ADMIN_PASSWORD:'',APP_ORIGIN:'',SECURE_COOKIES:'0',HOST:'127.0.0.1',PORT:'4173',SQLITE_PATH:'./data/demo.sqlite'}}); if(checked.error)throw checked.error; process.exitCode=checked.status??0;"
