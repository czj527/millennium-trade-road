[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9_-]+$')]
    [string]$TaskId,

    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-z0-9][a-z0-9-]*$')]
    [string]$Slug,

    [Parameter(Mandatory = $true)]
    [string]$Title,

    [ValidateSet('feat', 'fix', 'docs', 'refactor', 'test', 'chore')]
    [string]$BranchPrefix = 'feat',

    [string]$BaseBranch = 'dev',
    [switch]$CreateBranch
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$branchName = "$BranchPrefix/$Slug"
$taskFolderName = "$TaskId-$Slug"
$taskDir = Join-Path (Join-Path $repoRoot 'docs\tasks') $taskFolderName

if (Test-Path -LiteralPath $taskDir) {
    throw "任务目录已存在: $taskDir"
}

if ($CreateBranch) {
    $dirty = git -C $repoRoot status --porcelain
    if ($dirty) {
        throw "当前工作区有未提交改动，无法自动建分支：`n$dirty"
    }
    git -C $repoRoot show-ref --verify --quiet "refs/heads/$BaseBranch"
    if ($LASTEXITCODE -ne 0) {
        throw "基础分支不存在: $BaseBranch"
    }
    git -C $repoRoot checkout -b $branchName $BaseBranch
    if ($LASTEXITCODE -ne 0) {
        throw "创建分支失败: $branchName"
    }
}

New-Item -ItemType Directory -Path $taskDir -Force | Out-Null

$briefContent = @"
# BRIEF｜$TaskId · $Title

- **分配分支**：``$branchName``（严禁切换或合入 ``dev``/``main``，严禁 ``git push``）
- **关联规范**：``docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md``｜**规则正本**：``AGENTS.md @ v2.0``

## 1. 目标（做完后能观察到什么）
1. （填写本单可观察/可测交付目标 1）
2. （填写交付目标 2）

## 2. 写域白名单与只读禁区
- **允许修改**：
  - ``src/...``
  - ``tests/...``
- **禁止修改**：白名单以外所有文件、``.secrets/``、``AGENTS.md``；``src/engine/`` 严禁引入 React / DOM / MapLibre 或硬编码具体剧本 ID。

## 3. 冻结接口 / 数值契约（严禁擅自改名或删改旧字段）
``````ts
// 贴入本单已冻结的类型、DSL 或函数签名
``````

## 4. 明确不做 & 遇歧义处理
- 本期不做：（填写明确排除范围）
- 如发现与契约冲突、需改未列出的文件、或数值存在歧义：**立即停止并把细节写进 ``REPORT.md`` 的 ``待拍板事项（BLOCKERS）``**，不要擅自发挥。

## 5. 交卷硬门禁与输出
- 提交信息格式：``<type>(<scope>): <中文简述>``（≤50 字，结尾无句号）
- 必须实跑并记录到 ``docs/tasks/$taskFolderName/REPORT.md``：
  1. ``pnpm run check``（若尚无 ``package.json`` 则跑 ``node scripts/check_repo.mjs``）
  2. （若修改了 ``src/ui/``、``src/map/``、``src/styles/``）``pnpm run smoke``
"@

$reportContent = @"
# REPORT｜$TaskId · 执行回执

- **执行端 / 模型**：Zcode（DeepSeek）｜**分支与最新提交**：``$branchName @ <COMMIT_SHA>``
- **完成状态**：待实施

## 1. 改动文件清单
- （填写改了哪些文件及改动摘要）

## 2. 门禁实测原始结果（必须为最后一次编辑后运行）
- ``pnpm run check`` / ``node scripts/check_repo.mjs``：未验
- ``pnpm run smoke``：未验

## 3. 架构与红线核对
- ``src/engine/`` 零 DOM/React/MapLibre 且零剧本硬编码：待核对
- 未访城镇 ``fog`` 零泄价 / 隐性 NPC 交情零进度条：待核对
- ``lifeTracks`` 零强制 & 零系统 Emoji 图标：待核对

## 4. 待拍板事项（BLOCKERS，无则写“无”）
- 无

## 5. 未验项与交接建议
- 待补充
"@

$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
[System.IO.File]::WriteAllText((Join-Path $taskDir 'BRIEF.md'), $briefContent, $utf8NoBom)
[System.IO.File]::WriteAllText((Join-Path $taskDir 'REPORT.md'), $reportContent, $utf8NoBom)

Write-Host "✅ 已生成任务包: docs/tasks/$taskFolderName/"
if ($CreateBranch) {
    Write-Host "✅ 已创建并切换到分支: $branchName"
}
Write-Host ""
Write-Host "====== 可直接复制给 Zcode 的派单指令 ======"
Write-Host "请先阅读根目录 AGENTS.md，再严格按照 docs/tasks/$taskFolderName/BRIEF.md 在分支 $branchName 上实施。"
Write-Host "改动仅限 BRIEF 授权的文件白名单；如遇到文档未写明的接口/字段/数值歧义，立刻停止并在 docs/tasks/$taskFolderName/REPORT.md 的「待拍板事项（BLOCKERS）」说明，不要自行拍板。"
Write-Host "完成后必须跑通 node scripts/check_repo.mjs（Phase 0 起改为 pnpm run check；若涉及 src/ui、src/map 或 src/styles 须加跑 pnpm run smoke 并附上截图路径），将改动清单、命令原始输出与未验项写入 docs/tasks/$taskFolderName/REPORT.md。"
Write-Host "严禁合并 dev/main，也严禁执行 git push。"
