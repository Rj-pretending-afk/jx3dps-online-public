@echo off
chcp 65001 >nul
cd /d "%~dp0"
title JX3 DPS Launcher
where node >nul 2>nul || (echo Node.js not found. Please install Node.js first. & pause & exit /b 1)
where pnpm >nul 2>nul || (echo pnpm not found. Run: npm i -g pnpm & pause & exit /b 1)
if not exist node_modules (echo Installing dependencies... & call pnpm install)
node tools\launcher\launcher.js %*
pause
