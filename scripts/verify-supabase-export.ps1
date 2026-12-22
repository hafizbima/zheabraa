# Check the downloaded browser-only snapshot locally without exposing its data.
param([string]$CsvPath)
$ErrorActionPreference = 'Stop'
if (-not $CsvPath) { $CsvPath = (Read-Host 'Path file CSV hasil export SQL Editor').Trim().Trim('"') }
if (-not (Test-Path -LiteralPath $CsvPath -PathType Leaf)) { throw 'File CSV tidak ditemukan.' }

$rows = @(Import-Csv -LiteralPath $CsvPath -Encoding UTF8)
$expected = @('wallets', 'months', 'categories', 'transactions', 'recurring_templates',
  'budget_templates', '_policies', '_columns', '_migration_functions')
if ($rows.Count -ne $expected.Count) { throw 'Jumlah bagian snapshot salah atau export terpotong.' }
$md5 = [System.Security.Cryptography.MD5]::Create()
try {
    foreach ($section in $expected) {
        $matches = @($rows | Where-Object { $_.section -ceq $section })
        if ($matches.Count -ne 1) { throw "Bagian $section hilang atau duplikat." }
        $row = $matches[0]
        # The checksum covers the exact UTF-8 JSON text emitted by the database.
        $hash = [BitConverter]::ToString($md5.ComputeHash([Text.Encoding]::UTF8.GetBytes([string]$row.records_json))).Replace('-', '').ToLowerInvariant()
        if ($hash -ne $row.export_checksum) { throw "Checksum $section tidak cocok; export mungkin terpotong." }
        $records = ConvertFrom-Json -InputObject $row.records_json -ErrorAction Stop
        $actualCount = if ($null -eq $records) { 0 } else { @($records).Count }
        if ($actualCount -ne [long]$row.row_count) { throw "Jumlah data $section tidak cocok." }
        Write-Host "$section : $($row.row_count) records - OK"
    }
    Write-Host 'SNAPSHOT_OK: 9 bagian, jumlah data dan checksum cocok.' -ForegroundColor Green
    Write-Host 'Ini bukan full database dump. Restore aktual belum diuji.'
} finally {
    $md5.Dispose()
}
