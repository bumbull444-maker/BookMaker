window.BS = window.BS || {};

(function (BS) {
  'use strict';

  BS.views = {};
  BS.registerView = function (view) { BS.views[view.id] = view; };

  BS.uid = function (prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  };

  BS.esc = function (value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  BS.now = function () {
    const d = new Date();
    return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  };

  BS.words = function (text) {
    const clean = String(text || '').trim();
    if (!clean) return 0;
    return clean.split(/\s+/).length;
  };

  BS.totalWords = function (state) {
    return BS.allChapters(state).reduce((sum, ch) => sum + BS.words(ch.text), 0);
  };

  BS.allChapters = function (state) {
    const out = [];
    (state.parts || []).forEach((part) => {
      (part.chapters || []).forEach((ch) => out.push({ chapter: ch, part: part }));
    });
    return out;
  };

  BS.findChapter = function (state, id) {
    for (const part of state.parts || []) {
      for (const ch of part.chapters || []) {
        if (ch.id === id) return { chapter: ch, part: part };
      }
    }
    return null;
  };

  BS.byId = function (list, id) {
    return (list || []).find((item) => item.id === id) || null;
  };

  BS.statusChip = function (status) {
    const map = {
      'Черновик': 'chip',
      'В работе': 'chip chip-blue',
      'Готово': 'chip chip-green'
    };
    return '<span class="' + (map[status] || 'chip') + '">' + BS.esc(status || 'Черновик') + '</span>';
  };

  BS.CHARACTER_COLORS = ['#d8a25e', '#7aa7d9', '#7dbb94', '#a58bd0', '#d47c7c', '#d99bbf', '#84c2c0', '#c9b46a'];
  BS.LORE_CATEGORIES = ['Мир', 'Магия', 'История', 'Исторические личности', 'Места', 'Организации', 'Артефакты', 'Народы', 'Другое'];
  BS.LORE_LINK_TYPES = ['Привело к', 'Произошло раньше', 'Связано с', 'Прервало', 'Подсказывает'];
  BS.BEAT_LINK_TYPES = ['Приводит к', 'Параллельно', 'Флешбэк', 'Отсылка', 'Противоречит'];
  BS.DEFAULT_IDEA_GROUPS = [
    { id: 'grp_plot', title: 'Сюжет и повороты', color: '#d8a25e' },
    { id: 'grp_chars', title: 'Идеи персонажей', color: '#7aa7d9' },
    { id: 'grp_world', title: 'Идеи мира и лора', color: '#a58bd0' },
    { id: 'grp_scenes', title: 'Сцены и диалоги', color: '#7dbb94' }
  ];
  BS.CHAPTER_STATUSES = ['Черновик', 'В работе', 'Готово'];
  BS.BEAT_TYPES = ['Завязка', 'Подсказка', 'Конфликт', 'Поворот', 'Кульминация', 'Развязка', 'Флешбэк'];
  BS.RELATION_TYPES = ['Союзник', 'Враг', 'Родственник', 'Любовь', 'Наставник', 'Подчинённый', 'Соперник', 'Нейтральные'];
  BS.MARKER_TYPES = ['Город', 'Деревня', 'Регион', 'Маяк', 'Крепость', 'Руины', 'Водоём', 'Дорога', 'Лес', 'Точка интереса'];
  BS.ROUTE_TYPES = ['Дорога', 'Морской путь', 'Граница', 'Связь'];

  BS.relationTypes = function (state) {
    return (state && state.relationTypes && state.relationTypes.length) ? state.relationTypes : BS.RELATION_TYPES.slice();
  };

  BS.emptyWorldMap = function () {
    return {
      title: 'Карта мира',
      background: 'parchment',
      strokes: [],
      regions: [],
      markers: [],
      routes: []
    };
  };

  // --- Текст и форматирование ---
  BS.textToHtml = function (text) {
    return String(text || '').split(/\n\n+/).map((block) =>
      '<p>' + BS.esc(block).replace(/\n/g, '<br>') + '</p>'
    ).join('');
  };

  BS.htmlToText = function (html) {
    if (!html) return '';
    const el = document.createElement('div');
    el.innerHTML = String(html);
    el.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    el.querySelectorAll('p, div, h3, h4, blockquote, li, hr, .scene-break').forEach((node) => {
      if (node.nodeName === 'HR' || node.classList.contains('scene-break')) {
        node.replaceWith('\n\n***\n\n');
      } else {
        node.insertAdjacentText('afterend', '\n\n');
      }
    });
    let out = el.textContent || '';
    out = out.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
    return out;
  };

  const ALLOWED_TAGS = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'SPAN', 'SUP', 'SUB', 'BLOCKQUOTE', 'H3', 'H4', 'UL', 'OL', 'LI', 'MARK', 'HR']);
  const ALLOWED_CLASS = /^(fs-xs|fs-sm|fs-lg|small-text|hl|fn-ref|align-center|align-right|align-left|scene-break)(\s+|$)/;

  BS.sanitizeLoreHtml = function (html) {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    const allowed = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'BR', 'DIV', 'P', 'SPAN', 'A']);
    const walk = (node) => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE) {
          if (!allowed.has(child.tagName)) {
            const frag = doc.createDocumentFragment();
            while (child.firstChild) frag.appendChild(child.firstChild);
            child.replaceWith(frag);
            walk(frag);
            return;
          }
          Array.from(child.attributes).forEach((attr) => {
            const name = attr.name.toLowerCase();
            if (child.tagName === 'A' && (name === 'data-lore-link' || name === 'href' || name === 'title' || name === 'class')) return;
            child.removeAttribute(attr.name);
          });
          if (child.tagName === 'A') {
            const id = (child.getAttribute('data-lore-link') || child.getAttribute('href') || '').replace(/^#lore:/, '').trim();
            if (id) {
              child.setAttribute('data-lore-link', id);
              child.setAttribute('href', '#lore:' + id);
              child.classList.add('lore-inline-link');
              child.removeAttribute('target');
            } else {
              const frag = doc.createDocumentFragment();
              while (child.firstChild) frag.appendChild(child.firstChild);
              child.replaceWith(frag);
              walk(frag);
              return;
            }
          }
          walk(child);
        } else if (child.nodeType === Node.COMMENT_NODE) {
          child.remove();
        }
      });
    };
    walk(doc.body);
    return doc.body.innerHTML.replace(/<div><br><\/div>/g, '<br>').trim();
  };

  BS.sanitizeHtml = function (html) {
    const el = document.createElement('div');
    el.innerHTML = String(html || '');
    const clean = (node) => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === 3) return;
        if (child.nodeType !== 1) { child.remove(); return; }
        clean(child);
        if (!ALLOWED_TAGS.has(child.tagName)) {
          child.replaceWith(...Array.from(child.childNodes));
          return;
        }
        Array.from(child.attributes).forEach((attr) => {
          const name = attr.name.toLowerCase();
          if (name === 'class') {
            const ok = String(attr.value).split(/\s+/).filter((c) => ALLOWED_CLASS.test(c)).join(' ');
            if (ok) child.setAttribute('class', ok); else child.removeAttribute('class');
          } else if (name === 'data-fn' && child.tagName === 'SUP') {
            // оставляем идентификатор сноски
          } else {
            child.removeAttribute(attr.name);
          }
        });
      });
    };
    clean(el);
    return el.innerHTML;
  };

  BS.htmlToMarkdown = function (html, footnotes) {
    if (!html) return '';
    const el = document.createElement('div');
    el.innerHTML = String(html);
    const walk = (node) => {
      let out = '';
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === 3) { out += child.textContent; return; }
        if (child.nodeType !== 1) return;
        const tag = child.tagName;
        const cls = child.className || '';
        const inner = walk(child);
        if (tag === 'BR') out += '\n';
        else if (tag === 'B' || tag === 'STRONG') out += '**' + inner + '**';
        else if (tag === 'I' || tag === 'EM') out += '*' + inner + '*';
        else if (tag === 'U') out += '__' + inner + '__';
        else if (tag === 'S' || tag === 'STRIKE') out += '~~' + inner + '~~';
        else if (tag === 'MARK' || cls.includes('hl')) out += '==' + inner + '==';
        else if (cls.includes('fs-xs') || cls.includes('small-text')) out += '<small>' + inner + '</small>';
        else if (tag === 'SUP' && cls.includes('fn-ref')) out += '[^' + (child.textContent || '').trim() + ']';
        else if (tag === 'HR' || cls.includes('scene-break')) out += '\n\n***\n\n';
        else if (tag === 'H3') out += '\n\n### ' + inner + '\n\n';
        else if (tag === 'H4') out += '\n\n#### ' + inner + '\n\n';
        else if (tag === 'BLOCKQUOTE') out += '\n\n> ' + inner.trim().replace(/\n/g, '\n> ') + '\n\n';
        else if (tag === 'LI') out += '\n- ' + inner;
        else if (tag === 'P' || tag === 'DIV' || tag === 'UL' || tag === 'OL') out += '\n\n' + inner + '\n\n';
        else out += inner;
      });
      return out;
    };
    let md = walk(el).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const notes = (footnotes || []).filter((f) => md.includes('[^' + f.n + ']'));
    if (notes.length) {
      md += '\n\n' + notes.map((f) => '[^' + f.n + ']: ' + f.text).join('\n');
    }
    return md;
  };

  BS.STORY_TEMPLATES = [
    {
      id: 'three-act', title: 'Три акта', description: 'Классическая структура: завязка, конфликт, развязка.',
      acts: [
        { title: 'Акт I. Завязка', description: 'Мир и герой до перемен.' },
        { title: 'Акт II. Конфликт', description: 'Испытания и нарастание напряжения.' },
        { title: 'Акт III. Развязка', description: 'Кульминация и итог.' }
      ],
      beats: [
        { act: 0, title: 'Вводная сцена', type: 'Завязка', tension: 2 },
        { act: 0, title: 'Призыв к приключению', type: 'Подсказка', tension: 3 },
        { act: 1, title: 'Первое испытание', type: 'Конфликт', tension: 5 },
        { act: 1, title: 'Ложная победа', type: 'Поворот', tension: 6 },
        { act: 2, title: 'Кульминация', type: 'Кульминация', tension: 9 },
        { act: 2, title: 'Развязка', type: 'Развязка', tension: 4 }
      ]
    },
    {
      id: 'hero-journey', title: 'Путешествие героя', description: 'Двенадцать ступеней Кэмпбелла в три акта.',
      acts: [
        { title: 'I. Отправление', description: 'Мир героя, зов и первый порог.' },
        { title: 'II. Испытания', description: 'Союзники, враги и главное испытание.' },
        { title: 'III. Возвращение', description: 'Цена победы и возвращение домой.' }
      ],
      beats: [
        { act: 0, title: 'Обычный мир', type: 'Завязка', tension: 1 },
        { act: 0, title: 'Зов к приключению', type: 'Подсказка', tension: 3 },
        { act: 0, title: 'Отказ от зова', type: 'Конфликт', tension: 3 },
        { act: 0, title: 'Встреча с наставником', type: 'Подсказка', tension: 4 },
        { act: 0, title: 'Переход порога', type: 'Поворот', tension: 5 },
        { act: 1, title: 'Испытания и союзники', type: 'Конфликт', tension: 5 },
        { act: 1, title: 'Подход к цели', type: 'Конфликт', tension: 7 },
        { act: 1, title: 'Главное испытание', type: 'Кульминация', tension: 9 },
        { act: 1, title: 'Награда', type: 'Поворот', tension: 6 },
        { act: 2, title: 'Обратный путь', type: 'Конфликт', tension: 7 },
        { act: 2, title: 'Воскрешение', type: 'Кульминация', tension: 9 },
        { act: 2, title: 'Возвращение с даром', type: 'Развязка', tension: 3 }
      ]
    },
    {
      id: 'save-cat', title: 'Спасти кота', description: 'Пятнадцать битов Блейка Снайдера в три акта.',
      acts: [
        { title: 'Акт I. Мир', description: 'Герой, его мир и причина перемен.' },
        { title: 'Акт II. Испытания', description: 'От первой половины до темного момента.' },
        { title: 'Акт III. Итог', description: 'Финальная битва и новое равновесие.' }
      ],
      beats: [
        { act: 0, title: 'Открывающий образ', type: 'Завязка', tension: 1 },
        { act: 0, title: 'Тема высказана', type: 'Подсказка', tension: 2 },
        { act: 0, title: 'Подготовка', type: 'Завязка', tension: 2 },
        { act: 0, title: 'Толчок', type: 'Поворот', tension: 4 },
        { act: 0, title: 'Дебаты', type: 'Конфликт', tension: 4 },
        { act: 1, title: 'Переход во второй акт', type: 'Поворот', tension: 5 },
        { act: 1, title: 'Параллельная линия', type: 'Подсказка', tension: 5 },
        { act: 1, title: 'Весёлые времена', type: 'Конфликт', tension: 4 },
        { act: 1, title: 'Середина', type: 'Поворот', tension: 7 },
        { act: 1, title: 'Враги смыкаются', type: 'Конфликт', tension: 7 },
        { act: 1, title: 'Всё потеряно', type: 'Поворот', tension: 8 },
        { act: 1, title: 'Тёмная ночь души', type: 'Конфликт', tension: 8 },
        { act: 2, title: 'Переход в третий акт', type: 'Поворот', tension: 7 },
        { act: 2, title: 'Финальная битва', type: 'Кульминация', tension: 10 },
        { act: 2, title: 'Финальный образ', type: 'Развязка', tension: 3 }
      ]
    }
  ];

  BS.STOPWORDS_RU = new Set((
    'этот эта это эти этого этой этом этих того тот тех там тут тогда потом теперь снова ' +
    'который которая которое которые которых может можно нибудь ещё еще очень вот даже лишь ' +
    'только когда если чтобы потому поэтому между через после перед без над под про ' +
    'свой своя свои себя себе было была были быть есть нет был будет при или уже ' +
    'чем кто что как для над его её их мне мной нам вам вас нас него неё ним ним нём'
  ).split(/\s+/));

  BS.htmlToBlocks = function (html, footnotes) {
    const root = document.createElement('div');
    root.innerHTML = BS.sanitizeHtml(html || '');
    const blocks = [];
    const notes = [];
    const BLOCK_TAGS = ['P', 'DIV', 'BLOCKQUOTE', 'H3', 'H4', 'UL', 'OL', 'HR'];

    const inline = (node, fmt, runs) => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === 3) {
          if (child.textContent) runs.push(Object.assign({ t: child.textContent }, fmt));
          return;
        }
        if (child.nodeType !== 1) return;
        const tag = child.tagName;
        const cls = child.className || '';
        if (tag === 'BR') { runs.push({ t: '\n' }); return; }
        if (tag === 'SUP' && cls.includes('fn-ref')) {
          const note = (footnotes || []).find((f) => f.id === child.getAttribute('data-fn'));
          if (note) {
            if (!notes.includes(note)) notes.push(note);
            runs.push({ t: String(note.n), sup: true });
          }
          return;
        }
        const next = Object.assign({}, fmt);
        if (tag === 'B' || tag === 'STRONG') next.b = true;
        if (tag === 'I' || tag === 'EM') next.i = true;
        if (tag === 'U') next.u = true;
        if (tag === 'S' || tag === 'STRIKE') next.s = true;
        if (tag === 'MARK' || cls.includes('hl')) next.mark = true;
        if (cls.includes('fs-xs')) next.small = true;
        if (cls.includes('fs-lg')) next.large = true;
        if (tag === 'SUP') next.sup = true;
        inline(child, next, runs);
      });
    };

    const alignOf = (node) => ['center', 'right', 'left'].find((a) => node.classList && node.classList.contains('align-' + a)) || '';
    const pushBlock = (kind, node, extra) => {
      const runs = [];
      inline(node, {}, runs);
      blocks.push(Object.assign({ kind, align: alignOf(node), runs }, extra || {}));
    };

    const visit = (parent) => {
      Array.from(parent.childNodes).forEach((node) => {
        if (node.nodeType === 3) {
          if (node.textContent.trim()) blocks.push({ kind: 'p', align: '', runs: [{ t: node.textContent }] });
          return;
        }
        if (node.nodeType !== 1) return;
        const tag = node.tagName;
        if (tag === 'HR' || node.classList.contains('scene-break')) {
          blocks.push({ kind: 'scene', align: 'center', runs: [{ t: '* * *' }] });
          return;
        }
        if (tag === 'H3') { pushBlock('h3', node); return; }
        if (tag === 'H4') { pushBlock('h4', node); return; }
        if (tag === 'BLOCKQUOTE') { pushBlock('quote', node); return; }
        if (tag === 'UL' || tag === 'OL') {
          Array.from(node.children).forEach((li) => pushBlock('li', li, { ordered: tag === 'OL' }));
          return;
        }
        const hasBlockChild = Array.from(node.children).some((c) => BLOCK_TAGS.includes(c.tagName) || c.classList.contains('scene-break'));
        if (hasBlockChild) { visit(node); return; }
        pushBlock('p', node);
      });
    };
    visit(root);
    return { blocks, notes: notes.map((n) => ({ n: n.n, text: n.text })) };
  };

  BS.bookModel = function (state) {
    return {
      title: state.meta.title || 'Без названия',
      author: state.meta.author || '',
      genre: state.meta.genre || '',
      parts: (state.parts || []).map((part) => ({
        title: part.title || '',
        description: part.description || '',
        chapters: (part.chapters || []).map((ch) => {
          const converted = BS.htmlToBlocks(ch.html || BS.textToHtml(ch.text || ''), ch.footnotes || []);
          return { title: ch.title || '', summary: ch.summary || '', blocks: converted.blocks, notes: converted.notes };
        })
      }))
    };
  };

  BS.emptyProject = function () {
    return {
      version: 3,
      meta: { title: 'Новая книга', author: '', genre: '', description: '', updatedAt: BS.now() },
      parts: [{
        id: BS.uid('part'), title: 'Часть первая', description: '',
        chapters: [{ id: BS.uid('ch'), title: 'Глава 1', summary: '', status: 'Черновик', pov: '', wordGoal: 0, text: '' }]
      }],
      characters: [],
      relationships: [],
      relationTypes: BS.RELATION_TYPES.slice(),
      lore: [],
      loreCategories: BS.LORE_CATEGORIES.slice(),
      loreLinks: [],
      ideas: [],
      ideaGroups: BS.DEFAULT_IDEA_GROUPS.map((g) => Object.assign({}, g)),
      acts: [
        { id: BS.uid('act'), title: 'Акт I — Завязка', description: '' },
        { id: BS.uid('act'), title: 'Акт II — Развитие', description: '' },
        { id: BS.uid('act'), title: 'Акт III — Развязка', description: '' }
      ],
      beats: [],
      beatLinks: [],
      worldMap: BS.emptyWorldMap(),
      settings: {
        activeView: 'editor', activeChapterId: null, activeCharacterId: null, activeLoreId: null,
        focusMode: false, editorMode: 'pages'
      }
    };
  };

  BS.demoProject = function () {
    const s = BS.emptyProject();
    const p1 = { id: BS.uid('part'), title: 'Часть I. Пепельный май', description: 'Город просыпается под золой старого спора.', chapters: [] };
    const p2 = { id: BS.uid('part'), title: 'Часть II. Холодный свет', description: 'Раскрываются тайны Архива и цена сделки.', chapters: [] };

    const ch1 = { id: BS.uid('ch'), title: 'Глава 1. Колокол без языка', summary: 'Лира возвращается в Вересковый порт и находит колокольню молчащей.', status: 'Готово', pov: 'Лира', wordGoal: 1500,
      text: 'На рассвете Вересковый порт пах мокрой солью и гашеной известью. Лира шла по набережной, считая шаги от маяка до старой ратуши — семьдесят два, ровно столько, сколько лет стоял этот город на краю залива.\n\nКолокольня молчала. Впервые за её память.\n\n«Может, просто сняли язык», — сказал кто-то за спиной, но Лира не обернулась. Она знала: язык колокола не снимают. Его отзывают, когда в городе появляется тот, кому нечего больше обещать.',
      html: '<p>На рассвете Вересковый порт пах мокрой солью и гашеной известью. Лира шла по набережной, считая шаги от маяка до старой ратуши — семьдесят два, ровно столько, сколько лет стоял этот город на краю залива.<sup class="fn-ref" data-fn="fn_demo_1">1</sup></p><p>Колокольня <b>молчала</b>. Впервые за её память.</p><p>«Может, просто сняли язык», — сказал кто-то за спиной, но Лира не обернулась. Она знала: язык колокола не снимают. Его <span class="fs-xs">отзывают</span>, когда в городе появляется тот, кому нечего больше обещать.</p>',
      footnotes: [{ id: 'fn_demo_1', n: 1, text: 'Семьдесят два шага — городская мера от маяка до ратуши, зафиксированная в свитках при основании порта.' }] };
    const ch2 = { id: BS.uid('ch'), title: 'Глава 2. Сделка в Архиве', summary: 'Сторож Архива предлагает Лире обмен: имя за доступ к свиткам.', status: 'В работе', pov: 'Лира', wordGoal: 2000, text:
      'Архив уходил под землю, и ступени пахли сухим пергаментом. Сторож не поднял головы, когда она вошла.\n\n— Ты пришла за списком, — сказал он. — Все приходят за списком. Но список отдают только тем, кто готов оставить взамен собственное имя.\n\nЛира положила на стол ладонь, на которой ещё не высохла пепельная пыль с колокольни.' };
    const ch3 = { id: BS.uid('ch'), title: 'Глава 3. Тот, кто считает шаги', summary: 'Встреча с Эйроном на разбитом маяке.', status: 'Черновик', pov: 'Эйрон', wordGoal: 1800, text:
      'Маяк горел не ровно: свет мигал через раз, будто кто-то считал секунды между вспышками. Эйрон стоял у балюстрады и держал в руке обломок колокольного языка.\n\n— Ты опять считаешь шаги, — сказал он, не поворачиваясь. — У тебя семьдесят два, у меня семьдесят три. Разница в одном обещании.' };
    p1.chapters = [ch1, ch2, ch3];
    p2.chapters = [
      { id: BS.uid('ch'), title: 'Глава 4. Под золой', summary: '', status: 'Черновик', pov: '', wordGoal: 0, text: '' }
    ];
    s.parts = [p1, p2];

    const lira = { id: BS.uid('char'), name: 'Лира Ветрова', role: 'Главная героиня', age: '29', appearance: 'Тёмные волосы, серый плащ с пепельной вышивкой', personality: 'Упрямая, наблюдательная, боится собственной памяти', motivation: 'Найти пропавшего брата и вернуть городу голос', arc: 'От охотницы за ответами к хранительнице правды, которую передают дальше', notes: 'Считает шаги, когда волнуется.', color: '#d8a25e', tags: ['порт', 'архив'], x: 180, y: 150 };
    const eiron = { id: BS.uid('char'), name: 'Эйрон', role: 'Антагонист / бывший союзник', age: '41', appearance: 'Седые виски, пальцы в чернилах', personality: 'Спокойный, расчётливый, редко повышает голос', motivation: 'Сохранить сделку, чтобы не допустить повторения Пепельного мая', arc: 'От противника к неохотному союзнику', notes: 'Хранит обломок колокольного языка.', color: '#7aa7d9', tags: ['маяк', 'сделка'], x: 560, y: 130 };
    const mira = { id: BS.uid('char'), name: 'Мира', role: 'Сторож Архива', age: 'Неизвестно', appearance: 'Лицо скрыто капюшоном', personality: 'Холодная, вежливая, знает больше, чем говорит', motivation: 'Удержать равновесие между городом и Словом', arc: 'Остаётся загадкой до финала', notes: 'Никогда не называет своё имя вслух.', color: '#a58bd0', tags: ['архив'], x: 370, y: 370 };
    s.characters = [lira, eiron, mira];

    s.relationTypes = BS.RELATION_TYPES.concat(['Долг перед городом', 'Тайный союзник']);
    s.relationships = [
      { id: BS.uid('rel'), from: lira.id, to: eiron.id, type: 'Соперник', description: 'Были партнёрами расследования до Пепельного мая; теперь Эйрон скрывает условия сделки.', strength: 4 },
      { id: BS.uid('rel'), from: lira.id, to: mira.id, type: 'Нейтральные', description: 'Мира требует имя Лиры в обмен на свитки.', strength: 3 },
      { id: BS.uid('rel'), from: eiron.id, to: mira.id, type: 'Долг перед городом', description: 'Эйрон и сторож поддерживают перемирие ради стабильности города.', strength: 4 }
    ];

    const evFounding = { id: BS.uid('lore'), title: 'Основание Верескового порта', category: 'История', isEvent: true, date: '~742 г.', year: 742, summary: 'Город заложен на косе, от маяка до ратуши — семьдесят два шага.', body: 'Первые поселенцы отсчитали семьдесят два шага от маяка и поставили ратушу. С того счёта начался городской календарь.', tags: ['основание'], linkedCharacters: [], linkedLore: [], x: 90, y: 220 };
    const evPledge = { id: BS.uid('lore'), title: 'Клятва при маяке', category: 'История', isEvent: true, date: '~790 г.', year: 790, summary: 'Эйрон и совет порта заключают договор с хранителями Слова.', body: 'В обмен на защиту от штормов город обязался раз в столетие отдавать одно имя. Условие записали в свитках Архива, но не огласили жителям.', tags: ['сделка'], linkedCharacters: [eiron.id], linkedLore: [], x: 350, y: 110 };
    const evAsh = { id: BS.uid('lore'), title: 'Пепельный май', category: 'История', isEvent: true, date: '7 лет назад', year: 1033, summary: 'Ночь, когда колокольня отозвала голос, а залив покрылся золой.', body: 'Семь лет назад в мае над Вересковым портом прошёл пепельный дождь. К утру колокол замолчал, а в реестрах исчезли тридцать два имени. Официально это назвали штормом. Те, кто помнит ту ночь, называют её Сделкой. ' + '<a href="#lore:' + evFounding.id + '" data-lore-link="' + evFounding.id + '" class="lore-inline-link">Отсылка к Основанию верескового порта</a>' + '', tags: ['событие', 'залив'], linkedCharacters: [lira.id, eiron.id], linkedLore: [], x: 620, y: 220 };
    const evReturn = { id: BS.uid('lore'), title: 'Возвращение Лиры', category: 'История', isEvent: true, date: 'Настоящее время', year: 1040, summary: 'Лира приезжает в порт и находит колокольню молчащей.', body: 'После семи лет отсутствия Лира возвращается за следом брата. Молчащий колокол становится первым доказательством, что Сделка не завершена.', tags: ['событие', 'главная'], linkedCharacters: [lira.id], linkedLore: [], x: 890, y: 220 };

    const loreWord = { id: BS.uid('lore'), title: 'Отозванное Слово', category: 'Магия', isEvent: false, date: '', summary: 'Правило, по которому имя можно обменять на память города.', body: 'Слово не исчезает — оно переходит к тому, кто принял условие. Отозванное имя перестаёт звучать в колоколе, но продолжает жить в свитках Архива. Плата за возврат всегда равна одному воспоминанию.', tags: ['магия', 'имена'], linkedCharacters: [mira.id], linkedLore: [], x: 620, y: 430 };
    const lorePort = { id: BS.uid('lore'), title: 'Вересковый порт', category: 'Места', isEvent: false, date: '', summary: 'Город на семьдесят два шага от маяка до ратуши.', body: 'Порт стоит на узкой косе. Главная достопримечательность — колокольня без языка, которую жители обходят стороной. Улицы именуются по числу шагов от набережной.', tags: ['город'], linkedCharacters: [lira.id], linkedLore: [], x: 90, y: 430 };
    const loreArchive = { id: BS.uid('lore'), title: 'Архив под ратушей', category: 'Организации', isEvent: false, date: '', summary: 'Хранилище свитков, где за доступ берут имена.', body: 'Архив не подчиняется совету порта. Сторож единолично решает, кому открыть нижний зал. Говорят, в самом низу лежат свитки с именами тех, кто ещё не родился.', tags: ['свитки', 'сделка'], linkedCharacters: [mira.id], linkedLore: [], x: 350, y: 430 };

    const figIvan = { id: BS.uid('lore'), title: 'Иван IV Грозный', category: 'Исторические личности', isEvent: false, isFigure: true, fullName: 'Иван Васильевич', lifeYears: '1530–1584', date: 'XVI век', summary: 'Первый русский царь, образец державной власти и её цены.', biography: 'Правил с 1547 года, провел централизацию управления, присоединил Казань и Астрахань. Его эпоха часто служит ориентиром для исторических сюжетов о власти и доверии.', body: '', tags: ['история', 'личность'], linkedCharacters: [], linkedLore: [], x: 60, y: 330 };
    s.lore = [evAsh, loreWord, lorePort, loreArchive, evFounding, evPledge, evReturn, figIvan];
    s.loreLinks = [
      { id: BS.uid('llink'), from: evFounding.id, to: evPledge.id, type: 'Произошло раньше', description: 'Через полвека после основания город вступил в договор.' },
      { id: BS.uid('llink'), from: evPledge.id, to: evAsh.id, type: 'Привело к', description: 'Условие клятвы было выполнено в Пепельный май: тридцать два имени отозваны.' },
      { id: BS.uid('llink'), from: loreWord.id, to: evAsh.id, type: 'Подсказывает', description: 'Правило Отозванного Слова объясняет, почему колокол замолчал.' },
      { id: BS.uid('llink'), from: loreArchive.id, to: evPledge.id, type: 'Связано с', description: 'В Архиве хранится оригинал клятвы.' },
      { id: BS.uid('llink'), from: evAsh.id, to: evReturn.id, type: 'Привело к', description: 'Исчезновение брата и молчание колокола привели Лиру обратно в порт.' }
    ];

    s.ideas = [
      { id: BS.uid('idea'), title: 'Колокол звонит только для тех, кто забыл имя', body: 'Поворот в середине второй части: Лира слышит звон, хотя язык по-прежнему у Эйрона.', tags: ['поворот'], status: 'Новая', createdAt: BS.now(), groupId: 'grp_plot' },
      { id: BS.uid('idea'), title: 'Сцена на крыше Архива под пеплопадом', body: 'Лира и Эйрон спорят, пока сверху падает тёплый пепел.', tags: [], status: 'Новая', createdAt: BS.now(), groupId: 'grp_scenes' },
      { id: BS.uid('idea'), title: 'Дневник брата с перевёрнутыми датами', body: 'Подсказка: даты идут в обратном порядке, если читать их при свете маяка.', tags: ['подсказка'], status: 'В работе', createdAt: BS.now(), groupId: 'grp_plot' },
      { id: BS.uid('idea'), title: 'У Миры шрам от пепла на левой руке', body: 'Опознавательный знак: она была в колокольне в ту ночь.', tags: [], status: 'Новая', createdAt: BS.now(), groupId: 'grp_chars' },
      { id: BS.uid('idea'), title: 'Остров, где не действует Отозванное Слово', body: 'Место, куда можно увезти имя, чтобы оно снова зазвучало.', tags: [], status: 'Новая', createdAt: BS.now(), groupId: 'grp_world' }
    ];

    const act1 = s.acts[0], act2 = s.acts[1], act3 = s.acts[2];
    s.beats = [
      { id: BS.uid('beat'), actId: act1.id, title: 'Возвращение в порт', type: 'Завязка', description: 'Лира приезжает на похороны колокола и замечает семьдесят два шага.', tension: 3, chapterId: ch1.id, characterIds: [lira.id] },
      { id: BS.uid('beat'), actId: act1.id, title: 'Молчащий колокол', type: 'Подсказка', description: 'Язык колокола отозван, а не украден. Первый намёк на Сделку.', tension: 4, chapterId: ch1.id, characterIds: [lira.id, eiron.id] },
      { id: BS.uid('beat'), actId: act2.id, title: 'Сделка в Архиве', type: 'Конфликт', description: 'Мира требует имя Лиры за доступ к свиткам.', tension: 6, chapterId: ch2.id, characterIds: [lira.id, mira.id] },
      { id: BS.uid('beat'), actId: act2.id, title: 'Эйрон на маяке', type: 'Поворот', description: 'Оказывается, Эйрон хранит обломок языка и считает шаги иначе.', tension: 8, chapterId: ch3.id, characterIds: [lira.id, eiron.id] },
      { id: BS.uid('beat'), actId: act3.id, title: 'Возврат голоса', type: 'Кульминация', description: 'Лира решается назвать своё имя вслух, чтобы вернуть брата.', tension: 10, chapterId: '', characterIds: [lira.id, mira.id] },
      { id: BS.uid('beat'), actId: act3.id, title: 'Новый счёт', type: 'Развязка', description: 'Город просыпается, колокол бьёт семьдесят три раза.', tension: 5, chapterId: '', characterIds: [lira.id] }
    ];

    s.beatLinks = [
      { id: BS.uid('blink'), from: s.beats[0].id, to: s.beats[1].id, type: 'Приводит к', description: 'Семьдесят два шага приводят Лиру к молчащей колокольне.' },
      { id: BS.uid('blink'), from: s.beats[1].id, to: s.beats[2].id, type: 'Приводит к', description: 'Отозванный язык подталкивает Лиру к Архиву.' },
      { id: BS.uid('blink'), from: s.beats[2].id, to: s.beats[3].id, type: 'Приводит к', description: 'Условие Миры отправляет Лиру к Эйрону на маяк.' },
      { id: BS.uid('blink'), from: s.beats[1].id, to: s.beats[4].id, type: 'Отсылка', description: 'Тот же язык колокола понадобится в кульминации.' },
      { id: BS.uid('blink'), from: s.beats[3].id, to: s.beats[5].id, type: 'Приводит к', description: 'Семьдесят три шага Эйрона разгадываются в финале.' }
    ];

    const mPort = BS.uid('mark'), mLight = BS.uid('mark'), mArchive = BS.uid('mark'), mBroken = BS.uid('mark'), mIsle = BS.uid('mark'), mAsh = BS.uid('mark');
    s.worldMap = {
      title: 'Карта Верескового залива',
      background: 'parchment',
      regions: [
        { id: BS.uid('reg'), title: 'Пепельные земли', color: '#a58bd0', note: 'Зона пепельного дождя семилетней давности.',
          points: [[140, 130], [290, 95], [420, 155], [380, 270], [225, 305], [120, 235]] },
        { id: BS.uid('reg'), title: 'Солёные болота', color: '#7dbb94', note: '',
          points: [[620, 430], [790, 400], [870, 500], [740, 585], [590, 540]] }
      ],
      strokes: [
        { id: BS.uid('stroke'), color: '#6e5b42', width: 2.5, points: [[180, 60], [230, 110], [280, 175], [310, 240], [360, 300], [430, 340], [500, 345], [570, 390], [610, 460], [640, 540], [690, 620]] },
        { id: BS.uid('stroke'), color: '#8a7355', width: 1.4, points: [[420, 100], [470, 160], [520, 200], [560, 255]] }
      ],
      markers: [
        { id: mPort, title: 'Вересковый порт', type: 'Город', color: '#d8a25e', x: 470, y: 285, description: 'Семьдесят два шага от маяка до ратуши.', loreId: lorePort.id },
        { id: mLight, title: 'Маяк', type: 'Маяк', color: '#d99bbf', x: 390, y: 215, description: 'От него отсчитывают городские шаги.', loreId: '' },
        { id: mArchive, title: 'Архив под ратушей', type: 'Крепость', color: '#a58bd0', x: 525, y: 320, description: 'Хранится оригинал клятвы.', loreId: loreArchive.id },
        { id: mBroken, title: 'Разбитый маяк', type: 'Маяк', color: '#7aa7d9', x: 705, y: 195, description: 'Здесь Эйрон хранит обломок колокольного языка.', loreId: '' },
        { id: mIsle, title: 'Остров Безмолвия', type: 'Точка интереса', color: '#84c2c0', x: 190, y: 470, description: 'Место, где не действует Отозванное Слово.', loreId: '' },
        { id: mAsh, title: 'Пепельная бухта', type: 'Водоём', color: '#d47c7c', x: 255, y: 210, description: 'Залив, покрытый золой в Пепельный май.', loreId: evAsh.id }
      ],
      routes: [
        { id: BS.uid('route'), from: mLight, to: mPort, type: 'Дорога', label: '72 шага' },
        { id: BS.uid('route'), from: mPort, to: mArchive, type: 'Дорога', label: '' },
        { id: BS.uid('route'), from: mPort, to: mBroken, type: 'Дорога', label: 'Береговая тропа' },
        { id: BS.uid('route'), from: mAsh, to: mIsle, type: 'Морской путь', label: 'Пепельный фарватер' }
      ]
    };

    s.settings.activeChapterId = ch1.id;
    s.settings.activeCharacterId = lira.id;
    s.settings.activeLoreId = s.lore[0].id;
    return s;
  };

  BS.normalize = function (raw) {
    const base = BS.emptyProject();
    if (!raw || typeof raw !== 'object') return BS.demoProject();
    const s = Object.assign({}, base, raw);
    s.meta = Object.assign({}, base.meta, raw.meta || {});
    s.settings = Object.assign({}, base.settings, raw.settings || {});
    s.parts = Array.isArray(raw.parts) ? raw.parts.map((p) => ({
      id: p.id || BS.uid('part'),
      title: p.title || 'Без названия',
      description: p.description || '',
      chapters: Array.isArray(p.chapters) ? p.chapters.map((c) => {
        const text = c.text || BS.htmlToText(c.html || '');
        const html = c.html || BS.textToHtml(text);
        return {
          id: c.id || BS.uid('ch'),
          title: c.title || 'Без названия',
          summary: c.summary || '',
          status: c.status || 'Черновик',
          pov: c.pov || '',
          wordGoal: Number(c.wordGoal) || 0,
          text,
          html,
          footnotes: Array.isArray(c.footnotes) ? c.footnotes : [],
          history: Array.isArray(c.history) ? c.history : []
        };
      }) : []
    })) : base.parts;
    s.characters = Array.isArray(raw.characters) ? raw.characters.map((c) => Object.assign({
      name: '', role: '', age: '', appearance: '', personality: '', motivation: '', arc: '', notes: '', color: '#d8a25e', tags: [], x: 200, y: 150,
      photo: '', fullName: '', alias: '', birth: '', death: '', origin: '', occupation: '', status: '', height: '', eyes: '', hair: '', voice: '',
      strengths: '', weaknesses: '', fears: '', habits: '', speech: '', secrets: '', relationsNote: '', items: '', quotes: '', bio: ''
    }, c)) : [];
    s.relationships = Array.isArray(raw.relationships) ? raw.relationships : [];
    s.relationTypes = Array.isArray(raw.relationTypes) && raw.relationTypes.length
      ? raw.relationTypes.slice()
      : Array.from(new Set(BS.RELATION_TYPES.concat(s.relationships.map((r) => r.type).filter(Boolean))));
    s.lore = Array.isArray(raw.lore) ? raw.lore.map((l) => Object.assign({
      title: '', category: 'Другое', summary: '', body: '', tags: [], linkedCharacters: [], linkedLore: [],
      isEvent: false, date: '', year: null, x: 0, y: 0,
      isFigure: false, lifeYears: '', fullName: '', biography: '', image: ''
    }, l)) : [];
    s.loreCategories = Array.isArray(raw.loreCategories) && raw.loreCategories.length
      ? raw.loreCategories.slice()
      : Array.from(new Set(BS.LORE_CATEGORIES.concat(s.lore.map((l) => l.category).filter(Boolean))));
    if (!s.loreCategories.includes('Другое')) s.loreCategories.push('Другое');
    s.loreLinks = Array.isArray(raw.loreLinks) ? raw.loreLinks : [];
    s.ideas = Array.isArray(raw.ideas) ? raw.ideas : [];
    s.ideaGroups = Array.isArray(raw.ideaGroups)
      ? raw.ideaGroups.map((g) => Object.assign({ id: BS.uid('grp'), title: 'Группа', color: '#d8a25e' }, g))
      : BS.DEFAULT_IDEA_GROUPS.map((g) => Object.assign({}, g));
    s.acts = Array.isArray(raw.acts) && raw.acts.length ? raw.acts : base.acts;
    s.beats = Array.isArray(raw.beats) ? raw.beats : [];
    s.beatLinks = Array.isArray(raw.beatLinks) ? raw.beatLinks : [];
    s.worldMap = Object.assign(BS.emptyWorldMap(), raw.worldMap || {});
    ['strokes', 'regions', 'markers', 'routes'].forEach((k) => {
      if (!Array.isArray(s.worldMap[k])) s.worldMap[k] = [];
    });
    if (!s.settings.editorMode) s.settings.editorMode = 'pages';
    if (!s.settings.theme) s.settings.theme = 'dark';
    if (!s.settings.paperFont) s.settings.paperFont = 'serif';
    s.writingLog = raw.writingLog && typeof raw.writingLog === 'object' ? raw.writingLog : {};
    return s;
  };

  BS.buildManuscript = function (state) {
    const lines = [];
    lines.push('# ' + (state.meta.title || 'Без названия'));
    if (state.meta.author) lines.push('*Автор: ' + state.meta.author + '*');
    if (state.meta.genre) lines.push('*Жанр: ' + state.meta.genre + '*');
    lines.push('');
    (state.parts || []).forEach((part, pi) => {
      lines.push('## ' + (part.title || 'Часть ' + (pi + 1)));
      if (part.description) lines.push('> ' + part.description);
      lines.push('');
      (part.chapters || []).forEach((ch, ci) => {
        lines.push('### ' + (ch.title || 'Глава ' + (ci + 1)));
        if (ch.summary) lines.push('> ' + ch.summary);
        lines.push('');
        lines.push(ch.html ? BS.htmlToMarkdown(ch.html, ch.footnotes) : (ch.text || '').trim());
        lines.push('');
      });
    });
    return lines.join('\n');
  };

  const listeners = new Set();
  let saveTimer = null;

  function setIndicator(text, saving) {
    const el = document.getElementById('save-indicator');
    if (el) {
      el.textContent = text;
      el.classList.toggle('saving', !!saving);
    }
  }

  BS.Store = {
    state: null,
    filePath: null,

    async init() {
      let loaded = null;
      if (window.desktop) {
        try {
          const result = await window.desktop.readProject();
          if (result && result.data) {
            loaded = { data: result.data, filePath: result.filePath };
          } else if (result && result.error) {
            BS.toast(result.error);
          }
        } catch (err) {
          BS.toast('Ошибка загрузки: ' + err.message);
        }
      }
      this.state = loaded ? BS.normalize(loaded.data) : BS.demoProject();
      this.filePath = loaded ? loaded.filePath : null;
      this.emit('load');
      await this.saveNow();
    },

    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    emit(reason) {
      listeners.forEach((fn) => {
        try { fn(reason || 'structure'); } catch (err) { console.error('BS listener:', err); }
      });
    },

    update(mutator, reason) {
      mutator(this.state);
      this.state.meta.updatedAt = BS.now();
      this.scheduleSave();
      this.emit(reason || 'structure');
    },

    replace(data, filePath) {
      this.state = BS.normalize(data);
      this.filePath = filePath || null;
      this.scheduleSave();
      this.emit('load');
    },

    scheduleSave() {
      setIndicator('Сохранение…', true);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => this.saveNow(), 700);
    },

    async saveNow() {
      clearTimeout(saveTimer);
      if (!window.desktop) { setIndicator('Локальный режим'); return this.filePath; }
      try {
        setIndicator('Сохранение…', true);
        this.filePath = await window.desktop.writeProject(this.state, this.filePath);
        setIndicator('Сохранено · ' + BS.now(), false);
      } catch (err) {
        setIndicator('Ошибка сохранения', false);
        BS.toast('Не удалось сохранить: ' + err.message);
      }
      return this.filePath;
    }
  };

  BS.setSaveIndicator = setIndicator;
})(window.BS);
