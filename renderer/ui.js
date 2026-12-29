(function (BS) {
  'use strict';

  BS.on = function (root, selector, event, handler) {
    root.querySelectorAll(selector).forEach((el) => el.addEventListener(event, handler));
  };

  BS.toast = function (message) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  };

  BS.modal = function ({ title, body, footer, width, onMount }) {
    const root = document.getElementById('modal-root');
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML =
      '<div class="modal" ' + (width ? 'style="width:' + BS.esc(width) + 'px"' : '') + '>' +
        '<div class="modal-head"><span>' + BS.esc(title || '') + '</span>' +
          '<button class="btn btn-icon btn-ghost" data-close aria-label="Закрыть">✕</button></div>' +
        '<div class="modal-body">' + (body || '') + '</div>' +
        (footer ? '<div class="modal-foot">' + footer + '</div>' : '') +
      '</div>';
    root.innerHTML = '';
    root.appendChild(backdrop);

    const close = () => {
      root.innerHTML = '';
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop || e.target.closest('[data-close]')) close(); });
    if (onMount) onMount(backdrop.querySelector('.modal'), close);
    return close;
  };

  BS.confirm = function (title, text) {
    return new Promise((resolve) => {
      BS.modal({
        title: title,
        body: '<p class="dim" style="margin:0">' + BS.esc(text || '') + '</p>',
        footer: '<button class="btn" data-close>Отмена</button><button class="btn btn-danger" data-ok>Удалить</button>',
        onMount(modal, close) {
          modal.querySelector('[data-ok]').addEventListener('click', () => { close(); resolve(true); });
          modal.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) resolve(false); });
        }
      });
    });
  };

  BS.parseTags = function (str) {
    return String(str || '').split(',').map((t) => t.trim()).filter(Boolean);
  };

  BS.initials = function (name) {
    return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
  };

  BS.avatarHtml = function (char, cls) {
    const extra = cls ? ' ' + cls : '';
    if (char && char.photo) {
      return '<div class="avatar avatar-photo' + extra + '" style="background:' + BS.esc(char.color || '#d8a25e') + '"><img src="' + BS.esc(char.photo) + '" alt="" /></div>';
    }
    return '<div class="avatar' + extra + '" style="background:' + BS.esc((char && char.color) || '#d8a25e') + '">' + BS.esc(BS.initials(char && char.name)) + '</div>';
  };

  BS.tagChips = function (tags) {
    return (tags || []).map((t) => '<span class="chip">' + BS.esc(t) + '</span>').join('');
  };

  BS.selectOptions = function (items, selected) {
    return items.map((item) => {
      const val = typeof item === 'string' ? item : item.value;
      const label = typeof item === 'string' ? item : item.label;
      return '<option value="' + BS.esc(val) + '"' + (val === selected ? ' selected' : '') + '>' + BS.esc(label) + '</option>';
    }).join('');
  };

  // Element drag-and-drop reorder helper. onDrop(draggedId, targetId) returns 'before' | 'after' | null
  BS.bindDragList = function (container, itemSelector, getId, onDrop) {
    let draggingId = null;
    container.querySelectorAll(itemSelector).forEach((el) => {
      el.setAttribute('draggable', 'true');
      el.addEventListener('dragstart', (e) => {
        draggingId = getId(el);
        el.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', draggingId);
      });
      el.addEventListener('dragend', () => {
        draggingId = null;
        container.querySelectorAll('.dragging, .drag-over').forEach((n) => n.classList.remove('dragging', 'drag-over'));
      });
      el.addEventListener('dragover', (e) => {
        if (!draggingId || getId(el) === draggingId) return;
        e.preventDefault();
        el.classList.add('drag-over');
      });
      el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        const targetId = getId(el);
        el.classList.remove('drag-over');
        if (!draggingId || draggingId === targetId) return;
        const rect = el.getBoundingClientRect();
        const position = (e.clientY - rect.top) < rect.height / 2 ? 'before' : 'after';
        onDrop(draggingId, targetId, position);
      });
    });
  };
})(window.BS);
