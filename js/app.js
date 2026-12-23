// 얘들아 이제는 진짜 정해야해 — 화면과 라우팅
(function () {
  const B = window.EB.backend;
  const D = window.EBDate;
  const app = document.getElementById('app');
  const ic = window.EBIcon;
  const LABEL = { ok: '가능', maybe: '애매', no: '불가' };
  const GLYPH = { ok: '○', maybe: '△', no: '✕' };
  const RANK = { ok: 0, maybe: 1, no: 2 };
  const lenLabel = n => (n <= 0 ? '하루' : `${n}박 ${n + 1}일`);
  const LEN_LABEL = [0, 1, 2, 3, 4, 5, 6].map(lenLabel);
  const MAX_NIGHTS = 59; // 최대 60일
  // 여행 길이 고르기: 하루~6박 7일 버튼 + 더 긴 여행은 박 수 직접 입력
  function lenPicker(cur, maxDays, onPick) {
    const lim = Math.min(MAX_NIGHTS, maxDays - 1);
    const btns = LEN_LABEL.map((l, i) => h('button', { type: 'button', 'aria-pressed': String(i === cur), disabled: maxDays < i + 1, onclick: () => onPick(i) }, l));
    const inp = h('input', { type: 'number', min: '1', max: String(Math.max(1, lim)), inputmode: 'numeric', value: cur > 6 ? String(cur) : '', placeholder: '7', 'aria-label': '박 수 직접 입력' });
    const pick = () => { const n = parseInt(inp.value, 10); if (n >= 0 && n <= lim) onPick(n); else inp.value = cur > 6 ? String(cur) : ''; };
    inp.addEventListener('change', pick);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pick(); } });
    return [...btns, h('label', { class: 'lens-custom' + (cur > 6 ? ' on' : ''), title: '7박 이상은 직접 적어 주세요' }, '직접', inp, '박')];
  }

  let me = null;
  let cleanups = [];
  const addCleanup = fn => cleanups.push(fn);
  // 홈 화면 앱 설치 (안드로이드·PC 크롬은 설치 버튼, 아이폰은 안내)
  let installEvt = null;
  const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; document.querySelectorAll('.install-slot').forEach(drawInstall); });
  window.addEventListener('appinstalled', () => { installEvt = null; document.querySelectorAll('.install-slot').forEach(drawInstall); });
  function drawInstall(slot) {
    slot.replaceChildren();
    if (isStandalone()) return;
    if (installEvt) {
      slot.append(h('div', { class: 'install-card' },
        h('img', { src: 'img/icon-192.png', alt: '', width: '40', height: '40' }),
        h('div', {}, h('b', { text: '홈 화면에 앱으로 추가하기' }), h('span', { class: 'hint', text: '주소창 없이 앱처럼 열려요.' })),
        h('button', { class: 'btn primary small', type: 'button', onclick: async () => { const ev = installEvt; installEvt = null; ev.prompt(); try { await ev.userChoice; } catch {} drawInstall(slot); } }, '추가')));
    } else if (isIOS && !store.get('eb-ios-tip-off', false)) {
      slot.append(h('div', { class: 'install-card' },
        h('img', { src: 'img/icon-192.png', alt: '', width: '40', height: '40' }),
        h('div', {}, h('b', { text: '아이폰 홈 화면에 추가하기' }), h('span', { class: 'hint', text: 'Safari 아래쪽 공유 버튼을 누르고 "홈 화면에 추가"를 고르세요.' })),
        h('button', { class: 'btn ghost small', type: 'button', onclick: () => { store.set('eb-ios-tip-off', true); drawInstall(slot); } }, '닫기')));
    }
  }
  let navToken = 0;     // 화면이 바뀌면 증가 — 늦게 도착한 비동기 결과를 버리기 위함
  let localAuth = 0;    // 이 화면에서 직접 로그인/로그아웃 중이면 auth 이벤트로 다시 이동하지 않음
  async function withAuth(fn) { localAuth++; try { return await fn(); } finally { localAuth--; } }

  // ───────── helpers ─────────
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v; // 고정 문자열(아이콘)에만 사용
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) {
      if (c == null || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  const store = {
    get(k, f) { try { const v = localStorage.getItem(k); return v == null ? f : JSON.parse(v); } catch { return f; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    raw(k) { try { return localStorage.getItem(k); } catch { return null; } },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };
  const shareUrl = code => `${location.origin}${location.pathname}#/e/${code}`;
  function setPage(...nodes) { tip.hide(); app.replaceChildren(...nodes.filter(n => n != null && n !== false)); window.scrollTo(0, 0); }
  // 여행마다 고유한 색 (초대 코드로 정해져서 누가 어디서 열어도 같음)
  const HUES = ['sea', 'teal', 'dusk', 'plum', 'navy'];
  const hashOf = t => { let n = 7; for (const c of String(t)) n = (n * 31 + c.codePointAt(0)) >>> 0; return n; };
  const hueOf = code => HUES[hashOf(code) % HUES.length];
  const setHue = hue => { const d = document.documentElement; if (hue) d.dataset.hue = hue; else delete d.dataset.hue; };
  // 사람마다 고유한 색 동그라미 (한 여행 안에서는 들어온 순서대로라 겹치지 않음)
  let people = [];
  const setPeople = names => { people = names; };
  const toneOf = name => { const i = people.indexOf(name); return (i >= 0 ? i : hashOf(name)) % 8; };
  const avatar = name => h('span', { class: 'pv p' + toneOf(name), 'aria-hidden': 'true', text: Array.from((name || '?').trim())[0] || '?' });
  // 불러오는 동안 보이는 뼈대. 금방 끝나면 아예 안 보이게 살짝 늦게 나타남
  const skeleton = (rows = 3) => h('div', { class: 'skel', role: 'status', 'aria-label': '불러오는 중' }, Array.from({ length: rows }, () => h('i')));
  // 자리가 바뀐 칸을 부드럽게 옮김: 배치는 한 번에 끝내고 화면 이동(translate)만 움직여서 버벅이지 않음
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(.2,.75,.2,1)';
  function glide(els, change, ms = 300) {
    if (calm.matches || !document.body.animate) { change(); return; }
    const near = els.filter(el => { const b = el.getBoundingClientRect(); return b.bottom > -300 && b.top < innerHeight + 300; });
    const from = near.map(el => el.getBoundingClientRect().top);
    near.forEach(el => { if (el._glide) { el._glide.cancel(); el._glide = null; } });
    change();
    const to = near.map(el => (el.isConnected ? el.getBoundingClientRect().top : null));
    near.forEach((el, i) => {
      if (to[i] == null || Math.abs(from[i] - to[i]) < .5) return;
      el._glide = el.animate([{ translate: `0 ${from[i] - to[i]}px` }, { translate: '0 0' }], { duration: ms, easing: EASE });
    });
  }
  // 여행 기본 정보(이름·날짜·멤버)를 잠깐 기억: 탭을 옮길 때 화면을 비우지 않고 바로 그림. 무언가 저장하면 버림
  const tripMemo = { key: '', data: '', epoch: 0 };
  const memoKey = code => `${me ? me.id : ''}/${code}`;
  const forgetTrip = () => { tripMemo.key = ''; tripMemo.data = ''; tripMemo.epoch++; };
  ['updateEvent', 'deleteEvent', 'createEvent', 'joinEvent', 'renameMember', 'removeMember', 'leaveEvent', 'rotateCode', 'updateName', 'signOut', 'deleteAccount', 'agreeTerms'].forEach(k => {
    const f = B[k]; if (typeof f !== 'function') return;
    B[k] = (...a) => { forgetTrip(); const out = f.apply(B, a); if (out && out.then) out.then(forgetTrip, forgetTrip); return out; };
  });
  const recallTrip = code => (tripMemo.key === memoKey(code) && tripMemo.data ? JSON.parse(tripMemo.data) : null);
  const keepTrip = (code, data, epoch) => { // 저장된 내용이 달라졌으면 true
    if (epoch !== tripMemo.epoch) return false;
    const next = JSON.stringify(data), changed = tripMemo.key === memoKey(code) && tripMemo.data !== next;
    tripMemo.key = memoKey(code); tripMemo.data = next; return changed;
  };
  // 날짜 위에 마우스를 올리거나(또는 키보드로 고르거나) 눌렀을 때 뜨는 작은 명단 상자
  const tip = (() => {
    let el = null, cur = null;
    const ensure = () => { if (!el) { el = document.createElement('div'); el.className = 'daytip'; el.setAttribute('role', 'tooltip'); el.hidden = true; document.body.append(el); } return el; };
    function place() {
      if (!cur || !cur.isConnected) { hide(); return; }
      const r = cur.getBoundingClientRect(), t = el;
      t.style.left = '0px'; t.style.top = '0px';
      const tw = t.offsetWidth, th = t.offsetHeight;
      const x = Math.max(8, Math.min(r.left + r.width / 2 - tw / 2, innerWidth - tw - 8));
      let y = r.top - th - 8, below = false;
      if (y < 64) { y = r.bottom + 8; below = true; }
      t.style.left = (x + scrollX) + 'px'; t.style.top = (y + scrollY) + 'px';
      t.classList.toggle('below', below);
    }
    function show(anchor, kids) { ensure(); cur = anchor; el.replaceChildren(...kids); el.hidden = false; place(); }
    function hide(anchor) { if (!el || (anchor && anchor !== cur)) return; el.hidden = true; cur = null; }
    // 마우스는 올리면 보이고, 키보드는 포커스로 보여요. 터치는 누를 때 보여 줘요(bind의 onTap).
    function bind(cell, content) {
      cell.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show(cell, content()); });
      cell.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(cell); });
      cell.addEventListener('focus', () => { if (cell.matches(':focus-visible')) show(cell, content()); });
      cell.addEventListener('blur', () => hide(cell));
      return cell;
    }
    addEventListener('scroll', () => { if (cur) place(); }, { passive: true });
    addEventListener('resize', () => hide());
    document.addEventListener('pointerdown', e => { if (cur && !cur.contains(e.target) && !(el && el.contains(e.target))) hide(); }, true);
    return { show, hide, bind, isOn: a => cur === a };
  })();
  // 명단 상자 내용: 제목, "가능 3/4명", 상태별 이름
  function tipContent(title, total, groups, allLabel = '전원 가능') {
    const okN = (groups.find(g => g.k === 'ok') || { names: [] }).names.length;
    const kids = [h('div', { class: 'tt-h', text: title })];
    if (!total) { kids.push(h('div', { class: 'tt-none', text: '아직 응답이 없어요' })); return kids; }
    kids.push(h('div', { class: 'tt-n' + (okN === total ? ' all' : '') }, '가능', h('span', { class: 'tt-frac' }, h('b', { text: okN }), `/${total}명`), okN === total ? h('span', { class: 'tt-all', text: allLabel }) : null));
    for (const g of groups) {
      if (!g.names.length) continue;
      kids.push(h('div', { class: 'tt-row ' + g.k }, h('span', { class: 'tt-k', text: g.label }), h('span', { class: 'tt-v', text: g.names.join(', ') })));
    }
    return kids;
  }
  // 우클릭(폰은 길게 누르기) 메뉴. build()는 [{label, run, icon?, danger?, disabled?} | '-'] 를 돌려줌
  let ctxEl = null, ctxAt = 0;
  function closeCtx() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
  ['pointerdown', 'scroll', 'resize', 'hashchange', 'blur'].forEach(t => window.addEventListener(t, e => {
    if (t === 'pointerdown' && ctxEl && ctxEl.contains(e.target)) return;
    if (t === 'blur' && e.target !== window) return; // 메뉴 안으로 포커스가 옮겨질 때 생기는 blur 는 무시
    if (t === 'scroll' && ctxEl && ctxEl.contains(e.target)) return;
    closeCtx();
  }, true));
  function openCtx(x, y, build) {
    const list = (build() || []).filter(Boolean);
    while (list[0] === '-') list.shift();
    while (list[list.length - 1] === '-') list.pop();
    if (!list.length) return false;
    closeCtx();
    const m = h('div', { class: 'ctx', role: 'menu' }, list.map(it => it === '-' ? h('div', { class: 'ctx-sep', role: 'separator' })
      : h('button', { type: 'button', role: 'menuitem', class: 'ctx-i' + (it.danger ? ' danger' : ''), disabled: !!it.disabled,
        onclick: () => { closeCtx(); it.run(); } }, h('span', { class: 'ctx-ic', 'aria-hidden': 'true' }, ic.has(it.icon) ? ic(it.icon, 17) : it.icon || ''), it.label)));
    m.addEventListener('keydown', e => {
      const bs = [...m.querySelectorAll('button:not([disabled])')], i = bs.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); closeCtx(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]; if (n) n.focus(); }
      else if (e.key === 'Tab') { e.preventDefault(); }
    });
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    ctxEl = m; ctxAt = Date.now();
    const first = m.querySelector('button:not([disabled])'); if (first) first.focus({ preventScroll: true });
    return true;
  }
  // build(el) 는 메뉴 항목 배열을 돌려줌. el 은 누른 요소라서 목록 전체에 한 번만 걸어도 됨
  // opts.touch === false 면 길게 누르기는 안 씀 (달력 칠하기처럼 누르는 동작과 겹치는 곳)
  function ctxMenu(target, build, opts = {}) {
    target.addEventListener('contextmenu', e => {
      if (e.target.closest('input, textarea, select, [contenteditable], .ctx')) return; // 글 입력칸은 원래 메뉴
      if (Date.now() - ctxAt < 700 && ctxEl) { e.preventDefault(); return; } // 길게 누르기로 이미 열림
      if (openCtx(e.clientX, e.clientY, () => build(e.target))) { e.preventDefault(); e.stopPropagation(); }
    });
    if (opts.touch === false) return;
    // 아이폰처럼 길게 눌러도 contextmenu 가 안 오는 기기
    let timer = 0, sx = 0, sy = 0, fired = false;
    target.addEventListener('touchstart', e => {
      if (e.touches.length !== 1 || e.target.closest('input, textarea, select, .grip')) return;
      fired = false; sx = e.touches[0].clientX; sy = e.touches[0].clientY;
      const tg = e.target;
      clearTimeout(timer); timer = setTimeout(() => { fired = openCtx(sx, sy, () => build(tg)); if (fired && navigator.vibrate) navigator.vibrate(8); }, 560);
    }, { passive: true });
    target.addEventListener('touchmove', e => { const t = e.touches[0]; if (Math.hypot(t.clientX - sx, t.clientY - sy) > 10) clearTimeout(timer); }, { passive: true });
    target.addEventListener('touchend', e => { clearTimeout(timer); if (fired) { e.preventDefault(); fired = false; } });
    target.addEventListener('touchcancel', () => clearTimeout(timer));
  }

  // 지우기 같은 되돌릴 수 없는 동작 확인창. 결과는 Promise<boolean>
  function ask({ title, body = '', ok = '삭제', cancel = '취소', danger = true }) {
    return new Promise(resolve => {
      const prevFocus = document.activeElement;
      let done = false;
      const finish = v => {
        if (done) return; done = true;
        document.removeEventListener('keydown', onKey, true);
        wrap.classList.add('out');
        setTimeout(() => wrap.remove(), 140);
        if (prevFocus && prevFocus.focus) try { prevFocus.focus({ preventScroll: true }); } catch {}
        resolve(v);
      };
      const okBtn = h('button', { class: 'btn ' + (danger ? 'solid-danger' : 'primary'), type: 'button', onclick: () => finish(true) }, ok);
      const noBtn = h('button', { class: 'btn', type: 'button', onclick: () => finish(false) }, cancel);
      const box = h('div', { class: 'ask-box', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'ask-t' },
        h('h2', { id: 'ask-t', class: 'ask-title', text: title }),
        body ? h('p', { class: 'ask-body', text: body }) : null,
        h('div', { class: 'ask-btns' }, noBtn, okBtn));
      const wrap = h('div', { class: 'ask-wrap', onclick: e => { if (e.target === wrap) finish(false); } }, box);
      const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === okBtn ? noBtn : okBtn).focus(); }
      };
      document.addEventListener('keydown', onKey, true);
      document.body.append(wrap);
      (danger ? noBtn : okBtn).focus();
    });
  }
  function copyText(text, btn, fallbackEl) {
    const label = btn.textContent;
    const done = () => { btn.textContent = '복사했어요'; setTimeout(() => { btn.textContent = label; }, 1600); };
    const fallback = () => { if (fallbackEl) { fallbackEl.hidden = false; fallbackEl.value = text; fallbackEl.select(); } };
    try { navigator.clipboard.writeText(text).then(done, fallback); } catch { fallback(); }
  }
  // 버튼 없이 짧게 알려 주는 말풍선 (우클릭 메뉴에서 복사했을 때 등)
  let toastEl = null, toastT = 0;
  function toast(t) {
    if (!toastEl) { toastEl = h('div', { class: 'g-toast', role: 'status', 'aria-live': 'polite' }); document.body.append(toastEl); }
    toastEl.textContent = t; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2200);
  }
  function copyQuiet(text, okMsg = '복사했어요', onFail) {
    const fail = () => { if (onFail) onFail(); else toast('복사하지 못했어요'); };
    try { navigator.clipboard.writeText(text).then(() => toast(okMsg), fail); } catch { fail(); }
  }
  const KAKAO_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#191919" d="M12 3C6.48 3 2 6.48 2 10.78c0 2.78 1.86 5.22 4.66 6.6l-.95 3.48c-.08.3.26.54.52.37l4.15-2.74c.53.06 1.07.09 1.62.09 5.52 0 10-3.48 10-7.8S17.52 3 12 3z"/></svg>';
  const GOOGLE_SVG = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

  // 멤버 현황 칩: [{ name, me, owner, state: 'ok'|'wait'|'', note }]
  function memberChips(list, label) {
    return h('ul', { class: 'mchips', 'aria-label': label || '멤버 현황' }, list.map(m => h('li', {
      class: 'mchip' + (m.state ? ' ' + m.state : '') + (m.me ? ' me' : ''),
      title: m.title || null,
    }, h('span', { class: 'mc-av p' + toneOf(m.name || ''), 'aria-hidden': 'true' }, (m.state !== 'ok' && m.icon) || Array.from((m.name || '?').trim())[0] || '?', m.state === 'ok' ? h('i', {}, ic('check', 9)) : null),
      h('span', { class: 'mc-name', text: (m.name || '이름 없음') + (m.me ? ' (나)' : '') }),
      m.owner ? h('span', { class: 'mc-tag', text: '방장' }) : null,
      m.note ? h('span', { class: 'mc-note', text: m.note }) : null,
      m.state === 'wait' ? h('span', { class: 'sr-only', text: ' (아직)' }) : m.state === 'ok' ? h('span', { class: 'sr-only', text: ' (완료)' }) : null)));
  }
  function requireAuth() {
    if (me) return true;
    store.set(window.EB.RETURN_KEY, location.hash || '#/');
    go('#/login');
    return false;
  }
  function afterLogin() {
    let r = store.get(window.EB.RETURN_KEY, null);
    store.del(window.EB.RETURN_KEY);
    if (!r || /^#\/(login|signup|forgot)/.test(r)) r = '#/';
    // 재설정 화면은 메일 링크로 들어온 경우에만 (예전에 요청만 해 두고 남은 기록은 무시)
    if (r === '#/reset' && !(B.wasRecovery && B.wasRecovery())) r = '#/';
    go(r);
  }

  // ───────── nav ─────────
  async function signOut() { await withAuth(() => B.signOut()); me = null; store.del(window.EB.RETURN_KEY); renderNav(); go('#/'); }
  // 다른 계정으로 다시 로그인하고, 로그인하면 hash 로 돌아옴 (초대 링크에서 계정을 잘못 골랐을 때)
  async function switchAccount(hash) { await withAuth(() => B.signOut()); me = null; store.set(window.EB.RETURN_KEY, hash); renderNav(); go('#/login'); }
  // 날짜를 막 확정했을 때만 "일정은 어떻게 짤까요?"를 묻도록 이 탭에 표시 (trip.js 가 읽고, 답하거나 닫으면 지움)
  const modeAskKey = id => 'eb-mode-ask-' + id;
  function askModeSoon(id, start) { try { sessionStorage.setItem(modeAskKey(id), start); } catch {} }
  function renderNav() {
    const nav = document.getElementById('nav');
    if (me) {
      nav.replaceChildren(
        h('a', { class: 'nav-a', href: '#/' }, '내 여행'),
        h('a', { class: 'nav-me', href: '#/account', title: '내 정보', 'aria-label': `${me.name}님, 내 정보` },
          h('span', { class: 'av', 'aria-hidden': 'true', text: Array.from((me.name || '?').trim())[0] || '?' }), h('span', { class: 'who', text: me.name })));
    } else {
      nav.replaceChildren(
        h('a', { class: 'nav-a', href: '#/login' }, '로그인'),
        h('a', { class: 'btn small', href: '#/signup' }, '회원가입'));
    }
  }

  // ───────── landing ─────────
  const FEATURES = [
    ['dates', '안 되는 날만 표시하면 돼요', '각자 달력에서 안 되는 날만 눌러요. 날짜마다 몇 명이 되는지 보이고, 모두 되는 날부터 순서대로 추천해요. 방장이 하나를 고르면 확정이에요.', '날짜 투표 화면'],
    ['plan', '일정은 같이 짜고, 지도로 바로 열고', '일차별로 갈 곳을 적고 지도를 켜 두면 카카오맵, 네이버 지도, 구글 지도로 바로 열려요. 방장이 혼자 짜도 되고, 다 같이 후보를 올려 투표로 정해도 돼요.', '일정표 화면'],
    ['money', '정산은 계산 없이', '누가 얼마를 냈는지만 적으면 누가 누구에게 얼마를 보내면 되는지 나와요. 결과를 복사해 단톡방에 붙여 넣으면 끝이에요.', '정산 화면'],
  ];
  const FAQ = [
    ['친구들도 가입해야 하나요?', '네. 초대 링크를 열고 카카오나 구글로 로그인하면 바로 참여돼요. 이메일로 가입해도 돼요.'],
    ['돈이 드나요?', '아니요. 모든 기능이 무료예요.'],
    ['몇 명까지 함께 쓸 수 있나요?', '여행 하나에 100명까지 들어올 수 있어요. 친구 여행은 물론 MT나 워크숍 날짜를 정할 때도 써 보세요.'],
    ['확정한 날짜를 나중에 바꿀 수 있나요?', '네. 방장이 여행 설정에서 바꿀 수 있어요. 적어 둔 일정은 지워지지 않아요.'],
    ['올린 사진은 누가 볼 수 있나요?', '같은 여행의 멤버만 볼 수 있어요. 사진에 담긴 위치 정보는 올릴 때 지워져요.'],
  ];
  function viewLanding() {
    const demoHost = h('div');
    const cta = cls => h('a', { class: 'btn primary ' + cls, href: me ? '#/new' : '#/signup' }, '여행 만들기');
    setPage(
      h('section', { class: 'hero' },
        h('div', {},
          h('h1', {}, '얘들아,', h('br'), '이제는 진짜 정해야해'),
          h('p', { class: 'lead', text: '안 되는 날만 누르면 모두 되는 날을 찾아 줘요. 날짜가 정해지면 일정표와 준비물, 정산까지 같은 링크에서 이어서 써요.' }),
          h('div', { class: 'row' }, cta('lg'), me ? h('a', { class: 'btn lg', href: '#/' }, '내 여행 보기') : null),
          h('p', { class: 'hero-note', text: '무료 · 앱 설치 없이 링크로 시작' })),
        demoHost),
      ...FEATURES.map(([k, t, d, alt], i) => h('section', { class: 'feat', 'data-hue': ['teal', 'sea', 'plum'][i] },
        h('div', { class: 'feat-t' }, h('h2', { text: t }), h('p', { text: d })),
        h('div', { class: 'feat-img' }, h('picture', {}, h('source', { media: '(max-width:640px)', srcset: `img/feat-${k}-m.jpg` }), h('img', { src: `img/feat-${k}.jpg`, alt, loading: 'lazy', width: '1440', height: '921' }))))),
      h('section', { class: 'faq' }, h('h2', { text: '자주 묻는 질문' }),
        h('div', { class: 'faq-list' }, FAQ.map(([q, a]) => h('details', {}, h('summary', {}, q, ic('down', 18)), h('p', { text: a }))))),
      h('section', { class: 'last-cta' }, h('h2', { text: '이번 여행, 날짜부터 정해 볼까요?' }), cta('lg')));
    if (window.EBLanding) addCleanup(window.EBLanding.mount(demoHost));
  }

  // ───────── auth screens ─────────
  function googleButton(label) {
    const err = h('p', { class: 'err-text', hidden: true });
    const btn = h('button', { class: 'btn big google', type: 'button', html: GOOGLE_SVG });
    btn.append(label);
    btn.onclick = async () => {
      btn.disabled = true; err.hidden = true;
      try {
        await withAuth(() => B.signInGoogle(store.get(window.EB.RETURN_KEY, '#/')));
        if (B.mode === 'demo') { me = B.currentUser(); renderNav(); afterLogin(); }
      } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
    };
    const out = [btn];
    // 카카오 로그인 (설정에서 켠 경우에만)
    if ((window.EB_CONFIG || {}).KAKAO_LOGIN || B.mode === 'demo') {
      const kb = h('button', { class: 'btn big kakao', type: 'button', html: KAKAO_SVG });
      kb.append(label.replace('Google', '카카오'));
      kb.onclick = async () => {
        kb.disabled = true; err.hidden = true;
        try {
          await withAuth(() => B.signInKakao(store.get(window.EB.RETURN_KEY, '#/')));
          if (B.mode === 'demo') { me = B.currentUser(); renderNav(); afterLogin(); }
        } catch (e) { err.textContent = e.message; err.hidden = false; kb.disabled = false; }
      };
      out.unshift(kb);
    }
    out.push(err);
    return out;
  }

  function viewLogin() {
    if (me) { afterLogin(); return; }
    const email = h('input', { type: 'email', id: 'login-email', autocomplete: 'email', required: true, placeholder: 'name@example.com' });
    const pw = h('input', { type: 'password', id: 'login-pw', autocomplete: 'current-password', required: true });
    const err = h('p', { class: 'err-text', hidden: true });
    const submit = h('button', { class: 'btn primary big', type: 'submit' }, '로그인');
    const form = h('form', { class: 'panel', novalidate: true },
      h('h1', { text: '로그인' }),
      h('p', { class: 'hint', text: '로그인하면 초대받은 여행이 바로 열려요.' }),
      ...googleButton('Google로 계속하기'),
      h('div', { class: 'divider', text: '또는 이메일로' }),
      h('label', { class: 'f' }, '이메일', email),
      h('label', { class: 'f' }, '비밀번호', pw),
      err, submit,
      h('div', { class: 'row', style: 'justify-content:space-between' },
        h('a', { href: '#/forgot', class: 'hint' }, '비밀번호를 잊으셨나요?'),
        h('a', { href: '#/signup', class: 'hint' }, '회원가입')),
      h('p', { class: 'hint legal-note' }, '처음 로그인하면 ', h('a', { href: '#/terms', target: '_blank' }, '이용약관'), '과 ',
        h('a', { href: '#/privacy', target: '_blank' }, '개인정보 처리방침'), ' 동의 화면이 나와요.'));
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.hidden = true;
      if (!email.value.trim() || !pw.value) { err.textContent = '이메일과 비밀번호를 입력해 주세요.'; err.hidden = false; return; }
      submit.disabled = true;
      try { me = await withAuth(() => B.signInEmail(email.value.trim(), pw.value)); renderNav(); afterLogin(); }
      catch (ex) { err.textContent = ex.message; err.hidden = false; }
      finally { submit.disabled = false; }
    });
    setPage(h('div', { class: 'auth' }, form));
    email.focus();
  }

  function viewSignup() {
    if (me) { afterLogin(); return; }
    const name = h('input', { type: 'text', id: 'su-name', autocomplete: 'name', maxlength: '30', placeholder: '모임에서 보일 이름' });
    const email = h('input', { type: 'email', id: 'su-email', autocomplete: 'email', placeholder: 'name@example.com' });
    const pw = h('input', { type: 'password', id: 'su-pw', autocomplete: 'new-password', placeholder: '영문+숫자 8자 이상' });
    const pw2 = h('input', { type: 'password', id: 'su-pw2', autocomplete: 'new-password' });
    const agree = h('input', { type: 'checkbox', id: 'su-agree' });
    const err = h('p', { class: 'err-text', hidden: true });
    const submit = h('button', { class: 'btn primary big', type: 'submit' }, '가입하기');
    const form = h('form', { class: 'panel', novalidate: true },
      h('h1', { text: '회원가입' }),
      ...googleButton('Google 계정으로 가입'),
      h('div', { class: 'divider', text: '또는 이메일로 가입' }),
      h('label', { class: 'f' }, '이름', name),
      h('label', { class: 'f' }, '이메일', email),
      h('label', { class: 'f' }, '비밀번호', pw),
      h('label', { class: 'f' }, '비밀번호 확인', pw2),
      h('label', { class: 'check', for: 'su-agree' }, agree,
        h('span', {}, '만 14세 이상이며 ', h('a', { href: '#/terms', target: '_blank' }, '이용약관'), '과 ',
          h('a', { href: '#/privacy', target: '_blank' }, '개인정보 처리방침'), '에 동의합니다.')),
      err, submit,
      h('p', { class: 'alt' }, '이미 계정이 있나요? ', h('a', { href: '#/login' }, '로그인')));
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.hidden = true;
      const fail = m => { err.textContent = m; err.hidden = false; };
      const n = name.value.trim(), em = email.value.trim();
      if (!n) return fail('이름을 입력해 주세요.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return fail('이메일 주소를 확인해 주세요.');
      if (pw.value.length < 8 || !/[A-Za-z]/.test(pw.value) || !/[0-9]/.test(pw.value)) return fail('비밀번호는 영문과 숫자를 섞어 8자 이상으로 정해 주세요.');
      if (pw.value !== pw2.value) return fail('비밀번호가 서로 달라요.');
      if (!agree.checked) return fail('약관에 동의해 주세요.');
      submit.disabled = true;
      try {
        const r = await withAuth(() => B.signUpEmail(n, em, pw.value));
        if (r.needsConfirm) {
          setPage(h('div', { class: 'auth' }, h('div', { class: 'panel' },
            h('h1', { text: '메일함을 확인해 주세요' }),
            h('p', {}, h('b', { text: em }), ' 주소로 인증 메일을 보냈어요. 메일의 "이메일 인증하기" 버튼을 누르면 가입이 끝나요.'),
            h('p', { class: 'hint', text: '이 브라우저에서 누르면 바로 로그인되고, 휴대폰 등 다른 기기에서 눌렀다면 인증 후 이 화면에서 로그인하면 돼요.' }),
            h('p', { class: 'hint', text: '메일이 안 보이면 스팸함도 확인해 주세요.' }),
            h('a', { class: 'btn', href: '#/login' }, '로그인 화면으로'))));
        } else { me = B.currentUser(); renderNav(); afterLogin(); }
      } catch (ex) { fail(ex.message); }
      finally { submit.disabled = false; }
    });
    setPage(h('div', { class: 'auth' }, form));
    name.focus();
  }

  function viewForgot() {
    const email = h('input', { type: 'email', id: 'fg-email', autocomplete: 'email' });
    const msg = h('p', { class: 'ok-text', hidden: true });
    const err = h('p', { class: 'err-text', hidden: true });
    const submit = h('button', { class: 'btn primary big', type: 'submit' }, '재설정 메일 보내기');
    const form = h('form', { class: 'panel', novalidate: true },
      h('h1', { text: '비밀번호 찾기' }),
      h('p', { class: 'hint', text: '가입한 이메일로 비밀번호 재설정 링크를 보내 드려요.' }),
      h('label', { class: 'f' }, '이메일', email), err, msg, submit,
      h('p', { class: 'alt' }, h('a', { href: '#/login' }, '로그인으로 돌아가기')));
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.hidden = msg.hidden = true;
      if (!email.value.trim()) { err.textContent = '이메일을 입력해 주세요.'; err.hidden = false; return; }
      submit.disabled = true;
      try {
        await B.sendReset(email.value.trim());
        msg.textContent = B.mode === 'demo' ? '데모 모드에서는 메일이 발송되지 않아요.' : '메일을 보냈어요. 받은 메일함을 확인해 주세요.';
        msg.hidden = false;
      } catch (ex) { store.del(window.EB.RETURN_KEY); err.textContent = ex.message; err.hidden = false; }
      finally { submit.disabled = false; }
    });
    setPage(h('div', { class: 'auth' }, form));
  }

  function viewReset() {
    if (!me) { go('#/login'); return; }
    const pw = h('input', { type: 'password', id: 'rs-pw', autocomplete: 'new-password', placeholder: '영문+숫자 8자 이상' });
    const pw2 = h('input', { type: 'password', id: 'rs-pw2', autocomplete: 'new-password' });
    const err = h('p', { class: 'err-text', hidden: true });
    const submit = h('button', { class: 'btn primary big', type: 'submit' }, '비밀번호 바꾸기');
    const form = h('form', { class: 'panel', novalidate: true },
      h('h1', { text: '새 비밀번호 설정' }), h('label', { class: 'f' }, '새 비밀번호', pw), h('label', { class: 'f' }, '새 비밀번호 확인', pw2), err, submit);
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.hidden = true;
      if (pw.value.length < 8 || !/[A-Za-z]/.test(pw.value) || !/[0-9]/.test(pw.value)) { err.textContent = '비밀번호는 영문과 숫자를 섞어 8자 이상으로 정해 주세요.'; err.hidden = false; return; }
      if (pw.value !== pw2.value) { err.textContent = '비밀번호가 서로 달라요.'; err.hidden = false; return; }
      submit.disabled = true;
      try {
        await B.updatePassword(pw.value);
        setPage(h('div', { class: 'auth' }, h('div', { class: 'panel' },
          h('h1', { text: '비밀번호를 바꿨어요' }),
          h('p', { class: 'sub', text: '다음 로그인부터 새 비밀번호를 쓰면 돼요.' }),
          h('a', { class: 'btn primary', href: '#/' }, '내 여행으로'))));
      }
      catch (ex) { err.textContent = ex.message; err.hidden = false; submit.disabled = false; }
    });
    setPage(h('div', { class: 'auth' }, form));
  }

  // ───────── dashboard ─────────
  async function viewDashboard() {
    const list = skeleton(3);
    setPage(
      h('div', { class: 'page-head' }, h('h1', { text: '내 여행' }),
        h('a', { class: 'btn primary', href: '#/new' }, ic('plus', 16), '새 여행')),
      list,
      (() => { const slot = h('div', { class: 'install-slot' }); drawInstall(slot); return slot; })());
    let rows;
    try { rows = await B.myEvents(); }
    catch (e) { list.textContent = '여행 목록을 불러오지 못했어요. 새로고침해 주세요.'; return; }
    const tripMenu = ev => () => [
      { icon: 'open', label: '열기', run: () => go('#/e/' + ev.code) },
      { icon: 'copy', label: '새 탭에서 열기', run: () => window.open(location.pathname + '#/e/' + ev.code, '_blank', 'noopener') },
      { icon: 'link', label: '초대 링크 복사', run: () => navigator.clipboard && navigator.clipboard.writeText(shareUrl(ev.code)).catch(() => {}) },
      '-',
      ev.is_owner ? { icon: 'settings', label: '여행 설정', run: () => go(`#/e/${ev.code}/people`) } : null,
      '-',
      ev.is_owner
        ? { icon: 'trash', label: '여행 삭제', danger: true, run: async () => {
            if (!await ask({ title: `'${ev.title}' 여행을 삭제할까요?`, body: '일정표, 정산, 다이어리 글과 사진까지 전부 지워지고 되돌릴 수 없어요.', ok: '여행 삭제' })) return;
            try {
              const entries = await B.list('diary_entries', ev.id).catch(() => []);
              await B.deletePhotos(entries.flatMap(r => r.photos || [])).catch(() => {});
              await B.deleteEvent(ev.id);
            } catch (e) { await ask({ title: '삭제하지 못했어요', body: e.message || '', ok: '확인', cancel: '닫기', danger: false }); }
            route();
          } }
        : { icon: 'exit', label: '여행에서 나가기', danger: true, run: async () => {
            if (!await ask({ title: `'${ev.title}'에서 나갈까요?`, body: '내 날짜 응답은 지워지고, 다시 들어오려면 초대 링크가 있어야 해요.', ok: '나가기' })) return;
            try { await B.leaveEvent(ev.id); } catch {}
            route();
          } },
    ];
    // 카드마다 "다음에 할 일" 한 줄: 처음 쓰는 사람도 어디를 눌러야 할지 알게
    const nextLine = ev => {
      const m = ev.member_count || 1, r = Math.min(ev.response_count || 0, m);
      const poll = ev.date_mode === 'poll' && ev.start_date && !ev.confirmed_start;
      let t = null;
      if (ev.is_owner && m <= 1) t = '친구를 초대해 주세요';
      else if (poll) t = ev.is_owner ? (r >= m ? '모두 응답했어요. 날짜를 확정해 주세요' : `${m}명 중 ${r}명이 날짜를 표시했어요`) : '되는 날을 표시해 주세요';
      return t ? h('div', { class: 'tc-next', text: t }) : null;
    };
    const today = D.today();
    const gap = d => Math.round((D.parse(d) - D.parse(today)) / 864e5);
    const card = ev => {
      const sum = D.tripSummary(ev);
      const menu = tripMenu(ev);
      const more = h('button', { type: 'button', class: 'card-more', 'aria-label': `${ev.title} 메뉴`, title: '메뉴', onclick: e => {
        e.preventDefault(); e.stopPropagation();
        const r = more.getBoundingClientRect(); openCtx(r.right - 180, r.bottom + 4, menu);
      } }, ic('more', 18));
      const past = ev.confirmed_start && ev.confirmed_end < today;
      const dd = ev.confirmed_start ? gap(ev.confirmed_start) : null;
      const flag = dd == null ? sum.status : past ? '다녀왔어요' : dd > 0 ? `D-${dd}` : '여행 중';
      const el = h('a', { class: 'trip-card' + (past ? ' past' : ''), href: '#/e/' + ev.code, 'data-hue': hueOf(ev.code) }, more,
        h('div', { class: 'tc-top' },
          h('div', { class: 'tc-flag' + (dd != null && !past ? ' on' : ''), text: flag }),
          h('div', { class: 'tc-t', text: ev.title })),
        h('div', { class: 'tc-m', text: sum.label.replace(' · 날짜 미정', '') }),
        h('div', { class: 'tc-m', text: `멤버 ${ev.member_count || 1}명 · ${ev.is_owner ? '내가 방장' : '방장 ' + (ev.owner_name || '')}` }),
        nextLine(ev));
      ctxMenu(el, menu);
      return el;
    };
    const section = (title, items) => items.length ? h('section', { class: 'trip-sec' }, h('h2', {}, title, h('small', { text: String(items.length) })), h('div', { class: 'cards' }, items.map(card))) : null;
    if (!rows.length) { // 처음 온 사람: 뭘 하면 되는지 바로 보이게
      list.replaceWith(h('section', { class: 'panel first-run' },
        h('h2', { text: '아직 여행이 없어요' }),
        h('ol', { class: 'fr-steps' },
          h('li', {}, h('b', { text: '여행 만들기' }), h('span', { text: '이름과 후보 기간을 정해요.' })),
          h('li', {}, h('b', { text: '초대 링크 보내기' }), h('span', { text: '친구들이 각자 안 되는 날을 표시해요.' })),
          h('li', {}, h('b', { text: '날짜 확정하기' }), h('span', { text: '모두 되는 날 중에 고르면 일정표가 열려요.' }))),
        h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/new' }, '여행 만들기')),
        h('p', { class: 'hint', text: '초대받았다면 받은 링크를 다시 눌러 주세요.' })));
      return;
    }
    const planning = rows.filter(r => !r.confirmed_start);
    const upcoming = rows.filter(r => r.confirmed_start && r.confirmed_end >= today).sort((a, b) => a.confirmed_start.localeCompare(b.confirmed_start));
    const past = rows.filter(r => r.confirmed_start && r.confirmed_end < today).sort((a, b) => b.confirmed_start.localeCompare(a.confirmed_start));
    list.replaceWith(...[section('다가오는 여행', upcoming), section('날짜 정하는 중', planning), section('지난 여행', past)].filter(Boolean));
  }

  // ───────── new trip ─────────
  function viewNew() {
    const t = D.parse(D.today());
    const nmStart = D.iso(new Date(t.getFullYear(), t.getMonth() + 1, 1));
    const nmEnd = D.iso(new Date(t.getFullYear(), t.getMonth() + 2, 0));
    const today = D.today();
    let mode = 'poll', nights = 1, days = 2;
    const title = h('input', { type: 'text', id: 'nw-title', maxlength: '60', placeholder: '예: 1월 팀 엠티, 제주도 3박 4일' });
    const desc = h('textarea', { id: 'nw-desc', rows: '2', maxlength: '500', placeholder: '예산이나 공지를 적어 두세요' });
    const pStart = h('input', { type: 'date', id: 'nw-start', value: nmStart });
    const pEnd = h('input', { type: 'date', id: 'nw-end', value: nmEnd });
    const fStart = h('input', { type: 'date', id: 'nw-fstart', value: D.addDays(today, 14) });
    const fEnd = h('input', { type: 'date', id: 'nw-fend', value: D.addDays(today, 15) });
    const nDays = h('input', { type: 'number', id: 'nw-days', min: '1', max: '60', value: '2', inputmode: 'numeric', style: 'max-width:110px' });
    const err = h('p', { class: 'err-text', hidden: true });
    const submit = h('button', { class: 'btn primary big', type: 'submit' }, '여행 만들기');
    const datesFirst = h('input', { type: 'checkbox', id: 'nw-dfirst', checked: true });
    const dfRow = h('label', { class: 'check df-row' }, datesFirst,
      h('span', {}, h('b', { text: '날짜부터 정하기 ' }), h('span', { class: 'hint', text: '날짜를 확정하면 일정표·준비물·정산이 열려요.' })));

    const modes = [
      ['poll', '투표로 정할래요', '멤버들이 안 되는 날을 표시하면 모두 되는 날을 추천해요.'],
      ['fixed', '날짜가 이미 정해졌어요', '날짜를 넣고 바로 일정표부터 짜요.'],
      ['undecided', '날짜는 나중에 정할래요', '며칠짜리인지만 정하고 일정부터 짜요.'],
    ];
    const modeBox = h('div', { class: 'mode-pick', role: 'radiogroup', 'aria-label': '날짜 정하는 방식' });
    const lenSeg = h('div', { class: 'lens', role: 'group', 'aria-label': '여행 길이' });
    const secPoll = h('div', { class: 'ctrls' });
    const secFixed = h('div', { class: 'ctrls' });
    const secUnd = h('div', { class: 'ctrls' });
    const preset = (label, s, e) => h('button', { type: 'button', class: 'btn small', onclick: () => { pStart.value = s; pEnd.value = e; } }, label);
    function draw() {
      modeBox.replaceChildren(...modes.map(([k, name, sub]) => h('button', {
        type: 'button', role: 'radio', class: 'mode-card', 'aria-checked': String(mode === k),
        onclick: () => { mode = k; draw(); }
      }, h('b', { text: name }), h('span', { text: sub }))));
      lenSeg.replaceChildren(...lenPicker(nights, 93, i => { nights = i; nDays.value = String(i + 1); draw(); }));
      secPoll.hidden = mode !== 'poll'; secFixed.hidden = mode !== 'fixed'; secUnd.hidden = mode !== 'undecided';
      dfRow.hidden = mode === 'fixed';
    }
    secPoll.append(
      h('span', { class: 'lbl', text: '후보 기간' }),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, '시작일', pStart), h('label', { class: 'f' }, '종료일', pEnd)),
      h('div', { class: 'row' }, preset('다음 달', nmStart, nmEnd), preset('앞으로 2주', today, D.addDays(today, 13)), preset('앞으로 4주', today, D.addDays(today, 27))),
      h('span', { class: 'lbl', text: '여행 길이' }), lenSeg);
    secFixed.append(
      h('span', { class: 'lbl', text: '여행 날짜' }),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, '출발일', fStart), h('label', { class: 'f' }, '마지막 날', fEnd)));
    secUnd.append(
      h('span', { class: 'lbl', text: '여행 길이' }),
      h('div', { class: 'row' }, h('label', { class: 'f', style: 'grid-auto-flow:column;align-items:center;gap:8px' }, nDays, '일'),
        h('span', { class: 'hint', text: '1박 2일이면 2일' })));
    draw();

    const form = h('form', { class: 'panel', novalidate: true, style: 'max-width:680px;width:100%;margin:0 auto' },
      h('h1', { text: '새 여행 만들기' }),
      h('label', { class: 'f' }, '여행 이름', title),
      h('label', { class: 'f' }, '소개 (선택)', desc),
      h('div', { class: 'ctrls' }, h('span', { class: 'lbl', text: '날짜' }), modeBox),
      secPoll, secFixed, secUnd, dfRow,
      err, submit);
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.hidden = true;
      const fail = m => { err.textContent = m; err.hidden = false; };
      const tv = title.value.trim();
      if (!tv) return fail('여행 이름을 입력해 주세요.');
      const row = { title: tv, description: desc.value.trim(), date_mode: mode };
      if (mode !== 'fixed' && datesFirst.checked) row.dates_first = true;
      if (mode === 'poll') {
        if (!pStart.value || !pEnd.value) return fail('후보 기간의 시작일과 종료일을 골라 주세요.');
        if (pEnd.value < pStart.value) return fail('종료일이 시작일보다 빨라요.');
        const span = D.list(pStart.value, pEnd.value).length;
        if (span > 93) return fail('후보 기간은 최대 93일(약 3개월)까지 정할 수 있어요.');
        if (span < nights + 1) return fail(`${lenLabel(nights)} 일정을 넣기엔 기간이 짧아요.`);
        Object.assign(row, { start_date: pStart.value, end_date: pEnd.value, default_nights: nights, trip_days: nights + 1 });
      } else if (mode === 'fixed') {
        if (!fStart.value || !fEnd.value) return fail('출발일과 마지막 날을 골라 주세요.');
        if (fEnd.value < fStart.value) return fail('마지막 날이 출발일보다 빨라요.');
        const span = D.list(fStart.value, fEnd.value).length;
        if (span > 60) return fail('여행 기간은 최대 60일까지 정할 수 있어요.');
        Object.assign(row, { confirmed_start: fStart.value, confirmed_end: fEnd.value, trip_days: span, default_nights: Math.min(span - 1, MAX_NIGHTS) });
      } else {
        const n = parseInt(nDays.value, 10);
        if (!(n >= 1 && n <= 60)) return fail('여행 일수는 1일에서 60일 사이로 적어 주세요.');
        Object.assign(row, { trip_days: n, default_nights: Math.min(n - 1, MAX_NIGHTS) });
      }
      submit.disabled = true;
      try {
        const ev = await B.createEvent(row);
        if (row.confirmed_start) askModeSoon(ev.id, row.confirmed_start);
        go('#/e/' + ev.code + '/new');
      } catch (ex) { fail('여행을 만들지 못했어요: ' + (ex.message || ex)); submit.disabled = false; }
    });
    setPage(form);
    title.focus();
  }

  // ───────── account ─────────
  function viewConsent() {
    // 동의 뒤에 원래 가려던 곳(예: 초대 링크)으로 돌아가도록
    if (!store.raw(window.EB.RETURN_KEY) && location.hash && !/^#\/?$/.test(location.hash)) store.set(window.EB.RETURN_KEY, location.hash);
    const box = (label, link) => {
      const c = h('input', { type: 'checkbox', class: 'req' });
      return { c, el: h('label', { class: 'check cs-row' }, c, h('span', {}, h('b', { class: 'cs-req', text: '[필수] ' }), label,
        link ? h('a', { href: link[0], target: '_blank', class: 'cs-link' }, link[1]) : null)) };
    };
    const age = box('만 14세 이상입니다');
    const terms = box('이용약관에 동의합니다 ', ['#/terms', '보기']);
    const priv = box('개인정보 수집·이용에 동의합니다 ', ['#/privacy', '처리방침 보기']);
    const all = h('input', { type: 'checkbox', class: 'req' });
    const items = [age, terms, priv];
    const ok = h('button', { class: 'btn primary big', type: 'submit', disabled: true }, '동의하고 시작하기');
    const sync = () => { const on = items.every(x => x.c.checked); all.checked = on; ok.disabled = !on; };
    items.forEach(x => x.c.addEventListener('change', sync));
    all.addEventListener('change', () => { items.forEach(x => { x.c.checked = all.checked; }); sync(); });
    const err = h('p', { class: 'err-text', hidden: true });
    const summary = h('table', { class: 'cs-table' },
      h('tbody', {},
        h('tr', {}, h('th', { text: '수집 항목' }), h('td', { text: '이메일, 이름(닉네임), 로그인 식별값, 여행에 직접 입력한 내용' })),
        h('tr', {}, h('th', { text: '이용 목적' }), h('td', { text: '회원 식별, 여행 만들기·초대, 일정 조율과 공유' })),
        h('tr', {}, h('th', { text: '보유 기간' }), h('td', { text: '탈퇴할 때까지 (탈퇴하면 바로 삭제)' })),
        h('tr', {}, h('th', { text: '국외 보관' }), h('td', { text: 'Supabase(일본 도쿄 서버) 등 — 자세한 내용은 처리방침 6번' }))));
    const no = h('button', { class: 'btn ghost', type: 'button' }, '동의하지 않기');
    no.onclick = async () => {
      const social = me && me.provider !== 'email';
      const wipe = social && await ask({ title: '가입을 취소할까요?', body: '동의하지 않으면 서비스를 쓸 수 없어요. 방금 만들어진 계정 정보(이름·이메일)를 지우고 로그아웃해요. 이미 만든 여행이 있다면 함께 지워져요.', ok: '가입 취소' });
      try { if (wipe) await withAuth(() => B.deleteAccount('')); else await withAuth(() => B.signOut()); } catch {}
      me = null; renderNav(); go('#/');
    };
    const form = h('form', { class: 'panel cs', novalidate: true },
      h('h1', { text: '시작하기 전에 확인해 주세요' }),
      h('p', { class: 'sub', text: '서비스를 쓰려면 아래 내용에 동의해야 해요.' }),
      h('label', { class: 'check cs-all' }, all, h('b', { text: '모두 동의' })),
      h('div', { class: 'cs-list' }, items.map(x => x.el)),
      summary,
      h('p', { class: 'hint', text: '동의하지 않으면 회원가입과 서비스 이용이 어려워요.' }),
      err, ok, no);
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (ok.disabled) return;
      ok.disabled = true; err.hidden = true;
      try { me = await withAuth(() => B.agreeTerms()); renderNav(); afterLogin(); }
      catch (ex) { err.textContent = '저장하지 못했어요: ' + ex.message; err.hidden = false; ok.disabled = false; }
    });
    setPage(h('div', { class: 'auth' }, form));
  }

  function viewAccount() {
    const nameIn = h('input', { type: 'text', id: 'ac-name', maxlength: '30', value: me.name });
    const nameMsg = h('p', { class: 'ok-text', hidden: true });
    const nameBtn = h('button', { class: 'btn small', type: 'button' }, '이름 저장');
    nameBtn.onclick = async () => {
      const n = nameIn.value.trim(); if (!n) return;
      nameBtn.disabled = true;
      try { me = await B.updateName(n); renderNav(); nameMsg.textContent = '저장했어요. 새로 참여하는 여행부터 이 이름이 쓰여요.'; nameMsg.hidden = false; }
      catch (e) { nameMsg.textContent = e.message; nameMsg.hidden = false; }
      finally { nameBtn.disabled = false; }
    };
    const confirmIn = h('input', { type: 'text', id: 'ac-confirm', placeholder: '탈퇴합니다', autocomplete: 'off' });
    const pwIn = h('input', { type: 'password', id: 'ac-pw', autocomplete: 'current-password' });
    const delErr = h('p', { class: 'err-text', hidden: true });
    const delBtn = h('button', { class: 'btn danger', type: 'submit' }, '회원 탈퇴');
    const delForm = h('form', { class: 'panel danger-zone', novalidate: true },
      h('h2', { text: '회원 탈퇴' }),
      h('p', { class: 'sub', text: '탈퇴하면 아래 정보가 바로 지워지고 되돌릴 수 없어요.' }),
      h('ul', { class: 'plain' },
        h('li', { text: '내 계정(이메일, 이름, 로그인 정보)' }),
        h('li', { text: '내가 방장인 여행 전체와 그 안의 날짜 응답, 일정표, 준비물, 정산, 다이어리, 사진' }),
        h('li', { text: '다른 여행에 남긴 내 날짜 응답, 다이어리 글과 사진, 내가 낸 정산 내역' })),
      h('label', { class: 'f' }, '확인을 위해 "탈퇴합니다"를 입력해 주세요', confirmIn),
      me.provider === 'email' ? h('label', { class: 'f' }, '비밀번호', pwIn) : h('p', { class: 'hint', text: me.provider === 'kakao'
        ? '카카오로 가입한 계정이에요. 탈퇴 후 카카오 계정 설정의 "연결된 서비스 관리"에서도 연결을 끊을 수 있어요.'
        : '구글로 가입한 계정이에요. 탈퇴 후 구글 계정 설정의 "서드파티 앱 및 서비스"에서도 연결을 끊을 수 있어요.' }),
      delErr, h('div', {}, delBtn));
    delForm.addEventListener('submit', async e => {
      e.preventDefault(); delErr.hidden = true;
      if (confirmIn.value.trim() !== '탈퇴합니다') { delErr.textContent = '"탈퇴합니다"를 정확히 입력해 주세요.'; delErr.hidden = false; return; }
      if (me.provider === 'email' && !pwIn.value) { delErr.textContent = '비밀번호를 입력해 주세요.'; delErr.hidden = false; return; }
      delBtn.disabled = true; delBtn.textContent = '지우는 중…';
      try {
        await withAuth(() => B.deleteAccount(pwIn.value));
        me = null; store.del(window.EB.RETURN_KEY); renderNav();
        setPage(h('div', { class: 'auth' }, h('div', { class: 'panel' },
          h('h1', { text: '탈퇴가 완료됐어요' }),
          h('p', { class: 'sub', text: '계정과 데이터를 모두 지웠어요.' }),
          h('a', { class: 'btn', href: '#/' }, '처음으로'))));
      } catch (ex) { delErr.textContent = ex.message || '탈퇴하지 못했어요. 잠시 후 다시 시도해 주세요.'; delErr.hidden = false; delBtn.disabled = false; delBtn.textContent = '회원 탈퇴'; }
    });
    setPage(h('div', { style: 'max-width:640px;width:100%;margin:0 auto;display:grid;gap:20px' },
      h('h1', { text: '내 정보' }),
      h('section', { class: 'panel' },
        h('h2', { text: '프로필' }),
        h('div', { class: 'kv' }, h('span', { text: '이메일' }), h('b', { text: me.email || '-' })),
        h('div', { class: 'kv' }, h('span', { text: '로그인 방식' }), h('b', { text: ({ google: '구글', kakao: '카카오' })[me.provider] || '이메일' })),
        h('label', { class: 'f' }, '이름', nameIn), h('div', { class: 'row' }, nameBtn), nameMsg,
        me.provider === 'email' ? h('div', { class: 'row' }, h('a', { class: 'btn small ghost', href: '#/reset' }, '비밀번호 바꾸기')) : null),
      h('section', { class: 'panel' },
        h('h2', { text: '약관과 개인정보' }),
        me.agreed ? h('div', { class: 'kv' }, h('span', { text: '동의한 버전' }), h('b', { text: me.agreed })) : null,
        h('div', { class: 'row' },
          h('a', { class: 'btn small ghost', href: '#/terms' }, '이용약관'),
          h('a', { class: 'btn small ghost', href: '#/privacy' }, '개인정보 처리방침'))),
      h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: '로그아웃' }), h('button', { class: 'btn small', type: 'button', onclick: signOut }, '로그아웃'))),
      delForm));
  }

  // ───────── event page ─────────
  async function viewEvent(code, justCreated, host) {
    const token = navToken;
    const stale = () => token !== navToken;
    const put = (...n) => host.mount(...n);
    let ev = host.ev;
    try { if (!ev) ev = await B.getEvent(code); }
    catch (e) { if (stale()) return; put(h('div', { class: 'banner err', text: '일정을 불러오지 못했어요. 잠시 후 새로고침해 주세요.' })); return; }
    if (stale()) return;
    if (!ev) {
      put(h('div', { class: 'panel', style: 'max-width:520px;margin:0 auto' },
        h('h1', { text: '일정을 찾을 수 없어요' }),
        h('p', { class: 'sub', text: '링크가 잘못됐거나 방장이 일정을 삭제했어요.' }),
        h('a', { class: 'btn', href: '#/' }, '내 여행으로')));
      return;
    }

    const S = {
      ev, dates: D.list(ev.start_date, ev.end_date),
      entries: {}, myRowId: null, editingKey: 'me', draft: null,
      brush: 'no', dirty: false, saveTimer: null, chain: Promise.resolve(), inflight: 0,
      nights: store.get('eb-n-' + code, ev.default_nights),
      startDows: new Set(store.get('eb-dows-' + code, [0, 1, 2, 3, 4, 5, 6])),
      required: new Set(store.get('eb-req-' + code, [])),
      selected: null, highlight: null, alive: true,
    };
    const isOwner = () => me && S.ev.owner_id === me.id;
    const readOnly = () => S.ev.closed;
    const dateSet = new Set(S.dates);
    const blankDraft = () => ({ display_name: '', rest: 'ok', days: {}, note: '' });
    const statusOf = (e, d) => (e.days && e.days[d]) || e.rest || 'ok';
    const dowCls = d => { const w = D.dow(d); return (w === 0 ? ' sun' : w === 6 ? ' sat' : '') + (D.HOLIDAYS[d] ? ' hol' : ''); };
    const myKey = () => S.myRowId || 'local-me';
    const editingRowId = () => S.editingKey === 'me' ? myKey() : S.editingKey;
    function displayName(id) {
      const e = S.entries[id];
      const n = e && e.display_name && e.display_name.trim();
      return n || (id === myKey() ? me.name : '이름 없음');
    }
    const isMine = id => id === myKey();
    // 아직 응답 안 한 멤버가 있으면 "전원 가능"이라고 하지 않음 (응답한 사람 기준이라고 알려 줌)
    const waiting = () => { const a = new Set(Object.values(S.entries).map(e => e.user_id).filter(Boolean)); return (host.members || []).filter(m => !a.has(m.user_id)).length; };
    const allText = n => (waiting() ? `응답한 ${n}명 가능` : '전원 가능');
    const allPill = n => h('span', { class: 'pill ' + (waiting() ? 'some' : 'all'), text: allText(n) });
    function respondents() {
      return Object.keys(S.entries).sort((a, b) => isMine(a) ? -1 : isMine(b) ? 1 : displayName(a).localeCompare(displayName(b), 'ko'));
    }

    // ── layout skeleton
    const saveState = h('span', { class: 'save' });
    const closedBanner = h('div', { class: 'banner', hidden: true });
    const ownerBox = h('div', { class: 'row' });

    const whoRow = h('div', { class: 'row', hidden: true });
    const proxyRow = h('div', { class: 'row', hidden: true });
    const nick = h('input', { type: 'text', id: 'ev-nick', maxlength: '30' });
    const modeNo = h('button', { type: 'button' }, '안 되는 날만 고르기');
    const modeOk = h('button', { type: 'button' }, '되는 날만 고르기');
    const modeHint = h('p', { class: 'hint' });
    const brushes = h('div', { class: 'row', role: 'group', 'aria-label': '칠할 상태' });
    const editCal = h('div', { class: 'edit', style: 'display:grid;gap:16px' });
    const qWeekend = h('button', { class: 'btn small', type: 'button' }, '주말 전체 칠하기');
    const qWeekday = h('button', { class: 'btn small', type: 'button' }, '평일 전체 칠하기');
    const qHoliday = h('button', { class: 'btn small', type: 'button' }, '공휴일 칠하기');
    const qClear = h('button', { class: 'btn small ghost', type: 'button' }, '표시 지우기');
    const mySum = h('div', { class: 'mysum' });
    const note = h('textarea', { id: 'ev-note', rows: '2', maxlength: '200', placeholder: '예: 둘째 주는 출장이라 금요일 저녁부터 가능' });
    const delBtn = h('button', { class: 'btn danger small', type: 'button' });

    const respCount = h('span', { class: 'eyebrow' });
    const lenSeg = h('div', { class: 'lens', role: 'group', 'aria-label': '일정 길이' });
    const dowSel = h('div', { class: 'dows', role: 'group', 'aria-label': '출발 요일' });
    const recBox = h('div');
    const copyBtn = h('button', { class: 'btn small', type: 'button' }, '결과 복사');
    const copyFallback = h('textarea', { class: 'copybox', readonly: true, hidden: true, 'aria-label': '복사할 결과' });
    const heatCal = h('div', { class: 'heat', style: 'display:grid;gap:16px' });
    const dayDetail = h('div', { class: 'detail', hidden: true });
    const heatHint = h('span', { class: 'hint' });
    const copyRow = h('div', { class: 'row', style: 'justify-content:flex-end' }, copyBtn);
    const mxBox = h('div');

    // 맨 위 요약 줄: 응답 현황 · 지금 1순위 · 방장 도구 (날짜 탭을 열자마자 핵심이 보이게)
    const barCount = h('div', { class: 'dbar-count' });
    const barBest = h('div', { class: 'dbar-best' });
    const directBox = h('div', { class: 'dbar-direct', hidden: true });
    const directBtn = h('button', { class: 'btn small ghost', type: 'button', 'aria-expanded': 'false' }, '날짜 직접 정하기');
    directBtn.onclick = () => {
      const open = directBox.hidden;
      if (open && !directBox.firstChild && host.direct) directBox.append(host.direct());
      directBox.hidden = !open; directBtn.setAttribute('aria-expanded', String(open));
    };
    const condSum = h('span', { class: 'cond-sum' });
    const resExtra = h('div', { style: 'display:grid;gap:16px' });
    const mxPanel = h('section', { class: 'panel', 'aria-labelledby': 'h-mx' },
      h('div', { class: 'panel-head' }, h('h2', { id: 'h-mx', text: '멤버별 응답' }),
        h('span', { class: 'legend' }, h('span', { text: '○ 가능' }), h('span', { text: '△ 애매' }), h('span', { text: '✕ 불가' }))),
      mxBox);
    // 한 번 정하면 잘 안 바꾸는 것(입력 대상·입력 방식·표시 이름)은 "입력 설정"에 접어 둠
    const setSum = h('span', { class: 'cond-sum' });
    const editingTag = h('span', { class: 'badge', hidden: true });
    const setBox = h('details', { class: 'fold-lite' },
      h('summary', {}, '입력 설정 ', setSum),
      h('div', { style: 'display:grid;gap:12px;margin-top:10px' },
        whoRow, proxyRow,
        h('div', { style: 'display:grid;gap:6px' }, h('span', { class: 'eyebrow', text: '입력 방식' }),
          h('div', { class: 'seg', role: 'group', 'aria-label': '입력 방식' }, modeNo, modeOk)),
        h('label', { class: 'f' }, '표시 이름', nick)));
    const moreBox = h('details', { class: 'fold-lite' },
      h('summary', {}, '메모 (선택)'),
      h('div', { style: 'display:grid;gap:12px;margin-top:10px' }, note));
    note.setAttribute('aria-label', '메모');

    put(
      h('section', { class: 'panel dbar', 'aria-label': '날짜 투표 현황' }, barCount, barBest, ownerBox),
      directBox,
      closedBanner,
      h('div', { class: 'cols' },
        h('section', { class: 'panel', 'aria-labelledby': 'h-mine' },
          h('div', { class: 'panel-head' }, h('h2', { id: 'h-mine', text: '내 일정' }), h('span', { class: 'row', style: 'gap:8px' }, editingTag, saveState)),
          h('div', { class: 'ctrls' }, brushes, modeHint),
          editCal,
          h('div', { class: 'row' }, qWeekend, qWeekday, qHoliday, qClear),
          mySum,
          setBox,
          moreBox,
          h('div', { class: 'row', style: 'justify-content:space-between' },
            h('span'), delBtn)),
        h('section', { class: 'panel', 'aria-labelledby': 'h-res' },
          h('div', { class: 'panel-head' }, h('h2', { id: 'h-res', text: '추천 날짜' }), respCount),
          recBox,
          resExtra)),
      mxPanel);
    resExtra.append(
      h('details', { class: 'fold-lite cond' },
        h('summary', {}, '조건 바꾸기 ', condSum),
        h('div', { class: 'ctrls', style: 'margin-top:10px' },
          h('div', { style: 'display:grid;gap:6px' }, h('span', { class: 'eyebrow', text: '일정 길이' }), lenSeg),
          h('div', { style: 'display:grid;gap:6px' }, h('span', { class: 'eyebrow', text: '출발 요일' }), dowSel),
          h('p', { class: 'hint' }, '맨 아래 "멤버별 응답"에서 ', h('b', { text: '필수' }), '로 체크한 사람이 못 오는 날짜는 추천에서 뒤로 밀려요.'))),
      copyRow,
      copyFallback,
      h('div', { style: 'display:grid;gap:10px' },
        h('div', {}, h('h3', { text: '날짜별 가능 인원' }), heatHint),
        heatCal,
        h('div', { class: 'legend' },
          h('span', {}, h('i', { class: 'grad' }), '진할수록 많이 가능'),
          h('span', {}, h('i', { class: 'hatch' }), '필수 인원 불가')),
        dayDetail));

    // ── header & owner controls
    function renderHead() {
      closedBanner.hidden = !S.ev.closed;
      closedBanner.textContent = isOwner() ? '응답을 마감했어요. 다시 열면 참여자들이 수정할 수 있어요.' : '방장이 응답을 마감했어요. 결과만 볼 수 있어요.';
      ownerBox.replaceChildren();
      ownerBox.className = 'dbar-tools';
      if (!isOwner()) { ownerBox.hidden = true; return; }
      if (host.direct && !S.ev.confirmed_start) ownerBox.append(directBtn);
      ownerBox.append(h('button', {
        class: 'btn small', type: 'button', onclick: async e => {
          e.target.disabled = true;
          try { S.ev = await B.updateEvent(S.ev.id, { closed: !S.ev.closed }); B.notify(code); renderAll(); host.onChanged && host.onChanged(S.ev); }
          catch (ex) { e.target.disabled = false; }
        }
      }, S.ev.closed ? '응답 다시 받기' : '응답 마감하기'));
    }

    // 맨 위 요약 줄
    // 누가 응답했고 누가 아직인지: 이름 칩 + (방장) 아직인 사람에게 보낼 메시지 복사
    function whoBox(answered, notYet, ids) {
      const mem = host.members || [];
      const ownerId = S.ev.owner_id;
      const list = mem.map(m => ({ name: m.display_name, me: m.user_id === me.id, owner: m.user_id === ownerId, state: answered.has(m.user_id) ? 'ok' : 'wait' }))
        .sort((a, b) => (a.state === 'wait') - (b.state === 'wait'));
      ids.filter(id => S.entries[id].user_id == null && id !== 'local-me')
        .forEach(id => list.push({ name: S.entries[id].display_name, state: 'ok', note: '대신 입력', title: '멤버가 대신 입력한 사람' }));
      const box = h('div', { class: 'dbar-who' },
        memberChips(list, '날짜 응답 현황'));
      const others = mem.filter(m => m.user_id !== me.id && !answered.has(m.user_id)).map(m => m.display_name);
      if (isOwner() && others.length && !S.ev.closed) {
        const nb = h('button', { class: 'btn small ghost', type: 'button', title: '아직 표시 안 한 사람 이름을 넣은 메시지를 복사해요' }, '재촉 메시지 복사');
        const fb = h('input', { type: 'text', readonly: true, hidden: true, 'aria-label': '보낼 메시지' });
        nb.onclick = () => copyText(`[${S.ev.title}] ${others.join(', ')} 아직 날짜 표시 안 했어! 안 되는 날만 눌러 줘\n${shareUrl(code)}`, nb, fb);
        box.append(h('div', { class: 'row', style: 'gap:6px' }, nb), fb);
      }
      return box;
    }
    function renderBar(ids, top) {
      const mem = host.members || [];
      const answered = new Set(ids.map(id => S.entries[id].user_id).filter(Boolean));
      const proxies = ids.filter(id => S.entries[id].user_id == null).length;
      const total = mem.length ? mem.length + proxies : ids.length;
      const done = mem.length ? mem.filter(m => answered.has(m.user_id)).length + proxies : ids.length;
      const notYet = mem.filter(m => !answered.has(m.user_id)).map(m => m.display_name);
      const pct = total ? Math.round(done / total * 100) : 0;
      barCount.replaceChildren(
        h('div', { class: 'dbar-num' }, total ? `${total}명 중 ` : '', h('b', { text: done + '명' }), ' 응답'),
        h('div', { class: 'dbar-meter', role: 'img', 'aria-label': `${total}명 중 ${done}명 응답` }, h('i', { style: `width:${pct}%` })),
        mem.length ? whoBox(answered, notYet, ids) : h('div', { class: 'dbar-who' }, !total ? '아직 아무도 응답하지 않았어요' : '모두 응답했어요'));
      barBest.replaceChildren();
      barBest.hidden = !!S.ev.confirmed_start; // 확정된 날짜는 위 안내 줄에 이미 나옴
      if (S.ev.confirmed_start) return;
      if (isOwner() && mem.length && mem.length <= 1) {
        barBest.append(h('div', { class: 'dbar-step' }, h('b', { text: '친구들을 초대해 주세요. ' }), '위의 초대 링크를 단톡방에 올리면 각자 되는 날을 표시해요.'));
        return;
      }
      if (!ids.length || !top) {
        barBest.append(h('div', { class: 'dbar-step', text: readOnly() ? '응답을 마감했어요.' : '안 되는 날을 표시하면 모두 되는 날을 추천해 드려요.' }));
        return;
      }
      const all = !top.no.length && !top.maybe.length;
      barBest.append(...[h('div', { class: 'eyebrow', text: waiting() ? '지금까지 가장 많이 되는 날' : '가장 많이 되는 날' }),
        h('div', { class: 'dbar-when' }, rLabel(top) + (top.L > 1 ? ` · ${lenLabel(S.nights)}` : ''),
          all ? allPill(ids.length) : h('span', { class: 'pill part', text: `${top.ok.length}/${ids.length}명 가능` })),
        isOwner() ? h('button', { class: 'btn' + (waiting() ? '' : ' primary'), type: 'button', onclick: e => confirmRange(top.s, top.e, e.currentTarget) }, '이 날짜로 확정') : null].filter(Boolean));
    }

    // ── saving
    function setSave(t, err) { saveState.textContent = t; saveState.classList.toggle('err', !!err); }
    function draftRow() {
      const fallback = S.editingKey === 'me' ? me.name : '이름 없음';
      return {
        display_name: (S.draft.display_name || '').trim().slice(0, 30) || fallback,
        rest: S.draft.rest, days: S.draft.days, note: (S.draft.note || '').slice(0, 200),
      };
    }
    function applyLocal() {
      const id = editingRowId();
      S.entries[id] = Object.assign({}, S.entries[id], clone(draftRow()), {
        id, user_id: S.editingKey === 'me' ? me.id : null, updated_at: new Date().toISOString(),
      });
    }
    function touch() {
      if (readOnly()) return;
      S.dirty = true; applyLocal(); scheduleResults();
      setSave('저장 중…');
      clearTimeout(S.saveTimer);
      const key = S.editingKey;
      S.saveTimer = setTimeout(() => flush(key), 600);
    }
    function flush(key) {
      S.saveTimer = null;
      const row = draftRow();
      const target = key;
      S.inflight++;
      S.chain = S.chain.then(() => target === 'me' ? B.saveMyResponse(S.ev.id, row) : B.saveProxyResponse(S.ev.id, Object.assign({ id: target }, row)))
        .then(saved => {
          S.inflight--;
          if (!S.alive) return;
          if (target === 'me' && S.myRowId !== saved.id) { delete S.entries['local-me']; S.myRowId = saved.id; }
          S.entries[saved.id] = saved;
          if (S.saveTimer) applyLocal();
          B.notify(code);
          if (!S.saveTimer && !S.inflight) { S.dirty = false; setSave('저장됨'); }
          scheduleResults();
        }, err => {
          S.inflight--; S.dirty = false;
          const m = String((err && err.message) || '');
          setSave(/row-level|policy|마감/i.test(m) ? '저장 안 됨: 마감됐거나 권한이 없어요' : '저장 실패, 다시 눌러 주세요', true);
          reload();
        });
    }

    // ── editor
    function setMode(rest) {
      if (S.draft.rest === rest || readOnly()) return;
      // 아직 표시한 게 없으면 방식만 바꾸고, 표시한 게 있으면 보이는 상태를 그대로 유지
      if (Object.keys(S.draft.days).length) {
        const days = {};
        for (const d of S.dates) { const s = statusOf(S.draft, d); if (s !== rest) days[d] = s; }
        S.draft.days = days;
      }
      S.draft.rest = rest;
      S.brush = rest === 'ok' ? 'no' : 'ok';
      touch(); renderEditor();
    }
    function paint(d, value) { if (value) S.draft.days[d] = value; else delete S.draft.days[d]; }
    function monthGrids(container, cell) {
      container.replaceChildren();
      for (const mo of D.months(S.ev.start_date, S.ev.end_date)) {
        const grid = h('div', { class: 'cal' });
        D.DOW.forEach((w, i) => grid.append(h('div', { class: 'dow' + (i === 0 ? ' sun' : i === 6 ? ' sat' : ''), text: w })));
        const first = new Date(mo.y, mo.m, 1).getDay();
        for (let i = 0; i < first; i++) grid.append(h('div'));
        const last = new Date(mo.y, mo.m + 1, 0).getDate();
        for (let day = 1; day <= last; day++) {
          const d = `${mo.y}-${D.pad(mo.m + 1)}-${D.pad(day)}`;
          grid.append(dateSet.has(d) ? cell(d, day) : h('div', { class: 'day out', 'aria-hidden': 'true' }, h('span', { class: 'num', text: day })));
        }
        container.append(h('div', { class: 'month' }, h('div', { class: 'month-title', text: mo.label }), grid));
      }
    }
    function renderBrushes() {
      brushes.replaceChildren();
      const opts = S.draft.rest === 'ok' ? ['no', 'maybe'] : ['ok', 'maybe'];
      if (!opts.includes(S.brush)) S.brush = opts[0];
      brushes.append(h('span', { class: 'eyebrow', text: '칠하기:' }));
      for (const o of opts) brushes.append(h('button', {
        class: 'btn small brush', type: 'button', 'aria-pressed': String(S.brush === o), disabled: readOnly(),
        onclick: () => { S.brush = o; renderBrushes(); }
      }, h('i', { class: 'sw ' + o }), o === 'maybe' ? '애매 (조정 가능)' : LABEL[o]));
    }
    function renderEditor() {
      const ro = readOnly();
      modeNo.setAttribute('aria-pressed', String(S.draft.rest === 'ok'));
      modeOk.setAttribute('aria-pressed', String(S.draft.rest === 'no'));
      modeHint.textContent = S.draft.rest === 'ok'
        ? '안 되는 날만 눌러 주세요. 표시하지 않은 날은 "가능"이에요.'
        : '되는 날만 눌러 주세요. 표시하지 않은 날은 "불가"예요.';
      const who = S.editingKey === 'me' ? '나' : displayName(editingRowId());
      setSum.textContent = `· ${who} · ${S.draft.rest === 'ok' ? '안 되는 날만 고르기' : '되는 날만 고르기'}`;
      editingTag.hidden = S.editingKey === 'me';
      editingTag.textContent = S.editingKey === 'me' ? '' : `${who} 대신 입력 중`;
      renderBrushes();
      editCal.classList.toggle('ro', ro);
      monthGrids(editCal, (d, day) => {
        const ex = S.draft.days[d], st = ex || S.draft.rest;
        return h('button', {
          type: 'button', class: `day st-${st} ${ex ? 'set' : 'rest'}${dowCls(d)}`, 'data-d': d, disabled: ro,
          'aria-label': `${D.long(d)} ${D.DOW[D.dow(d)]}요일, ${LABEL[st]}`, 'aria-pressed': String(!!ex),
        }, h('span', { class: 'num', text: day }), h('span', { class: 'tag', text: LABEL[st] }),
          D.HOLIDAYS[d] ? h('span', { class: 'holn', text: D.HOLIDAYS[d] }) : null);
      });
      const c = { ok: 0, maybe: 0, no: 0 };
      for (const d of S.dates) c[statusOf(S.draft, d)]++;
      mySum.replaceChildren(
        h('span', {}, '가능 ', h('b', { text: c.ok }), '일'),
        h('span', {}, '애매 ', h('b', { text: c.maybe }), '일'),
        h('span', {}, '불가 ', h('b', { text: c.no }), '일'));
      if (document.activeElement !== nick) nick.value = S.draft.display_name || '';
      nick.placeholder = S.editingKey === 'me' ? `비워 두면 "${me.name}"` : '멤버 이름';
      if (document.activeElement !== note) note.value = S.draft.note || '';
      if ((S.draft.note || '').trim()) moreBox.open = true;
      for (const el of [nick, note, qWeekend, qWeekday, qHoliday, qClear, modeNo, modeOk]) el.disabled = ro;
      const exists = !!(S.entries[editingRowId()] && (S.editingKey !== 'me' || S.myRowId));
      delBtn.hidden = ro || !exists;
      delBtn.textContent = S.editingKey === 'me' ? '내 응답 삭제' : '이 사람 응답 삭제';
      renderWho();
    }
    function renderWho() {
      whoRow.hidden = !isOwner();
      if (whoRow.hidden) return;
      const sel = h('select', { id: 'ev-who', 'aria-label': '누구 일정을 입력하나요?' });
      sel.append(h('option', { value: 'me', text: `나 (${me.name})` }));
      Object.keys(S.entries).filter(id => S.entries[id].user_id == null && id !== 'local-me')
        .sort((a, b) => displayName(a).localeCompare(displayName(b), 'ko'))
        .forEach(id => sel.append(h('option', { value: id, text: displayName(id) + ' (대신 입력)' })));
      sel.value = S.editingKey;
      sel.onchange = () => switchTo(sel.value);
      whoRow.className = 'row who-row';
      whoRow.replaceChildren(
        h('span', { class: 'eyebrow', text: '입력 대상' }), sel,
        h('button', { class: 'btn small ghost', type: 'button', disabled: readOnly(), onclick: () => { proxyRow.hidden = false; proxyName.focus(); } }, '+ 대신 입력'));
    }
    const proxyName = h('input', { type: 'text', id: 'ev-proxy', maxlength: '30', placeholder: '링크로 못 들어오는 사람 이름', style: 'flex:1;min-width:160px' });
    function addProxy() {
      const n = proxyName.value.trim(); if (!n) { proxyName.focus(); return; }
      const id = window.EB.newId() || ('p' + Date.now());
      S.entries[id] = { id, user_id: null, display_name: n, rest: 'ok', days: {}, note: '' };
      proxyRow.hidden = true; proxyName.value = '';
      switchTo(id);
      S.draft.display_name = n; touch();
    }
    proxyRow.append(proxyName,
      h('button', { class: 'btn small primary', type: 'button', onclick: addProxy }, '추가'),
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => { proxyRow.hidden = true; proxyName.value = ''; } }, '취소'));
    proxyName.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addProxy(); } });

    function switchTo(key) {
      if (S.saveTimer) { clearTimeout(S.saveTimer); flush(S.editingKey); }
      S.editingKey = key;
      const src = S.entries[editingRowId()];
      S.draft = src ? { display_name: key === 'me' ? (src.display_name || '') : src.display_name, rest: src.rest || 'ok', days: clone(src.days || {}), note: src.note || '' } : blankDraft();
      S.brush = S.draft.rest === 'ok' ? 'no' : 'ok';
      renderAll();
    }

    // painting: mouse drag paints, touch taps
    let painting = false, paintValue = null;
    editCal.addEventListener('pointerdown', e => {
      if (e.button !== 0) return; // 우클릭은 메뉴
      const b = e.target.closest('.day[data-d]'); if (!b || readOnly()) return;
      const d = b.dataset.d;
      paintValue = S.draft.days[d] === S.brush ? null : S.brush;
      paint(d, paintValue);
      if (e.pointerType !== 'touch') { painting = true; e.preventDefault(); }
      renderEditor(); touch();
    });
    editCal.addEventListener('pointerover', e => {
      if (!painting) return;
      const b = e.target.closest('.day[data-d]'); if (!b) return;
      const d = b.dataset.d;
      if ((S.draft.days[d] || null) === paintValue) return;
      paint(d, paintValue); renderEditor(); touch();
    });
    const stopPaint = () => { painting = false; };
    window.addEventListener('pointerup', stopPaint);
    editCal.addEventListener('click', e => {
      if (e.detail !== 0) return; // 키보드(Enter/Space)만
      const b = e.target.closest('.day[data-d]'); if (!b || readOnly()) return;
      const d = b.dataset.d;
      paint(d, S.draft.days[d] === S.brush ? null : S.brush); renderEditor(); touch();
      const again = editCal.querySelector(`[data-d="${d}"]`); if (again) again.focus();
    });
    // 우클릭: 그 날을 원하는 상태로 바로 (칠하기 붓을 안 바꿔도 됨). 길게 누르기는 칠하기와 겹쳐서 안 씀
    ctxMenu(editCal, t => {
      const b = t.closest && t.closest('.day[data-d]'); if (!b) return [];
      const d = b.dataset.d, cur = statusOf(S.draft, d), ro = readOnly();
      const set = st => { paint(d, st === S.draft.rest ? null : st); renderEditor(); touch(); };
      const wk = D.dow(d) === 0 || D.dow(d) === 6;
      return [
        ...['ok', 'maybe', 'no'].map(k => ({ icon: { ok: '○', maybe: '△', no: '✕' }[k], label: `${D.short(d)} ${LABEL[k]}` + (cur === k ? ' (지금)' : ''), disabled: ro || cur === k, run: () => set(k) })),
        '-',
        { icon: 'undo', label: '이 날 표시 지우기', disabled: ro || !S.draft.days[d], run: () => set(S.draft.rest) },
        { icon: 'calendar', label: `이 주 ${wk ? '주말' : '평일'} 모두 ${LABEL[cur]}`, disabled: ro, run: () => {
          const base = D.parse(d), w = base.getDay();
          for (let k = 0; k < 7; k++) {
            const x = new Date(base); x.setDate(base.getDate() - w + k);
            const dd = `${x.getFullYear()}-${D.pad(x.getMonth() + 1)}-${D.pad(x.getDate())}`;
            const xw = k === 0 || k === 6;
            if (dateSet.has(dd) && xw === wk) paint(dd, cur === S.draft.rest ? null : cur);
          }
          renderEditor(); touch();
        } },
      ];
    }, { touch: false });
    // 결과 달력 우클릭/길게 누르기
    ctxMenu(heatCal, t => {
      const b = t.closest && t.closest('.day[data-d]'); if (!b) return [];
      const d = b.dataset.d, i = S.dates.indexOf(d); if (i < 0) return [];
      tip.hide();
      const L = Math.min((S.highlight && S.highlight.L) || S.nights + 1, S.dates.length - i);
      const r = evalRange(i, L, respondents());
      const isConf = S.ev.confirmed_start === r.s && S.ev.confirmed_end === r.e;
      return [
        { icon: 'calendar', label: `${D.short(d)}부터 ${lenLabel(L - 1)} 보기`, run: () => pickDay(d, L, true) },
        L > 1 ? { icon: '•', label: `${D.short(d)} 하루만 보기`, run: () => pickDay(d, 1, true) } : null,
        isOwner() ? '-' : null,
        isOwner() ? { icon: 'check', label: isConf ? '이미 확정된 기간이에요' : `${rText(r)}로 확정`, disabled: isConf, run: () => confirmRange(r.s, r.e) } : null,
        isOwner() && L > 1 ? { icon: 'check', label: `${D.short(d)} 하루로 확정`, run: () => confirmRange(d, d) } : null,
      ];
    });
    modeNo.onclick = () => setMode('ok');
    modeOk.onclick = () => setMode('no');
    const fillWhere = pred => { for (const d of S.dates) if (pred(d)) S.draft.days[d] = S.brush; renderEditor(); touch(); };
    qWeekend.onclick = () => fillWhere(d => D.dow(d) === 0 || D.dow(d) === 6);
    qWeekday.onclick = () => fillWhere(d => D.dow(d) > 0 && D.dow(d) < 6 && !D.HOLIDAYS[d]);
    qHoliday.onclick = () => fillWhere(d => !!D.HOLIDAYS[d]);
    qClear.onclick = () => { S.draft.days = {}; renderEditor(); touch(); };
    let typeTimer = null;
    const onText = () => { S.draft.display_name = nick.value; S.draft.note = note.value; clearTimeout(typeTimer); typeTimer = setTimeout(touch, 400); };
    nick.addEventListener('input', onText);
    note.addEventListener('input', onText);
    delBtn.onclick = async () => {
      const mine = S.editingKey === 'me';
      const who = mine ? '' : (S.draft.display_name || '이 사람');
      if (!await ask({ title: mine ? '내 응답을 지울까요?' : `${who} 응답을 지울까요?`, body: '표시한 날짜가 모두 사라져요.' })) return;
      clearTimeout(S.saveTimer); S.saveTimer = null;
      const id = editingRowId();
      try { await S.chain; await B.deleteResponse(id); setSave('삭제됨'); B.notify(code); }
      catch { setSave('삭제하지 못했어요', true); }
      delete S.entries[id];
      if (S.editingKey === 'me') { S.myRowId = null; S.dirty = false; S.draft = blankDraft(); renderAll(); }
      else switchTo('me');
    };

    // ── ranking
    function computeDay(d, ids) {
      const r = { ok: [], maybe: [], no: [] };
      for (const id of ids) r[statusOf(S.entries[id], d)].push(id);
      return r;
    }
    // i번째 날부터 L일 동안 각자 가장 안 좋은 상태로 묶음
    function evalRange(i, L, ids) {
      const r = { i, s: S.dates[i], e: S.dates[i + L - 1], L, ok: [], maybe: [], no: [], blocked: false };
      for (const id of ids) {
        let worst = 'ok';
        for (let k = i; k < i + L; k++) { const st = statusOf(S.entries[id], S.dates[k]); if (RANK[st] > RANK[worst]) worst = st; }
        r[worst].push(id);
        if (worst === 'no' && S.required.has(id)) r.blocked = true;
      }
      return r;
    }
    function rank(ids) {
      const L = S.nights + 1, out = [];
      for (let i = 0; i + L <= S.dates.length; i++) {
        if (!S.startDows.has(D.dow(S.dates[i]))) continue;
        out.push(evalRange(i, L, ids));
      }
      out.sort((a, b) => (a.blocked - b.blocked) || (a.no.length - b.no.length) || (a.maybe.length - b.maybe.length) || (a.i - b.i));
      return out;
    }
    const names = ids => ids.map(displayName).join(', ');
    const rLabel = r => r.L === 1 ? D.short(r.s) : `${D.short(r.s)} ~ ${D.short(r.e)}`;
    const rText = r => rLabel(r) + (r.L > 1 ? ` · ${lenLabel(r.L - 1)}` : '');
    async function confirmRange(s, e, btn) {
      if (btn) btn.disabled = true;
      try {
        S.ev = await B.updateEvent(S.ev.id, { confirmed_start: s, confirmed_end: e });
        askModeSoon(S.ev.id, s);
        B.notify(code); host.onChanged && host.onChanged(S.ev, 'plan');
      } catch (ex) {
        if (btn) { btn.disabled = false; btn.textContent = '확정하지 못했어요'; } else toast('확정하지 못했어요');
      }
    }
    // 달력에서 날짜를 누르면 그날부터 기간을 고름. 같은 날을 다시 누르면 해제
    function pickDay(d, L, keep) {
      const i = S.dates.indexOf(d); if (i < 0) return;
      if (!keep && L == null && S.selected === d) { S.selected = null; S.highlight = null; }
      else {
        const want = L || (S.highlight && S.highlight.L) || S.nights + 1;
        S.selected = d; S.highlight = { i, L: Math.max(1, Math.min(want, S.dates.length - i)) };
      }
      renderResults();
    }
    function rangeBox(ids) {
      const hl = S.highlight, r = evalRange(hl.i, hl.L, ids);
      const maxL = S.dates.length - hl.i;
      const isConf = S.ev.confirmed_start === r.s && S.ev.confirmed_end === r.e;
      const setL = L => { S.highlight = { i: hl.i, L }; renderResults(); };
      const total = ids.length;
      const pill = !total ? null : !r.no.length && !r.maybe.length ? allPill(total)
        : h('span', { class: 'pill ' + (r.blocked ? 'bad' : 'part') }, `${r.ok.length}/${total}명 가능`, r.maybe.length ? h('small', { text: ` · 애매 ${r.maybe.length}` }) : null);
      const chips = total ? ['ok', 'maybe', 'no'].filter(k => r[k].length).map(k =>
        h('div', { class: 'who' }, h('span', { class: 'eyebrow', style: 'align-self:center;min-width:34px', text: LABEL[k] }),
          r[k].map(id => h('span', { class: 'chip ' + k, title: S.entries[id].note || '', text: displayName(id) + (S.entries[id].note ? ' (메모)' : '') }))))
        : [h('p', { class: 'hint', text: '아직 표시한 사람이 없어서 누가 되는지는 몰라요.' })];
      const action = isOwner()
        ? h('button', { type: 'button', class: 'btn small ' + (isConf ? '' : 'primary'), disabled: isConf,
            onclick: e => confirmRange(r.s, r.e, e.currentTarget) }, isConf ? '확정된 날짜' : '이 기간으로 확정')
        : isConf ? h('span', { class: 'badge host', text: '확정' }) : h('span', { class: 'hint', text: '확정은 방장이 할 수 있어요' });
      return h('div', { class: 'pick-range' },
        h('div', { class: 'pick-top' },
          h('div', { style: 'display:grid;gap:2px' }, h('span', { class: 'eyebrow', text: '고른 기간' }),
            h('div', { class: 'pick-when' }, rLabel(r), h('span', { class: 'len', text: ' · ' + lenLabel(hl.L - 1) }))),
          pill),
        h('div', { class: 'row pick-ctl' },
          h('span', { class: 'row', style: 'gap:6px' },
            h('button', { type: 'button', class: 'btn small ghost', disabled: hl.L <= 1, 'aria-label': '하루 줄이기', onclick: () => setL(hl.L - 1) }, '− 하루'),
            h('button', { type: 'button', class: 'btn small ghost', disabled: hl.L >= maxL, 'aria-label': '하루 늘리기', onclick: () => setL(hl.L + 1) }, '+ 하루'),
            h('button', { type: 'button', class: 'btn small ghost', onclick: () => { S.selected = null; S.highlight = null; renderResults(); } }, '선택 해제')),
          action),
        ...chips);
    }

    function renderResults() {
      const ids = respondents();
      respCount.textContent = `응답 ${ids.length}명`;
      resExtra.hidden = !ids.length && !isOwner(); mxPanel.hidden = !ids.length;
      copyRow.hidden = !ids.length;
      heatHint.textContent = isOwner() ? '날짜를 누르면 그날부터 기간을 골라 확정할 수 있어요' : '날짜를 누르면 누가 되는지 보여요';
      const dowTxt = S.startDows.size === 7 ? '아무 요일 출발' : [5, 6, 0, 1, 2, 3, 4].filter(i => S.startDows.has(i)).map(i => D.DOW[i]).join('·') + ' 출발';
      condSum.textContent = `· ${lenLabel(S.nights)} · ${dowTxt}`;
      renderBar(ids, ids.length ? rank(ids)[0] : null);
      lenSeg.replaceChildren(...lenPicker(S.nights, S.dates.length, i => { S.nights = i; store.set('eb-n-' + code, i); S.highlight = null; renderResults(); }));
      dowSel.replaceChildren(...[5, 6, 0, 1, 2, 3, 4].map(i => h('button', {
        type: 'button', text: D.DOW[i], 'aria-pressed': String(S.startDows.has(i)), title: D.DOW[i] + '요일 시작',
        onclick: () => {
          S.startDows.has(i) ? S.startDows.delete(i) : S.startDows.add(i);
          if (!S.startDows.size) S.startDows.add(i);
          store.set('eb-dows-' + code, [...S.startDows]); S.highlight = null; renderResults();
        }
      })));

      recBox.replaceChildren();
      if (!ids.length) {
        recBox.append(h('div', { class: 'empty' }, '일정을 표시하면 추천 날짜가 나와요.'));
      } else {
        const recs = rank(ids).slice(0, 6);
        if (!recs.length) recBox.append(h('div', { class: 'empty', text: '고른 시작 요일로 가능한 날짜가 없어요.' }));
        const ul = h('ul', { class: 'recs' });
        recs.forEach((r, n) => {
          const total = ids.length;
          const pill = !r.no.length && !r.maybe.length ? allPill(total)
            : h('span', { class: 'pill ' + (r.blocked ? 'bad' : 'part') }, `${r.ok.length}/${total}명 가능`, r.maybe.length ? h('small', { text: ` · 애매 ${r.maybe.length}` }) : null);
          const why = h('div', { class: 'why' });
          if (r.blocked) why.append(h('b', { text: '필수 인원 불가 · ' }));
          if (r.no.length) why.append('불가: ', h('b', { text: names(r.no) }));
          if (r.no.length && r.maybe.length) why.append(' · ');
          if (r.maybe.length) why.append('애매: ', h('b', { text: names(r.maybe) }));
          
          const on = S.highlight && S.highlight.i === r.i && S.highlight.L === r.L;
          const isConf = S.ev.confirmed_start === r.s && S.ev.confirmed_end === r.e;
          ul.append(h('li', { class: 'rec-li' }, h('button', {
            type: 'button', class: 'rec' + (n === 0 ? ' top' : ''), 'aria-pressed': String(!!on),
            onclick: () => { S.highlight = on ? null : { i: r.i, L: r.L }; S.selected = on ? null : r.s; renderResults(); }
          }, h('span', { class: 'rk', text: n + 1 }),
            h('div', {}, h('div', { class: 'when' }, rLabel(r), r.L > 1 ? h('span', { class: 'len' }, h('i', { text: ' · ' }), lenLabel(S.nights)) : null), why), pill),
            isOwner() ? h('button', {
              type: 'button', class: 'btn small', disabled: isConf, 'aria-label': `${rText(r)} 확정`,
              onclick: e => confirmRange(r.s, r.e, e.currentTarget)
            }, isConf ? '확정됨' : '확정') : (isConf ? h('span', { class: 'badge host', text: '확정' }) : null)));
          ctxMenu(ul.lastChild, () => [
            isOwner() ? { icon: 'check', label: isConf ? '이미 확정된 날짜예요' : '이 날짜로 확정', disabled: isConf, run: () => confirmRange(r.s, r.e) } : null,
            { icon: 'calendar', label: '달력에서 보기', run: () => { S.highlight = { i: r.i, L: r.L }; S.selected = r.s; renderResults(); heatCal.scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
            { icon: 'copy', label: '이 후보 복사', run: () => copyQuiet(`[${S.ev.title}] ${rText(r)} — ` + ((!r.no.length && !r.maybe.length) ? allText(ids.length) : `가능 ${r.ok.length}/${total}명`)) },
          ]);
        });
        recBox.append(ul);
      }

      const hiSet = new Set();
      if (S.highlight) for (let k = S.highlight.i; k < S.highlight.i + S.highlight.L; k++) hiSet.add(S.dates[k]);
      monthGrids(heatCal, (d, day) => {
        const r = computeDay(d, ids), n = ids.length || 1;
        const ratio = ids.length ? r.ok.length / n : 0;
        const blocked = r.no.some(id => S.required.has(id));
        const full = ids.length > 0 && r.ok.length === ids.length;
        const title = `${D.long(d)} (${D.DOW[D.dow(d)]})${D.HOLIDAYS[d] ? ' · ' + D.HOLIDAYS[d] : ''}`;
        const cell = h('button', {
          type: 'button', class: `day${dowCls(d)}${hiSet.has(d) ? ' inrange' : ''}${S.selected === d ? ' sel' : ''}${full ? ' full' : ''}`, 'data-d': d,
          'aria-label': `${D.long(d)}: 가능 ${r.ok.length}명, 애매 ${r.maybe.length}명, 불가 ${r.no.length}명`,
          onclick: () => { tip.hide(); pickDay(d); }
        }, h('span', { class: 'num', text: day }),
          D.HOLIDAYS[d] ? h('span', { class: 'holn', text: D.HOLIDAYS[d] }) : null,
          ids.length ? h('span', { class: 'cnt' }, h('b', { text: r.ok.length }), h('small', { text: `/${ids.length}` })) : null,
          r.maybe.length ? h('span', { class: 'mb', text: `애매 ${r.maybe.length}` }) : null);
        if (ids.length) cell.style.background = ratio >= 1 ? 'var(--ok-fill)' : `color-mix(in oklab, var(--ok) ${Math.round(ratio ** 2 * 24)}%, var(--surface))`;
        if (blocked && ids.length) cell.style.backgroundImage = 'repeating-linear-gradient(135deg,transparent 0 6px,color-mix(in oklab,var(--no) 22%,transparent) 6px 8px)';
        tip.bind(cell, () => tipContent(title, ids.length, [
          { k: 'ok', label: '가능', names: r.ok.map(displayName) },
          { k: 'maybe', label: '애매', names: r.maybe.map(displayName) },
          { k: 'no', label: '불가', names: r.no.map(displayName) },
        ], allText(ids.length)));
        return cell;
      });

      if (S.selected && S.highlight && dateSet.has(S.selected) && S.dates[S.highlight.i] === S.selected && (ids.length || isOwner())) {
        dayDetail.hidden = false;
        dayDetail.replaceChildren(rangeBox(ids));
      } else dayDetail.hidden = true;

      renderMatrix(ids);
    }

    function renderMatrix(ids) {
      if (!ids.length) { mxBox.replaceChildren(h('div', { class: 'empty', text: '아직 응답이 없어요.' })); return; }
      const head = h('tr', {}, h('th', { class: 'namecell' }, h('span', { class: 'eyebrow', text: '필수 · 이름' })));
      S.dates.forEach((d, i) => {
        const dt = D.parse(d), w = dt.getDay();
        const mStart = i === 0 || dt.getDate() === 1;
        head.append(h('th', { class: (w === 0 ? 'sun' : w === 6 ? 'sat' : '') + (D.HOLIDAYS[d] ? ' hol' : '') + (mStart && i > 0 ? ' mstart' : ''), title: D.long(d) + (D.HOLIDAYS[d] ? ' ' + D.HOLIDAYS[d] : '') },
          mStart ? `${dt.getMonth() + 1}/${dt.getDate()}` : String(dt.getDate()), h('small', { text: D.DOW[w] })));
      });
      const body = h('tbody');
      for (const id of ids) {
        const e = S.entries[id];
        const cb = h('input', { type: 'checkbox', class: 'req', id: 'req-' + id });
        cb.checked = S.required.has(id);
        cb.addEventListener('change', () => {
          cb.checked ? S.required.add(id) : S.required.delete(id);
          store.set('eb-req-' + code, [...S.required]); renderResults();
        });
        const tr = h('tr', {}, h('td', { class: 'namecell' },
          h('label', { for: 'req-' + id }, cb, h('span', { text: displayName(id) + (isMine(id) ? ' (나)' : '') + (e.user_id == null ? ' *' : '') })),
          e.note ? h('span', { class: 'note', title: e.note, text: e.note }) : null));
        ctxMenu(tr, () => [
          { icon: S.required.has(id) ? 'square' : 'check', label: S.required.has(id) ? '필수 인원에서 빼기' : '필수 인원으로 체크', run: () => { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change')); } },
          isOwner() && e.user_id == null && !readOnly() ? { icon: 'edit', label: `${displayName(id)} 일정 대신 고치기`, run: () => { switchTo(id); editCal.scrollIntoView({ behavior: 'smooth', block: 'center' }); } } : null,
          isMine(id) && !readOnly() ? { icon: 'edit', label: '내 일정 고치기', run: () => { if (S.editingKey !== 'me') switchTo('me'); editCal.scrollIntoView({ behavior: 'smooth', block: 'center' }); } } : null,
          e.note ? { icon: 'copy', label: '메모 복사', run: () => copyQuiet(e.note) } : null,
        ]);
        for (const d of S.dates) {
          const st = statusOf(e, d);
          tr.append(h('td', { class: `c ${st}${D.dow(d) === 0 ? ' wk' : ''}`, title: `${displayName(id)} · ${D.short(d)} ${LABEL[st]}`, text: GLYPH[st] }));
        }
        body.append(tr);
      }
      const foot = h('tr', {}, h('td', { class: 'namecell' }, h('span', { class: 'eyebrow', text: '가능 인원' })));
      const counts = S.dates.map(d => computeDay(d, ids).ok.length);
      const max = Math.max(...counts);
      counts.forEach(c => foot.append(h('td', { class: c === max && max > 0 ? 'best' : '', title: `${ids.length}명 중 ${c}명 가능`, text: c })));
      mxBox.replaceChildren(
        h('div', { class: 'matrix-wrap' }, h('table', { class: 'mx' }, h('thead', {}, head), body, h('tfoot', {}, foot))),
        h('p', { class: 'hint', style: 'margin-top:8px', text: '* 표시는 방장이 대신 입력한 사람이에요. 필수 체크는 내 화면에만 적용돼요.' }));
    }

    copyBtn.onclick = () => {
      const ids = respondents(); if (!ids.length) return;
      const lines = [`[${S.ev.title}] 후보 날짜 · ${lenLabel(S.nights)} · 응답 ${ids.length}명`];
      rank(ids).slice(0, 5).forEach((r, i) => {
        let t = `${i + 1}) ${rLabel(r)} — ` + ((!r.no.length && !r.maybe.length) ? allText(ids.length) : `가능 ${r.ok.length}명`);
        if (r.no.length) t += ` / 불가: ${names(r.no)}`;
        if (r.maybe.length) t += ` / 애매: ${names(r.maybe)}`;
        lines.push(t);
      });
      lines.push('', '아직이면 여기서 표시해 줘: ' + shareUrl(code));
      copyText(lines.join('\n'), copyBtn, copyFallback);
    };

    let raf = 0;
    function scheduleResults() { if (raf) return; raf = setTimeout(() => { raf = 0; if (S.alive) renderResults(); }, 16); }
    function renderAll() { renderHead(); renderEditor(); renderResults(); }

    // ── data
    function ingest(rows) {
      const next = {};
      let mine = null;
      for (const r of rows) { next[r.id] = r; if (r.user_id === me.id) mine = r; }
      S.myRowId = mine ? mine.id : null;
      if (S.dirty) {
        const id = editingRowId();
        if (S.entries[id]) next[id] = S.entries[id];
      }
      S.entries = next;
      if (!S.dirty) {
        if (S.editingKey !== 'me' && !S.entries[S.editingKey]) S.editingKey = 'me';
        const src = S.entries[editingRowId()];
        S.draft = src ? { display_name: src.display_name || '', rest: src.rest || 'ok', days: clone(src.days || {}), note: src.note || '' } : blankDraft();
        if (S.editingKey === 'me' && src && src.display_name === me.name) S.draft.display_name = '';
      }
    }
    let reloading = false;
    async function reload() {
      if (reloading || !S.alive) return;
      reloading = true;
      try {
        const [evNow, rows] = await Promise.all([B.getEvent(code), B.listResponses(code)]);
        if (!S.alive) return;
        if (!evNow) { route(); return; }
        S.ev = evNow;
        ingest(rows || []);
        renderAll();
      } catch (e) { /* 다음 갱신 때 다시 시도 */ }
      finally { reloading = false; }
    }

    try { ingest(await B.listResponses(code)); }
    catch (e) { S.draft = blankDraft(); }
    if (stale()) { S.alive = false; window.removeEventListener('pointerup', stopPaint); return; }
    S.brush = S.draft.rest === 'ok' ? 'no' : 'ok';
    renderAll();
    const unsub = B.subscribe(code, () => { if (!S.dirty) reload(); });
    addCleanup(() => {
      S.alive = false; unsub(); window.removeEventListener('pointerup', stopPaint);
      if (S.saveTimer) { clearTimeout(S.saveTimer); flush(S.editingKey); }
    });
  }

  // ───────── legal (초안) ─────────
  function viewLegal(kind) {
    const doc = (window.EB_LEGAL || {})[kind];
    if (!doc) { setPage(h('div', { class: 'empty', text: '문서를 불러오지 못했어요. 새로고침해 주세요.' })); return; }
    const block = b => {
      if (typeof b === 'string') return h('p', { text: b });
      if (b.ol) return h('ol', {}, b.ol.map(t => h('li', { text: t })));
      if (b.ul) return h('ul', {}, b.ul.map(t => h('li', { text: t })));
      if (b.table) return h('div', { class: 'legal-table' }, h('table', {},
        h('thead', {}, h('tr', {}, b.table.head.map(t => h('th', { text: t })))),
        h('tbody', {}, b.table.rows.map(r => h('tr', {}, r.map(c => h('td', { text: c })))))));
      return null;
    };
    const other = kind === 'terms' ? ['privacy', '개인정보 처리방침'] : ['terms', '이용약관'];
    setPage(h('article', { class: 'panel legal' },
      h('div', {}, h('div', { class: 'eyebrow', text: `시행일 ${doc.effective}` }), h('h1', { text: doc.title })),
      h('p', { class: 'sub', text: doc.intro }),
      h('nav', { class: 'legal-toc', 'aria-label': '목차' },
        doc.sections.map((s, i) => h('a', { href: `#/${kind}`, onclick: e => { e.preventDefault(); document.getElementById('sec-' + i)?.scrollIntoView({ behavior: 'smooth' }); } }, s.h))),
      doc.sections.map((s, i) => h('section', { id: 'sec-' + i, class: 'legal-sec' }, h('h2', { text: s.h }), s.body.map(block))),
      h('p', { class: 'hint' }, h('a', { href: '#/' + other[0] }, other[1] + ' 보기'))));
  }

  // 다른 화면 파일(trip.js)에서 쓰는 공용 도구
  window.EBUI = {
    h, store, clone, go, copyText, setPage, shareUrl, D, B, LEN_LABEL, lenLabel, addCleanup, ask, ctxMenu, toast, copyQuiet, switchAccount, modeAskKey, askModeSoon, memberChips,
    skeleton, glide, setHue, hueOf, setPeople, avatar, recallTrip, keepTrip, forgetTrip, tripEpoch: () => tripMemo.epoch, EASE, calm,
    ic, me: () => me, navToken: () => navToken, datePoll: viewEvent, route, tip, tipContent,
  };

  // ───────── router ─────────
  function route() {
    navToken++;
    cleanups.splice(0).forEach(f => { try { f(); } catch {} });
    const path = (location.hash.replace(/^#/, '') || '/').split('?')[0];
    const parts = path.split('/').filter(Boolean);
    const [p0, p1, p2] = parts;
    if (p0 !== 'e') { setHue(null); setPeople([]); }
    if (!p0) return me ? (me.agreed ? viewDashboard() : viewConsent()) : viewLanding();
    if (p0 === 'login') return viewLogin();
    if (p0 === 'signup') return viewSignup();
    if (p0 === 'forgot') return viewForgot();
    if (p0 === 'reset') return viewReset();
    if (p0 === 'terms' || p0 === 'privacy') return viewLegal(p0);
    // 구글·카카오로 처음 들어온 사람(또는 동의 기록이 없는 예전 회원)은 동의부터
    if (me && !me.agreed && p0 !== 'reset') return viewConsent();
    if (p0 === 'about') return viewLanding();
    if (p0 === 'new') return requireAuth() && viewNew();
    if (p0 === 'e' && p1) return requireAuth() && window.EBTrip.view(p1.toLowerCase().replace(/[^a-z0-9]/g, ''), p2 || '');
    if (p0 === 'account') return requireAuth() && viewAccount();
    go('#/');
  }

  // ───────── boot ─────────
  (async () => {
    const bar = document.getElementById('demoBar');
    bar.hidden = B.mode === 'supabase';
    if (B.mode === 'offline') { bar.textContent = B.loadError; bar.style.background = 'var(--no-soft)'; }
    try { me = await B.init(); } catch { me = null; }
    renderNav();
    B.onAuthChange((event, user) => {
      const was = me && me.id;
      me = user; renderNav();
      if (localAuth) return;
      if (event === 'PASSWORD_RECOVERY') { store.del(window.EB.RETURN_KEY); go('#/reset'); return; }
      if ((user && user.id) !== was && event !== 'TOKEN_REFRESHED' && event !== 'INITIAL_SESSION') {
        if (event === 'SIGNED_IN' && store.raw(window.EB.RETURN_KEY)) afterLogin(); else route();
      }
    });
    window.addEventListener('hashchange', route);
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
    const linkError = B.urlError && B.urlError();
    if (linkError) {
      bar.hidden = false; bar.textContent = linkError; bar.style.background = 'var(--no-soft)';
      setTimeout(() => { bar.hidden = B.mode === 'supabase'; }, 12000);
    }
    if (me && B.wasRecovery && B.wasRecovery()) { store.del(window.EB.RETURN_KEY); go('#/reset'); }
    else if (me && store.raw(window.EB.RETURN_KEY)) afterLogin(); else route();
  })();
})();
