# Korean Law MCP — Fly.io 배포 + ChatGPT 앱 등록

`Dockerfile` 과 `fly.toml` 은 **레포 루트**에 있습니다 (Fly Launch UI 자동 감지를 위해).
이 디렉토리는 안내 문서만 포함합니다.

## 배포 흐름

```
ChatGPT  ──HTTPS──▶  https://korean-law-mcp-clone.fly.dev/mcp
                                  │
                                  ▼
                     Fly.io Machine (node + express)
                                  │  LAW_OC (Fly secret)
                                  ▼
                          법제처 Open API
```

- 빌드 시 [`chrisryugj/korean-law-mcp`](https://github.com/chrisryugj/korean-law-mcp) 를 고정 커밋(`f045706`, v4.0.1)으로 git clone → TS 빌드 → HTTP 모드 실행
- 진입점: `POST /mcp` (Streamable HTTP, stateless), `GET /health`
- 인증: ChatGPT 측 인증 없음, 법제처 OC는 Fly secret 으로 서버 고정

---

## 방법 1 — Fly Launch UI에서 GitHub 연동 (권장, 무료 플랜)

1. https://fly.io/launch 또는 대시보드 → "Launch a new app"
2. **Connect GitHub** 에서 이 레포 선택: `cdsassj00/korean-law-ai-chatbot`
3. 브랜치: `claude/deploy-mcp-flyio-Chlai`
4. Fly가 루트의 `Dockerfile` + `fly.toml` 을 자동 감지 — 앱 이름 `korean-law-mcp-clone` 그대로
5. 배포 후 secret 등록:
   ```bash
   # Fly 대시보드 → 앱 → Secrets, 또는 로컬에서:
   fly secrets set LAW_OC=cdsa -a korean-law-mcp-clone
   ```
   (Launch UI에서도 환경 변수/시크릿 입력란이 있으면 거기 입력)

이후 `claude/deploy-mcp-flyio-Chlai` 브랜치에 푸시할 때마다 Fly가 자동으로 재배포합니다.

---

## 방법 2 — GitHub Actions (이 레포의 워크플로우)

`.github/workflows/deploy-mcp.yml` 이 수동 실행(`workflow_dispatch`)으로 동작합니다.

1. https://fly.io/user/personal_access_tokens → 계정 토큰 발급 (유료 플랜에서만 가능)
2. GitHub 레포 Secrets에 등록:
   - `FLY_API_TOKEN`
   - `LAW_OC` = `cdsa`
3. Actions 탭 → "Deploy Korean Law MCP to Fly.io" → Run workflow

> Fly의 GitHub 연동(방법 1)을 쓰는 경우 이 워크플로우는 필요 없습니다 — 둘이 충돌하지 않도록
> `push` 트리거는 비활성화되어 있고 수동 실행만 가능합니다.

---

## 배포 검증

```bash
# 헬스체크
curl https://korean-law-mcp-clone.fly.dev/health
# → {"status":"ok",...}

# MCP initialize 핑
curl -X POST https://korean-law-mcp-clone.fly.dev/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}'

# 실제 도구 호출 (법제처 IP 제한 통과 여부 확인)
curl -X POST https://korean-law-mcp-clone.fly.dev/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"search_laws","arguments":{"query":"근로기준법"}}}'
```

법제처 OC `cdsa` 는 도메인 `cdsa.kr` 로 등록되어 있습니다. Fly 머신의 egress IP 가 다른 IP라
호출이 막힐 수 있으니, 막히면 다음 중 하나로 해결:
- `mcp.cdsa.kr` 같은 서브도메인을 Fly 앱에 CNAME 연결
- `fly ips list` 로 확인한 IPv4를 법제처 활용신청에 추가 등록

---

## ChatGPT MCP 앱 등록

ChatGPT → 설정 → **커넥터** → **새 앱(베타)**:

| 필드 | 값 |
|------|-----|
| 이름 | `국가법령정보` |
| 설명 | `한국 법령·판례·행정규칙 검색 및 조회` |
| MCP 서버 URL | `https://korean-law-mcp-clone.fly.dev/mcp` |
| 인증 | **인증 없음 (None)** |

> 화면에 보이는 `혼합` / OAuth 항목은 **인증 없음** 으로 바꾸면 모두 비활성화됩니다.
> 이 서버는 OAuth 메타데이터를 노출하지 않으므로 `혼합` 으로 두면 등록이 실패합니다.

---

## 참고

- upstream MCP 서버: https://github.com/chrisryugj/korean-law-mcp (MIT)
- MCP Streamable HTTP 사양: https://modelcontextprotocol.io/specification/2025-03-26/basic/transports#streamable-http
- 법제처 Open API: https://open.law.go.kr
