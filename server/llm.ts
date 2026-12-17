// Stateless BYOK LLM client. The API key arrives per request in a header,
// is used for the upstream call only, and is never stored or logged.

export interface LlmConfig {
  provider: 'openai' | 'anthropic';
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export class LlmError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export function configFromHeaders(h: Record<string, string | string[] | undefined>): LlmConfig {
  const get = (k: string) => {
    const v = h[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() ?? '';
  };
  const apiKey = get('x-llm-key');
  const baseUrl = get('x-llm-base-url').replace(/\/+$/, '');
  const model = get('x-llm-model');
  let provider = get('x-llm-provider') as LlmConfig['provider'];
  if (!apiKey) throw new LlmError('未配置 API Key：请点击右上角「模型设置」填写。', 401);
  if (!baseUrl || !/^https?:\/\//.test(baseUrl)) throw new LlmError('Base URL 无效，需以 http(s):// 开头。', 400);
  if (!model) throw new LlmError('请填写模型名称。', 400);
  if (provider !== 'anthropic' && provider !== 'openai') provider = /anthropic\.com/.test(baseUrl) ? 'anthropic' : 'openai';
  return { provider, baseUrl, apiKey, model };
}

// Upstream error bodies sometimes echo (parts of) the key; scrub before the
// text is returned to the client or persisted with the chat message.
function redact(text: string, apiKey: string): string {
  let out = text.replace(/\b(sk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{8,}/g, '[已隐藏]').replace(/\*{2,}[A-Za-z0-9]{2,8}/g, '****');
  if (apiKey && apiKey.length >= 8) out = out.split(apiKey).join('[已隐藏]').split(apiKey.slice(-6)).join('******');
  return out;
}

function describeUpstreamError(status: number, body: string): string {
  let detail = body.slice(0, 300);
  try {
    const j = JSON.parse(body);
    detail = j?.error?.message || j?.message || j?.error || detail;
    if (typeof detail !== 'string') detail = JSON.stringify(detail).slice(0, 300);
  } catch {}
  const hint =
    status === 401 || status === 403
      ? 'API Key 无效或无权限'
      : status === 404
        ? 'Base URL 或模型名不正确'
        : status === 402 || status === 429
          ? '额度不足或请求过于频繁'
          : `上游返回 ${status}`;
  return `${hint}：${detail}`;
}

async function* readSSE(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  if (buf.trim().startsWith('data:')) yield buf.trim().slice(5).trim();
}

/** Stream text deltas from the configured provider. */
export async function* streamChat(
  cfg: LlmConfig,
  messages: LlmMessage[],
  opts: { signal?: AbortSignal; maxTokens?: number; temperature?: number; onReasoning?: (chunk: string) => void } = {},
): AsyncGenerator<string> {
  const maxTokens = opts.maxTokens ?? 16000;
  let res: Response;
  try {
    if (cfg.provider === 'anthropic') {
      const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
      const url = /\/v1$/.test(cfg.baseUrl) ? `${cfg.baseUrl}/messages` : `${cfg.baseUrl}/v1/messages`;
      res = await fetch(url, {
        method: 'POST',
        signal: opts.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': cfg.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: maxTokens,
          stream: true,
          system,
          messages: messages.filter((m) => m.role !== 'system'),
        }),
      });
    } else {
      res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        signal: opts.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: cfg.model,
          stream: true,
          max_tokens: maxTokens,
          temperature: opts.temperature ?? 0.4,
          messages,
          // Reasoning models on OpenRouter otherwise think for minutes and can
          // spend the whole output budget before writing any content.
          ...(/openrouter\.ai/.test(cfg.baseUrl) ? { reasoning: { effort: 'low' } } : {}),
        }),
      });
    }
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new LlmError(`无法连接到 ${new URL(cfg.baseUrl).host}：${e?.cause?.code || e?.message || e}`);
  }
  if (!res.ok) throw new LlmError(redact(describeUpstreamError(res.status, await res.text()), cfg.apiKey), res.status === 401 ? 401 : 502);

  let reasoned = 0;
  let produced = false;
  for await (const data of readSSE(res)) {
    if (!data || data === '[DONE]') continue;
    let j: any;
    try {
      j = JSON.parse(data);
    } catch {
      continue;
    }
    if (j.error) throw new LlmError(redact(j.error.message || JSON.stringify(j.error), cfg.apiKey));
    if (cfg.provider === 'anthropic') {
      if (j.type === 'content_block_delta' && j.delta?.type === 'text_delta') {
        produced = true;
        yield j.delta.text;
      } else if (j.type === 'content_block_delta' && j.delta?.type === 'thinking_delta') {
        const th = j.delta.thinking ?? '';
        reasoned += th.length;
        if (th) opts.onReasoning?.(th);
      }
    } else {
      const delta = j.choices?.[0]?.delta ?? {};
      // OpenRouter streams reasoning as `reasoning`, DeepSeek as `reasoning_content`.
      const r = delta.reasoning ?? delta.reasoning_content;
      if (typeof r === 'string' && r) {
        reasoned += r.length;
        opts.onReasoning?.(r);
      }
      const t = delta.content;
      if (typeof t === 'string' && t) {
        produced = true;
        yield t;
      }
    }
  }
  if (!produced && reasoned > 0) {
    throw new LlmError('模型只输出了思考过程，没有输出正文（可能思考用尽了输出额度）。请重试，或换一个非推理模型。');
  }
}

export async function testConnection(cfg: LlmConfig): Promise<{ ok: true; latencyMs: number; sample: string }> {
  const started = Date.now();
  let sample = '';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    for await (const t of streamChat(cfg, [{ role: 'user', content: 'Reply with the single word: pong' }], {
      signal: ctrl.signal,
      maxTokens: 16,
    })) {
      sample += t;
      if (sample.length > 40) break;
    }
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new LlmError('连接超时（30s）');
    throw e;
  } finally {
    clearTimeout(timer);
  }
  return { ok: true, latencyMs: Date.now() - started, sample: sample.trim() };
}
