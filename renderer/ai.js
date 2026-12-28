(function (BS) {
  'use strict';

  const PROVIDERS = {
    ollama: { label: 'Ollama (локально, бесплатно)', endpoint: 'http://localhost:11434', model: 'qwen2.5:7b', needsKey: false },
    openai: { label: 'OpenAI', endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true },
    openrouter: { label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', needsKey: true },
    deepseek: { label: 'DeepSeek', endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-chat', needsKey: true },
    custom: { label: 'Свой OpenAI-совместимый API', endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true }
  };

  const ACTIONS = [
    { id: 'continue', label: '✍ Продолжить сцену', hint: 'Продолжить текущий отрывок в том же стиле' },
    { id: 'improve', label: '✨ Улучшить текст', hint: 'Улучшить стиль, ритм и точность, сохранив смысл' },
    { id: 'shorten', label: '✂ Сократить', hint: 'Убрать лишнее, оставить главное' },
    { id: 'expand', label: '＋ Расширить', hint: 'Добавить детали, ощущения и подтекст' },
    { id: 'dialogue', label: '💬 Диалог персонажей', hint: 'Написать живую сцену диалога' },
    { id: 'proofread', label: '🔍 Стиль и ошибки', hint: 'Короткий разбор и исправленный вариант' },
    { id: 'ideas', label: '💡 Идеи для сюжета', hint: '5 вариантов развития сцены' },
    { id: 'title', label: '🏷 Название главы', hint: '5 вариантов названия текущей главы' },
    { id: 'free', label: '⌨ Свой запрос', hint: 'Любая задача своими словами' }
  ];

  const LENGTHS = {
    short: 'до 80 слов',
    medium: '120–200 слов',
    long: '250–400 слов'
  };

  let config = null;
  let selection = null; // { html, text }
  let activeRequestId = null;
  let busy = false;

  function activeChapter() {
    const s = BS.Store.state;
    return BS.findChapter(s, s.settings.activeChapterId) || BS.allChapters(s)[0] || null;
  }

  async function ensureConfig() {
    if (config) return config;
    if (window.desktop && window.desktop.aiConfig) {
      try { config = await window.desktop.aiConfig(); } catch (err) { config = null; }
    }
    return config;
  }

  function captureSelection() {
    selection = null;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return;
    const host = sel.anchorNode && sel.anchorNode.nodeType === 1
      ? sel.anchorNode
      : (sel.anchorNode && sel.anchorNode.parentElement);
    if (!host || !host.closest || !host.closest('.page-text, .continuous-text')) return;
    const text = String(sel.toString() || '').trim();
    if (!text) return;
    const div = document.createElement('div');
    div.appendChild(sel.getRangeAt(0).cloneContents());
    selection = { html: BS.sanitizeHtml(div.innerHTML), text: text };
  }

  function bookContext(state, chapter, cfg, maxChars) {
    const limit = Math.max(1000, Number(cfg && cfg.maxChars) || 6000);
    const clip = (str, n) => {
      const t = String(str || '').replace(/\s+/g, ' ').trim();
      return t.length > n ? t.slice(0, n) + '…' : t;
    };
    const lines = [];
    lines.push('Книга: ' + (state.meta.title || 'без названия') +
      (state.meta.genre ? ', жанр: ' + state.meta.genre : '') +
      (state.meta.author ? ', автор: ' + state.meta.author : ''));
    if (state.characters && state.characters.length) {
      lines.push('Персонажи: ' + state.characters.slice(0, 14).map((c) =>
        c.name + (c.role ? ' (' + clip(c.role, 60) + ')' : '')).join('; '));
    }
    if (state.lore && state.lore.length) {
      lines.push('Мир и лор: ' + state.lore.slice(0, 14).map((l) =>
        l.title + ' [' + (l.category || 'статья') + ']' + (l.summary ? ': ' + clip(l.summary, 70) : '')).join('; '));
    }
    const act = state.acts && state.acts.find((a) => a.id === (chapter && chapter.actId));
    if (act) lines.push('Текущий акт: ' + act.title + (act.summary ? ' — ' + clip(act.summary, 140) : ''));
    if (chapter) {
      lines.push('Глава: ' + (chapter.title || 'без названия') + (chapter.summary ? '. Замысел: ' + clip(chapter.summary, 300) : ''));
      if (chapter.pov) lines.push('Точка зрения: ' + chapter.pov);
      const text = chapter.text || BS.htmlToText(chapter.html);
      if (text.trim()) lines.push('Текст главы (начало и конец):\n' + clip(text, Math.min(limit, maxChars || limit)));
    }
    return lines.join('\n');
  }

  function buildMessages(actionId, customPrompt, options, cfg) {
    const state = BS.Store.state;
    const found = activeChapter();
    const chapter = found ? found.chapter : null;
    const action = ACTIONS.find((a) => a.id === actionId) || ACTIONS[0];
    const length = (options && options.length) || 'medium';
    const useBook = !options || options.useBook !== false;
    const useChapter = !options || options.useChapter !== false;
    const baseSystem = 'Ты опытный соавтор художественной книги на русском языке. ' +
      'Соблюдай стиль, точку зрения, время действия, имена и детали мира автора. ' +
      'Не выдумывай противоречий с уже написанным текстом. ' +
      'Не добавляй пояснений, комментариев и служебных заголовков — возвращай только запрошенный результат.';
    const context = useBook ? bookContext(state, useChapter ? chapter : null, cfg, actionId === 'continue' ? 3000 : 0) : '';
    const selected = selection ? 'Выделенный фрагмент:\n«' + selection.text + '»' : '';
    const sizeHint = actionId === 'continue' || actionId === 'dialogue' || actionId === 'free'
      ? 'Объём: ' + LENGTHS[length] + '.'
      : '';

    let task = '';
    if (actionId === 'continue') {
      task = 'Продолжи сцену сразу после последнего абзаца, сохранив интонацию и ритм. Начни с нового абзаца, не повторяя последнюю фразу. Только проза.';
    } else if (actionId === 'improve') {
      task = (selected ? 'Отредактируй выделенный фрагмент' : 'Отредактируй последний абзац главы') +
        ': улучши стиль, точность слов и ритм, не меняя смысл и события. Верни только исправленный текст.';
    } else if (actionId === 'shorten') {
      task = (selected ? 'Сократи выделенный фрагмент' : 'Сократи последний абзац главы') +
        ', убрав повторы и лишние слова, сохранив смысл и ключевые детали. Верни только текст.';
    } else if (actionId === 'expand') {
      task = (selected ? 'Расширь выделенный фрагмент' : 'Расширь последний абзац главы') +
        ': добавь конкретные детали, ощущения и подтекст, не уводя сцену в новое событие. Верни только текст.';
    } else if (actionId === 'dialogue') {
      const names = (state.characters || []).slice(0, 6).map((c) => c.name).join(', ');
      task = 'Напиши живую сцену диалога между персонажами книги' + (names ? ' (' + names + ')' : '') +
        '. Реплики раскрывают характер и конфликт, минимум пояснений. Только диалог и необходимые действия.';
    } else if (actionId === 'proofread') {
      task = 'Проверь ' + (selected ? 'выделенный фрагмент' : 'последний абзац главы') +
        ' на стилистические шероховатости, повторы, тавтологию, ошибки согласования и слабые глаголы. ' +
        'Сначала дай 3–5 коротких замечаний списком, затем — исправленный вариант текста.';
    } else if (actionId === 'ideas') {
      task = 'Предложи 5 коротких, разных по настроению вариантов развития сцены: необычный поворот, конфликт, тайна, встреча, внутренний сдвиг. Пронумеруй пункты.';
    } else if (actionId === 'title') {
      task = 'Предложи 5 вариантов названия этой главы в стиле книги. Пронумеруй пункты, без пояснений.';
    } else {
      task = String(customPrompt || '').trim();
      if (!task) throw new Error('Напишите запрос помощнику.');
    }

    const prompt = [
      context ? 'Контекст книги:\n' + context : '',
      selected ? '\n' + selected : '',
      '\nЗадача: ' + task,
      sizeHint,
      customPrompt && actionId !== 'free' ? '\nДополнение к задаче: ' + String(customPrompt).trim() : ''
    ].filter(Boolean).join('\n');

    return { system: baseSystem, prompt };
  }

  function htmlFromText(text) {
    return String(text || '').trim().split(/\n\s*\n+/).map((block) => {
      let t = BS.esc(block.trim());
      if (!t) return '';
      const heading = t.match(/^#{2,4}\s+(.+)$/);
      if (heading) return '<h3>' + heading[1] + '</h3>';
      t = t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
      return '<p>' + t.replace(/\n/g, '<br>') + '</p>';
    }).filter(Boolean).join('');
  }

  function insertResult(text, mode) {
    const found = activeChapter();
    if (!found) { BS.toast('Нет открытой главы'); return; }
    const chapter = found.chapter;
    const addition = htmlFromText(text);
    if (!addition) { BS.toast('Нечего вставлять'); return; }
    let html = chapter.html || '';
    let applied = false;
    if (mode === 'replace' && selection && selection.html && html.indexOf(selection.html) >= 0) {
      html = html.replace(selection.html, addition);
      applied = true;
    }
    if (!applied) html = (html ? html + '' : '') + addition;
    BS.writing.snapshot(chapter.id, 'До ИИ-помощника');
    BS.Store.update((s) => {
      const f = BS.findChapter(s, chapter.id);
      if (!f) return;
      BS.writing.recordWords(s, BS.words(f.chapter.text), BS.words(BS.htmlToText(html)));
      f.chapter.html = html;
      f.chapter.text = BS.htmlToText(html);
    });
    BS.navigate('editor');
    BS.toast(applied ? 'Выделенный фрагмент заменён (версия до правки сохранена)' : 'Текст добавлен в главу (версия до правки сохранена)');
  }

  function statusText(cfg) {
    if (!cfg) return 'Не настроено';
    const p = PROVIDERS[cfg.provider] || PROVIDERS.ollama;
    return (cfg.provider === 'ollama' ? 'Локально · Ollama' : p.label.split(' (')[0]) + ' · ' + cfg.model;
  }

  async function openSettings(onSaved) {
    const cfg = await ensureConfig() || { provider: 'ollama', endpoint: 'http://localhost:11434', model: 'qwen2.5:7b', temperature: 0.7, maxChars: 6000, apiKey: '' };
    let clearKey = false;

    BS.modal({
      title: 'Настройки ИИ-подключения',
      width: 620,
      body:
        '<div class="field"><label class="field-label">Провайдер</label><select id="ai-provider" class="select">' +
          Object.keys(PROVIDERS).map((k) => '<option value="' + k + '"' + (k === cfg.provider ? ' selected' : '') + '>' + BS.esc(PROVIDERS[k].label) + '</option>').join('') +
        '</select></div>' +
        '<div class="field-row">' +
          '<div class="field" style="flex:2"><label class="field-label">Адрес API</label><input id="ai-endpoint" class="input" value="' + BS.esc(cfg.endpoint || '') + '" /></div>' +
          '<div class="field" style="flex:1"><label class="field-label">Модель</label><input id="ai-model" class="input" value="' + BS.esc(cfg.model || '') + '" /></div>' +
        '</div>' +
        '<div class="field"><label class="field-label">API-ключ <span class="muted" id="ai-key-note"></span></label>' +
          '<div class="row gap-sm"><input id="ai-key" class="input" type="password" autocomplete="off" style="flex:1" ' +
            'placeholder="' + (cfg.apiKey ? 'Ключ сохранён — оставьте пустым, чтобы не менять' : 'Вставьте ключ (для облачных сервисов)') + '" />' +
          (cfg.apiKey ? '<button class="btn btn-ghost" type="button" id="ai-clear-key">Удалить ключ</button>' : '') +
          '</div></div>' +
        '<div class="field-row">' +
          '<div class="field" style="flex:1"><label class="field-label">Креативность (temperature)</label><input id="ai-temp" class="input" type="number" min="0" max="1.5" step="0.1" value="' + BS.esc(cfg.temperature == null ? 0.7 : cfg.temperature) + '" /></div>' +
          '<div class="field" style="flex:1"><label class="field-label">Контекст главы, символов</label><input id="ai-chars" class="input" type="number" min="1000" max="20000" step="500" value="' + BS.esc(cfg.maxChars || 6000) + '" /></div>' +
        '</div>' +
        '<div class="hint" id="ai-test-result">Для Ollama в локальном режиме достаточно установить <b>ollama</b>, выполнить <b>ollama pull qwen2.5:7b</b> и запустить <b>ollama serve</b> — интернет и ключ не нужны.</div>' +
        '<div class="hint mt-sm">При облачном провайдере фрагмент книги отправляется на выбранный сервис. Ключ шифруется и хранится только на этом компьютере отдельно от файла книги.</div>',
      footer:
        '<button class="btn btn-ghost" id="ai-test-btn">Проверить подключение</button>' +
        '<button class="btn btn-primary" id="ai-save-btn">Сохранить</button>',
      onMount(modal, close) {
        const provider = modal.querySelector('#ai-provider');
        const endpoint = modal.querySelector('#ai-endpoint');
        const model = modal.querySelector('#ai-model');
        const keyNote = modal.querySelector('#ai-key-note');
        const result = modal.querySelector('#ai-test-result');
        const refreshNote = () => {
          const needs = PROVIDERS[provider.value] && PROVIDERS[provider.value].needsKey;
          keyNote.textContent = needs ? '(нужен для работы)' : '(не требуется)';
        };
        provider.addEventListener('change', () => {
          const p = PROVIDERS[provider.value];
          const prev = PROVIDERS[cfg.provider];
          if (p && (!endpoint.value || endpoint.value === (prev && prev.endpoint))) endpoint.value = p.endpoint;
          if (p && (!model.value || model.value === (prev && prev.model))) model.value = p.model;
          cfg.provider = provider.value;
          refreshNote();
        });
        const clearBtn = modal.querySelector('#ai-clear-key');
        if (clearBtn) clearBtn.addEventListener('click', () => {
          clearKey = true;
          modal.querySelector('#ai-key').value = '';
          clearBtn.remove();
          BS.toast('Ключ будет удалён при сохранении');
        });
        const formConfig = () => {
          const keyInput = modal.querySelector('#ai-key').value.trim();
          const payload = {
            provider: provider.value,
            endpoint: endpoint.value.trim(),
            model: model.value.trim(),
            temperature: Number(modal.querySelector('#ai-temp').value),
            maxChars: Number(modal.querySelector('#ai-chars').value)
          };
          if (clearKey) payload.apiKey = '';
          else if (keyInput) payload.apiKey = keyInput;
          return payload;
        };
        refreshNote();
        modal.querySelector('#ai-test-btn').addEventListener('click', async () => {
          if (!window.desktop || !window.desktop.aiTest) { BS.toast('Доступно в приложении'); return; }
          const btn = modal.querySelector('#ai-test-btn');
          btn.disabled = true;
          result.textContent = 'Проверяем подключение…';
          try {
            const res = await window.desktop.aiTest(formConfig());
            result.innerHTML = '<b style="color:#7dbb94">✓ Связь работает</b>: ' + BS.esc(res.reply || 'готово');
          } catch (err) {
            result.innerHTML = '<b style="color:#d47c7c">✕ Ошибка</b>: ' + BS.esc(err.message || String(err));
          } finally {
            btn.disabled = false;
          }
        });
        modal.querySelector('#ai-save-btn').addEventListener('click', async () => {
          if (!window.desktop || !window.desktop.aiSaveConfig) { BS.toast('Доступно в приложении'); return; }
          try {
            config = await window.desktop.aiSaveConfig(formConfig());
            BS.toast('Настройки ИИ сохранены');
            close();
            if (onSaved) onSaved(config);
          } catch (err) {
            BS.toast('Не удалось сохранить: ' + (err.message || err));
          }
        });
      }
    });
  }

  function openAssistant() {
    captureSelection();
    if (!activeChapter()) { BS.toast('Сначала откройте или создайте главу'); return; }
    ensureConfig().then((cfg) => {
      if (!cfg && window.desktop && window.desktop.aiConfig) cfg = { provider: 'ollama', endpoint: 'http://localhost:11434', model: 'qwen2.5:7b' };
      let actionId = 'continue';
      let requestSeq = 0;

      BS.modal({
        title: '✨ ИИ-помощник',
        width: 760,
        body:
          '<div class="row-between gap-sm" style="margin-bottom:10px">' +
            '<span class="hint" id="ai-status">' + BS.esc(statusText(cfg)) + '</span>' +
            '<button class="btn btn-sm btn-ghost" id="ai-settings-open">⚙ Настроить</button>' +
          '</div>' +
          '<div class="ai-actions">' + ACTIONS.map((a) =>
            '<button class="btn btn-sm btn-ghost ai-action' + (a.id === actionId ? ' active' : '') + '" data-ai-action="' + a.id + '" title="' + BS.esc(a.hint) + '">' + BS.esc(a.label) + '</button>'
          ).join('') + '</div>' +
          '<div class="hint mt-sm" id="ai-action-hint"></div>' +
          (selection ? '<div class="ai-selection">Выделено: «' + BS.esc(selection.text.slice(0, 160)) + (selection.text.length > 160 ? '…' : '') + '»</div>' : '') +
          '<div class="field-row mt-sm">' +
            '<label class="row gap-sm" style="padding:7px 0;cursor:pointer"><input type="checkbox" id="ai-use-book" checked /> <span>Учитывать персонажей и лор</span></label>' +
            '<label class="row gap-sm" style="padding:7px 0;cursor:pointer"><input type="checkbox" id="ai-use-chapter" checked /> <span>Учитывать текст главы</span></label>' +
            '<select id="ai-length" class="select" style="width:160px">' +
              BS.selectOptions([{ value: 'short', label: 'Коротко' }, { value: 'medium', label: 'Средне' }, { value: 'long', label: 'Подробно' }], 'medium') +
            '</select>' +
          '</div>' +
          '<div class="field"><label class="field-label" id="ai-prompt-label">Дополнительная инструкция (необязательно)</label>' +
            '<textarea id="ai-prompt" class="textarea" rows="2" placeholder="Например: более мрачный тон, без диалогов, от первого лица…"></textarea></div>' +
          '<div class="row gap-sm" style="margin-bottom:10px">' +
            '<button class="btn btn-primary" id="ai-run">✨ Сгенерировать</button>' +
            '<button class="btn btn-ghost" id="ai-stop" style="display:none">Отменить</button>' +
            '<span class="hint" id="ai-busy"></span>' +
          '</div>' +
          '<div class="field"><label class="field-label">Результат (можно отредактировать перед вставкой)</label>' +
            '<textarea id="ai-result" class="textarea ai-result" rows="10" placeholder="Здесь появится ответ помощника…"></textarea></div>',
        footer:
          '<button class="btn btn-ghost" id="ai-copy">Копировать</button>' +
          '<button class="btn btn-ghost" id="ai-replace"' + (selection ? '' : ' disabled') + '>Заменить выделенное</button>' +
          '<button class="btn btn-primary" id="ai-insert">Вставить в главу</button>' +
          '<button class="btn btn-ghost" data-close>Закрыть</button>',
        onMount(modal, close) {
          const resultEl = modal.querySelector('#ai-result');
          const promptEl = modal.querySelector('#ai-prompt');
          const busyEl = modal.querySelector('#ai-busy');
          const runBtn = modal.querySelector('#ai-run');
          const stopBtn = modal.querySelector('#ai-stop');
          const hintEl = modal.querySelector('#ai-action-hint');
          const labelEl = modal.querySelector('#ai-prompt-label');

          const setBusy = (on) => {
            busy = on;
            runBtn.disabled = on;
            stopBtn.style.display = on ? '' : 'none';
            busyEl.textContent = on ? 'Помощник пишет…' : '';
          };
          const paintAction = () => {
            const a = ACTIONS.find((x) => x.id === actionId);
            hintEl.textContent = a.hint;
            labelEl.textContent = actionId === 'free' ? 'Ваш запрос помощнику' : 'Дополнительная инструкция (необязательно)';
            promptEl.placeholder = actionId === 'free'
              ? 'Например: придумай сцену, где герой впервые видит маяк в бурю…'
              : 'Например: более мрачный тон, без диалогов, от первого лица…';
            modal.querySelectorAll('[data-ai-action]').forEach((b) =>
              b.classList.toggle('active', b.getAttribute('data-ai-action') === actionId));
          };
          modal.querySelectorAll('[data-ai-action]').forEach((b) => b.addEventListener('click', () => {
            actionId = b.getAttribute('data-ai-action');
            paintAction();
            promptEl.focus();
          }));
          paintAction();

          modal.querySelector('#ai-settings-open').addEventListener('click', () => {
            close();
            openSettings(() => openAssistant());
          });

          runBtn.addEventListener('click', async () => {
            if (!window.desktop || !window.desktop.aiGenerate) { BS.toast('Доступно в приложении'); return; }
            let messages;
            try {
              messages = buildMessages(actionId, promptEl.value, {
                length: modal.querySelector('#ai-length').value,
                useBook: modal.querySelector('#ai-use-book').checked,
                useChapter: modal.querySelector('#ai-use-chapter').checked
              }, cfg);
            } catch (err) {
              BS.toast(err.message || String(err));
              return;
            }
            const cfgNow = await ensureConfig() || cfg;
            const requestId = BS.uid('ai');
            activeRequestId = requestId;
            setBusy(true);
            try {
              const res = await window.desktop.aiGenerate(Object.assign({}, cfgNow, messages, { requestId }));
              resultEl.value = res.text || '';
              resultEl.focus();
              busyEl.textContent = 'Готово';
              setTimeout(() => { if (!busy) busyEl.textContent = ''; }, 2000);
            } catch (err) {
              const msg = err.message || String(err);
              busyEl.textContent = '';
              if (msg === 'Генерация отменена') BS.toast('Генерация отменена');
              else {
                resultEl.value = '';
                BS.toast('Ошибка ИИ: ' + msg);
                resultEl.placeholder = msg;
              }
            } finally {
              activeRequestId = null;
              setBusy(false);
            }
          });
          stopBtn.addEventListener('click', () => {
            if (activeRequestId && window.desktop && window.desktop.aiCancel) window.desktop.aiCancel(activeRequestId);
          });
          modal.querySelector('#ai-insert').addEventListener('click', () => {
            if (!resultEl.value.trim()) { BS.toast('Сначала сгенерируйте текст'); return; }
            insertResult(resultEl.value, 'append');
            close();
          });
          modal.querySelector('#ai-replace').addEventListener('click', () => {
            if (!resultEl.value.trim()) { BS.toast('Сначала сгенерируйте текст'); return; }
            insertResult(resultEl.value, 'replace');
            close();
          });
          modal.querySelector('#ai-copy').addEventListener('click', async () => {
            if (!resultEl.value.trim()) { BS.toast('Нечего копировать'); return; }
            try {
              await navigator.clipboard.writeText(resultEl.value);
              BS.toast('Скопировано');
            } catch (err) {
              resultEl.select();
              document.execCommand('copy');
              BS.toast('Скопировано');
            }
          });
        }
      });
    });
  }

  BS.AI = {
    openAssistant,
    openSettings,
    captureSelection,
    buildMessages,
    insertResult,
    htmlFromText,
    ensureConfig,
    ACTIONS,
    PROVIDERS
  };
})(window.BS);
