# Starts the backend on http://localhost:4001 against the LOCAL load-test database (Docker), never Neon.
# Run from D:\Entrance_test:   .\scripts\loadtest\start-local-backend.ps1
$ErrorActionPreference = "Stop"

# Clear variables that can override backend\.env with bad values
Remove-Item Env:DOB_PEPPER, Env:SESSION_SECRET, Env:NODE_ENV -ErrorAction SilentlyContinue

docker start entrance-loadtest-pg | Out-Null
$pw = (docker inspect entrance-loadtest-pg --format '{{range .Config.Env}}{{println .}}{{end}}' | Select-String '^POSTGRES_PASSWORD=').Line.Split('=', 2)[1]
$db = "postgresql://aptitude:$pw@localhost:5434/loadtest2"
$env:DATABASE_URL = $db
$env:DIRECT_URL = $db
$env:PORT = "4001"
$env:LOGIN_IP_LIMIT = "100000"
$env:SIGNUP_IP_LIMIT = "100000"
$env:LOGIN_EMAIL_LIMIT = "1000"

Set-Location "$PSScriptRoot\..\..\backend"
Write-Host "Backend -> http://localhost:4001  (database: localhost:5434/loadtest2). Ctrl+C to stop."
node --env-file=.env --import tsx src/server.ts
