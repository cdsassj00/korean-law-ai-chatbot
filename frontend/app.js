// 법령정보 AI 챗봇 - 에이전트 클라이언트
(function () {
  const $ = (sel) => document.querySelector(sel);
  const AGENT_URL = () => $('#server-url').value.replace(/\/+$/, '') || window.location.origin;

  const chatContainer = $('#chat-container');
  const userInput = $('#user-input');
  const sendBtn = $('#send-btn');
  const modalOverlay = $('#modal-overlay');
  const modalTitle = $('#modal-title');
  const modalBody = $('#modal-body');

  let conversationId = null;
  let isStreaming = false;

  // ─── 유틸 ───
  function esc(str) {
    if (!str) return '';
    const d = document.createElement('div');
    d.textContent = String(str);
    return d.innerHTML;
  }

  // 간단한 마크다운 렌더링
  function renderMarkdown(text) {
    return esc(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`(.+?)`/g, '<code>$1</code>')
      .replace(/^### (.+)$/gm, '<h4 style="margin:12px 0 4px;color:#1a365d">$1</h4>')
      .replace(/^## (.+)$/gm, '<h3 style="margin:14px 0 6px;color:#1a365d">$1</h3>')
      .replace(/^# (.+)$/gm, '<h2 style="margin:16px 0 8px;color:#1a365d">$1</h2>')
      .replace(/^- (.+)$/gm, '<li>$1</li>')
      .replace(/(<li>.*<\/li>\n?)+/g, '<ul style="margin:4px 0;padding-left:20px">$&</ul>')
      .replace(/\n/g, '<br>');
  }

  function scrollToBottom() {
    chatContainer.scrollTop = chatContainer.scrollHeight;
  }

  function removeWelcome() {
    const w = chatContainer.querySelector('.welcome');
    if (w) w.remove();
  }

  // ─── 메시지 렌더 ───
  function addUserMessage(text) {
    removeWelcome();
    const div = document.createElement('div');
    div.className = 'message message-user';
    div.innerHTML = `<div class="bubble">${esc(text)}</div>`;
    chatContainer.appendChild(div);
    scrollToBottom();
  }

  function addBotMessage() {
    removeWelcome();
    const div = document.createElement('div');
    div.className = 'message message-bot';
    div.innerHTML = `<div class="bot-avatar">&#9878;</div><div class="bubble"><span class="streaming-cursor"></span></div>`;
    chatContainer.appendChild(div);
    scrollToBottom();
    return div.querySelector('.bubble');
  }

  function addToolIndicator(bubble, toolName) {
    let indicator = bubble.querySelector('.tool-indicator');
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.className = 'tool-indicator';
      bubble.insertBefore(indicator, bubble.firstChild);
    }
    const toolLabel = {
      search_law: '법령 검색',
      search_precedents: '판례 검색',
      search_admin_rule: '행정규칙 검색',
      search_ordinance: '자치법규 검색',
      get_law_text: '법령 조문 조회',
      get_precedent_text: '판례 상세 조회',
      chain_full_research: '종합 리서치',
    }[toolName] || toolName;

    indicator.innerHTML = `<div class="tool-chip"><span class="tool-spinner"></span>${esc(toolLabel)} 호출 중...</div>`;
    scrollToBottom();
  }

  function finishToolIndicator(bubble) {
    const indicator = bubble.querySelector('.tool-indicator');
    if (indicator) {
      indicator.querySelectorAll('.tool-chip').forEach(chip => {
        chip.querySelector('.tool-spinner')?.remove();
        chip.classList.add('tool-done');
        chip.textContent = chip.textContent.replace(' 호출 중...', ' ✓');
      });
    }
  }

  // ─── SSE 스트리밍 핸들러 ───
  async function streamChat(message) {
    const bubble = addBotMessage();
    let textContent = '';

    try {
      const response = await fetch(`${AGENT_URL()}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, conversationId }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: response.statusText }));
        bubble.innerHTML = `<div class="error-msg">${esc(err.error || '서버 오류')}</div>`;
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // 미완성 마지막 줄 보존

        let eventType = '';
        for (const line of lines) {
          if (line.startsWith('event: ')) {
            eventType = line.slice(7).trim();
          } else if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              handleSSEEvent(eventType, data, bubble, (t) => { textContent += t; });
            } catch {}
          }
        }
      }

      // 커서 제거, 최종 마크다운 렌더링
      bubble.querySelector('.streaming-cursor')?.remove();
      if (textContent) {
        bubble.innerHTML = '';
        const indicator = document.createElement('div');
        // 도구 호출 이력이 있으면 보존
        const toolDone = bubble.parentElement.querySelector('.tool-indicator');
        bubble.innerHTML = renderMarkdown(textContent);
        if (toolDone) bubble.insertBefore(toolDone, bubble.firstChild);
      }
    } catch (err) {
      bubble.querySelector('.streaming-cursor')?.remove();
      bubble.innerHTML = `<div class="error-msg">연결 실패: ${esc(err.message)}<br><small>에이전트 서버(localhost:3002)가 실행 중인지 확인하세요.</small></div>`;
    }
  }

  function handleSSEEvent(type, data, bubble, appendText) {
    switch (type) {
      case 'start':
        if (data.conversationId) conversationId = data.conversationId;
        break;
      case 'text':
        if (data.content) {
          appendText(data.content);
          // 스트리밍 텍스트 표시 (커서 앞에 삽입)
          const cursor = bubble.querySelector('.streaming-cursor');
          if (cursor) {
            const span = document.createElement('span');
            span.textContent = data.content;
            bubble.insertBefore(span, cursor);
          }
          scrollToBottom();
        }
        break;
      case 'tool_call':
        addToolIndicator(bubble, data.tool);
        break;
      case 'tool_result':
        finishToolIndicator(bubble);
        break;
      case 'tool_error':
        finishToolIndicator(bubble);
        break;
      case 'usage':
        const ud = $('#usage-display');
        if (ud) {
          ud.innerHTML = `${data.model} | ${data.totalTokens.toLocaleString()}토큰 | <span class="cost">$${data.costUsd} (~${data.costKrw}원)</span>`;
        }
        break;
      case 'error':
        bubble.querySelector('.streaming-cursor')?.remove();
        bubble.innerHTML += `<div class="error-msg">${esc(data.error)}</div>`;
        break;
    }
  }

  // ─── 메인 핸들러 ───
  async function handleSend() {
    const msg = userInput.value.trim();
    if (!msg || isStreaming) return;

    isStreaming = true;
    sendBtn.disabled = true;
    addUserMessage(msg);
    userInput.value = '';

    await streamChat(msg);

    isStreaming = false;
    sendBtn.disabled = false;
    userInput.focus();
  }

  // ─── 이벤트 바인딩 ───
  sendBtn.addEventListener('click', handleSend);
  userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  });

  document.querySelectorAll('.example-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      userInput.value = btn.dataset.msg;
      handleSend();
    });
  });

  document.querySelectorAll('.quick-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      userInput.value = btn.dataset.query;
      handleSend();
    });
  });

  // ─── AI 모드 탭 전환 ───
  document.querySelectorAll('.mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.mode-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const mode = tab.dataset.mode;
      $('#claude-settings').style.display = mode === 'claude' ? '' : 'none';
      $('#ollama-settings').style.display = mode === 'ollama' ? '' : 'none';
    });
  });

  // 설정 저장
  $('#save-settings').addEventListener('click', async () => {
    const status = $('#settings-status');
    status.textContent = '저장 중...';
    status.className = 'health-status';

    const activeTab = document.querySelector('.mode-tab.active');
    const mode = activeTab?.dataset.mode || 'claude';

    const body = { aiMode: mode };
    if (mode === 'claude') {
      const key = $('#anthropic-key').value.trim();
      if (key) body.anthropicKey = key;
    } else {
      body.ollamaModel = $('#ollama-model').value.trim() || 'qwen2.5:7b';
      body.ollamaUrl = $('#ollama-url').value.trim() || 'http://localhost:11434';
    }

    try {
      const res = await fetch(`${AGENT_URL()}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.ok) {
        const label = data.aiMode === 'ollama' ? `Ollama (${data.ollamaModel})` : 'Claude Haiku 4.5';
        status.textContent = `저장 완료: ${label}`;
        status.className = 'health-status ok';
      }
    } catch (err) {
      status.textContent = `저장 실패: ${err.message}`;
      status.className = 'health-status error';
    }
  });

  // 시작 시 서버 설정 로드
  (async () => {
    try {
      const res = await fetch(`${AGENT_URL()}/config`);
      const cfg = await res.json();
      // 탭 활성화
      document.querySelectorAll('.mode-tab').forEach(t => {
        t.classList.toggle('active', t.dataset.mode === cfg.aiMode);
      });
      $('#claude-settings').style.display = cfg.aiMode === 'claude' ? '' : 'none';
      $('#ollama-settings').style.display = cfg.aiMode === 'ollama' ? '' : 'none';
      if (cfg.ollamaModel) $('#ollama-model').value = cfg.ollamaModel;
      if (cfg.ollamaUrl) $('#ollama-url').value = cfg.ollamaUrl;
    } catch {}
  })();

  // 헬스체크
  $('#health-check').addEventListener('click', async () => {
    const status = $('#health-status');
    status.textContent = '확인 중...';
    status.className = 'health-status';
    try {
      const res = await fetch(`${AGENT_URL()}/health`);
      const data = await res.json();
      const modelLabel = data.aiMode === 'ollama' ? data.model : 'Claude';
      status.textContent = `연결 성공 (${modelLabel}, 도구 ${data.toolCount}개)`;
      status.className = 'health-status ok';
    } catch (err) {
      status.textContent = `연결 실패: ${err.message}`;
      status.className = 'health-status error';
    }
  });

  // 모달
  $('#modal-close').addEventListener('click', () => modalOverlay.classList.remove('active'));
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) modalOverlay.classList.remove('active');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') modalOverlay.classList.remove('active');
  });
})();
