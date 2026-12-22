# Compare two verified dashboard exports without displaying any private records.
param([string]$BeforeCsv, [string]$AfterCsv, [switch]$VirtualSavings)
$ErrorActionPreference = 'Stop'
if (-not $BeforeCsv) { $BeforeCsv = (Read-Host 'Path CSV SEBELUM migration').Trim().Trim('"') }
if (-not $AfterCsv) { $AfterCsv = (Read-Host 'Path CSV SESUDAH migration').Trim().Trim('"') }
if (-not (Test-Path -LiteralPath $BeforeCsv -PathType Leaf) -or
    -not (Test-Path -LiteralPath $AfterCsv -PathType Leaf)) {
    throw 'Kedua file CSV harus tersedia.'
}
$BeforeCsv = (Resolve-Path -LiteralPath $BeforeCsv).Path
$AfterCsv = (Resolve-Path -LiteralPath $AfterCsv).Path
if ($BeforeCsv -eq $AfterCsv) { throw 'Pilih dua file berbeda: sebelum dan sesudah migration.' }

Write-Host 'Memverifikasi snapshot SEBELUM ...'
& (Join-Path $PSScriptRoot 'verify-supabase-export.ps1') -CsvPath $BeforeCsv
Write-Host 'Memverifikasi snapshot SESUDAH ...'
& (Join-Path $PSScriptRoot 'verify-supabase-export.ps1') -CsvPath $AfterCsv
$before = @(Import-Csv -LiteralPath $BeforeCsv -Encoding UTF8)
$after = @(Import-Csv -LiteralPath $AfterCsv -Encoding UTF8)

function Get-ProtectedJson($row, [string[]]$excluded) {
    # Unchanged tables are compared as exact JSON text. For the two changed tables,
    # remove only the migration columns from each row before comparison.
    if (-not $excluded.Count) { return $row.records_json }
    $parsed = ConvertFrom-Json -InputObject $row.records_json -ErrorAction Stop
    $records = if ($null -eq $parsed) { @() } else { @($parsed) }
    foreach ($record in $records) {
        foreach ($key in $excluded) { $record.PSObject.Properties.Remove($key) }
    }
    return (ConvertTo-Json -InputObject @($records) -Compress -Depth 100)
}

$different = 0
foreach ($table in @('wallets', 'months', 'categories', 'transactions', 'recurring_templates', 'budget_templates')) {
    $old = $before | Where-Object { $_.section -ceq $table }
    $new = $after | Where-Object { $_.section -ceq $table }
    $excluded = @()
    if ($table -eq 'categories') { $excluded = if ($VirtualSavings) { @('virtual_saved_amount') } else { @('wallet_id', 'pocket_type') } }
    if ($table -eq 'transactions') { $excluded = if ($VirtualSavings) { @('from_virtual_saved_amount') } else { @('goal_type', 'from_saved_amount') } }
    $same = $old.row_count -eq $new.row_count -and
        (Get-ProtectedJson $old $excluded) -ceq (Get-ProtectedJson $new $excluded)
    if ($same) {
        Write-Host "$table : MATCH ($($old.row_count) rows)" -ForegroundColor Green
    } else {
        $different++
        Write-Host "$table : DIFF ($($old.row_count) -> $($new.row_count) rows)" -ForegroundColor Red
    }
}
if ($different -ne 0) { throw 'Snapshot berbeda. Hentikan deployment sampai perbedaan diperiksa.' }
if ($VirtualSavings) { Write-Host 'DATA_MATCH: keenam tabel cocok; hanya dua kolom virtual savings dikecualikan.' -ForegroundColor Green }
else { Write-Host 'DATA_MATCH: keenam tabel cocok; empat kolom migration dikecualikan.' -ForegroundColor Green }
Write-Host 'Metadata struktur dan token widget tidak termasuk perbandingan data ini.'
