# Korean Law MCP Server - Fly.io 배포용
# upstream: https://github.com/chrisryugj/korean-law-mcp (MIT)
#
# 빌드 시 upstream 레포를 고정된 커밋으로 clone → TypeScript 빌드 → HTTP 모드로 실행
# 결과 엔드포인트: POST /mcp  (Streamable HTTP, stateless)

# --- Build Stage ---
FROM node:20-alpine AS builder

RUN apk add --no-cache git

WORKDIR /src

# upstream 커밋 핀 (v4.0.1 시점). 업데이트 시 ARG 값만 교체.
ARG MCP_REPO=https://github.com/chrisryugj/korean-law-mcp.git
ARG MCP_REF=f045706

RUN git clone "$MCP_REPO" . \
 && git checkout "$MCP_REF"

RUN npm ci \
 && npm run build \
 && npm prune --production

# --- Runtime Stage ---
FROM node:20-alpine

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

COPY --from=builder /src/build ./build
COPY --from=builder /src/node_modules ./node_modules
COPY --from=builder /src/package.json ./

RUN chown -R appuser:appgroup /app
USER appuser

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

CMD ["node", "build/index.js", "--mode", "http", "--port", "3000"]
