#!/bin/bash
echo "=== 법령정보 검색 챗봇 ==="
echo ""

# 1) 서버 의존성 설치
echo "[1/3] 서버 의존성 설치..."
cd server
pip install -r requirements.txt -q 2>/dev/null
cd ..

# 2) 백엔드 서버 실행
echo "[2/3] MCP 서버 시작 (HTTP 모드, 포트 8096)..."
cd server
HTTP_MODE=1 PORT=8096 python -m src.main &
SERVER_PID=$!
cd ..

sleep 2

# 3) 프론트엔드 서버 실행
echo "[3/3] 프론트엔드 서버 시작 (포트 3000)..."
cd frontend
python -m http.server 3000 &
FRONTEND_PID=$!
cd ..

echo ""
echo "=== 실행 완료 ==="
echo "프론트엔드: http://localhost:3000"
echo "백엔드 API: http://localhost:8096"
echo ""
echo "종료하려면 Ctrl+C를 누르세요."

trap "kill $SERVER_PID $FRONTEND_PID 2>/dev/null; exit" SIGINT SIGTERM
wait
