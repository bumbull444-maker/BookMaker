(function (BS) {
  'use strict';

  const views = BS.views;
  let activeViewId = 'editor';
  const errors = [];

  function updateChrome() {
    const state = BS.Store.state;
    if (!state) return;
    const titleInput = document.getElementById('book-title');
    if (titleInput && titleInput.value !== state.meta.title) titleInput.value = state.meta.title;
    const rw = document.getElementById('rail-words');
    if (rw) rw.textContent = BS.totalWords(state);
    const rb = document.getElementById('rail-beats');
    if (rb) rb.textContent = (state.beats || []).length;
    const ru = document.getElementById('rail-updated');
    if (ru) ru.textContent = 'Изменено: ' + (state.meta.updatedAt || '—');
    renderNav();
  }

  function renderNav() {
    const nav = document.getElementById('nav');
    const state = BS.Store.state;
    const counts = {
      editor: BS.allChapters(state).length,
      structure: state.parts.length,
      characters: state.characters.length,
      lore: state.lore.length,
      ideas: state.ideas.length,
      narrative: state.beats.length,
      worldmap: (state.worldMap && state.worldMap.markers || []).length,
      timeline: state.lore.filter((l) => l.isEvent || (l.year !== null && l.year !== undefined && l.year !== '')).length
    };
    nav.innerHTML = Object.keys(views).map((id) => {
      const v = views[id];
      return '<button class="nav-item ' + (activeViewId === id ? 'active' : '') + '" data-nav="' + id + '">' +
        '<span class="nav-icon">' + v.icon + '</span><span>' + v.label + '</span>' +
        '<span class="nav-badge">' + counts[id] + '</span></button>';
    }).join('');
    nav.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => BS.navigate(btn.getAttribute('data-nav')));
    });
  }

  BS.navigate = function (id) {
    if (!views[id]) return;
    activeViewId = id;
    BS.Store.update((s) => { s.settings.activeView = id; }, 'quiet');
    document.getElementById('app').classList.toggle('focus-mode', id === 'editor' && BS.Store.state.settings.focusMode);
    renderNav();
    views[id].render();
  };

  function openSearch() {
    const state = BS.Store.state;
    const items = [];
    BS.allChapters(state).forEach((x) => items.push({
      kind: 'Глава', title: x.chapter.title, snippet: (x.chapter.text || x.chapter.summary || '').slice(0, 110),
      go: () => { BS.Store.update((s) => { s.settings.activeChapterId = x.chapter.id; }, 'quiet'); BS.navigate('editor'); }
    }));
    state.characters.forEach((c) => items.push({
      kind: 'Персонаж', title: c.name, snippet: [c.role, c.personality].filter(Boolean).join(' · ').slice(0, 110),
      go: () => BS.views.characters.select(c.id, 'detail')
    }));
    state.lore.forEach((l) => items.push({
      kind: 'Лор', title: l.title, snippet: (l.summary || BS.htmlToText(l.body || '')).slice(0, 110),
      go: () => BS.views.lore.select(l.id)
    }));
    state.ideas.forEach((i) => items.push({
      kind: 'Идея', title: i.title, snippet: (i.body || '').slice(0, 110),
      go: () => BS.navigate('ideas')
    }));
    state.beats.forEach((b) => items.push({
      kind: 'Сюжет', title: b.title, snippet: (b.description || '').slice(0, 110),
      go: () => { BS.views.narrative.setMode('board'); BS.navigate('narrative'); }
    }));
    ((state.worldMap && state.worldMap.markers) || []).forEach((m) => items.push({
      kind: 'Карта', title: m.title, snippet: [m.type, m.description].filter(Boolean).join(' · ').slice(0, 110),
      go: () => BS.navigate('worldmap')
    }));

    let filtered = items.slice();
    BS.modal({
      title: 'Глобальный поиск по книге',
      width: 640,
      body: '<input id="global-search" class="input search-input" placeholder="Название, персонаж, статья, идея, текст главы…" autocomplete="off" />' +
        '<div class="search-results" id="global-results"></div>',
      onMount(modal, close) {
        const input = modal.querySelector('#global-search');
        const results = modal.querySelector('#global-results');

        const draw = () => {
          const q = input.value.trim().toLowerCase();
          filtered = q ? items.filter((i) => (i.title + ' ' + i.snippet + ' ' + i.kind).toLowerCase().includes(q)) : items.slice(0, 15);
          results.innerHTML = filtered.length ? filtered.slice(0, 40).map((i, idx) =>
            '<div class="search-result" data-res="' + idx + '">' +
              '<span class="search-kind">' + BS.esc(i.kind) + '</span>' +
              '<b>' + BS.esc(i.title) + '</b>' +
              '<span class="search-snippet">' + BS.esc(i.snippet) + '</span>' +
            '</div>'
          ).join('') : '<div class="hint" style="padding:18px;text-align:center">Ничего не найдено</div>';
          results.querySelectorAll('[data-res]').forEach((el) => {
            el.addEventListener('click', () => {
              const item = filtered[Number(el.getAttribute('data-res'))];
              close();
              if (item) item.go();
            });
          });
        };
        input.addEventListener('input', draw);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && filtered.length) {
            close();
            filtered[0].go();
          }
        });
        draw();
        input.focus();
      }
    });
  }

  async function exportManuscript() {
    if (!window.desktop) { BS.toast('Экспорт доступен в приложении'); return; }
    const content = BS.buildManuscript(BS.Store.state);
    const name = (BS.Store.state.meta.title || 'рукопись').replace(/[\\/:*?"<>|]/g, '_') + '.md';
    const path = await window.desktop.exportTextDialog({ content, defaultName: name, extension: 'md' });
    if (path) BS.toast('Рукопись экспортирована');
  }

  async function exportJson() {
    if (!window.desktop) return;
    const name = (BS.Store.state.meta.title || 'проект').replace(/[\\/:*?"<>|]/g, '_') + '.json';
    const path = await window.desktop.exportTextDialog({
      content: JSON.stringify(BS.Store.state, null, 2), defaultName: name, extension: 'json'
    });
    if (path) BS.toast('Проект экспортирован');
  }

  function safeFileName(title, ext) {
    return (title || 'рукопись').replace(/[\\/:*?"<>|]/g, '_') + '.' + ext;
  }

  async function exportDocx() {
    if (!window.desktop) { BS.toast('Экспорт доступен в приложении'); return; }
    const model = BS.bookModel(BS.Store.state);
    const result = await window.desktop.exportDocx({ model, defaultName: safeFileName(BS.Store.state.meta.title, 'docx') });
    if (result) BS.toast('Книга сохранена в Word (' + Math.round(result.size / 1024) + ' КБ)');
  }

  async function exportPdf() {
    if (!window.desktop) { BS.toast('Экспорт доступен в приложении'); return; }
    const model = BS.bookModel(BS.Store.state);
    const result = await window.desktop.exportPdf({ model, defaultName: safeFileName(BS.Store.state.meta.title, 'pdf') });
    if (result) BS.toast('Книга сохранена в PDF (' + Math.round(result.size / 1024) + ' КБ)');
  }

  async function handleAction(action) {
    if (action.startsWith('nav:')) { BS.navigate(action.slice(4)); return; }
    switch (action) {
      case 'app:search': openSearch(); break;
      case 'project:save':
        await BS.Store.saveNow();
        BS.toast('Проект сохранён');
        break;
      case 'project:saveAs': {
        const path = await window.desktop.saveProjectDialog(BS.Store.state);
        if (path) { BS.Store.filePath = path; BS.toast('Сохранено в ' + path); }
        break;
      }
      case 'project:new': {
        const ok = await BS.confirm('Новый проект?', 'Текущий проект будет заменён пустой книгой. Сначала сохраните его, если нужно.');
        if (!ok) return;
        BS.Store.replace(BS.emptyProject(), null);
        BS.navigate('editor');
        BS.toast('Создан новый проект');
        break;
      }
      case 'project:open': {
        const result = await window.desktop.openProjectDialog();
        if (!result) return;
        if (!result.data) { BS.toast(result.error || 'Не удалось открыть проект'); return; }
        BS.Store.replace(result.data, result.filePath);
        BS.navigate('editor');
        BS.toast('Проект открыт');
        break;
      }
      case 'export:manuscript': await exportManuscript(); break;
      case 'export:json': await exportJson(); break;
      case 'export:worldmap':
        BS.navigate('worldmap');
        if (BS.views.worldmap && BS.views.worldmap.exportPng) BS.views.worldmap.exportPng();
        break;
      case 'export:docx': await exportDocx(); break;
      case 'export:pdf': await exportPdf(); break;
      case 'import:file': await BS.writing.importFile(); break;
      case 'app:find': BS.writing.openFind(); break;
      case 'app:stats': BS.writing.openStats(); break;
      case 'app:appearance': BS.writing.openAppearance(); break;
      case 'app:ai': BS.AI.openAssistant(); break;
      case 'app:aiSettings': BS.AI.openSettings(); break;
    }
  }

  function handleUpdateStatus(status) {
    const el = document.getElementById('rail-version');
    if (!el) return;
    const version = el.getAttribute('data-version') || '';
    const label = {
      checking: 'проверка обновлений…',
      available: 'найдено обновление ' + (status.version || ''),
      downloading: 'загрузка обновления ' + (status.percent || 0) + '%',
      ready: 'обновление ' + (status.version || '') + ' готово',
      latest: 'последняя версия',
      error: 'обновления недоступны'
    }[status.state];
    el.textContent = 'Версия ' + version + (label ? ' · ' + label : '');
    if (status.state === 'available') BS.toast('Доступна версия ' + status.version + ', загружаем…');
  }

  function bindChrome() {
    const titleInput = document.getElementById('book-title');
    if (window.desktop && window.desktop.appVersion) {
      window.desktop.appVersion().then((v) => {
        const el = document.getElementById('rail-version');
        if (el) { el.setAttribute('data-version', v); el.textContent = 'Версия ' + v; }
      });
      window.desktop.onUpdateStatus(handleUpdateStatus);
    }
    titleInput.addEventListener('input', () => {
      const val = titleInput.value;
      BS.Store.update((s) => { s.meta.title = val; }, 'quiet');
    });
    document.getElementById('btn-search').addEventListener('click', openSearch);
    document.getElementById('btn-ai').addEventListener('click', () => BS.AI.openAssistant());
    document.getElementById('btn-appearance').addEventListener('click', () => BS.writing.openAppearance());
    document.getElementById('btn-save').addEventListener('click', () => handleAction('project:save'));
    document.getElementById('btn-export').addEventListener('click', exportManuscript);

    if (window.desktop) window.desktop.onMenuAction(handleAction);

    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'k') { e.preventDefault(); openSearch(); }
      else if (key === 's') { e.preventDefault(); handleAction('project:save'); }
      else if (key === 'e') { e.preventDefault(); exportManuscript(); }
      else if (key === 'h') { e.preventDefault(); BS.writing.openFind(); }
      else if (key === 'j') { e.preventDefault(); BS.AI.openAssistant(); }
      else if (/^[1-8]$/.test(key)) {
        e.preventDefault();
        const ids = Object.keys(views);
        if (ids[Number(key) - 1]) BS.navigate(ids[Number(key) - 1]);
      }
    });
  }

  window.addEventListener('error', (e) => errors.push(String(e.message || e.error)));
  window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

  BS.App = { openSearch, handleAction, exportManuscript, exportDocx, exportPdf, errors };

  async function boot() {
    Object.values(views).forEach((v) => {
      v.mount(document.getElementById('view'));
    });
    await BS.Store.init();
    BS.writing.applyAppearance();
    bindChrome();
    BS.Store.onChange((reason) => {
      updateChrome();
      BS.writing.applyAppearance();
      if (reason === 'quiet' || reason === 'text') {
        if (views[activeViewId].refresh) views[activeViewId].refresh();
      } else {
        views[activeViewId].render();
      }
    });
    updateChrome();
    const startView = views[BS.Store.state.settings.activeView] ? BS.Store.state.settings.activeView : 'editor';
    BS.navigate(startView);
    window.__BOOK_STUDIO_READY__ = true;
  }

  window.__BOOK_STUDIO_SMOKE__ = async function () {
    try {
      return await runSmoke();
    } catch (err) {
      return { ok: false, error: String(err.stack || err), errors };
    }
  };

  async function runSmoke() {
    const checks = [];
    const check = (name, cond, detail) => checks.push({ name, pass: !!cond, detail });
    const s = () => BS.Store.state;
    const wait = () => new Promise((r) => setTimeout(r, 0));

    BS.Store.replace(BS.demoProject(), null);
    for (const id of ['editor', 'structure', 'characters', 'lore', 'ideas', 'narrative', 'worldmap', 'timeline']) {
      BS.navigate(id);
      check('view ' + id + ' renders', document.querySelector('#view').children.length > 0);
    }

    BS.navigate('editor');
    const chapters = BS.allChapters(s());
    const target = chapters[0].chapter;
    BS.Store.update((d) => { d.settings.activeChapterId = target.id; }, 'quiet');
    document.querySelector('[data-chapter="' + target.id + '"]').click();
    check('editor shows paper sheets', document.querySelectorAll('[data-page]').length >= 1 &&
      document.querySelectorAll('.paper-sheet').length >= 1);
    const page = document.querySelector('[data-page="0"]');
    page.innerHTML += '<p>Проверка автосохранения.</p>';
    page.dispatchEvent(new Event('input', { bubbles: true }));
    check('editor updates formatted text and stats', target.html.includes('Проверка автосохранения') &&
      target.text.includes('Проверка автосохранения') && document.querySelector('#editor-stats').textContent.includes('стр.'));
    check('pagination preserves exact html', BS.views.editor.paginateHtml(target.html).join('') === target.html);

    page.focus();
    const firstPara = page.querySelector('p');
    const range = document.createRange();
    range.selectNodeContents(firstPara);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.querySelector('[data-fmt="small"]').click();
    check('small font formatting applies', target.html.includes('class="fs-xs"'));

    const fnBefore = target.footnotes.length;
    document.querySelector('[data-fmt="footnote"]').click();
    document.querySelector('#fn-text').value = 'Проверочная сноска';
    document.querySelector('[data-ok]').click();
    check('footnote inserts marker and note', target.footnotes.length === fnBefore + 1 &&
      target.html.includes('class="fn-ref"') && !!document.querySelector('.paper-notes'));

    document.querySelector('[data-action="mode-plain"]').click();
    check('editor switches to continuous text', !!document.querySelector('.continuous-text[data-page="0"]') &&
      document.querySelector('.continuous-text').innerHTML.includes('fs-xs'));
    document.querySelector('[data-action="mode-pages"]').click();
    check('editor switches back to sheets', document.querySelectorAll('[data-page]').length >= 1);

    BS.navigate('structure');
    const partsBefore = s().parts.length;
    document.querySelector('[data-action="add-part"]').click();
    check('structure adds part', s().parts.length === partsBefore + 1);

    BS.navigate('characters');
    document.querySelector('[data-mode="graph"]').click();
    check('graph renders all characters', document.querySelectorAll('#graph-nodes [data-node]').length === s().characters.length);
    check('graph renders all relationships', document.querySelectorAll('#graph-edges [data-rel-edge]').length === s().relationships.length);
    document.querySelector('[data-rel-edge]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    check('clicking edge opens relation editor', !!document.querySelector('#rel-type'));
    document.querySelector('#rel-type').value = 'Клятва крови';
    document.querySelector('[data-ok]').click();
    check('relation type is editable on graph', s().relationships.some((r) => r.type === 'Клятва крови') &&
      s().relationTypes.includes('Клятва крови') && document.querySelector('#graph-edges').textContent.includes('Клятва крови'));
    document.querySelector('[data-action="manage-types"]').click();
    document.querySelector('#new-rel-type').value = 'Тайный долг';
    document.querySelector('[data-add-rt]').click();
    document.querySelector('[data-ok]').click();
    check('relation types list is editable', s().relationTypes.includes('Тайный долг'));
    document.querySelector('[data-mode="detail"]').click();
    const charsBefore = s().characters.length;
    document.querySelector('[data-action="add-char"]').click();
    check('adds character', s().characters.length === charsBefore + 1 && !!document.querySelector('[data-cf="name"]'));
    const charFields = ['fullName', 'alias', 'origin', 'occupation', 'height', 'eyes', 'hair', 'voice', 'strengths', 'weaknesses', 'fears', 'habits', 'bio', 'secrets', 'items'];
    check('character full dossier fields render', charFields.every((f) => !!document.querySelector('[data-cf="' + f + '"]')));
    document.querySelector('[data-cf="fullName"]').value = '\u041f\u043e\u043b\u043d\u043e\u0435 \u0418\u043c\u044f';
    document.querySelector('[data-cf="fullName"]').dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-cf="bio"]').value = '\u0411\u0438\u043e\u0433\u0440\u0430\u0444\u0438\u044f \u043f\u0435\u0440\u0441\u043e\u043d\u0430\u0436\u0430';
    document.querySelector('[data-cf="bio"]').dispatchEvent(new Event('input', { bubbles: true }));
    const activeChar = BS.byId(s().characters, s().settings.activeCharacterId);
    check('full dossier edits save', activeChar && activeChar.fullName === '\u041f\u043e\u043b\u043d\u043e\u0435 \u0418\u043c\u044f' &&
      activeChar.bio === '\u0411\u0438\u043e\u0433\u0440\u0430\u0444\u0438\u044f \u043f\u0435\u0440\u0441\u043e\u043d\u0430\u0436\u0430');
    BS.Store.update((d) => { BS.byId(d.characters, activeChar.id).photo = 'data:image/png;base64,iVBORw0KGgo='; }, 'quiet');
    BS.views.characters.render();
    check('character photo attaches and renders', !!document.querySelector('.char-photo[src^="data:image/png"]') &&
      !!document.querySelector('.avatar-photo img[src^="data:image/png"]'));

    BS.navigate('lore');
    const loreBefore = s().lore.length;
    document.querySelector('[data-action="add-lore"]').click();
    check('adds lore entry', s().lore.length === loreBefore + 1);
    BS.navigate('lore');
    document.querySelector('[data-cat="\u0418\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u0438"]').click();
    document.querySelector('[data-action="add-lore"]').click();
    const figure = BS.byId(s().lore, s().settings.activeLoreId);
    check('historical figure category creates figure article', !!figure && figure.isFigure === true &&
      figure.category === '\u0418\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u0438\u0435 \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u0438' &&
      !!document.querySelector('[data-lf="lifeYears"]') && !!document.querySelector('[data-lf="biography"]'));
    document.querySelector('[data-lf="title"]').value = '\u0418\u0432\u0430\u043d \u0413\u0440\u043e\u0437\u043d\u044b\u0439';
    document.querySelector('[data-lf="title"]').dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-lf="lifeYears"]').value = '1530\u20131584';
    document.querySelector('[data-lf="lifeYears"]').dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-lf="biography"]').value = '\u0411\u0438\u043e\u0433\u0440\u0430\u0444\u0438\u044f \u0438\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u043e\u0439 \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u0438';
    document.querySelector('[data-lf="biography"]').dispatchEvent(new Event('input', { bubbles: true }));
    check('historical figure bio and years save', figure.title === '\u0418\u0432\u0430\u043d \u0413\u0440\u043e\u0437\u043d\u044b\u0439' &&
      figure.lifeYears === '1530\u20131584' && figure.biography.includes('\u0438\u0441\u0442\u043e\u0440\u0438\u0447\u0435\u0441\u043a\u043e\u0439'));

    const targetEvent = s().lore.find((l) => l.isEvent && l.id !== figure.id);
    document.querySelector('[data-action="insert-lore-link"]').click();
    document.querySelector('#lref-target').value = targetEvent.id;
    document.querySelector('[data-ok]').click();
    check('lore article links to another event', figure.body.includes('data-lore-link="' + targetEvent.id + '"') &&
      !!document.querySelector('#lore-body-editor [data-lore-link="' + targetEvent.id + '"]'));
    document.querySelector('#lore-body-editor [data-lore-link="' + targetEvent.id + '"]').click();
    check('clicking inline lore link opens target', s().settings.activeLoreId === targetEvent.id);
    check('lore inline html sanitizer removes unsafe markup', !BS.sanitizeLoreHtml('<img src=x onerror=alert(1)><a data-lore-link="abc" href="javascript:alert(1)">\u0442\u0435\u0441\u0442</a>').includes('onerror'));
    BS.navigate('lore');
    BS.Store.update((d) => { d.settings.activeLoreId = figure.id; }, 'quiet');
    document.querySelector('[data-cat="Магия"]').click();
    check('lore category filter', Array.from(document.querySelectorAll('[data-lore]')).every((el) => {
      const item = BS.byId(s().lore, el.getAttribute('data-lore'));
      return item && item.category === 'Магия';
    }));
    document.querySelector('[data-action="manage-cats"]').click();
    document.querySelector('#new-cat').value = 'Легенды';
    document.querySelector('[data-add-cat]').click();
    document.querySelector('[data-ok]').click();
    check('lore categories are editable', s().loreCategories.includes('Легенды') &&
      Array.from(document.querySelectorAll('[data-cat]')).some((el) => el.textContent === 'Легенды'));
    document.querySelector('[data-mode="map"]').click();
    check('lore map renders nodes and causal links', document.querySelectorAll('[data-lnode]').length === s().lore.length &&
      document.querySelectorAll('#lore-edges line').length === s().loreLinks.length);
    const loreLinksBefore = s().loreLinks.length;
    document.querySelector('[data-action="add-llink"]').click();
    document.querySelector('#ll-desc').value = 'Тестовая причинная связь';
    document.querySelector('[data-ok]').click();
    check('lore map adds causal link', s().loreLinks.length === loreLinksBefore + 1);

    BS.navigate('ideas');
    check('idea groups render', document.querySelectorAll('.idea-group-section').length >= 1 &&
      document.querySelectorAll('[data-group]').length === s().ideaGroups.length + 2);
    const beatsBefore = s().beats.length;
    document.querySelector('#quick-idea').value = 'Тестовая идея\nОписание идеи';
    document.querySelector('[data-action="quick-add"]').click();
    check('quick add idea', s().ideas.some((i) => i.title === 'Тестовая идея'));
    const newIdeaCard = Array.from(document.querySelectorAll('[data-idea-card]')).find((el) => el.textContent.includes('Тестовая идея'));
    newIdeaCard.querySelector('[data-convert="beat"]').click();
    const converted = s().ideas.find((i) => i.title === 'Тестовая идея');
    check('converts idea to narrative beat', s().beats.length === beatsBefore + 1 && converted && converted.status === 'Реализована',
      'beats ' + beatsBefore + '->' + s().beats.length + ', status=' + (converted && converted.status));

    BS.navigate('narrative');
    check('board shows acts', document.querySelectorAll('.act-column').length === s().acts.length);
    document.querySelector('[data-mode="curve"]').click();
    check('tension curve renders points', document.querySelectorAll('[data-curve-beat]').length === s().beats.length);
    document.querySelector('[data-mode="map"]').click();
    check('narrative map renders nodes and links', document.querySelectorAll('[data-mbeat]').length === s().beats.length &&
      document.querySelectorAll('#beat-edges line').length === s().beatLinks.length);
    const beatLinksBefore = s().beatLinks.length;
    document.querySelector('[data-action="add-blink"]').click();
    document.querySelector('#bl-desc').value = 'Тестовая связь участков';
    document.querySelector('[data-ok]').click();
    check('narrative map adds link', s().beatLinks.length === beatLinksBefore + 1);

    BS.navigate('worldmap');
    const liveSvg = () => document.querySelector('#worldmap-svg');
    check('worldmap renders layers', !!liveSvg() &&
      document.querySelectorAll('#wm-markers [data-marker]').length === s().worldMap.markers.length &&
      document.querySelectorAll('#wm-routes [data-route]').length === s().worldMap.routes.length &&
      document.querySelectorAll('#wm-regions [data-region]').length === s().worldMap.regions.length);
    const ptAt = (mx, my) => {
      const svg = liveSvg();
      const p = svg.createSVGPoint();
      p.x = mx; p.y = my;
      const scr = p.matrixTransform(svg.getScreenCTM());
      return { clientX: scr.x, clientY: scr.y };
    };
    const pointer = (target, type, x, y) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }));

    const marksBefore = s().worldMap.markers.length;
    document.querySelector('[data-tool="marker"]').click();
    const mp = ptAt(600, 300);
    pointer(liveSvg(), 'pointerdown', mp.clientX, mp.clientY);
    check('worldmap adds marker', s().worldMap.markers.length === marksBefore + 1 && !!document.querySelector('[data-mf="title"]'));
    const markTitle = document.querySelector('[data-mf="title"]');
    markTitle.value = 'Тестовая башня';
    markTitle.dispatchEvent(new Event('input', { bubbles: true }));
    check('worldmap marker is editable', s().worldMap.markers.some((m) => m.title === 'Тестовая башня') &&
      document.querySelector('#wm-markers').textContent.includes('Тестовая башня'));

    const strokesBefore = s().worldMap.strokes.length;
    document.querySelector('[data-tool="brush"]').click();
    const a = ptAt(100, 100), b = ptAt(145, 135);
    pointer(liveSvg(), 'pointerdown', a.clientX, a.clientY);
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: b.clientX, clientY: b.clientY }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    check('worldmap brush draws stroke', s().worldMap.strokes.length === strokesBefore + 1 &&
      s().worldMap.strokes[s().worldMap.strokes.length - 1].points.length >= 2);

    const regsBefore = s().worldMap.regions.length;
    document.querySelector('[data-tool="region"]').click();
    [[800, 400], [880, 420], [850, 500]].forEach(([x, y]) => {
      const p = ptAt(x, y);
      pointer(liveSvg(), 'pointerdown', p.clientX, p.clientY);
    });
    document.querySelector('[data-action="finish-region"]').click();
    check('worldmap adds polygon region', s().worldMap.regions.length === regsBefore + 1 &&
      s().worldMap.regions[s().worldMap.regions.length - 1].points.length === 3);

    const routesBefore = s().worldMap.routes.length;
    document.querySelector('[data-tool="route"]').click();
    const m1 = s().worldMap.markers[0], m2 = s().worldMap.markers[1];
    const p1 = ptAt(m1.x, m1.y), p2 = ptAt(m2.x, m2.y);
    pointer(document.querySelector('#wm-markers [data-marker="' + m1.id + '"]'), 'pointerdown', p1.clientX, p1.clientY);
    pointer(document.querySelector('#wm-markers [data-marker="' + m2.id + '"]'), 'pointerdown', p2.clientX, p2.clientY);
    check('worldmap adds route between markers', s().worldMap.routes.length === routesBefore + 1 &&
      s().worldMap.routes.some((r) => r.from === m1.id && r.to === m2.id));

    const bgSel = document.querySelector('#wm-bg-select');
    bgSel.value = 'night';
    bgSel.dispatchEvent(new Event('change', { bubbles: true }));
    check('worldmap background preset applies', s().worldMap.background === 'night' &&
      document.querySelector('#wm-bg rect').getAttribute('fill') === '#1a202c');
    const standalone = BS.views.worldmap.buildStandaloneSvg();
    check('worldmap PNG source builds standalone SVG', standalone.includes('xmlns="http://www.w3.org/2000/svg"') &&
      standalone.includes('wm-marker-label') && standalone.includes('Тестовая башня'));

    BS.navigate('worldmap');
    BS.Store.update((d) => {
      d.worldMap.backgroundImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
      d.worldMap.background = 'custom';
    }, 'quiet');
    BS.navigate('worldmap');
    check('worldmap uses uploaded background image', !!document.querySelector('#wm-bg image') && s().worldMap.background === 'custom');

    BS.navigate('timeline');
    const timelineExpected = s().lore.filter((l) => l.isEvent || (l.year !== null && l.year !== undefined && l.year !== '')).length;
    check('timeline lists events', document.querySelectorAll('[data-tl]').length === timelineExpected && timelineExpected >= 4);

    const testChapter = BS.findChapter(s(), s().settings.activeChapterId).chapter;
    BS.writing.snapshot(testChapter.id, 'Тестовая версия');
    check('chapter version is saved', (BS.findChapter(s(), testChapter.id).chapter.history || []).some((v) => v.label === 'Тестовая версия'));
    check('writing log counts words written today', BS.writing.todayWords() > 0 && BS.writing.computeStats().days.length === 30);

    BS.Store.update((d) => {
      const f = BS.findChapter(d, testChapter.id);
      f.chapter.html += '<p>ЗЕБРА тестовая строка</p>';
      f.chapter.text = BS.htmlToText(f.chapter.html);
    }, 'structure');
    check('find counts matches in book', BS.writing.findCount('ЗЕБРА', true, 'book') === 1);
    const replaced = BS.writing.replaceAll('ЗЕБРА', 'ОКАПИ', true, 'book');
    check('replace all changes text and keeps a version', replaced === 1 && BS.writing.findCount('ЗЕБРА', true, 'book') === 0 &&
      BS.writing.findCount('ОКАПИ', true, 'book') === 1);

    const parsedText = BS.writing.parseText('# Первая\nТекст один.\n\nЕщё абзац.\n## Вторая\nТекст два.', 'книга');
    check('text import splits chapters by headings', parsedText.length === 2 && parsedText[0].title === 'Первая' &&
      parsedText[1].title === 'Вторая' && parsedText[0].text.includes('Ещё абзац'));
    const parsedHtml = BS.writing.parseHtml('<h1>Глава А</h1><p>Раз</p><h2>Глава Б</h2><p>Два</p>');
    check('docx-style html import splits by headings', parsedHtml.length === 2 && parsedHtml[1].text.includes('Два'));

    const model = BS.bookModel(s());
    check('book model keeps formatting and footnotes', model.parts.length >= 1 && model.parts[0].chapters[0].blocks.length > 0 &&
      model.parts.some((p) => p.chapters.some((c) => c.notes.length > 0)) && JSON.stringify(model).includes('"small":true'));

    BS.Store.update((d) => { d.settings.theme = 'light'; d.settings.paperFont = 'sans'; }, 'quiet');
    BS.writing.applyAppearance();
    check('light theme and sans font apply', document.documentElement.classList.contains('theme-light') &&
      document.documentElement.classList.contains('font-sans'));
    BS.Store.update((d) => { d.settings.theme = 'dark'; d.settings.paperFont = 'serif'; }, 'quiet');
    BS.writing.applyAppearance();

    const actsBeforeTpl = s().acts.length, beatsBeforeTpl = s().beats.length;
    BS.writing.applyTemplate(BS.STORY_TEMPLATES[1]);
    check('story template adds acts and beats', s().acts.length === actsBeforeTpl + 3 && s().beats.length === beatsBeforeTpl + 12);

    BS.App.openSearch();
    document.querySelector('#global-search').value = 'Архив';
    document.querySelector('#global-search').dispatchEvent(new Event('input', { bubbles: true }));
    check('global search returns results', document.querySelectorAll('.search-result').length > 0);
    document.querySelector('[data-close]').click();

    await BS.Store.saveNow();
    await wait();
    let roundtrip = null;
    if (window.desktop) roundtrip = await window.desktop.readProject(BS.Store.filePath);
    check('save and reload roundtrip', !!roundtrip && !!roundtrip.data && roundtrip.data.meta.title === s().meta.title &&
      roundtrip.data.beats.length === s().beats.length && roundtrip.data.parts.length === s().parts.length &&
      roundtrip.data.loreCategories.length === s().loreCategories.length &&
      roundtrip.data.loreLinks.length === s().loreLinks.length &&
      roundtrip.data.ideaGroups.length === s().ideaGroups.length &&
      roundtrip.data.beatLinks.length === s().beatLinks.length &&
      roundtrip.data.relationTypes.length === s().relationTypes.length &&
      roundtrip.data.worldMap.markers.length === s().worldMap.markers.length &&
      roundtrip.data.worldMap.routes.length === s().worldMap.routes.length &&
      roundtrip.data.parts[0].chapters[0].html.includes('fs-xs'));
    const manuscript = BS.buildManuscript(s());
    check('manuscript export preserves formatting and footnotes', manuscript.includes('# ' + s().meta.title) &&
      manuscript.includes('<small>') && manuscript.includes('[^'));
    const docxResult = window.desktop ? await window.desktop.exportDocx({ model: BS.bookModel(s()), defaultName: 'smoke.docx' }) : null;
    check('word export writes a file', !!docxResult && docxResult.size > 5000, docxResult ? 'size=' + docxResult.size : '');
    const pdfResult = window.desktop ? await window.desktop.exportPdf({ model: BS.bookModel(s()), defaultName: 'smoke.pdf' }) : null;
    check('pdf export writes a file', !!pdfResult && pdfResult.size > 5000, pdfResult ? 'size=' + pdfResult.size : '');
    const aiCfg = window.desktop ? await window.desktop.aiConfig() : null;
    check('ai config loads with local provider', !!aiCfg && aiCfg.provider === 'ollama' && !!aiCfg.model);
    const savedCfg = window.desktop ? await window.desktop.aiSaveConfig({ provider: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', apiKey: 'smoke-secret', temperature: 0.5 }) : null;
    check('ai config encrypts and normalizes endpoint', !!savedCfg && savedCfg.apiKey === 'smoke-secret' &&
      savedCfg.endpoint === 'https://api.openai.com/v1', savedCfg ? JSON.stringify(savedCfg) : 'null');
    if (window.desktop) await window.desktop.aiSaveConfig({ provider: 'ollama', endpoint: 'http://localhost:11434', model: 'qwen2.5:7b', apiKey: '' });

    const aiMessages = BS.AI.buildMessages('continue', '', { length: 'medium' }, aiCfg);
    check('ai prompt includes book context', aiMessages.prompt.includes(s().meta.title) &&
      aiMessages.prompt.includes('Текст главы') && aiMessages.system.includes('соавтор'));

    BS.App.handleAction('app:aiSettings');
    await new Promise((r) => setTimeout(r, 60));
    check('ai settings modal opens', !!document.querySelector('#ai-test-btn') && !!document.querySelector('#ai-save-btn'));
    document.querySelector('.modal-backdrop [data-close]').click();

    BS.App.handleAction('app:ai');
    await new Promise((r) => setTimeout(r, 60));
    check('ai assistant modal opens with actions', document.querySelectorAll('[data-ai-action]').length === BS.AI.ACTIONS.length &&
      !!document.querySelector('#ai-run'));
    const aiTarget = BS.findChapter(s(), s().settings.activeChapterId).chapter;
    const wordsBeforeAi = BS.words(aiTarget.text);
    document.querySelector('#ai-run').click();
    await new Promise((r) => setTimeout(r, 120));
    const aiResult = document.querySelector('#ai-result');
    check('ai generates text through main process', !!aiResult && aiResult.value.includes('ответный огонёк'));
    document.querySelector('#ai-insert').click();
    const aiAfter = BS.findChapter(s(), aiTarget.id).chapter;
    check('ai result inserts into chapter and saves version', aiAfter.text.includes('ответный огонёк') &&
      BS.words(aiAfter.text) > wordsBeforeAi && (aiAfter.history || []).some((v) => v.label === 'До ИИ-помощника'));

    check('no runtime errors', errors.length === 0);

    return { ok: checks.every((c) => c.pass), checks, errors };
  };

  boot().catch((err) => {
    errors.push(String(err.stack || err));
    console.error('Boot error:', err);
  });
})(window.BS);
