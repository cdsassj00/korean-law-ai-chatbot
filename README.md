# MCP Web Agent — MCP 서버를 웹에서 쓸 수 있게 만드는 JS 클라이언트

> Made by **한국데이터사이언티스트협회**

## 이게 뭔가요?

MCP(Model Context Protocol) 서버는 보통 **Claude Desktop, VS Code, Cursor 같은 AI 서비스 안에서만** 쓸 수 있습니다. 이 프로젝트는 **JS로 MCP 클라이언트를 직접 구현**해서, MCP 서버를 웹에서 자유롭게 쓸 수 있게 만듭니다.

```
기존 MCP 사용 방식 (AI 서비스에 종속):
  Claude Desktop ──→ MCP 서버  (Claude 없으면 못 씀)
  VS Code/Cursor ──→ MCP 서버  (IDE 없으면 못 씀)
  CLI            ──→ MCP 서버  (개발자만 씀)

이 프로젝트가 하는 것:
  mcp-client.js  ──→ 아무 MCP 서버  (웹 배포 가능, AI 서비스 종속 없음)
       │
  에이전트 루프 (Claude API / Ollama / 아무 LLM)
       │
  웹 브라우저 (누구나 접속)
```

**핵심: AI 서비스 없이도, MCP 서버를 웹 서비스로 배포할 수 있습니다.**

---

## 왜 이게 의미 있나요?

### MCP의 숨겨진 문제

MCP 서버는 두 가지 통신 모드가 있습니다:

| 모드 | 설명 | 웹 연결 |
|------|------|---------|
| **STDIO** | 표준입출력 (로컬 프로세스 간 통신) | 불가 — IDE/CLI 전용 |
| **HTTP/SSE** | HTTP 기반 통신 | **가능** — 웹 클라이언트 연결 가능 |

대부분의 MCP 서버는 STDIO 모드로만 작동합니다. 그래서 사람들은 **MCP = Claude Desktop이나 IDE에서만 쓰는 것**이라고 생각합니다.

하지만 HTTP 모드를 지원하는 MCP 서버라면, **JS 클라이언트로 연결해서 웹에 배포할 수 있습니다.** 그리고 MCP 표준 2025-03-26 버전에서 Streamable HTTP가 공식 표준이 되었기 때문에, 앞으로 HTTP 지원 서버는 계속 늘어납니다.

### AI 서비스 종속에서 벗어남

```
사람들이 모르는 사실:
  Claude Desktop 내부 = [MCP 클라이언트] + [에이전트 루프] + [UI]
  VS Code 내부       = [MCP 클라이언트] + [에이전트 루프] + [UI]

이 프로젝트:
  mcp-client.js     = [MCP 클라이언트]  ← 130줄
  claude-agent.js   = [에이전트 루프]    ← 157줄 (Claude API용)
  ollama-agent.js   = [에이전트 루프]    ← 171줄 (로컬 모델용)
```

Claude Desktop이 내부에서 하는 일을 **JS 460줄로 꺼내서 웹에 올린 것**입니다. LLM을 자유롭게 교체할 수 있고, 특정 AI 서비스에 종속되지 않습니다.

---

## 아키텍처

```
┌─────────────────────────────────────────────────────────┐
│  이 프로젝트가 만든 것 (JS)                                │
│                                                         │
│  ┌──────────────┐   ┌───────────────┐   ┌────────────┐  │
│  │ mcp-client.js│──▶│ 에이전트 루프   │──▶│ LLM API    │  │
│  │ (MCP 클라이언트)│  │ (도구 선택/호출)│   │ (교체 가능) │  │
│  └──────┬───────┘   └───────────────┘   └────────────┘  │
│         │            Claude API ↗                        │
│         │            Ollama (로컬) ↗                      │
│         │            OpenAI API ↗                         │
│         │            아무 LLM ↗                            │
└─────────┼───────────────────────────────────────────────┘
          │ JSON-RPC over HTTP (MCP 표준 프로토콜)
          ▼
┌─────────────────┐
│  MCP 서버 (아무거나) │ ← 법령, 환경부, DB, Slack, GitHub...
└────────┬────────┘
         │
         ▼
    외부 API / 데이터
```

**mcp-client.js는 법령과 무관합니다.** MCP 표준 프로토콜만 구현하고 있어서, HTTP 모드를 지원하는 어떤 MCP 서버에든 연결됩니다.

---

## 핵심 코드 (3개 파일, 460줄)

### 1. mcp-client.js — MCP 클라이언트 (130줄)

MCP 서버와 JSON-RPC 2.0으로 통신합니다. **법령 관련 코드 0줄.**

```javascript
const mcpClient = new McpClient('http://아무-MCP-서버-주소', 'apiKey');
await mcpClient.initialize();           // 세션 초기화
const tools = await mcpClient.listTools(); // 도구 목록 조회
const result = await mcpClient.callTool('도구이름', { 파라미터 }); // 도구 호출
```

이 4줄이면 **아무 MCP 서버든** 연결할 수 있습니다.

### 2. claude-agent.js — 에이전트 루프 (157줄)

LLM에게 도구 목록을 주고, LLM이 선택한 도구를 실행하고, 결과를 다시 LLM에게 보내는 루프입니다.

```javascript
while (round < MAX_ROUNDS) {
  const response = await llm.chat(messages, tools);  // LLM에게 질문 + 도구 전달
  if (response.tool_use) {
    const result = await mcpClient.callTool(도구명, 파라미터); // MCP 도구 실행
    messages.push(result);  // 결과를 대화에 추가
    continue;               // 다음 라운드
  }
  break; // 최종 답변
}
```

### 3. ollama-agent.js — 로컬 모델용 에이전트 (171줄)

Claude API 대신 Ollama 로컬 모델을 사용하는 버전입니다. 외부 AI 서비스 없이 동작합니다.

---

## 다른 MCP 서버에 연결하려면

법령 MCP 서버 대신 **다른 MCP 서버**를 연결하는 데 바꿀 것:

| 파일 | 바꿀 내용 | 분량 |
|------|----------|------|
| `agent/.env` | `MCP_SERVER_URL`을 다른 서버 주소로 | 1줄 |
| `claude-agent.js` | 시스템 프롬프트 (법령 전문가 → 해당 도메인) | 문자열 1개 |

**mcp-client.js는 수정할 필요 없습니다.** MCP 표준을 따르는 서버면 그대로 동작합니다.

```bash
# 예: GitHub MCP 서버 연결
MCP_SERVER_URL=http://localhost:3000  # GitHub MCP 서버 주소

# 예: 환경부 MCP 서버 연결
MCP_SERVER_URL=http://localhost:4000  # 환경부 MCP 서버 주소
```

---

## 실증: 법령정보 AI 챗봇

이 프로젝트의 실증 사례로, 법제처 국가법령정보센터 MCP 서버를 연결한 법령 AI 챗봇을 포함하고 있습니다.

- **MCP 서버**: [chrisryugj/korean-law-mcp](https://github.com/chrisryugj/korean-law-mcp) (MIT License, 64개 법령 도구)
- **AI 모델**: Claude Haiku 4.5 (유료) 또는 Ollama 로컬 모델 (무료)
- **비용**: 1회 질문당 약 30~50원 (Claude 기준), Ollama는 무료

```
사용자: "부당해고 처벌 기준 알려줘"
    ↓
에이전트 서버 (mcp-client.js + claude-agent.js)
    ↓ Claude가 search_precedents 도구 선택
MCP 서버 (korean-law-mcp, 64개 도구)
    ↓ 법제처 REST API 호출
    ↓
사용자 ← "부당해고 관련 주요 판례를 정리하면..."
```

---

## 설치 및 실행

### 사전 준비

1. **Node.js 18+**: https://nodejs.org
2. **Anthropic API 키** (Claude 사용 시): https://console.anthropic.com
3. **법제처 OC값** (무료): https://open.law.go.kr

> 법제처 API는 등록한 IP/도메인에서만 호출 가능합니다. 공인 IP 확인: `https://api.ipify.org`

### 설치

```bash
git clone https://github.com/여기에_본인_레포주소
cd 법령정보MCP

# MCP 서버 설치
git clone https://github.com/chrisryugj/korean-law-mcp.git server2
cd server2 && npm install && npm run build && cd ..

# 에이전트 서버 설치
cd agent && npm install && cd ..

# 환경변수 설정
cp agent/.env.example agent/.env
# agent/.env 열어서 ANTHROPIC_API_KEY, MCP_API_KEY 입력
```

Windows: `setup.bat` 더블클릭으로 자동 설치

### 실행

```bash
# 터미널 1: MCP 서버
cd server2
LAW_OC=본인OC값 node build/index.js --mode http --port 8096

# 터미널 2: 에이전트 서버
cd agent
node src/index.js

# 브라우저 접속
http://localhost:3002
```

Windows: `start.bat` 더블클릭

---

## 로컬 모델 실행 (Ollama)

외부 AI API 없이 로컬에서 동작합니다.

```bash
# Ollama 설치 후
ollama pull qwen2.5:7b

# agent/.env 설정
AI_MODE=ollama
OLLAMA_MODEL=qwen2.5:7b
MCP_API_KEY=본인OC값
```

| 모델 | 크기 | tool use | 추천도 |
|------|------|----------|--------|
| qwen2.5:7b | 4.4GB | 지원 | 추천 |
| llama3.1:8b | 4.7GB | 지원 | 추천 |
| qwen2.5:14b | 8.8GB | 지원 | GPU 16GB+ |

---

## 프로젝트 구조

```
├── agent/                      # ★ 핵심: JS MCP 클라이언트 + 에이전트
│   └── src/
│       ├── mcp-client.js       # MCP 클라이언트 (130줄, 아무 MCP 서버 연결)
│       ├── claude-agent.js     # Claude API 에이전트 루프 (157줄)
│       ├── ollama-agent.js     # Ollama 로컬 모델 에이전트 루프 (171줄)
│       ├── index.js            # Express 서버 (SSE 스트리밍)
│       └── conversation.js     # 대화 히스토리 관리
│
├── frontend/                   # 데모용 웹 UI (본질 아님)
│   ├── index.html
│   ├── app.js
│   └── style.css
│
├── server2/                    # MCP 서버 (chrisryugj/korean-law-mcp)
│   └── (64개 법령 도구)
│
├── start.bat / start.sh        # 원클릭 실행
└── setup.bat                   # 원클릭 설치
```

---

## 비용

| 항목 | 비용 |
|------|------|
| MCP 클라이언트 (이 프로젝트) | 무료 (오픈소스) |
| MCP 서버 (korean-law-mcp) | 무료 (오픈소스, MIT) |
| 법제처 API | 무료 |
| Claude Haiku 4.5 | 1회 질문당 ~30~50원 |
| Ollama 로컬 모델 | 무료 |

---

## 참고

- MCP 서버 원본: [chrisryugj/korean-law-mcp](https://github.com/chrisryugj/korean-law-mcp) (MIT License)
- MCP 공식 문서: [modelcontextprotocol.io](https://modelcontextprotocol.io)
- [MCP란 무엇인가 — 솔직한 정리](MCP_설명글.md)
- [시스템 아키텍처 상세](상세설명자료.md)
- [MCP 기반 AI 서비스 구축 교육 커리큘럼](교육커리큘럼.md)

---

## 주의사항

- Anthropic API 키는 **유료**입니다. 사용량에 따라 과금됩니다.
- 법제처 API는 **OC값 발급 시 등록한 IP/도메인에서만** 호출 가능합니다.
- 이 챗봇은 **법률 자문이 아닌 정보 제공** 목적입니다.

---

## 라이선스

MIT
