@echo off
chcp 65001 >nul
pwsh -NoProfile -ExecutionPolicy Bypass -Command ^
  "$py='E:\AI\ComfyUI-aki\ComfyUI-aki-v1.6\python\python.exe';" ^
  "$dash='%~dp0colab_dashboard.py';" ^
  "$alive=$false; try { Invoke-WebRequest -Uri 'http://127.0.0.1:18189/api/status' -TimeoutSec 1 -NoProxy | Out-Null; $alive=$true } catch {};" ^
  "if (-not $alive) { Start-Process -FilePath $py -ArgumentList @('\"'+$dash+'\"','--port','18189') -WindowStyle Hidden; Start-Sleep -Milliseconds 900 };" ^
  "Start-Process 'http://127.0.0.1:18189'"
