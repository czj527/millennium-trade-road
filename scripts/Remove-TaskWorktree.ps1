[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9._-]+$')]
    [string]$TaskName,

    [string]$WorktreeRoot = '',
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot

if (-not (Test-Path -LiteralPath (Join-Path $repoRoot '.git'))) {
    throw "未找到 Git 仓库: $repoRoot"
}

if ([string]::IsNullOrWhiteSpace($WorktreeRoot)) {
    $WorktreeRoot = Join-Path (Split-Path -Parent $repoRoot) 'mtr-wt'
}

$wtPath = Join-Path $WorktreeRoot $TaskName
if (-not (Test-Path -LiteralPath $wtPath)) {
    throw "未找到目标 worktree 目录: $wtPath"
}

$dirty = git -C $wtPath status --porcelain
if ($dirty -and -not $Force) {
    throw "worktree 存在未提交改动，拒绝回收 ($wtPath)。如确认已备份或放弃改动请加 -Force`n$dirty"
}

if ($Force) {
    git -C $repoRoot worktree remove --force $wtPath
} else {
    git -C $repoRoot worktree remove $wtPath
}
if ($LASTEXITCODE -ne 0) {
    throw "移除 worktree 失败: $wtPath"
}

git -C $repoRoot worktree prune
Write-Host "已回收 worktree: $wtPath（分支与 docs/tasks 记录已保留）"
