const fs = require('fs');
const path = require('path');
const { safeStorage } = require('electron');

const DEFAULTS = {
  provider: 'ollama',
  endpoint: 'http://localhost:11434',
  model: 'qwen2.5:7b',
  apiKey: '',
  temperature: 0.7,
  maxChars: 6000
};

const PROVIDERS = {
  ollama: { endpoint: 'http://localhost:11434', model: 'qwen2.5:7b', needsKey: false },
  openai: { endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true },
  openrouter: { endpoint: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', needsKey: true },
  deepseek: { endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-chat', needsKey: true },
  custom: { endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true }
};

const activeJobs = new Map();
let configPath = null;

function normalizeEndpoint(url, provider) {
  let base = String(url || '').trim().replace(/\/+$/, '');
  if (provider === 'ollama') {
    base = base.replace(/\/api\/chat$/i, '').replace(/\/api\/tags$/i, '');
  } else {
    base = base.replace(/\/chat\/completions$/i, '');
  }
  return base;
}

function encryptKey(value) {
  if (!value) return { key: '', encrypted: false };
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    return { key: safeStorage.encryptString(value).toString('base64'), encrypted: true };
  }
  return { key: value, encrypted: false };
}

function decryptKey(record) {
  if (!record || !record.apiKey) return '';
  if (record.encrypted && safeStorage && safeStorage.isEncryptionAvailable()) {
    try { return safeStorage.decryptString(Buffer.from(record.apiKey, 'base64')); } catch (err) {
      console.error('[ai] decrypt failed:', err.message);
      return '';
    }
  }
  return record.apiKey;
}

function loadConfig() {
  try {
    if (!fs.existsSync(configPath)) return Object.assign({}, DEFAULTS);
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return Object.assign({}, DEFAULTS, {
      provider: PROVIDERS[raw.provider] ? raw.provider : DEFAULTS.provider,
      endpoint: raw.endpoint || DEFAULTS.endpoint,
      model: raw.model || DEFAULTS.model,
      apiKey: decryptKey(raw),
      temperature: typeof raw.temperature === 'number' ? Math.max(0, Math.min(1.5, raw.temperature)) : DEFAULTS.temperature,
      maxChars: Math.max(1000, Math.min(20000, Number(raw.maxChars) || DEFAULTS.maxChars))
    });
  } catch (err) {
    return Object.assign({}, DEFAULTS);
  }
}

function saveConfig(input) {
  const prev = loadConfig();
  const provider = PROVIDERS[input.provider] ? input.provider : prev.provider;
  const preset = PROVIDERS[provider];
  const merged = {
    provider,
    endpoint: normalizeEndpoint(input.endpoint || (input.provider !== prev.provider ? preset.endpoint : prev.endpoint), provider),
    model: String(input.model || (input.provider !== prev.provider ? preset.model : prev.model)).trim() || preset.model,
    temperature: typeof input.temperature === 'number' ? Math.max(0, Math.min(1.5, input.temperature)) : prev.temperature,
    maxChars: Math.max(1000, Math.min(20000, Number(input.maxChars) || prev.maxChars))
  };
  const enc = encryptKey(input.apiKey !== undefined ? String(input.apiKey) : prev.apiKey);
  const record = Object.assign({}, merged, { apiKey: enc.key, encrypted: enc.encrypted });
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(record, null, 2), 'utf8');
  return loadConfig();
}

function prettyError(res, body) {
  let detail = '';
  try {
    const parsed = JSON.parse(body);
    detail = (parsed.error && (parsed.error.message || parsed.error)) || parsed.message || '';
  } catch (err) {
    detail = String(body || '').slice(0, 300);
  }
  if (res.status === 401 || res.status === 403) return 'Нет доступа: проверьте API-ключ и выбранного провайдера.' + (detail ? ' ' + detail : '');
  if (res.status === 404) return 'Модель или адрес не найдены (' + res.status + '). Проверьте endpoint и модель в настройках.' + (detail ? ' ' + detail : '');
  if (res.status === 429) return 'Сервис ограничил запросы (429). Подождите немного или смените модель.';
  return 'Ошибка сервиса (' + res.status + ')' + (detail ? ': ' + detail : '');
}

async function requestCompletion(payload, requestId) {
  const config = loadConfig();
  const provider = PROVIDERS[payload.provider] ? payload.provider : config.provider;
  const endpoint = normalizeEndpoint(payload.endpoint || (provider === config.provider ? config.endpoint : PROVIDERS[provider].endpoint), provider);
  const model = String(payload.model || (provider === config.provider ? config.model : PROVIDERS[provider].model)).trim();
  const apiKey = payload.apiKey !== undefined ? String(payload.apiKey) : config.apiKey;
  const temperature = typeof payload.temperature === 'number' ? payload.temperature : config.temperature;
  const messages = [];
  if (payload.system) messages.push({ role: 'system', content: String(payload.system) });
  messages.push({ role: 'user', content: String(payload.prompt || '') });

  if (!endpoint) throw new Error('Не указан адрес сервиса. Откройте «Настройки ИИ».');
  if (!model) throw new Error('Не указана модель. Откройте «Настройки ИИ».');
  if (PROVIDERS[provider].needsKey && !apiKey) {
    throw new Error('Для ' + provider + ' нужен API-ключ. Добавьте его в «Настройках ИИ», либо выберите локальный Ollama.');
  }

  const controller = new AbortController();
  if (requestId) activeJobs.set(requestId, controller);
  const timer = setTimeout(() => controller.abort(), 120000);
  let url, headers, body;
  if (provider === 'ollama') {
    url = endpoint + '/api/chat';
    headers = { 'Content-Type': 'application/json' };
    body = { model, messages, stream: false, options: { temperature } };
    if (payload.maxTokens) body.options.num_predict = payload.maxTokens;
  } else {
    url = endpoint + '/chat/completions';
    headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey };
    if (provider === 'openrouter') {
      headers['HTTP-Referer'] = 'https://github.com/bumbull444-maker/BookMaker';
      headers['X-Title'] = 'InkWell Book Studio';
    }
    body = { model, messages, temperature };
    if (payload.maxTokens) body.max_tokens = payload.maxTokens;
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const text = await res.text();
    if (!res.ok) throw new Error(prettyError(res, text));
    let data;
    try { data = JSON.parse(text); } catch (err) { throw new Error('Сервис вернул некорректный ответ.'); }
    const reply = provider === 'ollama'
      ? (data.message && data.message.content)
      : (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content);
    if (!reply) throw new Error('Сервис вернул пустой ответ. Попробуйте другую модель или уточните запрос.');
    return String(reply).trim();
  } catch (err) {
    if (err.name === 'AbortError') {
      if (requestId && activeJobs.has(requestId)) throw new Error('Генерация отменена');
      throw new Error('Превышено время ожидания (120 сек). Проверьте адрес сервиса и модель.');
    }
    if (err.cause && err.cause.code === 'ECONNREFUSED') {
      throw new Error('Не удалось подключиться к ' + endpoint + '. Если это Ollama, запустите её командой «ollama serve» и скачайте модель.');
    }
    if (/fetch failed|ENOTFOUND|EAI_AGAIN/i.test(err.message)) {
      throw new Error('Нет связи с ' + endpoint + '. Проверьте интернет, адрес и настройки ИИ.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (requestId) activeJobs.delete(requestId);
  }
}

function registerIpc(ipcMain, userDataPath, isSmokeTest) {
  configPath = isSmokeTest
    ? path.join(require('electron').app.getPath('temp'), 'inkwell-ai-smoke-config.json')
    : path.join(userDataPath, 'ai-config.json');

  ipcMain.handle('ai:config:get', () => loadConfig());
  ipcMain.handle('ai:config:save', (_event, input) => saveConfig(input || {}));
  ipcMain.handle('ai:test', async (_event, input) => {
    if (isSmokeTest) return { ok: true, reply: 'готово' };
    const reply = await requestCompletion(Object.assign({}, input, { system: 'Отвечай максимально кратко.', prompt: 'Ответь одним словом: готово', maxTokens: 16 }));
    return { ok: true, reply: reply.slice(0, 120) };
  });
  ipcMain.handle('ai:generate', async (_event, payload) => {
    if (isSmokeTest) {
      return { text: 'Свет маяка дрогнул, и внизу, среди чёрной воды, вспыхнул ответный огонёк.', smoke: true };
    }
    return { text: await requestCompletion(payload, payload.requestId) };
  });
  ipcMain.handle('ai:cancel', (_event, requestId) => {
    const controller = activeJobs.get(requestId);
    if (controller) { controller.abort(); activeJobs.delete(requestId); return true; }
    return false;
  });
}

module.exports = { registerIpc, PROVIDERS, DEFAULTS };
