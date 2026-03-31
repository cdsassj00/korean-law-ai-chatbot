@echo off
chcp 65001 >nul
echo ========================================
echo   법령정보 AI 챗봇 - 최초 설치
echo ========================================
echo.

:: Node.js 확인
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [오류] Node.js가 설치되어 있지 않습니다.
    echo https://nodejs.org 에서 설치 후 다시 실행하세요.
    pause
    exit /b 1
)
echo [OK] Node.js 확인:
node --version
echo.

:: MCP 서버 설치
echo [1/3] MCP 서버 의존성 설치 중...
cd /d "%~dp0server2"
call npm install
call npm run build
cd /d "%~dp0"
echo [OK] MCP 서버 설치 완료
echo.

:: 에이전트 서버 설치
echo [2/3] 에이전트 서버 의존성 설치 중...
cd /d "%~dp0agent"
call npm install
cd /d "%~dp0"
echo [OK] 에이전트 서버 설치 완료
echo.

:: API 키 확인
echo [3/3] API 키 설정 확인...
echo.

findstr /c:"your_anthropic_api_key_here" "%~dp0agent\.env" >nul 2>nul
if %errorlevel% equ 0 (
    echo [필수] Anthropic API 키가 설정되지 않았습니다!
    echo        agent\.env 파일을 열어서 ANTHROPIC_API_KEY를 입력하세요.
    echo        발급: https://console.anthropic.com
    echo.
) else (
    echo [OK] Anthropic API 키 설정됨
)

echo.
echo ========================================
echo   설치 완료!
echo   1. agent\.env 에 API 키 확인
echo   2. start.bat 으로 실행
echo ========================================
pause
