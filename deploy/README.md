# Korean Law MCP — Fly.io HTTP 배포 + ChatGPT 앱 등록

이 디렉토리는 [`chrisryugj/korean-law-mcp`](https://github.com/chrisryugj/korean-law-mcp) 서버를
Fly.io에 **Streamable HTTP** 모드로 띄우고, ChatGPT의 **MCP 커스텀 앱**으로 등록하기 위한 설정입니다.

```
ChatGPT  ──HTTPS──▶  https://korean-law-mcp-clone.fly.dev/mcp
                                  │
                                  ▼
                     Fly.io Machine (node + express)
                                  │  LAW_OC (Fly secret)
                                  ▼
                          법제처 Open API
```

- 배포 대상: upstream `korean-law-mcp` 본체 (이 레포가 아님)
- 진입점: `POST /mcp` (stateless), `GET /health`
- 인증: 서버 측에는 ChatGPT 인증 없음 (URL만 알면 호출 가능). 법제처 OC는 서버 secret으로 고정.

> ⚠️ URL을 아는 누구나 사용 가능합니다. 노출하고 싶지 않다면 `CORS_ORIGIN` 제한, Cloudflare Access,
> 또는 별도의 인증 프록시를 추가하세요.

---

## 사전 준비

1. **Fly.io 계정 + flyctl 설치**
   - https://fly.io/docs/hands-on/install-flyctl/
   - `fly auth login`
2. **법제처 OC값 발급** (무료) — https://open.law.go.kr
3. **ChatGPT 계정** — Pro/Team/Enterprise 등 MCP 커넥터를 지원하는 플랜

---

## 배포

```bash
cd deploy

# 1) 앱 생성 (이름이 이미 사용 중이면 fly.toml의 app 값을 수정)
fly apps create korean-law-mcp-clone

# 2) 법제처 OC를 secret으로 등록 (LAW_OC 또는 KOREAN_LAW_API_KEY)
fly secrets set LAW_OC=본인OC값 -a korean-law-mcp-clone

# 3) 배포
fly deploy -a korean-law-mcp-clone

# 4) 헬스체크
curl https://korean-law-mcp-clone.fly.dev/health
# → {"status":"ok",...}

# 5) MCP initialize 핑 (정상이면 serverInfo 반환)
curl -X POST https://korean-law-mcp-clone.fly.dev/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}'
```

> 법제처 OC는 발급 시 등록한 IP/도메인에서만 호출 가능합니다.
> Fly Machine은 nrt(도쿄) 리전에 IPv4/IPv6를 받습니다 — 발급 신청 시 `*.fly.dev` 도메인 또는
> `fly ips list`로 확인한 공인 IP를 등록하세요.

---

## ChatGPT MCP 앱 등록

ChatGPT → 설정 → **커넥터** → **새 앱(베타)** 에서 다음 값을 입력합니다.

| 필드 | 값 |
|------|-----|
| 이름 | `국가법령정보` |
| 설명 | `한국 법령·판례·행정규칙 검색 및 조회` |
| MCP 서버 URL | `https://korean-law-mcp-clone.fly.dev/mcp` |
| 인증 | **인증 없음 (None)** |
| 고급 OAuth 설정 | 비워둠 |

> 화면에 `혼합` / OAuth 클라이언트 ID·시크릿 / 콜백 URL 항목이 보여도, 인증을 **인증 없음**으로
> 바꾸면 모두 비활성화됩니다. 이 서버는 OAuth 메타데이터를 노출하지 않으므로 `혼합`으로 두면
> 등록 단계에서 실패합니다.

등록 후 ChatGPT가 자동으로 `tools/list`를 호출해 17개 도구(법령·판례·조약·해석례 등)를 가져갑니다.

---

## 운영 팁

- **로그**: `fly logs -a korean-law-mcp-clone`
- **재배포**: 코드 수정 → `fly deploy` (Dockerfile의 `MCP_REF`를 새 커밋으로 변경하면 upstream 갱신)
- **스케일 다운**: `auto_stop_machines = 'suspend'` 로 트래픽 없을 때 자동 정지 → 사실상 무료
- **타이트한 CORS**: `fly secrets set CORS_ORIGIN=https://chatgpt.com -a korean-law-mcp-clone`
  (현재 `*` 허용 — ChatGPT 외부에서도 호출 가능)
- **레이트 리밋**: `RATE_LIMIT_RPM` 환경변수 (현재 `300` req/min/IP)

---

## 참고

- upstream MCP 서버: https://github.com/chrisryugj/korean-law-mcp (MIT)
- MCP Streamable HTTP 사양: https://modelcontextprotocol.io/specification/2025-03-26/basic/transports#streamable-http
- 법제처 Open API: https://open.law.go.kr
