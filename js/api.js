/* Prompt Forge — отправка промта в API моделей (ключ хранится только у пользователя). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PFAPI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PROVIDERS = [
    {
      id: 'openai',
      name: 'OpenAI (ChatGPT)',
      kind: 'openai',
      base: 'https://api.openai.com/v1/chat/completions',
      model: 'gpt-4o-mini',
      keyHint: 'sk-…',
      note: 'Ключ: platform.openai.com → API keys',
    },
    {
      id: 'deepseek',
      name: 'DeepSeek',
      kind: 'openai',
      base: 'https://api.deepseek.com/chat/completions',
      model: 'deepseek-chat',
      keyHint: 'sk-…',
      note: 'Ключ: platform.deepseek.com → API keys',
    },
    {
      id: 'anthropic',
      name: 'Anthropic (Claude)',
      kind: 'anthropic',
      base: 'https://api.anthropic.com/v1/messages',
      model: 'claude-sonnet-4-5',
      keyHint: 'sk-ant-…',
      note: 'Ключ: console.anthropic.com → API keys',
    },
    {
      id: 'gemini',
      name: 'Google Gemini',
      kind: 'gemini',
      base: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
      model: 'gemini-2.5-flash',
      keyHint: 'AIza…',
      note: 'Ключ: aistudio.google.com → Get API key',
    },
    {
      id: 'custom',
      name: 'Свой сервер (OpenAI-совместимый)',
      kind: 'openai',
      base: 'http://localhost:11434/v1/chat/completions',
      model: 'llama3.1',
      keyHint: 'не нужен / свой',
      editableBase: true,
      note: 'Ollama, LM Studio, корпоративный шлюз. Адрес можно изменить.',
    },
  ];

  function providerById(id) {
    return PROVIDERS.find((p) => p.id === id) || PROVIDERS[0];
  }

  function buildRequest(providerId, opts) {
    const o = opts || {};
    const provider = providerById(providerId);
    const model = String(o.model || provider.model).trim();
    const key = String(o.key || '').trim();
    const prompt = String(o.prompt || '');
    const temperature = typeof o.temperature === 'number' ? o.temperature : 0.3;
    const maxTokens = Math.max(64, Math.min(8192, Number(o.maxTokens) || 2048));
    const base = String(o.baseUrl || provider.base).trim();

    if (!prompt.trim()) throw new Error('Пустой промт: нечего отправлять.');
    if (!model) throw new Error('Не указана модель.');
    if (!key && provider.id !== 'custom') throw new Error('Не указан API-ключ.');

    if (provider.kind === 'openai') {
      return {
        url: base,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { Authorization: 'Bearer ' + key } : {}),
        },
        body: {
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature,
          max_tokens: maxTokens,
        },
      };
    }

    if (provider.kind === 'anthropic') {
      return {
        url: base,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          // без этого заголовка браузер блокирует прямой запрос (CORS)
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: {
          model,
          max_tokens: maxTokens,
          temperature,
          messages: [{ role: 'user', content: prompt }],
        },
      };
    }

    // gemini
    const url = base.replace('/{model}', '/' + model).replace('{model}', model);
    return {
      url: url + (url.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(key),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens: maxTokens },
      },
    };
  }

  function errorMessage(json, status, text) {
    if (json && json.error && json.error.message) return json.error.message;
    if (json && json.message) return json.message;
    const raw = String(text || '').slice(0, 300).replace(/\s+/g, ' ').trim();
    if (status === 401 || status === 403) return 'Ключ не принят (HTTP ' + status + '). Проверьте ключ и права.';
    if (status === 429) return 'Лимит запросов (HTTP 429). Попробуйте позже.';
    if (status >= 500) return 'Сервис модели вернул ошибку (HTTP ' + status + ').';
    return raw ? 'HTTP ' + status + ': ' + raw : 'HTTP ' + status;
  }

  function parseResponse(providerId, json, text) {
    const provider = providerById(providerId);
    try {
      if (provider.kind === 'openai') {
        const msg = json && json.choices && json.choices[0] && json.choices[0].message;
        if (msg && typeof msg.content === 'string') return msg.content.trim();
        if (msg && Array.isArray(msg.content)) {
          return msg.content.map((p) => (typeof p === 'string' ? p : p.text || '')).join('').trim();
        }
        return '';
      }
      if (provider.kind === 'anthropic') {
        const blocks = (json && json.content) || [];
        return blocks.map((b) => (b && b.type === 'text' ? b.text : '')).join('').trim();
      }
      const cand = json && json.candidates && json.candidates[0];
      const parts = cand && cand.content && cand.content.parts;
      if (Array.isArray(parts)) return parts.map((p) => p.text || '').join('').trim();
      return '';
    } catch (e) {
      return String(text || '').slice(0, 2000);
    }
  }

  async function send(providerId, opts) {
    const req = buildRequest(providerId, opts);
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeout = Math.max(5000, Number(opts && opts.timeout) || 120000);
    const timer = setTimeout(() => controller && controller.abort(), timeout);

    let res;
    try {
      res = await fetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: JSON.stringify(req.body),
        signal: controller ? controller.signal : undefined,
      });
    } catch (e) {
      clearTimeout(timer);
      if (e && e.name === 'AbortError') throw new Error('Модель не ответила за ' + Math.round(timeout / 1000) + ' с.');
      throw new Error(
        'Запрос не ушёл: ' + (e && e.message ? e.message : 'сетевая ошибка') +
          '. Проверьте ключ, адрес API и доступ к интернету (CORS).'
      );
    }
    clearTimeout(timer);

    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (e) {
      json = null;
    }
    if (!res.ok) throw new Error(errorMessage(json, res.status, text));

    const out = parseResponse(providerId, json, text);
    if (!out) throw new Error('Модель вернула пустой ответ.');
    const usage = (json && (json.usage || (json.usageMetadata || null))) || null;
    return { text: out, usage };
  }

  return { PROVIDERS, providerById, buildRequest, parseResponse, send, errorMessage };
});
