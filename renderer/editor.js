(function (BS) {
  'use strict';

  const MAX_PAGE_HEIGHT = 900; // высота текстовой области листа A4 при 30 строках × 30px
  let container = null;
  let pages = [];
  let focusedPage = 0;
  let measureEl = null;
  let savedCaret = null; // { page, offset } для вставки сноски через модалку

  function activeChapter(state) {
    const found = BS.findChapter(state, state.settings.activeChapterId);
    if (found) return found;
    const all = BS.allChapters(state);
    return all.length ? all[0] : null;
  }

  function getMeasure() {
    if (!measureEl) {
      measureEl = document.createElement('div');
      measureEl.className = 'page-text page-measure';
      document.body.appendChild(measureEl);
    }
    return measureEl;
  }

  // Разбиение HTML на листы по фактической высоте блоков; любые символы не теряются
  function paginateHtml(html) {
    const src = document.createElement('div');
    src.innerHTML = BS.sanitizeHtml(html || '');
    const blocks = [];
    Array.from(src.childNodes).forEach((node) => {
      if (node.nodeType === 3) {
        if (node.textContent.trim()) {
          const p = document.createElement('p');
          p.textContent = node.textContent;
          blocks.push(p.outerHTML);
        }
      } else if (node.nodeType === 1) {
        blocks.push(node.outerHTML);
      }
    });
    if (!blocks.length) return [''];
    const measure = getMeasure();
    const result = [];
    let current = [];
    let height = 0;
    const flush = () => { result.push(current.join('')); current = []; height = 0; };
    for (const block of blocks) {
      measure.innerHTML = block;
      const h = measure.scrollHeight;
      if (height + h > MAX_PAGE_HEIGHT && current.length) flush();
      current.push(block);
      height += h;
    }
    if (current.length) result.push(current.join(''));
    return result;
  }

  function plainLength(html) { return BS.htmlToText(html).length; }
  function plainStart(pagesArr, index) {
    let n = 0;
    for (let i = 0; i < index; i++) n += plainLength(pagesArr[i]);
    return n;
  }
  function locateByPlain(pagesArr, globalOffset) {
    let start = 0;
    for (let i = 0; i < pagesArr.length; i++) {
      const len = plainLength(pagesArr[i]);
      if (globalOffset <= start + len || i === pagesArr.length - 1) {
        return { index: i, local: Math.max(0, Math.min(len, globalOffset - start)) };
      }
      start += len;
    }
    return { index: 0, local: 0 };
  }

  function caretOffset(root) {
    const sel = window.getSelection();
    if (!sel.rangeCount || !root.contains(sel.anchorNode)) return 0;
    const r = sel.getRangeAt(0);
    const pre = document.createRange();
    pre.selectNodeContents(root);
    try { pre.setEnd(r.startContainer, r.startOffset); } catch (err) { return 0; }
    return pre.toString().length;
  }

  function setCaret(root, offset) {
    let remain = Math.max(0, offset);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const len = node.textContent.length;
      if (remain <= len) {
        const r = document.createRange();
        r.setStart(node, remain);
        r.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        return;
      }
      remain -= len;
    }
    const r = document.createRange();
    r.selectNodeContents(root);
    r.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function pageEl(index) {
    return container.querySelector('[data-page="' + index + '"]');
  }

  function activePageEl() {
    return pageEl(focusedPage) || container.querySelector('[data-page]');
  }

  function renderChapterList(state) {
    const active = activeChapter(state);
    let html = '';
    state.parts.forEach((part, pi) => {
      html += '<div class="part-group"><div class="part-group-head">' +
        '<span class="part-title">' + BS.esc(part.title) + '</span>' +
        '<button class="btn btn-icon btn-ghost" data-add-chapter="' + BS.esc(part.id) + '" title="Добавить главу в эту часть">＋</button>' +
        '</div>';
      part.chapters.forEach((ch, ci) => {
        const words = BS.words(ch.text);
        html += '<div class="side-item editor-chapter-item ' + (active && active.chapter.id === ch.id ? 'active' : '') + '" ' +
          'data-id="' + BS.esc(ch.id) + '" data-chapter="' + BS.esc(ch.id) + '">' +
          '<span class="side-item-meta">' + (pi + 1) + '.' + (ci + 1) + '</span>' +
          '<span class="side-item-title">' + BS.esc(ch.title) + '</span>' +
          '<span class="side-item-meta" data-words-for="' + BS.esc(ch.id) + '">' + words + '</span>' +
          '</div>';
      });
      html += '</div>';
    });
    return html;
  }

  function footnotesForPage(html, chapter) {
    const ids = Array.from(new Set(Array.from((new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html'))
      .querySelectorAll('sup.fn-ref[data-fn]')).map((s) => s.getAttribute('data-fn'))));
    const notes = ids.map((id) => (chapter.footnotes || []).find((f) => f.id === id)).filter(Boolean);
    if (!notes.length) return '';
    return '<div class="paper-notes"><div class="paper-notes-title">Сноски</div>' +
      notes.map((f) => '<div class="paper-note" data-footnote="' + BS.esc(f.id) + '">' +
        '<sup>' + f.n + '</sup> <span>' + BS.esc(f.text) + '</span>' +
        '<button class="btn btn-icon btn-ghost" data-edit-fn="' + BS.esc(f.id) + '" title="Изменить сноску">✎</button>' +
      '</div>').join('') + '</div>';
  }

  function sheetHtml(pageHtml, index, count, state, chapter) {
    return '<div class="paper-sheet">' +
      '<div class="paper-header"><span>' + BS.esc(state.meta.title || '') + '</span><span>' + BS.esc(chapter.title || '') + '</span></div>' +
      '<div class="page-text" data-page="' + index + '" contenteditable="true" spellcheck="true" data-placeholder="' + (index === 0 ? 'Начните писать…' : '') + '">' + pageHtml + '</div>' +
      footnotesForPage(pageHtml, chapter) +
      '<div class="paper-footer"><span>' + (index + 1) + ' / ' + count + '</span></div>' +
    '</div>';
  }

  function repaintPages(chapterId) {
    const stack = container.querySelector('#paper-stack');
    const state = BS.Store.state;
    const found = BS.findChapter(state, chapterId);
    if (!stack || !found) return;
    stack.innerHTML = pages.map((html, i) => sheetHtml(html, i, pages.length, state, found.chapter)).join('');
    bindPageEvents(chapterId);
  }

  function updatePageNotes(index, chapterId) {
    const el = pageEl(index);
    if (!el) return;
    const sheet = el.closest('.paper-sheet');
    if (!sheet) return;
    const found = BS.findChapter(BS.Store.state, chapterId);
    if (!found) return;
    const old = sheet.querySelector('.paper-notes');
    if (old) old.remove();
    const notes = footnotesForPage(el.innerHTML, found.chapter);
    if (notes) el.insertAdjacentHTML('afterend', notes);
  }

  function commitPageEdit(index, chapterId) {
    const el = pageEl(index);
    if (!el) return;
    const localOffset = caretOffset(el);
    const html = BS.sanitizeHtml(el.innerHTML);
    pages[index] = html;
    const fullHtml = pages.join('');
    const fullText = BS.htmlToText(fullHtml);
    const globalOffset = plainStart(pages, index) + localOffset;

    BS.Store.update((s) => {
      const found = BS.findChapter(s, chapterId);
      if (!found) return;
      BS.writing.recordWords(s, BS.words(found.chapter.text), BS.words(fullText));
      found.chapter.html = fullHtml;
      found.chapter.text = fullText;
      BS.writing.autoSnapshot(found.chapter);
    }, 'text');

    const next = paginateHtml(fullHtml);
    const countChanged = next.length !== pages.length;
    pages = next;
    if (countChanged) {
      repaintPages(chapterId);
      const pos = locateByPlain(pages, globalOffset);
      const target = pageEl(pos.index);
      if (target) {
        focusedPage = pos.index;
        target.focus();
        setCaret(target, pos.local);
      }
    } else {
      updatePageNotes(index, chapterId);
    }
    refresh();
  }

  function applyCommand(cmd, value, chapterId) {
    const el = activePageEl();
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false, value);
    commitPageEdit(focusedPage, chapterId);
  }

  function closestInPage(node, pageRoot, selector) {
    let cur = node && node.nodeType === 3 ? node.parentElement : node;
    while (cur && cur !== pageRoot) {
      if (cur.matches && cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  // Оборачивает выделение в тег с классом или снимает обёртку, если она уже есть
  function toggleWrap(className, tag, chapterId) {
    const el = activePageEl();
    if (!el) return;
    const sel = window.getSelection();
    if (!sel.rangeCount || sel.isCollapsed) { BS.toast('Выделите фрагмент текста'); return; }
    const existing = closestInPage(sel.anchorNode, el, '.' + className);
    if (existing) {
      const parent = existing.parentNode;
      const index = Array.from(parent.childNodes).indexOf(existing);
      const children = Array.from(existing.childNodes);
      children.forEach((c) => parent.insertBefore(c, existing));
      parent.removeChild(existing);
      if (children.length) {
        const r = document.createRange();
        r.setStart(parent, index);
        r.setEnd(parent, index + children.length);
        sel.removeAllRanges();
        sel.addRange(r);
      }
    } else {
      const range = sel.getRangeAt(0);
      const frag = range.extractContents();
      const wrap = document.createElement(tag || 'span');
      wrap.className = className;
      wrap.appendChild(frag);
      range.insertNode(wrap);
      const r = document.createRange();
      r.selectNodeContents(wrap);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    commitPageEdit(focusedPage, chapterId);
  }

  function insertHtml(html, chapterId) {
    const el = activePageEl();
    if (!el) return;
    el.focus();
    document.execCommand('insertHTML', false, html);
    commitPageEdit(focusedPage, chapterId);
  }

  function openFootnoteModal(chapterId, noteId) {
    const found = BS.findChapter(BS.Store.state, chapterId);
    if (!found) return;
    const chapter = found.chapter;
    const list = chapter.footnotes || (chapter.footnotes = []);
    const existing = noteId ? list.find((f) => f.id === noteId) : null;
    savedCaret = existing ? null : { page: focusedPage, offset: caretOffset(activePageEl()) };

    BS.modal({
      title: existing ? 'Изменить сноску ' + existing.n : 'Новая сноска',
      body: '<div class="field"><label class="field-label">Текст сноски</label>' +
        '<textarea id="fn-text" class="textarea" style="min-height:120px" placeholder="Пояснение, источник или примечание…">' + BS.esc(existing ? existing.text : '') + '</textarea></div>' +
        '<div class="hint">Номер сноски появится в тексте над строкой, а её текст — внизу листа.</div>',
      footer: (existing ? '<button class="btn btn-danger" data-del style="margin-right:auto">Удалить сноску</button>' : '') +
        '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>' + (existing ? 'Сохранить' : 'Вставить сноску') + '</button>',
      onMount(modal, close) {
        modal.querySelector('#fn-text').focus();
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          const text = modal.querySelector('#fn-text').value.trim();
          if (!text) { BS.toast('Введите текст сноски'); return; }
          let inserted = null;
          BS.Store.update((s) => {
            const f = BS.findChapter(s, chapterId);
            if (!f) return;
            const notes = f.chapter.footnotes || (f.chapter.footnotes = []);
            if (existing) {
              existing.text = text;
            } else {
              const n = notes.reduce((max, x) => Math.max(max, Number(x.n) || 0), 0) + 1;
              inserted = { id: BS.uid('fn'), n, text };
              notes.push(inserted);
            }
          });
          close();
          if (inserted && savedCaret) {
            const target = pageEl(savedCaret.page);
            if (target) {
              focusedPage = savedCaret.page;
              target.focus();
              setCaret(target, savedCaret.offset);
              document.execCommand('insertHTML', false,
                '<sup class="fn-ref" data-fn="' + BS.esc(inserted.id) + '">' + inserted.n + '</sup>');
              commitPageEdit(focusedPage, chapterId);
            }
          } else {
            refresh();
          }
          savedCaret = null;
        });
        if (existing) {
          modal.querySelector('[data-del]').addEventListener('click', () => {
            close();
            BS.Store.update((s) => {
              const f = BS.findChapter(s, chapterId);
              if (f) f.chapter.footnotes = (f.chapter.footnotes || []).filter((x) => x.id !== existing.id);
            });
            const el = activePageEl();
            if (el) {
              el.querySelectorAll('sup.fn-ref[data-fn="' + existing.id + '"]').forEach((s) => s.remove());
              commitPageEdit(focusedPage, chapterId);
            }
            savedCaret = null;
            BS.toast('Сноска удалена');
          });
        }
      }
    });
  }

  function bindPageEvents(chapterId) {
    container.querySelectorAll('[data-page]').forEach((el) => {
      const idx = Number(el.getAttribute('data-page'));
      el.addEventListener('focus', () => { focusedPage = idx; });
      el.addEventListener('input', () => commitPageEdit(idx, chapterId));
      if (el.getAttribute('data-placeholder')) el.setAttribute('data-empty', el.innerHTML.trim() ? 'false' : 'true');
      el.addEventListener('blur', () => el.setAttribute('data-empty', el.innerHTML.trim() ? 'false' : 'true'));
      el.addEventListener('keydown', (e) => {
        const ctrl = e.ctrlKey || e.metaKey;
        const k = e.key.toLowerCase();
        if (ctrl && !e.altKey && k === 'b') { e.preventDefault(); document.execCommand('bold'); commitPageEdit(idx, chapterId); return; }
        if (ctrl && !e.altKey && k === 'i') { e.preventDefault(); document.execCommand('italic'); commitPageEdit(idx, chapterId); return; }
        if (ctrl && !e.altKey && k === 'u') { e.preventDefault(); document.execCommand('underline'); commitPageEdit(idx, chapterId); return; }
        if (ctrl && e.altKey && k === 'n') { e.preventDefault(); focusedPage = idx; openFootnoteModal(chapterId, null); return; }
        if (ctrl && e.altKey && k === 'm') { e.preventDefault(); focusedPage = idx; toggleWrap('fs-xs', 'span', chapterId); return; }
        if (ctrl && e.key === 'Enter') { e.preventDefault(); insertHtml('<p><br></p>', chapterId); }
      });
      el.addEventListener('click', (e) => {
        const fn = e.target.closest('sup.fn-ref[data-fn]');
        if (fn) openFootnoteModal(chapterId, fn.getAttribute('data-fn'));
      });
    });
  }

  function refresh() {
    if (!container) return;
    const state = BS.Store.state;
    const found = activeChapter(state);
    const chapter = found ? found.chapter : null;

    state.parts.forEach((part) => part.chapters.forEach((ch) => {
      const el = container.querySelector('[data-words-for="' + ch.id + '"]');
      if (el) el.textContent = BS.words(ch.text);
    }));

    if (!chapter) return;
    const text = chapter.text || BS.htmlToText(chapter.html);
    const words = BS.words(text);
    const goal = Number(chapter.wordGoal) || 0;
    const pct = goal ? Math.min(100, Math.round(words / goal * 100)) : 0;
    const mode = state.settings.editorMode || 'pages';
    const statusEl = container.querySelector('#editor-stats');
    if (statusEl) {
      statusEl.innerHTML =
        '<span><b>' + words + '</b> слов</span>' +
        '<span><b>' + text.length + '</b> символов</span>' +
        '<span><b>' + Math.max(1, Math.ceil(words / 180)) + '</b> мин чтения</span>' +
        '<span><b>' + (mode === 'pages' ? pages.length : paginateHtml(chapter.html).length) + '</b> стр.</span>' +
        '<span><b>' + (chapter.footnotes || []).length + '</b> сносок</span>' +
        '<span>сегодня: <b>+' + BS.writing.todayWords() + '</b> слов</span>' +
        (goal ? '<span>Цель: <b>' + pct + '%</b> <span class="progress-bar"><i style="width:' + pct + '%"></i></span> ' + goal + '</span>' : '');
    }
  }

  function render() {
    const state = BS.Store.state;
    const found = activeChapter(state);
    const chapter = found ? found.chapter : null;
    const mode = state.settings.editorMode || 'pages';
    const pageMode = mode === 'pages';

    pages = chapter ? paginateHtml(chapter.html || '') : [''];

    container.innerHTML =
      '<div class="split">' +
        '<aside class="side-panel">' +
          '<div class="side-head"><span>Главы</span><div class="row gap-sm">' +
            '<button class="btn btn-icon btn-ghost" data-action="add-part" title="Добавить часть">＋Ч</button>' +
            '<button class="btn btn-icon btn-ghost" data-action="add-chapter" title="Добавить главу">＋</button>' +
          '</div></div>' +
          '<div class="side-list" id="editor-chapters">' + renderChapterList(state) + '</div>' +
        '</aside>' +
        '<div class="editor-main">' +
          '<div class="editor-toolbar">' +
            '<button class="btn btn-sm btn-ghost" data-fmt="bold" title="Жирный (Ctrl+B)"><b>B</b></button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="italic" title="Курсив (Ctrl+I)"><i>I</i></button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="underline" title="Подчёркнутый (Ctrl+U)"><u>U</u></button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="strike" title="Зачёркнутый"><s>S</s></button>' +
            '<span class="toolbar-sep"></span>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="small" title="Мелкий шрифт (Ctrl+Alt+M)">A↓ Мелкий</button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="large" title="Крупный шрифт">A↑ Крупный</button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="mark" title="Выделить маркером">▍Маркер</button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="clear" title="Очистить форматирование">Очистить</button>' +
            '<span class="toolbar-sep"></span>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="footnote" title="Вставить сноску (Ctrl+Alt+N)">¹ Сноска</button>' +
            '<span class="toolbar-sep"></span>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="heading" title="Заголовок">H Заголовок</button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="quote" title="Цитата / диалог">❝ Цитата</button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="dialogue" title="Оформить выделение как реплику">«Реплика»</button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="ul" title="Маркированный список">• Список</button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="ol" title="Нумерованный список">1. Список</button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="align-left" title="По левому краю">⇤</button>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="align-center" title="По центру">⇔</button>' +
            '<span class="toolbar-sep"></span>' +
            '<button class="btn btn-sm btn-ghost" data-fmt="scene" title="Разрыв сцены">*** Разрыв</button>' +
            '<span class="toolbar-sep"></span>' +
            '<button class="btn btn-sm ' + (pageMode ? 'btn-primary' : 'btn-ghost') + '" data-action="mode-pages" title="Показать листы как в Word">▤ Листы</button>' +
            '<button class="btn btn-sm ' + (!pageMode ? 'btn-primary' : 'btn-ghost') + '" data-action="mode-plain" title="Без разрыва на листы">≡ Текст</button>' +
            '<button class="btn btn-sm btn-ghost" data-writing="find" title="Найти и заменить по книге (Ctrl+H)">⌕ Заменить</button>' +
            '<button class="btn btn-sm btn-ghost" data-writing="check" title="Повторы слов и длинные предложения">✎ Проверка</button>' +
            '<button class="btn btn-sm btn-ghost" data-writing="history" title="Версии главы: сравнение и восстановление">🕘 Версии</button>' +
            '<button class="btn btn-sm btn-ghost" data-writing="stats" title="Статистика письма">📊 Статистика</button>' +
            '<button class="btn btn-sm btn-ghost" data-ai-open title="ИИ-помощник: продолжить, улучшить, придумать (Ctrl+J)">✨ ИИ</button>' +
            '<button class="btn btn-sm btn-ghost" data-action="focus" title="Режим фокуса">' + (state.settings.focusMode ? 'Выйти из фокуса' : 'Фокус') + '</button>' +
            '<button class="btn btn-sm btn-ghost" data-action="delete-chapter" title="Удалить текущую главу">Удалить главу</button>' +
          '</div>' +
          (chapter ? (
            '<div class="editor-head">' +
              '<input id="editor-title" class="editor-title" type="text" value="' + BS.esc(chapter.title) + '" placeholder="Название главы" />' +
              '<div class="editor-meta-row">' +
                '<select id="editor-status" class="select">' + BS.selectOptions(BS.CHAPTER_STATUSES, chapter.status) + '</select>' +
                '<input id="editor-pov" class="input" type="text" value="' + BS.esc(chapter.pov) + '" placeholder="Точка зрения" />' +
                '<input id="editor-goal" class="input" type="number" min="0" step="100" value="' + (chapter.wordGoal || '') + '" placeholder="Цель слов" />' +
                '<input id="editor-summary" class="input" style="flex:1;min-width:160px" type="text" value="' + BS.esc(chapter.summary) + '" placeholder="Краткое содержание главы" />' +
              '</div>' +
            '</div>' +
            '<div class="editor-body ' + (pageMode ? 'paper-desk' : 'continuous-desk') + '" id="editor-body"></div>' +
            '<div class="editor-status" id="editor-stats"></div>'
          ) : (
            '<div class="empty-state"><div class="big">✒</div><div>В книге пока нет глав</div>' +
            '<button class="btn btn-primary" data-action="add-chapter">Создать первую главу</button></div>' +
            '<div class="editor-status" id="editor-stats"></div>'
          )) +
        '</div>' +
      '</div>';

    const body = container.querySelector('#editor-body');
    if (chapter && body) {
      if (pageMode) {
        const stack = document.createElement('div');
        stack.className = 'paper-stack';
        stack.id = 'paper-stack';
        stack.innerHTML = pages.map((html, i) => sheetHtml(html, i, pages.length, state, chapter)).join('');
        body.appendChild(stack);
      } else {
        const el = document.createElement('div');
        el.className = 'page-text continuous-text';
        el.setAttribute('data-page', '0');
        el.setAttribute('contenteditable', 'true');
        el.setAttribute('spellcheck', 'true');
        el.setAttribute('data-placeholder', 'Начните писать…');
        el.innerHTML = chapter.html || '';
        el.setAttribute('data-empty', el.innerHTML.trim() ? 'false' : 'true');
        body.appendChild(el);
      }
      bindPageEvents(chapter.id);
    }

    BS.on(container, '[data-chapter]', 'click', (e) => {
      const id = e.currentTarget.getAttribute('data-chapter');
      BS.Store.update((s) => { s.settings.activeChapterId = id; }, 'quiet');
      render();
      const el = activePageEl();
      if (el) el.focus();
    });
    BS.on(container, '[data-add-chapter]', 'click', (e) => addChapter(e.currentTarget.getAttribute('data-add-chapter')));
    BS.on(container, '[data-action="add-chapter"]', 'click', () => {
      const cur = activeChapter(BS.Store.state);
      addChapter(cur ? cur.part.id : null);
    });
    BS.on(container, '[data-action="add-part"]', 'click', () => {
      BS.Store.update((s) => {
        s.parts.push({ id: BS.uid('part'), title: 'Часть ' + (s.parts.length + 1), description: '', chapters: [] });
      });
      BS.toast('Часть добавлена');
    });
    BS.on(container, '[data-action="delete-chapter"]', 'click', async () => {
      const found = activeChapter(BS.Store.state);
      if (!found) return;
      const ok = await BS.confirm('Удалить главу?', '«' + found.chapter.title + '» и её текст будут удалены без возможности восстановления.');
      if (!ok) return;
      BS.Store.update((s) => {
        const target = BS.findChapter(s, found.chapter.id);
        if (!target) return;
        target.part.chapters = target.part.chapters.filter((c) => c.id !== found.chapter.id);
        const next = BS.allChapters(s)[0];
        s.settings.activeChapterId = next ? next.chapter.id : null;
      });
      BS.toast('Глава удалена');
    });
    BS.on(container, '[data-action="focus"]', 'click', () => {
      BS.Store.update((s) => { s.settings.focusMode = !s.settings.focusMode; }, 'quiet');
      document.getElementById('app').classList.toggle('focus-mode', BS.Store.state.settings.focusMode);
      render();
    });
    BS.on(container, '[data-action="mode-pages"]', 'click', () => {
      BS.Store.update((s) => { s.settings.editorMode = 'pages'; }, 'quiet');
      render();
    });
    BS.on(container, '[data-action="mode-plain"]', 'click', () => {
      BS.Store.update((s) => { s.settings.editorMode = 'plain'; }, 'quiet');
      render();
    });

    BS.on(container, '[data-writing]', 'click', (e) => BS.writing.open(e.currentTarget.getAttribute('data-writing')));
    BS.on(container, '[data-ai-open]', 'click', () => BS.AI.openAssistant());

    const footBtns = container.querySelectorAll('[data-edit-fn]');
    footBtns.forEach((btn) => btn.addEventListener('click', () => {
      if (chapter) openFootnoteModal(chapter.id, btn.getAttribute('data-edit-fn'));
    }));

    if (chapter) {
      const titleEl = container.querySelector('#editor-title');
      const povEl = container.querySelector('#editor-pov');
      const goalEl = container.querySelector('#editor-goal');
      const summaryEl = container.querySelector('#editor-summary');
      const statusEl = container.querySelector('#editor-status');

      titleEl.addEventListener('input', () => {
        const val = titleEl.value;
        BS.Store.update((s) => {
          const f = BS.findChapter(s, chapter.id);
          if (f) f.chapter.title = val;
        }, 'quiet');
        const listTitle = container.querySelector('[data-chapter="' + chapter.id + '"] .side-item-title');
        if (listTitle) listTitle.textContent = val || 'Без названия';
        container.querySelectorAll('.paper-header span:last-child').forEach((el) => { el.textContent = val; });
      });
      povEl.addEventListener('input', () => {
        const val = povEl.value;
        BS.Store.update((s) => { const f = BS.findChapter(s, chapter.id); if (f) f.chapter.pov = val; }, 'quiet');
      });
      goalEl.addEventListener('input', () => {
        const val = Number(goalEl.value) || 0;
        BS.Store.update((s) => { const f = BS.findChapter(s, chapter.id); if (f) f.chapter.wordGoal = val; }, 'text');
      });
      summaryEl.addEventListener('input', () => {
        const val = summaryEl.value;
        BS.Store.update((s) => { const f = BS.findChapter(s, chapter.id); if (f) f.chapter.summary = val; }, 'quiet');
      });
      statusEl.addEventListener('change', () => {
        const val = statusEl.value;
        BS.Store.update((s) => { const f = BS.findChapter(s, chapter.id); if (f) f.chapter.status = val; }, 'quiet');
      });

      container.querySelectorAll('[data-fmt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const kind = btn.getAttribute('data-fmt');
          if (kind === 'bold') applyCommand('bold', null, chapter.id);
          else if (kind === 'italic') applyCommand('italic', null, chapter.id);
          else if (kind === 'underline') applyCommand('underline', null, chapter.id);
          else if (kind === 'strike') applyCommand('strikeThrough', null, chapter.id);
          else if (kind === 'small') toggleWrap('fs-xs', 'span', chapter.id);
          else if (kind === 'large') toggleWrap('fs-lg', 'span', chapter.id);
          else if (kind === 'mark') toggleWrap('hl', 'mark', chapter.id);
          else if (kind === 'clear') {
            applyCommand('removeFormat', null, chapter.id);
            const el = activePageEl();
            if (el) {
              el.querySelectorAll('.fs-xs, .fs-lg, .hl').forEach((s) => s.replaceWith(...Array.from(s.childNodes)));
              commitPageEdit(focusedPage, chapter.id);
            }
          } else if (kind === 'footnote') openFootnoteModal(chapter.id, null);
          else if (kind === 'heading') applyCommand('formatBlock', 'h3', chapter.id);
          else if (kind === 'quote') applyCommand('formatBlock', 'blockquote', chapter.id);
          else if (kind === 'dialogue') {
            const el = activePageEl();
            const sel = window.getSelection();
            if (sel && sel.toString()) applyCommand('insertHTML', '«' + BS.esc(sel.toString()) + '»', chapter.id);
            else insertHtml('«»', chapter.id);
          } else if (kind === 'ul') applyCommand('insertUnorderedList', null, chapter.id);
          else if (kind === 'ol') applyCommand('insertOrderedList', null, chapter.id);
          else if (kind === 'align-left') applyCommand('justifyLeft', null, chapter.id);
          else if (kind === 'align-center') applyCommand('justifyCenter', null, chapter.id);
          else if (kind === 'scene') insertHtml('<div class="scene-break">* * *</div>', chapter.id);
        });
      });
    }

    const list = container.querySelector('#editor-chapters');
    if (list) {
      BS.bindDragList(list, '.editor-chapter-item', (el) => el.getAttribute('data-id'), (dragId, targetId, position) => {
        BS.Store.update((s) => {
          let dragged = null;
          for (const part of s.parts) {
            const idx = part.chapters.findIndex((c) => c.id === dragId);
            if (idx >= 0) { dragged = part.chapters.splice(idx, 1)[0]; break; }
          }
          if (!dragged) return;
          for (const part of s.parts) {
            const idx = part.chapters.findIndex((c) => c.id === targetId);
            if (idx >= 0) { part.chapters.splice(position === 'before' ? idx : idx + 1, 0, dragged); break; }
          }
        });
      });
    }

    refresh();
  }

  function addChapter(partId) {
    let newId = null;
    BS.Store.update((s) => {
      let part = partId ? s.parts.find((p) => p.id === partId) : null;
      if (!part) part = s.parts[s.parts.length - 1];
      if (!part) {
        part = { id: BS.uid('part'), title: 'Часть 1', description: '', chapters: [] };
        s.parts.push(part);
      }
      const num = BS.allChapters(s).length + 1;
      const ch = {
        id: BS.uid('ch'), title: 'Глава ' + num, summary: '', status: 'Черновик', pov: '', wordGoal: 0,
        text: '', html: '', footnotes: []
      };
      part.chapters.push(ch);
      newId = ch.id;
      s.settings.activeChapterId = newId;
    });
    BS.toast('Глава добавлена');
  }

  BS.registerView({
    id: 'editor', label: 'Редактор', icon: '✒',
    mount(el) { container = el; },
    render, refresh, paginateHtml
  });
})(window.BS);
