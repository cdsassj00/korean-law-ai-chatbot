@echo off
chcp 65001 >nul
echo ========================================
echo   법령정보 AI 챗봇 시작
echo ========================================
echo.

echo [1/2] MCP 서버 시작 중...
cd /d "%~dp0server2"
start "MCP서버" cmd /k "set LAW_OC=cdsa && set LAW_REFERER=https://cdsa.kr && node build/index.js --mode http --port 8096"
cd /d "%~dp0"

timeout /t 3 /nobreak >nul

echo [2/2] 에이전트 서버 시작 중...
cd /d "%~dp0agent"
start "에이전트서버" cmd /k "node src/index.js"
cd /d "%~dp0"

timeout /t 5 /nobreak >nul

echo.
echo ========================================
echo   브라우저에서 접속하세요:
echo   http://localhost:3002
echo ========================================
echo.
start http://localhost:3002
pause
