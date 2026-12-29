(function (BS) {
  'use strict';

  let container = null;

  function hasYear(l) {
    return l.year !== null && l.year !== undefined && l.year !== '' && Number.isFinite(Number(l.year));
  }

  function timelineItems(state) {
    return state.lore.filter((l) => l.isEvent || hasYear(l));
  }

  function formatYear(y) {
    const n = Number(y);
    return n < 0 ? (-n) + ' до н. э.' : n + ' г.';
  }

  function row(state, l) {
    const chars = (l.linkedCharacters || []).map((id) => BS.byId(state.characters, id)).filter(Boolean);
    return '<div class="tl-row" data-tl="' + BS.esc(l.id) + '">' +
      '<div class="tl-year">' + (hasYear(l) ? BS.esc(formatYear(l.year)) : (l.date ? BS.esc(l.date) : '—')) + '</div>' +
      '<div class="tl-dot"></div>' +
      '<div class="tl-card">' +
        '<div class="tl-title">' + BS.esc(l.title || 'Без названия') + '</div>' +
        '<div class="tl-meta"><span class="chip chip-purple">' + BS.esc(l.category || '') + '</span>' +
          (l.date && hasYear(l) ? '<span class="chip chip-blue">' + BS.esc(l.date) + '</span>' : '') +
          (l.lifeYears ? '<span class="chip">' + BS.esc(l.lifeYears) + '</span>' : '') + '</div>' +
        (l.summary ? '<div class="card-text" style="margin-top:6px">' + BS.esc(l.summary) + '</div>' : '') +
        (chars.length ? '<div class="link-chips" style="margin-top:8px">' + chars.map((c) =>
          '<span class="chip">' + BS.esc(c.name) + '</span>').join('') + '</div>' : '') +
      '</div></div>';
  }

  function render() {
    const state = BS.Store.state;
    const items = timelineItems(state);
    const dated = items.filter(hasYear).sort((a, b) => Number(a.year) - Number(b.year));
    const undated = items.filter((l) => !hasYear(l));

    container.innerHTML =
      '<div class="section-header">' +
        '<div><h2>Хроника</h2><div class="section-sub">' + items.length + ' событий · ' + dated.length + ' с датой по годам</div></div>' +
        '<div class="header-actions"><button class="btn btn-primary" data-action="add-event">＋ Событие</button></div>' +
      '</div>' +
      (items.length
        ? '<div class="timeline-scroll"><div class="timeline">' +
            (dated.length ? dated.map((l) => row(state, l)).join('') : '') +
            (undated.length ? '<div class="tl-section">Без точной даты</div>' + undated.map((l) => row(state, l)).join('') : '') +
          '</div></div>'
        : '<div class="empty-state"><div class="big">⏳</div><div>Пока нет событий. Отметьте статью лора как событие и укажите год, либо создайте новое.</div>' +
          '<button class="btn btn-primary" data-action="add-event">＋ Событие</button></div>') +
      '<div class="hint timeline-help">Годы задаются в статье лора в поле «Год для хроники». Отрицательные числа — годы до нашей эры в мире книги.</div>';

    container.querySelectorAll('[data-action="add-event"]').forEach((btn) => btn.addEventListener('click', addEvent));
    container.querySelectorAll('[data-tl]').forEach((el) => el.addEventListener('click', () => {
      BS.views.lore.select(el.getAttribute('data-tl'));
    }));
  }

  function addEvent() {
    const state = BS.Store.state;
    const years = state.lore.filter(hasYear).map((l) => Number(l.year));
    const id = BS.uid('lore');
    BS.Store.update((s) => {
      s.lore.push({
        id: id, title: 'Новое событие', category: 'История', summary: '', body: '', tags: [],
        linkedCharacters: [], linkedLore: [], isEvent: true, date: '',
        year: years.length ? Math.max.apply(null, years) + 1 : 1, x: 0, y: 0
      });
      s.settings.activeLoreId = id;
    });
    BS.views.lore.select(id);
    BS.toast('Событие создано — укажите год и описание');
  }

  BS.registerView({
    id: 'timeline', label: 'Хроника', icon: '⏳',
    mount(el) { container = el; },
    render
  });
})(window.BS);
