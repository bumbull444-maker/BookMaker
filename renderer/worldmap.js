(function (BS) {
  'use strict';

  const MAP_W = 1000;
  const MAP_H = 700;
  const BACKGROUNDS = [
    { id: 'parchment', label: 'Пергамент' },
    { id: 'sea', label: 'Море и суша' },
    { id: 'night', label: 'Ночная карта' },
    { id: 'grid', label: 'Сетка' },
    { id: 'blank', label: 'Чистый лист' }
  ];
  const PALETTE = ['#6e5b42', '#a46a2e', '#d8a25e', '#a58bd0', '#7aa7d9', '#7dbb94', '#d47c7c', '#4b5366', '#f2ead9'];

  let container = null;
  let tool = 'select'; // select | brush | eraser | region | marker | route
  let brushColor = '#6e5b42';
  let brushWidth = 2.5;
  let regionColor = '#a58bd0';
  let routeType = 'Дорога';
  let selected = null; // { kind: 'marker'|'region'|'route'|'stroke', id }
  let zoom = 1;
  let pan = { x: 0, y: 0 };
  let pendingRegion = [];
  let routeStart = null;
  let drag = null;

  function wm() {
    return BS.Store.state.worldMap;
  }

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function r1(v) { return Math.round(v * 10) / 10; }

  function svgPoint(e) {
    const svg = container.querySelector('#worldmap-svg');
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const local = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: (local.x - pan.x) / zoom, y: (local.y - pan.y) / zoom };
  }

  function pathFromPoints(points) {
    if (!points || !points.length) return '';
    return points.map((p, i) => (i ? 'L' : 'M') + r1(p[0]) + ' ' + r1(p[1])).join(' ');
  }

  function polygonPoints(points) {
    return (points || []).map((p) => r1(p[0]) + ',' + r1(p[1])).join(' ');
  }

  function centroid(points) {
    if (!points || !points.length) return { x: MAP_W / 2, y: MAP_H / 2 };
    const sum = points.reduce((a, p) => ({ x: a.x + p[0], y: a.y + p[1] }), { x: 0, y: 0 });
    return { x: sum.x / points.length, y: sum.y / points.length };
  }

  function backgroundMarkup(bg, image) {
    let out = '';
    if (bg === 'custom' && image) {
      out = '<rect width="' + MAP_W + '" height="' + MAP_H + '" fill="#ffffff" />' +
        '<image href="' + BS.esc(image) + '" x="0" y="0" width="' + MAP_W + '" height="' + MAP_H + '" preserveAspectRatio="xMidYMid slice" />';
    } else if (bg === 'parchment') {
      out = '<rect width="' + MAP_W + '" height="' + MAP_H + '" fill="#f3ead7" />' +
        '<rect x="18" y="18" width="' + (MAP_W - 36) + '" height="' + (MAP_H - 36) + '" fill="none" stroke="#c8b99b" stroke-width="1.5" />' +
        '<rect x="25" y="25" width="' + (MAP_W - 50) + '" height="' + (MAP_H - 50) + '" fill="none" stroke="#d8ccb2" stroke-width="0.8" />' +
        '<path d="M0 0 L1000 0 L1000 270 Q860 250 770 310 Q650 370 560 330 Q450 290 360 350 Q220 430 0 390 Z" fill="#dbe7ea" opacity="0.72" />' +
        '<path d="M0 0 L1000 0 L1000 270 Q860 250 770 310 Q650 370 560 330 Q450 290 360 350 Q220 430 0 390" fill="none" stroke="#a9c2c9" stroke-width="1.5" opacity="0.8" />' +
        '<g opacity="0.4" stroke="#a9c2c9" stroke-width="1" fill="none">' +
        '<path d="M60 80 q18 -8 36 0 t36 0" /><path d="M120 160 q18 -8 36 0 t36 0" />' +
        '<path d="M700 90 q18 -8 36 0 t36 0" /><path d="M820 180 q18 -8 36 0 t36 0" /></g>';
    } else if (bg === 'sea') {
      out = '<rect width="' + MAP_W + '" height="' + MAP_H + '" fill="#cfe4ea" />' +
        '<path d="M120 40 Q250 120 380 90 Q480 70 540 170 Q650 220 760 160 Q900 120 970 240 L970 650 Q840 610 740 660 Q580 690 460 620 Q300 580 180 640 Q80 600 40 500 Z" fill="#e4e2c8" stroke="#a9ac8b" stroke-width="2" />';
    } else if (bg === 'night') {
      out = '<rect width="' + MAP_W + '" height="' + MAP_H + '" fill="#1a202c" />' +
        '<path d="M0 0 L1000 0 L1000 260 Q820 230 700 300 Q540 380 380 320 Q180 260 0 370 Z" fill="#243a4a" />' +
        '<path d="M0 0 L1000 0 L1000 260 Q820 230 700 300 Q540 380 380 320 Q180 260 0 370" fill="none" stroke="#4d7288" stroke-width="1.5" />' +
        '<rect x="18" y="18" width="' + (MAP_W - 36) + '" height="' + (MAP_H - 36) + '" fill="none" stroke="#3a4658" stroke-width="1" />';
    } else if (bg === 'grid') {
      out = '<rect width="' + MAP_W + '" height="' + MAP_H + '" fill="#f7f6f2" />';
      for (let x = 0; x <= MAP_W; x += 50) out += '<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + MAP_H + '" stroke="' + (x % 100 ? '#e6e4dc' : '#d4d1c6') + '" stroke-width="1" />';
      for (let y = 0; y <= MAP_H; y += 50) out += '<line x1="0" y1="' + y + '" x2="' + MAP_W + '" y2="' + y + '" stroke="' + (y % 100 ? '#e6e4dc' : '#d4d1c6') + '" stroke-width="1" />';
    } else {
      out = '<rect width="' + MAP_W + '" height="' + MAP_H + '" fill="#faf9f6" />';
    }
    // Компас-роза в углу
    const ink = bg === 'night' ? '#7d90a8' : '#8c7c63';
    out += '<g transform="translate(935,635)" opacity="0.65" fill="none" stroke="' + ink + '" stroke-width="1.2">' +
      '<circle r="27" /><circle r="19" stroke-dasharray="2 3" />' +
      '<path d="M0 -34 L5 -6 L0 0 L-5 -6 Z" fill="' + ink + '" />' +
      '<path d="M0 34 L5 6 L0 0 L-5 6 Z" /><path d="M-34 0 L-6 -5 L0 0 L-6 5 Z" /><path d="M34 0 L6 -5 L0 0 L6 5 Z" />' +
      '<text y="-40" text-anchor="middle" font-size="11" fill="' + ink + '" stroke="none" font-weight="bold">С</text>' +
      '</g>';
    return out;
  }

  function isSel(kind, id) {
    return !!(selected && selected.kind === kind && selected.id === id);
  }

  function regionMarkup(reg) {
    const c = centroid(reg.points);
    const sel = isSel('region', reg.id);
    const stroke = sel ? '#d8a25e' : (reg.color || '#a58bd0');
    return '<g data-region="' + BS.esc(reg.id) + '" class="wm-item">' +
      '<polygon points="' + polygonPoints(reg.points) + '" fill="' + BS.esc(reg.color || '#a58bd0') + '" fill-opacity="' + (sel ? 0.3 : 0.19) +
        '" stroke="' + BS.esc(stroke) + '" stroke-width="' + (sel ? 2.6 : 1.6) + '" stroke-dasharray="' + (sel ? '6 4' : '') + '" />' +
      (reg.title ? '<text x="' + r1(c.x) + '" y="' + r1(c.y) + '" text-anchor="middle" class="wm-region-label">' + BS.esc(reg.title) + '</text>' : '') +
      '</g>';
  }

  function strokeMarkup(st) {
    const sel = isSel('stroke', st.id);
    return '<path data-stroke="' + BS.esc(st.id) + '" class="wm-item wm-stroke" d="' + pathFromPoints(st.points) + '" ' +
      'fill="none" stroke="' + BS.esc(sel ? '#d8a25e' : (st.color || '#6e5b42')) + '" stroke-width="' + (Number(st.width) || 2) + '" ' +
      'stroke-linecap="round" stroke-linejoin="round" />';
  }

  function routeMarkup(route, markers) {
    const a = BS.byId(markers, route.from), b = BS.byId(markers, route.to);
    if (!a || !b) return '';
    const sel = isSel('route', route.id);
    let dash = '';
    let color = '#6e5b42';
    if (route.type === 'Морской путь') { dash = '9 5'; color = '#4b86a6'; }
    else if (route.type === 'Граница') { dash = '3 4'; color = '#a46a2e'; }
    else if (route.type === 'Связь') { dash = '2 5'; color = '#7e8799'; }
    const mx = (Number(a.x) + Number(b.x)) / 2, my = (Number(a.y) + Number(b.y)) / 2;
    return '<g data-route="' + BS.esc(route.id) + '" class="wm-item">' +
      '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="transparent" stroke-width="14" />' +
      '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="' + (sel ? '#d8a25e' : color) +
        '" stroke-width="' + (sel ? 3 : 2) + '" stroke-dasharray="' + dash + '" />' +
      (route.label ? '<text x="' + r1(mx) + '" y="' + r1(my - 6) + '" text-anchor="middle" class="wm-route-label">' + BS.esc(route.label) + '</text>' : '') +
      '</g>';
  }

  function markerMarkup(m) {
    const sel = isSel('marker', m.id);
    const col = m.color || '#d8a25e';
    const isStart = routeStart === m.id;
    return '<g data-marker="' + BS.esc(m.id) + '" class="wm-item wm-marker" transform="translate(' + r1(m.x) + ',' + r1(m.y) + ')">' +
      (sel || isStart ? '<circle r="18" fill="none" stroke="' + (isStart ? '#4b86a6' : '#d8a25e') + '" stroke-width="2" stroke-dasharray="4 3" data-ui="1" />' : '') +
      '<circle r="10" fill="' + BS.esc(col) + '" stroke="#2b2620" stroke-width="1.5" />' +
      '<circle r="3.2" fill="#2b2620" />' +
      '<text y="26" text-anchor="middle" class="wm-marker-label">' + BS.esc(m.title || 'Без названия') + '</text>' +
      (m.type ? '<text y="38" text-anchor="middle" class="wm-marker-type">' + BS.esc(m.type) + '</text>' : '') +
      '</g>';
  }

  function draftMarkup() {
    if (tool === 'region' && pendingRegion.length) {
      let out = '';
      if (pendingRegion.length > 1) {
        out += '<polyline points="' + polygonPoints(pendingRegion) + '" fill="none" stroke="' + BS.esc(regionColor) + '" stroke-width="2" stroke-dasharray="5 4" />';
      }
      if (pendingRegion.length > 2) {
        out += '<polygon points="' + polygonPoints(pendingRegion) + '" fill="' + BS.esc(regionColor) + '" fill-opacity="0.14" stroke="none" />';
      }
      out += pendingRegion.map((p) => '<circle cx="' + r1(p[0]) + '" cy="' + r1(p[1]) + '" r="4" fill="#faf8f3" stroke="' + BS.esc(regionColor) + '" stroke-width="2" />').join('');
      return out;
    }
    if (drag && drag.kind === 'brush' && drag.points.length > 1) {
      return '<path d="' + pathFromPoints(drag.points) + '" fill="none" stroke="' + BS.esc(drag.color) +
        '" stroke-width="' + drag.width + '" stroke-linecap="round" stroke-linejoin="round" />';
    }
    return '';
  }

  function drawLayers() {
    if (!container) return;
    const map = wm();
    const set = (id, html) => { const el = container.querySelector(id); if (el) el.innerHTML = html; };
    set('#wm-bg', backgroundMarkup(map.background, map.backgroundImage));
    set('#wm-regions', (map.regions || []).map(regionMarkup).join(''));
    set('#wm-strokes', (map.strokes || []).map(strokeMarkup).join(''));
    set('#wm-routes', (map.routes || []).map((r) => routeMarkup(r, map.markers || [])).join(''));
    set('#wm-markers', (map.markers || []).map(markerMarkup).join(''));
    set('#wm-draft', draftMarkup());
    applyView();
  }

  function applyView() {
    const content = container && container.querySelector('#wm-content');
    if (content) content.setAttribute('transform', 'translate(' + r1(pan.x) + ',' + r1(pan.y) + ') scale(' + zoom + ')');
    const label = container && container.querySelector('#wm-zoom-label');
    if (label) label.textContent = Math.round(zoom * 100) + '%';
  }

  function setZoom(next, pivot) {
    const old = zoom;
    zoom = clamp(Math.round(next * 100) / 100, 0.4, 3);
    if (pivot) {
      pan.x = pivot.x - (pivot.x - pan.x) * (zoom / old);
      pan.y = pivot.y - (pivot.y - pan.y) * (zoom / old);
    }
    applyView();
  }

  function toolsMarkup() {
    const items = [
      ['select', '↖', 'Выбор и перетаскивание'],
      ['brush', '✎', 'Свободное рисование кистью'],
      ['eraser', '⌫', 'Стереть штрих или область'],
      ['region', '⬠', 'Область: клики по углам, двойной клик завершает'],
      ['marker', '📍', 'Поставить метку'],
      ['route', '⇢', 'Маршрут: клик по двум меткам']
    ];
    return '<div class="map-tools-grid">' + items.map(([id, icon, title]) =>
      '<button class="map-tool ' + (tool === id ? 'active' : '') + '" data-tool="' + id + '" title="' + BS.esc(title) + '">' +
        '<span class="map-tool-icon">' + icon + '</span><span>' + ({
          select: 'Выбор', brush: 'Кисть', eraser: 'Ластик', region: 'Область', marker: 'Метка', route: 'Маршрут'
        }[id]) + '</span></button>'
    ).join('') + '</div>';
  }

  function optionsMarkup() {
    let out = '<div class="map-options">';
    if (tool === 'brush' || tool === 'region' || tool === 'eraser') {
      const color = tool === 'region' ? regionColor : brushColor;
      out += '<div class="field-label">' + (tool === 'region' ? 'Цвет области' : 'Цвет кисти') + '</div>' +
        '<div class="map-palette">' + PALETTE.map((c) =>
          '<button class="map-swatch ' + (color === c ? 'active' : '') + '" data-swatch="' + c + '" style="background:' + c + '" title="' + c + '"></button>'
        ).join('') + '<input type="color" class="map-color-input" data-map-color value="' + BS.esc(color) + '" /></div>';
    }
    if (tool === 'brush') {
      out += '<div class="field-label mt-sm">Толщина: <b id="wm-width-label">' + brushWidth + ' px</b></div>' +
        '<input type="range" id="wm-width" min="0.8" max="14" step="0.2" value="' + brushWidth + '" style="width:100%" />';
    }
    if (tool === 'route') {
      out += '<div class="field"><label class="field-label">Вид маршрута</label>' +
        '<select id="wm-route-type" class="select">' + BS.selectOptions(BS.ROUTE_TYPES, routeType) + '</select></div>' +
        '<div class="hint mt-sm">' + (routeStart ? 'Теперь нажмите на вторую метку.' : 'Нажмите на первую метку на карте.') + '</div>';
    }
    if (tool === 'region') {
      out += '<div class="hint mt-sm">Нажимайте точки контура. Двойной клик или «Завершить» замкнёт область · Esc отменит.</div>' +
        (pendingRegion.length ? '<div class="row gap-sm mt-sm"><button class="btn btn-sm btn-primary" data-action="finish-region">Завершить (' + pendingRegion.length + ')</button>' +
          '<button class="btn btn-sm" data-action="cancel-draft">Отмена</button></div>' : '');
    }
    out += '</div>';
    return out;
  }

  function objectsMarkup() {
    const map = wm();
    const list = [];
    (map.markers || []).forEach((m) => list.push({ kind: 'marker', id: m.id, title: m.title || 'Без названия', meta: m.type || 'Метка' }));
    (map.regions || []).forEach((r) => list.push({ kind: 'region', id: r.id, title: r.title || 'Без названия', meta: 'Область' }));
    (map.routes || []).forEach((r) => {
      const a = BS.byId(map.markers, r.from), b = BS.byId(map.markers, r.to);
      list.push({ kind: 'route', id: r.id, title: (a ? a.title : '?') + ' → ' + (b ? b.title : '?'), meta: r.type || 'Маршрут' });
    });
    (map.strokes || []).forEach((s, i) => list.push({ kind: 'stroke', id: s.id, title: 'Штрих ' + (i + 1), meta: (s.points || []).length + ' т.' }));
    return '<div class="side-head"><span>Объекты карты</span><span class="side-count">' + list.length + '</span></div>' +
      '<div class="map-objects">' + (list.length ? list.map((o) =>
        '<div class="map-object ' + (isSel(o.kind, o.id) ? 'active' : '') + '" data-select-item="' + o.kind + ':' + BS.esc(o.id) + '">' +
          '<span class="map-object-title">' + BS.esc(o.title) + '</span><span class="map-object-meta">' + BS.esc(o.meta) + '</span></div>'
      ).join('') : '<div class="hint" style="padding:10px">Пока пусто. Выберите инструмент и начните рисовать или ставить метки.</div>') + '</div>';
  }

  function inspectorMarkup() {
    const map = wm();
    if (!selected) {
      return '<div class="side-head"><span>Свойства</span></div>' +
        '<div class="map-inspector-empty">' +
          '<div class="big" style="font-size:26px;opacity:.5">🗺</div>' +
          '<div>Выберите объект на карте, чтобы изменить его название, тип, цвет или описание.</div>' +
          '<div class="divider"></div>' +
          '<div class="hint">Советы:<br>· «Выбор» перетаскивает метки<br>· «Кисть» рисует берега и границы<br>· «Область» строит регистрации по точкам<br>· «Маршрут» соединяет две метки<br>· Колесо мыши масштабирует карту, Alt+перетаскивание — сдвигает</div>' +
        '</div>';
    }

    const item = (map[selected.kind + 's'] || []).find((x) => x.id === selected.id);
    if (!item) { selected = null; return inspectorMarkup(); }
    let body = '';
    if (selected.kind === 'marker') {
      body =
        '<div class="field"><label class="field-label">Название</label><input class="input" data-mf="title" value="' + BS.esc(item.title) + '" /></div>' +
        '<div class="field"><label class="field-label">Тип метки (можно выбрать или вписать свой)</label>' +
          '<input class="input" list="wm-marker-types" data-mf="type" value="' + BS.esc(item.type || '') + '" placeholder="Город, Маяк…" />' +
          '<datalist id="wm-marker-types">' + BS.MARKER_TYPES.map((t) => '<option value="' + BS.esc(t) + '"></option>').join('') + '</datalist>' +
          '<div class="rel-presets">' + BS.MARKER_TYPES.slice(0, 6).map((t) =>
            '<button type="button" class="chip-btn" data-mtype="' + BS.esc(t) + '">' + BS.esc(t) + '</button>').join('') + '</div></div>' +
        '<div class="field"><label class="field-label">Цвет</label><input type="color" class="input" style="height:34px;padding:3px" data-mf="color" value="' + BS.esc(item.color || '#d8a25e') + '" /></div>' +
        '<div class="field"><label class="field-label">Описание</label><textarea class="textarea" style="min-height:90px" data-mf="description">' + BS.esc(item.description || '') + '</textarea></div>' +
        '<div class="field"><label class="field-label">Связать со статьёй лора</label><select class="select" data-mf="loreId">' +
          '<option value="">— Не связано —</option>' +
          BS.selectOptions((BS.Store.state.lore || []).map((l) => ({ value: l.id, label: l.title })), item.loreId || '') +
          '</select></div>' +
        '<div class="field-row"><div class="field"><label class="field-label">X</label><input class="input" type="number" data-mf="x" value="' + r1(item.x) + '" /></div>' +
        '<div class="field"><label class="field-label">Y</label><input class="input" type="number" data-mf="y" value="' + r1(item.y) + '" /></div></div>' +
        '<div class="row gap-sm mt-sm"><button class="btn btn-sm" data-action="route-from-selected">⇢ Маршрут отсюда</button></div>';
    } else if (selected.kind === 'region') {
      body =
        '<div class="field"><label class="field-label">Название области</label><input class="input" data-mf="title" value="' + BS.esc(item.title || '') + '" /></div>' +
        '<div class="field"><label class="field-label">Цвет заливки</label><input type="color" class="input" style="height:34px;padding:3px" data-mf="color" value="' + BS.esc(item.color || '#a58bd0') + '" /></div>' +
        '<div class="field"><label class="field-label">Заметка</label><textarea class="textarea" style="min-height:80px" data-mf="note">' + BS.esc(item.note || '') + '</textarea></div>' +
        '<div class="hint">' + (item.points || []).length + ' точек контура</div>';
    } else if (selected.kind === 'route') {
      body =
        '<div class="field"><label class="field-label">От метки</label><select class="select" data-mf="from">' +
          BS.selectOptions((map.markers || []).map((m) => ({ value: m.id, label: m.title })), item.from) + '</select></div>' +
        '<div class="field"><label class="field-label">До метки</label><select class="select" data-mf="to">' +
          BS.selectOptions((map.markers || []).map((m) => ({ value: m.id, label: m.title })), item.to) + '</select></div>' +
        '<div class="field"><label class="field-label">Вид маршрута</label>' +
          '<input class="input" list="wm-route-types" data-mf="type" value="' + BS.esc(item.type || '') + '" />' +
          '<datalist id="wm-route-types">' + BS.ROUTE_TYPES.map((t) => '<option value="' + BS.esc(t) + '"></option>').join('') + '</datalist></div>' +
        '<div class="field"><label class="field-label">Подпись на карте</label><input class="input" data-mf="label" value="' + BS.esc(item.label || '') + '" placeholder="Например: 72 шага" /></div>';
    } else if (selected.kind === 'stroke') {
      body =
        '<div class="field"><label class="field-label">Цвет</label><input type="color" class="input" style="height:34px;padding:3px" data-mf="color" value="' + BS.esc(item.color || '#6e5b42') + '" /></div>' +
        '<div class="field"><label class="field-label">Толщина</label><input class="input" type="number" step="0.5" min="0.5" max="30" data-mf="width" value="' + (Number(item.width) || 2) + '" /></div>' +
        '<div class="hint">' + (item.points || []).length + ' точек</div>';
    }

    return '<div class="side-head"><span>' + ({
      marker: 'Метка', region: 'Область', route: 'Маршрут', stroke: 'Штрих'
    }[selected.kind]) + '</span><button class="btn btn-icon btn-ghost" data-action="clear-selection" title="Снять выделение">✕</button></div>' +
      '<div class="map-inspector-body">' + body +
      '<button class="btn btn-danger btn-sm" style="width:100%;margin-top:14px" data-action="delete-selected">Удалить объект</button></div>';
  }

  function render() {
    if (!container) return;
    const map = wm();
    container.innerHTML =
      '<div class="section-header">' +
        '<div><h2>Карта мира</h2><div class="section-sub">' + BS.esc(map.title || 'Карта мира') +
          ' · ' + (map.markers || []).length + ' меток · ' + (map.regions || []).length + ' областей · ' +
          (map.routes || []).length + ' маршрутов · ' + (map.strokes || []).length + ' штрихов</div></div>' +
        '<div class="header-actions">' +
          '<select id="wm-bg-select" class="select" title="Фон карты">' + BS.selectOptions(
            BACKGROUNDS.map((b) => ({ value: b.id, label: b.label })).concat(map.backgroundImage ? [{ value: 'custom', label: 'Своя подложка' }] : []),
            map.background) + '</select>' +
          '<input id="wm-title" class="input" style="width:185px" value="' + BS.esc(map.title || '') + '" placeholder="Название карты" />' +
          '<button class="btn btn-ghost" data-action="upload-bg" title="Загрузить свою карту как подложку (PNG, JPG)">🖼 Подложка…</button>' +
          (map.backgroundImage ? '<button class="btn btn-ghost" data-action="remove-bg">Убрать подложку</button>' : '') +
          '<button class="btn btn-ghost" data-action="clear-map">Очистить</button>' +
          '<button class="btn btn-primary" data-action="export-png">↓ Экспорт PNG</button>' +
        '</div>' +
      '</div>' +
      '<div class="map-layout">' +
        '<aside class="map-side">' + toolsMarkup() + '<div class="divider"></div>' + optionsMarkup() +
          '<div class="divider"></div>' + objectsMarkup() + '</aside>' +
        '<div class="map-stage">' +
          '<div class="map-stage-bar">' +
            '<span class="map-tool-hint">' + ({
              select: 'Выбор: клик по объекту, перетаскивание меток, Alt+перетаскивание — сдвиг карты',
              brush: 'Кисть: зажмите и рисуйте на карте',
              eraser: 'Ластик: клик по штриху или области удаляет её',
              region: 'Область: кликайте углы, двойной клик завершает контур',
              marker: 'Метка: клик по карте ставит новую метку',
              route: 'Маршрут: клик по первой, затем по второй метке'
            }[tool]) + '</span>' +
            '<div class="row gap-sm">' +
              '<button class="btn btn-sm btn-ghost" data-action="zoom-out" title="Уменьшить">−</button>' +
              '<span id="wm-zoom-label" class="map-zoom-label">100%</span>' +
              '<button class="btn btn-sm btn-ghost" data-action="zoom-in" title="Увеличить">＋</button>' +
              '<button class="btn btn-sm btn-ghost" data-action="zoom-reset">Сброс</button>' +
            '</div>' +
          '</div>' +
          '<div class="map-canvas" id="wm-canvas">' +
            '<svg id="worldmap-svg" class="worldmap-svg" viewBox="0 0 ' + MAP_W + ' ' + MAP_H + '" xmlns="http://www.w3.org/2000/svg">' +
              '<g id="wm-bg"></g>' +
              '<g id="wm-content">' +
                '<g id="wm-regions"></g><g id="wm-strokes"></g><g id="wm-routes"></g><g id="wm-markers"></g><g id="wm-draft"></g>' +
              '</g>' +
            '</svg>' +
          '</div>' +
          (routeStart ? '<div class="map-banner">Выбрана начальная метка маршрута · нажмите на вторую метку <button class="btn btn-sm btn-ghost" data-action="cancel-draft">Отмена</button></div>' : '') +
        '</div>' +
        '<aside class="map-inspector">' + inspectorMarkup() + '</aside>' +
      '</div>';

    bindInspector();
    drawLayers();
  }

  function refresh() {
    // Вызывается на 'quiet' во время перетаскивания — обновлять только счётчики без пересборки DOM
    applyView();
  }

  function selectItem(kind, id) {
    selected = { kind, id };
    render();
  }

  function finishRegion() {
    if (pendingRegion.length < 3) { BS.toast('Нужно минимум три точки'); return; }
    const reg = {
      id: BS.uid('reg'),
      title: 'Область ' + ((wm().regions || []).length + 1),
      color: regionColor,
      note: '',
      points: pendingRegion.map((p) => [r1(p[0]), r1(p[1])])
    };
    pendingRegion = [];
    BS.Store.update((s) => { s.worldMap.regions.push(reg); });
    selected = { kind: 'region', id: reg.id };
    render();
    BS.toast('Область добавлена');
  }

  function cancelDraft() {
    pendingRegion = [];
    routeStart = null;
    drawLayers();
    render();
  }

  function deleteSelected() {
    if (!selected) return;
    const { kind, id } = selected;
    const map = wm();
    const key = kind + 's';
    BS.Store.update((s) => {
      s.worldMap[key] = (s.worldMap[key] || []).filter((x) => x.id !== id);
      if (kind === 'marker') {
        s.worldMap.routes = (s.worldMap.routes || []).filter((r) => r.from !== id && r.to !== id);
        if (routeStart === id) routeStart = null;
      }
    });
    selected = null;
    render();
    BS.toast('Объект удалён');
  }

  function bindInspector() {
    const map = wm();
    const bg = container.querySelector('#wm-bg-select');
    if (bg) bg.addEventListener('change', () => {
      BS.Store.update((s) => { s.worldMap.background = bg.value; }, 'quiet');
      drawLayers();
    });
    const title = container.querySelector('#wm-title');
    if (title) title.addEventListener('input', () => {
      BS.Store.update((s) => { s.worldMap.title = title.value; }, 'quiet');
    });
    const width = container.querySelector('#wm-width');
    if (width) width.addEventListener('input', () => {
      brushWidth = Number(width.value);
      const label = container.querySelector('#wm-width-label');
      if (label) label.textContent = brushWidth + ' px';
    });
    const routeTypeSel = container.querySelector('#wm-route-type');
    if (routeTypeSel) routeTypeSel.addEventListener('change', () => { routeType = routeTypeSel.value; });

    container.querySelectorAll('[data-mtype]').forEach((btn) => btn.addEventListener('click', () => {
      const input = container.querySelector('[data-mf="type"]');
      if (input) { input.value = btn.getAttribute('data-mtype'); input.dispatchEvent(new Event('change', { bubbles: true })); }
    }));

    container.querySelectorAll('[data-mf]').forEach((el) => {
      const field = el.getAttribute('data-mf');
      const evt = el.tagName === 'SELECT' || el.type === 'color' ? 'change' : 'input';
      el.addEventListener(evt, () => {
        if (!selected) return;
        let val = el.value;
        if (field === 'x' || field === 'y' || field === 'width') val = Number(val);
        BS.Store.update((s) => {
          const item = BS.byId(s.worldMap[selected.kind + 's'], selected.id);
          if (item) item[field] = val;
        }, 'quiet');
        drawLayers();
        const listEl = container.querySelector('[data-select-item="' + selected.kind + ':' + selected.id + '"] .map-object-title');
        if (listEl && (field === 'title' || field === 'label')) listEl.textContent = val || 'Без названия';
      });
    });
  }

  function onPointerDown(e) {
    if (!e.target.closest('#worldmap-svg')) return;
    if (e.button !== 0 && e.button !== 1) return;
    const p = svgPoint(e);
    const hit = e.target.closest('[data-marker], [data-route], [data-region], [data-stroke]');

    if (e.button === 1 || e.altKey || tool === 'select' && !hit) {
      drag = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, origin: { x: pan.x, y: pan.y }, moved: false };
      if (!hit && tool === 'select' && e.button === 0 && !e.altKey) {
        selected = null;
        render();
      }
      return;
    }

    if (tool === 'brush') {
      drag = { kind: 'brush', color: brushColor, width: brushWidth, points: [[r1(p.x), r1(p.y)]] };
      drawLayers();
      return;
    }

    if (tool === 'eraser') {
      const target = e.target.closest('[data-stroke], [data-region]');
      if (!target) { BS.toast('Ластик стирает штрихи и области'); return; }
      const strokeId = target.getAttribute('data-stroke');
      const regionId = target.getAttribute('data-region');
      BS.Store.update((s) => {
        if (strokeId) s.worldMap.strokes = s.worldMap.strokes.filter((x) => x.id !== strokeId);
        if (regionId) s.worldMap.regions = s.worldMap.regions.filter((x) => x.id !== regionId);
      });
      if (selected && selected.id === (strokeId || regionId)) selected = null;
      render();
      return;
    }

    if (tool === 'region') {
      pendingRegion.push([r1(p.x), r1(p.y)]);
      drawLayers();
      const finishBtn = container.querySelector('[data-action="finish-region"]');
      if (!finishBtn) {
        const opts = container.querySelector('.map-options');
        if (opts) opts.insertAdjacentHTML('beforeend',
          '<div class="row gap-sm mt-sm" id="wm-region-actions"><button class="btn btn-sm btn-primary" data-action="finish-region">Завершить (' + pendingRegion.length + ')</button>' +
          '<button class="btn btn-sm" data-action="cancel-draft">Отмена</button></div>');
      } else {
        finishBtn.textContent = 'Завершить (' + pendingRegion.length + ')';
      }
      return;
    }

    if (tool === 'marker') {
      const m = {
        id: BS.uid('mark'), title: 'Новая метка', type: BS.MARKER_TYPES[0],
        color: PALETTE[(wm().markers || []).length % 6], x: r1(clamp(p.x, 10, MAP_W - 10)), y: r1(clamp(p.y, 10, MAP_H - 10)),
        description: '', loreId: ''
      };
      BS.Store.update((s) => { s.worldMap.markers.push(m); });
      selected = { kind: 'marker', id: m.id };
      tool = 'select';
      render();
      const name = container.querySelector('[data-mf="title"]');
      if (name) { name.focus(); name.select(); }
      return;
    }

    if (tool === 'route') {
      const marker = hit && hit.getAttribute('data-marker') ? hit.getAttribute('data-marker') : null;
      if (!marker) { routeStart = null; drawLayers(); render(); return; }
      if (!routeStart) {
        routeStart = marker;
        drawLayers();
        render();
      } else if (routeStart !== marker) {
        const route = { id: BS.uid('route'), from: routeStart, to: marker, type: routeType, label: '' };
        routeStart = null;
        BS.Store.update((s) => { s.worldMap.routes.push(route); });
        selected = { kind: 'route', id: route.id };
        render();
        BS.toast('Маршрут добавлен');
      }
      return;
    }

    // tool === 'select' && hit
    const kind = hit.hasAttribute('data-marker') ? 'marker'
      : hit.hasAttribute('data-route') ? 'route'
      : hit.hasAttribute('data-region') ? 'region' : 'stroke';
    const id = hit.getAttribute('data-' + kind);
    selectItem(kind, id);
    if (kind === 'marker') {
      const m = BS.byId(wm().markers, id);
      drag = { kind: 'marker', id, start: p, origin: { x: Number(m.x), y: Number(m.y) }, moved: false };
    }
  }

  function onPointerMove(e) {
    if (!drag) return;
    if (drag.kind === 'pan') {
      pan.x = drag.origin.x + (e.clientX - drag.start.x);
      pan.y = drag.origin.y + (e.clientY - drag.start.y);
      drag.moved = true;
      applyView();
      return;
    }
    if (drag.kind === 'brush') {
      const p = svgPoint(e);
      const last = drag.points[drag.points.length - 1];
      if (Math.hypot(p.x - last[0], p.y - last[1]) >= 1.5) {
        drag.points.push([r1(p.x), r1(p.y)]);
        drawLayers();
      }
      return;
    }
    if (drag.kind === 'marker') {
      const p = svgPoint(e);
      const nx = r1(clamp(drag.origin.x + (p.x - drag.start.x), 0, MAP_W));
      const ny = r1(clamp(drag.origin.y + (p.y - drag.start.y), 0, MAP_H));
      if (Math.hypot(nx - drag.origin.x, ny - drag.origin.y) > 2) {
        drag.moved = true;
        const m = BS.byId(wm().markers, drag.id);
        if (m) { m.x = nx; m.y = ny; }
        drawLayers();
      }
    }
  }

  function onPointerUp() {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.kind === 'brush') {
      if (d.points.length > 1) {
        const st = { id: BS.uid('stroke'), color: d.color, width: d.width, points: d.points };
        BS.Store.update((s) => { s.worldMap.strokes.push(st); }, 'quiet');
        selected = { kind: 'stroke', id: st.id };
        render();
      } else drawLayers();
    } else if (d.kind === 'marker') {
      if (d.moved) {
        BS.Store.scheduleSave();
        render();
      }
    }
  }

  function downscale(src, maxSide) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * k));
        canvas.height = Math.max(1, Math.round(img.height * k));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    });
  }

  async function uploadBackground() {
    if (!window.desktop || !window.desktop.openImageDialog) { BS.toast('Загрузка доступна в приложении'); return; }
    const dataUrl = await window.desktop.openImageDialog();
    if (!dataUrl) return;
    const small = await downscale(dataUrl, 1600);
    BS.Store.update((s) => {
      s.worldMap.backgroundImage = small;
      s.worldMap.background = 'custom';
    });
    render();
    BS.toast('Подложка загружена: теперь метки можно ставить поверх вашей карты');
  }

  function removeBackground() {
    BS.Store.update((s) => {
      s.worldMap.backgroundImage = '';
      if (s.worldMap.background === 'custom') s.worldMap.background = 'parchment';
    });
    render();
    BS.toast('Подложка убрана');
  }

  function buildStandaloneSvg() {
    const svg = container.querySelector('#worldmap-svg');
    if (!svg) return '';
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', MAP_W * 2);
    clone.setAttribute('height', MAP_H * 2);
    clone.querySelectorAll('[data-ui="1"], #wm-draft > *').forEach((n) => n.remove());
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent =
      '.wm-region-label{font:600 17px Georgia,serif;fill:#4a4134;paint-order:stroke;stroke:#f3ead7;stroke-width:4px;letter-spacing:.5px}' +
      '.wm-marker-label{font:600 13px system-ui,sans-serif;fill:#25211c;paint-order:stroke;stroke:#f3ead7;stroke-width:4px}' +
      '.wm-marker-type{font:10px system-ui,sans-serif;fill:#6b6256;paint-order:stroke;stroke:#f3ead7;stroke-width:3px}' +
      '.wm-route-label{font:italic 11px Georgia,serif;fill:#5b5143;paint-order:stroke;stroke:#f3ead7;stroke-width:3px}';
    clone.insertBefore(style, clone.firstChild);
    return new XMLSerializer().serializeToString(clone);
  }

  function exportPng() {
    const xml = buildStandaloneSvg();
    if (!xml) return;
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = MAP_W * 2;
      canvas.height = MAP_H * 2;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const base64 = canvas.toDataURL('image/png').split(',')[1];
      const name = (wm().title || 'карта-мира').replace(/[\\/:*?"<>|]/g, '_') + '.png';
      if (window.desktop && window.desktop.exportImageDialog) {
        window.desktop.exportImageDialog({ base64, defaultName: name }).then((path) => {
          if (path) BS.toast('Карта экспортирована в PNG');
        });
      } else {
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = name;
        a.click();
      }
    };
    img.onerror = () => BS.toast('Не удалось подготовить изображение карты');
    img.src = url;
  }

  function bindContainer() {
    container.addEventListener('click', (e) => {
      const toolBtn = e.target.closest('[data-tool]');
      if (toolBtn) {
        tool = toolBtn.getAttribute('data-tool');
        pendingRegion = [];
        routeStart = null;
        render();
        return;
      }
      const swatch = e.target.closest('[data-swatch]');
      if (swatch) {
        const c = swatch.getAttribute('data-swatch');
        if (tool === 'region') regionColor = c; else brushColor = c;
        render();
        return;
      }
      const item = e.target.closest('[data-select-item]');
      if (item) {
        const [kind, id] = item.getAttribute('data-select-item').split(':');
        selectItem(kind, id);
        return;
      }
      const actionEl = e.target.closest('[data-action]');
      if (!actionEl) return;
      const action = actionEl.getAttribute('data-action');
      if (action === 'zoom-in') setZoom(zoom + 0.15);
      else if (action === 'zoom-out') setZoom(zoom - 0.15);
      else if (action === 'zoom-reset') { zoom = 1; pan = { x: 0, y: 0 }; applyView(); }
      else if (action === 'finish-region') finishRegion();
      else if (action === 'cancel-draft') cancelDraft();
      else if (action === 'clear-selection') { selected = null; render(); }
      else if (action === 'delete-selected') deleteSelected();
      else if (action === 'route-from-selected') {
        if (selected && selected.kind === 'marker') {
          routeStart = selected.id;
          tool = 'route';
          render();
          BS.toast('Нажмите на вторую метку');
        }
      } else if (action === 'clear-map') {
        BS.confirm('Очистить карту?', 'Все штрихи, области, метки и маршруты будут удалены.').then((ok) => {
          if (!ok) return;
          BS.Store.update((s) => { s.worldMap = BS.emptyWorldMap(); });
          selected = null;
          pendingRegion = [];
          routeStart = null;
          zoom = 1;
          pan = { x: 0, y: 0 };
          render();
          BS.toast('Карта очищена');
        });
      } else if (action === 'export-png') exportPng();
      else if (action === 'upload-bg') uploadBackground();
      else if (action === 'remove-bg') removeBackground();
    });

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('dblclick', (e) => {
      if (tool === 'region' && e.target.closest('#worldmap-svg')) {
        // Двойной клик уже добавил две одинаковые точки — убираем последнюю
        if (pendingRegion.length >= 2) {
          const last = pendingRegion[pendingRegion.length - 1], prev = pendingRegion[pendingRegion.length - 2];
          if (Math.hypot(last[0] - prev[0], last[1] - prev[1]) < 4) pendingRegion.pop();
        }
        finishRegion();
      }
    });
    container.addEventListener('wheel', (e) => {
      if (!e.target.closest('#worldmap-svg')) return;
      e.preventDefault();
      const svg = container.querySelector('#worldmap-svg');
      const pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      const local = pt.matrixTransform(svg.getScreenCTM().inverse());
      setZoom(zoom * (e.deltaY > 0 ? 0.9 : 1.1), local);
    }, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', (e) => {
      if (!container || BS.Store.state.settings.activeView !== 'worldmap') return;
      if (e.key === 'Escape' && (pendingRegion.length || routeStart)) cancelDraft();
      else if (e.key === 'Enter' && tool === 'region' && pendingRegion.length >= 3) finishRegion();
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) {
        e.preventDefault();
        deleteSelected();
      }
    });
  }

  BS.registerView({
    id: 'worldmap', label: 'Карта мира', icon: '🗺',
    mount(el) {
      container = el;
      bindContainer();
    },
    render,
    refresh,
    exportPng,
    buildStandaloneSvg,
    setTool(next) { tool = next; pendingRegion = []; routeStart = null; render(); }
  });
})(window.BS);
