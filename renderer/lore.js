(function (BS) {
  'use strict';

  let container = null;
  let category = 'Все';
  let query = '';
  let mode = 'detail'; // detail | map
  let eventsOnly = false;

  function selectedLore(state) {
    return BS.byId(state.lore, state.settings.activeLoreId) || state.lore[0] || null;
  }

  function categories(state) {
    return state.loreCategories || BS.LORE_CATEGORIES.slice();
  }

  function renderTabs(state) {
    return ['Все'].concat(categories(state)).map((c) =>
      '<button class="tab-btn ' + (category === c ? 'active' : '') + '" data-cat="' + BS.esc(c) + '" title="Двойной клик — переименовать">' + BS.esc(c) + '</button>'
    ).join('') +
    '<button class="btn btn-sm btn-ghost" data-action="manage-cats" style="margin-left:auto" title="Добавить, переименовать или удалить категории">⚙ Категории</button>';
  }

  function loreBodyToHtml(body) {
    const raw = String(body || '');
    if (!raw) return '';
    if (/<(?:a|b|strong|i|em|u|s|br|div|p|span)(?:\s|>)/i.test(raw)) return BS.sanitizeLoreHtml(raw);
    return BS.esc(raw).replace(/\n/g, '<br>');
  }

  function renderDetail(state, l) {
    const charLinks = state.characters.map((c) => {
      const on = (l.linkedCharacters || []).includes(c.id);
      return '<button class="link-toggle ' + (on ? 'on' : '') + '" data-link-char="' + BS.esc(c.id) + '">' + BS.esc(c.name) + '</button>';
    }).join('');
    const loreLinks = state.lore.filter((x) => x.id !== l.id).map((x) => {
      const on = (l.linkedLore || []).includes(x.id);
      return '<button class="link-toggle ' + (on ? 'on' : '') + '" data-link-lore="' + BS.esc(x.id) + '">' + BS.esc(x.title) + '</button>';
    }).join('');

    const related = (state.loreLinks || []).filter((link) => link.from === l.id || link.to === l.id);
    const relatedHtml = related.map((link) => {
      const from = BS.byId(state.lore, link.from), to = BS.byId(state.lore, link.to);
      const direction = link.from === l.id ? '\u2192' : '\u2190';
      return '<div class="rel-item" data-llink="' + BS.esc(link.id) + '">' +
        '<span class="rel-badge">' + BS.esc(link.type) + '</span>' +
        '<div style="flex:1;min-width:0"><div>' + direction + ' <b>' + BS.esc(link.from === l.id ? (to ? to.title : '\u2014') : (from ? from.title : '\u2014')) + '</b></div>' +
        (link.description ? '<div class="card-text">' + BS.esc(link.description) + '</div>' : '') + '</div>' +
        '<button class="btn btn-icon btn-ghost" data-del-llink="' + BS.esc(link.id) + '" title="\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u0441\u0432\u044f\u0437\u044c">\u2715</button>' +
      '</div>';
    }).join('');

    const isFigure = !!l.isFigure || l.category === '\u0418\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u0438';
    const figureBlock = !isFigure ? '' :
      '<div class="divider"></div>' +
      '<h3 style="margin:0 0 10px;font-size:13.5px">\u0418\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0430\u044f \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u044c</h3>' +
      '<div class="field-row">' +
        '<div class="field"><label class="field-label">\u041f\u043e\u043b\u043d\u043e\u0435 \u0438\u043c\u044f</label><input class="input" data-lf="fullName" value="' + BS.esc(l.fullName || '') + '" placeholder="\u0418\u043c\u044f, \u0442\u0438\u0442\u0443\u043b, \u0434\u0438\u043d\u0430\u0441\u0442\u0438\u044f" /></div>' +
        '<div class="field"><label class="field-label">\u0413\u043e\u0434\u044b \u0436\u0438\u0437\u043d\u0438</label><input class="input" data-lf="lifeYears" value="' + BS.esc(l.lifeYears || '') + '" placeholder="\u041d\u0430\u043f\u0440\u0438\u043c\u0435\u0440: 1120\u20131187" /></div>' +
      '</div>' +
      '<div class="field"><label class="field-label">\u0411\u0438\u043e\u0433\u0440\u0430\u0444\u0438\u044f</label><textarea class="textarea" data-lf="biography" style="min-height:140px" placeholder="\u041a\u043b\u044e\u0447\u0435\u0432\u044b\u0435 \u0441\u043e\u0431\u044b\u0442\u0438\u044f \u0436\u0438\u0437\u043d\u0438, \u043d\u0430\u0441\u043b\u0435\u0434\u0438\u0435, \u0437\u043d\u0430\u0447\u0435\u043d\u0438\u0435 \u0434\u043b\u044f \u043c\u0438\u0440\u0430...">' + BS.esc(l.biography || '') + '</textarea></div>';

    const bodyHtml = loreBodyToHtml(l.body);

    return '<div class="lore-detail">' +
      '<div class="row-between" style="margin-bottom:16px"><div class="row gap-sm wrap">' +
        '<span class="chip chip-purple">' + BS.esc(l.category) + '</span>' +
        (l.isEvent ? '<span class="chip chip-accent">\u25cf \u0421\u043e\u0431\u044b\u0442\u0438\u0435</span>' : '') +
        (isFigure ? '<span class="chip chip-blue">\u2605 \u0418\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0430\u044f \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u044c</span>' : '') +
        (l.lifeYears ? '<span class="chip" id="lore-years-chip">' + BS.esc(l.lifeYears) + '</span>' : (l.date ? '<span class="chip chip-blue">' + BS.esc(l.date) + '</span>' : '')) +
        BS.tagChips(l.tags) +
      '</div><button class="btn btn-sm btn-danger" data-action="delete-lore">\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u0441\u0442\u0430\u0442\u044c\u044e</button></div>' +
      '<div class="field"><label class="field-label">\u041d\u0430\u0437\u0432\u0430\u043d\u0438\u0435</label><input class="input" style="font-size:18px;font-weight:650" data-lf="title" value="' + BS.esc(l.title) + '" /></div>' +
      '<div class="field-row">' +
        '<div class="field"><label class="field-label">\u041a\u0430\u0442\u0435\u0433\u043e\u0440\u0438\u044f</label><select class="select" data-lf="category">' + BS.selectOptions(categories(state), l.category) + '</select></div>' +
        '<div class="field"><label class="field-label">\u0422\u0435\u0433\u0438 (\u0447\u0435\u0440\u0435\u0437 \u0437\u0430\u043f\u044f\u0442\u0443\u044e)</label><input class="input" data-lf="tags" value="' + BS.esc((l.tags || []).join(', ')) + '" /></div>' +
      '</div>' +
      '<div class="field-row">' +
        '<div class="field"><label class="field-label">\u042d\u043f\u043e\u0445\u0430 / \u0434\u0430\u0442\u0430</label><input class="input" data-lf="date" value="' + BS.esc(l.date || '') + '" placeholder="\u041d\u0430\u043f\u0440\u0438\u043c\u0435\u0440: 7 \u043b\u0435\u0442 \u043d\u0430\u0437\u0430\u0434" /></div>' +
        '<div class="field"><label class="field-label">\u0422\u0438\u043f \u0437\u0430\u043f\u0438\u0441\u0438</label><div class="row gap-sm" style="padding:7px 0;flex-wrap:wrap">' +
          '<label class="row gap-sm" style="cursor:pointer"><input type="checkbox" data-lf="isEvent" ' + (l.isEvent ? 'checked' : '') + ' /> <span>\u0421\u043e\u0431\u044b\u0442\u0438\u0435</span></label>' +
          '<label class="row gap-sm" style="cursor:pointer;margin-left:10px"><input type="checkbox" data-lf="isFigure" ' + (l.isFigure ? 'checked' : '') + ' /> <span>\u0418\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0430\u044f \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u044c</span></label>' +
        '</div></div>' +
      '</div>' +
      '<div class="field-row">' +
        '<div class="field"><label class="field-label">\u0413\u043e\u0434 \u0434\u043b\u044f \u0445\u0440\u043e\u043d\u0438\u043a\u0438</label><input class="input" type="number" data-lf="year" value="' + (l.year == null ? '' : BS.esc(l.year)) + '" placeholder="\u041d\u0430\u043f\u0440\u0438\u043c\u0435\u0440: 742 \u0438\u043b\u0438 -120" /></div>' +
        '<div class="field"></div>' +
      '</div>' +
      '<div class="field"><label class="field-label">\u041a\u0440\u0430\u0442\u043a\u043e\u0435 \u043e\u043f\u0438\u0441\u0430\u043d\u0438\u0435</label><input class="input" data-lf="summary" value="' + BS.esc(l.summary) + '" /></div>' +
      figureBlock +
      '<div class="field" style="margin-top:10px">' +
        '<div class="row-between" style="margin-bottom:6px"><label class="field-label" style="margin:0">\u0421\u0442\u0430\u0442\u044c\u044f</label>' +
          '<div class="row gap-sm"><button class="btn btn-sm" data-action="insert-lore-link" type="button">\u2197 \u0421\u0441\u044b\u043b\u043a\u0430 \u043d\u0430 \u0441\u043e\u0431\u044b\u0442\u0438\u0435</button></div></div>' +
        '<div class="lore-body-editor" id="lore-body-editor" contenteditable="true" data-placeholder="\u041d\u0430\u043f\u0438\u0448\u0438\u0442\u0435 \u0441\u0442\u0430\u0442\u044c\u044e. \u041c\u043e\u0436\u043d\u043e \u0432\u0441\u0442\u0430\u0432\u043b\u044f\u0442\u044c \u0441\u0441\u044b\u043b\u043a\u0438 \u043d\u0430 \u0434\u0440\u0443\u0433\u0438\u0435 \u0441\u043e\u0431\u044b\u0442\u0438\u044f.">' + bodyHtml + '</div>' +
        '<div class="hint" style="margin-top:6px">\u041f\u043e\u0441\u0442\u0430\u0432\u044c\u0442\u0435 \u043a\u0443\u0440\u0441\u043e\u0440 \u0432 \u0442\u0435\u043a\u0441\u0442 \u0438 \u043d\u0430\u0436\u043c\u0438\u0442\u0435 \u00ab\u0421\u0441\u044b\u043b\u043a\u0430 \u043d\u0430 \u0441\u043e\u0431\u044b\u0442\u0438\u0435\u00bb, \u0447\u0442\u043e\u0431\u044b \u0432\u0441\u0442\u0430\u0432\u0438\u0442\u044c \u0441\u0441\u044b\u043b\u043a\u0443 \u043d\u0430 \u0434\u0440\u0443\u0433\u0443\u044e \u0441\u0442\u0430\u0442\u044c\u044e/\u0441\u043e\u0431\u044b\u0442\u0438\u0435.</div>' +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="row-between" style="margin-bottom:8px"><h3 style="margin:0;font-size:13.5px">\u041f\u0440\u0438\u0447\u0438\u043d\u043d\u043e-\u0441\u043b\u0435\u0434\u0441\u0442\u0432\u0435\u043d\u043d\u044b\u0435 \u0441\u0432\u044f\u0437\u0438 (' + related.length + ')</h3>' +
        '<div class="row gap-sm"><button class="btn btn-sm" data-action="lore-map">\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u043a\u0430\u0440\u0442\u0443</button>' +
        '<button class="btn btn-sm btn-primary" data-action="add-llink">\uff0b \u0421\u0432\u044f\u0437\u044c</button></div></div>' +
      (relatedHtml || '<div class="hint">\u0421\u0432\u044f\u0437\u0435\u0439 \u043f\u043e\u043a\u0430 \u043d\u0435\u0442. \u0423\u043a\u0430\u0436\u0438\u0442\u0435, \u043a\u0430\u043a\u043e\u0435 \u0441\u043e\u0431\u044b\u0442\u0438\u0435 \u043f\u0440\u0438\u0432\u0435\u043b\u043e \u043a \u044d\u0442\u043e\u043c\u0443 \u0438\u043b\u0438 \u0447\u0442\u043e \u043e\u043d\u043e \u0432\u044b\u0437\u0432\u0430\u043b\u043e.</div>') +
      '<div class="divider"></div>' +
      '<h3 style="margin:0 0 8px;font-size:13.5px">\u0421\u0432\u044f\u0437\u0430\u043d\u043d\u044b\u0435 \u043f\u0435\u0440\u0441\u043e\u043d\u0430\u0436\u0438</h3>' +
      '<div class="link-chips">' + (charLinks || '<span class="hint">\u041f\u0435\u0440\u0441\u043e\u043d\u0430\u0436\u0435\u0439 \u043f\u043e\u043a\u0430 \u043d\u0435\u0442</span>') + '</div>' +
      '<h3 style="margin:18px 0 8px;font-size:13.5px">\u0421\u0432\u044f\u0437\u0430\u043d\u043d\u044b\u0435 \u0441\u0442\u0430\u0442\u044c\u0438</h3>' +
      '<div class="link-chips">' + (loreLinks || '<span class="hint">\u0414\u0440\u0443\u0433\u0438\u0445 \u0441\u0442\u0430\u0442\u0435\u0439 \u043f\u043e\u043a\u0430 \u043d\u0435\u0442</span>') + '</div>' +
    '</div>';
  }

  function renderMap(state) {
    const wrap = container.querySelector('#lore-map-host');
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const W = Math.max(900, Math.round(rect.width || 900));
    const H = Math.max(500, Math.round(rect.height - 52 || 500));
    const items = eventsOnly ? state.lore.filter((l) => l.isEvent) : state.lore;
    const pos = new Map();
    items.forEach((l, i) => {
      let x = Number(l.x), y = Number(l.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        x = 60 + (i % 3) * 240;
        y = 80 + Math.floor(i / 3) * 120;
      }
      pos.set(l.id, { x, y });
    });

    let edges = '';
    (state.loreLinks || []).forEach((link) => {
      const a = pos.get(link.from), b = pos.get(link.to);
      if (!a || !b) return;
      const ax = a.x + 85, ay = a.y + 32, bx = b.x + 85, by = b.y + 32;
      const dx = bx - ax, dy = by - ay, dist = Math.hypot(dx, dy) || 1;
      const x1 = ax + dx / dist * 88, y1 = ay + dy / dist * 36;
      const x2 = bx - dx / dist * 88, y2 = by - dy / dist * 36;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      edges += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="#d8a25e" stroke-width="1.7" marker-end="url(#lore-arrow)" />' +
        '<text class="graph-edge-label" x="' + mx + '" y="' + (my - 8) + '" text-anchor="middle">' + BS.esc(link.type) + '</text>';
    });

    let nodes = '';
    items.forEach((l) => {
      const p = pos.get(l.id);
      const selected = state.settings.activeLoreId === l.id;
      const title = l.title.length > 24 ? l.title.slice(0, 23) + '…' : l.title;
      nodes += '<g class="graph-node" data-lnode="' + BS.esc(l.id) + '" transform="translate(' + p.x + ',' + p.y + ')">' +
        '<rect class="graph-card-rect ' + (selected ? 'selected' : '') + '" width="170" height="64" rx="9" />' +
        (l.isEvent ? '<circle cx="14" cy="16" r="4" fill="#d8a25e" />' : '<circle cx="14" cy="16" r="4" fill="#7aa7d9" />') +
        '<text class="graph-card-title" x="25" y="20">' + BS.esc(title) + '</text>' +
        '<text class="graph-card-sub" x="14" y="42">' + BS.esc([l.lifeYears || l.date, l.category].filter(Boolean).join(' · ') || 'статья') + '</text>' +
        '</g>';
    });

    wrap.innerHTML =
      '<svg class="graph-svg" id="lore-svg" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<defs><marker id="lore-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M 0 0 L 10 5 L 0 10 z" fill="#d8a25e" /></marker></defs>' +
        '<g id="lore-edges">' + edges + '</g>' +
        '<g id="lore-nodes">' + nodes + '</g>' +
      '</svg>' +
      '<div class="graph-toolbar">' +
        '<button class="btn btn-sm ' + (eventsOnly ? 'btn-primary' : '') + '" data-action="toggle-events">● Только события</button>' +
        '<button class="btn btn-sm" data-action="chronology">⟶ По хронологии</button>' +
        '<button class="btn btn-sm btn-primary" data-action="add-llink">＋ Связь</button>' +
      '</div>' +
      '<div class="graph-help">Перетаскивайте карточки · связь «Привело к» показывает, какие события привели к текущему состоянию · двойной клик открывает статью</div>';

    bindGraphDrag(state);
    BS.on(wrap, '[data-action="toggle-events"]', 'click', () => { eventsOnly = !eventsOnly; render(); });
    BS.on(wrap, '[data-action="chronology"]', 'click', autoChronology);
    BS.on(wrap, '[data-action="add-llink"]', 'click', () => {
      const cur = selectedLore(BS.Store.state);
      openLinkModal(cur ? cur.id : null);
    });
  }

  function redrawLoreEdges(state, dragId) {
    const edges = container.querySelector('#lore-edges');
    if (!edges) return;
    const pos = new Map(state.lore.map((l) => [l.id, { x: Number(l.x) || 0, y: Number(l.y) || 0 }]));
    edges.innerHTML = (state.loreLinks || []).map((link) => {
      const a = pos.get(link.from), b = pos.get(link.to);
      if (!a || !b) return '';
      const ax = a.x + 85, ay = a.y + 32, bx = b.x + 85, by = b.y + 32;
      const dx = bx - ax, dy = by - ay, dist = Math.hypot(dx, dy) || 1;
      const x1 = ax + dx / dist * 88, y1 = ay + dy / dist * 36;
      const x2 = bx - dx / dist * 88, y2 = by - dy / dist * 36;
      return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="#d8a25e" stroke-width="1.7" marker-end="url(#lore-arrow)" />' +
        '<text class="graph-edge-label" x="' + ((x1 + x2) / 2) + '" y="' + ((y1 + y2) / 2 - 8) + '" text-anchor="middle">' + BS.esc(link.type) + '</text>';
    }).join('');
  }

  function bindGraphDrag(state) {
    const svg = container.querySelector('#lore-svg');
    if (!svg) return;
    const toSvg = (e) => {
      const rect = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      return { x: (e.clientX - rect.left) * vb.width / rect.width, y: (e.clientY - rect.top) * vb.height / rect.height };
    };
    svg.querySelectorAll('[data-lnode]').forEach((g) => {
      g.addEventListener('pointerdown', (e) => {
        const id = g.getAttribute('data-lnode');
        g.setPointerCapture(e.pointerId);
        const item = BS.byId(BS.Store.state.lore, id);
        if (!item) return;
        const offset = toSvg(e);
        const shift = { dx: (Number(item.x) || 0) - offset.x, dy: (Number(item.y) || 0) - offset.y };
        let moved = false;
        const onMove = (ev) => {
          const p = toSvg(ev);
          const nx = Math.max(8, Math.round(p.x + shift.dx)), ny = Math.max(8, Math.round(p.y + shift.dy));
          moved = true;
          g.setAttribute('transform', 'translate(' + nx + ',' + ny + ')');
          BS.Store.state.lore.forEach((l) => { if (l.id === id) { l.x = nx; l.y = ny; } });
          redrawLoreEdges(BS.Store.state, id);
        };
        const onUp = () => {
          g.removeEventListener('pointermove', onMove);
          g.removeEventListener('pointerup', onUp);
          if (moved) BS.Store.scheduleSave();
          else {
            BS.Store.update((s) => { s.settings.activeLoreId = id; }, 'quiet');
            render();
          }
        };
        g.addEventListener('pointermove', onMove);
        g.addEventListener('pointerup', onUp);
      });
      g.addEventListener('dblclick', () => {
        BS.Store.update((s) => { s.settings.activeLoreId = g.getAttribute('data-lnode'); }, 'quiet');
        mode = 'detail';
        render();
      });
    });
  }

  function autoChronology() {
    BS.Store.update((s) => {
      const events = s.lore.filter((l) => l.isEvent);
      const others = s.lore.filter((l) => !l.isEvent);
      events.forEach((l, i) => {
        l.x = 45 + (i % 3) * 245;
        l.y = 55 + Math.floor(i / 3) * 120 + (i % 2) * 30;
      });
      others.forEach((l, i) => {
        l.x = 45 + (i % 3) * 245;
        l.y = 330 + Math.floor(i / 3) * 110;
      });
    });
    render();
    BS.toast('Карточки выстроены по порядку');
  }

  function render() {
    const state = BS.Store.state;
    const current = selectedLore(state);
    const visible = state.lore.filter((l) =>
      (category === '\u0412\u0441\u0435' || l.category === category) &&
      (!query || (l.title + ' ' + l.summary + ' ' + (l.tags || []).join(' ') + ' ' + (l.lifeYears || '') + ' ' + (l.biography || '')).toLowerCase().includes(query.toLowerCase()))
    );

    container.innerHTML =
      '<div class="section-header">' +
        '<div><h2>\u041b\u043e\u0440 \u0438 \u043c\u0438\u0440</h2><div class="section-sub">' + state.lore.length + ' \u0441\u0442\u0430\u0442\u0435\u0439 \xb7 ' + (state.loreLinks || []).length + ' \u043f\u0440\u0438\u0447\u0438\u043d\u043d\u043e-\u0441\u043b\u0435\u0434\u0441\u0442\u0432\u0435\u043d\u043d\u044b\u0445 \u0441\u0432\u044f\u0437\u0435\u0439</div></div>' +
        '<div class="header-actions">' +
          '<button class="tab-btn ' + (mode === 'detail' ? 'active' : '') + '" data-mode="detail">\u0421\u0442\u0430\u0442\u044c\u0438</button>' +
          '<button class="tab-btn ' + (mode === 'map' ? 'active' : '') + '" data-mode="map">\u041a\u0430\u0440\u0442\u0430 \u0441\u0432\u044f\u0437\u0435\u0439</button>' +
          '<button class="btn btn-primary" data-action="add-lore">\uff0b \u0421\u0442\u0430\u0442\u044c\u044f</button>' +
        '</div>' +
      '</div>' +
      '<div class="lore-cat-tabs" id="lore-cat-tabs">' + renderTabs(state) + '</div>' +
      (mode === 'map' ? '<div class="graph-wrap" id="lore-map-host"></div>' :
        '<div class="lore-layout">' +
          '<aside class="lore-list">' +
            '<div class="side-head" style="display:block">' +
              '<input id="lore-search" class="input" style="padding:6px 9px;font-size:12px" placeholder="\u041f\u043e\u0438\u0441\u043a \u043f\u043e \u0441\u0442\u0430\u0442\u044c\u044f\u043c\u2026" value="' + BS.esc(query) + '" />' +
            '</div>' +
            '<div class="lore-list-scroll">' +
              (visible.length ? visible.map((l) => {
                const isFigure = !!l.isFigure || l.category === '\u0418\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u0438';
                const marker = l.isEvent ? '\u25cf ' : (isFigure ? '\u2605 ' : '');
                const sub = (isFigure && l.lifeYears) ? (l.lifeYears + (l.summary ? ' \xb7 ' + l.summary : '')) : ((l.date ? l.date + ' \xb7 ' : '') + (l.summary || '\u041d\u0435\u0442 \u043e\u043f\u0438\u0441\u0430\u043d\u0438\u044f'));
                return '<div class="lore-item ' + (current && current.id === l.id ? 'active' : '') + '" data-lore="' + BS.esc(l.id) + '">' +
                  '<div class="row-between"><b style="font-size:13px">' + marker + BS.esc(l.title || '\u0411\u0435\u0437 \u043d\u0430\u0437\u0432\u0430\u043d\u0438\u044f') + '</b>' +
                  '<span class="chip chip-purple">' + BS.esc(l.category) + '</span></div>' +
                  '<div class="card-text" style="margin-top:3px;font-size:11.5px">' + BS.esc(sub) + '</div>' +
                '</div>';
              }).join('') : '<div class="hint" style="padding:12px">\u0421\u0442\u0430\u0442\u0435\u0439 \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u043e</div>') +
            '</div>' +
          '</aside>' +
          (current ? renderDetail(state, current) : '<div class="empty-state" style="flex:1"><div class="big">\U0001f4d6</div><div>\u0421\u043e\u0437\u0434\u0430\u0439\u0442\u0435 \u043f\u0435\u0440\u0432\u0443\u044e \u0441\u0442\u0430\u0442\u044c\u044e \u043b\u043e\u0440\u0430</div>' +
            '<button class="btn btn-primary" data-action="add-lore">\uff0b \u0421\u0442\u0430\u0442\u044c\u044f</button></div>') +
        '</div>');

    if (mode === 'map') {
      renderMap(state);
    } else {
      const search = container.querySelector('#lore-search');
      if (search) search.addEventListener('input', () => {
        query = search.value;
        render();
        const el = container.querySelector('#lore-search');
        if (el) { el.focus(); el.setSelectionRange(query.length, query.length); }
      });
    }

    BS.on(container, '[data-mode]', 'click', (e) => { mode = e.currentTarget.getAttribute('data-mode'); render(); });
    BS.on(container, '[data-cat]', 'click', (e) => { category = e.currentTarget.getAttribute('data-cat'); render(); });
    BS.on(container, '[data-cat]', 'dblclick', (e) => {
      const name = e.currentTarget.getAttribute('data-cat');
      if (name !== 'Все') openCategoryModal(name);
    });
    BS.on(container, '[data-action="manage-cats"]', 'click', () => openCategoryModal(null));
    BS.on(container, '[data-action="lore-map"]', 'click', () => { mode = 'map'; render(); });
    BS.on(container, '[data-action="add-llink"]', 'click', () => openLinkModal(current ? current.id : null));
    BS.on(container, '[data-action="toggle-events"]', 'click', () => { eventsOnly = !eventsOnly; render(); });
    BS.on(container, '[data-action="chronology"]', 'click', autoChronology);
    BS.on(container, '[data-action="add-lore"]', 'click', () => addLore(mode === 'map'));

    BS.on(container, '[data-lore]', 'click', (e) => {
      const id = e.currentTarget.getAttribute('data-lore');
      BS.Store.update((s) => { s.settings.activeLoreId = id; }, 'quiet');
      render();
    });
    BS.on(container, '[data-del-llink]', 'click', (e) => {
      const id = e.currentTarget.getAttribute('data-del-llink');
      BS.Store.update((s) => { s.loreLinks = s.loreLinks.filter((l) => l.id !== id); });
      BS.toast('Связь удалена');
    });

    if (!current || mode !== 'detail') return;

    BS.on(container, '[data-action="delete-lore"]', 'click', () => {
      BS.confirm('\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u0441\u0442\u0430\u0442\u044c\u044e?', '\xab' + current.title + '\xbb \u0438 \u0435\u0451 \u0441\u0432\u044f\u0437\u0438 \u0431\u0443\u0434\u0443\u0442 \u0443\u0434\u0430\u043b\u0435\u043d\u044b.').then((ok) => {
        if (!ok) return;
        BS.Store.update((s) => {
          s.lore = s.lore.filter((l) => l.id !== current.id);
          s.lore.forEach((l) => { l.linkedLore = (l.linkedLore || []).filter((id) => id !== current.id); });
          s.loreLinks = s.loreLinks.filter((link) => link.from !== current.id && link.to !== current.id);
          s.settings.activeLoreId = s.lore[0] ? s.lore[0].id : null;
        });
        BS.toast('\u0421\u0442\u0430\u0442\u044c\u044f \u0443\u0434\u0430\u043b\u0435\u043d\u0430');
      });
    });

    container.querySelectorAll('[data-lf]').forEach((el) => {
      const field = el.getAttribute('data-lf');
      const evName = el.type === 'checkbox' ? 'change' : (el.tagName === 'SELECT' ? 'change' : 'input');
      el.addEventListener(evName, () => {
        const val = field === 'tags' ? BS.parseTags(el.value)
          : field === 'year' ? (el.value === '' ? null : Number(el.value))
          : (el.type === 'checkbox' ? el.checked : el.value);
        BS.Store.update((s) => {
          const item = BS.byId(s.lore, current.id);
          if (item) item[field] = val;
        }, 'quiet');
        if (field === 'title') {
          const updated = BS.byId(BS.Store.state.lore, current.id) || {};
          const row = container.querySelector('[data-lore="' + current.id + '"] b');
          if (row) row.textContent = (updated.isEvent ? '\u25cf ' : (updated.isFigure || updated.category === '\u0418\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u0438' ? '\u2605 ' : '')) + (val || '\u0411\u0435\u0437 \u043d\u0430\u0437\u0432\u0430\u043d\u0438\u044f');
          return;
        }
        if (field === 'lifeYears') {
          const chip = container.querySelector('#lore-years-chip');
          if (chip) chip.textContent = val || '\u2014';
          return;
        }
        if (field === 'isEvent' || field === 'isFigure' || field === 'category') {
          render();
          return;
        }
      });
    });

    const bodyEditor = container.querySelector('#lore-body-editor');
    if (bodyEditor) {
      let saveTimer = null;
      const saveBody = () => {
        const html = BS.sanitizeLoreHtml(bodyEditor.innerHTML);
        BS.Store.update((s) => {
          const item = BS.byId(s.lore, current.id);
          if (item) item.body = html;
        }, 'quiet');
      };
      bodyEditor.addEventListener('input', () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(saveBody, 300);
      });
      bodyEditor.addEventListener('blur', saveBody);
      bodyEditor.addEventListener('click', (e) => {
        const link = e.target.closest('[data-lore-link]');
        if (!link) return;
        e.preventDefault();
        const targetId = link.getAttribute('data-lore-link');
        if (!targetId) return;
        const target = BS.byId(BS.Store.state.lore, targetId);
        if (!target) { BS.toast('\u0421\u0442\u0430\u0442\u044c\u044f \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u0430'); return; }
        BS.Store.update((s) => { s.settings.activeLoreId = targetId; }, 'quiet');
        render();
      });
    }

    BS.on(container, '[data-action="insert-lore-link"]', 'click', () => {
      const editor = container.querySelector('#lore-body-editor');
      if (!editor) return;
      const sel = window.getSelection();
      let savedRange = null;
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        if (editor.contains(r.commonAncestorContainer)) savedRange = r.cloneRange();
      }
      const targets = (BS.Store.state.lore || []).filter((x) => x.id !== current.id);
      if (!targets.length) { BS.toast('\u041d\u0435\u0442 \u0434\u0440\u0443\u0433\u0438\u0445 \u0441\u0442\u0430\u0442\u0435\u0439 \u0434\u043b\u044f \u0441\u0441\u044b\u043b\u043a\u0438'); return; }
      BS.modal({
        title: '\u0421\u0441\u044b\u043b\u043a\u0430 \u043d\u0430 \u0441\u043e\u0431\u044b\u0442\u0438\u0435 / \u0441\u0442\u0430\u0442\u044c\u044e',
        body: '<div class="field"><label class="field-label">\u0412\u044b\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u0442\u0430\u0442\u044c\u044e</label><select id="lref-target" class="select">' +
          BS.selectOptions(targets.map((x) => ({ value: x.id, label: (x.isEvent ? '\u25cf ' : (x.isFigure ? '\u2605 ' : '')) + x.title + (x.lifeYears ? ' (' + x.lifeYears + ')' : (x.date ? ' \u2014 ' + x.date : '')) })), targets[0].id) +
          '</select></div>' +
          '<div class="field"><label class="field-label">\u0422\u0435\u043a\u0441\u0442 \u0441\u0441\u044b\u043b\u043a\u0438 (\u043d\u0435\u043e\u0431\u044f\u0437\u0430\u0442\u0435\u043b\u044c\u043d\u043e)</label><input id="lref-label" class="input" placeholder="\u041e\u0441\u0442\u0430\u0432\u044c\u0442\u0435 \u043f\u0443\u0441\u0442\u044b\u043c, \u0447\u0442\u043e\u0431\u044b \u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c \u043d\u0430\u0437\u0432\u0430\u043d\u0438\u0435" /></div>',
        footer: '<button class="btn" data-close>\u041e\u0442\u043c\u0435\u043d\u0430</button><button class="btn btn-primary" data-ok>\u0412\u0441\u0442\u0430\u0432\u0438\u0442\u044c</button>',
        onMount(modal, close) {
          modal.querySelector('[data-ok]').addEventListener('click', () => {
            const targetId = modal.querySelector('#lref-target').value;
            const target = BS.byId(BS.Store.state.lore, targetId);
            if (!target) return;
            const label = modal.querySelector('#lref-label').value.trim() || target.title || '\u0441\u043e\u0431\u044b\u0442\u0438\u0435';
            editor.focus();
            const s = window.getSelection();
            if (savedRange && s) { s.removeAllRanges(); s.addRange(savedRange); }
            const a = document.createElement('a');
            a.setAttribute('data-lore-link', targetId);
            a.setAttribute('href', '#lore:' + targetId);
            a.className = 'lore-inline-link';
            a.textContent = label;
            const range = (s && s.rangeCount) ? s.getRangeAt(0) : null;
            if (range && editor.contains(range.commonAncestorContainer)) {
              range.deleteContents();
              range.insertNode(a);
              range.setStartAfter(a);
              range.collapse(true);
              s.removeAllRanges();
              s.addRange(range);
            } else {
              editor.appendChild(document.createTextNode(' '));
              editor.appendChild(a);
              editor.appendChild(document.createTextNode(' '));
            }
            const html = BS.sanitizeLoreHtml(editor.innerHTML);
            BS.Store.update((st) => { const item = BS.byId(st.lore, current.id); if (item) item.body = html; }, 'quiet');
            close();
            BS.toast('\u0421\u0441\u044b\u043b\u043a\u0430 \u0432\u0441\u0442\u0430\u0432\u043b\u0435\u043d\u0430');
          });
        }
      });
    });

    BS.on(container, '[data-link-char]', 'click', (e) => {
      const id = e.currentTarget.getAttribute('data-link-char');
      BS.Store.update((s) => {
        const item = BS.byId(s.lore, current.id);
        const list = item.linkedCharacters || (item.linkedCharacters = []);
        const idx = list.indexOf(id);
        if (idx >= 0) list.splice(idx, 1); else list.push(id);
      });
    });

    BS.on(container, '[data-link-lore]', 'click', (e) => {
      const id = e.currentTarget.getAttribute('data-link-lore');
      BS.Store.update((s) => {
        const item = BS.byId(s.lore, current.id);
        const list = item.linkedLore || (item.linkedLore = []);
        const idx = list.indexOf(id);
        if (idx >= 0) list.splice(idx, 1); else list.push(id);
      });
    });
  }

  function addLore(asEvent) {
    const id = BS.uid('lore');
    const isFigureCat = category === '\u0418\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u0438';
    BS.Store.update((s) => {
      s.lore.push({
        id,
        title: asEvent ? '\u041d\u043e\u0432\u043e\u0435 \u0441\u043e\u0431\u044b\u0442\u0438\u0435' : (isFigureCat ? '\u041d\u043e\u0432\u0430\u044f \u0438\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0430\u044f \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u044c' : '\u041d\u043e\u0432\u0430\u044f \u0441\u0442\u0430\u0442\u044c\u044f'),
        category: category === '\u0412\u0441\u0435' ? (asEvent ? '\u0418\u0441\u0442\u043e\u0440\u0438\u044f' : '\u0414\u0440\u0443\u0433\u043e\u0435') : category,
        summary: '', body: '', tags: [], linkedCharacters: [], linkedLore: [],
        isEvent: !!asEvent, date: '', year: null, x: 60 + (s.lore.length % 3) * 240, y: 80 + Math.floor(s.lore.length / 3) * 120,
        isFigure: isFigureCat, lifeYears: '', fullName: '', biography: '', image: ''
      });
      s.settings.activeLoreId = id;
    });
    category = '\u0412\u0441\u0435';
    mode = 'detail';
    render();
    const input = container.querySelector('[data-lf="title"]');
    if (input) { input.focus(); input.select(); }
  }

  function openCategoryModal(editName) {
    const state = BS.Store.state;
    const list = categories(state).slice();
    BS.modal({
      title: 'Категории лора',
      body: '<div id="cat-list">' + list.map((c, i) =>
        '<div class="manage-row" data-cat-row="' + i + '">' +
          '<input class="input" data-cat-name="' + i + '" value="' + BS.esc(c) + '" />' +
          '<button class="btn btn-sm btn-danger" data-cat-del="' + i + '" ' + (c === 'Другое' ? 'disabled' : '') + '>✕</button>' +
        '</div>'
      ).join('') + '</div>' +
        '<div class="row gap-sm mt-md"><input id="new-cat" class="input" placeholder="Новая категория…" />' +
        '<button class="btn btn-primary" data-add-cat>＋ Добавить</button></div>' +
        '<div class="hint mt-sm">Удаление категории перенесёт её статьи в «Другое». Двойной клик по вкладке тоже открывает переименование.</div>',
      footer: '<button class="btn" data-close>Закрыть</button><button class="btn btn-primary" data-ok>Применить</button>',
      onMount(modal, close) {
        modal.querySelector('[data-add-cat]').addEventListener('click', () => {
          const input = modal.querySelector('#new-cat');
          const val = input.value.trim();
          if (!val) return;
          if (list.includes(val)) { BS.toast('Такая категория уже есть'); return; }
          list.push(val);
          const row = document.createElement('div');
          row.className = 'manage-row';
          row.innerHTML = '<input class="input" data-cat-name="' + (list.length - 1) + '" value="' + BS.esc(val) + '" />' +
            '<button class="btn btn-sm btn-danger" data-cat-del="' + (list.length - 1) + '">✕</button>';
          modal.querySelector('#cat-list').appendChild(row);
          input.value = '';
          input.focus();
        });
        modal.querySelector('#new-cat').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') modal.querySelector('[data-add-cat]').click();
        });
        modal.querySelector('#cat-list').addEventListener('click', (e) => {
          const btn = e.target.closest('[data-cat-del]');
          if (btn) btn.closest('.manage-row').remove();
        });
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          const names = Array.from(modal.querySelectorAll('[data-cat-name]'))
            .map((el) => el.value.trim()).filter(Boolean);
          const unique = Array.from(new Set(names));
          if (!unique.includes('Другое')) unique.push('Другое');
          const fallback = editName && unique.includes(editName) ? editName : 'Другое';
          BS.Store.update((s) => {
            s.loreCategories = unique;
            s.lore.forEach((l) => { if (!unique.includes(l.category)) l.category = fallback; });
          });
          if (category !== 'Все' && !unique.includes(category)) category = 'Все';
          close();
          render();
          BS.toast('Категории обновлены');
        });
        if (editName) {
          const input = Array.from(modal.querySelectorAll('[data-cat-name]')).find((el) => el.value === editName);
          if (input) { input.focus(); input.select(); }
        }
      }
    });
  }

  function openLinkModal(fromId) {
    const state = BS.Store.state;
    if (state.lore.length < 2) { BS.toast('Для связи нужно минимум две статьи'); return; }
    const from = fromId || state.lore[0].id;
    const toOptions = state.lore.filter((l) => l.id !== from);
    BS.modal({
      title: 'Причинно-следственная связь',
      body: '<div class="field"><label class="field-label">Что произошло / причина</label><select id="ll-from" class="select">' +
          BS.selectOptions(state.lore.map((l) => ({ value: l.id, label: (l.isEvent ? '● ' : '') + l.title })), from) + '</select></div>' +
        '<div class="field"><label class="field-label">Что это вызвало / следствие</label><select id="ll-to" class="select">' +
          BS.selectOptions(toOptions.map((l) => ({ value: l.id, label: (l.isEvent ? '● ' : '') + l.title })), toOptions[0].id) + '</select></div>' +
        '<div class="field"><label class="field-label">Тип связи</label><select id="ll-type" class="select">' +
          BS.selectOptions(BS.LORE_LINK_TYPES, 'Привело к') + '</select></div>' +
        '<div class="field"><label class="field-label">Пояснение</label><textarea id="ll-desc" class="textarea" placeholder="Как одно событие повлияло на другое"></textarea></div>',
      footer: '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Создать связь</button>',
      onMount(modal, close) {
        const fromSel = modal.querySelector('#ll-from');
        const toSel = modal.querySelector('#ll-to');
        const refreshTo = () => {
          const options = BS.Store.state.lore.filter((l) => l.id !== fromSel.value);
          toSel.innerHTML = BS.selectOptions(options.map((l) => ({ value: l.id, label: (l.isEvent ? '● ' : '') + l.title })), options[0] ? options[0].id : '');
        };
        fromSel.addEventListener('change', refreshTo);
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          const a = fromSel.value, b = toSel.value;
          if (!a || !b || a === b) { BS.toast('Выберите две разные записи'); return; }
          BS.Store.update((s) => {
            s.loreLinks.push({
              id: BS.uid('llink'), from: a, to: b,
              type: modal.querySelector('#ll-type').value,
              description: modal.querySelector('#ll-desc').value.trim()
            });
          });
          close();
          BS.toast('Связь добавлена');
        });
      }
    });
  }

  BS.registerView({
    id: 'lore', label: 'Лор', icon: '📖',
    mount(el) { container = el; },
    render,
    setMode(next) { mode = next; },
    select(id, nextMode) {
      if (nextMode) mode = nextMode;
      category = 'Все';
      BS.Store.update((s) => { s.settings.activeLoreId = id; }, 'quiet');
      BS.navigate('lore');
    }
  });
})(window.BS);
