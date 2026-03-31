/**
 * 대화 히스토리 관리 (in-memory)
 */
import { v4 as uuidv4 } from 'uuid';

const MAX_MESSAGES = 40;
const EXPIRE_MS = 30 * 60 * 1000; // 30분

const conversations = new Map();

export function getOrCreateConversation(id) {
  if (id && conversations.has(id)) {
    const conv = conversations.get(id);
    conv.lastAccess = Date.now();
    return conv;
  }

  const newId = id || uuidv4();
  const conv = { id: newId, messages: [], lastAccess: Date.now() };
  conversations.set(newId, conv);
  return conv;
}

export function addMessage(convId, role, content) {
  const conv = conversations.get(convId);
  if (!conv) return;

  conv.messages.push({ role, content });
  conv.lastAccess = Date.now();

  // 슬라이딩 윈도우: 오래된 메시지 제거
  while (conv.messages.length > MAX_MESSAGES) {
    conv.messages.shift();
  }
}

export function getMessages(convId) {
  const conv = conversations.get(convId);
  return conv ? [...conv.messages] : [];
}

// 만료 대화 정리 (5분마다)
setInterval(() => {
  const now = Date.now();
  for (const [id, conv] of conversations) {
    if (now - conv.lastAccess > EXPIRE_MS) {
      conversations.delete(id);
    }
  }
}, 5 * 60 * 1000);
