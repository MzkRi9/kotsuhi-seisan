/* =========================================================
   交通費精算書作成アプリ（Vanilla JS / 外部ライブラリなし）
   ========================================================= */
(() => {
  'use strict';

  /* ---------- 定数・ユーティリティ ---------- */
  const STORAGE_KEY = 'kotsuhi-seisan:draft:v1';
  const FARE_KEY = 'kotsuhi-seisan:fares:v1';
  const HOME_KEY = 'kotsuhi-seisan:home:v1';
  const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

  const ICONS = {
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    left: '<path d="M15 6l-6 6 6 6"/>',
    right: '<path d="M9 6l6 6-6 6"/>',
    train: '<rect x="5.5" y="3" width="13" height="14" rx="3"/><path d="M5.5 10.5h13M9 21l1.5-4M15 21l-1.5-4"/><circle cx="9" cy="13.8" r=".6"/><circle cx="15" cy="13.8" r=".6"/>',
    bus: '<rect x="4" y="3.5" width="16" height="14" rx="2.5"/><path d="M4 10h16M7.5 20.5v-3M16.5 20.5v-3"/><circle cx="8" cy="14" r=".6"/><circle cx="16" cy="14" r=".6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M7 7l10 10M17 7L7 17"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    sort: '<path d="M7 4v16M3.5 16.5L7 20l3.5-3.5M17 20V4M13.5 7.5L17 4l3.5 3.5"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    alert: '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>',
    info: '<path d="M12 11v5M12 7.5v.5"/><circle cx="12" cy="12" r="9"/>',
    list: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M8 9h8M8 12.5h8M8 16h5"/>',
  };
  const icon = (name, size = 18) =>
    `<svg class="ic ic-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

  const METHODS = [
    { value: '電車', label: '電車', icon: 'train' },
    { value: 'バス', label: 'バス', icon: 'bus' },
  ];
  const TRIPS = [
    { value: '往復', label: '往復' },
    { value: '片道', label: '片道' },
  ];

  const pad = (n) => String(n).padStart(2, '0');
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromISO = (s) => {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const fmtJP = (s) => {
    const d = fromISO(s);
    return d ? `${d.getFullYear()}年${pad(d.getMonth() + 1)}月${pad(d.getDate())}日` : '';
  };
  const fmtRow = (s) => {
    const d = fromISO(s);
    return d ? `${d.getMonth() + 1}/${d.getDate()} (${WEEK[d.getDay()]})` : '';
  };
  const fmtPdfDate = (s) => {
    const d = fromISO(s);
    return d ? `${pad(d.getMonth() + 1)}/${pad(d.getDate())}(${WEEK[d.getDay()]})` : '';
  };
  const yen = (n) => Number(n || 0).toLocaleString('ja-JP');
  const uid = () => Math.random().toString(36).slice(2, 10);
  const toHalfDigits = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

  const defaultTitle = () => {
    const d = new Date();
    return `${d.getFullYear()}年${pad(d.getMonth() + 1)}月交通費精算書`;
  };
  const titleMonth = () => {
    const m = /(\d{4})\s*年\s*(\d{1,2})\s*月/.exec(state.title);
    return m ? new Date(+m[1], +m[2] - 1, 1) : new Date();
  };

  const newRow = () => ({ id: uid(), date: '', method: '電車', from: '', vias: [], to: '', trip: '往復', fare: '', reason: '' });
  const amountOf = (r) => (Number(r.fare) || 0) * (r.trip === '往復' ? 2 : 1);
  const totalOf = () => state.rows.reduce((s, r) => s + amountOf(r), 0);

  /* ---------- 状態・保存 ---------- */
  const fresh = () => ({ title: defaultTitle(), settleDate: toISO(new Date()), applicant: '', rows: [] });

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || !Array.isArray(s.rows)) return null;
      return {
        ...fresh(),
        ...s,
        rows: s.rows.map((r) => ({ ...newRow(), ...r, vias: Array.isArray(r.vias) ? r.vias : [] })),
      };
    } catch (e) {
      return null;
    }
  }

  let state = load() || fresh();
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* 保存不可環境 */ }
      renderHome(); // 行の増減・乗車駅の変更に合わせて「既存の行に反映」の可否を更新
    }, 200);
  }

  /* ---------- 運賃の自動計算（経路ごとの運賃を記憶） ---------- */
  const cleanVias = (r) => r.vias.map((v) => v.trim()).filter(Boolean);
  const routeKey = (r) => [r.method, r.from.trim(), ...cleanVias(r), r.to.trim()].join('|');
  const reverseKey = (r) => [r.method, r.to.trim(), ...cleanVias(r).reverse(), r.from.trim()].join('|');

  function getFares() {
    try { return JSON.parse(localStorage.getItem(FARE_KEY)) || {}; } catch (e) { return {}; }
  }
  function rememberFare(r) {
    if (!r.from.trim() || !r.to.trim() || !r.fare) return;
    const f = getFares();
    f[routeKey(r)] = r.fare;
    try { localStorage.setItem(FARE_KEY, JSON.stringify(f)); } catch (e) { /* noop */ }
  }
  function lookupFare(r) {
    if (!r.from.trim() || !r.to.trim()) return null;
    const key = routeKey(r), rev = reverseKey(r);
    // 1) 今回の明細に同じ経路があればそれを優先
    const same = state.rows.find((o) => o !== r && o.fare && (routeKey(o) === key || routeKey(o) === rev));
    if (same) return same.fare;
    // 2) 過去に入力した経路
    const f = getFares();
    return f[key] || f[rev] || null;
  }

  /* ---------- DOM ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $title = $('#title');
  const $settle = $('#settleDate');
  const $applicant = $('#applicant');
  const $home = $('#homeStation');
  const $homeSave = $('#homeSave');
  const $homeApply = $('#homeApply');
  const $add = $('#addRow');
  const $sort = $('#sortRows');
  const $rows = $('#sheet');
  const $addBody = $('#addBody');
  const $total = $('#total');
  const $count = $('#rowCount');
  const $download = $('#download');
  const $clear = $('#clearAll');
  const $scroll = $('#tableScroll');

  document.querySelectorAll('[data-icon]').forEach((el) => {
    el.outerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 18);
  });

  /* =========================================================
     ポップオーバー（カレンダー・プルダウン共通）
     ========================================================= */
  let activePop = null;

  function closePopover() {
    if (!activePop) return;
    const { el, anchor } = activePop;
    activePop = null;
    el.remove();
    anchor.classList.remove('is-open');
    anchor.setAttribute('aria-expanded', 'false');
  }

  function openPopover(anchor, el) {
    closePopover();
    el.classList.add('popover');
    document.body.appendChild(el);
    anchor.classList.add('is-open');
    anchor.setAttribute('aria-expanded', 'true');
    activePop = { el, anchor };
    positionPopover(anchor, el);
  }

  function positionPopover(anchor, el) {
    const r = anchor.getBoundingClientRect();
    const pw = el.offsetWidth, ph = el.offsetHeight;
    const vw = document.documentElement.clientWidth;
    let left = r.left;
    if (left + pw > vw - 8) left = Math.max(8, Math.min(r.right - pw, vw - 8 - pw));
    let top = r.bottom + 6;
    if (top + ph > window.innerHeight - 8 && r.top - 6 - ph > 8) top = r.top - 6 - ph;
    el.style.left = `${left + window.scrollX}px`;
    el.style.top = `${top + window.scrollY}px`;
  }

  document.addEventListener('pointerdown', (e) => {
    if (activePop && !activePop.el.contains(e.target) && !activePop.anchor.contains(e.target)) closePopover();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activePop && !document.querySelector('.modal-backdrop')) {
      const a = activePop.anchor;
      closePopover();
      a.focus();
    }
    // プルダウン・日付ボタンで ↓ キーを押したら開く
    if (e.key === 'ArrowDown' && e.target.classList && e.target.classList.contains('trigger') && !e.target.classList.contains('is-open')) {
      e.preventDefault();
      e.target.click();
    }
  });
  window.addEventListener('resize', closePopover);
  $scroll.addEventListener('scroll', closePopover, { passive: true });

  /* ---------- カレンダー ---------- */
  function openDatePicker(anchor, value, onPick, fallbackMonth) {
    if (activePop && activePop.anchor === anchor) { closePopover(); return; }

    const todayISO = toISO(new Date());
    const base = fromISO(value) || fallbackMonth || new Date();
    let vy = base.getFullYear();
    let vm = base.getMonth();

    const el = document.createElement('div');
    el.className = 'cal';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '日付を選択');

    const render = (focusISO) => {
      const first = new Date(vy, vm, 1);
      const startDay = 1 - first.getDay();
      let days = '';
      for (let i = 0; i < 42; i++) {
        const d = new Date(vy, vm, startDay + i);
        const iso = toISO(d);
        const cls = ['cal-day'];
        if (d.getMonth() !== vm) cls.push('is-out');
        if (iso === todayISO) cls.push('is-today');
        if (iso === value) cls.push('is-selected');
        days += `<button type="button" class="${cls.join(' ')}" data-date="${iso}" tabindex="-1"
          aria-label="${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）"
          ${iso === value ? 'aria-pressed="true"' : ''}>${d.getDate()}</button>`;
      }
      el.innerHTML = `
        <div class="cal-head">
          <button type="button" class="cal-nav" data-nav="-1" aria-label="前の月">${icon('left', 18)}</button>
          <div class="cal-title" aria-live="polite">${vy}年<strong>${vm + 1}</strong>月</div>
          <button type="button" class="cal-nav" data-nav="1" aria-label="次の月">${icon('right', 18)}</button>
        </div>
        <div class="cal-week">${WEEK.map((w) => `<span>${w}</span>`).join('')}</div>
        <div class="cal-grid">${days}</div>
        <div class="cal-foot">
          <button type="button" class="cal-today" data-today>今日</button>
          <button type="button" class="cal-close" data-close>閉じる</button>
        </div>`;
      const target =
        el.querySelector(`[data-date="${focusISO}"]`) ||
        el.querySelector('.cal-day.is-selected:not(.is-out)') ||
        el.querySelector('.cal-day.is-today:not(.is-out)') ||
        el.querySelector('.cal-day:not(.is-out)');
      target.tabIndex = 0;
      return target;
    };

    const shift = (n) => {
      const d = new Date(vy, vm + n, 1);
      vy = d.getFullYear();
      vm = d.getMonth();
      render();
      el.querySelector(`[data-nav="${n}"]`).focus();
    };
    const pick = (iso) => {
      onPick(iso);
      closePopover();
      anchor.focus();
    };

    el.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-nav]');
      if (nav) return shift(Number(nav.dataset.nav));
      const day = e.target.closest('[data-date]');
      if (day) return pick(day.dataset.date);
      if (e.target.closest('[data-today]')) return pick(todayISO);
      if (e.target.closest('[data-close]')) { closePopover(); anchor.focus(); }
    });

    el.addEventListener('keydown', (e) => {
      const day = e.target.closest('.cal-day');
      if (!day) return;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      const d = fromISO(day.dataset.date);
      if (step !== undefined) d.setDate(d.getDate() + step);
      else if (e.key === 'PageUp') d.setMonth(d.getMonth() - 1);
      else if (e.key === 'PageDown') d.setMonth(d.getMonth() + 1);
      else return;
      e.preventDefault();
      vy = d.getFullYear();
      vm = d.getMonth();
      render(toISO(d)).focus();
    });

    const first = render();
    openPopover(anchor, el);
    first.focus({ preventScroll: true });
  }

  /* ---------- プルダウン ---------- */
  function openSelect(anchor, options, value, onPick) {
    if (activePop && activePop.anchor === anchor) { closePopover(); return; }

    const el = document.createElement('div');
    el.className = 'menu';
    el.setAttribute('role', 'listbox');
    el.innerHTML = options.map((o) => `
      <button type="button" class="menu-item${o.value === value ? ' is-selected' : ''}" role="option"
        aria-selected="${o.value === value}" data-value="${o.value}">
        ${o.icon ? icon(o.icon, 16) : ''}<span class="menu-label">${o.label}</span>
        <span class="menu-check">${icon('check', 16)}</span>
      </button>`).join('');
    el.style.minWidth = `${anchor.offsetWidth}px`;

    el.addEventListener('click', (e) => {
      const it = e.target.closest('.menu-item');
      if (!it) return;
      onPick(it.dataset.value);
      closePopover();
      anchor.focus();
    });
    el.addEventListener('keydown', (e) => {
      const items = [...el.querySelectorAll('.menu-item')];
      const i = items.indexOf(document.activeElement);
      let next = null;
      if (e.key === 'ArrowDown') next = items[(i + 1) % items.length];
      else if (e.key === 'ArrowUp') next = items[(i - 1 + items.length) % items.length];
      else if (e.key === 'Home') next = items[0];
      else if (e.key === 'End') next = items[items.length - 1];
      else if (e.key === 'Tab') { closePopover(); return; }
      if (next) { e.preventDefault(); next.focus(); }
    });

    openPopover(anchor, el);
    (el.querySelector('.is-selected') || el.querySelector('.menu-item')).focus({ preventScroll: true });
  }

  /* =========================================================
     モーダル（アラート・確認ダイアログ）
     ========================================================= */
  function modal({ type = 'info', title = '', message = '', list = [], okText = 'OK', cancelText = null } = {}) {
    return new Promise((resolve) => {
      closePopover();
      const prevFocus = document.activeElement;
      const prevOverflow = document.body.style.overflow;
      const iconName = { warn: 'alert', danger: 'trash', success: 'check', info: 'info' }[type] || 'info';

      const back = document.createElement('div');
      back.className = 'modal-backdrop';
      back.innerHTML = `
        <div class="modal modal-${type}" role="alertdialog" aria-modal="true" aria-labelledby="modalTitle" aria-describedby="modalMsg">
          <div class="modal-icon">${icon(iconName, 22)}</div>
          <h2 class="modal-title" id="modalTitle"></h2>
          <p class="modal-msg" id="modalMsg"></p>
          <ul class="modal-list"></ul>
          <div class="modal-actions"></div>
        </div>`;
      $('.modal-title', back).textContent = title;
      const msgEl = $('.modal-msg', back);
      if (message) msgEl.textContent = message; else msgEl.remove();

      const ul = $('.modal-list', back);
      if (list.length) {
        const MAX = 10;
        list.slice(0, MAX).forEach((t) => {
          const li = document.createElement('li');
          li.textContent = t;
          ul.appendChild(li);
        });
        if (list.length > MAX) {
          const li = document.createElement('li');
          li.textContent = `ほか ${list.length - MAX} 件`;
          ul.appendChild(li);
        }
      } else ul.remove();

      const actions = $('.modal-actions', back);
      let cancelBtn = null;
      if (cancelText) {
        cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary';
        cancelBtn.textContent = cancelText;
        actions.appendChild(cancelBtn);
      }
      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = `btn ${type === 'danger' ? 'btn-danger' : 'btn-primary'}`;
      okBtn.textContent = okText;
      actions.appendChild(okBtn);

      let done = false;
      const close = (val) => {
        if (done) return;
        done = true;
        document.removeEventListener('keydown', onKey, true);
        back.classList.add('is-leaving');
        setTimeout(() => back.remove(), 160);
        document.body.style.overflow = prevOverflow;
        if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
        resolve(val);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(!cancelText); }
        if (e.key === 'Tab') {
          const btns = [...actions.querySelectorAll('button')];
          const i = btns.indexOf(document.activeElement);
          e.preventDefault();
          btns[(i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length].focus();
        }
      };

      okBtn.addEventListener('click', () => close(true));
      if (cancelBtn) cancelBtn.addEventListener('click', () => close(false));
      back.addEventListener('pointerdown', (e) => { if (e.target === back) close(!cancelText); });
      document.addEventListener('keydown', onKey, true);

      document.body.appendChild(back);
      document.body.style.overflow = 'hidden';
      (type === 'danger' && cancelBtn ? cancelBtn : okBtn).focus();
    });
  }

  /* ---------- トースト ---------- */
  let toastTimer;
  function toast(msg) {
    let el = $('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.innerHTML = '<span class="toast-dot"></span><span class="toast-msg"></span>';
      document.body.appendChild(el);
    }
    $('.toast-msg', el).textContent = msg;
    el.classList.remove('is-show');
    void el.offsetWidth;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-show'), 2600);
  }

  /* =========================================================
     ヘッダー（タイトル・精算日・申請人）
     ========================================================= */
  function renderHeader() {
    $title.value = state.title;
    $applicant.value = state.applicant;
    $settle.querySelector('.field-value').textContent = fmtJP(state.settleDate) || '日付を選択';
    $settle.classList.toggle('is-empty', !state.settleDate);
  }

  $title.addEventListener('input', () => {
    state.title = $title.value;
    $title.classList.remove('is-error');
    save();
  });
  $title.addEventListener('blur', () => {
    if (!$title.value.trim()) {
      state.title = defaultTitle();
      $title.value = state.title;
      save();
    }
  });
  $title.addEventListener('keydown', (e) => { if (e.key === 'Enter') $title.blur(); });

  $applicant.addEventListener('input', () => {
    state.applicant = $applicant.value;
    $applicant.classList.remove('is-error');
    save();
  });

  /* ----- 最寄駅（保存した値が新規行の乗車駅の初期値になる） -----
     ・保存：次に「追加」する行から反映（既存行は変更しない）
     ・既存の行に反映：確認のうえ、全行の乗車駅を最寄駅に置き換える
     ・設定扱いのため、明細とは別キーで保存し「クリア」でも消さない */
  const loadHome = () => { try { return localStorage.getItem(HOME_KEY) || ''; } catch (e) { return ''; } };
  let savedHome = loadHome();

  function renderHome() {
    const cur = $home.value.trim();
    const dirty = cur !== savedHome;
    $homeSave.disabled = !dirty;
    $homeSave.classList.toggle('is-saved', !dirty && !!savedHome);
    $homeSave.innerHTML = !dirty && savedHome ? `${icon('check', 14)}保存済み` : '保存';
    // 反映ボタン：保存済みの最寄駅があり、乗車駅が異なる既存行があるときだけ表示
    $homeApply.hidden = dirty || !savedHome || !state.rows.some((r) => r.from.trim() !== savedHome);
  }

  function saveHome() {
    savedHome = $home.value.trim();
    $home.value = savedHome;
    try {
      if (savedHome) localStorage.setItem(HOME_KEY, savedHome);
      else localStorage.removeItem(HOME_KEY);
    } catch (e) { /* noop */ }
    renderHome();
    toast(savedHome ? `最寄駅「${savedHome}」を保存しました。次に追加する行から反映されます` : '最寄駅の設定を解除しました');
  }

  $home.value = savedHome;
  $home.addEventListener('input', () => { $home.classList.remove('is-error'); renderHome(); });
  $home.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!$homeSave.disabled) saveHome(); }
  });
  $homeSave.addEventListener('click', saveHome);

  $homeApply.addEventListener('click', async () => {
    const home = savedHome;
    const targets = state.rows.filter((r) => r.from.trim() !== home);
    if (!home || !targets.length) return;
    const edited = targets.filter((r) => r.from.trim()).length;
    const ok = await modal({
      type: 'warn',
      title: '既存の行に反映しますか？',
      message: `${targets.length} 行の乗車駅を「${home}」に変更します。`
        + (edited ? `（入力済みの乗車駅 ${edited} 行も上書きされます）` : ''),
      okText: '反映する',
      cancelText: 'キャンセル',
    });
    if (!ok) return;
    let filled = 0;
    targets.forEach((r) => {
      r.from = home;
      const tr = rowTr(r.id);
      if (tr) {
        const input = $('[data-key="from"]', tr);
        input.value = home;
        input.classList.remove('is-error');
      }
      // 運賃が未入力なら、記憶している同経路の運賃を入れる
      if (!r.fare && r.to.trim()) {
        const f = lookupFare(r);
        if (f) { setFare(r, f, { flash: true }); filled++; }
      }
      flashRow(r.id);
    });
    save();
    renderHome();
    toast(`${targets.length} 行の乗車駅を反映しました` + (filled ? `（運賃 ${filled} 行を自動入力）` : ''));
  });

  $settle.addEventListener('click', () => {
    openDatePicker($settle, state.settleDate, (iso) => {
      state.settleDate = iso;
      $settle.classList.remove('is-error');
      renderHeader();
      save();
    });
  });

  /* =========================================================
     明細テーブル
     ========================================================= */
  const findRow = (id) => state.rows.find((r) => r.id === id);
  const rowTr = (id) => $rows.querySelector(`tbody[data-id="${id}"]`);

  function methodTriggerHTML(value) {
    const m = METHODS.find((o) => o.value === value) || METHODS[0];
    return `${icon(m.icon, 16)}<span class="field-value">${m.label}</span>${icon('chevron', 16)}`;
  }

  // 1明細 = <tbody>（1行目：各項目 / 2行目：事由）
  function buildRow(r, i) {
    const tr = document.createElement('tbody');
    tr.className = 'rec';
    tr.dataset.id = r.id;
    // 経由駅：未登録なら「＋ 経由駅を追加」ボタン、登録済みなら最後の入力欄の右に＋アイコンだけを置く
    const last = r.vias.length - 1;
    const viaHTML = r.vias.map((_, vi) => `
      <div class="via">
        <div class="via-input">
          <input type="text" class="field field-sm" data-via="${vi}" placeholder="経由駅 ${vi + 1}" autocomplete="off" aria-label="No.${i + 1} 経由駅${vi + 1}">
          <button type="button" class="via-del" data-act="del-via" data-index="${vi}" aria-label="経由駅${vi + 1}を削除">${icon('x', 14)}</button>
        </div>
        ${vi === last
          ? `<button type="button" class="via-add-icon" data-act="add-via" title="経由駅を追加" aria-label="No.${i + 1} 経由駅を追加">${icon('plus', 14)}</button>`
          : '<span class="via-add-spacer" aria-hidden="true"></span>'}
      </div>`).join('');
    const amount = amountOf(r);

    tr.innerHTML = `
      <tr class="row-main">
      <td class="c-no"><span>${i + 1}</span></td>
      <td>
        <button type="button" class="field trigger date-trigger${r.date ? '' : ' is-empty'}" data-act="date"
          aria-haspopup="dialog" aria-expanded="false" aria-label="No.${i + 1} 日付">
          ${icon('calendar', 16)}<span class="field-value">${r.date ? fmtRow(r.date) : '日付を選択'}</span>
        </button>
      </td>
      <td>
        <button type="button" class="field trigger select-trigger" data-act="method"
          aria-haspopup="listbox" aria-expanded="false" aria-label="No.${i + 1} 移動方法">${methodTriggerHTML(r.method)}</button>
      </td>
      <td><input type="text" class="field" data-key="from" placeholder="例）渋谷" autocomplete="off" aria-label="No.${i + 1} 乗車駅"></td>
      <td>
        ${r.vias.length
          ? `<div class="vias">${viaHTML}</div>`
          : `<button type="button" class="via-add" data-act="add-via">${icon('plus', 14)}経由駅を追加</button>`}
      </td>
      <td><input type="text" class="field" data-key="to" placeholder="例）東京" autocomplete="off" aria-label="No.${i + 1} 降車駅"></td>
      <td>
        <button type="button" class="field trigger select-trigger" data-act="trip"
          aria-haspopup="listbox" aria-expanded="false" aria-label="No.${i + 1} 往復／片道">
          <span class="field-value">${r.trip}</span>${icon('chevron', 16)}
        </button>
      </td>
      <td>
        <div class="yen-field">
          <input type="text" class="field" data-key="fare" inputmode="numeric" placeholder="0" autocomplete="off" aria-label="No.${i + 1} 片道運賃">
          <span class="yen-unit">円</span>
        </div>
      </td>
      <td class="c-amount${amount ? '' : ' is-zero'}"><span class="amount">${yen(amount)}</span><span class="unit">円</span></td>
      <td>
        <div class="row-actions">
          <button type="button" class="icon-btn" data-act="dup" title="この行を複製" aria-label="No.${i + 1}を複製">${icon('copy', 16)}</button>
          <button type="button" class="icon-btn icon-btn-danger" data-act="del" title="この行を削除" aria-label="No.${i + 1}を削除">${icon('trash', 16)}</button>
        </div>
      </td>
      </tr>
      <tr class="row-sub">
        <td></td>
        <td colspan="7">
          <div class="reason-field">
            <input type="text" class="field field-sm" data-key="reason" placeholder="事由を入力してください　例）〇〇株式会社 定例打ち合わせ" autocomplete="off" aria-label="No.${i + 1} 事由">
          </div>
        </td>
        <td></td>
        <td></td>
      </tr>`;

    // 値は textContent / value で設定（HTMLエスケープ不要に）
    $('[data-key="reason"]', tr).value = r.reason || '';
    $('[data-key="from"]', tr).value = r.from;
    $('[data-key="to"]', tr).value = r.to;
    $('[data-key="fare"]', tr).value = r.fare ? String(r.fare) : '';
    r.vias.forEach((v, vi) => { $(`[data-via="${vi}"]`, tr).value = v; });
    return tr;
  }

  function renderRows() {
    closePopover();
    $rows.querySelectorAll('tbody.rec').forEach((el) => el.remove());
    const frag = document.createDocumentFragment();
    state.rows.forEach((r, i) => frag.appendChild(buildRow(r, i)));
    $rows.insertBefore(frag, $addBody);
    $sort.disabled = state.rows.length < 2;
    updateTotals();
  }

  function updateAmount(r) {
    const tr = rowTr(r.id);
    if (!tr) return;
    const cell = $('.c-amount', tr);
    const a = amountOf(r);
    $('.amount', cell).textContent = yen(a);
    cell.classList.toggle('is-zero', !a);
  }

  function updateTotals() {
    $total.textContent = yen(totalOf());
    $count.textContent = `${state.rows.length}件`;
  }

  function flashRow(id) {
    const tr = rowTr(id);
    if (!tr) return;
    tr.classList.add('is-new');
    setTimeout(() => tr.classList.remove('is-new'), 1500);
  }

  function setFare(r, value, { flash = false } = {}) {
    r.fare = value;
    const tr = rowTr(r.id);
    if (tr) {
      const input = $('[data-key="fare"]', tr);
      input.value = value ? String(value) : '';
      input.classList.remove('is-error');
      if (flash) {
        input.classList.remove('is-flash');
        void input.offsetWidth;
        input.classList.add('is-flash');
      }
    }
    updateAmount(r);
    updateTotals();
  }

  function sanitizeFare(input, r) {
    const digits = toHalfDigits(input.value).replace(/\D/g, '').slice(0, 7);
    if (input.value !== digits) input.value = digits;
    r.fare = digits ? Number(digits) : '';
    updateAmount(r);
    updateTotals();
  }

  // 経路が確定したタイミングで、記憶している運賃を自動入力
  function tryAutoFare(r) {
    if (r.fare) return;
    const f = lookupFare(r);
    if (f) {
      setFare(r, f, { flash: true });
      save();
      toast('同じ経路の運賃を自動入力しました');
    }
  }

  // 運賃を入力したら、同じ経路で未入力の行にも反映
  function propagateFare(r) {
    if (!r.fare || !r.from.trim() || !r.to.trim()) return;
    const key = routeKey(r), rev = reverseKey(r);
    let n = 0;
    state.rows.forEach((o) => {
      if (o !== r && !o.fare && (routeKey(o) === key || routeKey(o) === rev)) {
        setFare(o, r.fare, { flash: true });
        n++;
      }
    });
    if (n) toast(`同じ経路の ${n} 行にも運賃を反映しました`);
  }

  /* ----- テーブルのイベント（委譲） ----- */
  $rows.addEventListener('input', (e) => {
    const t = e.target;
    const tr = t.closest('tbody[data-id]');
    if (!tr) return;
    const r = findRow(tr.dataset.id);
    if (!r) return;
    t.classList.remove('is-error');

    if (t.dataset.via !== undefined) r.vias[Number(t.dataset.via)] = t.value;
    else if (t.dataset.key === 'fare') { if (!e.isComposing) sanitizeFare(t, r); }
    else if (t.dataset.key) r[t.dataset.key] = t.value;
    save();
  });

  $rows.addEventListener('compositionend', (e) => {
    const t = e.target;
    if (t.dataset.key !== 'fare') return;
    const r = findRow(t.closest('tbody[data-id]').dataset.id);
    if (r) { sanitizeFare(t, r); save(); }
  });

  $rows.addEventListener('change', (e) => {
    const t = e.target;
    const tr = t.closest('tbody[data-id]');
    if (!tr) return;
    const r = findRow(tr.dataset.id);
    if (!r) return;
    if (t.dataset.key === 'fare') {
      sanitizeFare(t, r);
      rememberFare(r);
      propagateFare(r);
      save();
    } else if (t.dataset.key === 'from' || t.dataset.key === 'to' || t.dataset.via !== undefined) {
      tryAutoFare(r);
    }
  });

  $rows.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const tr = b.closest('tbody[data-id]');
    const r = findRow(tr.dataset.id);
    if (!r) return;
    const idx = state.rows.indexOf(r);

    switch (b.dataset.act) {
      case 'date':
        openDatePicker(b, r.date, (iso) => {
          r.date = iso;
          b.classList.remove('is-empty', 'is-error');
          $('.field-value', b).textContent = fmtRow(iso);
          save();
          // カレンダーが閉じてから、日付順の位置へ自動で移動
          setTimeout(() => placeByDate(r), 0);
        }, titleMonth());
        break;

      case 'method':
        openSelect(b, METHODS, r.method, (v) => {
          r.method = v;
          b.innerHTML = methodTriggerHTML(v);
          tryAutoFare(r);
          save();
        });
        break;

      case 'trip':
        openSelect(b, TRIPS, r.trip, (v) => {
          r.trip = v;
          $('.field-value', b).textContent = v;
          updateAmount(r);
          updateTotals();
          save();
        });
        break;

      case 'add-via':
        r.vias.push('');
        renderRows();
        save();
        $(`tbody[data-id="${r.id}"] [data-via="${r.vias.length - 1}"]`).focus();
        break;

      case 'del-via': {
        r.vias.splice(Number(b.dataset.index), 1);
        renderRows();
        save();
        $(`tbody[data-id="${r.id}"] [data-act="add-via"]`).focus();
        tryAutoFare(r);
        break;
      }

      case 'dup': {
        const copy = { ...r, id: uid(), vias: [...r.vias] };
        state.rows.splice(idx + 1, 0, copy);
        renderRows();
        save();
        flashRow(copy.id);
        toast(`No.${idx + 1} を複製しました`);
        break;
      }

      case 'del': {
        const hasContent = r.date || r.from.trim() || r.to.trim() || r.fare || cleanVias(r).length || (r.reason || '').trim();
        if (hasContent) {
          const ok = await modal({
            type: 'danger',
            title: `No.${idx + 1} を削除しますか？`,
            message: 'この操作は元に戻せません。',
            okText: '削除する',
            cancelText: 'キャンセル',
          });
          if (!ok) return;
        }
        state.rows = state.rows.filter((o) => o !== r);
        renderRows();
        save();
        if (!state.rows.length) $add.focus();
        break;
      }
    }
  });

  function addRow() {
    const r = newRow();
    r.from = savedHome;
    state.rows.push(r);
    renderRows();
    save();
    const tr = rowTr(r.id);
    flashRow(r.id);
    // 追加ボタンが画面内に残るようにスクロール（続けて押せるように）
    $add.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    $('[data-act="date"]', tr).focus({ preventScroll: true });
  }
  $add.addEventListener('click', addRow);

  // 日付の古い順（同じ日付は元の順、日付未入力は末尾）
  const sortedByDate = (rows) => rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      if (!a.r.date && !b.r.date) return a.i - b.i;
      if (!a.r.date) return 1;
      if (!b.r.date) return -1;
      return a.r.date < b.r.date ? -1 : a.r.date > b.r.date ? 1 : a.i - b.i;
    })
    .map((x) => x.r);

  // 日付を入れた行を、日付順の位置へ移動する（他の行の並びは変えない）
  function placeByDate(r) {
    const rest = state.rows.filter((o) => o !== r);
    let at = rest.findIndex((o) => !o.date || o.date > r.date);
    if (at < 0) at = rest.length;
    if (state.rows[at] === r) return; // すでに正しい位置
    rest.splice(at, 0, r);
    state.rows = rest;
    renderRows();
    save();
    const tr = rowTr(r.id);
    flashRow(r.id);
    tr.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    $('[data-act="date"]', tr).focus({ preventScroll: true });
  }

  $sort.addEventListener('click', () => {
    state.rows = sortedByDate(state.rows);
    renderRows();
    save();
    toast('日付順に並べ替えました');
  });

  $clear.addEventListener('click', async () => {
    if (!state.rows.length) { toast('クリアする明細がありません'); return; }
    const ok = await modal({
      type: 'danger',
      title: '明細をクリアしますか？',
      message: `表の明細 ${state.rows.length} 件をすべて削除します。（タイトル・精算日・申請人・最寄駅・記憶した運賃は残ります）`,
      okText: 'クリアする',
      cancelText: 'キャンセル',
    });
    if (!ok) return;
    // 表（明細）だけを空にし、ヘッダー情報はそのまま残す
    state.rows = [];
    renderRows();
    save();
    toast('明細をクリアしました');
  });

  /* =========================================================
     入力チェック
     ========================================================= */
  function validate() {
    document.querySelectorAll('.is-error').forEach((el) => el.classList.remove('is-error'));
    const errs = [];
    let firstEl = null;
    const mark = (el) => { if (el) { el.classList.add('is-error'); if (!firstEl) firstEl = el; } };

    if (!state.title.trim()) { errs.push('タイトル'); mark($title); }
    if (!state.settleDate) { errs.push('精算日'); mark($settle); }
    if (!state.applicant.trim()) { errs.push('申請人'); mark($applicant); }
    if (!state.rows.length) { errs.push('明細（「＋ 追加」から1行以上追加してください）'); if (!firstEl) firstEl = $add; }

    state.rows.forEach((r, i) => {
      const tr = rowTr(r.id);
      const miss = [];
      if (!r.date) { miss.push('日付'); mark($('[data-act="date"]', tr)); }
      if (!r.from.trim()) { miss.push('乗車駅'); mark($('[data-key="from"]', tr)); }
      if (!r.to.trim()) { miss.push('降車駅'); mark($('[data-key="to"]', tr)); }
      if (!r.fare) { miss.push('片道運賃'); mark($('[data-key="fare"]', tr)); }
      if (miss.length) errs.push(`No.${i + 1}：${miss.join('・')}`);
    });
    return { errs, firstEl };
  }

  /* =========================================================
     PDF 生成（Canvas で描画 → JPEG → 自前で PDF バイナリを組み立て）
     ========================================================= */
  const PDF = {
    W: 595.28, H: 841.89,       // A4 (pt)
    SCALE: 3,                   // 解像度倍率（約216dpi）
    M: 40,                      // 左右余白
    INK: '#222',
    LINE: '#9a9a9a',
    FONT: '"Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","YuGothic","Meiryo","Noto Sans JP",sans-serif',
    LH: 12,                     // 行の行間
    HEAD_H: 20,
    TOTAL_H: 26,
    MIN_ROW_H: 22,
    COLS: [
      { key: 'no', label: 'No.', w: 22, align: 'center' },
      { key: 'date', label: '日付', w: 54, align: 'center' },
      { key: 'method', label: '交通', w: 34, align: 'center' },
      { key: 'from', label: '乗車駅', w: 60 },
      { key: 'via', label: '経由駅', w: 68 },
      { key: 'to', label: '降車駅', w: 60 },
      { key: 'trip', label: '区分', w: 30, align: 'center' },
      { key: 'fare', label: '片道運賃', w: 46, align: 'right' },
      { key: 'amount', label: '金額', w: 54, align: 'right' },
      { key: 'reason', label: '事由', w: 87 },
    ],
  };
  const pdfFont = (size, weight = 400) => `${weight} ${size}px ${PDF.FONT}`;

  function wrapText(ctx, text, maxW) {
    if (!text) return [''];
    const lines = [];
    let line = '';
    const noLineStart = '、。，．）」』】〕〉》・ー！？!?,.)';
    for (const ch of text) {
      // 閉じ括弧・句読点は行頭に置かない（簡易禁則）
      if (ctx.measureText(line + ch).width > maxW && line && !noLineStart.includes(ch)) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    lines.push(line);
    return lines;
  }

  function fitFont(ctx, text, maxW, size, weight, min = 8) {
    let s = size;
    ctx.font = pdfFont(s, weight);
    while (ctx.measureText(text).width > maxW && s > min) {
      s -= 0.5;
      ctx.font = pdfFont(s, weight);
    }
    return s;
  }

  function hline(ctx, x1, x2, y, w, color) {
    ctx.beginPath();
    ctx.moveTo(x1, y); ctx.lineTo(x2, y);
    ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
  }
  function vline(ctx, x, y1, y2, w, color) {
    ctx.beginPath();
    ctx.moveTo(x, y1); ctx.lineTo(x, y2);
    ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
  }

  function layoutPages(rows) {
    const { H, HEAD_H, TOTAL_H, MIN_ROW_H, LH, COLS } = PDF;
    const TOP_FIRST = 160, TOP_NEXT = 74, BOTTOM = H - 56;

    const mctx = document.createElement('canvas').getContext('2d');
    mctx.font = pdfFont(9);
    const measured = rows.map((cells) => {
      const lines = {};
      let max = 1;
      COLS.forEach((c) => {
        lines[c.key] = wrapText(mctx, cells[c.key], c.w - 8);
        max = Math.max(max, lines[c.key].length);
      });
      return { lines, h: Math.max(MIN_ROW_H, max * LH + 10) };
    });

    const pages = [];
    let page = { top: TOP_FIRST, rows: [] };
    let y = page.top + HEAD_H;
    for (const row of measured) {
      if (y + row.h > BOTTOM && page.rows.length) {
        pages.push(page);
        page = { top: TOP_NEXT, rows: [] };
        y = page.top + HEAD_H;
      }
      page.rows.push(row);
      y += row.h;
    }
    if (y + TOTAL_H > BOTTOM) {
      pages.push(page);
      page = { top: TOP_NEXT, rows: [] };
      y = page.top + HEAD_H;
    }
    // 1ページに収まる場合は、帳票らしく空行で最低12行に揃える
    if (!pages.length) {
      while (page.rows.length < 12 && y + MIN_ROW_H + TOTAL_H <= BOTTOM) {
        page.rows.push({ blank: true, h: MIN_ROW_H });
        y += MIN_ROW_H;
      }
    }
    page.total = true;
    pages.push(page);
    return pages;
  }

  function drawFirstHeader(ctx, total) {
    const { W, M, INK } = PDF;
    const title = state.title.trim();

    // タイトル
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    fitFont(ctx, title, W - M * 2, 18, 700, 11);
    ctx.fillText(title, W / 2, 64);
    hline(ctx, M, W - M, 78, 0.9, INK);
    hline(ctx, M, W - M, 80.6, 0.35, INK);

    // 精算金額ボックス（左）
    const bx = M, by = 100, bw = 230, bh = 40, lw = 78;
    ctx.fillStyle = '#efefef';
    ctx.fillRect(bx, by, lw, bh);
    ctx.lineWidth = 0.8; ctx.strokeStyle = INK;
    ctx.strokeRect(bx, by, bw, bh);
    vline(ctx, bx + lw, by, by + bh, 0.8, INK);
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = pdfFont(9.5, 700);
    ctx.fillText('精算金額', bx + lw / 2, by + bh / 2);
    ctx.textAlign = 'right';
    const amt = yen(total);
    fitFont(ctx, amt, bw - lw - 34, 17, 700, 10);
    ctx.fillText(amt, bx + bw - 24, by + bh / 2 + 0.5);
    ctx.font = pdfFont(9.5);
    ctx.fillText('円', bx + bw - 10, by + bh / 2 + 1);

    // 精算日・申請人（右）
    const ix = W - M - 220;
    const info = [['精算日', fmtJP(state.settleDate), 112], ['申請人', state.applicant.trim(), 136]];
    info.forEach(([label, value, y]) => {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#555';
      ctx.font = pdfFont(9.5);
      ctx.fillText(label, ix, y);
      ctx.fillStyle = INK;
      fitFont(ctx, value, 220 - 56, 11, 400, 7);
      ctx.fillText(value, ix + 52, y);
      hline(ctx, ix, W - M, y + 5, 0.5, '#888');
    });
  }

  function drawContHeader(ctx) {
    const { W, M, INK } = PDF;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.font = pdfFont(10.5, 700);
    ctx.fillText(`${state.title.trim()}（続き）`, M, 52);
    ctx.textAlign = 'right';
    ctx.font = pdfFont(9.5);
    ctx.fillText(`申請人：${state.applicant.trim()}`, W - M, 52);
    hline(ctx, M, W - M, 60, 0.5, '#888');
  }

  function drawTable(ctx, page, total) {
    const { M, INK, LINE, LH, HEAD_H, TOTAL_H, COLS } = PDF;
    const TW = COLS.reduce((s, c) => s + c.w, 0);
    const top = page.top;
    const bodyBottom = top + HEAD_H + page.rows.reduce((s, r) => s + r.h, 0);
    const bottom = bodyBottom + (page.total ? TOTAL_H : 0);
    const ai = COLS.findIndex((c) => c.key === 'amount');
    const amountX = M + COLS.slice(0, ai).reduce((s, c) => s + c.w, 0);
    const amountEnd = amountX + COLS[ai].w;

    // 背景
    ctx.fillStyle = '#ececec';
    ctx.fillRect(M, top, TW, HEAD_H);
    if (page.total) {
      ctx.fillStyle = '#f6f6f6';
      ctx.fillRect(M, bodyBottom, amountX - M, TOTAL_H);
      ctx.fillRect(amountEnd, bodyBottom, M + TW - amountEnd, TOTAL_H);
    }

    // 見出し
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = pdfFont(8.5, 700);
    let x = M;
    COLS.forEach((c) => { ctx.fillText(c.label, x + c.w / 2, top + HEAD_H / 2); x += c.w; });

    // 明細
    ctx.font = pdfFont(9);
    let y = top + HEAD_H;
    page.rows.forEach((row) => {
      if (!row.blank) {
        let cx = M;
        COLS.forEach((c) => {
          const lines = row.lines[c.key];
          let ty = y + (row.h - lines.length * LH) / 2 + LH / 2;
          ctx.textAlign = c.align || 'left';
          const tx = c.align === 'center' ? cx + c.w / 2 : c.align === 'right' ? cx + c.w - 4 : cx + 4;
          lines.forEach((l) => { ctx.fillText(l, tx, ty); ty += LH; });
          cx += c.w;
        });
      }
      y += row.h;
      if (y < bodyBottom) hline(ctx, M, M + TW, y, 0.4, LINE);
    });

    // 合計
    if (page.total) {
      const cy = bodyBottom + TOTAL_H / 2;
      ctx.textAlign = 'right';
      ctx.font = pdfFont(9.5, 700);
      ctx.fillText('合　計', amountX - 10, cy);
      const totalText = `${yen(total)}円`;
      fitFont(ctx, totalText, COLS[ai].w - 6, 10, 700, 7);
      ctx.fillText(totalText, amountEnd - 3, cy);
      hline(ctx, M, M + TW, bodyBottom, 0.8, INK);
      vline(ctx, amountX, bodyBottom, bottom, 0.8, INK);
      vline(ctx, amountEnd, bodyBottom, bottom, 0.8, INK);
    }

    // 縦罫線・見出し下線・外枠
    x = M;
    COLS.slice(0, -1).forEach((c) => { x += c.w; vline(ctx, x, top, bodyBottom, 0.4, LINE); });
    hline(ctx, M, M + TW, top + HEAD_H, 0.7, INK);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = INK;
    ctx.strokeRect(M, top, TW, bottom - top);
  }

  function canvasToJpegBytes(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(async (blob) => {
        if (!blob) return reject(new Error('画像の生成に失敗しました'));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      }, 'image/jpeg', 0.92);
    });
  }

  // PDF 文字列（UTF-16BE）
  function pdfString(s) {
    let hex = 'FEFF';
    for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0');
    return `<${hex.toUpperCase()}>`;
  }

  /* ---------- 文字レイヤー（画像の上に透明なテキストを重ね、選択・コピー・検索を可能にする） ---------- */

  // Canvas に描いた文字列の位置・幅・サイズを pt 単位で記録する
  function recordTextRun(ctx, runs, text, x, y) {
    if (!text.trim()) return;
    const m = ctx.measureText(text);
    const size = parseFloat((ctx.font.match(/([\d.]+)px/) || [])[1]) || 10;
    let baseY = y;
    const base = ctx.textBaseline;
    if (base !== 'alphabetic') {
      // 同じ文字の上端を基準に、alphabetic ベースラインの位置へ換算する
      ctx.textBaseline = 'alphabetic';
      const a = ctx.measureText(text).actualBoundingBoxAscent;
      ctx.textBaseline = base;
      baseY = y - m.actualBoundingBoxAscent + a;
    }
    const al = ctx.textAlign;
    const left = al === 'center' ? x - m.width / 2 : al === 'right' || al === 'end' ? x - m.width : x;
    runs.push({ text, x: left, y: baseY, w: m.width, size });
  }

  // Unicode の値をそのまま 2 バイトの文字コード（= CID）として使う（BMP 外の文字は〓に置換）。
  // 文字レイヤーは透明なので字形は不要。コード・CID・Unicode を一致させることで、
  // ビューアがコードと CID のどちらで ToUnicode を引いても同じ文字が取り出せる
  const pdfCodes = (s) => [...s].map((ch) => {
    const c = ch.codePointAt(0);
    return c > 0xffff || (c >= 0xd800 && c <= 0xdfff) ? 0x3013 : c;
  });
  // 下の /W 指定と同じ字幅（半角 500 / 全角 1000）で、PDF 上の文字列幅を見積もる
  const pdfGlyphW = (c) => (c >= 0x20 && c <= 0x7e) || (c >= 0xff61 && c <= 0xff9f) ? 500 : 1000;

  function textLayer(runs) {
    const { H } = PDF;
    const f = (n) => +n.toFixed(2);
    let s = 'BT\n3 Tr\n';
    runs.forEach((r) => {
      const codes = pdfCodes(r.text);
      const est = codes.reduce((t, c) => t + pdfGlyphW(c), 0) / 1000 * r.size;
      const tz = est > 0 ? (r.w / est) * 100 : 100;
      const hex = codes.map((c) => c.toString(16).padStart(4, '0')).join('').toUpperCase();
      s += `/F1 ${f(r.size)} Tf ${f(tz)} Tz 1 0 0 1 ${f(r.x)} ${f(H - r.y)} Tm <${hex}> Tj\n`;
    });
    return s + 'ET\n';
  }

  // 文字コード（= CID = Unicode）→ Unicode の対応表。コピー時に正しい文字が取り出せるようにする
  function toUnicodeCMap() {
    const ranges = [];
    for (let hi = 0; hi < 256; hi++) {
      if (hi >= 0xd8 && hi <= 0xdf) continue;
      const h = hi.toString(16).padStart(2, '0').toUpperCase();
      ranges.push(`<${h}00> <${h}FF> <${h}00>`);
    }
    let body = '';
    for (let i = 0; i < ranges.length; i += 100) {
      const part = ranges.slice(i, i + 100);
      body += `${part.length} beginbfrange\n${part.join('\n')}\nendbfrange\n`;
    }
    return '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n'
      + '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n'
      + '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n'
      + '1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n'
      + body + 'endcmap\nCMapName currentdict /CMapResource defineresource pop\nend\nend\n';
  }

  function buildPdf(images, title) {
    const { W, H } = PDF;
    const enc = new TextEncoder();
    const chunks = [];
    const offsets = [];
    let len = 0;
    const push = (d) => {
      const u = typeof d === 'string' ? enc.encode(d) : d;
      chunks.push(u);
      len += u.length;
    };
    const obj = (id, write) => {
      offsets[id] = len;
      push(`${id} 0 obj\n`);
      write();
      push('\nendobj\n');
    };

    push('%PDF-1.4\n');
    push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const n = images.length;
    const kids = images.map((_, i) => `${4 + i * 3} 0 R`).join(' ');
    const now = new Date();
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
    obj(3, () => push(`<< /Title ${pdfString(title)} /Creator (Kotsuhi Seisan App) /CreationDate (D:${stamp}) >>`));

    // 文字レイヤー用フォント（非埋め込み・Identity-H）。透明描画なので字形は使われない
    const F = 4 + n * 3, FC = F + 1, FD = F + 2, FU = F + 3;

    images.forEach((im, i) => {
      const p = 4 + i * 3, c = p + 1, x = p + 2;
      obj(p, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im${i} ${x} 0 R >> /Font << /F1 ${F} 0 R >> >> /Contents ${c} 0 R >>`));
      const content = `q\n${W} 0 0 ${H} 0 0 cm\n/Im${i} Do\nQ\n${textLayer(im.runs || [])}`;
      obj(c, () => {
        push(`<< /Length ${enc.encode(content).length} >>\nstream\n`);
        push(content);
        push('endstream');
      });
      obj(x, () => {
        push(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`);
        push(im.bytes);
        push('\nendstream');
      });
    });

    obj(F, () => push(`<< /Type /Font /Subtype /Type0 /BaseFont /TextLayer /Encoding /Identity-H /DescendantFonts [${FC} 0 R] /ToUnicode ${FU} 0 R >>`));
    obj(FC, () => push(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /TextLayer /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${FD} 0 R /DW 1000 /W [32 126 500 65377 65439 500] >>`));
    obj(FD, () => push('<< /Type /FontDescriptor /FontName /TextLayer /Flags 4 /FontBBox [0 -120 1000 880] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>'));
    const cmap = toUnicodeCMap();
    obj(FU, () => {
      push(`<< /Length ${enc.encode(cmap).length} >>\nstream\n`);
      push(cmap);
      push('endstream');
    });

    const size = F + 4;
    const xrefAt = len;
    let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let i = 1; i < size; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    push(xref);
    push(`trailer\n<< /Size ${size} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

    return new Blob(chunks, { type: 'application/pdf' });
  }

  async function createPdf() {
    const { W, H, SCALE } = PDF;
    const total = totalOf();
    const rows = state.rows.map((r, i) => ({
      no: String(i + 1),
      date: fmtPdfDate(r.date),
      method: r.method,
      from: r.from.trim(),
      via: cleanVias(r).join('、'),
      reason: (r.reason || '').trim(),
      to: r.to.trim(),
      trip: r.trip,
      fare: `${yen(r.fare)}円`,
      amount: `${yen(amountOf(r))}円`,
    }));
    const pages = layoutPages(rows);

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * SCALE);
    canvas.height = Math.round(H * SCALE);
    const ctx = canvas.getContext('2d');
    // 描画した文字列をページごとに記録し、PDF の文字レイヤーに使う
    let runs = [];
    const rawFillText = ctx.fillText.bind(ctx);
    ctx.fillText = (text, x, y) => {
      rawFillText(text, x, y);
      recordTextRun(ctx, runs, String(text), x, y);
    };

    const images = [];
    for (let i = 0; i < pages.length; i++) {
      runs = [];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);

      if (i === 0) drawFirstHeader(ctx, total); else drawContHeader(ctx);
      drawTable(ctx, pages[i], total);

      ctx.fillStyle = '#888';
      ctx.font = pdfFont(8);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(`${i + 1} / ${pages.length}`, W / 2, H - 28);

      images.push({ bytes: await canvasToJpegBytes(canvas), w: canvas.width, h: canvas.height, runs });
    }
    return buildPdf(images, state.title.trim());
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  $download.addEventListener('click', async () => {
    closePopover();
    const { errs, firstEl } = validate();
    if (errs.length) {
      await modal({
        type: 'warn',
        title: '未入力の項目があります',
        message: '以下の項目を入力してからダウンロードしてください。',
        list: errs,
        okText: '確認する',
      });
      if (firstEl) {
        firstEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
        firstEl.focus({ preventScroll: true });
      }
      return;
    }

    const label = $('.btn-label', $download);
    $download.disabled = true;
    $download.classList.add('is-loading');
    label.textContent = 'PDFを作成中…';
    try {
      const blob = await createPdf();
      const name = `${state.title.trim()}_${state.applicant.trim()}`.replace(/[\\/:*?"<>|\s]+/g, '_');
      downloadBlob(blob, `${name}.pdf`);
      toast('PDFをダウンロードしました');
    } catch (err) {
      console.error(err);
      modal({
        type: 'warn',
        title: 'PDFの作成に失敗しました',
        message: 'お手数ですが、ページを再読み込みしてもう一度お試しください。',
        okText: '閉じる',
      });
    } finally {
      $download.disabled = false;
      $download.classList.remove('is-loading');
      label.textContent = 'PDFをダウンロード';
    }
  });

  /* ---------- 起動 ---------- */
  renderHeader();
  renderRows();
  renderHome();
})();
