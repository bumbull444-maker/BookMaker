(function (BS) {
  'use strict';

  let container = null;
  let selection = { type: null, id: null };

  function ensureSelection(state) {
    if (selection.type === 'chapter' && BS.findChapter(state, selection.id)) return;
    if (selection.type === 'part' && state.parts.some((p) => p.id === selection.id)) return;
    const first = state.parts[0];
    if (!first) { selection = { type: null, id: null }; return; }
    if (first.chapters.length) selection = { type: 'chapter', id: first.chapters[0].id };
    else selection = { type: 'part', id: first.id };
  }

  function renderDetail(state) {
    if (!selection.id) return '<div class="empty-state"><div class="big">🗂</div><div>Выберите часть или главу</div></div>';
    if (selection.type === 'part') {
      const part = BS.byId(state.parts, selection.id);
      if (!part) return '';
      return '<div class="section-header" style="padding:0 0 12px"><h2>Часть</h2></div>' +
        '<div class="field"><label class="field-label">Название части</label><input class="input" data-part-field="title" value="' + BS.esc(part.title) + '" /></div>' +
        '<div class="field"><label class="field-label">Описание / замысел</label><textarea class="textarea" data-part-field="description" style="min-height:120px">' + BS.esc(part.description) + '</textarea></div>' +
        '<div class="divider"></div>' +
        '<div class="row-between"><span class="hint">' + part.chapters.length + ' глав · ' + part.chapters.reduce((n, c) => n + BS.words(c.text), 0) + ' слов</span>' +
        '<button class="btn btn-sm" data-action="add-chapter-in-part">＋ Глава</button></div>' +
        '<div class="mt-md row gap-sm">' +
          '<button class="btn btn-sm" data-action="move-part-up">↑ Выше</button>' +
          '<button class="btn btn-sm" data-action="move-part-down">↓ Ниже</button>' +
          '<button class="btn btn-sm btn-danger" data-action="delete-part">Удалить часть</button>' +
        '</div>';
    }

    const found = BS.findChapter(state, selection.id);
    if (!found) return '';
    const ch = found.chapter;
    const words = BS.words(ch.text);
    const beats = (state.beats || []).filter((b) => b.chapterId === ch.id);
    return '<div class="section-header" style="padding:0 0 12px"><h2>Свойства главы</h2>' + BS.statusChip(ch.status) + '</div>' +
      '<div class="field"><label class="field-label">Название</label><input class="input" data-ch-field="title" value="' + BS.esc(ch.title) + '" /></div>' +
      '<div class="field"><label class="field-label">Краткое содержание</label><textarea class="textarea" data-ch-field="summary" style="min-height:90px">' + BS.esc(ch.summary) + '</textarea></div>' +
      '<div class="field-row">' +
        '<div class="field"><label class="field-label">Статус</label><select class="select" data-ch-field="status">' + BS.selectOptions(BS.CHAPTER_STATUSES, ch.status) + '</select></div>' +
        '<div class="field"><label class="field-label">Цель слов</label><input class="input" type="number" min="0" step="100" data-ch-field="wordGoal" value="' + (ch.wordGoal || '') + '" /></div>' +
      '</div>' +
      '<div class="field"><label class="field-label">Точка зрения</label><input class="input" data-ch-field="pov" value="' + BS.esc(ch.pov) + '" placeholder="Имя персонажа" /></div>' +
      '<div class="hint">' + words + ' слов написано · ' + beats.length + ' сюжетных узлов привязано</div>' +
      '<div class="mt-md row gap-sm wrap">' +
        '<button class="btn btn-sm btn-primary" data-action="open-editor">Открыть в редакторе</button>' +
        '<button class="btn btn-sm" data-action="move-chapter-up">↑</button>' +
        '<button class="btn btn-sm" data-action="move-chapter-down">↓</button>' +
        '<button class="btn btn-sm btn-danger" data-action="delete-chapter">Удалить</button>' +
      '</div>';
  }

  function render() {
    const state = BS.Store.state;
    ensureSelection(state);
    let tree = '';
    state.parts.forEach((part, pi) => {
      tree += '<div class="part-block" data-part-id="' + BS.esc(part.id) + '">' +
        '<div class="part-head">' +
          '<span class="part-num">' + (pi + 1) + '</span>' +
          '<span class="part-name" data-select-part="' + BS.esc(part.id) + '">' + BS.esc(part.title) + '</span>' +
          '<span class="chip">' + part.chapters.length + ' глав</span>' +
          '<button class="btn btn-icon btn-ghost" data-add-in-part="' + BS.esc(part.id) + '" title="Добавить главу">＋</button>' +
          '<button class="btn btn-icon btn-ghost" data-del-part="' + BS.esc(part.id) + '" title="Удалить часть">✕</button>' +
        '</div>' +
        (part.description ? '<div class="part-desc">' + BS.esc(part.description) + '</div>' : '') +
        '<div class="chapter-rows">' +
          (part.chapters.length ? part.chapters.map((ch, ci) => {
            const count = BS.words(ch.text);
            return '<div class="chapter-row ' + (selection.type === 'chapter' && selection.id === ch.id ? 'active' : '') + '" ' +
              'data-chapter-id="' + BS.esc(ch.id) + '" data-select-chapter="' + BS.esc(ch.id) + '">' +
              '<span class="drag-handle" title="Перетащить">⋮⋮</span>' +
              '<span class="chapter-num">' + (pi + 1) + '.' + (ci + 1) + '</span>' +
              '<div class="chapter-info"><div class="chapter-info-title">' + BS.esc(ch.title) + '</div>' +
              '<div class="chapter-info-sub">' + BS.esc(ch.summary || ch.pov || 'Нет описания') + '</div></div>' +
              BS.statusChip(ch.status) +
              '<span class="side-item-meta" style="min-width:46px;text-align:right">' + count + ' сл.</span>' +
              '</div>';
          }).join('') : '<div class="hint" style="padding:6px 10px">Пока нет глав</div>') +
        '</div>' +
      '</div>';
    });

    container.innerHTML =
      '<div class="section-header">' +
        '<div><h2>Структура книги</h2><div class="section-sub">Части и главы · перетаскивайте строки для изменения порядка</div></div>' +
        '<div class="header-actions">' +
          '<button class="btn" data-action="add-chapter">＋ Глава</button>' +
          '<button class="btn btn-primary" data-action="add-part">＋ Часть</button>' +
        '</div>' +
      '</div>' +
      '<div class="structure-grid">' +
        '<div class="structure-tree">' + tree + '</div>' +
        '<aside class="structure-detail" id="structure-detail">' + renderDetail(state) + '</aside>' +
      '</div>';

    BS.on(container, '[data-select-chapter]', 'click', (e) => {
      selection = { type: 'chapter', id: e.currentTarget.getAttribute('data-select-chapter') };
      render();
    });
    BS.on(container, '[data-select-part]', 'click', (e) => {
      selection = { type: 'part', id: e.currentTarget.getAttribute('data-select-part') };
      render();
    });
    BS.on(container, '[data-add-in-part]', 'click', (e) => {
      const partId = e.currentTarget.getAttribute('data-add-in-part');
      let id = null;
      BS.Store.update((s) => {
        const part = s.parts.find((p) => p.id === partId);
        if (!part) return;
        const ch = { id: BS.uid('ch'), title: 'Глава ' + (BS.allChapters(s).length + 1), summary: '', status: 'Черновик', pov: '', wordGoal: 0, text: '' };
        part.chapters.push(ch);
        id = ch.id;
      });
      if (id) selection = { type: 'chapter', id };
    });
    BS.on(container, '[data-del-part]', 'click', async (e) => {
      const partId = e.currentTarget.getAttribute('data-del-part');
      const part = BS.byId(BS.Store.state.parts, partId);
      if (!part) return;
      const ok = await BS.confirm('Удалить часть?', '«' + part.title + '» и все её главы будут удалены.');
      if (!ok) return;
      BS.Store.update((s) => { s.parts = s.parts.filter((p) => p.id !== partId); });
      selection = { type: null, id: null };
      BS.toast('Часть удалена');
    });

    container.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-action');
        const s = BS.Store.state;
        if (action === 'add-part') {
          BS.Store.update((draft) => {
            draft.parts.push({ id: BS.uid('part'), title: 'Часть ' + (draft.parts.length + 1), description: '', chapters: [] });
          });
        } else if (action === 'add-chapter') {
          let id = null;
          BS.Store.update((draft) => {
            let part = draft.parts[draft.parts.length - 1];
            if (!part) { part = { id: BS.uid('part'), title: 'Часть 1', description: '', chapters: [] }; draft.parts.push(part); }
            const ch = { id: BS.uid('ch'), title: 'Глава ' + (BS.allChapters(draft).length + 1), summary: '', status: 'Черновик', pov: '', wordGoal: 0, text: '' };
            part.chapters.push(ch);
            id = ch.id;
          });
          if (id) selection = { type: 'chapter', id };
          render();
        } else if (action === 'add-chapter-in-part' && selection.type === 'part') {
          let id = null;
          BS.Store.update((draft) => {
            const part = draft.parts.find((p) => p.id === selection.id);
            if (!part) return;
            const ch = { id: BS.uid('ch'), title: 'Глава ' + (BS.allChapters(draft).length + 1), summary: '', status: 'Черновик', pov: '', wordGoal: 0, text: '' };
            part.chapters.push(ch);
            id = ch.id;
          });
          if (id) selection = { type: 'chapter', id };
          render();
        } else if (action === 'open-editor' && selection.type === 'chapter') {
          BS.Store.update((draft) => { draft.settings.activeChapterId = selection.id; }, 'quiet');
          BS.navigate('editor');
        } else if (action === 'move-part-up' || action === 'move-part-down') {
          const idx = s.parts.findIndex((p) => p.id === selection.id);
          const next = idx + (action === 'move-part-up' ? -1 : 1);
          if (idx < 0 || next < 0 || next >= s.parts.length) return;
          BS.Store.update((draft) => {
            const [p] = draft.parts.splice(idx, 1);
            draft.parts.splice(next, 0, p);
          });
        } else if (action === 'delete-part' && selection.type === 'part') {
          const part = BS.byId(s.parts, selection.id);
          BS.confirm('Удалить часть?', '«' + (part ? part.title : '') + '» и все её главы будут удалены.').then((ok) => {
            if (!ok) return;
            BS.Store.update((draft) => { draft.parts = draft.parts.filter((p) => p.id !== selection.id); });
            selection = { type: null, id: null };
          });
        } else if (action === 'move-chapter-up' || action === 'move-chapter-down') {
          const found = BS.findChapter(s, selection.id);
          if (!found) return;
          const list = found.part.chapters;
          const idx = list.findIndex((c) => c.id === selection.id);
          const next = idx + (action === 'move-chapter-up' ? -1 : 1);
          if (next < 0 || next >= list.length) return;
          BS.Store.update((draft) => {
            const f = BS.findChapter(draft, selection.id);
            const [c] = f.part.chapters.splice(idx, 1);
            f.part.chapters.splice(next, 0, c);
          });
        } else if (action === 'delete-chapter' && selection.type === 'chapter') {
          const found = BS.findChapter(s, selection.id);
          if (!found) return;
          BS.confirm('Удалить главу?', '«' + found.chapter.title + '» и её текст будут удалены.').then((ok) => {
            if (!ok) return;
            BS.Store.update((draft) => {
              const f = BS.findChapter(draft, selection.id);
              f.part.chapters = f.part.chapters.filter((c) => c.id !== selection.id);
            });
            selection = { type: null, id: null };
          });
        }
      });
    });

    container.querySelectorAll('[data-part-field]').forEach((el) => {
      el.addEventListener('input', () => {
        const field = el.getAttribute('data-part-field');
        const val = el.value;
        BS.Store.update((draft) => {
          const part = draft.parts.find((p) => p.id === selection.id);
          if (part) part[field] = val;
        }, 'quiet');
        if (field === 'title') {
          const head = container.querySelector('[data-select-part="' + selection.id + '"]');
          if (head) head.textContent = val;
        }
      });
    });

    container.querySelectorAll('[data-ch-field]').forEach((el) => {
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
        const field = el.getAttribute('data-ch-field');
        const val = field === 'wordGoal' ? (Number(el.value) || 0) : el.value;
        BS.Store.update((draft) => {
          const found = BS.findChapter(draft, selection.id);
          if (found) found.chapter[field] = val;
        }, 'quiet');
        if (field === 'title') {
          const row = container.querySelector('[data-chapter-id="' + selection.id + '"] .chapter-info-title');
          if (row) row.textContent = val || 'Без названия';
        }
      });
    });

    const treeEl = container.querySelector('.structure-tree');
    BS.bindDragList(treeEl, '.chapter-row', (el) => el.getAttribute('data-chapter-id'), (dragId, targetId, position) => {
      BS.Store.update((draft) => {
        let dragged = null;
        for (const part of draft.parts) {
          const idx = part.chapters.findIndex((c) => c.id === dragId);
          if (idx >= 0) { dragged = part.chapters.splice(idx, 1)[0]; break; }
        }
        if (!dragged) return;
        for (const part of draft.parts) {
          const idx = part.chapters.findIndex((c) => c.id === targetId);
          if (idx >= 0) { part.chapters.splice(position === 'before' ? idx : idx + 1, 0, dragged); break; }
        }
      });
    });
    BS.bindDragList(treeEl, '.part-block', (el) => el.getAttribute('data-part-id'), (dragId, targetId, position) => {
      BS.Store.update((draft) => {
        const idx = draft.parts.findIndex((p) => p.id === dragId);
        if (idx < 0) return;
        const [part] = draft.parts.splice(idx, 1);
        const targetIdx = draft.parts.findIndex((p) => p.id === targetId);
        draft.parts.splice(targetIdx + (position === 'after' ? 1 : 0), 0, part);
      });
    });
  }

  BS.registerView({
    id: 'structure', label: 'Структура книги', icon: '🗂',
    mount(el) { container = el; },
    render,
    select(type, id) { selection = { type, id }; BS.navigate('structure'); }
  });
})(window.BS);
