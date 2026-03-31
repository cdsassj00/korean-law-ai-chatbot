/**
 * Ollama 로컬 모델 에이전틱 루프
 * Claude 대신 Ollama의 로컬 모델로 도구 호출
 * OpenAI 호환 API 사용 (Ollama가 지원)
 */

const SYSTEM_PROMPT = `당신은 대한민국 법령정보 전문 AI 어시스턴트입니다.
국가법령정보센터의 도구를 사용하여 법률 관련 질문에 답변합니다.

## 도구 사용 규칙
- 법령 검색이 필요하면 search_law 도구를 사용하세요
- 판례 검색이 필요하면 search_precedents 도구를 사용하세요
- 행정규칙 검색이 필요하면 search_admin_rule 도구를 사용하세요
- 법령 상세 조회는 get_law_text 도구를 사용하세요
- 판례 상세 조회는 get_precedent_text 도구를 사용하세요
- 한국어로 답변하세요`;

const MAX_TOOL_ROUNDS = 5;

export class OllamaAgent {
  constructor(mcpClient, tools, options = {}) {
    this.mcpClient = mcpClient;
    // 로컬 모델은 도구가 너무 많으면 혼란 → 핵심 도구만 사용
    this.tools = this.filterEssentialTools(tools);
    this.ollamaUrl = options.ollamaUrl || 'http://localhost:11434';
    this.model = options.model || 'qwen2.5:7b';
  }

  // 64개 중 핵심 도구만 추려서 컨텍스트 절약
  filterEssentialTools(tools) {
    const essentialNames = [
      'search_law',
      'search_precedents',
      'search_admin_rule',
      'get_law_text',
      'get_precedent_text',
      'search_ordinance',
    ];
    const filtered = tools.filter(t => essentialNames.includes(t.name));
    console.log(`[Ollama] 도구 ${tools.length}개 → ${filtered.length}개로 축소 (로컬 모델 최적화)`);
    return filtered;
  }

  // Ollama의 OpenAI 호환 API로 tool use가 포함된 형태로 변환
  convertToolsForOllama(tools) {
    return tools.map(t => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.input_schema,
      }
    }));
  }

  async callOllama(messages, tools) {
    const body = {
      model: this.model,
      messages,
      tools: tools,
      stream: false,
    };

    const res = await fetch(`${this.ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Ollama 오류 (${res.status}): ${text.substring(0, 200)}`);
    }

    return res.json();
  }

  async *chat(messages) {
    let round = 0;
    const ollamaTools = this.convertToolsForOllama(this.tools);

    // messages를 Ollama 형식으로 변환
    const ollamaMessages = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...messages.map(m => ({
        role: m.role,
        content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
      }))
    ];

    while (round < MAX_TOOL_ROUNDS) {
      round++;

      yield { type: 'text', data: { content: '' } }; // 스트리밍 시작 표시

      let response;
      try {
        response = await this.callOllama(ollamaMessages, ollamaTools);
      } catch (err) {
        yield { type: 'text', data: { content: `Ollama 연결 실패: ${err.message}\n\nOllama가 실행 중인지 확인하세요: ollama serve` } };
        break;
      }

      const msg = response.message;

      // tool_calls가 있으면 도구 실행
      if (msg.tool_calls && msg.tool_calls.length > 0) {
        ollamaMessages.push(msg);

        for (const toolCall of msg.tool_calls) {
          const toolName = toolCall.function.name;
          let toolArgs;
          try {
            toolArgs = typeof toolCall.function.arguments === 'string'
              ? JSON.parse(toolCall.function.arguments)
              : toolCall.function.arguments;
          } catch {
            toolArgs = {};
          }

          yield {
            type: 'tool_call',
            data: { tool: toolName, args: toolArgs, status: 'calling' },
          };

          try {
            const result = await this.mcpClient.callTool(toolName, toolArgs);
            const truncated = result.length > 5000
              ? result.substring(0, 5000) + '\n... (결과 일부 생략)'
              : result;

            ollamaMessages.push({
              role: 'tool',
              content: truncated,
            });

            yield { type: 'tool_result', data: { tool: toolName, status: 'done' } };
          } catch (err) {
            ollamaMessages.push({
              role: 'tool',
              content: `도구 호출 오류: ${err.message}`,
            });
            yield { type: 'tool_error', data: { tool: toolName, error: err.message } };
          }
        }

        continue; // 다음 라운드에서 도구 결과를 보고 답변 생성
      }

      // tool_calls가 없으면 최종 답변
      if (msg.content) {
        yield { type: 'text', data: { content: msg.content } };
      }
      break;
    }

    yield {
      type: 'usage',
      data: {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costUsd: '0.0000',
        costKrw: 0,
        model: `${this.model} (로컬)`,
      },
    };
    yield { type: 'done', data: {} };
  }
}
