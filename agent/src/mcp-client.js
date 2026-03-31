/**
 * MCP 서버 클라이언트 - JSON-RPC over HTTP
 * MCP 서버에 세션 관리, 도구 목록 조회, 도구 호출을 수행
 */

export class McpClient {
  constructor(serverUrl, apiKey) {
    this.serverUrl = serverUrl;
    this.apiKey = apiKey;
    this.sessionId = null;
    this.requestId = 0;
  }

  async request(method, params, isNotification = false) {
    this.requestId++;
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream',
    };
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId;
    if (this.apiKey) headers['x-api-key'] = this.apiKey;

    const body = { jsonrpc: '2.0', method, params: params || {} };
    if (!isNotification) body.id = this.requestId;

    const res = await fetch(`${this.serverUrl}/mcp`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    // 세션 ID 저장
    const sid = res.headers.get('mcp-session-id');
    if (sid) this.sessionId = sid;

    if (isNotification) return null;

    if (res.status === 404) {
      this.sessionId = null;
      throw new Error('MCP_SESSION_EXPIRED');
    }

    if (!res.ok) {
      throw new Error(`MCP error: ${res.status} ${res.statusText}`);
    }

    const text = await res.text();
    if (!text.trim()) return null;

    // SSE 형식 파싱
    if (text.includes('event:') || text.includes('data:')) {
      const lines = text.split('\n');
      let lastData = null;
      for (const line of lines) {
        if (line.startsWith('data:')) {
          try { lastData = JSON.parse(line.slice(5).trim()); } catch {}
        }
      }
      return lastData;
    }

    return JSON.parse(text);
  }

  async initialize() {
    console.log('[MCP] Initializing session...');
    const res = await this.request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'korean-law-agent', version: '1.0.0' },
    });

    if (res?.result) {
      console.log(`[MCP] Connected: ${res.result.serverInfo?.name} v${res.result.serverInfo?.version}`);
      await this.request('notifications/initialized', {}, true);
      return res.result;
    }
    throw new Error('MCP initialization failed');
  }

  async listTools() {
    const res = await this.request('tools/list', {});
    const tools = res?.result?.tools || [];
    console.log(`[MCP] Loaded ${tools.length} tools`);
    return tools;
  }

  async callTool(name, args) {
    try {
      const res = await this.request('tools/call', { name, arguments: args });

      if (res?.result?.content) {
        const textContent = res.result.content.find(c => c.type === 'text');
        return textContent?.text || '';
      }
      return JSON.stringify(res?.result || {});
    } catch (err) {
      if (err.message === 'MCP_SESSION_EXPIRED') {
        console.log('[MCP] Session expired, re-initializing...');
        await this.initialize();
        return this.callTool(name, args);
      }
      throw err;
    }
  }
}

/**
 * MCP 도구 스키마를 Claude API 형식으로 변환
 */
export function convertToolsForClaude(mcpTools) {
  return mcpTools.map(tool => {
    const schema = { ...(tool.inputSchema || {}) };

    // apiKey 파라미터 제거 (에이전트가 자동 처리)
    if (schema.properties?.apiKey) {
      delete schema.properties.apiKey;
      if (schema.required) {
        schema.required = schema.required.filter(r => r !== 'apiKey');
      }
    }

    return {
      name: tool.name,
      description: tool.description || '',
      input_schema: schema,
    };
  });
}
