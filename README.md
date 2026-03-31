# 법령정보 AI 챗봇

자연어로 법령, 판례, 행정규칙을 질문하면 AI가 알아서 검색하고 답변하는 챗봇입니다.

법제처 국가법령정보센터 API를 MCP(Model Context Protocol)로 감싼 오픈소스 서버를 활용하고, Claude AI가 64개 도구 중 적절한 것을 골라서 호출합니다.

---

## 작동 방식

```
사용자 (브라우저)
    ↓ "부당해고 처벌 기준 알려줘"
에이전트 서버 (Node.js, 포트 3002)
    ↓ Claude API에 질문 + 64개 도구 전달
Claude AI
    ↓ "search_precedents 도구로 검색하겠다"
에이전트 서버
    ↓ MCP 서버에 도구 호출
MCP 서버 (포트 8096)
    ↓ 법제처 REST API 호출
법제처 API
    ↓ 검색 결과
(역순으로 돌아와서)
사용자
    ← "부당해고 관련 주요 판례를 정리하면..."
```

---

## 설치 (최초 1회)

### 사전 준비

1. **Node.js 18+** 설치: https://nodejs.org
2. **Anthropic API 키** 발급: https://console.anthropic.com (유료)
3. **법제처 OC값 발급** (무료): https://open.law.go.kr

### 법제처 API 키(OC값) 발급 방법

법제처 API를 사용하려면 **OC값**이라는 인증키가 필요합니다. OC값이 곧 API 키입니다.

1. https://open.law.go.kr 회원가입
2. **OPEN API 신청** 메뉴에서 신청
3. 신청 시 아래 항목을 입력:
   - **API인증값(OC)**: 원하는 값 입력 (예: `mylaw`)
   - **도메인주소**: 본인 도메인이 있으면 입력 (예: `example.com`)
   - **서버장비의 IP주소**: 현재 PC의 **공인 IP** 입력

> **중요: IP와 도메인에 대해**
> - 법제처 API는 **등록된 IP 또는 도메인에서만** 호출을 허용합니다.
> - 공인 IP 확인: 브라우저에서 `https://api.ipify.org` 접속
> - 다른 장소(카페, 강의장 등)에서 쓰려면 **해당 장소의 공인 IP도 추가 등록** 필요
> - 도메인을 등록한 경우, MCP 서버에서 `LAW_REFERER=https://본인도메인` 환경변수를 설정하면 IP가 달라도 동작할 수 있습니다 (법제처가 Referer 헤더로 도메인 확인)

### 설치 순서

```bash
# 1. 코드 다운로드
git clone https://github.com/여기에_본인_레포주소
cd 법령정보MCP

# 2. MCP 서버 설치
git clone https://github.com/chrisryugj/korean-law-mcp.git server2
cd server2
npm install
npm run build
cd ..

# 3. 에이전트 서버 설치
cd agent
npm install
cd ..

# 4. API 키 설정
#    agent/.env.example을 복사해서 agent/.env로 만들고
#    ANTHROPIC_API_KEY와 MCP_API_KEY를 입력
cp agent/.env.example agent/.env
#    에디터로 agent/.env 열어서 키 입력
```

또는 Windows에서는 **setup.bat 더블클릭**으로 2~4번이 자동 설치됩니다.

---

## 실행

### Windows
```
start.bat 더블클릭
→ 브라우저가 자동으로 http://localhost:3002 열림
```

### 수동 실행 (Mac/Linux/Windows)
```bash
# 터미널 1: MCP 서버
cd server2
LAW_OC=본인OC값 LAW_REFERER=https://본인도메인 node build/index.js --mode http --port 8096

# 터미널 2: 에이전트+챗봇
cd agent
node src/index.js

# 브라우저에서 접속
http://localhost:3002
```

---

## 구조

```
├── agent/                 # 에이전트 서버 (직접 구현)
│   ├── src/
│   │   ├── index.js       # Express 서버 + 프론트엔드 서빙
│   │   ├── claude-agent.js # Claude API 에이전틱 루프
│   │   ├── ollama-agent.js # Ollama 로컬 모델 에이전틱 루프
│   │   ├── mcp-client.js  # MCP 서버 JSON-RPC 클라이언트
│   │   └── conversation.js # 대화 히스토리 관리
│   ├── .env.example       # API 키 설정 템플릿
│   └── package.json
│
├── frontend/              # 챗봇 UI (직접 구현)
│   ├── index.html         # 채팅 인터페이스
│   ├── style.css          # 스타일
│   └── app.js             # SSE 스트리밍 클라이언트
│
├── server2/               # MCP 서버 (chrisryugj/korean-law-mcp, git clone)
│   └── (64개 법령 도구)
│
├── start.bat              # Windows 원클릭 실행
├── setup.bat              # Windows 원클릭 설치
└── README.md
```

---

## 로컬 모델로 실행 (Ollama)

Anthropic API 없이 로컬 PC에서 AI 모델을 돌려서 사용할 수 있습니다. 외부 API 호출이 법제처뿐이므로, 공공 내부망에서도 활용 가능합니다.

### 1. Ollama 설치
```bash
# https://ollama.com 에서 다운로드 설치 후
ollama pull qwen2.5:7b    # 추천 (4.4GB, tool use 지원)
```

### 2. agent/.env 설정
```
AI_MODE=ollama
OLLAMA_MODEL=qwen2.5:7b
OLLAMA_URL=http://localhost:11434
MCP_API_KEY=본인OC값
```

### 3. 실행
```bash
# 터미널 1: Ollama 실행 (이미 실행 중이면 생략)
ollama serve

# 터미널 2: MCP 서버
cd server2
LAW_OC=본인OC값 node build/index.js --mode http --port 8096

# 터미널 3: 에이전트+챗봇
cd agent
node src/index.js
```

### 추천 로컬 모델

| 모델 | 크기 | tool use | 추천도 |
|------|------|----------|--------|
| qwen2.5:7b | 4.4GB | 공식 지원 | 추천 |
| llama3.1:8b | 4.7GB | 공식 지원 | 추천 |
| qwen2.5:14b | 8.8GB | 공식 지원 | GPU 16GB 이상 |
| gemma3:4b | 3.3GB | 제한적 | 가벼움, 정확도 낮음 |

> 참고: 로컬 모델은 도구 64개를 다 넣으면 혼란스러워하므로, 자동으로 핵심 6개 도구만 사용합니다. Claude보다 도구 선택 정확도가 낮을 수 있습니다.

---

## 비용

| 항목 | 비용 |
|------|------|
| MCP 서버 (오픈소스) | 무료 |
| 법제처 API (OC값) | 무료 |
| Claude Haiku 4.5 | 1회 질문당 약 30~50원 |
| Ollama 로컬 모델 | 무료 (전기세만) |
| 서버 (로컬 실행) | 무료 |

---

## 배포 (선택)

로컬에서만 쓸 거면 배포 불필요. 다른 사람에게 서비스하려면:

| 서비스 | 비용 | 특징 |
|--------|------|------|
| Railway | 무료~$5/월 | GitHub 연결 → 자동 배포, 가장 쉬움 |
| Fly.io | 무료~$5/월 | MCP 서버 fly.toml 설정 포함 |
| Oracle Cloud | 영구 무료 | VM에 직접 설치 |

---

## 참고 자료

- MCP 서버 원본: [chrisryugj/korean-law-mcp](https://github.com/chrisryugj/korean-law-mcp)
- 공공문서 변환 MCP: [chrisryugj/kordoc](https://github.com/chrisryugj/kordoc)
- MCP 공식 문서: [modelcontextprotocol.io](https://modelcontextprotocol.io)

---

## 주의사항

- **Anthropic API 키는 유료**입니다. 사용량에 따라 과금됩니다.
- 법제처 API는 **OC값 발급 시 등록한 IP/도메인에서만** 호출 가능합니다.
- 이 챗봇은 **법률 자문이 아닌 정보 제공** 목적입니다.
