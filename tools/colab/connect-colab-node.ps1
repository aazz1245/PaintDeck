<#
.SYNOPSIS
    一键连接 / 切换 / 远程关机 Google Colab L4 节点到本机繪匣 PaintDeck（零改动源码方案 A）。
.EXAMPLE
    # 连接 Colab L4 节点并自动将 moss + krea2 家族绑定到 Colab
    pwsh -NoProfile -ExecutionPolicy Bypass -File connect-colab-node.ps1 -Url "https://xxx.trycloudflare.com" -Token "pd_colab_xxx"

    # 查看当前 Colab L4 运行时状态与剩余闲置倒计时
    pwsh -NoProfile -ExecutionPolicy Bypass -File connect-colab-node.ps1 -Status

    # 一键远程关闭 Colab L4 运行时（立刻停扣计算单元）并将 PaintDeck 切回本地显卡
    pwsh -NoProfile -ExecutionPolicy Bypass -File connect-colab-node.ps1 -Shutdown

    # 仅禁用 Colab 节点切回本地（不发远程关机）
    pwsh -NoProfile -ExecutionPolicy Bypass -File connect-colab-node.ps1 -Disable
#>
param(
    [string]$Url = '',
    [string]$Token = '',
    [switch]$Shutdown,
    [switch]$Disable,
    [switch]$Status,
    [switch]$NoBind,
    [ValidateSet('', 'local', 'colab')]
    [string]$Route = '',
    [int]$BridgePort = 18188,
    [string]$Proxy = 'http://127.0.0.1:7897',
    [string]$PaintDeckUrl = 'http://127.0.0.1:8190',
    [string]$PythonExe = 'E:\AI\ComfyUI-aki\ComfyUI-aki-v1.6\python\python.exe'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ScriptDir  = $PSScriptRoot -replace '^\\\\\?\\', ''
$NodeName   = 'Colab L4 GPU'
$BridgeUrl  = "http://127.0.0.1:$BridgePort"
$BridgePy   = Join-Path $ScriptDir 'colab_local_bridge.py'
$StateFile  = Join-Path $ScriptDir '.colab_bridge_state.json'

function Stop-LocalBridge {
    if (Test-Path -LiteralPath $StateFile) {
        try {
            $st = Get-Content -LiteralPath $StateFile -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($st.pid) {
                Stop-Process -Id $st.pid -Force -ErrorAction SilentlyContinue
            }
        } catch {}
    }
    Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match 'colab_local_bridge\.py' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Update-PaintDeckNode {
    param([bool]$EnableNode, [bool]$BindFamilies)
    try {
        $ov = Invoke-RestMethod -Uri "$PaintDeckUrl/api/nodes" -TimeoutSec 5 -NoProxy
    } catch {
        Write-Warning "本机繪匣 PaintDeck ($PaintDeckUrl) 未运行，跳过自动注册 PaintDeck 节点。请启动 anima-app.exe 后重跑本脚本。"
        return
    }

    $nodes = @()
    $existingId = $null
    foreach ($n in $ov.nodes) {
        if ($n.id -eq 'main') { continue }
        if ($n.name -eq $NodeName -or $n.url -eq $BridgeUrl) {
            $existingId = $n.id
            $nodes += [ordered]@{
                id      = $n.id
                kind    = 'remote'
                name    = $NodeName
                url     = $BridgeUrl
                enabled = $EnableNode
            }
        } else {
            $item = [ordered]@{
                id      = $n.id
                kind    = $n.kind
                name    = $n.name
                url     = $n.url
                enabled = [bool]$n.enabled
                args    = if ($n.args) { $n.args } else { '' }
            }
            if ($null -ne $n.gpu) { $item.gpu = $n.gpu }
            $nodes += $item
        }
    }

    if (-not $existingId) {
        $nodes += [ordered]@{
            kind    = 'remote'
            name    = $NodeName
            url     = $BridgeUrl
            enabled = $EnableNode
        }
    }

    # 先保存节点以拿到新建节点的 id
    $payload1 = @{ nodes = $nodes } | ConvertTo-Json -Depth 6
    Invoke-RestMethod -Method Post -Uri "$PaintDeckUrl/api/nodes" -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($payload1)) -TimeoutSec 8 -NoProxy | Out-Null

    # 读回确认节点 id，并按需绑定/解绑 moss 与 krea2
    $ov2 = Invoke-RestMethod -Uri "$PaintDeckUrl/api/nodes" -TimeoutSec 5 -NoProxy
    $colabNode = $ov2.nodes | Where-Object { $_.name -eq $NodeName -or $_.url -eq $BridgeUrl } | Select-Object -First 1
    if (-not $colabNode) { return }

    $bind = @{}
    if ($ov2.bind) {
        foreach ($prop in $ov2.bind.PSObject.Properties) {
            $bind[$prop.Name] = @($prop.Value)
        }
    }

    if ($EnableNode -and $BindFamilies) {
        $bind['moss']  = @($colabNode.id)
        $bind['krea2'] = @($colabNode.id)
    } else {
        foreach ($fam in @('moss', 'krea2')) {
            if ($bind.ContainsKey($fam)) {
                $bind[$fam] = @($bind[$fam] | Where-Object { $_ -ne $colabNode.id })
                if ($bind[$fam].Count -eq 0) { $bind.Remove($fam) }
            }
        }
    }

    $payload2 = @{ bind = $bind } | ConvertTo-Json -Depth 6
    Invoke-RestMethod -Method Post -Uri "$PaintDeckUrl/api/nodes" -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($payload2)) -TimeoutSec 8 -NoProxy | Out-Null

    if ($EnableNode) {
        if ($BindFamilies) {
            Write-Host "✅ PaintDeck 节点 [$NodeName] 在线，moss/krea2 全局默认已切至【☁️ 云端 Colab L4】" -ForegroundColor Green
        } else {
            Write-Host "✅ PaintDeck 节点 [$NodeName] 保持在线，moss/krea2 全局默认已切至【🖥️ 本机 RTX 4070】" -ForegroundColor Cyan
        }
    } else {
        Write-Host "✅ PaintDeck 已禁用 Colab 节点，moss 与 krea2 已切回【🖥️ 本机 RTX 4070】" -ForegroundColor Green
    }
}

# --- 模式 0：在线热切换算力路由（不关机、不重启桥接） ---
if ($Route -ne '') {
    if ($Route -eq 'colab') {
        try {
            Invoke-RestMethod -Uri "$BridgeUrl/_colab/status" -TimeoutSec 5 -NoProxy | Out-Null
        } catch {
            throw "Colab L4 当前未开机/未连接，无法切换到云端 L4。请先连接 Colab L4。"
        }
        Update-PaintDeckNode -EnableNode $true -BindFamilies $true
    } else {
        # 切回本机 RTX 4070：若代理桥仍在线，则保持 Colab L4 节点启用但解除 moss/krea2 绑定，随时可一键切回
        $bridgeUp = $false
        try { Invoke-RestMethod -Uri "$BridgeUrl/_colab/status" -TimeoutSec 3 -NoProxy | Out-Null; $bridgeUp = $true } catch {}
        Update-PaintDeckNode -EnableNode $bridgeUp -BindFamilies $false
    }
    exit 0
}

# --- 模式 1：状态查询 ---
if ($Status) {
    try {
        $st = Invoke-RestMethod -Uri "$BridgeUrl/_colab/status" -TimeoutSec 8 -NoProxy
        Write-Host "🟢 Colab L4 节点在线 | 已闲置: $($st.idle_seconds)s / 上限 $($st.idle_limit_minutes) 分钟 | ComfyUI存活: $($st.comfy_alive)" -ForegroundColor Green
    } catch {
        Write-Host "⚪ Colab L4 节点当前未连接或已关机。" -ForegroundColor Yellow
    }
    exit 0
}

# --- 模式 2：远程一键关机 ---
if ($Shutdown) {
    Write-Host "🛑 正在向 Colab L4 发送远程关机指令（立刻释放 GPU 停扣计算单元）..." -ForegroundColor Yellow
    try {
        $r = Invoke-RestMethod -Method Post -Uri "$BridgeUrl/_colab/shutdown" -TimeoutSec 12 -NoProxy
        Write-Host "✅ Colab 已确认关机: $($r.message)" -ForegroundColor Green
    } catch {
        Write-Warning "远程关机请求未收到响应（可能 Colab 已经关机或隧道已断）：$_"
    }
    Stop-LocalBridge
    if (Test-Path -LiteralPath $StateFile) { Remove-Item -LiteralPath $StateFile -Force -ErrorAction SilentlyContinue }
    Update-PaintDeckNode -EnableNode $false -BindFamilies $false
    Write-Host "🏁 已清理本地代理桥并切回本机模式。" -ForegroundColor Green
    exit 0
}

# --- 模式 3：仅切回本地 ---
if ($Disable) {
    Stop-LocalBridge
    Update-PaintDeckNode -EnableNode $false -BindFamilies $false
    exit 0
}

# --- 模式 4：连接 Colab L4 ---
if ([string]::IsNullOrWhiteSpace($Url) -or [string]::IsNullOrWhiteSpace($Token)) {
    throw "请提供 Colab 输出的 -Url 和 -Token 参数（或使用 -Shutdown / -Status / -Disable）。"
}

$Url = $Url.Trim().TrimEnd('/')
$Token = $Token.Trim()

Write-Host "🔄 启动本地安全代理桥 ($BridgeUrl -> $Url via $Proxy)..."
Stop-LocalBridge

$logOut = Join-Path $ScriptDir '.colab_bridge.log'
$logErr = Join-Path $ScriptDir '.colab_bridge.err'
$proc = Start-Process -FilePath $PythonExe -ArgumentList @(
    "`"$BridgePy`"", '--target', "`"$Url`"", '--token', "`"$Token`"", '--port', $BridgePort, '--proxy', "`"$Proxy`""
) -WindowStyle Hidden -PassThru -RedirectStandardOutput $logOut -RedirectStandardError $logErr

$bridgeReady = $false
for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Milliseconds 300
    if ($proc.HasExited) {
        $errTxt = if (Test-Path -LiteralPath $logErr) { Get-Content -LiteralPath $logErr -Raw } else { '' }
        throw "本地代理桥启动失败：$errTxt"
    }
    try {
        $stats = Invoke-RestMethod -Uri "$BridgeUrl/system_stats" -TimeoutSec 6 -NoProxy
        if ($stats.system) {
            $bridgeReady = $true
            $dev = $stats.devices[0]
            $vramGb = [math]::Round($dev.vram_total / 1GB, 1)
            Write-Host "🟢 Colab ComfyUI 连通成功！" -ForegroundColor Green
            Write-Host "   GPU: $($dev.name) ($vramGb GB VRAM) | ComfyUI: $($stats.system.comfyui_version)" -ForegroundColor Cyan
            if ($dev.name -notmatch 'L4|PRO 6000|Blackwell|G4') {
                Write-Warning "检测到远端 GPU 为 $($dev.name)（非 L4/G4），请确认算力消耗符合预期！"
            }
            break
        }
    } catch {}
}

if (-not $bridgeReady) {
    Stop-LocalBridge
    throw "无法通过代理桥连上 Colab ComfyUI，请检查代理 ($Proxy) 与 Colab Cell 5 是否运行中。"
}

@{ pid = $proc.Id; url = $Url; bridge = $BridgeUrl; started_at = (Get-Date -Format 'o') } |
    ConvertTo-Json | Set-Content -LiteralPath $StateFile -Encoding UTF8

Update-PaintDeckNode -EnableNode $true -BindFamilies (-not $NoBind)
Write-Host "`n✨ 全部就绪！现在直接在繪匣 PaintDeck 或 Gemini Skill 中生图即可自动使用 Colab L4 GPU。" -ForegroundColor Green
Write-Host "🛑 用完请运行: pwsh -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Shutdown" -ForegroundColor Yellow
