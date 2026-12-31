<#
.SYNOPSIS
    导出本地 ComfyUI 的 MOSS / Krea 2 底模、官方配套组件与 LoRA 清单为 colab_manifest.json，
    供 Google Colab 端 100% 同名同目录拉取与校验（严格匹配繪匣 PaintDeck）。
#>
param(
    [string]$ComfyDir = 'E:\AI\ComfyUI-aki\ComfyUI-aki-v1.6\ComfyUI',
    [string]$OutPath  = (Join-Path $PSScriptRoot 'colab_manifest.json')
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Get-CivitaiMeta {
    param([string]$SafetensorsPath)
    $metaPath = [IO.Path]::ChangeExtension($SafetensorsPath, '.metadata.json')
    if (-not (Test-Path -LiteralPath $metaPath)) { return $null }
    try {
        $j = Get-Content -LiteralPath $metaPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $leaf = Split-Path -Path $SafetensorsPath -Leaf
        $verId = $j.civitai.id
        $fileMatch = $null
        if ($j.civitai.files) {
            $fileMatch = $j.civitai.files | Where-Object { $_.name -eq $leaf } | Select-Object -First 1
            if (-not $fileMatch) {
                $fileMatch = $j.civitai.files | Where-Object { $_.primary -eq $true } | Select-Object -First 1
            }
            if (-not $fileMatch) {
                $fileMatch = $j.civitai.files | Select-Object -First 1
            }
        }
        $fileId = if ($fileMatch) { $fileMatch.id } else { $null }
        $rawUrl = if ($fileMatch -and $fileMatch.downloadUrl) {
            $fileMatch.downloadUrl
        } elseif ($j.civitai.downloadUrl) {
            $j.civitai.downloadUrl
        } elseif ($verId) {
            "https://civitai.com/api/download/models/$verId"
        } else {
            $null
        }
        if ($rawUrl -and $fileId -and ($rawUrl -notmatch 'fileId=')) {
            $sep = if ($rawUrl -match '\?') { '&' } else { '?' }
            $rawUrl = "$rawUrl${sep}fileId=$fileId"
        }
        # Normalize primary URL to civitai.com (US Colab native), keep civitai.red as fallback
        $urlCom = if ($rawUrl) { $rawUrl -replace '^https://civitai\.red/', 'https://civitai.com/' } else { $null }
        $urlRed = if ($rawUrl) { $rawUrl -replace '^https://civitai\.com/', 'https://civitai.red/' } else { $null }
        return [ordered]@{
            model_name         = $j.model_name
            civitai_version_id = $verId
            civitai_file_id    = $fileId
            url                = $urlCom
            fallback_url       = $urlRed
            sha256             = $j.sha256
        }
    } catch {
        Write-Warning "Failed to parse metadata: $metaPath ($_)"
        return $null
    }
}

$items = New-Object System.Collections.Generic.List[object]

# 1. 官方 HuggingFace 配套件（与 PaintDeck graphs.rs / models_full.json 精确对齐）
$hfComponents = @(
    [pscustomobject][ordered]@{
        family         = 'moss'
        category       = 'text_encoders'
        rel_path       = 'qwen3.5_9b_w4a8_gptq.safetensors'
        source         = 'hf'
        url            = 'https://huggingface.co/Comfy-Org/MOSS-Image/resolve/ee64003102c8470ee32501cf883419235db81884/text_encoders/qwen3.5_9b_w4a8_gptq.safetensors'
        fallback_url   = $null
        expected_bytes = 7342290544
        sha256         = $null
        display_name   = 'MOSS Text Encoder (Qwen3.5-9B W4A8)'
    },
    [pscustomobject][ordered]@{
        family         = 'moss'
        category       = 'vae'
        rel_path       = 'flux2-vae.safetensors'
        source         = 'hf'
        url            = 'https://huggingface.co/Comfy-Org/MOSS-Image/resolve/ee64003102c8470ee32501cf883419235db81884/vae/flux2-vae.safetensors'
        fallback_url   = $null
        expected_bytes = 335552512
        sha256         = $null
        display_name   = 'MOSS VAE (FLUX.2 VAE)'
    },
    [pscustomobject][ordered]@{
        family         = 'krea2'
        category       = 'text_encoders'
        rel_path       = 'qwen3vl_4b_int8_convrot.safetensors'
        source         = 'hf'
        url            = 'https://huggingface.co/Comfy-Org/Krea-2/resolve/588feaf955b08b9ac4723eeb751752ab045dba71/text_encoders/qwen3vl_4b_int8_convrot.safetensors'
        fallback_url   = $null
        expected_bytes = 4852847904
        sha256         = $null
        display_name   = 'Krea 2 Text Encoder (Qwen3-VL-4B INT8)'
    },
    [pscustomobject][ordered]@{
        family         = 'krea2'
        category       = 'vae'
        rel_path       = 'qwen_image_vae.safetensors'
        source         = 'hf'
        url            = 'https://huggingface.co/circlestone-labs/Anima/resolve/f973fc41ec7545364ac9776c2440285f43ff2a30/split_files/vae/qwen_image_vae.safetensors'
        fallback_url   = $null
        expected_bytes = 253816256
        sha256         = $null
        display_name   = 'Krea 2 VAE (Qwen Image VAE)'
    }
)
# Update expected_bytes from local files if present for exact accuracy
foreach ($hf in $hfComponents) {
    $localFile = Join-Path $ComfyDir ("models\" + $hf.category + "\" + $hf.rel_path)
    if (Test-Path -LiteralPath $localFile) {
        $hf.expected_bytes = (Get-Item -LiteralPath $localFile).Length
    }
    $items.Add($hf)
}

# 2. 5 个指定底模（MOSS x3 + Krea 2 x2）
$baseModels = @(
    @{ family = 'moss';  file = 'mossImage_base_pruned_int8.safetensors' },
    @{ family = 'moss';  file = 'OneObsession_BASE_v2-INT8.safetensors' },
    @{ family = 'moss';  file = 'MossTard_v1_int8_convrot.safetensors' },
    @{ family = 'krea2'; file = 'krea2_anime_tuned_turbo_fp8_scaled.safetensors' },
    @{ family = 'krea2'; file = 'krea2_anime_tuned_raw_fp8_scaled.safetensors' }
)

foreach ($bm in $baseModels) {
    $full = Join-Path $ComfyDir ("models\diffusion_models\" + $bm.file)
    if (-not (Test-Path -LiteralPath $full)) {
        throw "Local base model missing: $full"
    }
    $fi = Get-Item -LiteralPath $full
    $meta = Get-CivitaiMeta -SafetensorsPath $full
    $items.Add([pscustomobject][ordered]@{
        family             = $bm.family
        category           = 'diffusion_models'
        rel_path           = $bm.file
        source             = 'civitai'
        url                = $meta.url
        fallback_url       = $meta.fallback_url
        civitai_version_id = $meta.civitai_version_id
        civitai_file_id    = $meta.civitai_file_id
        expected_bytes     = $fi.Length
        sha256             = $meta.sha256
        display_name       = if ($meta.model_name) { $meta.model_name } else { $bm.file }
    })
}

# 3. 本地 LoRA 管理器中的全部 moss & krea2 LoRA（跳过指定排除项）
$excludeRelPaths = @('moss/114514.safetensors')
foreach ($fam in @('moss', 'krea2')) {
    $loraRoot = Join-Path $ComfyDir "models\loras\$fam"
    if (-not (Test-Path -LiteralPath $loraRoot)) { continue }
    $safes = Get-ChildItem -LiteralPath $loraRoot -Recurse -File -Filter '*.safetensors' | Sort-Object FullName
    foreach ($sf in $safes) {
        $relUnderLoras = ($sf.FullName.Substring((Join-Path $ComfyDir 'models\loras').Length + 1)) -replace '\\', '/'
        if ($excludeRelPaths -contains $relUnderLoras) { continue }
        $meta = Get-CivitaiMeta -SafetensorsPath $sf.FullName
        $hasCivitai = ($null -ne $meta) -and (-not [string]::IsNullOrWhiteSpace($meta.url))
        $items.Add([pscustomobject][ordered]@{
            family             = $fam
            category           = 'loras'
            rel_path           = $relUnderLoras
            source             = if ($hasCivitai) { 'civitai' } else { 'local_manual' }
            url                = if ($hasCivitai) { $meta.url } else { $null }
            fallback_url       = if ($hasCivitai) { $meta.fallback_url } else { $null }
            civitai_version_id = if ($hasCivitai) { $meta.civitai_version_id } else { $null }
            civitai_file_id    = if ($hasCivitai) { $meta.civitai_file_id } else { $null }
            expected_bytes     = $sf.Length
            sha256             = if ($meta) { $meta.sha256 } else { $null }
            display_name       = if ($meta -and $meta.model_name) { $meta.model_name } else { $sf.BaseName }
        })
    }
}

$manifest = [ordered]@{
    schema_version = 1
    generated_at   = (Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK')
    gpu_target     = 'L4'
    comfy_ref      = 'v0.43.2'
    custom_nodes   = @(
        [ordered]@{
            name = 'ComfyUI-MossTard'
            repo = 'https://github.com/GumGum10/ComfyUI-MossTard.git'
        }
    )
    summary        = [ordered]@{
        total_items      = $items.Count
        hf_components    = ($items | Where-Object { $_.source -eq 'hf' }).Count
        base_models      = ($items | Where-Object { $_.category -eq 'diffusion_models' }).Count
        moss_loras       = ($items | Where-Object { $_.category -eq 'loras' -and $_.family -eq 'moss' }).Count
        krea2_loras      = ($items | Where-Object { $_.category -eq 'loras' -and $_.family -eq 'krea2' }).Count
        local_manual     = ($items | Where-Object { $_.source -eq 'local_manual' }).Count
        total_gb         = [math]::Round((($items | Measure-Object -Property expected_bytes -Sum).Sum / 1GB), 2)
    }
    items          = $items
}

$outDir = Split-Path -Path $OutPath -Parent
if (-not (Test-Path -LiteralPath $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}
$manifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $OutPath -Encoding UTF8

Write-Host "Manifest exported: $OutPath"
$manifest.summary | Format-Table -AutoSize
$manual = $items | Where-Object { $_.source -eq 'local_manual' }
if ($manual) {
    Write-Host "Manual-only LoRAs (no Civitai URL):"
    $manual | Select-Object rel_path, @{n='MB';e={[math]::Round($_.expected_bytes/1MB,1)}} | Format-Table -AutoSize
}
