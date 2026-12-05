// Lume AI - provider registry and one OpenAI-compatible streaming client.
//
// All six services expose the OpenAI Chat Completions shape, so a single
// request builder is enough. They differ only in base URL, default model,
// a couple of headers and how errors are surfaced.
//
// No key is ever shipped with this file.

import { consumeSSE } from './sse.js';

export class ProviderError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
  }
}

export const PROVIDERS = {
  opencode: {
    id: 'opencode',
    label: 'OpenCodeGo',
    host: 'opencode.ai',
    baseUrl: 'https://opencode.ai/inference/go/openai/v1',
    defaultModel: '',
    modelPlaceholder: '填写 OpenCodeGo 提供的模型 ID',
    hint: 'Go 套餐网关。模型 ID 以控制台为准。若套餐要求会话头，请填写 ses_ 开头的会话 ID。',
    needsSession: true,
    sessionHint: 'ses_ 开头，可留空'
  },
  'minimax-cn': {
    id: 'minimax-cn',
    label: 'MiniMax（国内）',
    host: 'api.minimax.cn',
    baseUrl: 'https://api.minimax.cn/v1',
    defaultModel: 'MiniMax-M2',
    modelPlaceholder: 'MiniMax-M2',
    hint: '国内站 api.minimax.cn，需在 MiniMax 开放平台创建密钥。'
  },
  'minimax-intl': {
    id: 'minimax-intl',
    label: 'MiniMax（国际）',
    host: 'api.minimax.io',
    baseUrl: 'https://api.minimax.io/v1',
    defaultModel: 'MiniMax-M2',
    modelPlaceholder: 'MiniMax-M2',
    hint: '国际站 api.minimax.io，与国内站的密钥不通用。'
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    host: 'api.deepseek.com',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    modelPlaceholder: 'deepseek-chat / deepseek-reasoner',
    hint: 'deepseek-chat 通用对话；deepseek-reasoner 会返回思考过程。'
  },
  qwen: {
    id: 'qwen',
    label: 'Qwen（通义千问）',
    host: 'dashscope.aliyuncs.com',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    modelPlaceholder: 'qwen-plus / qwen-max / qwen-turbo / qwen-long',
    hint: '阿里云百炼 DashScope 的 OpenAI 兼容模式。'
  },
  volcengine: {
    id: 'volcengine',
    label: '火山引擎方舟',
    host: 'ark.cn-beijing.volces.com',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: '',
    modelPlaceholder: 'ep-2024...（推理接入点 ID）',
    hint: '火山方舟的 model 字段要填「推理接入点 ID」，不是模型展示名。'
  },
  custom: {
    id: 'custom',
    label: '自定义 API',
    host: '',
    baseUrl: '',
    defaultModel: '',
    modelPlaceholder: '例如 gpt-4o-mini / qwen2.5',
    hint: '任意 OpenAI 兼容端点：填完整的 Base URL（到 /v1 为止），模型名和 Key 以服务商为准。',
    allowEmptyKey: true,
    custom: true
  }
};

export const PROVIDER_LIST = Object.values(PROVIDERS);

export function getProvider(id) {
  return PROVIDERS[id] || null;
}

export function normalizeBaseUrl(baseUrl, providerId) {
  const fallback = getProvider(providerId)?.baseUrl || '';
  let url = String(baseUrl || fallback).trim();
  if (!url) return '';
  url = url.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(url)) return url;
  return `${url}/chat/completions`;
}

// Some gateways (OpenCodeGo) want a routing/session header. Generating a
// client-side id keeps the conversation pinned to one backend shard; the
// service returns HTTP 400 when the header is missing entirely.
export function newSessionId() {
  const bytes = new Uint8Array(12);
  if (globalThis.crypto?.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `ses_${hex}`;
}

function buildHeaders(credential) {
  const provider = getProvider(credential.provider);
  const headers = { 'Content-Type': 'application/json' };
  const key = String(credential.key || '').trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  if (provider?.needsSession) {
    const session = String(credential.session || '').trim() || newSessionId();
    // Cache on the credential object so later turns reuse the same session.
    credential.session = session;
    headers['x-opencode-session'] = session;
  }
  return headers;
}

// Turn a base URL into its model-listing endpoint. Accepts both `.../v1` and
// a full `.../v1/chat/completions`.
function modelsUrl(baseUrl, providerId) {
  const url = normalizeBaseUrl(baseUrl, providerId).replace(/\/chat\/completions$/i, '');
  return url ? `${url}/models` : '';
}

/**
 * Ask the provider for its model list (OpenAI-compatible `GET /models`).
 * @param {object} options
 * @param {object} options.credential  { provider, key, baseUrl, session }
 * @returns {Promise<string[]>}
 */
export async function fetchModels({ credential }) {
  const provider = getProvider(credential.provider);
  if (!provider) throw new ProviderError('未知的服务商');

  const url = modelsUrl(credential.baseUrl, credential.provider);
  if (!url) throw new ProviderError('请先填写 Base URL');
  if (!/^https:\/\//i.test(url)) throw new ProviderError('Base URL 必须是 https 地址');

  let response;
  try {
    response = await fetch(url, { headers: buildHeaders(credential) });
  } catch {
    throw new ProviderError('无法连接服务商：检查网络、Base URL，或该域名是否已授权给扩展。');
  }
  if (!response.ok) throw await toProviderError(response);

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ProviderError('上游返回的不是 JSON，可能不是 OpenAI 兼容接口。');
  }

  const raw = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.models)
        ? payload.models
        : [];

  const ids = [];
  for (const item of raw) {
    const id = typeof item === 'string' ? item : item?.id || item?.name || item?.model;
    if (id && !ids.includes(String(id))) ids.push(String(id));
  }
  return ids;
}

function normalizeContent(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === 'string') return part;
        return part?.text || part?.content || '';
      })
      .join('');
  }
  return '';
}

function readDelta(payload) {
  const choice = payload?.choices?.[0];
  const delta = choice?.delta || choice?.message || {};
  return {
    content: normalizeContent(delta.content),
    reasoning: normalizeContent(delta.reasoning_content ?? delta.reasoning)
  };
}

function readMessage(payload) {
  const message = payload?.choices?.[0]?.message || {};
  return {
    content: normalizeContent(message.content),
    reasoning: normalizeContent(message.reasoning_content ?? message.reasoning)
  };
}

// MiniMax puts business errors in `base_resp`; other services use `error`.
function assertNoPayloadError(payload) {
  const base = payload?.base_resp;
  if (base && typeof base.status_code === 'number' && base.status_code !== 0) {
    throw new ProviderError(base.status_msg || `MiniMax 错误码 ${base.status_code}`, base.status_code);
  }
  if (payload?.error) {
    const detail = payload.error.message || payload.error.code || String(payload.error);
    throw new ProviderError(String(detail).slice(0, 400), Number(payload.error.code) || 0);
  }
}

const STATUS_HINTS = {
  400: '请求被拒绝，检查模型名或参数',
  401: 'API Key 无效或已过期',
  403: '没有访问权限，或账号未开通该模型',
  404: 'Base URL 或模型名不存在',
  408: '请求超时',
  429: '触发限流或余额不足',
  500: '服务商内部错误',
  502: '服务商网关错误',
  503: '服务商暂时不可用'
};

async function toProviderError(response) {
  let detail = '';
  try {
    const text = await response.text();
    try {
      const payload = JSON.parse(text);
      detail =
        payload?.error?.message ||
        payload?.message ||
        payload?.base_resp?.status_msg ||
        text;
    } catch {
      detail = text;
    }
  } catch {
    // Body already consumed or empty.
  }

  const parts = [`HTTP ${response.status}`];
  if (STATUS_HINTS[response.status]) parts.push(STATUS_HINTS[response.status]);
  if (detail) parts.push(String(detail).replace(/\s+/g, ' ').slice(0, 360));
  return new ProviderError(parts.join(' · '), response.status);
}

/**
 * Send one chat completion and stream the answer back.
 *
 * @param {object} options
 * @param {object} options.credential  { provider, key, baseUrl, model, session }
 * @param {Array}  options.messages    OpenAI-style messages
 * @param {AbortSignal} [options.signal]
 * @param {(text: string) => void} [options.onDelta]
 * @param {(text: string) => void} [options.onReasoning]
 * @returns {Promise<{content: string, reasoning: string, model: string}>}
 */
export async function streamChat({ credential, messages, signal, onDelta, onReasoning }) {
  const provider = getProvider(credential.provider);
  if (!provider) throw new ProviderError('未知的服务商');

  const model = String(credential.model || provider.defaultModel || '').trim();
  if (!model) throw new ProviderError('还没有填写模型名');
  if (!credential.key && !provider.allowEmptyKey) {
    throw new ProviderError('还没有填写 API Key');
  }

  const url = normalizeBaseUrl(credential.baseUrl, credential.provider);
  if (!/^https:\/\//i.test(url)) throw new ProviderError('Base URL 必须是 https 地址');

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: buildHeaders(credential),
      body: JSON.stringify({ model, messages, stream: true }),
      signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ProviderError(
      '无法连接服务商：检查网络、Base URL，或该域名是否已授权给扩展。',
      0
    );
  }

  if (!response.ok) throw await toProviderError(response);

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const payload = await response.json();
    assertNoPayloadError(payload);
    const { content, reasoning } = readMessage(payload);
    if (reasoning) onReasoning?.(reasoning);
    if (content) onDelta?.(content);
    return { content, reasoning, model };
  }

  let content = '';
  let reasoning = '';
  let finished = false;

  await consumeSSE(response, ({ data }) => {
    if (finished || data === '[DONE]') {
      finished = true;
      return;
    }

    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      return; // Ignore keep-alive or partial noise.
    }

    assertNoPayloadError(payload);
    const delta = readDelta(payload);

    if (delta.reasoning) {
      reasoning += delta.reasoning;
      onReasoning?.(delta.reasoning);
    }
    if (delta.content) {
      content += delta.content;
      onDelta?.(delta.content);
    }
  });

  if (!content && !reasoning) {
    throw new ProviderError('服务商没有返回内容，请检查模型名或账户额度。', 0);
  }

  return { content, reasoning, model };
}
