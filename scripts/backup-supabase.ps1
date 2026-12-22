# Native PostgreSQL backup for Zheabraa on Windows. No Docker or local server.
# Back up the public schema (the schema affected by the financial migration).
# Never paste the database password into this script, a URI, or the chat.
[CmdletBinding()]
param(
    [string]$PostgresBin
)

$ErrorActionPreference = 'Stop'

if (-not $PostgresBin) {
    $dumpCommand = Get-Command pg_dump.exe -ErrorAction SilentlyContinue
    if ($dumpCommand) {
        $PostgresBin = Split-Path -Parent $dumpCommand.Source
    } else {
        $PostgresBin = (Read-Host 'Path folder bin PostgreSQL (berisi pg_dump.exe dan pg_restore.exe)').Trim().Trim('"')
    }
}
if (-not $PostgresBin) { throw 'Folder bin PostgreSQL belum dipilih.' }
$dump = Join-Path $PostgresBin 'pg_dump.exe'
$restore = Join-Path $PostgresBin 'pg_restore.exe'
if (-not (Test-Path -LiteralPath $dump -PathType Leaf) -or
    -not (Test-Path -LiteralPath $restore -PathType Leaf)) {
    throw 'pg_dump.exe atau pg_restore.exe tidak ditemukan. Gunakan binary PostgreSQL yang sesuai versi server.'
}

$dbHost = (Read-Host 'Host dari Connect > Session pooler (tanpa https atau port)').Trim()
$dbUser = (Read-Host 'User dari Session pooler (postgres.PROJECT_REF)').Trim()
if ($dbHost -notmatch '^[a-zA-Z0-9.-]+\.pooler\.supabase\.com$' -or
    $dbUser -notmatch '^postgres\.[a-z0-9]+$') {
    throw 'Gunakan Host dan User dari Session pooler Supabase, bukan URL aplikasi atau connection string lengkap.'
}
$certificate = (Read-Host 'Path file SSL root certificate dari Database Settings').Trim().Trim('"')
if (-not (Test-Path -LiteralPath $certificate -PathType Leaf)) {
    throw 'SSL root certificate tidak ditemukan.'
}
$certificate = (Resolve-Path -LiteralPath $certificate).Path

# Keep plaintext financial records out of the repository and cloud-synced Documents.
$backupDir = Join-Path $env:LOCALAPPDATA 'Zheabraa\Backups'
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$archive = Join-Path $backupDir "zheabraa-public-$stamp.dump"
$partial = "$archive.partial"
if ((Test-Path -LiteralPath $archive) -or (Test-Path -LiteralPath $partial)) {
    throw 'File backup sudah ada; jalankan kembali untuk nama baru.'
}

$oldSslMode = $env:PGSSLMODE
$oldSslCert = $env:PGSSLROOTCERT
try {
    $env:PGSSLMODE = 'verify-full'
    $env:PGSSLROOTCERT = $certificate
    Write-Host 'Masukkan database password saat pg_dump meminta Password (tidak ditampilkan).'
    & $dump --host=$dbHost --port=5432 --username=$dbUser --dbname=postgres --password --schema=public --format=custom --file=$partial
    if ($LASTEXITCODE -ne 0) { throw 'pg_dump gagal. Jangan lanjutkan migrasi.' }
    if (-not (Test-Path -LiteralPath $partial -PathType Leaf) -or
        (Get-Item -LiteralPath $partial).Length -le 0) {
        throw 'Backup kosong atau tidak ditemukan.'
    }

    $toc = & $restore --list $partial
    if ($LASTEXITCODE -ne 0) { throw 'Daftar isi backup tidak dapat dibaca.' }
    foreach ($table in @('wallets', 'months', 'categories', 'transactions', 'recurring_templates', 'budget_templates')) {
        if (-not ($toc -match "\bTABLE public $table\s") -or
            -not ($toc -match "\bTABLE DATA public $table\s")) {
            throw "Backup tidak berisi definisi dan data tabel $table."
        }
    }
    # Read/decompress the archive without executing SQL or emitting financial data.
    & $restore --file=NUL $partial
    if ($LASTEXITCODE -ne 0) { throw 'Isi backup tidak dapat dibaca seluruhnya.' }

    Move-Item -LiteralPath $partial -Destination $archive
    $hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
    Write-Host ''
    Write-Host 'BACKUP_OK: archive public schema terbaca; 6 tabel dan data terdaftar.' -ForegroundColor Green
    Write-Host "File: $archive"
    Write-Host "Ukuran: $((Get-Item -LiteralPath $archive).Length) bytes"
    Write-Host "SHA256: $hash"
    Write-Host 'Simpan salinan secara privat. Restore aktual belum diuji.'
} finally {
    $env:PGSSLMODE = $oldSslMode
    $env:PGSSLROOTCERT = $oldSslCert
}
