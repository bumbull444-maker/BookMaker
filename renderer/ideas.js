(function (BS) {
  'use strict';

  let container = null;
  let statusFilter = 'Все';
  let query = '';
  let activeGroupId = 'all'; // 'all' | group id | 'ungrouped'
  let grouped = true;
  const STATUSES = ['Новая', 'В работе', 'Реализована'];

  function groups(state) {
    return state.ideaGroups || [];
  }

  function groupOf(state, idea) {
    return BS.byId(groups(state), idea.groupId) || null;
  }

  function matches(idea) {
    return (statusFilter === 'Все' || idea.status === statusFilter) &&
      (!query || (idea.title + ' ' + idea.body + ' ' + (idea.tags || []).join(' ')).toLowerCase().includes(query.toLowerCase()));
  }

  function ideaCard(idea, state) {
    return '<div class="card idea-card ' + (idea.status === 'Реализована' ? 'done' : '') + '" data-idea-card="' + BS.esc(idea.id) + '" draggable="true">' +
      '<div class="card-head"><h3 class="idea-title">' + BS.esc(idea.title) + '</h3>' +
        '<div class="card-actions">' +
          '<button class="btn btn-icon btn-ghost" data-edit="' + BS.esc(idea.id) + '" title="Редактировать">✎</button>' +
          '<button class="btn btn-icon btn-ghost" data-del="' + BS.esc(idea.id) + '" title="Удалить">✕</button>' +
        '</div>' +
      '</div>' +
      (idea.body ? '<div class="idea-body">' + BS.esc(idea.body) + '</div>' : '') +
      '<div class="row wrap gap-sm">' +
        '<select class="select" style="width:auto;padding:3px 7px;font-size:11px" data-status="' + BS.esc(idea.id) + '">' +
          BS.selectOptions(STATUSES, idea.status) + '</select>' +
        '<select class="select" style="width:auto;padding:3px 7px;font-size:11px" data-igroup="' + BS.esc(idea.id) + '">' +
          '<option value="">Без группы</option>' +
          BS.selectOptions(groups(state).map((g) => ({ value: g.id, label: g.title })), idea.groupId || '') +
        '</select>' +
        BS.tagChips(idea.tags) +
      '</div>' +
      '<div class="idea-convert">' +
        '<button class="btn btn-sm btn-ghost" data-convert="beat" data-id="' + BS.esc(idea.id) + '">→ Узел сюжета</button>' +
        '<button class="btn btn-sm btn-ghost" data-convert="char" data-id="' + BS.esc(idea.id) + '">→ Персонаж</button>' +
        '<button class="btn btn-sm btn-ghost" data-convert="lore" data-id="' + BS.esc(idea.id) + '">→ Лор</button>' +
      '</div>' +
    '</div>';
  }

  function groupSection(state, group, ideas) {
    return '<div class="idea-group-section" data-drop-group="' + BS.esc(group ? group.id : 'none') + '">' +
      '<div class="idea-group-head"><span class="color-dot" style="background:' + BS.esc(group ? group.color : '#6f7583') + '"></span>' +
        '<h3>' + BS.esc(group ? group.title : 'Без группы') + '</h3>' +
        '<span class="chip">' + ideas.length + '</span>' +
        '<button class="btn btn-icon btn-ghost" data-add-to-group="' + BS.esc(group ? group.id : '') + '" title="Записать идею в эту группу">＋</button>' +
      '</div>' +
      '<div class="ideas-grid">' + ideas.map((i) => ideaCard(i, state)).join('') + '</div>' +
    '</div>';
  }

  function render() {
    const state = BS.Store.state;
    const gs = groups(state);
    const allVisible = state.ideas.filter(matches);
    const inGroup = (idea) => activeGroupId === 'all' ||
      (activeGroupId === 'ungrouped' ? !idea.groupId : idea.groupId === activeGroupId);
    const visible = allVisible.filter(inGroup);

    let content = '';
    if (grouped && activeGroupId === 'all') {
      gs.forEach((g) => {
        const ideas = visible.filter((i) => i.groupId === g.id);
        if (ideas.length || statusFilter === 'Все' && !query) content += groupSection(state, g, ideas);
      });
      const loose = visible.filter((i) => !i.groupId || !BS.byId(gs, i.groupId));
      if (loose.length) content += groupSection(state, null, loose);
      if (!content) content = '<div class="empty-state"><div class="big">💡</div><div>Идей по этому фильтру нет</div></div>';
    } else {
      content = visible.length ? '<div class="ideas-grid">' + visible.map((i) => ideaCard(i, state)).join('') + '</div>' :
        '<div class="empty-state"><div class="big">💡</div><div>Идей пока нет — запишите первую выше</div></div>';
    }

    container.innerHTML =
      '<div class="section-header">' +
        '<div><h2>Блок идей</h2><div class="section-sub">' + state.ideas.length + ' записей · группируйте по смыслам и переносите в другие разделы</div></div>' +
        '<div class="header-actions">' +
          STATUSES.concat('Все').map((s) =>
            '<button class="tab-btn ' + (statusFilter === s ? 'active' : '') + '" data-filter="' + BS.esc(s) + '">' + BS.esc(s) + '</button>'
          ).join('') +
          '<button class="btn btn-sm ' + (grouped ? 'btn-primary' : '') + '" data-action="toggle-grouped" title="Включить/выключить группировку по папкам">▤ Группы</button>' +
        '</div>' +
      '</div>' +
      '<div class="split">' +
        '<aside class="side-panel">' +
          '<div class="side-head"><span>Группы идей</span>' +
            '<button class="btn btn-icon btn-ghost" data-action="manage-groups" title="Добавить, переименовать или удалить группы">⚙</button>' +
          '</div>' +
          '<div class="side-list">' +
            '<div class="group-side-item ' + (activeGroupId === 'all' ? 'active' : '') + '" data-group="all">' +
              '<span class="nav-icon">☰</span><span class="group-title">Все идеи</span><span class="side-item-meta">' + state.ideas.length + '</span></div>' +
            gs.map((g) =>
              '<div class="group-side-item ' + (activeGroupId === g.id ? 'active' : '') + '" data-group="' + BS.esc(g.id) + '">' +
                '<span class="color-dot" style="background:' + BS.esc(g.color) + '"></span>' +
                '<span class="group-title">' + BS.esc(g.title) + '</span>' +
                '<span class="side-item-meta">' + state.ideas.filter((i) => i.groupId === g.id).length + '</span></div>'
            ).join('') +
            '<div class="group-side-item ' + (activeGroupId === 'ungrouped' ? 'active' : '') + '" data-group="ungrouped">' +
              '<span class="nav-icon">○</span><span class="group-title">Без группы</span>' +
              '<span class="side-item-meta">' + state.ideas.filter((i) => !i.groupId).length + '</span></div>' +
          '</div>' +
          '<div class="side-head" style="border-top:1px solid var(--line-soft);border-bottom:0">' +
            '<button class="btn btn-sm btn-primary" style="width:100%" data-action="manage-groups">＋ Новая группа</button></div>' +
        '</aside>' +
        '<div class="ideas-wrap">' +
          '<div class="quick-capture">' +
            '<textarea id="quick-idea" class="textarea" placeholder="Быстрая идея: первая строка — заголовок, дальше — описание… (Ctrl+Enter)"></textarea>' +
            '<select id="quick-group" class="select" style="width:170px;align-self:flex-end">' +
              '<option value="">Без группы</option>' +
              BS.selectOptions(gs.map((g) => ({ value: g.id, label: g.title })),
                activeGroupId !== 'all' && activeGroupId !== 'ungrouped' ? activeGroupId : (gs[0] ? gs[0].id : '')) +
            '</select>' +
            '<button class="btn btn-primary" data-action="quick-add" style="align-self:flex-end">＋ Записать</button>' +
          '</div>' +
          '<div class="row-between" style="margin-bottom:14px">' +
            '<input id="idea-search" class="input" style="max-width:320px" placeholder="Поиск по идеям…" value="' + BS.esc(query) + '" />' +
            '<span class="hint">Показано: ' + visible.length + ' · перетаскивайте карточки между группами</span>' +
          '</div>' +
          content +
        '</div>' +
      '</div>';

    BS.on(container, '[data-group]', 'click', (e) => { activeGroupId = e.currentTarget.getAttribute('data-group'); render(); });
    BS.on(container, '[data-filter]', 'click', (e) => { statusFilter = e.currentTarget.getAttribute('data-filter'); render(); });
    BS.on(container, '[data-action="toggle-grouped"]', 'click', () => { grouped = !grouped; render(); });
    BS.on(container, '[data-action="manage-groups"]', 'click', openGroupModal);
    BS.on(container, '[data-action="quick-add"]', 'click', quickAdd);

    const quick = container.querySelector('#quick-idea');
    quick.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); quickAdd(); }
    });
    const search = container.querySelector('#idea-search');
    search.addEventListener('input', () => {
      query = search.value;
      render();
      const el = container.querySelector('#idea-search');
      if (el) { el.focus(); el.setSelectionRange(query.length, query.length); }
    });

    BS.on(container, '[data-add-to-group]', 'click', (e) => {
      const gid = e.currentTarget.getAttribute('data-add-to-group') || null;
      activeGroupId = gid || 'ungrouped';
      const sel = container.querySelector('#quick-group');
      if (sel) sel.value = gid || '';
      container.querySelector('#quick-idea').focus();
    });

    BS.on(container, '[data-status]', 'change', (e) => {
      const id = e.currentTarget.getAttribute('data-status');
      const val = e.currentTarget.value;
      BS.Store.update((s) => {
        const idea = BS.byId(s.ideas, id);
        if (idea) idea.status = val;
      }, 'quiet');
      const card = container.querySelector('[data-idea-card="' + id + '"]');
      if (card) card.classList.toggle('done', val === 'Реализована');
    });

    BS.on(container, '[data-igroup]', 'change', (e) => {
      const id = e.currentTarget.getAttribute('data-igroup');
      const val = e.currentTarget.value || null;
      BS.Store.update((s) => {
        const idea = BS.byId(s.ideas, id);
        if (idea) idea.groupId = val;
      });
    });

    BS.on(container, '[data-edit]', 'click', (e) => openEdit(e.currentTarget.getAttribute('data-edit')));
    BS.on(container, '[data-del]', 'click', (e) => {
      const id = e.currentTarget.getAttribute('data-del');
      const idea = BS.byId(BS.Store.state.ideas, id);
      BS.confirm('Удалить идею?', '«' + (idea ? idea.title : '') + '» будет удалена.').then((ok) => {
        if (!ok) return;
        BS.Store.update((s) => { s.ideas = s.ideas.filter((x) => x.id !== id); });
        BS.toast('Идея удалена');
      });
    });
    BS.on(container, '[data-convert]', 'click', (e) => {
      convert(e.currentTarget.getAttribute('data-convert'), e.currentTarget.getAttribute('data-id'));
    });

    bindIdeaDrag();
  }

  function bindIdeaDrag() {
    let draggingId = null;
    container.querySelectorAll('[data-idea-card]').forEach((card) => {
      card.addEventListener('dragstart', (e) => {
        draggingId = card.getAttribute('data-idea-card');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', draggingId);
        card.style.opacity = '0.45';
      });
      card.addEventListener('dragend', () => {
        draggingId = null;
        card.style.opacity = '';
        container.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      });
    });
    container.querySelectorAll('[data-drop-group]').forEach((section) => {
      section.addEventListener('dragover', (e) => { if (draggingId) { e.preventDefault(); section.classList.add('drag-over'); } });
      section.addEventListener('dragleave', () => section.classList.remove('drag-over'));
      section.addEventListener('drop', (e) => {
        e.preventDefault();
        section.classList.remove('drag-over');
        const id = draggingId || e.dataTransfer.getData('text/plain');
        const gid = section.getAttribute('data-drop-group');
        if (!id) return;
        BS.Store.update((s) => {
          const idea = BS.byId(s.ideas, id);
          if (idea) idea.groupId = gid === 'none' ? null : gid;
        });
      });
    });
  }

  function quickAdd() {
    const el = container.querySelector('#quick-idea');
    const raw = (el.value || '').trim();
    if (!raw) { el.focus(); return; }
    const parts = raw.split('\n');
    const title = parts.shift().trim();
    const body = parts.join('\n').trim();
    const gid = container.querySelector('#quick-group').value || null;
    BS.Store.update((s) => {
      s.ideas.unshift({ id: BS.uid('idea'), title, body, tags: [], status: 'Новая', createdAt: BS.now(), groupId: gid });
    });
    BS.toast('Идея записана');
  }

  function openEdit(id) {
    const idea = BS.byId(BS.Store.state.ideas, id);
    if (!idea) return;
    BS.modal({
      title: 'Редактировать идею',
      body: '<div class="field"><label class="field-label">Заголовок</label><input id="idea-title" class="input" value="' + BS.esc(idea.title) + '" /></div>' +
        '<div class="field"><label class="field-label">Описание</label><textarea id="idea-body" class="textarea" style="min-height:140px">' + BS.esc(idea.body) + '</textarea></div>' +
        '<div class="field-row">' +
          '<div class="field"><label class="field-label">Статус</label><select id="idea-status" class="select">' + BS.selectOptions(STATUSES, idea.status) + '</select></div>' +
          '<div class="field"><label class="field-label">Группа</label><select id="idea-group" class="select">' +
            '<option value="">Без группы</option>' +
            BS.selectOptions(groups(BS.Store.state).map((g) => ({ value: g.id, label: g.title })), idea.groupId || '') +
          '</select></div>' +
        '</div>' +
        '<div class="field"><label class="field-label">Теги (через запятую)</label><input id="idea-tags" class="input" value="' + BS.esc((idea.tags || []).join(', ')) + '" /></div>',
      footer: '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Сохранить</button>',
      onMount(modal, close) {
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          BS.Store.update((s) => {
            const item = BS.byId(s.ideas, id);
            if (!item) return;
            item.title = modal.querySelector('#idea-title').value.trim() || 'Без названия';
            item.body = modal.querySelector('#idea-body').value.trim();
            item.status = modal.querySelector('#idea-status').value;
            item.groupId = modal.querySelector('#idea-group').value || null;
            item.tags = BS.parseTags(modal.querySelector('#idea-tags').value);
          });
          close();
        });
      }
    });
  }

  function openGroupModal() {
    const gs = groups(BS.Store.state).map((g) => Object.assign({}, g));
    BS.modal({
      title: 'Группы идей',
      body: '<div id="group-list">' + gs.map((g, i) =>
        '<div class="manage-row" data-grow="' + i + '">' +
          '<input type="color" class="input" style="width:42px;height:32px;padding:2px" data-gcolor="' + i + '" value="' + BS.esc(g.color) + '" />' +
          '<input class="input" data-gname="' + i + '" value="' + BS.esc(g.title) + '" />' +
          '<button class="btn btn-sm btn-danger" data-gdel="' + i + '">✕</button>' +
        '</div>'
      ).join('') + '</div>' +
        '<div class="row gap-sm mt-md"><input type="color" id="new-gcolor" class="input" style="width:42px;height:32px;padding:2px" value="#7dbb94" />' +
        '<input id="new-gname" class="input" placeholder="Новая группа, например: Идеи мира…" />' +
        '<button class="btn btn-primary" data-add-group>＋</button></div>' +
        '<div class="hint mt-sm">Идеи из удалённой группы останутся в «Без группы».</div>',
      footer: '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Сохранить</button>',
      onMount(modal, close) {
        const listEl = modal.querySelector('#group-list');
        const reindex = () => {
          Array.from(listEl.querySelectorAll('[data-grow]')).forEach((row, i) => {
            row.setAttribute('data-grow', i);
            row.querySelector('[data-gcolor]').setAttribute('data-gcolor', i);
            row.querySelector('[data-gname]').setAttribute('data-gname', i);
            row.querySelector('[data-gdel]').setAttribute('data-gdel', i);
          });
        };
        modal.querySelector('[data-add-group]').addEventListener('click', () => {
          const name = modal.querySelector('#new-gname').value.trim();
          if (!name) return;
          const i = listEl.querySelectorAll('[data-grow]').length;
          const row = document.createElement('div');
          row.className = 'manage-row';
          row.setAttribute('data-grow', i);
          row.innerHTML = '<input type="color" class="input" style="width:42px;height:32px;padding:2px" data-gcolor="' + i + '" value="' + BS.esc(modal.querySelector('#new-gcolor').value) + '" />' +
            '<input class="input" data-gname="' + i + '" value="' + BS.esc(name) + '" />' +
            '<button class="btn btn-sm btn-danger" data-gdel="' + i + '">✕</button>';
          listEl.appendChild(row);
          modal.querySelector('#new-gname').value = '';
        });
        modal.querySelector('#new-gname').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') modal.querySelector('[data-add-group]').click();
        });
        listEl.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-gdel]');
          if (btn) { btn.closest('.manage-row').remove(); reindex(); }
        });
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          const next = Array.from(listEl.querySelectorAll('[data-grow]')).map((row, i) => ({
            id: gs[i] ? gs[i].id : BS.uid('grp'),
            title: row.querySelector('[data-gname]').value.trim() || 'Группа',
            color: row.querySelector('[data-gcolor]').value
          }));
          const valid = new Set(next.map((g) => g.id));
          BS.Store.update((s) => {
            s.ideaGroups = next;
            s.ideas.forEach((idea) => { if (idea.groupId && !valid.has(idea.groupId)) idea.groupId = null; });
          });
          if (activeGroupId !== 'all' && activeGroupId !== 'ungrouped' && !valid.has(activeGroupId)) activeGroupId = 'all';
          close();
          BS.toast('Группы обновлены');
        });
      }
    });
  }

  function convert(kind, id) {
    const idea = BS.byId(BS.Store.state.ideas, id);
    if (!idea) return;
    if (kind === 'beat') {
      BS.Store.update((s) => {
        s.beats.push({
          id: BS.uid('beat'), actId: (s.acts[1] || s.acts[0]).id,
          title: idea.title, type: 'Подсказка', description: idea.body,
          tension: 5, chapterId: '', characterIds: []
        });
        idea.status = 'Реализована';
      });
      BS.toast('Создан сюжетный узел');
      BS.views.narrative.setMode('board');
      BS.navigate('narrative');
    } else if (kind === 'char') {
      let charId = null;
      BS.Store.update((s) => {
        charId = BS.uid('char');
        s.characters.push({
          id: charId, name: idea.title, role: 'Из идеи', age: '', appearance: '', personality: '',
          motivation: idea.body, arc: '', notes: '', color: BS.CHARACTER_COLORS[s.characters.length % BS.CHARACTER_COLORS.length],
          tags: (idea.tags || []).slice(), x: 200 + (s.characters.length % 4) * 120, y: 180
        });
        idea.status = 'Реализована';
      });
      BS.toast('Создан персонаж');
      BS.views.characters.select(charId, 'detail');
    } else if (kind === 'lore') {
      let loreId = null;
      BS.Store.update((s) => {
        loreId = BS.uid('lore');
        s.lore.push({
          id: loreId, title: idea.title, category: 'Другое', summary: idea.body.slice(0, 160),
          body: idea.body, tags: (idea.tags || []).slice(), linkedCharacters: [], linkedLore: [],
          isEvent: false, date: '', x: 60 + (s.lore.length % 3) * 240, y: 340
        });
        idea.status = 'Реализована';
      });
      BS.toast('Создана статья лора');
      BS.views.lore.select(loreId);
    }
  }

  BS.registerView({
    id: 'ideas', label: 'Идеи', icon: '💡',
    mount(el) { container = el; },
    render
  });
})(window.BS);
