[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9._-]+$')]
    [string]$TaskName,

    [string]$BranchPrefix = 'feat',
    [string]$BaseBranch = 'dev',
    [string]$WorktreeRoot = '',
    [switch]$ReuseBranch,
    [switch]$InstallDeps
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
$branchName = "$BranchPrefix/$TaskName"

if (Test-Path -LiteralPath $wtPath) {
    throw "目标 worktree 目录已存在: $wtPath"
}

$dirty = git -C $repoRoot status --porcelain
if ($dirty) {
    throw "主工作区存在未提交改动，请先整理/暂存后再开独立 worktree：`n$dirty"
}

git -C $repoRoot show-ref --verify --quiet "refs/heads/$BaseBranch"
if ($LASTEXITCODE -ne 0) {
    throw "基础分支不存在: $BaseBranch"
}

$baseSha = (git -C $repoRoot rev-parse $BaseBranch).Trim()

$branchExists = $false
git -C $repoRoot show-ref --verify --quiet "refs/heads/$branchName"
if ($LASTEXITCODE -eq 0) { $branchExists = $true }
if ($branchExists -and -not $ReuseBranch) {
    throw "分支 $branchName 已存在；如需复用请加 -ReuseBranch"
}

New-Item -ItemType Directory -Path $WorktreeRoot -Force | Out-Null

if ($branchExists) {
    git -C $repoRoot worktree add $wtPath $branchName
} else {
    git -C $repoRoot worktree add -b $branchName $wtPath $BaseBranch
}
if ($LASTEXITCODE -ne 0) {
    throw "创建 worktree 失败: $wtPath"
}

if ($InstallDeps) {
    Write-Host "正在安装前端依赖 ($wtPath)..."
    Push-Location $wtPath
    try {
        pnpm install --frozen-lockfile --prefer-offline
        if ($LASTEXITCODE -ne 0) {
            throw "pnpm install 失败: $wtPath"
        }
    } finally {
        Pop-Location
    }
}

Write-Host "已就绪独立任务 worktree:"
Write-Host "  路径: $wtPath"
Write-Host "  分支: $branchName (起点 $BaseBranch @ $baseSha)"
Write-Host "下一步: cd `"$wtPath`" ; 如未传 -InstallDeps 可按需运行 pnpm install --frozen-lockfile --prefer-offline"
