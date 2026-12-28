(function (BS) {
  'use strict';

  let container = null;
  let mode = 'detail'; // detail | graph
  let query = '';

  function selectChar(state) {
    const id = state.settings.activeCharacterId;
    return BS.byId(state.characters, id) || state.characters[0] || null;
  }

  function charRelationships(state, charId) {
    return (state.relationships || []).filter((r) => r.from === charId || r.to === charId);
  }

  function allRelationTypes(state) {
    return Array.from(new Set(BS.relationTypes(state).concat((state.relationships || []).map((r) => r.type).filter(Boolean))));
  }

  function edgeMarkup(r, a, b, active) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist, uy = dy / dist;
    const x1 = a.x + ux * 30, y1 = a.y + uy * 30;
    const x2 = b.x - ux * 32, y2 = b.y - uy * 32;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const stroke = active ? '#d8a25e' : '#4b5366';
    return '<g class="graph-edge" data-rel-edge="' + BS.esc(r.id) + '" data-rel-hit="' + BS.esc(r.id) + '">' +
      '<line class="edge-hit" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="transparent" stroke-width="18" />' +
      '<line class="edge-line" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" ' +
        'stroke="' + stroke + '" stroke-width="' + (active ? 2.2 : 1.6) + '" marker-end="url(#arrow)" />' +
      '<rect class="edge-label-bg" x="' + (mx - 42) + '" y="' + (my - 20) + '" width="84" height="17" rx="8" />' +
      '<text class="graph-edge-label" x="' + mx + '" y="' + (my - 8) + '" text-anchor="middle">' + BS.esc(r.type) + '</text>' +
      '<title>Нажмите, чтобы изменить связь: ' + BS.esc(r.type) + '</title>' +
    '</g>';
  }

  function renderGraph(state) {
    const chars = state.characters;
    const rect = container.getBoundingClientRect();
    const W = Math.max(600, Math.round(rect.width - 255 || 800));
    const H = Math.max(400, Math.round(rect.height - 52 || 600));
    const pos = new Map();
    chars.forEach((c, i) => {
      let x = Number(c.x), y = Number(c.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        const angle = (i / Math.max(1, chars.length)) * Math.PI * 2;
        x = W / 2 + Math.cos(angle) * Math.min(W, H) * 0.3;
        y = H / 2 + Math.sin(angle) * Math.min(W, H) * 0.3;
      }
      pos.set(c.id, { x, y });
    });

    let edges = '';
    (state.relationships || []).forEach((r) => {
      const a = pos.get(r.from), b = pos.get(r.to);
      if (!a || !b) return;
      const active = r.from === state.settings.activeCharacterId || r.to === state.settings.activeCharacterId;
      edges += edgeMarkup(r, a, b, active);
    });

    let nodes = '';
    chars.forEach((c) => {
      const p = pos.get(c.id);
      const selected = state.settings.activeCharacterId === c.id;
      nodes += '<g class="graph-node" data-node="' + BS.esc(c.id) + '" transform="translate(' + p.x + ',' + p.y + ')">' +
        (selected ? '<circle r="34" fill="none" stroke="#d8a25e" stroke-width="2" stroke-dasharray="4 3" />' : '') +
        '<circle r="26" fill="' + BS.esc(c.color || '#d8a25e') + '" />' +
        '<text y="5" text-anchor="middle" style="fill:#17140f;font-size:12px">' + BS.esc(BS.initials(c.name)) + '</text>' +
        '<text y="46" text-anchor="middle">' + BS.esc(c.name) + '</text>' +
        '</g>';
    });

    return '<div class="graph-wrap" id="graph-wrap">' +
      '<svg class="graph-svg" id="graph-svg" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M 0 0 L 10 5 L 0 10 z" fill="#5d667c" /></marker></defs>' +
        '<g id="graph-edges">' + edges + '</g>' +
        '<g id="graph-nodes">' + nodes + '</g>' +
      '</svg>' +
      '<div class="graph-toolbar">' +
        '<button class="btn btn-sm" data-action="auto-layout">Авторасположение</button>' +
        '<button class="btn btn-sm" data-action="manage-types">⚙ Типы связей</button>' +
        '<button class="btn btn-sm" data-action="add-rel">＋ Связь</button>' +
        '<button class="btn btn-sm btn-primary" data-action="add-char">＋ Персонаж</button>' +
      '</div>' +
      '<div class="graph-help">Перетаскивайте персонажей · клик по линии или подписи редактирует связь · двойной клик по персонажу открывает досье</div>' +
    '</div>';
  }

  function renderDetail(state) {
    const c = selectChar(state);
    if (!c) return '<div class="empty-state"><div class="big">👤</div><div>Создайте первого персонажа</div>' +
      '<button class="btn btn-primary" data-action="add-char">＋ Персонаж</button></div>';

    const rels = charRelationships(state, c.id);
    const linkedLore = (state.lore || []).filter((l) => (l.linkedCharacters || []).includes(c.id));
    const mentions = BS.allChapters(state).filter((x) => (x.chapter.pov || '').toLowerCase().includes(c.name.split(' ')[0].toLowerCase()));

    return '<div class="char-detail">' +
      '<div class="char-detail-grid">' +
        '<div>' +
          '<div class="char-header">' + BS.avatarHtml(c) +
            '<div><h2>' + BS.esc(c.name || 'Без имени') + '</h2>' +
            '<div class="sub">' + BS.esc(c.role || 'Роль не указана') + ' · ' + BS.esc(c.age || 'возраст не указан') + '</div></div>' +
            '<button class="btn btn-sm btn-danger" style="margin-left:auto" data-action="delete-char">Удалить</button>' +
          '</div>' +
          '<div class="field-row">' +
            '<div class="field"><label class="field-label">Имя</label><input class="input" data-cf="name" value="' + BS.esc(c.name) + '" /></div>' +
            '<div class="field"><label class="field-label">Роль в истории</label><input class="input" data-cf="role" value="' + BS.esc(c.role) + '" /></div>' +
          '</div>' +
          '<div class="field-row">' +
            '<div class="field"><label class="field-label">Возраст</label><input class="input" data-cf="age" value="' + BS.esc(c.age) + '" /></div>' +
            '<div class="field"><label class="field-label">Цвет карточки</label><input type="color" class="input" style="height:36px;padding:3px" data-cf="color" value="' + BS.esc(c.color || '#d8a25e') + '" /></div>' +
          '</div>' +
          '<div class="field"><label class="field-label">Внешность</label><textarea class="textarea" data-cf="appearance">' + BS.esc(c.appearance) + '</textarea></div>' +
          '<div class="field"><label class="field-label">Характер</label><textarea class="textarea" data-cf="personality">' + BS.esc(c.personality) + '</textarea></div>' +
          '<div class="field"><label class="field-label">Мотивация и цель</label><textarea class="textarea" data-cf="motivation">' + BS.esc(c.motivation) + '</textarea></div>' +
          '<div class="field"><label class="field-label">Арка персонажа</label><textarea class="textarea" data-cf="arc">' + BS.esc(c.arc) + '</textarea></div>' +
          '<div class="field"><label class="field-label">Заметки</label><textarea class="textarea" data-cf="notes">' + BS.esc(c.notes) + '</textarea></div>' +
          '<div class="field"><label class="field-label">Теги (через запятую)</label><input class="input" data-cf="tags" value="' + BS.esc((c.tags || []).join(', ')) + '" /></div>' +
        '</div>' +
        '<div>' +
          '<div class="row-between" style="margin-bottom:10px"><h3 style="margin:0;font-size:14px">Связи (' + rels.length + ')</h3>' +
            '<div class="row gap-sm"><button class="btn btn-sm btn-ghost" data-action="manage-types" title="Настроить список типов связей">⚙ Типы</button>' +
            '<button class="btn btn-sm btn-primary" data-action="add-rel">＋ Связь</button></div></div>' +
          (rels.length ? rels.map((r) => {
            const other = BS.byId(state.characters, r.from === c.id ? r.to : r.from);
            return '<div class="rel-item" data-rel="' + BS.esc(r.id) + '">' +
              '<div style="flex:1;min-width:0"><div class="row gap-sm"><b>' + BS.esc(other ? other.name : '—') + '</b>' +
                '<span class="rel-badge">' + BS.esc(r.type) + '</span></div>' +
                '<div class="card-text" style="margin-top:3px">' + BS.esc(r.description || 'Без описания') + '</div></div>' +
              '<button class="btn btn-icon btn-ghost" data-edit-rel="' + BS.esc(r.id) + '" title="Изменить связь">✎</button>' +
              '<button class="btn btn-icon btn-ghost" data-del-rel="' + BS.esc(r.id) + '" title="Удалить связь">✕</button>' +
            '</div>';
          }).join('') : '<div class="hint">Связей пока нет. Добавьте союзников, врагов или родственников.</div>') +

          '<div class="divider"></div>' +
          '<h3 style="margin:0 0 8px;font-size:14px">Упоминания в лоре</h3>' +
          (linkedLore.length ? linkedLore.map((l) =>
            '<div class="rel-item"><span class="chip chip-purple">' + BS.esc(l.category) + '</span><span>' + BS.esc(l.title) + '</span></div>'
          ).join('') : '<div class="hint">Персонаж ещё не привязан к статьям лора.</div>') +

          '<div class="divider"></div>' +
          '<h3 style="margin:0 0 8px;font-size:14px">Главы от лица персонажа</h3>' +
          (mentions.length ? mentions.map((m) =>
            '<div class="rel-item"><span class="chip chip-blue">POV</span><span>' + BS.esc(m.chapter.title) + '</span></div>'
          ).join('') : '<div class="hint">Нет глав с этой точкой зрения.</div>') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function render() {
    const state = BS.Store.state;
    const selected = selectChar(state);
    const visible = state.characters.filter((c) => !query ||
      (c.name + ' ' + c.role + ' ' + (c.tags || []).join(' ')).toLowerCase().includes(query.toLowerCase()));

    container.innerHTML =
      '<div class="section-header">' +
        '<div><h2>Персонажи и связи</h2><div class="section-sub">' + state.characters.length + ' персонажей · ' + (state.relationships || []).length + ' связей · ' + BS.relationTypes(state).length + ' типов</div></div>' +
        '<div class="header-actions">' +
          '<button class="tab-btn ' + (mode === 'detail' ? 'active' : '') + '" data-mode="detail">Досье</button>' +
          '<button class="tab-btn ' + (mode === 'graph' ? 'active' : '') + '" data-mode="graph">Карта связей</button>' +
          '<button class="btn btn-sm btn-ghost" data-action="manage-types" title="Редактировать список типов связей">⚙ Типы связей</button>' +
          '<button class="btn btn-primary" data-action="add-char">＋ Персонаж</button>' +
        '</div>' +
      '</div>' +
      '<div class="char-layout">' +
        '<aside class="char-list">' +
          '<div class="side-head" style="display:block">' +
            '<input id="char-search" class="input" style="padding:6px 9px;font-size:12px" placeholder="Поиск персонажа…" value="' + BS.esc(query) + '" />' +
          '</div>' +
          '<div class="char-list-scroll">' +
            (visible.length ? visible.map((c) =>
              '<div class="char-list-item ' + (selected && selected.id === c.id ? 'active' : '') + '" data-char="' + BS.esc(c.id) + '">' +
                BS.avatarHtml(c) +
                '<div class="char-main"><div class="char-name">' + BS.esc(c.name || 'Без имени') + '</div>' +
                '<div class="char-role">' + BS.esc(c.role || '—') + '</div></div>' +
              '</div>'
            ).join('') : '<div class="hint" style="padding:12px">Никого не найдено</div>') +
          '</div>' +
        '</aside>' +
        (mode === 'graph' ? renderGraph(state) : renderDetail(state)) +
      '</div>';

    const search = container.querySelector('#char-search');
    search.addEventListener('input', () => { query = search.value; render(); const s = container.querySelector('#char-search'); s.focus(); s.setSelectionRange(query.length, query.length); });

    BS.on(container, '[data-char]', 'click', (e) => {
      const id = e.currentTarget.getAttribute('data-char');
      BS.Store.update((s) => { s.settings.activeCharacterId = id; }, 'quiet');
      render();
    });
    BS.on(container, '[data-mode]', 'click', (e) => { mode = e.currentTarget.getAttribute('data-mode'); render(); });

    container.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-action');
        if (action === 'add-char') addCharacter();
        else if (action === 'add-rel') openRelationModal();
        else if (action === 'delete-char') deleteCharacter();
        else if (action === 'auto-layout') autoLayout();
        else if (action === 'manage-types') openTypeModal();
      });
    });

    BS.on(container, '[data-del-rel]', 'click', (e) => {
      const id = e.currentTarget.getAttribute('data-del-rel');
      BS.Store.update((s) => { s.relationships = s.relationships.filter((r) => r.id !== id); });
      BS.toast('Связь удалена');
    });
    BS.on(container, '[data-edit-rel]', 'click', (e) => {
      openRelationModal(e.currentTarget.getAttribute('data-edit-rel'));
    });

    container.querySelectorAll('[data-cf]').forEach((el) => {
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
        const field = el.getAttribute('data-cf');
        const val = field === 'tags' ? BS.parseTags(el.value) : el.value;
        BS.Store.update((s) => {
          const c = BS.byId(s.characters, selected.id);
          if (c) c[field] = val;
        }, 'quiet');
        if (field === 'name' || field === 'color') {
          const item = container.querySelector('[data-char="' + selected.id + '"]');
          if (item) {
            const av = item.querySelector('.avatar');
            if (av) {
              av.style.background = BS.Store.state.settings && selected.color ? selected.color : av.style.background;
              av.textContent = BS.initials(el.value);
            }
            const nm = item.querySelector('.char-name');
            if (nm) nm.textContent = el.value || 'Без имени';
          }
          if (field === 'color') {
            const headAv = container.querySelector('.char-header .avatar');
            if (headAv) headAv.style.background = el.value;
          }
        }
      });
    });

    if (mode === 'graph') bindGraph(state);
  }

  function bindGraph(state) {
    const svg = container.querySelector('#graph-svg');
    if (!svg) return;
    const edgesLayer = container.querySelector('#graph-edges');
    // Делегирование переживает перерисовку линий при перетаскивании
    edgesLayer.addEventListener('click', (e) => {
      const hit = e.target.closest('[data-rel-edge]');
      if (hit) openRelationModal(hit.getAttribute('data-rel-edge'));
    });

    const toSvg = (e) => {
      const rect = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      return { x: (e.clientX - rect.left) * vb.width / rect.width, y: (e.clientY - rect.top) * vb.height / rect.height };
    };

    svg.querySelectorAll('[data-node]').forEach((g) => {
      g.addEventListener('pointerdown', (e) => {
        const dragId = g.getAttribute('data-node');
        g.setPointerCapture(e.pointerId);
        BS.Store.update((s) => { s.settings.activeCharacterId = dragId; }, 'quiet');
        const offset = toSvg(e);
        const node = BS.byId(BS.Store.state.characters, dragId);
        const shift = node ? { dx: Number(node.x || 0) - offset.x, dy: Number(node.y || 0) - offset.y } : { dx: 0, dy: 0 };
        let moved = false;

        const onMove = (ev) => {
          const p = toSvg(ev);
          const nx = Math.max(35, p.x + shift.dx), ny = Math.max(35, p.y + shift.dy);
          moved = true;
          g.setAttribute('transform', 'translate(' + nx + ',' + ny + ')');
          BS.Store.state.characters.forEach((c) => {
            if (c.id === dragId) { c.x = Math.round(nx); c.y = Math.round(ny); }
          });
          redrawEdges(BS.Store.state);
        };
        const onUp = () => {
          g.removeEventListener('pointermove', onMove);
          g.removeEventListener('pointerup', onUp);
          if (moved) BS.Store.scheduleSave();
          else {
            BS.Store.update((s) => { s.settings.activeCharacterId = dragId; }, 'quiet');
            render();
          }
        };
        g.addEventListener('pointermove', onMove);
        g.addEventListener('pointerup', onUp);
      });
      g.addEventListener('dblclick', () => {
        mode = 'detail';
        render();
      });
    });
  }

  function redrawEdges(state) {
    const edges = container.querySelector('#graph-edges');
    if (!edges) return;
    const pos = new Map(state.characters.map((c) => [c.id, { x: Number(c.x) || 0, y: Number(c.y) || 0 }]));
    edges.innerHTML = (state.relationships || []).map((r) => {
      const a = pos.get(r.from), b = pos.get(r.to);
      if (!a || !b) return '';
      const active = r.from === state.settings.activeCharacterId || r.to === state.settings.activeCharacterId;
      return edgeMarkup(r, a, b, active);
    }).join('');
  }

  function autoLayout() {
    const state = BS.Store.state;
    const rect = container.querySelector('#graph-wrap').getBoundingClientRect();
    const cx = (rect.width || 800) / 2, cy = (rect.height || 600) / 2;
    const radius = Math.min(cx, cy) * 0.62;
    BS.Store.update((s) => {
      s.characters.forEach((c, i) => {
        const angle = -Math.PI / 2 + (i / Math.max(1, s.characters.length)) * Math.PI * 2;
        c.x = Math.round(cx + Math.cos(angle) * radius);
        c.y = Math.round(cy + Math.sin(angle) * radius);
      });
    });
    render();
    BS.toast('Расположение обновлено');
  }

  function addCharacter() {
    const id = BS.uid('char');
    BS.Store.update((s) => {
      s.characters.push({
        id, name: 'Новый персонаж', role: '', age: '', appearance: '', personality: '',
        motivation: '', arc: '', notes: '', color: BS.CHARACTER_COLORS[s.characters.length % BS.CHARACTER_COLORS.length],
        tags: [], x: 220 + (s.characters.length % 4) * 140, y: 180 + Math.floor(s.characters.length / 4) * 140
      });
      s.settings.activeCharacterId = id;
    });
    mode = 'detail';
    render();
    const input = container.querySelector('[data-cf="name"]');
    if (input) { input.focus(); input.select(); }
  }

  function deleteCharacter() {
    const c = selectChar(BS.Store.state);
    if (!c) return;
    BS.confirm('Удалить персонажа?', '«' + c.name + '», его связи и упоминания будут удалены.').then((ok) => {
      if (!ok) return;
      BS.Store.update((s) => {
        s.characters = s.characters.filter((x) => x.id !== c.id);
        s.relationships = s.relationships.filter((r) => r.from !== c.id && r.to !== c.id);
        s.lore.forEach((l) => { l.linkedCharacters = (l.linkedCharacters || []).filter((id) => id !== c.id); });
        s.beats.forEach((b) => { b.characterIds = (b.characterIds || []).filter((id) => id !== c.id); });
        s.settings.activeCharacterId = s.characters[0] ? s.characters[0].id : null;
      });
      BS.toast('Персонаж удалён');
    });
  }

  function openRelationModal(id) {
    const state = BS.Store.state;
    const rel = id ? BS.byId(state.relationships, id) : null;
    if (state.characters.length < 2) { BS.toast('Для связи нужно минимум два персонажа'); return; }
    const current = selectChar(state);
    const from = rel ? rel.from : current.id;
    const others = state.characters.filter((c) => c.id !== from);
    const types = allRelationTypes(state);

    BS.modal({
      title: rel ? 'Изменить связь' : 'Новая связь',
      body: '<div class="field"><label class="field-label">От персонажа</label><select id="rel-from" class="select">' +
          BS.selectOptions(state.characters.map((c) => ({ value: c.id, label: c.name })), from) + '</select></div>' +
        '<div class="field"><label class="field-label">К персонажу</label><select id="rel-to" class="select">' +
          BS.selectOptions(others.map((c) => ({ value: c.id, label: c.name })), rel && rel.to !== from ? rel.to : others[0].id) + '</select></div>' +
        '<div class="field"><label class="field-label">Вид связи (можно выбрать или написать свой)</label>' +
          '<input id="rel-type" class="input" list="rel-type-list" value="' + BS.esc(rel ? rel.type : types[0]) + '" placeholder="Например: Кровный долг" autocomplete="off" />' +
          '<datalist id="rel-type-list">' + types.map((t) => '<option value="' + BS.esc(t) + '"></option>').join('') + '</datalist>' +
          '<div class="hint mt-sm">Быстрый выбор: <span class="rel-presets">' + types.map((t) =>
            '<button type="button" class="chip-btn" data-preset="' + BS.esc(t) + '">' + BS.esc(t) + '</button>').join('') + '</span></div></div>' +
        '<div class="field"><label class="field-label">Описание</label><textarea id="rel-desc" class="textarea" placeholder="Как они связаны, что между ними происходит">' + BS.esc(rel ? rel.description : '') + '</textarea></div>',
      footer: (rel ? '<button class="btn btn-danger" data-del style="margin-right:auto">Удалить связь</button>' : '') +
        '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>' + (rel ? 'Сохранить' : 'Создать связь') + '</button>',
      onMount(modal, close) {
        const fromSel = modal.querySelector('#rel-from');
        const toSel = modal.querySelector('#rel-to');
        const typeInput = modal.querySelector('#rel-type');
        const refreshTo = () => {
          const list = BS.Store.state.characters.filter((c) => c.id !== fromSel.value);
          toSel.innerHTML = BS.selectOptions(list.map((c) => ({ value: c.id, label: c.name })), list[0] ? list[0].id : '');
        };
        fromSel.addEventListener('change', refreshTo);
        modal.querySelectorAll('[data-preset]').forEach((btn) => {
          btn.addEventListener('click', () => { typeInput.value = btn.getAttribute('data-preset'); typeInput.focus(); });
        });
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          const a = fromSel.value, b = toSel.value;
          const type = typeInput.value.trim() || 'Нейтральные';
          if (!a || !b || a === b) { BS.toast('Выберите двух разных персонажей'); return; }
          BS.Store.update((s) => {
            if (!BS.relationTypes(s).includes(type)) s.relationTypes.push(type);
            if (rel) {
              Object.assign(rel, { from: a, to: b, type, description: modal.querySelector('#rel-desc').value.trim() });
            } else {
              s.relationships.push({ id: BS.uid('rel'), from: a, to: b, type, description: modal.querySelector('#rel-desc').value.trim(), strength: 3 });
            }
          });
          close();
          BS.toast(rel ? 'Связь обновлена' : 'Связь добавлена');
        });
        if (rel) {
          modal.querySelector('[data-del]').addEventListener('click', () => {
            close();
            BS.Store.update((s) => { s.relationships = s.relationships.filter((r) => r.id !== rel.id); });
            BS.toast('Связь удалена');
          });
        }
      }
    });
  }

  function openTypeModal() {
    const list = BS.relationTypes(BS.Store.state).slice();
    BS.modal({
      title: 'Виды связей между персонажами',
      body: '<div id="rel-type-list-box">' + list.map((t, i) =>
        '<div class="manage-row" data-rt-row="' + i + '">' +
          '<input class="input" data-rt-name="' + i + '" value="' + BS.esc(t) + '" />' +
          '<button class="btn btn-sm btn-danger" data-rt-del="' + i + '">✕</button>' +
        '</div>').join('') + '</div>' +
        '<div class="row gap-sm mt-md"><input id="new-rel-type" class="input" placeholder="Свой вид связи, например: Тайный долг…" />' +
        '<button class="btn btn-primary" data-add-rt>＋ Добавить</button></div>' +
        '<div class="hint mt-sm">Эти названия доступны при создании и редактировании связей на карте. Удаление из списка не стирает уже созданные связи.</div>',
      footer: '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Сохранить</button>',
      onMount(modal, close) {
        const box = modal.querySelector('#rel-type-list-box');
        const add = () => {
          const input = modal.querySelector('#new-rel-type');
          const val = input.value.trim();
          if (!val) return;
          if (list.includes(val)) { BS.toast('Такой вид уже есть'); return; }
          const i = box.querySelectorAll('[data-rt-row]').length;
          const row = document.createElement('div');
          row.className = 'manage-row';
          row.innerHTML = '<input class="input" data-rt-name="' + i + '" value="' + BS.esc(val) + '" />' +
            '<button class="btn btn-sm btn-danger" data-rt-del="' + i + '">✕</button>';
          box.appendChild(row);
          input.value = '';
          input.focus();
        };
        modal.querySelector('[data-add-rt]').addEventListener('click', add);
        modal.querySelector('#new-rel-type').addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
        box.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-rt-del]');
          if (btn) btn.closest('.manage-row').remove();
        });
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          const next = Array.from(new Set(Array.from(box.querySelectorAll('[data-rt-name]'))
            .map((el) => el.value.trim()).filter(Boolean)));
          if (!next.length) { BS.toast('Нужен хотя бы один вид связи'); return; }
          BS.Store.update((s) => { s.relationTypes = next; });
          close();
          render();
          BS.toast('Виды связей обновлены');
        });
      }
    });
  }

  BS.registerView({
    id: 'characters', label: 'Персонажи', icon: '👥',
    mount(el) { container = el; },
    render,
    select(id, nextMode) { if (nextMode) mode = nextMode; BS.Store.update((s) => { s.settings.activeCharacterId = id; }, 'quiet'); BS.navigate('characters'); }
  });
})(window.BS);
