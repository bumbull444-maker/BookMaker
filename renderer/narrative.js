(function (BS) {
  'use strict';

  let container = null;
  let mode = 'board'; // board | curve | map
  let selectedBeatId = null;

  function orderedBeats(state) {
    const out = [];
    state.acts.forEach((act) => state.beats.filter((b) => b.actId === act.id).forEach((b) => out.push(b)));
    return out;
  }

  function chapterTitle(state, id) {
    const found = id && BS.findChapter(state, id);
    return found ? found.chapter.title : '';
  }

  function renderBoard(state) {
    return '<div class="acts-board">' + state.acts.map((act, ai) => {
      const beats = state.beats.filter((b) => b.actId === act.id);
      return '<div class="act-column" data-act="' + BS.esc(act.id) + '">' +
        '<div class="act-head"><span class="part-num">' + (ai + 1) + '</span><h3>' + BS.esc(act.title) + '</h3>' +
          '<span class="chip">' + beats.length + '</span>' +
          '<button class="btn btn-icon btn-ghost" data-edit-act="' + BS.esc(act.id) + '" title="Переименовать акт">✎</button>' +
          '<button class="btn btn-icon btn-ghost" data-add-beat="' + BS.esc(act.id) + '" title="Добавить узел">＋</button>' +
        '</div>' +
        '<div class="act-list" data-act-list="' + BS.esc(act.id) + '">' +
          (beats.length ? beats.map((b) => {
            const ch = chapterTitle(state, b.chapterId);
            const chs = (b.characterIds || []).map((id) => BS.byId(state.characters, id)).filter(Boolean);
            return '<div class="beat-card" data-beat="' + BS.esc(b.id) + '">' +
              '<div class="beat-top"><span class="chip chip-accent">' + BS.esc(b.type) + '</span><span class="hint">' + (b.tension || 5) + '/10</span></div>' +
              '<div class="beat-title">' + BS.esc(b.title) + '</div>' +
              (b.description ? '<div class="beat-desc">' + BS.esc(b.description.slice(0, 150)) + (b.description.length > 150 ? '…' : '') + '</div>' : '') +
              '<div class="beat-footer">' +
                (ch ? '<span class="chip chip-blue">' + BS.esc(ch) + '</span>' : '') +
                chs.slice(0, 2).map((c) => '<span class="chip">' + BS.esc(c.name) + '</span>').join('') +
                '<span class="tension-dot" style="margin-left:auto">Напряжение <span class="tension-bar"><i style="width:' + (b.tension || 5) * 10 + '%"></i></span></span>' +
              '</div>' +
            '</div>';
          }).join('') : '<div class="hint" style="padding:10px;text-align:center">Перетащите сюжетный узел сюда</div>') +
        '</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  function renderCurve(state) {
    const ordered = orderedBeats(state);
    const W = 1000, H = 300, left = 50, right = 30, top = 30, bottom = 52;
    const innerW = W - left - right, innerH = H - top - bottom;
    const xAt = (i) => left + (ordered.length > 1 ? i * innerW / (ordered.length - 1) : innerW / 2);
    const yAt = (t) => top + innerH - (Math.max(0, Math.min(10, Number(t) || 5)) / 10) * innerH;

    let grid = '';
    for (let v = 0; v <= 10; v += 2) {
      const y = yAt(v);
      grid += '<line x1="' + left + '" y1="' + y + '" x2="' + (W - right) + '" y2="' + y + '" stroke="#2c3140" stroke-width="1" />' +
        '<text x="' + (left - 10) + '" y="' + (y + 4) + '" text-anchor="end" fill="#6f7583" font-size="10">' + v + '</text>';
    }
    const points = ordered.map((b, i) => xAt(i) + ',' + yAt(b.tension)).join(' ');
    let nodes = '';
    ordered.forEach((b, i) => {
      const x = xAt(i), y = yAt(b.tension);
      nodes += '<g class="graph-node" data-curve-beat="' + BS.esc(b.id) + '">' +
        '<circle cx="' + x + '" cy="' + y + '" r="8" fill="' + BS.esc(BS.BEAT_TYPES.indexOf(b.type) % 2 ? '#7aa7d9' : '#d8a25e') + '" stroke="#14161c" stroke-width="2" />' +
        '<text x="' + x + '" y="' + (H - 26) + '" text-anchor="middle" fill="#a2a6b2" font-size="10">' + BS.esc((i + 1) + '. ' + b.title.slice(0, 18)) + '</text>' +
        '<text x="' + x + '" y="' + (y - 14) + '" text-anchor="middle" fill="#e8e6e1" font-size="10">' + BS.esc(b.tension) + '</text>' +
        '</g>';
    });

    return '<div class="curve-wrap">' +
      '<div class="row-between" style="max-width:1100px;margin-bottom:12px"><div>' +
        '<h3 style="margin:0">Линия напряжения</h3><div class="hint">Нажмите на точку, чтобы изменить узел или уровень напряжения</div>' +
      '</div><span class="chip chip-accent">' + ordered.length + ' узлов · ' + state.acts.length + ' актов</span></div>' +
      (ordered.length ? '<svg class="curve-svg" viewBox="0 0 ' + W + ' ' + H + '">' +
        grid +
        '<polyline fill="none" stroke="#d8a25e" stroke-width="2.5" stroke-linejoin="round" points="' + points + '" />' +
        nodes +
      '</svg>' : '<div class="empty-state"><div class="big">📈</div><div>Добавьте сюжетные узлы, чтобы увидеть линию напряжения</div></div>') +
    '</div>';
  }

  function linkColor(type) {
    return type === 'Флешбэк' ? '#a58bd0' :
      type === 'Отсылка' ? '#7aa7d9' :
      type === 'Параллельно' ? '#7dbb94' :
      type === 'Противоречит' ? '#d47c7c' : '#d8a25e';
  }

  function renderMap(state) {
    const host = container.querySelector('#beat-map-host');
    if (!host) return;
    const box = host.getBoundingClientRect();
    const W = Math.max(900, Math.round(box.width || 900));
    const H = Math.max(500, Math.round(box.height || 500));
    const ordered = orderedBeats(state);
    const pos = new Map();
    ordered.forEach((b, i) => {
      let x = Number(b.x), y = Number(b.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        x = 40 + (i % 3) * 240;
        y = 55 + Math.floor(i / 3) * 125 + (i % 2) * 28;
      }
      pos.set(b.id, { x, y });
    });

    let edges = '';
    (state.beatLinks || []).forEach((link) => {
      const a = pos.get(link.from), b = pos.get(link.to);
      if (!a || !b) return;
      const color = linkColor(link.type);
      const ax = a.x + 95, ay = a.y + 36, bx = b.x + 95, by = b.y + 36;
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      edges += '<line x1="' + ax + '" y1="' + ay + '" x2="' + bx + '" y2="' + by + '" ' +
        'stroke="' + color + '" stroke-width="1.8" ' + (link.type === 'Флешбэк' ? 'stroke-dasharray="6 4"' : '') +
        ' marker-end="url(#beat-arrow)" opacity="0.85" />' +
        '<text class="graph-edge-label" x="' + mx + '" y="' + (my - 8) + '" text-anchor="middle">' + BS.esc(link.type) + '</text>';
    });

    let nodes = '';
    ordered.forEach((b, idx) => {
      const p = pos.get(b.id);
      const act = BS.byId(state.acts, b.actId);
      const title = b.title.length > 26 ? b.title.slice(0, 25) + '…' : b.title;
      nodes += '<g class="graph-node" data-mbeat="' + BS.esc(b.id) + '" transform="translate(' + p.x + ',' + p.y + ')">' +
        '<rect class="graph-card-rect ' + (selectedBeatId === b.id ? 'selected' : '') + '" width="190" height="72" rx="9" />' +
        '<text class="graph-card-title" x="12" y="20">№' + (idx + 1) + ' ' + BS.esc(title) + '</text>' +
        '<text class="graph-card-sub" x="12" y="40">' + BS.esc([act ? act.title : '', b.type].join(' · ')) + '</text>' +
        '<text class="graph-card-sub" x="12" y="58">Напряжение: ' + BS.esc(b.tension) + '/10</text>' +
        '</g>';
    });

    host.innerHTML =
      '<svg class="graph-svg" id="beat-svg" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<defs><marker id="beat-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M 0 0 L 10 5 L 0 10 z" fill="#8b93a6" /></marker></defs>' +
        '<g id="beat-edges">' + edges + '</g>' +
        '<g id="beat-nodes">' + nodes + '</g>' +
      '</svg>' +
      '<div class="graph-toolbar">' +
        '<button class="btn btn-sm" data-action="chrono-layout">⟶ По хронологии</button>' +
        '<button class="btn btn-sm btn-primary" data-action="add-blink">＋ Связь узлов</button>' +
      '</div>' +
      '<div class="graph-help">Узлы расположены в порядке повествования · перетаскивайте карточки · двойной клик открывает узел</div>';

    bindMapDrag(state);
    BS.on(host, '[data-action="chrono-layout"]', 'click', applyChronoLayout);
    BS.on(host, '[data-action="add-blink"]', 'click', () => openLinkModal());
  }

  function redrawBeatEdges(state) {
    const edges = container.querySelector('#beat-edges');
    if (!edges) return;
    const pos = new Map(state.beats.map((b) => [b.id, { x: Number(b.x) || 0, y: Number(b.y) || 0 }]));
    edges.innerHTML = (state.beatLinks || []).map((link) => {
      const a = pos.get(link.from), b = pos.get(link.to);
      if (!a || !b) return '';
      const color = linkColor(link.type);
      return '<line x1="' + (a.x + 95) + '" y1="' + (a.y + 36) + '" x2="' + (b.x + 95) + '" y2="' + (b.y + 36) + '" ' +
        'stroke="' + color + '" stroke-width="1.8" ' + (link.type === 'Флешбэк' ? 'stroke-dasharray="6 4"' : '') +
        ' marker-end="url(#beat-arrow)" opacity="0.85" />' +
        '<text class="graph-edge-label" x="' + ((a.x + b.x) / 2 + 95) + '" y="' + ((a.y + b.y) / 2 + 28) + '" text-anchor="middle">' + BS.esc(link.type) + '</text>';
    }).join('');
  }

  function bindMapDrag(state) {
    const svg = container.querySelector('#beat-svg');
    if (!svg) return;
    const toSvg = (e) => {
      const rect = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      return { x: (e.clientX - rect.left) * vb.width / rect.width, y: (e.clientY - rect.top) * vb.height / rect.height };
    };
    svg.querySelectorAll('[data-mbeat]').forEach((g) => {
      g.addEventListener('pointerdown', (e) => {
        const id = g.getAttribute('data-mbeat');
        g.setPointerCapture(e.pointerId);
        const item = BS.byId(BS.Store.state.beats, id);
        if (!item) return;
        const offset = toSvg(e);
        const shift = { dx: (Number(item.x) || 0) - offset.x, dy: (Number(item.y) || 0) - offset.y };
        let moved = false;
        const onMove = (ev) => {
          const p = toSvg(ev);
          const nx = Math.max(8, Math.round(p.x + shift.dx)), ny = Math.max(8, Math.round(p.y + shift.dy));
          moved = true;
          g.setAttribute('transform', 'translate(' + nx + ',' + ny + ')');
          BS.Store.state.beats.forEach((b) => { if (b.id === id) { b.x = nx; b.y = ny; } });
          redrawBeatEdges(BS.Store.state);
        };
        const onUp = () => {
          g.removeEventListener('pointermove', onMove);
          g.removeEventListener('pointerup', onUp);
          if (moved) BS.Store.scheduleSave();
          else { selectedBeatId = id; render(); }
        };
        g.addEventListener('pointermove', onMove);
        g.addEventListener('pointerup', onUp);
      });
      g.addEventListener('dblclick', () => openBeatModal(g.getAttribute('data-mbeat')));
    });
  }

  function applyChronoLayout() {
    BS.Store.update((s) => {
      orderedBeats(s).forEach((b, i) => {
        b.x = 40 + (i % 3) * 240;
        b.y = 55 + Math.floor(i / 3) * 125 + (i % 2) * 28;
      });
    });
    render();
    BS.toast('Узлы выстроены в хронологическом порядке');
  }

  function render() {
    const state = BS.Store.state;
    const links = state.beatLinks || [];
    container.innerHTML =
      '<div class="section-header">' +
        '<div><h2>Структура повествования</h2><div class="section-sub">' + state.beats.length + ' сюжетных узлов · ' + links.length + ' связей между участками книги</div></div>' +
        '<div class="header-actions">' +
          '<button class="tab-btn ' + (mode === 'board' ? 'active' : '') + '" data-mode="board">Акты и узлы</button>' +
          '<button class="tab-btn ' + (mode === 'curve' ? 'active' : '') + '" data-mode="curve">Линия напряжения</button>' +
          '<button class="tab-btn ' + (mode === 'map' ? 'active' : '') + '" data-mode="map">Карта связей</button>' +
          '<button class="btn" data-action="templates" title="Добавить структуру: три акта, путешествие героя, Save the Cat">📐 Шаблоны</button>' +
          '<button class="btn" data-action="add-act">＋ Акт</button>' +
          '<button class="btn btn-primary" data-action="add-beat">＋ Узел</button>' +
        '</div>' +
      '</div>' +
      (mode === 'board' ? renderBoard(state) : mode === 'curve' ? renderCurve(state) :
        '<div class="split">' +
          '<div class="graph-wrap" id="beat-map-host"></div>' +
          '<aside class="structure-detail">' +
            '<div class="row-between" style="margin-bottom:10px"><h3 style="margin:0;font-size:13.5px">Связи узлов (' + links.length + ')</h3>' +
              '<button class="btn btn-sm btn-primary" data-action="add-blink">＋</button></div>' +
            '<div class="hint" style="margin-bottom:12px">Показывают, какие участки книги связаны и в каком порядке: «Приводит к», «Флешбэк», «Отсылка».</div>' +
            (links.length ? links.map((link) => {
              const a = BS.byId(state.beats, link.from), b = BS.byId(state.beats, link.to);
              return '<div class="rel-item" data-blink-row="' + BS.esc(link.id) + '">' +
                '<div style="flex:1;min-width:0"><span class="rel-badge" style="border-left:3px solid ' + linkColor(link.type) + '">' + BS.esc(link.type) + '</span>' +
                  '<div class="card-text" style="margin-top:5px"><b>' + BS.esc(a ? a.title : '—') + '</b> → <b>' + BS.esc(b ? b.title : '—') + '</b></div>' +
                  (link.description ? '<div class="card-text">' + BS.esc(link.description) + '</div>' : '') +
                '</div>' +
                '<button class="btn btn-icon btn-ghost" data-del-blink="' + BS.esc(link.id) + '" title="Удалить связь">✕</button>' +
              '</div>';
            }).join('') : '<div class="hint">Связей пока нет. Нажмите «＋», чтобы связать два участка сюжета.</div>') +
          '</aside>' +
        '</div>');

    BS.on(container, '[data-mode]', 'click', (e) => { mode = e.currentTarget.getAttribute('data-mode'); render(); });
    BS.on(container, '[data-action="add-beat"]', 'click', () => openBeatModal(null, BS.Store.state.acts[0] ? BS.Store.state.acts[0].id : null));
    BS.on(container, '[data-add-beat]', 'click', (e) => openBeatModal(null, e.currentTarget.getAttribute('data-add-beat')));
    BS.on(container, '[data-action="add-act"]', 'click', addAct);
    BS.on(container, '[data-action="templates"]', 'click', () => BS.writing.openTemplates());
    BS.on(container, '[data-edit-act]', 'click', (e) => openActModal(e.currentTarget.getAttribute('data-edit-act')));
    BS.on(container, '[data-beat]', 'click', (e) => openBeatModal(e.currentTarget.getAttribute('data-beat')));
    BS.on(container, '[data-curve-beat]', 'click', (e) => openBeatModal(e.currentTarget.getAttribute('data-curve-beat')));
    BS.on(container, '[data-action="add-blink"]', 'click', () => openLinkModal());
    BS.on(container, '[data-action="chrono-layout"]', 'click', applyChronoLayout);
    BS.on(container, '[data-del-blink]', 'click', (e) => {
      const id = e.currentTarget.getAttribute('data-del-blink');
      BS.Store.update((s) => { s.beatLinks = s.beatLinks.filter((l) => l.id !== id); });
      BS.toast('Связь удалена');
    });

    if (mode === 'map') {
      renderMap(state);
    } else if (mode === 'board') {
      container.querySelectorAll('.act-list').forEach((list) => {
        BS.bindDragList(list, '.beat-card', (el) => el.getAttribute('data-beat'), (dragId, targetId, position) => {
          const actId = list.getAttribute('data-act-list');
          BS.Store.update((s) => {
            const idx = s.beats.findIndex((b) => b.id === dragId);
            if (idx < 0) return;
            const [beat] = s.beats.splice(idx, 1);
            beat.actId = actId;
            const targetIdx = s.beats.findIndex((b) => b.id === targetId);
            if (targetIdx < 0) s.beats.push(beat);
            else s.beats.splice(targetIdx + (position === 'after' ? 1 : 0), 0, beat);
          });
        });
        list.addEventListener('dragover', (e) => { if (e.target === list) e.preventDefault(); });
        list.addEventListener('drop', (e) => {
          if (e.target !== list) return;
          e.preventDefault();
          const dragId = e.dataTransfer.getData('text/plain');
          if (!dragId) return;
          BS.Store.update((s) => {
            const beat = BS.byId(s.beats, dragId);
            if (beat) beat.actId = list.getAttribute('data-act-list');
          });
        });
      });
    }
  }

  function addAct() {
    BS.Store.update((s) => {
      s.acts.push({ id: BS.uid('act'), title: 'Акт ' + (s.acts.length + 1), description: '' });
    });
    BS.toast('Акт добавлен');
  }

  function openActModal(id) {
    const act = BS.byId(BS.Store.state.acts, id);
    if (!act) return;
    BS.modal({
      title: 'Акт',
      body: '<div class="field"><label class="field-label">Название</label><input id="act-title" class="input" value="' + BS.esc(act.title) + '" /></div>' +
        '<div class="field"><label class="field-label">Описание</label><textarea id="act-desc" class="textarea">' + BS.esc(act.description || '') + '</textarea></div>',
      footer: '<button class="btn btn-danger" data-del style="margin-right:auto">Удалить акт</button>' +
        '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Сохранить</button>',
      onMount(modal, close) {
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          BS.Store.update((s) => {
            const target = BS.byId(s.acts, id);
            if (target) {
              target.title = modal.querySelector('#act-title').value.trim() || 'Акт';
              target.description = modal.querySelector('#act-desc').value.trim();
            }
          });
          close();
        });
        modal.querySelector('[data-del]').addEventListener('click', () => {
          close();
          BS.confirm('Удалить акт?', 'Узлы этого акта будут перенесены в первый оставшийся акт.').then((ok) => {
            if (!ok) return;
            BS.Store.update((s) => {
              if (s.acts.length <= 1) return;
              const fallback = s.acts.find((a) => a.id !== id);
              s.beats.forEach((b) => { if (b.actId === id) b.actId = fallback.id; });
              s.acts = s.acts.filter((a) => a.id !== id);
            });
          });
        });
      }
    });
  }

  function openBeatModal(id, actId) {
    const state = BS.Store.state;
    const beat = id ? BS.byId(state.beats, id) : null;
    const currentAct = beat ? beat.actId : (actId || state.acts[0] ? actId || state.acts[0].id : null);
    if (!currentAct) { BS.toast('Сначала создайте акт'); return; }
    const chapters = BS.allChapters(state).map((x) => ({ value: x.chapter.id, label: x.part.title + ' / ' + x.chapter.title }));

    BS.modal({
      title: beat ? 'Сюжетный узел' : 'Новый сюжетный узел',
      body: '<div class="field"><label class="field-label">Название</label><input id="beat-title" class="input" value="' + BS.esc(beat ? beat.title : '') + '" placeholder="Например: Поворот в Архиве" /></div>' +
        '<div class="field-row">' +
          '<div class="field"><label class="field-label">Акт</label><select id="beat-act" class="select">' +
            BS.selectOptions(state.acts.map((a) => ({ value: a.id, label: a.title })), currentAct) + '</select></div>' +
          '<div class="field"><label class="field-label">Тип узла</label><select id="beat-type" class="select">' +
            BS.selectOptions(BS.BEAT_TYPES, beat ? beat.type : 'Конфликт') + '</select></div>' +
        '</div>' +
        '<div class="field"><label class="field-label">Описание</label><textarea id="beat-desc" class="textarea" style="min-height:110px">' + BS.esc(beat ? beat.description : '') + '</textarea></div>' +
        '<div class="field"><label class="field-label">Напряжение: <span id="beat-tension-val">' + (beat ? beat.tension : 5) + '</span> / 10</label>' +
          '<input id="beat-tension" type="range" min="0" max="10" step="1" value="' + (beat ? beat.tension : 5) + '" /></div>' +
        '<div class="field"><label class="field-label">Связанная глава</label><select id="beat-chapter" class="select">' +
          '<option value="">Не привязана</option>' + BS.selectOptions(chapters, beat ? beat.chapterId : '') + '</select></div>' +
        '<div class="field"><label class="field-label">Участники</label><div class="link-chips" id="beat-chars">' +
          state.characters.map((c) => {
            const on = beat && (beat.characterIds || []).includes(c.id);
            return '<button type="button" class="link-toggle ' + (on ? 'on' : '') + '" data-bchar="' + BS.esc(c.id) + '">' + BS.esc(c.name) + '</button>';
          }).join('') + '</div></div>',
      footer: (beat ? '<button class="btn btn-danger" data-del style="margin-right:auto">Удалить</button>' : '') +
        '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Сохранить</button>',
      onMount(modal, close) {
        const slider = modal.querySelector('#beat-tension');
        slider.addEventListener('input', () => { modal.querySelector('#beat-tension-val').textContent = slider.value; });
        modal.querySelectorAll('[data-bchar]').forEach((btn) => btn.addEventListener('click', () => btn.classList.toggle('on')));

        modal.querySelector('[data-ok]').addEventListener('click', () => {
          const title = modal.querySelector('#beat-title').value.trim() || 'Новый узел';
          const act = modal.querySelector('#beat-act').value;
          const type = modal.querySelector('#beat-type').value;
          const description = modal.querySelector('#beat-desc').value.trim();
          const tension = Number(slider.value);
          const chapterId = modal.querySelector('#beat-chapter').value;
          const characterIds = Array.from(modal.querySelectorAll('[data-bchar].on')).map((b) => b.getAttribute('data-bchar'));
          BS.Store.update((s) => {
            if (beat) {
              Object.assign(beat, { title, actId: act, type, description, tension, chapterId, characterIds });
            } else {
              s.beats.push({
                id: BS.uid('beat'), title, actId: act, type, description, tension, chapterId, characterIds,
                x: 40 + (s.beats.length % 3) * 240, y: 55 + Math.floor(s.beats.length / 3) * 125
              });
            }
          });
          close();
        });
        if (beat) {
          modal.querySelector('[data-del]').addEventListener('click', () => {
            close();
            BS.confirm('Удалить узел?', '«' + beat.title + '» и его связи будут удалены.').then((ok) => {
              if (!ok) return;
              BS.Store.update((s) => {
                s.beats = s.beats.filter((b) => b.id !== beat.id);
                s.beatLinks = s.beatLinks.filter((l) => l.from !== beat.id && l.to !== beat.id);
              });
            });
          });
        }
      }
    });
  }

  function openLinkModal() {
    const state = BS.Store.state;
    const ordered = orderedBeats(state);
    if (ordered.length < 2) { BS.toast('Для связи нужно минимум два узла'); return; }
    BS.modal({
      title: 'Связь между участками сюжета',
      body: '<div class="field"><label class="field-label">От узла</label><select id="bl-from" class="select">' +
          BS.selectOptions(ordered.map((b, i) => ({ value: b.id, label: '№' + (i + 1) + ' ' + b.title })), selectedBeatId || ordered[0].id) + '</select></div>' +
        '<div class="field"><label class="field-label">К узлу</label><select id="bl-to" class="select">' +
          BS.selectOptions(ordered.map((b, i) => ({ value: b.id, label: '№' + (i + 1) + ' ' + b.title })), ordered[1].id) + '</select></div>' +
        '<div class="field"><label class="field-label">Тип связи</label><select id="bl-type" class="select">' +
          BS.selectOptions(BS.BEAT_LINK_TYPES, 'Приводит к') + '</select></div>' +
        '<div class="field"><label class="field-label">Пояснение</label><textarea id="bl-desc" class="textarea" placeholder="Как эти участки связаны по сюжету или хронологии"></textarea></div>',
      footer: '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Создать связь</button>',
      onMount(modal, close) {
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          const from = modal.querySelector('#bl-from').value;
          const to = modal.querySelector('#bl-to').value;
          if (from === to) { BS.toast('Выберите два разных узла'); return; }
          BS.Store.update((s) => {
            s.beatLinks.push({
              id: BS.uid('blink'), from, to,
              type: modal.querySelector('#bl-type').value,
              description: modal.querySelector('#bl-desc').value.trim()
            });
          });
          close();
          BS.toast('Связь добавлена');
        });
      }
    });
  }

  BS.registerView({
    id: 'narrative', label: 'Повествование', icon: '📈',
    mount(el) { container = el; },
    render,
    setMode(next) { mode = next; }
  });
})(window.BS);
