(function (BS) {
  'use strict';

  const SNAPSHOT_GAP_MS = 15 * 60 * 1000;
  const MAX_SNAPSHOTS = 60;

  function dayKey(date) {
    const d = date || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function escapeRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function fmtDate(ts) {
    return new Date(ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function activeChapter() {
    const s = BS.Store.state;
    return BS.findChapter(s, s.settings.activeChapterId) || BS.allChapters(s)[0] || null;
  }

  function scopeChapters(scope) {
    if (scope === 'chapter') {
      const f = activeChapter();
      return f ? [f] : [];
    }
    return BS.allChapters(BS.Store.state);
  }

  function addSnapshot(chapter, label) {
    chapter.history = chapter.history || [];
    chapter.history.push({ id: BS.uid('ver'), at: Date.now(), label: label, html: chapter.html || '', words: BS.words(chapter.text) });
    if (chapter.history.length > MAX_SNAPSHOTS) chapter.history.splice(0, chapter.history.length - MAX_SNAPSHOTS);
  }

  function paragraphs(html) {
    return BS.htmlToText(html).split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  }

  function toChapter(c) {
    const html = BS.sanitizeHtml(c.html || '');
    return {
      id: BS.uid('ch'), title: c.title || 'Глава', summary: '', status: 'Черновик', pov: '', wordGoal: 0,
      html: html, text: BS.htmlToText(html), footnotes: [], history: []
    };
  }

  function replaceInHtml(html, query, caseSensitive, replacement) {
    const re = new RegExp(escapeRe(query), caseSensitive ? 'g' : 'gi');
    const root = document.createElement('div');
    root.innerHTML = html || '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let node;
    while ((node = walker.nextNode())) nodes.push(node);
    let count = 0;
    nodes.forEach((n) => {
      const found = n.textContent.match(re);
      if (!found) return;
      count += found.length;
      if (replacement !== null) n.textContent = n.textContent.replace(re, () => replacement);
    });
    return { html: BS.sanitizeHtml(root.innerHTML), count: count };
  }

  function findCount(query, caseSensitive, scope) {
    if (!query) return 0;
    return scopeChapters(scope).reduce((sum, x) => sum + replaceInHtml(x.chapter.html, query, caseSensitive, null).count, 0);
  }

  function replaceAll(query, replacement, caseSensitive, scope) {
    let total = 0;
    const ids = scopeChapters(scope).map((x) => x.chapter.id);
    BS.Store.update((s) => {
      ids.forEach((id) => {
        const f = BS.findChapter(s, id);
        if (!f) return;
        const result = replaceInHtml(f.chapter.html, query, caseSensitive, replacement);
        if (!result.count) return;
        total += result.count;
        addSnapshot(f.chapter, 'Перед заменой');
        f.chapter.html = result.html;
        f.chapter.text = BS.htmlToText(result.html);
      });
    });
    return total;
  }

  function recordWords(state, before, after) {
    const delta = after - before;
    if (delta <= 0) return;
    state.writingLog = state.writingLog || {};
    const key = dayKey();
    state.writingLog[key] = (state.writingLog[key] || 0) + delta;
  }

  function autoSnapshot(chapter) {
    chapter.history = chapter.history || [];
    const last = chapter.history[chapter.history.length - 1];
    if (last && Date.now() - last.at < SNAPSHOT_GAP_MS) return;
    addSnapshot(chapter, 'Авто');
  }

  function snapshot(chapterId, label) {
    BS.Store.update((s) => {
      const f = BS.findChapter(s, chapterId);
      if (f) addSnapshot(f.chapter, label || 'Вручную');
    }, 'quiet');
  }

  function restoreVersion(chapterId, versionId) {
    BS.Store.update((s) => {
      const f = BS.findChapter(s, chapterId);
      const v = f && (f.chapter.history || []).find((x) => x.id === versionId);
      if (!v) return;
      addSnapshot(f.chapter, 'Перед восстановлением');
      f.chapter.html = v.html;
      f.chapter.text = BS.htmlToText(v.html);
    });
  }

  function todayWords() {
    return (BS.Store.state.writingLog || {})[dayKey()] || 0;
  }

  function computeStats() {
    const s = BS.Store.state;
    const log = s.writingLog || {};
    const days = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      days.push({ key: dayKey(d), label: d.getDate(), words: log[dayKey(d)] || 0 });
    }
    const week = days.slice(-7).reduce((sum, d) => sum + d.words, 0) / 7;
    const d = new Date();
    if (!log[dayKey(d)]) d.setDate(d.getDate() - 1);
    let streak = 0;
    while (log[dayKey(d)] > 0) { streak++; d.setDate(d.getDate() - 1); }
    let remaining = 0;
    BS.allChapters(s).forEach((x) => {
      const goal = Number(x.chapter.wordGoal) || 0;
      if (goal) remaining += Math.max(0, goal - BS.words(x.chapter.text));
    });
    return {
      days: days,
      today: log[dayKey()] || 0,
      weekAvg: Math.round(week),
      streak: streak,
      total30: days.reduce((sum, x) => sum + x.words, 0),
      remaining: remaining,
      forecast: week > 0 && remaining > 0 ? Math.ceil(remaining / week) : null
    };
  }

  function openStats() {
    const st = computeStats();
    const W = 560, H = 170;
    const max = Math.max(1, ...st.days.map((d) => d.words));
    const gap = 4, barW = (W - gap * st.days.length) / st.days.length;
    const todayKey = dayKey();
    const bars = st.days.map((d, i) => {
      const h = Math.round(d.words / max * (H - 30));
      const x = i * (barW + gap);
      return '<rect x="' + x.toFixed(1) + '" y="' + (H - 20 - h) + '" width="' + barW.toFixed(1) + '" height="' + h +
        '" rx="2" fill="' + (d.key === todayKey ? '#d8a25e' : '#4b5366') + '"><title>' + d.key + ': ' + d.words + ' слов</title></rect>' +
        (i % 5 === 0 ? '<text x="' + x.toFixed(1) + '" y="' + (H - 4) + '" font-size="10" fill="#8a8f9c">' + d.label + '</text>' : '');
    }).join('');

    BS.modal({
      title: 'Статистика письма',
      width: 620,
      body:
        '<div class="stat-cards">' +
          '<div class="stat-card"><b>' + st.today + '</b><span>слов сегодня</span></div>' +
          '<div class="stat-card"><b>' + st.weekAvg + '</b><span>в среднем за 7 дней</span></div>' +
          '<div class="stat-card"><b>' + st.streak + '</b><span>дней подряд</span></div>' +
          '<div class="stat-card"><b>' + st.total30 + '</b><span>за 30 дней</span></div>' +
        '</div>' +
        '<svg class="stats-chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%">' + bars + '</svg>' +
        '<div class="divider"></div>' +
        (st.remaining > 0
          ? '<div>До целей по главам осталось <b>' + st.remaining + '</b> слов' +
            (st.forecast ? ' · при текущем темпе это около <b>' + st.forecast + '</b> дней' : ' · начните писать, чтобы увидеть прогноз') + '</div>'
          : '<div class="hint">Цели по главам не заданы или уже выполнены. Задать цель можно в поле «Цель слов» над редактором.</div>') +
        '<div class="hint mt-sm">Счётчик считает слова, которые вы добавили в главы. Удаление текста на статистику не влияет.</div>',
      footer: '<button class="btn btn-primary" data-close>Закрыть</button>'
    });
  }

  function analyze(scope) {
    const items = scopeChapters(scope);
    const freq = new Map();
    const sentences = [];
    let total = 0;
    items.forEach((x) => {
      const text = x.chapter.text || BS.htmlToText(x.chapter.html);
      const tokens = text.toLowerCase().match(/[а-яёa-z]{4,}/g) || [];
      total += tokens.length;
      tokens.forEach((w) => { if (!BS.STOPWORDS_RU.has(w)) freq.set(w, (freq.get(w) || 0) + 1); });
      text.split(/(?<=[.!?…])\s+/).forEach((sentence) => {
        const n = sentence.trim().split(/\s+/).filter(Boolean).length;
        if (n > 30) sentences.push({ chapterId: x.chapter.id, title: x.chapter.title, words: n, snippet: sentence.trim().slice(0, 160) });
      });
    });
    const threshold = Math.max(5, Math.round(total / 400));
    const repeats = Array.from(freq.entries()).filter(([, c]) => c >= threshold).sort((a, b) => b[1] - a[1]).slice(0, 20);
    return { repeats: repeats, sentences: sentences.sort((a, b) => b.words - a.words).slice(0, 30), threshold: threshold };
  }

  function openStyleCheck() {
    const hasChapter = !!activeChapter();
    BS.modal({
      title: 'Проверка текста',
      width: 640,
      body:
        '<div class="row-between" style="margin-bottom:10px"><select id="sc-scope" class="select">' +
          '<option value="book">Вся книга</option>' + (hasChapter ? '<option value="chapter">Текущая глава</option>' : '') +
        '</select><span class="hint" id="sc-summary"></span></div>' +
        '<h3 class="check-title">Повторяющиеся слова</h3><div id="sc-repeats"></div>' +
        '<h3 class="check-title">Длинные предложения (больше 30 слов)</h3><div id="sc-sentences"></div>',
      onMount(modal, close) {
        const scope = modal.querySelector('#sc-scope');
        const paint = () => {
          const res = analyze(scope.value);
          modal.querySelector('#sc-summary').textContent = 'Повтор — от ' + res.threshold + ' раз · найдено: ' + res.repeats.length + ' слов, ' + res.sentences.length + ' предложений';
          modal.querySelector('#sc-repeats').innerHTML = res.repeats.length
            ? res.repeats.map(([w, c]) => '<span class="chip check-chip">' + BS.esc(w) + ' × ' + c + '</span>').join('')
            : '<div class="hint">Явных повторов не найдено</div>';
          modal.querySelector('#sc-sentences').innerHTML = res.sentences.length
            ? res.sentences.map((x) => '<div class="rel-item check-sentence" data-jump="' + BS.esc(x.chapterId) + '" style="cursor:pointer">' +
                '<div style="flex:1;min-width:0"><div class="card-text"><b>' + BS.esc(x.title) + '</b> · ' + x.words + ' слов</div>' +
                '<div>' + BS.esc(x.snippet) + '…</div></div></div>').join('')
            : '<div class="hint">Длинных предложений нет</div>';
        };
        scope.addEventListener('change', paint);
        modal.querySelector('#sc-sentences').addEventListener('click', (e) => {
          const item = e.target.closest('[data-jump]');
          if (!item) return;
          BS.Store.update((s) => { s.settings.activeChapterId = item.getAttribute('data-jump'); }, 'quiet');
          close();
          BS.navigate('editor');
        });
        paint();
      }
    });
  }

  function openFind() {
    BS.modal({
      title: 'Найти и заменить',
      width: 540,
      body:
        '<div class="field"><label class="field-label">Найти</label><input id="fr-find" class="input" autocomplete="off" /></div>' +
        '<div class="field"><label class="field-label">Заменить на</label><input id="fr-replace" class="input" autocomplete="off" placeholder="Оставьте пустым, чтобы удалить" /></div>' +
        '<div class="field-row"><label class="row gap-sm" style="padding:7px 0;cursor:pointer"><input type="checkbox" id="fr-case" /> <span>С учётом регистра</span></label>' +
        '<div class="field"><select id="fr-scope" class="select"><option value="book">По всей книге</option><option value="chapter">Только текущая глава</option></select></div></div>' +
        '<div class="hint" id="fr-count">Введите текст для поиска</div>' +
        '<div class="hint mt-sm">Замена работает внутри одного фрагмента текста: слово, разбитое форматированием (например, частично жирным), не найдётся. Перед заменой сохраняется версия главы.</div>',
      footer: '<button class="btn" data-close>Закрыть</button><button class="btn btn-primary" data-ok>Заменить все</button>',
      onMount(modal, close) {
        const find = modal.querySelector('#fr-find');
        const repl = modal.querySelector('#fr-replace');
        const caseEl = modal.querySelector('#fr-case');
        const scope = modal.querySelector('#fr-scope');
        const count = modal.querySelector('#fr-count');
        const update = () => {
          if (!find.value) { count.textContent = 'Введите текст для поиска'; return; }
          const n = findCount(find.value, caseEl.checked, scope.value);
          count.textContent = n ? 'Найдено совпадений: ' + n : 'Совпадений нет';
        };
        find.addEventListener('input', update);
        repl.addEventListener('input', update);
        caseEl.addEventListener('change', update);
        scope.addEventListener('change', update);
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          if (!find.value) { BS.toast('Введите текст для поиска'); return; }
          const n = replaceAll(find.value, repl.value, caseEl.checked, scope.value);
          close();
          BS.toast(n ? 'Заменено совпадений: ' + n : 'Совпадений не найдено');
        });
        find.focus();
      }
    });
  }

  function openHistory() {
    const found = activeChapter();
    if (!found) { BS.toast('Сначала откройте главу'); return; }
    const chapterId = found.chapter.id;
    const current = () => BS.findChapter(BS.Store.state, chapterId);

    BS.modal({
      title: 'Версии главы',
      width: 640,
      body:
        '<div class="row gap-sm" style="margin-bottom:12px"><input id="hv-label" class="input" placeholder="Название версии, например «до правок редактора»" />' +
          '<button class="btn btn-primary" data-save-version>Сохранить версию</button></div>' +
        '<div class="hint" style="margin-bottom:10px">Версии создаются автоматически примерно каждые 15 минут при работе с текстом (до 60 на главу). Восстановление тоже сохраняет текущий вариант.</div>' +
        '<div id="hv-list"></div><div id="hv-compare" class="mt-md"></div>',
      onMount(modal) {
        const list = modal.querySelector('#hv-list');
        const compare = modal.querySelector('#hv-compare');
        const paint = () => {
          const f = current();
          const versions = (f.chapter.history || []).slice().reverse();
          list.innerHTML = versions.length ? versions.map((v) =>
            '<div class="rel-item version-item"><div style="flex:1;min-width:0"><div><b>' + BS.esc(v.label) + '</b></div>' +
              '<div class="card-text">' + fmtDate(v.at) + ' · ' + v.words + ' слов</div></div>' +
              '<div class="row gap-sm"><button class="btn btn-sm" data-cmp="' + BS.esc(v.id) + '">Сравнить</button>' +
              '<button class="btn btn-sm btn-primary" data-restore="' + BS.esc(v.id) + '">Восстановить</button>' +
              '<button class="btn btn-icon btn-ghost" data-vdel="' + BS.esc(v.id) + '" title="Удалить версию">✕</button></div></div>'
          ).join('') : '<div class="hint">Версий пока нет — они появятся после первых правок или сохраните вручную.</div>';
        };
        modal.querySelector('[data-save-version]').addEventListener('click', () => {
          const label = modal.querySelector('#hv-label').value.trim() || 'Вручную';
          snapshot(chapterId, label);
          modal.querySelector('#hv-label').value = '';
          paint();
          BS.toast('Версия сохранена');
        });
        modal.addEventListener('click', (e) => {
          const cmp = e.target.closest('[data-cmp]');
          const restore = e.target.closest('[data-restore]');
          const del = e.target.closest('[data-vdel]');
          if (cmp) {
            const f = current();
            const v = (f.chapter.history || []).find((x) => x.id === cmp.getAttribute('data-cmp'));
            if (!v) return;
            const before = new Set(paragraphs(v.html));
            const now = new Set(paragraphs(f.chapter.html));
            const added = paragraphs(f.chapter.html).filter((p) => !before.has(p));
            const removed = paragraphs(v.html).filter((p) => !now.has(p));
            const showList = (arr) => arr.length
              ? arr.slice(0, 6).map((p) => '<div class="card-text" style="margin-bottom:6px">' + BS.esc(p.slice(0, 180)) + (p.length > 180 ? '…' : '') + '</div>').join('') +
                (arr.length > 6 ? '<div class="hint">и ещё ' + (arr.length - 6) + '</div>' : '')
              : '<div class="hint">нет</div>';
            compare.innerHTML = '<h3 class="check-title">Сравнение с версией «' + BS.esc(v.label) + '»</h3>' +
              '<div class="compare-grid"><div><b>Добавлено с тех пор (' + added.length + ')</b>' + showList(added) + '</div>' +
              '<div><b>Было в версии, теперь нет (' + removed.length + ')</b>' + showList(removed) + '</div></div>';
          } else if (restore) {
            restoreVersion(chapterId, restore.getAttribute('data-restore'));
            BS.toast('Версия восстановлена');
            const close = modal.querySelector('[data-close]');
            if (close) close.click();
          } else if (del) {
            BS.Store.update((s) => {
              const f = BS.findChapter(s, chapterId);
              if (f) f.chapter.history = (f.chapter.history || []).filter((x) => x.id !== del.getAttribute('data-vdel'));
            }, 'quiet');
            paint();
          }
        });
        paint();
      }
    });
  }

  function applyAppearance() {
    const st = BS.Store.state;
    if (!st) return;
    const root = document.documentElement;
    root.classList.toggle('theme-light', st.settings.theme === 'light');
    root.classList.toggle('font-sans', st.settings.paperFont === 'sans');
  }

  function openAppearance() {
    const st = BS.Store.state;
    BS.modal({
      title: 'Оформление',
      body:
        '<div class="field"><label class="field-label">Тема</label><select id="ap-theme" class="select">' +
          BS.selectOptions([{ value: 'dark', label: 'Тёмная' }, { value: 'light', label: 'Светлая' }], st.settings.theme) + '</select></div>' +
        '<div class="field"><label class="field-label">Шрифт текста на листах</label><select id="ap-font" class="select">' +
          BS.selectOptions([{ value: 'serif', label: 'С засечками (Georgia)' }, { value: 'sans', label: 'Без засечек (Segoe UI)' }], st.settings.paperFont) + '</select></div>' +
        '<div class="hint">Настройки применяются сразу и сохраняются в проекте.</div>',
      footer: '<button class="btn btn-primary" data-close>Готово</button>',
      onMount(modal) {
        modal.querySelector('#ap-theme').addEventListener('change', (e) => {
          BS.Store.update((s) => { s.settings.theme = e.target.value; }, 'quiet');
          applyAppearance();
        });
        modal.querySelector('#ap-font').addEventListener('change', (e) => {
          BS.Store.update((s) => { s.settings.paperFont = e.target.value; }, 'quiet');
          applyAppearance();
        });
      }
    });
  }

  function applyTemplate(t) {
    BS.Store.update((s) => {
      const actIds = t.acts.map((a) => {
        const id = BS.uid('act');
        s.acts.push({ id: id, title: a.title, description: a.description || '' });
        return id;
      });
      const offset = s.beats.length;
      t.beats.forEach((b, i) => {
        const n = offset + i;
        s.beats.push({
          id: BS.uid('beat'), title: b.title, actId: actIds[b.act], type: b.type, description: '',
          tension: b.tension, chapterId: '', characterIds: [],
          x: 40 + (n % 3) * 240, y: 55 + Math.floor(n / 3) * 125
        });
      });
    });
    if (BS.views.narrative && BS.views.narrative.setMode) BS.views.narrative.setMode('board');
    BS.navigate('narrative');
    BS.toast('Шаблон «' + t.title + '» добавлен в структуру');
  }

  function openTemplates() {
    BS.modal({
      title: 'Шаблоны структуры',
      width: 580,
      body: '<div class="hint" style="margin-bottom:10px">Шаблон добавляет акты и заготовки узлов к текущей структуре. Их можно переименовать и переставить.</div>' +
        BS.STORY_TEMPLATES.map((t) =>
          '<div class="rel-item"><div style="flex:1;min-width:0"><div><b>' + BS.esc(t.title) + '</b></div>' +
          '<div class="card-text">' + BS.esc(t.description) + ' · ' + t.acts.length + ' актов, ' + t.beats.length + ' узлов</div></div>' +
          '<button class="btn btn-sm btn-primary" data-tpl="' + BS.esc(t.id) + '">Применить</button></div>'
        ).join(''),
      footer: '<button class="btn" data-close>Закрыть</button>',
      onMount(modal, close) {
        modal.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-tpl]');
          if (!btn) return;
          const t = BS.STORY_TEMPLATES.find((x) => x.id === btn.getAttribute('data-tpl'));
          close();
          if (t) applyTemplate(t);
        });
      }
    });
  }

  function parseHtml(html) {
    const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
    const root = doc.body.firstChild;
    const chapters = [];
    let cur = null;
    Array.from(root.childNodes).forEach((node) => {
      if (node.nodeType === 1 && (node.tagName === 'H1' || node.tagName === 'H2')) {
        cur = { title: node.textContent.trim() || 'Глава', html: '' };
        chapters.push(cur);
        return;
      }
      const piece = node.nodeType === 1 ? node.outerHTML : (node.textContent.trim() ? '<p>' + BS.esc(node.textContent) + '</p>' : '');
      if (!piece) return;
      if (!cur) { cur = { title: 'Глава 1', html: '' }; chapters.push(cur); }
      cur.html += piece;
    });
    return chapters.map(toChapter);
  }

  function parseText(text, fallbackTitle) {
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const headingRe = /^(#{1,2}\s+(.+)|(Глава|Часть)\s+.{0,80})$/i;
    const groups = [];
    let cur = null;
    lines.forEach((line) => {
      const m = line.trim().match(headingRe);
      if (m) {
        cur = { title: (m[2] || m[0]).trim(), body: [] };
        groups.push(cur);
        return;
      }
      if (!cur) { cur = { title: fallbackTitle || 'Глава 1', body: [] }; groups.push(cur); }
      cur.body.push(line);
    });
    return groups.map((g) => toChapter({ title: g.title, html: BS.textToHtml(g.body.join('\n').trim()) }));
  }

  async function importFile() {
    if (!window.desktop || !window.desktop.importFileDialog) { BS.toast('Импорт доступен в приложении'); return; }
    const res = await window.desktop.importFileDialog();
    if (!res) return;
    if (res.error) { BS.toast(res.error); return; }
    const base = res.name.replace(/\.[^.]+$/, '');
    const chapters = res.kind === 'html' ? parseHtml(res.content) : parseText(res.content, base);
    if (!chapters.length) { BS.toast('В файле не нашлось текста'); return; }
    BS.Store.update((s) => {
      s.parts.push({ id: BS.uid('part'), title: 'Импорт: ' + base, description: 'Импортировано из файла ' + res.name, chapters: chapters });
      s.settings.activeChapterId = chapters[0].id;
    });
    BS.navigate('editor');
    BS.toast('Импортировано глав: ' + chapters.length);
  }

  BS.writing = {
    open(kind) {
      if (kind === 'find') openFind();
      else if (kind === 'stats') openStats();
      else if (kind === 'check') openStyleCheck();
      else if (kind === 'history') openHistory();
    },
    openFind, openStats, openStyleCheck, openHistory, openAppearance, openTemplates,
    importFile, parseText, parseHtml, replaceAll, findCount,
    recordWords, autoSnapshot, snapshot, restoreVersion,
    todayWords, computeStats, analyze, applyAppearance, applyTemplate
  };
})(window.BS);
