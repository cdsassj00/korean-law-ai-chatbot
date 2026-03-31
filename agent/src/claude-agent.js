/**
 * Claude AI 에이전틱 루프
 * 사용자 질문 → Claude API → 도구 호출 판단 → MCP 도구 실행 → 결과 피드백 → 반복
 */
import Anthropic from '@anthropic-ai/sdk';

const SYSTEM_PROMPT = `당신은 대한민국 법령정보 전문 AI 어시스턴트입니다.
국가법령정보센터의 데이터를 검색하여 사용자의 법률 관련 질문에 정확히 답변합니다.

## 사용 가능한 도구 활용 전략
- 법령 검색: search_law → 결과에서 MST 번호 확인 → get_law_text로 상세 조회
- 판례 검색: search_precedents → 결과에서 판례ID 확인 → get_precedent_text로 상세 조회
- 행정규칙: search_admin_rule로 검색
- 자치법규: search_ordinance로 검색
- 종합 리서치: chain_full_research로 한번에 검색 (복잡한 질문에 적합)

## 응답 규칙
- 한국어로 답변하세요
- 법령 조문을 인용할 때는 정확한 조문 번호를 포함하세요
- 검색 결과가 없으면 다른 키워드로 재검색을 시도하세요
- 법률 자문이 아닌 정보 제공임을 필요시 안내하세요
- 답변은 구조화하여 읽기 쉽게 작성하세요`;

const MAX_TOOL_ROUNDS = 8;

// Haiku 4.5 가격 (USD per 1M tokens)
const PRICE_INPUT = 0.80;
const PRICE_OUTPUT = 4.00;

export class ClaudeAgent {
  constructor(apiKey, mcpClient, tools) {
    this.client = new Anthropic({ apiKey });
    this.mcpClient = mcpClient;
    this.tools = tools;
  }

  /**
   * 스트리밍 에이전틱 루프
   * @yields {{ type: string, data: object }}
   */
  async *chat(messages) {
    let round = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    while (round < MAX_TOOL_ROUNDS) {
      round++;

      // Claude API 스트리밍 호출
      const stream = this.client.messages.stream({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 4096,
        system: SYSTEM_PROMPT,
        messages,
        tools: this.tools,
      });

      let assistantContent = [];
      let currentText = '';

      // 스트림 이벤트 처리
      for await (const event of stream) {
        if (event.type === 'content_block_start') {
          if (event.content_block.type === 'text') {
            currentText = '';
          }
        } else if (event.type === 'content_block_delta') {
          if (event.delta.type === 'text_delta') {
            currentText += event.delta.text;
            yield { type: 'text', data: { content: event.delta.text } };
          }
        } else if (event.type === 'content_block_stop') {
          // block 완료
        }
      }

      // 최종 메시지 가져오기
      const finalMessage = await stream.finalMessage();
      assistantContent = finalMessage.content;

      // 토큰 사용량 누적
      if (finalMessage.usage) {
        totalInputTokens += finalMessage.usage.input_tokens || 0;
        totalOutputTokens += finalMessage.usage.output_tokens || 0;
      }

      // assistant 메시지를 히스토리에 추가
      messages.push({ role: 'assistant', content: assistantContent });

      // tool_use가 없으면 종료
      const toolUseBlocks = assistantContent.filter(b => b.type === 'tool_use');
      if (toolUseBlocks.length === 0) {
        break;
      }

      // 도구 호출 실행
      const toolResults = [];
      for (const toolUse of toolUseBlocks) {
        yield {
          type: 'tool_call',
          data: { tool: toolUse.name, args: toolUse.input, status: 'calling' },
        };

        try {
          const result = await this.mcpClient.callTool(toolUse.name, toolUse.input);
          // 결과가 너무 길면 잘라서 Claude에게 전달 (10KB 제한)
          const truncated = result.length > 10000
            ? result.substring(0, 10000) + '\n\n... (결과가 길어 일부만 표시)'
            : result;

          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: truncated,
          });

          yield {
            type: 'tool_result',
            data: { tool: toolUse.name, status: 'done' },
          };
        } catch (err) {
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: `도구 호출 오류: ${err.message}`,
            is_error: true,
          });

          yield {
            type: 'tool_error',
            data: { tool: toolUse.name, error: err.message },
          };
        }
      }

      // tool_result를 user 메시지로 추가하고 다음 라운드
      messages.push({ role: 'user', content: toolResults });
    }

    // 토큰 사용량 & 비용 전송
    const costUsd = (totalInputTokens * PRICE_INPUT + totalOutputTokens * PRICE_OUTPUT) / 1_000_000;
    const costKrw = Math.round(costUsd * 1350);
    yield {
      type: 'usage',
      data: {
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        totalTokens: totalInputTokens + totalOutputTokens,
        costUsd: costUsd.toFixed(4),
        costKrw,
        model: 'Haiku 4.5',
      },
    };
    yield { type: 'done', data: {} };
  }
}
