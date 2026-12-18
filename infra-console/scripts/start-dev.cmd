@echo off
rem 启动前端开发服务 http://localhost:5173 ，/api 自动转发到本机后端 127.0.0.1:8000
rem 后端没启动时页面进入演示模式，顶栏显示红色「未连接后端」；此时的修改不会保存
cd /d "%~dp0.."
rem 用项目内临时目录：杀毒软件可能阻止 esbuild 删除系统 Temp 里的文件（Access is denied）
if not exist .tmp mkdir .tmp
set "TMP=%CD%\.tmp"
set "TEMP=%CD%\.tmp"
title infra-ui :5173
call npm run dev
pause
