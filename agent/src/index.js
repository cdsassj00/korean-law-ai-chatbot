/**
 * 법령정보 AI 챗봇 - 에이전트 서버
 * 프론트엔드 ↔ 에이전트(Claude API) ↔ MCP 서버 ↔ 법제처 API
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// 수동 .env 로드 (dotenv ESM 호환 문제 우회)
const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, '..', '.env');
try {
  const envContent = readFileSync(envPath, 'utf-8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const key = trimmed.substring(0, eqIdx).trim();
      const val = trimmed.substring(eqIdx + 1).trim();
      if (!process.env[key]) process.env[key] = val;
    }
  }
} catch (e) {
  console.error('.env 로드 실패:', e.message);
}
import express from 'express';
import cors from 'cors';
import { McpClient, convertToolsForClaude } from './mcp-client.js';
import { ClaudeAgent } from './claude-agent.js';
import { OllamaAgent } from './ollama-agent.js';
import { getOrCreateConversation, addMessage, getMessages } from './conversation.js';

const PORT = process.env.PORT || 3002;
const MCP_URL = process.env.MCP_SERVER_URL || 'http://localhost:8096';
const MCP_KEY = process.env.MCP_API_KEY || 'cdsa';
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;

// AI 모델 설정: "claude" 또는 "ollama"
const AI_MODE = process.env.AI_MODE || 'claude';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:7b';
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';

if (AI_MODE === 'claude' && (!ANTHROPIC_KEY || ANTHROPIC_KEY.includes('여기에'))) {
  console.error('ANTHROPIC_API_KEY가 설정되지 않았습니다. agent/.env 파일을 확인하세요.');
  console.error('또는 AI_MODE=ollama 로 로컬 모델을 사용하세요.');
  process.exit(1);
}

// 글로벌 상태
let mcpClient;
let claudeTools = [];
let mcpReady = false;

async function initMcp() {
  mcpClient = new McpClient(MCP_URL, MCP_KEY);
  await mcpClient.initialize();
  const mcpTools = await mcpClient.listTools();
  claudeTools = convertToolsForClaude(mcpTools);
  mcpReady = true;
  console.log(`[Agent] ${claudeTools.length}개 도구 로드 완료`);
}

// Express 앱
const app = express();
app.use(cors());
app.use(express.json());

// 프론트엔드 정적 파일 서빙
const frontendDir = join(__dirname, '..', '..', 'frontend');
app.use(express.static(frontendDir));

// 런타임 설정 (프론트엔드에서 변경 가능)
let runtimeConfig = {
  aiMode: AI_MODE,
  anthropicKey: ANTHROPIC_KEY || '',
  ollamaModel: OLLAMA_MODEL,
  ollamaUrl: OLLAMA_URL,
};

// 헬스체크
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    mcpConnected: mcpReady,
    toolCount: claudeTools.length,
    aiMode: runtimeConfig.aiMode,
    model: runtimeConfig.aiMode === 'ollama'
      ? runtimeConfig.ollamaModel
      : 'Haiku 4.5',
  });
});

// 설정 조회
app.get('/config', (req, res) => {
  res.json({
    aiMode: runtimeConfig.aiMode,
    hasAnthropicKey: !!runtimeConfig.anthropicKey && !runtimeConfig.anthropicKey.includes('여기에'),
    ollamaModel: runtimeConfig.ollamaModel,
    ollamaUrl: runtimeConfig.ollamaUrl,
  });
});

// 설정 변경
app.post('/config', (req, res) => {
  const { aiMode, anthropicKey, ollamaModel, ollamaUrl } = req.body;
  if (aiMode) runtimeConfig.aiMode = aiMode;
  if (anthropicKey) runtimeConfig.anthropicKey = anthropicKey;
  if (ollamaModel) runtimeConfig.ollamaModel = ollamaModel;
  if (ollamaUrl) runtimeConfig.ollamaUrl = ollamaUrl;
  console.log(`[Agent] 설정 변경: ${runtimeConfig.aiMode} (${runtimeConfig.aiMode === 'ollama' ? runtimeConfig.ollamaModel : 'Haiku 4.5'})`);
  res.json({ ok: true, ...runtimeConfig, anthropicKey: undefined });
});

// 메인 채팅 엔드포인트 (SSE 스트리밍)
app.post('/chat', async (req, res) => {
  const { message, conversationId } = req.body;

  if (!message) {
    return res.status(400).json({ error: 'message is required' });
  }

  if (!mcpReady) {
    return res.status(503).json({ error: 'MCP 서버에 연결되지 않았습니다.' });
  }

  // SSE 헤더
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  try {
    // 대화 관리
    const conv = getOrCreateConversation(conversationId);
    addMessage(conv.id, 'user', message);
    const messages = getMessages(conv.id);

    // conversationId 전송
    res.write(`event: start\ndata: ${JSON.stringify({ conversationId: conv.id })}\n\n`);

    // 에이전틱 루프 실행 (런타임 설정에 따라 Claude 또는 Ollama)
    const agent = runtimeConfig.aiMode === 'ollama'
      ? new OllamaAgent(mcpClient, claudeTools, { model: runtimeConfig.ollamaModel, ollamaUrl: runtimeConfig.ollamaUrl })
      : new ClaudeAgent(runtimeConfig.anthropicKey, mcpClient, claudeTools);
    let fullText = '';

    for await (const event of agent.chat(messages)) {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);

      if (event.type === 'text') {
        fullText += event.data.content;
      }
    }

    // assistant 응답을 히스토리에 저장
    if (fullText) {
      addMessage(conv.id, 'assistant', fullText);
    }
  } catch (err) {
    console.error('[Agent] Error:', err);
    res.write(`event: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`);
  }

  res.end();
});

// 서버 시작
async function main() {
  console.log('[Agent] 법령정보 AI 챗봇 에이전트 서버 시작...');
  console.log(`[Agent] AI 모드: ${AI_MODE === 'ollama' ? `Ollama (${OLLAMA_MODEL})` : 'Claude Haiku 4.5'}`);

  try {
    await initMcp();
  } catch (err) {
    console.error('[Agent] MCP 초기화 실패:', err.message);
    console.error('[Agent] MCP 서버(localhost:8096)가 실행 중인지 확인하세요.');
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`[Agent] 서버 실행 중: http://localhost:${PORT}`);
    console.log(`[Agent] 챗봇 UI: http://localhost:${PORT}`);
    console.log(`[Agent] API: POST http://localhost:${PORT}/chat`);
  });
}

main();
