// 얘들아 이제는 진짜 정해야해 — 여행 화면 (초대 참여, 날짜, 어디로, 일정표, 준비물, 정산, 다이어리, 멤버)
(function () {
  const TABS = [
    ['home', '한눈에'], ['dates', '날짜'], ['where', '어디로'], ['plan', '일정표'], ['check', '준비물'], ['money', '정산'], ['diary', '다이어리'], ['people', '멤버·설정'],
  ];
  const CATS = { move: '이동', food: '식사', sight: '관광', stay: '숙소', activity: '활동', shop: '쇼핑', etc: '기타' };
  const MOODS = { best: '최고', good: '좋음', soso: '보통', tired: '피곤' };
  const enc = encodeURIComponent;
  const won = n => (Number(n) || 0).toLocaleString('ko-KR') + '원';
  const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : '');
  const MAPS = {
    kakao: { label: '카카오맵', url: q => `https://map.kakao.com/link/search/${enc(q)}` },
    naver: { label: '네이버 지도', url: q => `https://map.naver.com/p/search/${enc(q)}` },
    google: { label: '구글 지도', url: q => `https://www.google.com/maps/search/?api=1&query=${enc(q)}` },
  };
  const routeUrl = places => `https://www.google.com/maps/dir/${places.map(enc).join('/')}`;
  const dec = s => { try { return decodeURIComponent(s); } catch { return s; } };
  // 지도 앱에서 복사한 공유 링크를 알아봄 → 어느 지도인지 + (주소에 들어 있으면) 장소 이름·좌표
  function mapLinkInfo(u) {
    let url; try { url = new URL(u); } catch { return null; }
    const host = url.hostname.replace(/^(www|m)\./, '');
    const path = dec(url.pathname), qp = k => (url.searchParams.get(k) || '').trim();
    const ll = (path.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || []).slice(1, 3).join(',');
    if (/(^|\.)naver\.(me|com)$/.test(host) && (host === 'naver.me' || /map|place/.test(host))) {
      const name = (path.match(/\/(?:p\/)?search\/([^/]+)/) || [])[1] || qp('query');
      return { kind: 'naver', name, ll: '' };
    }
    if (host === 'kko.to' || /(^|\.)map\.kakao\.com$/.test(host)) {
      const m = path.match(/\/link\/(?:map|to)\/([^/,]+)(?:,(-?\d+\.?\d*),(-?\d+\.?\d*))?/);
      const name = (m && m[1] && !/^\d+$/.test(m[1]) ? m[1] : '') || (path.match(/\/link\/search\/([^/]+)/) || [])[1] || qp('q');
      return { kind: 'kakao', name, ll: m && m[2] ? `${m[2]},${m[3]}` : '' };
    }
    if (host === 'maps.app.goo.gl' || (host === 'goo.gl' && path.startsWith('/maps')) || host === 'maps.google.com' || /^google\.[a-z.]+$/.test(host) && path.startsWith('/maps')) {
      const name = ((path.match(/\/maps\/(?:place|search)\/([^/@]+)/) || [])[1] || qp('q') || qp('query')).replace(/\+/g, ' ');
      return { kind: 'google', name: /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(name) ? '' : name, ll };
    }
    return null;
  }
  // 일정 하나를 지도에 띄울 검색어 (지도 링크 속 장소 이름 → 적어 둔 장소 → 링크 속 좌표)
  function mapTarget(x) {
    const info = x.link ? mapLinkInfo(x.link) : null;
    const q = (info && info.name) || (x.place || '').trim() || (info && (info.ll || x.title)) || '';
    if (!q) return null;
    // 링크에 좌표가 있으면 그 자리에 정확히 핀을 꽂음 (이름은 핀 이름표로)
    const label = (q === (info && info.ll) ? x.title : q).replace(/[()]/g, ' ');
    return { q, info, embed: info && info.ll ? `${info.ll}(${label})` : q };
  }
  const embedUrl = q => `https://www.google.com/maps?q=${enc(q)}&hl=ko&z=16&output=embed`;
  const mapBtns = q => Object.entries(MAPS).map(([k, m]) =>
    window.EBUI.h('a', { href: m.url(q), target: '_blank', rel: 'noopener noreferrer', class: `maplink mk-${k}`, title: `${m.label}에서 열기` }, window.EBUI.h('i'), m.label));

  // 링크가 어느 사이트인지 (여기어때, 에어비앤비 같은 이름)
  function siteLabel(u) {
    const info = mapLinkInfo(u); if (info) return MAPS[info.kind].label;
    let host = ''; try { host = new URL(u).hostname.replace(/^(www|m)\./, ''); } catch { return '링크'; }
    const known = [[/blog\.naver/, '네이버 블로그'], [/tistory/, '티스토리'], [/brunch/, '브런치'], [/instagram/, '인스타그램'], [/youtu\.?be/, '유튜브'],
      [/airbnb/, '에어비앤비'], [/yanolja/, '야놀자'], [/yeogi|goodchoice/, '여기어때'], [/booking\.com/, '부킹닷컴'], [/agoda/, '아고다'],
      [/trip\.com/, '트립닷컴'], [/hotels\.com/, '호텔스닷컴'], [/tripadvisor/, '트립어드바이저'], [/myrealtrip/, '마이리얼트립'], [/naver/, '네이버']];
    const k = known.find(([re]) => re.test(host));
    return k ? k[1] : host;
  }

  // 사진: 긴 변 1600px JPEG 로 다시 그려서 올림 (용량 절약 + 위치 정보 등 사진 속 메타데이터 제거)
  async function shrinkPhoto(file) {
    if (!/^image\//.test(file.type || '')) throw new Error('사진 파일만 올릴 수 있어요.');
    if (file.size > 25 * 1024 * 1024) throw new Error('25MB보다 큰 사진은 올릴 수 없어요.');
    let src, w, hh;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); w = src.width; hh = src.height; }
    catch {
      src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('이 사진 형식은 열 수 없어요. JPG나 PNG로 올려 주세요.')); im.src = URL.createObjectURL(file); });
      w = src.naturalWidth; hh = src.naturalHeight;
    }
    const k = Math.min(1, 1600 / Math.max(w, hh));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(hh * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
    if (!blob) throw new Error('사진을 처리하지 못했어요.');
    return blob;
  }

  async function view(code, sub) {
    const U = window.EBUI;
    const { h, B, D, setPage, go, copyText, shareUrl, addCleanup, ask, ctxMenu } = U;
    const me = U.me();
    const token = U.navToken();
    const stale = () => token !== U.navToken();
    const justCreated = sub === 'new';
    setPage(h('div', { class: 'empty', text: '여행을 불러오는 중…' }));

    let pv;
    try { pv = await B.previewEvent(code); }
    catch (e) { if (!stale()) setPage(h('div', { class: 'banner err', text: '여행을 불러오지 못했어요. 잠시 후 새로고침해 주세요.' })); return; }
    if (stale()) return;
    if (!pv) {
      setPage(h('div', { class: 'panel', style: 'max-width:520px;margin:0 auto' },
        h('h1', { text: '여행을 찾을 수 없어요' }),
        h('p', { class: 'sub', text: '링크가 바뀌었거나 여행이 삭제됐어요. 방장한테 새 링크를 받아 주세요.' }),
        h('a', { class: 'btn', href: '#/' }, '내 여행으로')));
      return;
    }
    if (!pv.is_member) return joinPage(pv);

    let ev, members;
    try { [ev, members] = await Promise.all([B.getEvent(code), B.listMembers(pv.id)]); }
    catch (e) { if (!stale()) setPage(h('div', { class: 'banner err', text: '여행을 불러오지 못했어요. 잠시 후 새로고침해 주세요.' })); return; }
    if (stale()) return;
    if (!ev) { go('#/'); return; }

    const isOwner = ev.owner_id === me.id;
    // 여행지: 서버 업데이트(008) 전이면 dest_mode 칸이 없어서 기능 전체를 숨김
    const destOn = 'dest_mode' in ev;
    const askDest = destOn && ev.dest_mode === 'ask'; // "팀원들한테 추천 받고 싶어요"를 고른 여행만 어디로 탭이 보임
    const coverOn = 'cover_photos' in ev; // 첫 화면 숙소 사진 (서버 업데이트 010 전이면 숨김)
    const TABS_V = TABS.filter(([k]) => k !== 'where' || askDest);
    const tabKeys = TABS_V.map(t => t[0]);
    const defTab = 'home';
    const tab = tabKeys.includes(sub) ? sub : defTab;
    const memberName = uid => { const m = members.find(x => x.user_id === uid); return m ? m.display_name : '나간 멤버'; };
    const days = D.tripDays(ev);
    const dayDate = i => (ev.confirmed_start ? D.addDays(ev.confirmed_start, i) : null);
    const dayLabel = i => `${i + 1}일차` + (dayDate(i) ? ' · ' + D.short(dayDate(i)) : '');
    const notify = () => B.notify(code);

    const MODES = {
      owner: { name: '나빼고 다 P예요', tag: '방장이 다 짜요', desc: '방장이 일정을 다 짜고, 멤버는 댓글로 의견만 내요.' },
      together: { name: '다같이 정해요', tag: '후보 올리고 투표', desc: '방장이 지역별 뼈대를 잡고, 세부 일정은 다 같이 후보로 올려 투표해요.' },
      zones: { name: '구역을 나눠요', tag: '구역별 담당', desc: '방장이 구역을 나눠 담당을 정하면, 각자 맡은 구역을 짜 와요.' },
      free: { name: '자유롭게 정해요', tag: '누구나 편집', desc: '뼈대부터 세부 일정까지 누구나 짤 수 있어요.' },
    };
    const MODE_SET_KEY = 'eb-mode-set-' + ev.id; // 방장이 계획 방식을 한 번 골랐는지 (이 기기)
    // 날짜를 막 확정한 그 탭에서만 계획 방식을 한 번 물어봄 (U.askModeSoon 이 남긴 표시).
    // 링크로 들어올 때는 표시가 없으니 묻지 않음 — 카카오톡 안 브라우저처럼 저장소가 비는 곳에서도 반복되지 않음
    const markModeSet = () => { try { localStorage.setItem(MODE_SET_KEY, '1'); } catch {} try { sessionStorage.removeItem(U.modeAskKey(ev.id)); } catch {} };
    const needRecheck = () => { if (!isOwner || !ev.confirmed_start) return false; try { return sessionStorage.getItem(U.modeAskKey(ev.id)) === ev.confirmed_start; } catch { return false; } };
    // 기본값(free)이 아니면 이미 고른 것
    const modeSet = () => { if (ev.plan_mode && ev.plan_mode !== 'free') return true; try { return !!localStorage.getItem(MODE_SET_KEY); } catch { return true; } };
    function modeCards(cur, onPick) {
      return h('div', { class: 'mode-pick plan-mode-pick', role: 'radiogroup', 'aria-label': '계획 방식' },
        Object.entries(MODES).map(([k, m], n) => h('button', {
          type: 'button', role: 'radio', class: 'mode-card plan-mode-card', 'aria-checked': String(k === cur), onclick: () => onPick(k)
        }, h('b', {}, h('span', { class: 'pm-no', text: String(n + 1) }), m.name), h('span', { text: m.desc }))));
    }
    // ② 계획 방식을 고르면 이어서 "여행지 정했는지"를 물음 (방장, 이 탭). 화면이 새로 그려져도 이어지도록 표시를 남김
    const DEST_KEY = 'eb-dest-ask-' + ev.id;
    const askDestNext = () => { if (destOn) try { sessionStorage.setItem(DEST_KEY, '1'); } catch {} };
    const destPending = () => { if (!destOn || !isOwner) return false; try { return sessionStorage.getItem(DEST_KEY) === '1'; } catch { return false; } };
    const destDone = () => { try { sessionStorage.removeItem(DEST_KEY); } catch {} };
    const DEST_OPTS = {
      set: { name: '어디로 갈지 정했어요', desc: '여행지를 적어 두면 모두의 화면 맨 위에 보여요.' },
      ask: { name: '아직 어디로 갈지 안 정했어요', desc: '팀원들한테 추천 받고 싶어요. 각자 가고 싶은 곳을 링크와 함께 올리고 👍로 골라요.' },
    };
    // onDone(kind) 는 저장이 끝난 뒤 불림 ('set' | 'ask')
    function destStep(onDone) {
      const msg = h('p', { class: 'hint', role: 'status' });
      const nameIn = h('input', { type: 'text', maxlength: '40', placeholder: '예: 강릉, 제주 동쪽, 오사카', 'aria-label': '여행지' });
      nameIn.value = ev.dest_mode === 'set' ? (ev.destination || '') : '';
      const saveBtn = h('button', { class: 'btn primary small', type: 'submit' }, '저장');
      const form = h('form', { class: 'dest-in', hidden: ev.dest_mode !== 'set' }, nameIn, saveBtn);
      const cards = h('div', { class: 'mode-pick dest-pick', role: 'radiogroup', 'aria-label': '여행지' });
      const paint = cur => cards.replaceChildren(...Object.entries(DEST_OPTS).map(([k, o]) => h('button', {
        type: 'button', role: 'radio', class: 'mode-card', 'aria-checked': String(k === cur), onclick: () => pick(k)
      }, h('b', { text: o.name }), h('span', { text: o.desc }))));
      async function save(patch, kind) {
        msg.textContent = '';
        try { Object.assign(ev, await B.updateEvent(ev.id, patch)); onDone(kind); notify(); }
        catch (e) { msg.textContent = '저장하지 못했어요: ' + ((e && e.message) || ''); }
      }
      function pick(k) {
        paint(k);
        if (k === 'set') { form.hidden = false; nameIn.focus(); return; }
        form.hidden = true;
        save({ dest_mode: 'ask', destination: ev.dest_mode === 'ask' ? (ev.destination || '') : '' }, 'ask');
      }
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const n = nameIn.value.trim();
        if (!n) { msg.textContent = '어디로 가는지 적어 주세요.'; nameIn.focus(); return; }
        saveBtn.disabled = true; await save({ dest_mode: 'set', destination: n }, 'set'); saveBtn.disabled = false;
      });
      paint(ev.dest_mode);
      return h('div', { class: 'dest-step' }, cards, form, msg);
    }
    function destAsk() {
      let done = false;
      const close = () => {
        if (done) return; done = true; destDone();
        document.removeEventListener('keydown', onKey, true);
        wrap.classList.add('out'); setTimeout(() => wrap.remove(), 140);
      };
      const mName = (MODES[ev.plan_mode] || MODES.free).name;
      const later = h('button', { class: 'btn ghost', type: 'button', onclick: close }, '나중에 정할게요');
      const box = h('div', { class: 'ask-box mode-ask', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dest-ask-t' },
        h('div', { class: 'eyebrow', text: `② 여행지 · 계획 방식은 「${mName}」` }),
        h('h2', { id: 'dest-ask-t', class: 'ask-title', text: '어디로 갈지는 정했나요?' }),
        destStep(kind => { close(); if (kind === 'ask') go(`#/e/${code}/where`); else U.route(); }),
        h('p', { class: 'hint', text: '나중에 멤버·설정에서 바꿀 수 있어요.' }),
        h('div', { class: 'ask-btns' }, later));
      const wrap = h('div', { class: 'ask-wrap', onclick: e => { if (e.target === wrap) close(); } }, box);
      const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
      document.addEventListener('keydown', onKey, true);
      addCleanup(() => { if (!done) { done = true; document.removeEventListener('keydown', onKey, true); wrap.remove(); } });
      document.body.append(wrap);
      const first = box.querySelector('[aria-checked="true"]') || box.querySelector('.mode-card'); if (first) first.focus();
    }
    const settingsLink = (label = '설정에서 바꾸기') => h('a', { class: 'linkbtn', href: `#/e/${code}/people` }, label);
    // 진행 순서: 방장이 "날짜부터"를 고르면 날짜가 확정될 때까지 아래 탭을 잠금
    const GATED = ['plan', 'check', 'money', 'diary'];
    const gate = !!ev.dates_first && !ev.confirmed_start;
    const isLocked = k => gate && GATED.includes(k);
    // 집중 화면: 날짜부터 정하는 여행에서, 아직 내가 할 날짜 일이 남았으면 제목과 날짜 화면만 보여 줌
    const pollOpen = !!(ev.date_mode === 'poll' && ev.start_date && !ev.closed);
    let responded = true;
    if (gate && !isOwner && pollOpen && tab !== 'people') {
      try { responded = (await B.listResponses(code)).some(r => r.user_id === me.id); } catch {}
      if (stale()) return;
    }
    // 여행에 들어오면 늘 첫 화면(한눈에)부터: 집중 화면은 다른 탭에서만
    const focus = gate && tab !== 'people' && tab !== 'home' && (isOwner || (pollOpen && !responded));


    // ── 머리말: 제목, 날짜 요약, 초대
    const sum = D.tripSummary(ev);
    const inviteText = () => `[${ev.title}] 날짜랑 일정 여기서 같이 정하자\n${shareUrl(code)}`;
    const linkInput = h('input', { type: 'text', readonly: true, id: 'invite-link', value: shareUrl(code), 'aria-label': '초대 링크', onfocus: e => e.target.select() });
    const copyLink = h('button', { class: 'btn primary small', type: 'button', onclick: () => copyText(shareUrl(code), copyLink, linkInput) }, '초대 링크 복사');
    const copyMsg = h('button', { class: 'btn small', type: 'button', onclick: () => copyText(inviteText(), copyMsg, linkInput) }, '초대 메시지 복사');
    const shareBtn = navigator.share ? h('button', { class: 'btn small', type: 'button', onclick: () => navigator.share({ title: ev.title, text: `[${ev.title}] 여기서 같이 정하자`, url: shareUrl(code) }).catch(() => {}) }, '공유하기') : null;
    const tabNav = h('nav', { class: 'tabs', 'aria-label': '여행 메뉴' },
      TABS_V.map(([k, label]) => h('a', {
        href: `#/e/${code}/${k}`, class: 'tab' + (isLocked(k) ? ' locked' : ''), 'aria-current': k === tab ? 'page' : null,
        title: isLocked(k) ? '날짜가 정해지면 열려요' : null, 'aria-label': isLocked(k) ? `${label} (잠김, 날짜가 정해지면 열려요)` : null,
      }, isLocked(k) ? h('span', { class: 'tab-lock', 'aria-label': '잠김', text: '🔒' }) : null, label)));
    const body = h('div', { class: 'tab-body' });
    setPage(
      justCreated ? h('div', { class: 'banner info' }, h('b', { text: '여행을 만들었어요! ' }), '아래 초대 링크를 단톡방에 올려 주세요.') : null,
      h('section', { class: 'panel ev-head' + (tab === 'home' && !focus ? '' : ' compact') },
        h('div', {},
          h('div', { class: 'eyebrow', text: `방장 ${ev.owner_name || ''} · 멤버 ${members.length}명` }),
          h('h1', { text: ev.title }),
          h('div', { class: 'row', style: 'gap:8px;margin-top:6px' },
            h('span', { class: 'badge ' + (sum.status === '확정' ? 'ok' : ''), text: sum.status }),
            h('span', { class: 'sub', style: 'margin:0', text: sum.label }),
            destOn && (ev.destination || '').trim() ? h('span', { class: 'badge dest-badge', text: '📍 ' + ev.destination.trim() }) : null)),
        ev.description && tab === 'home' && !focus ? h('p', { class: 'ev-desc', text: ev.description }) : null,
        focus && !isOwner ? null : h('div', { class: 'ev-gear ev-tools' },
          // 방장은 어느 탭에서든 오른쪽 위에서 방 링크를 바로 복사 (이미 들어온 사람도 이 링크로 다시 들어옴)
          isOwner ? h('button', { class: 'btn small primary ev-link', type: 'button',
            onclick: () => U.copyQuiet(shareUrl(code), '방 링크를 복사했어요. 단톡방에 올려 주세요', () => {
              const d = document.querySelector('.ev-head details.invite'); if (d) d.open = true;
              linkInput.focus(); linkInput.select(); U.toast('링크를 선택해 뒀어요. 복사해서 보내 주세요');
            }) }, h('span', { 'aria-hidden': 'true', text: '🔗' }), ' 방 링크 복사') : null,
          h('a', { class: 'btn small ghost', href: `#/e/${code}/people`, title: '설정', 'aria-label': '여행 설정' }, h('span', { 'aria-hidden': 'true', text: '⚙' }), ' 설정')),
        focus && !isOwner ? null : h('details', { class: 'invite', open: justCreated || null },
          h('summary', {}, '친구 초대하기'),
          h('div', { class: 'share' }, linkInput),
          h('div', { class: 'row' }, copyLink, copyMsg, shareBtn),
          h('p', { class: 'hint', text: '링크로 들어와 로그인하면 바로 참여할 수 있어요.' }))),
      focus ? null : tabNav, body);

    const mount = (...n) => body.replaceChildren(...n);
    let refresh = null;
    if (tab !== 'dates') {
      const unsub = B.subscribe(code, () => { if (refresh) refresh(); });
      addCleanup(unsub);
    }
    const renderers = { home: tabHome, dates: tabDates, where: tabWhere, plan: tabPlan, check: tabCheck, money: tabMoney, diary: tabDiary, people: tabPeople };
    if (focus) focusDates(); else if (isLocked(tab)) lockedTab(); else renderers[tab]();
    if (!focus && !isLocked(tab) && (tab === 'home' || tab === 'plan')) {
      if (needRecheck()) modeRecheck(); else if (destPending()) destAsk();
    }

    // ═══════════════ 날짜 확정 뒤: 계획 방식 다시 묻기 (방장) ═══════════════
    function modeRecheck() {
      const cur = MODES[ev.plan_mode] ? ev.plan_mode : 'free';
      const had = modeSet();
      const msg = h('p', { class: 'hint', role: 'status' });
      let done = false;
      const close = () => {
        if (done) return; done = true;
        markModeSet();
        document.removeEventListener('keydown', onKey, true);
        wrap.classList.add('out'); setTimeout(() => wrap.remove(), 140);
      };
      const next = () => { close(); if (destOn) { askDestNext(); destAsk(); } };
      const keep = h('button', { class: 'btn primary', type: 'button', onclick: next }, had ? '지금 방식 그대로 할게요' : '이 방식으로 할게요');
      const box = h('div', { class: 'ask-box mode-ask', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'mode-ask-t' },
        h('div', { class: 'eyebrow', text: `날짜 확정 · ${D.rangeText(ev.confirmed_start, ev.confirmed_end)}` }),
        h('h2', { id: 'mode-ask-t', class: 'ask-title', text: had ? '날짜가 정해졌어요! 일정 짜는 방식은 그대로 갈까요?' : '날짜가 정해졌어요! 일정은 어떻게 짤까요?' }),
        h('p', { class: 'ask-body', text: had ? `지금 방식은 「${MODES[cur].name}」. 다른 방식이 낫겠다면 골라 주세요.` : '방식을 고르면 멤버들 화면도 그에 맞게 바뀌어요.' }),
        modeCards(cur, async k => {
          if (k === cur) { next(); return; }
          markModeSet(); askDestNext(); // 저장 중에 화면이 새로 그려져도 다시 묻지 않도록 먼저 기록
          try { await B.updateEvent(ev.id, { plan_mode: k }); ev.plan_mode = k; close(); notify(); U.route(); }
          catch (e) { msg.textContent = '방식을 바꾸지 못했어요: ' + e.message; }
        }),
        h('p', { class: 'hint', text: '바꿔도 적어 둔 일정은 그대로 남아요. 나중에 멤버·설정에서도 바꿀 수 있어요.' }),
        msg, h('div', { class: 'ask-btns' }, keep));
      const wrap = h('div', { class: 'ask-wrap', onclick: e => { if (e.target === wrap) close(); } }, box);
      const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
      document.addEventListener('keydown', onKey, true);
      addCleanup(() => { if (!done) { done = true; document.removeEventListener('keydown', onKey, true); wrap.remove(); } });
      document.body.append(wrap);
      keep.focus();
    }

    // ═══════════════ 집중 화면: 날짜부터 ═══════════════
    function focusDates() {
      refresh = null;
      tabDates(true);
      body.prepend(isOwner
        ? h('div', { class: 'banner info focus-line' },
          h('span', {}, h('b', { text: '먼저 여행 날짜부터 정해요. ' }), '확정하면 일정표·준비물·정산·다이어리 메뉴가 생겨요.'),
          h('span', { class: 'row', style: 'gap:10px' }, h('a', { class: 'linkbtn', href: `#/e/${code}/home` }, '← 여행 첫 화면'), settingsLink('진행 순서 바꾸기')))
        : h('div', { class: 'banner info focus-line' },
          h('span', {}, h('b', { text: '먼저 되는 날부터 알려 주세요. ' }), '달력에서 안 되는 날만 누르고, 맨 아래 "다 표시했어요"를 누르면 나머지 메뉴가 생겨요.'),
          h('a', { class: 'linkbtn', href: `#/e/${code}/home` }, '← 여행 첫 화면')));
      if (isOwner) return;
      const done = h('button', { class: 'btn primary big', type: 'button' }, '다 표시했어요');
      done.onclick = async () => {
        done.disabled = true; done.textContent = '저장하는 중…';
        const marked = [...body.querySelectorAll('button[aria-label]')].some(b => /, (불가|애매)$/.test(b.getAttribute('aria-label') || ''))
          || [...body.querySelectorAll('textarea')].some(t => t.value.trim());
        try {
          let mine = false;
          for (let i = 0; i < 8 && !mine; i++) { // 자동 저장이 끝날 때까지 잠깐 기다림
            await new Promise(r => setTimeout(r, i ? 500 : 800));
            mine = (await B.listResponses(code)).some(r => r.user_id === me.id);
            if (!mine && !marked) break;
          }
          if (!mine && !marked) { // 다 되는 날이면 표시 없이 눌러도 응답으로 남김
            const meRow = members.find(m => m.user_id === me.id);
            await B.saveMyResponse(ev.id, { display_name: (meRow && meRow.display_name) || me.name, rest: 'ok', days: {}, note: '' });
            notify();
          } else if (!mine) throw new Error('not saved');
          if (/\/home$/.test(location.hash)) U.route(); else go(`#/e/${code}/home`);
        } catch { done.disabled = false; done.textContent = '저장이 안 됐어요. 다시 눌러 주세요'; }
      };
      body.append(h('div', { class: 'focus-done' },
        h('p', { class: 'hint', text: '안 되는 날이 없으면 아무것도 누르지 않고 바로 눌러도 돼요.' }), done));
    }

    // ═══════════════ 잠긴 탭 (날짜부터) ═══════════════
    function lockedTab() {
      refresh = () => U.route(); // 방장이 날짜를 확정하면 바로 열리도록
      const label = (TABS.find(t => t[0] === tab) || [])[1] || '이 탭';
      const ga = w => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c <= 11171 && c % 28 ? '이' : '가'); };
      const poll = ev.date_mode === 'poll' && ev.start_date;
      const text = isOwner
        ? `날짜를 확정하면 ${ga(label)} 열려요. 멤버들이 뭐부터 할지 헷갈리지 않도록 날짜부터 정하기로 해 두었어요.`
        : poll ? `방장이 날짜부터 정하기로 했어요. 먼저 날짜 탭에서 되는 날을 표시해 주세요. 날짜가 확정되면 ${ga(label)} 열려요.`
          : `방장이 날짜부터 정하기로 했어요. 방장이 날짜를 정하면 ${ga(label)} 열려요.`;
      mount(h('section', { class: 'panel lock-panel' },
        h('div', { class: 'lock-ic', 'aria-hidden': 'true', text: '🔒' }),
        h('h2', { text: '날짜부터 정해요' }),
        h('p', { class: 'sub', text }),
        h('div', { class: 'row', style: 'justify-content:center' },
          h('a', { class: 'btn primary', href: `#/e/${code}/dates` }, isOwner ? '날짜 정하러 가기' : poll ? '되는 날 표시하러 가기' : '날짜 탭 보기'),
          h('a', { class: 'btn ghost', href: `#/e/${code}/home` }, '지금 할 일 보기')),
        isOwner ? h('p', { class: 'hint' }, '순서 없이 바로 열고 싶다면 ', settingsLink('진행 순서 바꾸기')) : null));
    }

    // ═══════════════ 참여 화면 ═══════════════
    function joinPage(p) {
      const nameIn = h('input', { type: 'text', id: 'join-name', maxlength: '30', value: me.name });
      const err = h('p', { class: 'err-text', hidden: true });
      const btn = h('button', { class: 'btn primary big', type: 'submit' }, '참여하기');
      const switchBtn = label => h('button', { class: 'btn', type: 'button', onclick: () => U.switchAccount(`#/e/${code}`) }, label);
      const provName = ({ google: '구글', kakao: '카카오' })[me.provider] || '이메일';
      // 지금 어떤 계정인지 보여 줌: 전에 다른 계정으로 들어왔다면 여기서 알아챌 수 있게
      const acct = h('div', { class: 'join-acct' },
        h('span', {}, '지금 ', h('b', { text: `${provName} 계정` }), me.email ? ` (${me.email})` : '', '으로 로그인돼 있어요.'),
        h('span', { class: 'hint' }, '전에 이 여행에 다른 계정으로 들어온 적 있다면 ', h('button', { class: 'linkbtn', type: 'button', onclick: () => U.switchAccount(`#/e/${code}`) }, '그 계정으로 로그인'), '해 주세요. 같은 계정이면 바로 들어가져요.'));
      const dupBox = h('div', { class: 'banner warn join-dup', hidden: true, role: 'alert' });
      let dupOk = '';
      const s = D.tripSummary(p);
      const form = h('form', { class: 'panel', novalidate: true },
        h('div', { class: 'eyebrow', text: `${p.owner_name || '방장'}님이 초대했어요` }),
        h('h1', { text: p.title }),
        h('div', { class: 'row', style: 'gap:8px' }, h('span', { class: 'badge', text: s.status }), h('span', { class: 'sub', style: 'margin:0', text: s.label })),
        h('p', { class: 'sub', text: `${p.member_count}명 참여 중` }),
        h('label', { class: 'f' }, '이 여행에서 쓸 내 이름', nameIn),
        h('p', { class: 'hint', text: '참여하면 이 이름과 내가 입력한 내용이 이 여행의 다른 멤버에게 보여요.' }),
        acct, dupBox, err, btn);
      nameIn.addEventListener('input', () => { dupBox.hidden = true; btn.textContent = '참여하기'; });
      form.addEventListener('submit', async e => {
        e.preventDefault(); err.hidden = true;
        const n = nameIn.value.trim();
        if (!n) { err.textContent = '이름을 입력해 주세요.'; err.hidden = false; return; }
        btn.disabled = true;
        // 같은 이름이 이미 있으면: 다른 계정으로 또 들어온 건 아닌지 먼저 물어봄
        if (dupOk !== n && await B.memberNameTaken(code, n)) {
          dupOk = n; btn.disabled = false; btn.textContent = '다른 사람이에요, 참여할게요';
          dupBox.replaceChildren(
            h('b', { text: `이 여행에 이미 "${n}" 님이 있어요.` }),
            h('p', { text: `혹시 전에 다른 계정으로 들어오셨나요? 그렇다면 그 계정으로 로그인해야 내가 표시한 날짜와 일정이 그대로 보여요. 지금 ${provName} 계정으로 참여하면 같은 이름의 멤버가 한 명 더 생겨요.` }),
            h('div', { class: 'row' }, switchBtn('그 계정으로 다시 로그인')));
          dupBox.hidden = false;
          return;
        }
        try { await B.joinEvent(code, n); U.route(); }
        catch (ex) {
          const m = String(ex.message || '');
          err.textContent = /limit/.test(m) ? '이 여행은 인원이 가득 찼어요(최대 100명).' : '참여하지 못했어요. 링크가 바뀌었는지 방장에게 확인해 주세요.';
          err.hidden = false; btn.disabled = false;
        }
      });
      setPage(h('div', { class: 'auth' }, form));
      nameIn.focus();
    }

    // 정산 계산 (정산 탭, 한눈에 탭이 같이 씀)
    const shareOf = (r) => { // 나머지 원은 앞사람부터 1원씩
      const n = r.split.length, base = Math.floor(r.amount / n), rem = r.amount - base * n;
      const out = {}; r.split.forEach((u, i) => { out[u] = base + (i < rem ? 1 : 0); }); return out;
    };
    function settleRows(rows) {
      const bal = {}; members.forEach(m => { bal[m.user_id] = { paid: 0, owe: 0 }; });
      for (const r of rows) {
        (bal[r.paid_by] = bal[r.paid_by] || { paid: 0, owe: 0 }).paid += r.amount;
        for (const [u, v] of Object.entries(shareOf(r))) (bal[u] = bal[u] || { paid: 0, owe: 0 }).owe += v;
      }
      const net = Object.entries(bal).map(([u, b]) => ({ u, v: b.paid - b.owe, ...b }));
      const cred = net.filter(x => x.v > 0).sort((a, b) => b.v - a.v).map(x => ({ ...x }));
      const debt = net.filter(x => x.v < 0).sort((a, b) => a.v - b.v).map(x => ({ ...x, v: -x.v }));
      const tx = [];
      let i = 0, j = 0;
      while (i < debt.length && j < cred.length) {
        const amt = Math.min(debt[i].v, cred[j].v);
        if (amt > 0) tx.push({ from: debt[i].u, to: cred[j].u, amt });
        debt[i].v -= amt; cred[j].v -= amt;
        if (debt[i].v === 0) i++; if (cred[j].v === 0) j++;
      }
      return { net, tx };
    }

    // ═══════════════ 한눈에 ═══════════════
    // 날짜·일정표·준비물·정산·다이어리·멤버를 한 화면에 요약. 자세히 보거나 고치는 건 각 탭에서.
    async function tabHome() {
      const tabLink = (k, label) => h('a', { class: 'ov-more', href: `#/e/${code}/${k}` }, label || '자세히');
      const card = (cls, title, more, ...body) => h('section', { class: 'panel ov-card ' + cls },
        h('div', { class: 'ov-head' }, h('h2', { text: title }), more), ...body);
      const grid = h('div', { class: 'ov no-date' });
      const guideHost = h('div');
      const coverHost = h('div', {}, h('section', { class: 'panel cover loading', 'aria-busy': 'true' }, h('div', { class: 'empty', text: '불러오는 중…' })));
      mount(coverHost, guideHost, grid);
      async function load() {
        const safe = p => p.catch(() => null);
        const [items, segs, checks, exps, diary, resp, dIdeas, dVotes] = await Promise.all([
          safe(B.list('plan_items', ev.id)), safe(B.list('plan_segments', ev.id)), safe(B.list('checklist_items', ev.id)),
          safe(B.list('expenses', ev.id)), safe(B.list('diary_entries', ev.id)),
          ev.date_mode === 'poll' && !ev.confirmed_start ? safe(B.listResponses(code)) : Promise.resolve(null),
          askDest ? safe(B.list('dest_ideas', ev.id)) : Promise.resolve(null), askDest ? safe(B.list('dest_votes', ev.id)) : Promise.resolve(null)]);
        let urls = {};
        const recent = (diary || []).slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        const thumbs = recent.flatMap(r => r.photos || []).slice(0, 6);
        const covers = coverOn ? (ev.cover_photos || []) : [];
        if (thumbs.length || covers.length) { try { urls = await B.photoUrls([...new Set([...thumbs, ...covers])]); } catch {} }
        if (stale()) return;
        render({ items: items || [], segs: segs || [], checks: checks || [], exps: exps || [], diary: recent, resp, urls, thumbs, ideas: dIdeas, dvotes: dVotes || [] });
      }
      refresh = load;
      function dateCard(resp) {
        if (ev.confirmed_start) {
          const t = D.today();
          const dd = Math.round((D.parse(ev.confirmed_start) - D.parse(t)) / 864e5);
          const endGap = Math.round((D.parse(ev.confirmed_end) - D.parse(t)) / 864e5);
          const big = dd > 0 ? `D-${dd}` : endGap >= 0 ? `여행 ${1 - dd}일차` : '다녀왔어요';
          return card('ov-date', '날짜', tabLink('dates'),
            h('div', { class: 'ov-dday' }, h('b', { text: big }), h('span', { text: D.tripSummary(ev).label })));
        }
        if (ev.date_mode === 'poll' && ev.start_date) {
          const n = (resp || []).length;
          const mine = (resp || []).some(r => r.user_id === me.id);
          return card('ov-date', '날짜', tabLink('dates'),
            h('div', { class: 'ov-dday' }, h('b', { class: 'small', text: '투표 중' }), h('span', { text: D.tripSummary(ev).label })),
            h('div', { class: 'ov-bar' }, h('div', { class: 'bar-lg' }, h('i', { style: `width:${(n / Math.max(n, members.length, 1)) * 100}%` })),
              h('span', { class: 'hint', text: n > members.length ? `${n}명 응답` : `멤버 ${members.length}명 중 ${n}명 응답` })),
            h('a', { class: 'btn small ' + (mine ? '' : 'primary'), href: `#/e/${code}/dates` }, mine ? '결과 보기' : '되는 날 표시하기'));
        }
        return card('ov-date', '날짜', tabLink('dates'),
          h('div', { class: 'ov-dday' }, h('b', { class: 'small', text: '미정' }), h('span', { text: D.nightsLabel(days) + ' 여행' })),
          isOwner ? h('a', { class: 'btn small primary', href: `#/e/${code}/dates` }, '날짜 정하기') : null);
      }
      function planCard(items, segs) {
        const set = items.filter(x => x.status !== 'proposal' && x.day_index != null && x.day_index < days)
          .sort((a, b) => a.day_index - b.day_index || a.sort - b.sort);
        const props = items.filter(x => x.status === 'proposal').length;
        const total = set.reduce((s, x) => s + (x.cost || 0), 0);
        const segOf = i => segs.filter(sg => sg.start_day <= i && sg.end_day >= i).map(sg => sg.name);
        const dayList = h('ol', { class: 'ov-days' }, [...Array(days).keys()].map(i => {
          const arr = set.filter(x => x.day_index === i);
          const where = segOf(i);
          return h('li', { class: 'ov-day' + (arr.length ? '' : ' none') },
            h('div', { class: 'ov-day-h' },
              h('b', { text: `${i + 1}일차` }), dayDate(i) ? h('span', { class: 'ov-d', text: D.short(dayDate(i)) }) : null,
              where.length ? h('span', { class: 'ov-where', text: where.join(' → ') }) : null),
            arr.length ? h('ul', { class: 'ov-items' }, arr.map(x => h('li', {},
              h('span', { class: 'ov-t', text: x.start_time ? x.start_time.slice(0, 5) : '' }),
              h('i', { class: 'dk cat-' + (x.category || 'etc') }),
              h('span', { class: 'ov-title', text: x.title }),
              x.place ? h('span', { class: 'ov-place', text: x.place }) : null)))
              : h('p', { class: 'hint', text: '아직 일정이 없어요' }));
        }));
        return card('ov-plan', '일정표', tabLink('plan', '일정표 열기'),
          h('div', { class: 'stats' },
            h('span', {}, '일정 ', h('b', { text: String(set.length) }), '개'),
            props ? h('span', {}, '후보 ', h('b', { text: String(props) }), '개') : null,
            h('span', {}, '예상 비용 ', h('b', { text: won(total) })),
            members.length > 1 ? h('span', {}, '1인당 ', h('b', { text: won(Math.round(total / members.length)) })) : null),
          set.length ? dayList : h('div', { class: 'ov-none' },
            h('p', { class: 'hint', text: `${D.nightsLabel(days)} 일정이 아직 비어 있어요.` }),
            h('a', { class: 'btn small primary', href: `#/e/${code}/plan` }, '일정 짜러 가기')));
      }
      function whereCard(ideas, dvotes) {
        const dest = destOn ? (ev.destination || '').trim() : '';
        if (!askDest) return dest ? card('ov-dest', '여행지', isOwner ? h('a', { class: 'ov-more', href: `#/e/${code}/people` }, '바꾸기') : null,
          h('div', { class: 'ov-dday' }, h('b', { class: 'small', text: '📍 ' + dest }), h('span', { text: '여행지 확정' }))) : null;
        if (!ideas && !dest) return null; // 서버 업데이트 전
        const list = ideas || [];
        const cnt = x => dvotes.filter(v => v.idea_id === x.id).length;
        const top = list.slice().sort((a, b) => cnt(b) - cnt(a)).slice(0, 3);
        const voted = dvotes.some(v => v.user_id === me.id);
        return card('ov-dest', '어디로', tabLink('where'),
          dest ? h('div', { class: 'ov-dday' }, h('b', { class: 'small', text: '📍 ' + dest }), h('span', { text: '여행지 확정' }))
            : list.length ? h('ul', { class: 'ov-list' }, top.map(x => h('li', {}, h('span', { text: x.name }), h('b', { class: 'ov-cnt', text: ` 👍 ${cnt(x)}` }))))
              : h('p', { class: 'hint', text: '어디 갈지 후보를 링크와 함께 올려 보세요.' }),
          !dest ? h('a', { class: 'btn small' + (!voted && list.length ? ' primary' : ''), href: `#/e/${code}/where` }, list.length ? (voted ? '후보 보기' : '투표하러 가기') : '후보 올리기') : null);
      }
      function checkCard(rows) {
        const done = rows.filter(r => r.done).length;
        const mine = rows.filter(r => !r.done && r.assignee === me.id);
        const todo = (mine.length ? mine : rows.filter(r => !r.done)).slice(0, 4);
        return card('ov-check', '준비물', tabLink('check'),
          h('div', { class: 'ov-bar' }, h('div', { class: 'bar-lg' }, h('i', { style: `width:${rows.length ? (done / rows.length) * 100 : 0}%` })),
            h('span', { class: 'hint', text: rows.length ? `${done}/${rows.length} 완료` : '아직 없어요' })),
          todo.length ? h('div', {}, h('div', { class: 'eyebrow', text: mine.length ? '내 담당' : '남은 것' }),
            h('ul', { class: 'ov-list' }, todo.map(r => h('li', { text: r.text })))) : null);
      }
      function moneyCard(rows) {
        const total = rows.reduce((s, r) => s + r.amount, 0);
        const { net, tx } = settleRows(rows);
        const my = net.find(x => x.u === me.id);
        const myTx = tx.filter(t => t.from === me.id || t.to === me.id);
        return card('ov-money', '정산', tabLink('money'),
          h('div', { class: 'ov-kv' }, h('span', { text: '총 지출' }), h('b', { text: won(total) })),
          my && my.v !== 0 ? h('div', { class: 'ov-kv ' + (my.v > 0 ? 'pos' : 'neg') }, h('span', { text: my.v > 0 ? '내가 받을 돈' : '내가 보낼 돈' }), h('b', { text: won(Math.abs(my.v)) })) : null,
          myTx.length ? h('ul', { class: 'ov-list' }, myTx.map(t => h('li', { text: t.from === me.id ? `${memberName(t.to)}에게 ${won(t.amt)} 보내기` : `${memberName(t.from)}에게 ${won(t.amt)} 받기` })))
            : h('p', { class: 'hint', text: rows.length ? '주고받을 돈이 없어요.' : '아직 기록이 없어요.' }));
      }
      function diaryCard(rows, urls, thumbs) {
        return card('ov-diary', '다이어리', tabLink('diary'),
          thumbs.length ? h('div', { class: 'ov-photos' }, thumbs.filter(p => urls[p]).map(p => h('img', { src: urls[p], alt: '여행 사진', loading: 'lazy' }))) : null,
          rows.length ? h('p', { class: 'ov-last' }, h('b', { text: memberName(rows[0].author_id) }), ' · ', (rows[0].title || rows[0].body || '').slice(0, 60))
            : h('p', { class: 'hint', text: '아직 기록이 없어요.' }));
      }
      function peopleCard() {
        return card('ov-people', `멤버 ${members.length}명`, tabLink('people', '멤버·설정'),
          h('ul', { class: 'ov-chips' }, members.map(m => h('li', { class: m.role === 'owner' ? 'host' : '' }, m.display_name))));
      }
      function lockCard() {
        return card('ov-plan ov-locked', '일정표 · 준비물 · 정산 · 다이어리', null,
          h('div', { class: 'ov-none' },
            h('p', { class: 'hint', text: '🔒 날짜가 정해지면 열려요. 지금은 날짜부터 정해요.' }),
            h('a', { class: 'btn small primary', href: `#/e/${code}/dates` }, '날짜 탭으로')));
      }
      // ── 지금 할 일: 처음 온 사람도 순서대로 따라 하게
      function steps(d) {
        const out = [];
        const lockStep = (title) => ({ title, desc: '날짜가 정해지면 열려요.', state: 'lock' });
        const toTab = (k, label) => ({ label, href: `#/e/${code}/${k}` });
        if (isOwner) {
          out.push(members.length > 1
            ? { title: '친구 초대하기', desc: `멤버 ${members.length}명이 모였어요.`, state: 'done' }
            : { title: '친구 초대하기', desc: '초대 링크를 단톡방에 올려 주세요. 링크로 들어와 로그인하면 바로 참여해요.', state: 'todo', copy: true });
        }
        // 날짜
        const poll = ev.date_mode === 'poll' && ev.start_date;
        const n = (d.resp || []).length;
        const mine = (d.resp || []).some(r => r.user_id === me.id);
        if (ev.confirmed_start) out.push({ title: '날짜 정하기', desc: `확정: ${D.rangeText(ev.confirmed_start, ev.confirmed_end)}`, state: 'done' });
        else if (poll && !mine) out.push({ title: '내가 되는 날 표시하기', desc: '날짜 탭에서 안 되는 날만 골라 주면 돼요. 1분이면 끝나요.', state: 'todo', go: toTab('dates', '되는 날 표시하기') });
        else if (poll && isOwner) out.push({ title: '날짜 확정하기', desc: `멤버 ${members.length}명 중 ${Math.min(n, members.length)}명이 응답했어요. 추천 날짜를 보고 확정해 주세요.`, state: 'todo', go: toTab('dates', '날짜 확정하러 가기') });
        else if (poll) out.push({ title: '방장이 날짜를 확정하는 중', desc: `내 응답은 들어갔어요. ${n}명이 응답했고, 방장이 확정하면 여기서 바로 보여요.`, state: 'wait', go: toTab('dates', '결과 보기') });
        else if (isOwner) out.push({ title: '날짜 정하기', desc: '날짜를 바로 정하거나, 멤버들에게 되는 날을 물어보세요.', state: 'todo', go: toTab('dates', '날짜 정하러 가기') });
        else out.push({ title: '방장이 날짜를 정하는 중', desc: '방장이 날짜를 정하면 여기서 바로 보여요.', state: 'wait' });
        // 여행지 (서버 업데이트 전이면 건너뜀). 이미 정해진 여행이면 건너뛰어도 되도록 후보가 없을 땐 '나중에'
        const dest = destOn ? (ev.destination || '').trim() : '';
        if ((askDest && d.ideas) || dest) {
          const nI = (d.ideas || []).length, myVote = d.dvotes.some(v => v.user_id === me.id);
          const go = toTab('where', '어디로 열기');
          if (dest) out.push({ title: '여행지 정하기', desc: `확정: ${dest}`, state: 'done' });
          else if (!nI) out.push({ title: '어디 갈지 후보 올리기', desc: '가고 싶은 곳을 블로그·숙소·지도 링크와 함께 올려요. 이미 정했다면 건너뛰어도 돼요.', state: 'later', go: toTab('where', '후보 올리기') });
          else if (isOwner) out.push({ title: '여행지 확정하기', desc: `후보 ${nI}곳이 올라왔어요. 👍가 많은 곳을 보고 확정해 주세요.`, state: 'todo', go: toTab('where', '확정하러 가기') });
          else if (!myVote) out.push({ title: '가고 싶은 곳에 👍 누르기', desc: `후보 ${nI}곳이 올라왔어요. 마음에 드는 곳을 골라 주세요.`, state: 'todo', go: toTab('where', '투표하러 가기') });
          else out.push({ title: '방장이 여행지를 정하는 중', desc: '내 투표는 들어갔어요. 다른 곳이 생각나면 후보를 더 올려도 돼요.', state: 'wait', go });
        }
        // 일정표
        const set = d.items.filter(x => x.status !== 'proposal' && x.day_index != null && x.day_index < days);
        const filled = days > 0 && [...Array(days).keys()].every(i => set.some(x => x.day_index === i));
        const mode = MODES[ev.plan_mode] ? ev.plan_mode : 'free';
        if (isLocked('plan')) out.push(lockStep('일정표 짜기'));
        else {
          const myZones = d.segs.filter(sg => sg.assignee === me.id);
          let st = { title: '일정표 같이 짜기', desc: '누구나 일정을 넣을 수 있어요. 하루씩 채워 보세요.' };
          if (mode === 'owner') st = isOwner ? { title: '일정표 짜기', desc: '방장이 일정을 다 짜요. 멤버들은 댓글로 의견을 내요.' }
            : set.length ? { title: '일정 보고 의견 내기', desc: '방장이 짠 일정에 댓글이나 좋아요를 남겨 주세요.' }
              : { title: '방장이 일정을 짜는 중', desc: '방장이 일정을 넣으면 여기서 보고 의견을 낼 수 있어요.', wait: true };
          else if (mode === 'together') st = isOwner ? { title: '지역 뼈대 잡고 후보 확정하기', desc: '날짜별 지역을 정하고, 멤버들이 올린 후보 중에서 확정해요.' }
            : { title: '가고 싶은 곳 후보 올리기', desc: '후보를 올리고 마음에 드는 곳에 좋아요를 눌러 주세요.' };
          else if (mode === 'zones') st = isOwner ? { title: '구역 나누고 담당 정하기', desc: '날짜별 구역을 나누고 누가 짤지 정해 주세요.' }
            : myZones.length ? { title: '맡은 구역 일정 짜기', desc: `${myZones.map(z => z.name).join(', ')} 구역을 맡았어요.` }
              : { title: '방장이 구역을 나누는 중', desc: '구역을 맡게 되면 여기서 알려 드려요.', wait: true };
          out.push({ ...st, state: filled ? 'done' : st.wait ? 'wait' : 'todo', desc: filled ? `${D.nightsLabel(days)} 일정이 다 채워졌어요.` : st.desc, go: toTab('plan', '일정표 열기') });
        }
        // 준비물
        if (isLocked('check')) out.push(lockStep('준비물 챙기기'));
        else {
          const total = d.checks.length, done = d.checks.filter(r => r.done).length;
          const myOpen = d.checks.filter(r => !r.done && r.assignee === me.id).length;
          out.push({ title: '준비물 챙기기', state: total && done === total ? 'done' : 'todo', go: toTab('check', '준비물 열기'),
            desc: !total ? '챙길 것을 적어 두면 누가 맡을지 정할 수 있어요.' : myOpen ? `내가 맡은 것 ${myOpen}개가 남았어요.` : `${done}/${total}개 챙겼어요.` });
        }
        // 여행 중·후
        if (isLocked('money')) out.push(lockStep('여행 가서 정산·다이어리'));
        else {
          const started = ev.confirmed_start && ev.confirmed_start <= D.today();
          out.push({ title: '여행 가서 정산·다이어리', state: d.exps.length && d.diary.length ? 'done' : started ? 'todo' : 'later',
            desc: started ? '쓴 돈을 적으면 누가 누구에게 얼마 보낼지 계산해 줘요. 사진과 글도 남겨 보세요.' : '여행이 시작되면 쓴 돈과 추억을 여기에 기록해요.',
            go: toTab('money', '정산 열기'), go2: toTab('diary', '다이어리') });
        }
        return out;
      }
      function guideCard(d) {
        const list = steps(d);
        const doneN = list.filter(x => x.state === 'done').length;
        const cur = list.findIndex(x => x.state === 'todo');
        if (doneN === list.length) return h('section', { class: 'panel guide all-done' },
          h('p', {}, h('b', { text: '할 일을 다 끝냈어요. ' }), '즐거운 여행 되세요!'));
        const mark = (x, i) => x.state === 'done' ? '✓' : x.state === 'lock' ? '🔒' : x.state === 'wait' ? '…' : String(i + 1);
        return h('section', { class: 'panel guide', 'aria-label': '지금 할 일' },
          h('div', { class: 'guide-h' },
            h('h2', { text: cur >= 0 ? '지금 할 일' : '다음 단계를 기다리는 중' }),
            h('span', { class: 'hint', text: `${doneN}/${list.length} 완료` })),
          h('ol', { class: 'gs-list' }, list.map((x, i) => {
            const isCur = i === cur;
            const acts = [];
            if (x.copy) { const b = h('button', { class: 'btn small' + (isCur ? ' primary' : ''), type: 'button' }, '초대 링크 복사'); b.onclick = () => copyText(shareUrl(code), b); acts.push(b); }
            if (x.go && x.state !== 'lock' && x.state !== 'done') acts.push(h('a', { class: 'btn small' + (isCur ? ' primary' : ''), href: x.go.href }, x.go.label));
            if (x.go2 && x.state !== 'lock' && x.state !== 'done') acts.push(h('a', { class: 'btn small', href: x.go2.href }, x.go2.label));
            return h('li', { class: `gs gs-${x.state}` + (isCur ? ' cur' : ''), 'aria-current': isCur ? 'step' : null },
              h('span', { class: 'gs-n', 'aria-hidden': 'true', text: mark(x, i) }),
              h('div', { class: 'gs-b' }, h('b', { text: x.title }), h('p', { text: x.desc })),
              acts.length ? h('div', { class: 'gs-a' }, ...acts) : null);
          })));
      }
      // ═════ 여행 첫 화면: 어디 · 언제 · D-day 바 · 진행 단계 · 지도
      function coverCard(d) {
        const t = D.today(), dayMs = 864e5;
        const dest = destOn ? (ev.destination || '').trim() : '';
        const set = d.items.filter(x => x.status !== 'proposal' && x.day_index != null && x.day_index < days)
          .sort((a, b) => a.day_index - b.day_index || a.sort - b.sort);
        const firstPlace = (set.find(x => x.place) || {}).place || '';
        // 어디
        const nIdeas = (d.ideas || []).length;
        const where = dest ? h('b', { class: 'cv-place', text: dest })
          : askDest ? h('span', { class: 'cv-place none' }, '여행지 추천 받는 중', nIdeas ? h('small', { text: ` · 후보 ${nIdeas}곳` }) : null)
            : h('span', { class: 'cv-place none', text: firstPlace ? `${firstPlace} 쪽` : '여행지 미정' });
        // 언제 + D-day 바
        let big, sub, pct = 0, barCls = '', ends = null, cta = null;
        if (ev.confirmed_start) {
          const dd = Math.round((D.parse(ev.confirmed_start) - D.parse(t)) / dayMs);
          const endGap = Math.round((D.parse(ev.confirmed_end) - D.parse(t)) / dayMs);
          const from = String(ev.created_at || '').slice(0, 10) || t;
          const span = Math.max(1, Math.round((D.parse(ev.confirmed_start) - D.parse(from < ev.confirmed_start ? from : t)) / dayMs));
          if (dd > 0) {
            big = dd === 1 ? 'D-1 내일 출발!' : `D-${dd}`;
            pct = Math.max(4, Math.min(97, (1 - dd / Math.max(span, dd)) * 100));
            ends = [from < ev.confirmed_start ? `만든 날 ${D.short(from)}` : '오늘', `출발 ${D.short(ev.confirmed_start)}`];
          } else if (endGap >= 0) { big = dd === 0 ? 'D-DAY 출발!' : `여행 ${1 - dd}일차`; pct = 100; barCls = ' on-trip'; }
          else { big = '다녀왔어요'; pct = 100; barCls = ' done'; }
          sub = D.tripSummary(ev).label;
        } else if (ev.date_mode === 'poll' && ev.start_date) {
          const n = (d.resp || []).length, tot = Math.max(n, members.length, 1);
          const mine = (d.resp || []).some(r => r.user_id === me.id);
          big = '날짜 투표 중'; sub = `${D.tripSummary(ev).label} · ${members.length}명 중 ${n}명 응답`;
          pct = n / tot * 100; barCls = ' poll';
          ends = ['응답', `${n}/${tot}명`];
          cta = h('a', { class: 'btn small ' + (mine && !isOwner ? '' : 'primary'), href: `#/e/${code}/dates` }, isOwner ? '추천 날짜 보고 확정하기' : mine ? '결과 보기' : '되는 날 표시하기');
        } else {
          big = '날짜 미정'; sub = D.nightsLabel(days) + ' 여행';
          cta = isOwner ? h('a', { class: 'btn small primary', href: `#/e/${code}/dates` }, '날짜 정하기') : null;
        }
        const bar = h('div', { class: 'cv-bar' + barCls, role: 'img', 'aria-label': ev.confirmed_start ? `${big}, 출발까지 ${Math.round(pct)}% 왔어요` : big },
          h('i', { style: `width:${pct}%` }), pct > 0 && pct < 100 && ev.confirmed_start ? h('span', { class: 'cv-plane', style: `left:${pct}%`, 'aria-hidden': 'true', text: '✈' }) : null);
        // 진행 단계 (하나씩 끝날 때마다 ✓)
        const filled = days > 0 && [...Array(days).keys()].every(i => set.some(x => x.day_index === i));
        const nCheck = d.checks.length, nDone = d.checks.filter(r => r.done).length;
        const steps = [
          ['날짜', !!ev.confirmed_start, 'dates'],
          destOn ? ['여행지', !!dest, askDest ? 'where' : 'people'] : null,
          ['일정표', filled, 'plan', set.length ? `${set.length}개` : ''],
          ['준비물', nCheck > 0 && nDone === nCheck, 'check', nCheck ? `${nDone}/${nCheck}` : ''],
          ['정산', d.exps.length > 0, 'money', d.exps.length ? `${d.exps.length}건` : ''],
        ].filter(Boolean);
        const nextI = steps.findIndex(s0 => !s0[1]);
        const stepEl = h('ol', { class: 'cv-steps', 'aria-label': '진행 단계' }, steps.map(([name, ok, k, note], i) => h('li', { class: (ok ? 'ok' : '') + (i === nextI ? ' next' : '') },
          h('a', { href: `#/e/${code}/${isLocked(k) ? 'dates' : k}` }, h('span', { class: 'cv-dot', 'aria-hidden': 'true', text: ok ? '✓' : String(i + 1) }),
            h('span', { class: 'cv-sn' }, name, note ? h('small', { text: ' ' + note }) : null),
            h('span', { class: 'sr-only', text: ok ? ' 완료' : i === nextI ? ' 지금 할 차례' : '' })))));
        const doneN = steps.filter(s0 => s0[1]).length;
        // 기본 정보
        const cost = set.reduce((sum, x) => sum + (x.cost || 0), 0);
        const facts = h('div', { class: 'cv-facts' },
          h('span', {}, '👥 ', h('b', { text: `${members.length}명` })),
          h('span', {}, '🗓 ', h('b', { text: D.nightsLabel(days) })),
          mode0() ? h('span', {}, '🧭 ', h('b', { text: mode0() })) : null,
          cost ? h('span', {}, '💰 1인당 ', h('b', { text: won(Math.round(cost / Math.max(1, members.length))) })) : null);
        // 지도 · 숙소 사진
        const q = dest || firstPlace;
        const mapBox = coverMedia(mapPane(q), d, !!q);
        function mapPane(q) { return q
          ? h('div', { class: 'cv-map' },
            h('iframe', { class: 'map-iframe', loading: 'lazy', title: `${q} 지도`, referrerpolicy: 'no-referrer-when-downgrade', allowfullscreen: true,
              src: `https://www.google.com/maps?q=${enc(q)}&hl=ko&z=${dest ? 11 : 13}&output=embed` }),
            h('a', { class: 'cv-maplink', href: `https://www.google.com/maps/search/?api=1&query=${enc(q)}`, target: '_blank', rel: 'noopener noreferrer' }, '지도 앱에서 열기 ↗'))
          : h('div', { class: 'cv-map empty' }, h('span', { class: 'cv-map-ic', 'aria-hidden': 'true', text: '🗺' }),
            h('p', { text: askDest ? '여행지가 정해지면 지도가 떠요.' : '여행지를 정하면 여기 지도가 떠요.' }),
            isOwner && destOn && !askDest ? h('a', { class: 'btn small', href: `#/e/${code}/people` }, '여행지 정하기') : askDest ? h('a', { class: 'btn small', href: `#/e/${code}/where` }, '후보 보러 가기') : null);
        }
        return h('section', { class: 'panel cover', 'aria-label': '여행 한눈에' },
          h('div', { class: 'cv-info' },
            h('div', { class: 'cv-where' }, h('span', { class: 'eyebrow', text: '어디로' }), where),
            h('div', { class: 'cv-when' }, h('span', { class: 'eyebrow', text: '언제' }),
              h('div', { class: 'cv-big' + (ev.confirmed_start ? '' : ' small'), text: big }), h('div', { class: 'cv-sub', text: sub })),
            bar,
            ends ? h('div', { class: 'cv-ends' }, h('span', { text: ends[0] }), h('span', { text: ends[1] })) : null,
            cta,
            h('div', { class: 'cv-prog' }, h('span', { class: 'eyebrow', text: `진행 ${doneN}/${steps.length}` }), stepEl),
            facts),
          mapBox);
      }
      const mode0 = () => (MODES[ev.plan_mode] ? MODES[ev.plan_mode].name : '');
      // ═════ 첫 화면 오른쪽: 숙소 사진 ↔ 지도 (둘 다 있으면 번갈아 보여 주고, 누르면 멈춤)
      let coverTimer = 0, slideTimer = 0;
      addCleanup(() => { clearInterval(coverTimer); clearInterval(slideTimer); });
      function coverMedia(mapEl, d, hasMap) {
        clearInterval(coverTimer); clearInterval(slideTimer);
        const photos = coverOn ? (ev.cover_photos || []).filter(p => d.urls[p]) : [];
        const stay = d.items.find(x => x.category === 'stay' && safeUrl(x.link)) || d.items.find(x => safeUrl(x.link) && /yeogi|goodchoice|yanolja|airbnb|booking\.com|agoda|hotels\.com|trip\.com/.test(x.link));
        const stayLink = stay ? safeUrl(stay.link) : '';
        const canUp = coverOn && isOwner;
        const mapEl0 = mapEl;
        if (!photos.length && !canUp && !stayLink) return mapEl0;
        const msg = h('span', { class: 'cv-up-msg', role: 'status' });
        const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
        file.onchange = async () => {
          const fs = [...file.files].slice(0, 8 - photos.length); file.value = '';
          if (!fs.length) { msg.textContent = '사진은 8장까지 올릴 수 있어요.'; return; }
          msg.textContent = '올리는 중…';
          try {
            const paths = [];
            for (const f of fs) paths.push(await B.uploadPhoto(ev.id, await shrinkPhoto(f)));
            Object.assign(ev, await B.updateEvent(ev.id, { cover_photos: [...(ev.cover_photos || []), ...paths].slice(0, 8) }));
            notify(); load();
          } catch (e) { msg.textContent = '올리지 못했어요: ' + ((e && e.message) || ''); }
        };
        const upBtn = label => h('button', { class: 'btn small', type: 'button', onclick: () => file.click() }, label);
        let idx = 0;
        const img = h('img', { class: 'cv-photo', alt: stay ? `${stay.title} 사진` : '숙소 사진', decoding: 'async' });
        const dots = h('div', { class: 'cv-dots' });
        const showSlide = n => {
          idx = (n + photos.length) % photos.length; img.src = d.urls[photos[idx]];
          dots.replaceChildren(...(photos.length > 1 ? photos.map((_, k) => h('button', { type: 'button', class: k === idx ? 'on' : '', 'aria-label': `${k + 1}번째 사진`, onclick: () => { stopAuto(); showSlide(k); } })) : []));
        };
        const removeCur = async () => {
          const p = photos[idx];
          if (!await ask({ title: '이 사진을 뺄까요?', body: '첫 화면에서 빠지고 사진 파일도 지워져요.', ok: '빼기' })) return;
          try { Object.assign(ev, await B.updateEvent(ev.id, { cover_photos: (ev.cover_photos || []).filter(x => x !== p) })); B.deletePhotos([p]).catch(() => {}); notify(); load(); }
          catch { msg.textContent = '빼지 못했어요.'; }
        };
        const stayBtn = stayLink ? h('a', { class: 'cv-staylink', href: stayLink, target: '_blank', rel: 'noopener noreferrer nofollow' }, `🏨 ${siteLabel(stayLink)}에서 숙소 보기 ↗`) : null;
        const photoEl = photos.length
          ? h('div', { class: 'cv-photo-wrap' }, img,
            photos.length > 1 ? h('button', { type: 'button', class: 'cv-nav prev', 'aria-label': '이전 사진', onclick: () => { stopAuto(); showSlide(idx - 1); } }, '‹') : null,
            photos.length > 1 ? h('button', { type: 'button', class: 'cv-nav next', 'aria-label': '다음 사진', onclick: () => { stopAuto(); showSlide(idx + 1); } }, '›') : null,
            dots, stayBtn)
          : h('div', { class: 'cv-map empty cv-photo-empty' }, h('span', { class: 'cv-map-ic', 'aria-hidden': 'true', text: '🏨' }),
            h('p', { text: canUp ? '예약한 숙소 사진을 올려 두면 여기 크게 떠요.' : '방장이 숙소 사진을 올리면 여기 떠요.' }),
            h('div', { class: 'row', style: 'justify-content:center' }, canUp ? upBtn('숙소 사진 올리기') : null, stayLink ? h('a', { class: 'btn small ghost', href: stayLink, target: '_blank', rel: 'noopener noreferrer nofollow' }, `${siteLabel(stayLink)}에서 보기 ↗`) : null));
        if (photos.length) {
          showSlide(0);
          if (photos.length > 1) slideTimer = setInterval(() => { if (!document.hidden && view_ === 'photo') showSlide(idx + 1); }, 4500);
          if (canUp) ctxMenu(photoEl, () => [
            { icon: '＋', label: '사진 더 올리기', disabled: photos.length >= 8, run: () => file.click() },
            { icon: '🗑', label: '이 사진 빼기', danger: true, run: removeCur },
          ]);
        }
        const wrap = h('div', { class: 'cv-media' });
        let view_ = photos.length ? 'photo' : 'map';
        const segP = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { stopAuto(); setView('photo'); } }, '🏨 숙소 사진');
        const segM = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { stopAuto(); setView('map'); } }, '🗺 지도');
        const setView = v => {
          view_ = v; wrap.dataset.view = v;
          segP.setAttribute('aria-pressed', String(v === 'photo')); segM.setAttribute('aria-pressed', String(v === 'map'));
        };
        const stopAuto = () => { clearInterval(coverTimer); coverTimer = 0; };
        wrap.append(...[
          h('div', { class: 'cv-seg', role: 'group', 'aria-label': '사진·지도 바꾸기' }, segP, segM),
          h('div', { class: 'cv-pane cv-pane-photo' }, photoEl),
          h('div', { class: 'cv-pane cv-pane-map' }, mapEl0),
          canUp && photos.length ? h('div', { class: 'cv-tools' }, photos.length < 8 ? upBtn('＋ 사진') : null, h('button', { class: 'btn small ghost', type: 'button', onclick: removeCur }, '이 사진 빼기')) : null,
          msg, file].filter(Boolean));
        setView(view_);
        // 사진과 지도가 둘 다 있으면 8초마다 번갈아 (움직임 줄이기 설정이면 안 함)
        if (photos.length && hasMap && !matchMedia('(prefers-reduced-motion: reduce)').matches)
          coverTimer = setInterval(() => { if (!document.hidden) setView(view_ === 'photo' ? 'map' : 'photo'); }, 8000);
        wrap.addEventListener('pointerdown', stopAuto);
        wrap.addEventListener('focusin', stopAuto);
        return wrap;
      }
      function render(d) {
        coverHost.replaceChildren(coverCard(d));
        guideHost.replaceChildren(guideCard(d));
        grid.replaceChildren(...(gate
          ? [lockCard(), h('div', { class: 'ov-side' }, ...[askDest ? whereCard(d.ideas, d.dvotes) : null, peopleCard()].filter(Boolean))]
          : [planCard(d.items, d.segs),
            h('div', { class: 'ov-side' }, ...[askDest ? whereCard(d.ideas, d.dvotes) : null, checkCard(d.checks)].filter(Boolean), moneyCard(d.exps), diaryCard(d.diary, d.urls, d.thumbs), peopleCard())]));
      }
      load();
    }

    // ═══════════════ 날짜 직접 정하기 (방장) ═══════════════
    // 추천 날짜와 상관없이 출발일·도착일을 골라 바로 확정. 날짜가 없으면 기간(며칠)만 정할 수도 있음.
    function directDates(onDone) {
      const base = ev.confirmed_start || (ev.date_mode === 'poll' && ev.start_date) || D.addDays(D.today(), 14);
      const st = h('input', { type: 'date', value: base, 'aria-label': '출발일' });
      const en = h('input', { type: 'date', value: ev.confirmed_end || D.addDays(base, days - 1), 'aria-label': '돌아오는 날' });
      const len = h('b', { class: 'dd-len' });
      let span = days;
      const count = () => (st.value && en.value && en.value >= st.value ? D.list(st.value, en.value).length : 0);
      const upd = () => { const n = count(); len.textContent = n ? D.nightsLabel(n) : '날짜를 확인해 주세요'; len.classList.toggle('bad', !n || n > 60); };
      st.addEventListener('input', () => { if (st.value) en.value = D.addDays(st.value, Math.max(1, span) - 1); upd(); });
      en.addEventListener('input', () => { span = count() || span; upd(); });
      upd();
      const err = h('p', { class: 'err-text', hidden: true });
      const fail = m => { err.textContent = m; err.hidden = false; };
      const ok = h('button', { class: 'btn primary small', type: 'button' }, ev.confirmed_start ? '이 날짜로 바꾸기' : '이 날짜로 확정');
      ok.onclick = async () => {
        err.hidden = true;
        const n = count();
        if (!n) return fail('돌아오는 날이 출발일보다 빠르지 않게 골라 주세요.');
        if (n > 60) return fail('여행은 최대 60일까지 정할 수 있어요.');
        ok.disabled = true;
        try { await B.updateEvent(ev.id, { confirmed_start: st.value, confirmed_end: en.value, trip_days: n }); U.askModeSoon(ev.id, st.value); notify(); onDone ? onDone() : U.route(); }
        catch (e) { fail('저장하지 못했어요: ' + e.message); ok.disabled = false; }
      };
      // 날짜는 아직인데 기간만 먼저 (일정표 뼈대가 이 일수로 만들어짐)
      const nd = h('input', { type: 'number', min: '1', max: '60', value: String(days), 'aria-label': '여행 일수', class: 'dd-days' });
      const lenOnly = ev.confirmed_start ? null : h('button', { class: 'btn small', type: 'button', onclick: async () => {
        err.hidden = true;
        const n = parseInt(nd.value, 10);
        if (!(n >= 1 && n <= 60)) return fail('여행 일수는 1~60일 사이로 적어 주세요.');
        try { await B.updateEvent(ev.id, { trip_days: n, default_nights: Math.min(n - 1, 59) }); notify(); onDone ? onDone() : U.route(); }
        catch (e) { fail('저장하지 못했어요: ' + e.message); }
      } }, '기간만 정하기');
      return h('div', { class: 'dd' },
        h('div', { class: 'dd-row' },
          h('label', { class: 'f' }, '출발일', st),
          h('span', { class: 'dd-arrow', 'aria-hidden': 'true', text: '→' }),
          h('label', { class: 'f' }, '돌아오는 날', en),
          h('div', { class: 'dd-sum' }, len, ok)),
        lenOnly ? h('div', { class: 'dd-row dd-alt' },
          h('span', { class: 'hint', text: '날짜는 아직이면' }), nd, h('span', { class: 'hint', text: '일짜리 여행으로' }), lenOnly) : null,
        err);
    }

    // ═══════════════ 날짜 ═══════════════
    function tabDates(inFocus) {
      const top = h('div', { style: 'display:grid;gap:16px' });
      const pollBox = h('div', { style: 'display:grid;gap:20px' });
      mount(top, pollBox);
      if (gate && !inFocus) top.append(h('div', { class: 'banner info' }, h('b', { text: '날짜부터 정해요. ' }),
        isOwner ? '날짜를 확정하면 일정표·준비물·정산·다이어리가 열려요.'
          : ev.date_mode === 'poll' && ev.start_date ? '아래에서 되는 날을 표시해 주세요. 방장이 날짜를 확정하면 일정표가 열려요.'
            : '방장이 날짜를 정하면 일정표가 열려요.'));
      if (ev.confirmed_start) {
        top.append(h('div', { class: 'banner info row', style: 'justify-content:space-between' },
          h('span', {}, h('b', { text: '여행 날짜 확정: ' }), D.rangeText(ev.confirmed_start, ev.confirmed_end),
            isOwner ? h('span', { class: 'hint' }, ' · ', settingsLink()) : null),
          h('a', { class: 'btn small', href: `#/e/${code}/plan` }, '일정표 짜러 가기')));
      }
      top.hidden = !top.firstChild;
      if (ev.date_mode === 'poll' && ev.start_date) {
        U.datePoll(code, justCreated, {
          mount: (...n) => pollBox.replaceChildren(...n), ev, members,
          direct: isOwner && !ev.confirmed_start ? () => h('section', { class: 'panel' },
            h('div', { class: 'panel-head' }, h('h2', { text: '날짜 직접 정하기' }), h('span', { class: 'hint', text: '추천에 없는 날짜도 돼요' })),
            directDates(() => go(`#/e/${code}/plan`))) : null,
          onChanged: (_e, goTab) => { if (goTab === 'plan') go(`#/e/${code}/plan`); else U.route(); },
        });
        return;
      }
      // 투표 없이 쓰는 여행: 날짜 확정 또는 투표 시작
      if (ev.confirmed_start) return;
      pollBox.append(h('section', { class: 'panel' },
        h('h2', { text: '아직 날짜를 정하지 않았어요' }),
        h('p', { class: 'sub', text: `${D.nightsLabel(days)} 여행이에요. 날짜를 바로 정하거나, 멤버들한테 되는 날을 물어보세요.` }),
        isOwner ? dateTools(() => go(`#/e/${code}/plan`)) : h('p', { class: 'hint', text: gate ? '날짜는 방장이 정해요.' : '날짜는 방장이 정해요. 일정표부터 먼저 짜도 돼요.' })));
    }
    function dateTools(onDone, pollFolded) {
      const ps = h('input', { type: 'date', id: 'dt-pstart', value: D.addDays(D.today(), 7) });
      const pe = h('input', { type: 'date', id: 'dt-pend', value: D.addDays(D.today(), 37) });
      const err = h('p', { class: 'err-text', hidden: true });
      const fail = m => { err.textContent = m; err.hidden = false; };
      const pollBtn = h('button', { class: 'btn small', type: 'button' }, ev.date_mode === 'poll' ? '이 기간으로 투표 다시 받기' : '이 기간으로 날짜 투표 시작');
      pollBtn.onclick = async () => {
        err.hidden = true;
        if (!ps.value || !pe.value || pe.value < ps.value) return fail('후보 기간을 확인해 주세요.');
        if (D.list(ps.value, pe.value).length > 93) return fail('후보 기간은 최대 93일까지예요.');
        pollBtn.disabled = true;
        try {
          await B.updateEvent(ev.id, { date_mode: 'poll', start_date: ps.value, end_date: pe.value, confirmed_start: null, confirmed_end: null, closed: false, default_nights: Math.min(days - 1, 59) });
          notify(); U.route();
        } catch (e) { fail('저장하지 못했어요: ' + e.message); pollBtn.disabled = false; }
      };
      const clearBtn = ev.confirmed_start ? h('button', { class: 'btn small ghost', type: 'button', onclick: async () => {
        await B.updateEvent(ev.id, { date_mode: 'undecided', confirmed_start: null, confirmed_end: null, trip_days: days }); notify(); U.route();
      } }, '날짜 미정으로 되돌리기') : null;
      const pollBody = [h('div', { class: 'grid2' }, h('label', { class: 'f' }, '후보 시작일', ps), h('label', { class: 'f' }, '후보 종료일', pe)),
        h('div', { class: 'row' }, pollBtn)];
      return h('div', { style: 'display:grid;gap:16px' },
        h('div', { class: 'ctrls' }, h('span', { class: 'eyebrow', text: ev.confirmed_start ? '날짜 바꾸기' : '날짜 바로 정하기' }),
          directDates(onDone),
          clearBtn ? h('div', { class: 'row' }, clearBtn) : null),
        pollFolded
          ? h('details', { class: 'ctrls fold' }, h('summary', {}, '멤버들에게 되는 날 다시 받기'), ...pollBody)
          : h('div', { class: 'ctrls' }, h('span', { class: 'eyebrow', text: '멤버들에게 되는 날 받기' }), ...pollBody),
        err);
    }

    // ═══════════════ 일정표 ═══════════════
    async function tabPlan() {
      const SEG_COLORS = { green: '초록', blue: '파랑', amber: '노랑', red: '빨강', purple: '보라', teal: '청록' };
      const SEG_VAR = { green: 'var(--ok)', blue: 'var(--accent)', amber: 'var(--maybe)', red: 'var(--no)', purple: '#7c5cd6', teal: '#1a9aa6' };
      const mode = MODES[ev.plan_mode] ? ev.plan_mode : 'free';
      const STEPS = [['all', '전체 보기'], ['skeleton', '① 뼈대 세우기'], ['fill', '② 일정 채우기']]
        .concat(mode === 'together' ? [['vote', '③ 후보 고르기']] : [], [['idea', '아이디어 보관함']]);

      // ── 보기 설정 (기기마다 기억)
      const PREF_KEY = 'eb-plan-view';
      const pref = Object.assign({ step: 'all', showMap: false, cost: true, details: true, hideDone: false, compact: false, mine: false },
        (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; } })());
      if (!STEPS.some(s => s[0] === pref.step)) pref.step = 'all';
      const savePref = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch {} };

      // ── 권한 (서버의 행 수준 보안과 같은 규칙)
      let items = [], segs = [], comments = [], votes = [];
      const zoneSegs = day => segs.filter(sg => sg.assignee && day != null && sg.start_day <= day && sg.end_day >= day);
      const canSkeleton = isOwner || mode === 'free';
      const canAddTo = day => isOwner || mode === 'free' || mode === 'together'
        || (mode === 'zones' && (day == null || zoneSegs(day).some(sg => sg.assignee === me.id)));
      const statusOf = x => (x.status === 'proposal' ? 'proposal' : 'set');
      const canEdit = x => isOwner || mode === 'free'
        || (mode === 'together' && statusOf(x) === 'proposal' && x.created_by === me.id)
        || (mode === 'zones' && canAddTo(x.day_index == null || x.day_index >= days ? null : x.day_index));
      const canDelete = x => isOwner || (x.created_by === me.id && canEdit(x));
      const dayKey = x => (x.day_index == null || x.day_index >= days ? null : x.day_index);
      const votesOf = x => votes.filter(v => v.item_id === x.id);
      const commentsOf = x => comments.filter(c => c.item_id === x.id).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

      const modeBox = h('section', { class: 'panel plan-mode' });
      const toolbar = h('div', { class: 'plan-toolbar', role: 'toolbar', 'aria-label': '일정표 도구' });
      const totalBox = h('div', { class: 'row', style: 'justify-content:space-between' });
      const segBox = h('div', { class: 'seg-editor' });
      const skeletonPanel = h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h2', { text: '여행 뼈대' }), h('span', { class: 'hint', text: '예: 1~3일차 서울, 3~5일차 부산' })),
        !canSkeleton ? h('p', { class: 'hint', text: '뼈대는 방장이 세워요.' }) : mode === 'zones' ? h('p', { class: 'hint', text: '구간마다 담당을 정하면 그 사람이 그 구간을 짜요.' }) : null,
        segBox);
      const grid = h('div', { class: 'plan-grid' });
      const ideaBox = h('div');
      const statsPanel = h('div', { class: 'panel' }, totalBox);
      const copyBtn = h('button', { class: 'btn small', type: 'button' }, '일정표 텍스트 복사');
      const icsBtn = h('button', { class: 'btn small', type: 'button', disabled: !ev.confirmed_start, title: ev.confirmed_start ? '시간을 적은 일정은 30분 전에 알림이 와요' : '날짜가 확정되면 쓸 수 있어요' }, '휴대폰 캘린더에 넣기');
      const copyFb = h('textarea', { class: 'copybox', readonly: true, hidden: true, 'aria-label': '복사할 일정표' });
      const toast = h('div', { class: 'plan-toast', role: 'status', 'aria-live': 'polite', hidden: true });
      const dock = h('div', { class: 'dock', role: 'toolbar', 'aria-label': '일정 만들기 도구' });
      const root = h('div', { class: 'plan-root' + (isOwner || mode !== 'owner' ? ' has-dock' : '') }, statsPanel, modeBox, toolbar, skeletonPanel, grid, ideaBox,
        h('div', { class: 'row', style: 'justify-content:flex-end' }, icsBtn, copyBtn),
        copyFb, toast, isOwner || mode !== 'owner' ? dock : null);
      mount(root);
      const outside = e => { const v = toolbar.querySelector('.pt-view[open]'); if (v && !v.contains(e.target)) v.open = false; };
      document.addEventListener('pointerdown', outside);
      addCleanup(() => document.removeEventListener('pointerdown', outside));
      let toastTimer = 0;
      const say = t => { toast.textContent = t; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 2600); };

      const openForms = new Set();
      const openThreads = new Set();
      const openRows = new Set(); // 휴대폰에서 탭해서 펼친 일정
      const touchUI = matchMedia('not ((hover: hover) and (pointer: fine))');
      // 마우스로 접힌 일정 위에 올리면: 펼친 높이를 미리 재서 가운데에서 위아래로 늘리고,
      // 위쪽 일정은 위로, 아래쪽 일정은 아래로 비켜서 가려지지 않게 함.
      // 목록 위·아래 여백을 넘는 만큼은 목록 아래쪽을 늘려서 (아래 내용이 부드럽게 내려감) 제목·버튼을 덮지 않음
      function hoverGrow(row) {
        let leaveT = 0;
        const list = () => row.parentNode;
        const reset = () => { row.classList.remove('hov'); row.style.height = row.style.marginTop = row.style.marginBottom = ''; };
        // 늘어나는 높이 G = 위로 up + 아래로 down + (여백이 모자란 만큼) extra.
        // 위 일정은 up 만큼 위로, 아래 일정은 down 만큼 아래로 비켜 서고, extra 는 실제 레이아웃이 늘어나 아래 내용이 부드럽게 내려감
        const grow = () => {
          const l = list(), G = +row.dataset.h1 - +row.dataset.h0;
          const lb = l.getBoundingClientRect();
          const prev = l.previousElementSibling, next = l.nextElementSibling;
          const body = l.closest('.day-body'), head = prev || (body && body.previousElementSibling);
          const roomUp = Math.max(0, lb.top - (head ? head.getBoundingClientRect().bottom : lb.top) - 4);
          const roomDown = Math.max(0, (next ? next.getBoundingClientRect().top : lb.bottom) - lb.bottom - 4);
          const up = Math.min(G / 2, roomUp), down = Math.min(G - up, roomDown);
          row.style.height = row.dataset.h1 + 'px';
          row.style.marginTop = -up + 'px'; row.style.marginBottom = -down + 'px';
          const all = [...l.children], me = all.indexOf(row);
          all.forEach((el, k) => { if (el !== row && el.classList.contains('item')) el.style.transform = `translateY(${k < me ? -up : down}px)`; });
        };
        row.addEventListener('mouseenter', () => {
          if (touchUI.matches || !row.closest('.day-sec.dense') || row.querySelector('.item-form') || row.classList.contains('thread-open')) return;
          clearTimeout(leaveT);
          if (!row.classList.contains('hov')) {
            const h0 = row.offsetHeight;
            const c = row.cloneNode(true); c.classList.add('hov', 'measure');
            c.style.cssText = `position:absolute;visibility:hidden;left:-9999px;top:0;width:${row.offsetWidth}px;height:auto;transform:none`;
            list().append(c); const h1 = c.offsetHeight; c.remove();
            row.dataset.h0 = h0; row.dataset.h1 = h1;
            row.style.height = h0 + 'px'; row.classList.add('hov');
            void row.offsetHeight; // 시작 높이를 확정한 뒤 늘림
          }
          grow();
        });
        const shrink = () => {
          const l = list(); if (!l) return;
          row.style.height = (+row.dataset.h0 || 0) + 'px'; row.style.marginTop = row.style.marginBottom = '0px';
          [...l.children].forEach(el => { if (el !== row && el.classList.contains('item') && !l.querySelector(':scope > .item.hov:hover')) el.style.transform = ''; });
        };
        row.addEventListener('mouseleave', () => {
          if (!row.classList.contains('hov')) return;
          shrink(); leaveT = setTimeout(reset, 430);
        });
        row.addEventListener('click', e => { if (e.target.closest('button, select, a')) { clearTimeout(leaveT); shrink(); reset(); } }, true);
      }
      const collapsed = new Set();
      let segFormOpen = false, drag = null, skOpen = false;
      let active = null; // 도구 막대로 일정을 넣을 날 ('0','1',…, 'idea')
      const addOpeners = new Map();
      const typing = () => { const a = document.activeElement; return !!(a && a.closest && a.closest('.thread form') && a.value); };
      async function load() {
        try {
          [items, segs, comments, votes] = await Promise.all([
            B.list('plan_items', ev.id), B.list('plan_segments', ev.id),
            B.list('plan_comments', ev.id).catch(() => []), B.list('plan_votes', ev.id).catch(() => [])]);
        } catch (e) { grid.replaceChildren(h('div', { class: 'banner err', text: '일정표를 불러오지 못했어요.' })); return; }
        await loadPhotoUrls();
        if (!stale()) render();
      }
      // 일정 사진: 비공개 저장소라 잠깐 쓰는 주소를 받아 둠
      const photoUrl = new Map();
      const photosOf = x => (Array.isArray(x.photos) ? x.photos : []).filter(p => photoUrl.has(p));
      async function loadPhotoUrls() {
        const need = [...new Set(items.flatMap(x => Array.isArray(x.photos) ? x.photos : []))].filter(p => !photoUrl.has(p));
        if (!need.length) return;
        try { const u = await B.photoUrls(need); Object.entries(u).forEach(([k, v]) => photoUrl.set(k, v)); } catch {}
      }
      refresh = async () => {
        if (openForms.size || segFormOpen || drag || typing()) return;
        // 방장이 방식을 바꿨으면 화면을 새로 그림
        try { const e2 = await B.getEvent(code); if (e2 && (e2.plan_mode || 'free') !== mode) { U.route(); return; } } catch {}
        load();
      };
      const put = (el, ...kids) => el.replaceChildren(...kids.flat().filter(k => k != null && k !== false));
      const sorted = arr => arr.slice().sort((a, b) => a.sort - b.sort);
      // 시간이 있으면 같은 날 일정 중 시간 순서에 맞는 자리, 없으면 맨 뒤
      function placeSort(dayIdx, time, selfId) {
        const arr = sorted(items.filter(x => (dayIdx == null ? dayKey(x) == null : x.day_index === dayIdx) && x.id !== selfId));
        if (!arr.length) return Date.now();
        if (!time) return arr[arr.length - 1].sort + 1000;
        const i = arr.findIndex(x => x.start_time && x.start_time.slice(0, 5) > time);
        if (i === -1) return arr[arr.length - 1].sort + 1000;
        if (i === 0) return arr[0].sort - 1000;
        return (arr[i - 1].sort + arr[i].sort) / 2;
      }
      async function nudge(x, dir) {
        const arr = sorted(items.filter(y => dayKey(y) === dayKey(x)));
        const i = arr.findIndex(y => y.id === x.id), j = i + dir;
        if (j < 0 || j >= arr.length) return;
        const other = arr[j];
        if (!canEdit(other)) { say('다른 사람이 맡은 일정과는 자리를 바꿀 수 없어요.'); return; }
        let a = other.sort, b = x.sort;
        if (a === b) { a = x.sort + dir; }
        try {
          Object.assign(x, await B.update('plan_items', x.id, { sort: a }));
          Object.assign(other, await B.update('plan_items', other.id, { sort: b }));
          notify(); render();
          const g = grid.parentNode.querySelector(`[data-grip="${x.id}"]`); if (g) g.focus();
        } catch { say('순서를 바꾸지 못했어요.'); }
      }
      const segRange = sg => sg.start_day === sg.end_day ? `${sg.start_day + 1}일차` : `${sg.start_day + 1}~${sg.end_day + 1}일차`;
      const segDates = sg => (ev.confirmed_start ? ' · ' + (sg.start_day === sg.end_day ? D.short(dayDate(sg.start_day)) : `${D.short(dayDate(sg.start_day))}~${D.short(dayDate(sg.end_day))}`) : '');
      const visSegs = () => segs.filter(sg => sg.start_day < days).map(sg => ({ ...sg, end_day: Math.min(sg.end_day, days - 1) }))
        .sort((a, b) => a.start_day - b.start_day || a.end_day - b.end_day || a.sort - b.sort);
      const ago = iso => {
        const t = new Date(iso), s = (Date.now() - t) / 1000;
        if (s < 60) return '방금'; if (s < 3600) return `${Math.floor(s / 60)}분 전`; if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
        return `${t.getMonth() + 1}/${t.getDate()}`;
      };

      // ═════ 계획 방식
      function myRole() {
        if (isOwner) return {
          owner: '일정을 짜 두면 멤버들이 댓글로 의견을 남겨요.',
          together: '후보 중 괜찮은 걸 "확정"하면 일정에 들어가요. 방장이 넣은 일정은 바로 확정이에요.',
          zones: '"여행 뼈대"에서 구간마다 담당을 정해 주세요. 담당자는 자기 구간만 짤 수 있어요.',
          free: '누구나 고칠 수 있어요.',
        }[mode];
        if (mode === 'owner') return '일정은 방장이 짜요. 하고 싶은 말은 댓글로 남겨 주세요.';
        if (mode === 'together') return '가고 싶은 곳을 후보로 올리고, 괜찮은 후보엔 👍 눌러 주세요. 확정은 방장이 해요.';
        if (mode === 'zones') {
          const mine = visSegs().filter(sg => sg.assignee === me.id);
          return mine.length ? `내 담당: ${mine.map(sg => `${sg.name}(${segRange(sg)})`).join(', ')} · 다른 구간은 댓글만 달 수 있어요.`
            : '아직 맡은 구간이 없어요. 방장이 구역을 나누면 여기 표시돼요.';
        }
        return '누구나 뼈대부터 일정까지 짤 수 있어요.';
      }
      function renderMode() {
        // 처음 한 번만 여기서 고르고, 그 뒤로는 한 줄 요약 (바꾸기는 멤버·설정에서)
        if (isOwner && !modeSet() && !needRecheck() && !items.length && !segs.length) {
          modeBox.className = 'panel plan-mode';
          put(modeBox,
            h('div', {}, h('div', { class: 'eyebrow', text: '먼저 정해 주세요' }), h('h2', { text: '계획을 어떻게 짤까요?' })),
            modeCards(mode, async k => {
              try { askDestNext(); if (k !== mode) await B.updateEvent(ev.id, { plan_mode: k }); markModeSet(); ev.plan_mode = k; notify(); U.route(); }
              catch (e) { say('방식을 바꾸지 못했어요: ' + e.message); }
            }),
            h('p', { class: 'hint', text: '나중에 멤버·설정에서 바꿀 수 있어요.' }));
          return;
        }
        modeBox.className = 'pm-line';
        put(modeBox,
          h('span', { class: 'pm-tag', title: MODES[mode].desc, text: MODES[mode].name }),
          h('span', { class: 'pm-role', text: myRole() }),
          isOwner ? settingsLink('방식 바꾸기') : null);
      }

      // ═════ 도구 막대: 단계 버튼, 일차 바로가기, 보기 설정
      function renderToolbar() {
        const stepBtns = STEPS.map(([k, label]) => h('button', {
          type: 'button', class: 'pt-step', 'aria-pressed': String(pref.step === k),
          onclick: () => { pref.step = k; savePref(); render(); }
        }, label));
        const jump = pref.step === 'skeleton' || pref.step === 'idea' ? null : h('div', { class: 'pt-days' },
          [...Array(days).keys()].map(i => {
            const n = items.filter(x => x.day_index === i).length;
            return h('button', { type: 'button', class: 'pt-day' + (n ? '' : ' empty'), 'aria-current': active === String(i) ? 'true' : null, title: dayLabel(i), onclick: () => {
              collapsed.delete(String(i)); render(); setActive(String(i), true);
            } }, `${i + 1}일차`, dayDate(i) ? h('span', { class: 'pt-date', text: D.short(dayDate(i)) }) : null, n ? h('small', { text: String(n) }) : null);
          }));
        const opt = (k, label) => {
          const c = h('input', { type: 'checkbox' }); c.checked = !!pref[k];
          c.onchange = () => { pref[k] = c.checked; savePref(); render(); };
          return h('label', { class: 'pt-opt' }, c, label);
        };
        const view = h('details', { class: 'pt-view' },
          h('summary', {}, '보기 설정'),
          h('div', { class: 'pt-menu' },
            opt('details', '장소·메모·링크'), opt('cost', '비용'),
            opt('compact', '한 줄로 간단히'), opt('hideDone', '다 한 일정 숨기기'),
            mode === 'zones' ? opt('mine', '내 구간 말고는 흐리게') : null,
            h('div', { class: 'pt-menu-row' },
              h('button', { type: 'button', class: 'btn small ghost', onclick: () => { collapsed.clear(); render(); } }, '모두 펼치기'),
              h('button', { type: 'button', class: 'btn small ghost', onclick: () => { for (let i = 0; i < days; i++) collapsed.add(String(i)); render(); } }, '모두 접기'))));
        const wasOpen = toolbar.querySelector('.pt-view') && toolbar.querySelector('.pt-view').open;
        if (wasOpen) view.open = true;
        // 지도는 기본으로 꺼 두고, 묻히지 않게 눈에 띄는 버튼으로 켜고 끔 (처음 한 번은 반짝임)
        let seen = true; try { seen = !!localStorage.getItem('eb-map-toggle-seen'); } catch {}
        const mapT = h('button', { type: 'button', class: 'pt-map' + (pref.showMap ? ' on' : '') + (seen ? '' : ' hint'), 'aria-pressed': String(!!pref.showMap),
          onclick: () => { pref.showMap = !pref.showMap; savePref(); try { localStorage.setItem('eb-map-toggle-seen', '1'); } catch {} render(); } },
          h('span', { 'aria-hidden': 'true', text: '🗺' }), h('span', { class: 'pt-map-t', text: pref.showMap ? '지도 켜짐' : '지도 보기' }), h('span', { class: 'pt-map-sw', 'aria-hidden': 'true' }));
        put(toolbar, h('div', { class: 'pt-top' }, h('div', { class: 'pt-steps' }, stepBtns), h('div', { class: 'pt-right' }, mapT, view)), jump);
      }

      // ═════ 도구 막대(아래): 고른 날에 종류별로 하나씩 추가 — 설문지 만들 듯이
      const DOCK_CATS = [['sight', '관광'], ['food', '식사'], ['move', '이동'], ['stay', '숙소'], ['activity', '활동'], ['shop', '쇼핑'], ['etc', '기타']];
      const dockKeys = () => [...Array(days).keys()].map(String).concat('idea');
      function setActive(key, scroll) {
        active = key;
        root.querySelectorAll('.day-sec[data-day-sec]').forEach(sec => sec.classList.toggle('active', sec.dataset.daySec === key));
        toolbar.querySelectorAll('.pt-day').forEach((b, i) => b.setAttribute('aria-current', String(String(i) === key)));
        renderDock();
        if (scroll) {
          const sec = root.querySelector(`[data-day-sec="${key}"]`);
          if (sec) { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); sec.classList.add('flash'); setTimeout(() => sec.classList.remove('flash'), 900); }
        }
      }
      function openAdd(key, cat) {
        const dayIdx = key === 'idea' ? null : +key;
        if (!canAddTo(dayIdx)) return;
        let changed = false;
        if (pref.step === 'skeleton' || (pref.step === 'idea' && key !== 'idea')) { pref.step = 'all'; savePref(); changed = true; }
        if (collapsed.has(key)) { collapsed.delete(key); changed = true; }
        if (changed) render();
        const fn = addOpeners.get(key); if (fn) fn(cat);
      }
      function renderDock() {
        if (!dock.isConnected && !root.contains(dock)) return;
        const keys = dockKeys();
        if (!keys.includes(active)) active = keys.find(k => canAddTo(k === 'idea' ? null : +k)) || '0';
        const idx = keys.indexOf(active);
        const dayIdx = active === 'idea' ? null : +active;
        const allowed = canAddTo(dayIdx);
        const label = active === 'idea' ? '아이디어 보관함' : dayLabel(dayIdx);
        const why = mode === 'owner' ? '방장만 일정을 넣을 수 있어요' : '내 담당 구간이 아니에요';
        const move = d => setActive(keys[(idx + d + keys.length) % keys.length], true);
        const asProp = mode === 'together' && !isOwner;
        put(dock,
          h('div', { class: 'dock-target' },
            h('button', { type: 'button', class: 'dock-nav', 'aria-label': '이전 날', title: '이전 날', onclick: () => move(-1) }, '‹'),
            h('button', { type: 'button', class: 'dock-where', title: '이 날로 이동', onclick: () => setActive(active, true) },
              h('small', { text: allowed ? (asProp ? '여기에 후보 올리기' : '여기에 추가') : why }), h('b', { text: label })),
            h('button', { type: 'button', class: 'dock-nav', 'aria-label': '다음 날', title: '다음 날', onclick: () => move(1) }, '›')),
          h('div', { class: 'dock-adds' },
            DOCK_CATS.map(([k, n]) => h('button', {
              type: 'button', class: 'dock-btn', disabled: !allowed, title: allowed ? `${label}에 ${n} 추가` : why, onclick: () => openAdd(active, k)
            }, h('i', { class: 'dk cat-' + k }), n))),
          allowed ? h('div', { class: 'dock-map' }, mapSwitch(newMap, v => {
            setNewMap(v);
            say(v ? '이제부터 올리는 일정은 지도에 보여요' : '이제부터 올리는 일정은 지도에 안 보여요');
          }, on => on ? '지도 켬' : '지도 끔')) : null,
          canSkeleton ? h('div', { class: 'dock-more' },
            h('button', { type: 'button', class: 'dock-btn', disabled: active === 'idea', title: '이 날부터 지역 구간 추가', onclick: () => openSegForm(null, dayIdx) }, h('i', { class: 'dk dk-seg' }), '지역')) : null);
      }

      function render() {
        U.tip.hide();
        const total = items.reduce((s, x) => s + (statusOf(x) === 'set' ? x.cost || 0 : 0), 0);
        const done = items.filter(x => x.done).length;
        const props = items.filter(x => statusOf(x) === 'proposal').length;
        totalBox.replaceChildren(
          h('div', {}, h('div', { class: 'eyebrow', text: '일정표' }), h('h2', { text: `${D.nightsLabel(days)} · 일정 ${items.length - props}개` + (props ? ` · 후보 ${props}개` : '') })),
          h('div', { class: 'stats' },
            h('span', {}, '예상 비용 ', h('b', { text: won(total) })),
            members.length > 1 ? h('span', {}, '1인당 ', h('b', { text: won(Math.round(total / members.length)) })) : null,
            h('span', {}, '완료 ', h('b', { text: `${done}/${items.length}` }))));
        renderMode();
        renderToolbar();
        renderDock();
        renderSegEditor();
        const st = pref.step;
        root.classList.toggle('plan-compact', !!pref.compact || st === 'skeleton');
        root.classList.toggle('no-cost', !pref.cost);
        root.classList.toggle('no-details', !pref.details);
        skeletonPanel.hidden = !(st === 'all' || st === 'skeleton');
        grid.hidden = st === 'idea';
        ideaBox.hidden = !(st === 'all' || st === 'idea' || st === 'vote');
        // 일차 + 구간 띠
        const vs = visSegs();
        const startsAt = new Set(vs.map(sg => sg.start_day));
        const kids = [];
        vs.forEach((sg, k) => {
          const sameStartBefore = vs.slice(0, k).filter(x => x.start_day === sg.start_day).length;
          const prev = vs.slice(0, k).reverse().find(x => x.start_day < sg.start_day && x.end_day >= sg.start_day);
          const bandStyle = `grid-row:${sg.start_day + 1} / ${sg.end_day + 2}` + (prev ? `;--sc-prev:${SEG_VAR[prev.color]}` : '');
          kids.push(h('div', { class: `seg-band seg-${sg.color}` + (prev ? ' after' : ''), style: bandStyle },
            h('span', { class: 'seg-label', style: sameStartBefore ? `left:${12 + sameStartBefore * 140}px` : null },
              h('i', { class: 'seg-dot' }), h('b', { text: sg.name }), h('span', { text: segRange(sg) + segDates(sg) }),
              sg.assignee && mode === 'zones' ? h('span', { class: 'seg-who', text: '담당 ' + memberName(sg.assignee) }) : null)));
        });
        for (let i = 0; i < days; i++) {
          const here = vs.filter(sg => sg.start_day <= i && sg.end_day >= i);
          const sec = daySection(i, dayItems(i), here);
          sec.style.gridRow = String(i + 1);
          if (startsAt.has(i)) sec.classList.add('seg-start');
          if (here.length) sec.classList.add('in-seg');
          if (pref.mine && mode === 'zones' && !isOwner && !here.some(sg => sg.assignee === me.id)) sec.classList.add('dim');
          kids.push(sec);
        }
        grid.replaceChildren(...kids);
        ideaBox.replaceChildren(daySection(null, dayItems(null), []));
      }
      function dayItems(i) {
        let arr = items.filter(x => dayKey(x) === i);
        if (pref.hideDone) arr = arr.filter(x => !x.done);
        if (pref.step === 'vote') return arr.filter(x => statusOf(x) === 'proposal').sort((a, b) => votesOf(b).length - votesOf(a).length || a.sort - b.sort);
        return sorted(arr);
      }

      function segChip(sg, i, el) {
        if (canSkeleton) ctxMenu(el, () => [
          { icon: '✎', label: '구간 고치기', run: () => openSegForm(sg) },
          { icon: '+', label: `${i + 1}일차부터 새 구간`, run: () => openSegForm(null, i) },
          '-',
          (isOwner || sg.created_by === me.id) ? { icon: '🗑', label: '구간 삭제', danger: true, run: async () => {
            if (!await ask({ title: `'${sg.name}' 구간을 지울까요?`, body: '안에 넣은 일정은 그대로 남아요.' })) return;
            try { await B.remove('plan_segments', sg.id); segs = segs.filter(x => x.id !== sg.id); notify(); render(); } catch { say('구간을 지우지 못했어요.'); }
          } } : null,
        ]);
        return el;
      }
      function renderSegEditor() {
        const vs = visSegs();
        const out = segs.filter(sg => sg.start_day >= days);
        // 아직 구간이 하나도 없으면 날짜별 빈 줄 대신 한 줄 안내만 (보고 싶을 때 펼침)
        const collapse = !segs.length && !segFormOpen && !skOpen && mode !== 'zones' && pref.step !== 'skeleton';
        skeletonPanel.classList.toggle('sk-empty', collapse);
        if (collapse) {
          put(segBox, h('div', { class: 'sk-oneline' },
            h('span', { class: 'hint', text: canSkeleton ? '여러 지역을 도는 여행이면 일차별로 지역을 나눠 두세요. (선택)' : '아직 지역을 나누지 않았어요.' }),
            canSkeleton ? h('button', { type: 'button', class: 'btn small', onclick: () => { skOpen = true; renderSegEditor(); } }, '+ 지역 나누기') : null));
          return;
        }
        const rows = [...Array(days).keys()].map(i => {
          const here = vs.filter(sg => sg.start_day <= i && sg.end_day >= i);
          return h('li', { class: 'sk-row' + (here.length ? '' : ' empty') },
            h('div', { class: 'sk-day' }, h('b', { text: `${i + 1}일차` }), dayDate(i) ? h('span', { text: D.short(dayDate(i)) }) : null),
            h('div', { class: 'sk-segs' },
              here.length ? here.map(sg => segChip(sg, i, h(canSkeleton ? 'button' : 'span', {
                type: canSkeleton ? 'button' : null, class: `sk-seg seg-${sg.color}` + (sg.start_day === i ? ' first' : '') + (sg.end_day === i ? ' last' : ''),
                title: canSkeleton ? `${sg.name} 고치기` : sg.name, onclick: canSkeleton ? () => openSegForm(sg) : null
              }, h('i', { class: 'seg-dot' }), h('b', { text: sg.name }),
                sg.start_day === i ? h('span', { text: segRange(sg) }) : h('span', { text: '이어서' }),
                sg.assignee && mode === 'zones' ? h('span', { class: 'seg-who', text: '담당 ' + memberName(sg.assignee) }) : null)))
                : h('span', { class: 'hint', text: canSkeleton ? '지역 미정' : '미정' })),
            canSkeleton ? h('button', { type: 'button', class: 'btn small ghost sk-add', title: `${i + 1}일차부터 구간 추가`, onclick: () => openSegForm(null, i) }, '+ 지역') : null);
        });
        put(segBox,
          h('ol', { class: 'sk-list' }, rows),
          out.length ? h('div', { class: 'seg-chips' }, h('span', { class: 'hint', text: '여행 기간 밖 구간:' }), out.map(sg => h('button', { type: 'button', class: `seg-chip seg-${sg.color} out`, onclick: canSkeleton ? () => openSegForm(sg) : null }, h('i', { class: 'seg-dot' }), h('b', { text: sg.name }), h('span', { text: segRange(sg) })))) : null);
      }
      function openSegForm(sg, startDay) {
        segFormOpen = true;
        if (pref.step !== 'all' && pref.step !== 'skeleton') { pref.step = 'skeleton'; savePref(); render(); }
        const used = new Set(segs.map(x => x.color));
        let color = sg ? sg.color : (Object.keys(SEG_COLORS).find(c => !used.has(c)) || 'green');
        const lastEnd = segs.reduce((m, x) => Math.max(m, x.end_day), -1);
        const nm = h('input', { type: 'text', maxlength: '20', placeholder: '예: 서울, 부산, 제주 동쪽', value: sg ? sg.name : '' });
        const opt = sel => [...Array(days).keys()].map(d => { const o = h('option', { value: String(d), text: dayLabel(d) }); if (d === sel) o.selected = true; return o; });
        const s0 = startDay != null ? startDay : Math.max(0, Math.min(lastEnd, days - 1));
        const from = h('select', {}, opt(sg ? Math.min(sg.start_day, days - 1) : s0));
        const to = h('select', {}, opt(sg ? Math.min(sg.end_day, days - 1) : (startDay != null ? startDay : Math.min(days - 1, Math.max(0, lastEnd) + 2))));
        const who = h('select', {}, h('option', { value: '', text: '담당 없음' }), members.map(m => h('option', { value: m.user_id, text: m.display_name })));
        who.value = sg && sg.assignee ? sg.assignee : '';
        const sw = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': '구간 색' });
        const drawSw = () => sw.replaceChildren(...Object.entries(SEG_COLORS).map(([k, v]) => h('button', {
          type: 'button', role: 'radio', class: `swatch seg-${k}`, 'aria-checked': String(color === k), 'aria-label': v, title: v,
          onclick: () => { color = k; drawSw(); }
        })));
        drawSw();
        const err = h('p', { class: 'err-text', hidden: true });
        const save = h('button', { class: 'btn primary small', type: 'submit' }, sg ? '저장' : '추가');
        const close = () => { segFormOpen = false; render(); };
        const f = h('form', { class: 'item-form', novalidate: true },
          h('div', { class: 'grid-form' },
            h('label', { class: 'f wide' }, '구간 이름', nm),
            h('label', { class: 'f' }, '시작', from),
            h('label', { class: 'f' }, '끝', to),
            mode === 'zones' || (sg && sg.assignee) ? h('label', { class: 'f wide' }, '이 구간 담당', who) : null),
          h('div', { class: 'ctrls' }, h('span', { class: 'eyebrow', text: '색' }), sw),
          err, h('div', { class: 'row' }, save, h('button', { class: 'btn small ghost', type: 'button', onclick: close }, '취소'),
            sg && (isOwner || sg.created_by === me.id) ? h('button', { class: 'btn small ghost danger', type: 'button', style: 'margin-left:auto', onclick: async () => {
              if (!await ask({ title: `'${sg.name}' 구간을 지울까요?`, body: '안에 넣은 일정은 그대로 남아요.' })) return;
              try { await B.remove('plan_segments', sg.id); segs = segs.filter(x => x.id !== sg.id); notify(); close(); } catch { say('구간을 지우지 못했어요.'); }
            } }, '이 구간 삭제') : null));
        f.addEventListener('submit', async e => {
          e.preventDefault(); err.hidden = true;
          const name = nm.value.trim();
          const sd = parseInt(from.value, 10), ed = parseInt(to.value, 10);
          if (!name) { err.textContent = '구간 이름을 적어 주세요.'; err.hidden = false; return; }
          if (ed < sd) { err.textContent = '끝나는 날이 시작하는 날보다 빨라요.'; err.hidden = false; return; }
          save.disabled = true;
          try {
            const row = { name, start_day: sd, end_day: ed, color };
            if (mode === 'zones' || (sg && sg.assignee)) row.assignee = who.value || null;
            if (sg) Object.assign(sg, await B.update('plan_segments', sg.id, row));
            else segs.push(await B.insert('plan_segments', { ...row, event_id: ev.id, sort: Date.now() }));
            notify(); close();
          } catch (ex) { err.textContent = '저장하지 못했어요: ' + ex.message; err.hidden = false; save.disabled = false; }
        });
        segBox.replaceChildren(f);
        f.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setTimeout(() => nm.focus({ preventScroll: true }), 0);
      }

      // ═════ 일차 한 칸 (일정 목록 + 지도)
      const mapSel = new Map(); // 일차마다 지금 지도에 띄운 일정
      const mapView = new Map(); // 일차마다 고른 보기 ('map' | 'photo')
      function daySection(i, arr, here) {
        const key = i == null ? 'idea' : String(i);
        const isCollapsed = collapsed.has(key);
        const places = arr.filter(x => statusOf(x) === 'set').map(x => x.place).filter(Boolean);
        const cost = arr.reduce((s, x) => s + (statusOf(x) === 'set' ? x.cost || 0 : 0), 0);
        const addBox = h('div');
        const allowed = canAddTo(i);
        const addLabel = mode === 'together' && !isOwner ? '+ 후보 올리기' : '+ 일정 추가';
        const addBtn = allowed && pref.step !== 'skeleton' ? h('button', { class: 'btn small', type: 'button', onclick: () => { addBox.replaceChildren(itemForm(null, i, addBox)); addBtn.hidden = true; } }, addLabel) : null;
        if (addBtn) addBox.addEventListener('formclosed', () => { addBtn.hidden = false; });
        const zone = zoneSegs(i);
        const tags = here.length ? h('span', { class: 'day-segs' }, here.flatMap((sg, k) => [k ? h('span', { class: 'arrow', text: '→' }) : null, h('span', { class: `seg-tag seg-${sg.color}`, text: sg.name })])) : null;
        const whoTag = mode === 'zones' && i != null ? h('span', { class: 'zone-tag' + (zone.some(sg => sg.assignee === me.id) ? ' me' : ''), text: zone.length ? '담당 ' + [...new Set(zone.map(sg => memberName(sg.assignee)))].join(', ') : '담당 없음' }) : null;
        // 지도: 장소나 지도 링크가 있는 일정만 번호를 붙여 옆에 띄움
        const pins = pref.showMap && pref.step !== 'skeleton' ? arr.map(x => ({ x, t: mapShared(x) || x.created_by === me.id ? mapTarget(x) : null, ph: photosOf(x) })).filter(p => p.t || p.ph.length) : [];
        const pinNo = new Map(pins.map((p, k) => [p.x.id, k + 1]));
        const list = h('ol', { class: 'items', 'data-day': key });
        let mapBox = null, show = null;
        if (pins.length && !isCollapsed) {
          const frame = h('iframe', { class: 'map-iframe', loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade', allowfullscreen: true });
          // 사진이 있는 일정은 '지도/사진' 버튼으로만 바꿔 봄 (자동으로 넘어가지 않음)
          const img = h('img', { class: 'mf-img', alt: '' });
          const pPrev = h('button', { type: 'button', class: 'cv-nav prev', 'aria-label': '이전 사진' }, '‹');
          const pNext = h('button', { type: 'button', class: 'cv-nav next', 'aria-label': '다음 사진' }, '›');
          const pCount = h('span', { class: 'mf-count' });
          const photoPane = h('div', { class: 'mf-photo' }, img, pPrev, pNext, pCount);
          const segMap = h('button', { type: 'button' }, '🗺 지도'), segPh = h('button', { type: 'button' }, '📷 사진');
          const seg = h('div', { class: 'mf-seg', role: 'group', 'aria-label': '지도/사진' }, segMap, segPh);
          const media = h('div', { class: 'map-frame', 'data-view': 'map' }, frame, photoPane, seg);
          let cur = null, phIdx = 0, want = mapView.get(key) || 'map'; // 사용자가 고른 보기는 다시 그려도 유지
          const setView = v => {
            media.dataset.view = v;
            segMap.setAttribute('aria-pressed', String(v === 'map')); segPh.setAttribute('aria-pressed', String(v === 'photo'));
          };
          const drawPhoto = () => {
            const ph = cur ? cur.ph : []; if (!ph.length) return;
            phIdx = (phIdx + ph.length) % ph.length;
            img.src = photoUrl.get(ph[phIdx]); img.alt = `${cur.x.title} 사진 ${phIdx + 1}`;
            pCount.textContent = ph.length > 1 ? `${phIdx + 1} / ${ph.length}` : '';
            pPrev.hidden = pNext.hidden = ph.length < 2;
          };
          const pick = v => { want = v; mapView.set(key, v); setView(v); if (v === 'photo') drawPhoto(); };
          segMap.onclick = () => pick('map');
          segPh.onclick = () => pick('photo');
          pPrev.onclick = () => { phIdx--; drawPhoto(); };
          pNext.onclick = () => { phIdx++; drawPhoto(); };
          const tabs = h('div', { class: 'map-tabs', role: 'tablist', 'aria-label': (i == null ? '보관함' : dayLabel(i)) + ' 장소' },
            pins.map((p, k) => h('button', { type: 'button', role: 'tab', class: 'map-tab', 'data-id': String(p.x.id), title: p.t.q, onclick: () => show(p.x.id, true) },
              h('b', { class: 'pin-no cat-' + p.x.category, text: String(k + 1) }), h('span', { text: p.x.title }), p.ph.length ? h('small', { class: 'tab-ph', 'aria-label': `사진 ${p.ph.length}장`, text: '📷' }) : null)));
          const card = h('div', { class: 'map-card', 'aria-live': 'polite' });
          show = (id, user) => {
            const p = pins.find(q => String(q.x.id) === String(id)) || pins[0];
            const x = p.x, n = pinNo.get(x.id), info = p.t ? p.t.info : null, link = safeUrl(x.link);
            mapSel.set(key, x.id);
            if (p.t) {
              const url = embedUrl(p.t.embed);
              if (frame.getAttribute('src') !== url) frame.setAttribute('src', url);
              frame.title = `${x.title} 위치 지도`;
            }
            if (cur !== p) { cur = p; phIdx = 0; }
            media.classList.toggle('has-photo', p.ph.length > 0); media.classList.toggle('no-map', !p.t);
            // 장소가 없으면 사진, 사진이 없으면 지도, 둘 다 있으면 사용자가 고른 보기 그대로
            setView(!p.t ? 'photo' : (want === 'photo' && p.ph.length ? 'photo' : 'map'));
            if (p.ph.length) drawPhoto();
            tabs.querySelectorAll('.map-tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.id === String(x.id))));
            list.querySelectorAll(':scope > .item').forEach(li => li.classList.toggle('on-map', li.dataset.id === String(x.id)));
            card.replaceChildren(...[
              h('div', { class: 'mc-head' },
                h('b', { class: 'pin-no cat-' + x.category, text: String(n) }),
                x.start_time ? h('span', { class: 'time', text: x.start_time.slice(0, 5) }) : null,
                h('span', { class: 'cat cat-' + x.category, text: CATS[x.category] || '기타' }),
                statusOf(x) === 'proposal' ? h('span', { class: 'prop-tag', text: '후보' }) : null,
                h('b', { class: 'mc-title', text: x.title })),
              (x.place || p.t) ? h('div', { class: 'mc-place', text: x.place || p.t.q }) : null,
              (x.cost || x.memo) ? h('div', { class: 'mc-meta' },
                x.cost ? h('span', { text: won(x.cost) }) : null,
                x.memo ? h('span', { class: 'memo', text: x.memo }) : null) : null,
              h('div', { class: 'mc-links' },
                info && link ? h('a', { href: link, target: '_blank', rel: 'noopener noreferrer nofollow', class: `maplink own mk-${info.kind}` }, h('i'), `올려 둔 ${MAPS[info.kind].label} 링크`) : null,
                p.t ? mapBtns(p.t.q) : null)].filter(Boolean));
            if (user) {
              const tab = tabs.querySelector('[aria-selected="true"]');
              if (tab) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              if (matchMedia('(max-width: 899px)').matches) mapBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
          };
          // 핀이 하나면 위 탭과 아래 설명 칸은 왼쪽 일정과 같은 내용이라 숨김
          mapBox = h('aside', { class: 'day-map' + (pins.length === 1 ? ' single' : '') }, tabs, media, card);
        }
        list.append(...arr.map(x => itemRow(x, pinNo.get(x.id), show)));
        const emptyText = pref.step === 'vote' ? '아직 올라온 후보가 없어요.'
          : i == null ? '가고 싶은 곳, 먹고 싶은 걸 적어 두세요.' : '아직 일정이 없어요.';
        const lockHint = !allowed && pref.step !== 'skeleton' ? h('p', { class: 'hint lock', text:
          mode === 'owner' ? '방장이 짜는 일정이에요.'
          : zone.length ? `${[...new Set(zone.map(sg => memberName(sg.assignee)))].join(', ')} 담당`
          : '아직 담당자가 없어요.' }) : null;
        const main = h('div', { class: 'day-main' },
          list, arr.length ? null : h('p', { class: 'hint empty-hint', text: emptyText }),
          lockHint,
          h('div', { class: 'row' }, addBtn,
            places.length >= 2 && pref.step !== 'skeleton' ? h('a', { class: 'btn small ghost', href: routeUrl(places.slice(0, 10)), target: '_blank', rel: 'noopener noreferrer', title: '구글 지도에서 순서대로 길찾기' }, '하루 동선 길찾기') : null),
          addBox);
        if (show) show(mapSel.get(key));
        const nItems = arr.length;
        const toggle = h('button', { type: 'button', class: 'btn small ghost fold', 'aria-expanded': String(!isCollapsed), title: isCollapsed ? '펼치기' : '접기',
          onclick: () => { if (collapsed.has(key)) collapsed.delete(key); else collapsed.add(key); render(); } }, isCollapsed ? `펼치기 (${nItems})` : '접기');
        addOpeners.set(key, cat => {
          addBox.querySelectorAll('form').forEach(f0 => openForms.delete(f0));
          addBox.replaceChildren(itemForm(null, i, addBox, cat)); if (addBtn) addBtn.hidden = true;
          addBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
        });
        const head = h('div', { class: 'panel-head' },
          h('div', { class: 'row', style: 'gap:8px' }, h('h3', { text: i == null ? '아이디어 보관함' : dayLabel(i) }), tags, whoTag),
          h('div', { class: 'row', style: 'gap:6px' },
            h('span', { class: 'hint day-cost', text: i == null ? '날짜를 정하지 않은 후보들' : (cost ? won(cost) : '') }), toggle));
        // 일차 제목 줄 우클릭: 추가 · 접기 · 동선 · 복사
        ctxMenu(head, () => [
          addBtn && !addBtn.hidden ? { icon: '＋', label: addBtn.textContent.trim().replace(/^[+＋]\s*/, ''), run: () => { if (collapsed.has(key)) { collapsed.delete(key); render(); setTimeout(() => { const o = addOpeners.get(key); if (o) o(); }); } else addBtn.click(); } } : null,
          { icon: isCollapsed ? '▾' : '▸', label: isCollapsed ? '펼치기' : '접기', run: () => toggle.click() },
          places.length >= 2 && pref.step !== 'skeleton' ? { icon: '🧭', label: '하루 동선 길찾기', run: () => window.open(routeUrl(places.slice(0, 10)), '_blank', 'noopener') } : null,
          arr.length ? { icon: '📋', label: '이 날 일정 복사', run: () => U.copyQuiet([i == null ? '아이디어 보관함' : dayLabel(i), ...arr.map(x => '· ' + [x.start_time ? x.start_time.slice(0, 5) : '', x.title].filter(Boolean).join(' '))].join('\n')) } : null,
        ]);
        return h('section', { class: 'panel day-sec' + (arr.length ? ' dense' : '') + (arr.length >= 5 ? ' many' : '') + (i == null ? ' idea' : '') + (mapBox ? ' has-map' : '') + (isCollapsed ? ' collapsed' : '') + (active === key ? ' active' : ''), 'data-day-sec': key,
          onpointerdown: () => { if (active !== key) setActive(key); }, onfocusin: () => { if (active !== key) setActive(key); } },
          head,
          isCollapsed ? null : h('div', { class: 'day-body' }, main, mapBox));
      }

      // ═════ 일정 한 줄
      function itemRow(x, n, show) {
        const editable = canEdit(x);
        const prop = statusOf(x) === 'proposal';
        const row = h('li', { class: 'item' + (x.done ? ' done' : '') + (prop ? ' proposal' : '') + (editable ? '' : ' locked') + (n && show ? ' has-pin' : '') + (openRows.has(x.id) ? ' open' : ''), 'data-id': String(x.id) });
        hoverGrow(row);
        // 일정 칸을 누르면: 옆 지도가 이 장소로 바뀌고, 휴대폰에서 일정 많은 날이면 접힌 칸이 펼쳐지거나 접힘
        // (버튼·입력칸·링크·댓글은 제외)
        row.addEventListener('click', e => {
          if (e.target.closest('button, a, input, select, textarea, label, .item-form, .thread, .grip')) return;
          if (getSelection && String(getSelection()).length) return;
          if (row.closest('.day-sec.many') && touchUI.matches) {
            const on = !row.classList.contains('open');
            row.classList.toggle('open', on); row.setAttribute('aria-expanded', String(on));
            if (on) openRows.add(x.id); else openRows.delete(x.id);
          }
          if (n && show) show(x.id, true);
        });
        const draggable = editable && pref.step !== 'vote' && pref.step !== 'skeleton';
        const grip = draggable ? h('button', { type: 'button', class: 'grip', 'data-grip': String(x.id), 'aria-label': `${x.title} 옮기기 (위아래 화살표로 순서 바꾸기)`, title: '끌어서 옮기기' }) : null;
        if (grip) {
          grip.addEventListener('pointerdown', e => startDrag(e, x, row, grip));
          grip.addEventListener('keydown', e => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(x, e.key === 'ArrowUp' ? -1 : 1); }
          });
        }
        let cb = null;
        if (editable && !prop) {
          cb = h('input', { type: 'checkbox', class: 'req', 'aria-label': '완료 표시' }); cb.checked = x.done;
          cb.onchange = async () => { try { await B.update('plan_items', x.id, { done: cb.checked }); x.done = cb.checked; notify(); render(); } catch { cb.checked = !cb.checked; say('바꾸지 못했어요.'); } };
        }
        const del = canDelete(x) ? h('button', { class: 'btn small ghost danger', type: 'button' }, '삭제') : null;
        if (del) del.onclick = async () => {
          if (!await ask({ title: `'${x.title}' 일정을 지울까요?`, body: '댓글과 투표도 같이 지워져요.' })) return;
          try { await B.remove('plan_items', x.id); items = items.filter(y => y.id !== x.id); if (Array.isArray(x.photos) && x.photos.length) B.deletePhotos(x.photos).catch(() => {}); notify(); render(); } catch (e) { del.textContent = '삭제 실패'; }
        };
        const move = editable ? h('select', { class: 'mini', 'aria-label': '다른 날로 옮기기' },
          h('option', { value: '', text: '옮기기…' }),
          [...Array(days).keys()].filter(d => canAddTo(d)).map(d => h('option', { value: String(d), text: `${d + 1}일차` })),
          h('option', { value: 'idea', text: '보관함' })) : null;
        if (move) move.onchange = async () => {
          if (!move.value) return;
          const di = move.value === 'idea' ? null : parseInt(move.value, 10);
          try { const u = await B.update('plan_items', x.id, { day_index: di, sort: placeSort(di, x.start_time && x.start_time.slice(0, 5), x.id) }); Object.assign(x, u); notify(); render(); }
          catch { move.value = ''; say('그 날로는 옮길 수 없어요.'); }
        };
        const editBox = h('div');
        const edit = editable ? h('button', { class: 'btn small ghost', type: 'button', onclick: () => { editBox.replaceChildren(itemForm(x, x.day_index, editBox)); } }, '수정') : null;
        // 좋아요(다같이 정해요의 후보)
        const vs = votesOf(x), mine = vs.find(v => v.user_id === me.id);
        const vote = mode === 'together' && (prop || vs.length) ? h('button', {
          type: 'button', class: 'vote' + (mine ? ' on' : ''), 'aria-pressed': String(!!mine),
          title: vs.length ? '👍 ' + vs.map(v => memberName(v.user_id)).join(', ') : '괜찮으면 👍',
          onclick: async () => {
            try {
              if (mine) { await B.remove('plan_votes', mine.id); votes = votes.filter(v => v.id !== mine.id); }
              else votes.push(await B.insert('plan_votes', { event_id: ev.id, item_id: x.id, user_id: me.id }));
              notify(); render();
            } catch { say('좋아요를 누르지 못했어요.'); }
          } }, '👍 ', h('b', { text: String(vs.length) })) : null;
        // 확정: 다같이 정해요는 방장, 다른 방식에선 (방식을 바꾸기 전에 올라온) 남은 후보를 고칠 수 있는 사람
        const canConfirm = mode === 'together' ? isOwner : prop && canEdit(x);
        const confirm = canConfirm ? h('button', { type: 'button', class: 'btn small ' + (prop ? 'primary' : 'ghost'), onclick: async () => {
          try { Object.assign(x, await B.update('plan_items', x.id, { status: prop ? 'set' : 'proposal' })); notify(); render(); say(prop ? '일정에 확정했어요.' : '후보로 돌렸어요.'); } catch { say('바꾸지 못했어요.'); }
        } }, prop ? '확정하기' : '후보로') : null;
        const cs = commentsOf(x);
        const threadOpen = openThreads.has(x.id);
        const talk = h('button', { type: 'button', class: 'btn small ghost talk' + (cs.length ? ' has' : ''), 'aria-expanded': String(threadOpen),
          onclick: () => { if (openThreads.has(x.id)) openThreads.delete(x.id); else openThreads.add(x.id); render();
            const inp = grid.parentNode.querySelector(`[data-thread="${x.id}"] input`); if (inp && openThreads.has(x.id)) inp.focus(); } },
          '💬 ', cs.length ? `댓글 ${cs.length}` : '댓글');
        const link = safeUrl(x.link), linkInfo = link ? mapLinkInfo(link) : null;
        const byName = (mode !== 'free' && x.created_by) ? memberName(x.created_by) : '';
        row.append(...[
          h('div', { class: 'item-main' }, grip || h('span', { class: 'grip-sp' }), cb || h('span', { class: 'cb-sp' }),
            h('div', { class: 'item-body' },
              h('div', { class: 'item-title' },
                n ? h('button', { type: 'button', class: 'pin-no cat-' + x.category, text: String(n), title: '지도에서 보기', 'aria-label': `${n}번 지도에서 보기`, onclick: () => show(x.id, true) }) : null,
                x.start_time ? h('span', { class: 'time', text: x.start_time.slice(0, 5) }) : null,
                h('span', { class: 'cat cat-' + x.category, text: CATS[x.category] || '기타' }),
                prop ? h('span', { class: 'prop-tag', text: '후보' }) : null,
                h('b', { class: 'it-title', text: x.title }),
                photosOf(x).length ? h('span', { class: 'ph-tag', title: `사진 ${photosOf(x).length}장`, text: '📷 ' + photosOf(x).length }) : null,
                x.cost ? h('span', { class: 'it-cost', text: won(x.cost) }) : null),
              // 옆 지도 칸이 없을 때(지도 보기 꺼짐)는 일정 안에 작은 사진을 보여 줌
              !n && photosOf(x).length ? h('div', { class: 'item-photos' }, photosOf(x).map((pth, k) =>
                h('a', { href: photoUrl.get(pth), target: '_blank', rel: 'noopener', 'aria-label': `${x.title} 사진 ${k + 1} 크게 보기` }, h('img', { src: photoUrl.get(pth), alt: '', loading: 'lazy' })))) : null,
              x.place ? h('div', { class: 'item-place' }, h('span', { class: 'pl-name', text: x.place }), mapShared(x) ? mapBtns(x.place) : (editable ? h('span', { class: 'map-off-tag', title: '다른 사람에게 지도를 보여 주지 않아요' }, '지도 숨김') : null)) : null,
              (x.memo || link || byName) ? h('div', { class: 'item-meta' },
                x.memo ? h('span', { class: 'memo', text: x.memo }) : null,
                link ? (linkInfo
                  ? h('a', { href: link, target: '_blank', rel: 'noopener noreferrer nofollow', class: `maplink own mk-${linkInfo.kind}` }, h('i'), `${MAPS[linkInfo.kind].label} 링크`)
                  : h('a', { href: link, target: '_blank', rel: 'noopener noreferrer nofollow' }, '참고 링크')) : null,
                byName ? h('span', { class: 'by', text: `${byName} ${prop ? '올림' : '작성'}` }) : null) : null),
            h('div', { class: 'item-actions' }, vote, prop ? confirm : null, talk, edit, move, del)),
          threadOpen ? thread(x, cs) : null,
          editBox].filter(Boolean));
        ctxMenu(row, () => [
          edit ? { icon: '✎', label: '수정', run: () => edit.click() } : null,
          { icon: '💬', label: threadOpen ? '댓글 닫기' : '댓글 달기', run: () => talk.click() },
          cb ? { icon: x.done ? '↺' : '✓', label: x.done ? '완료 취소' : '완료로 표시', run: () => { cb.checked = !cb.checked; cb.onchange(); } } : null,
          confirm ? { icon: prop ? '★' : '☆', label: prop ? '일정에 확정' : '후보로 돌리기', run: () => confirm.click() } : null,
          vote ? { icon: '👍', label: mine ? '좋아요 취소' : '좋아요', run: () => vote.click() } : null,
          n ? { icon: '📍', label: '지도에서 보기', run: () => show(x.id, true) } : null,
          editable && (x.place || x.link) ? { icon: '🗺', label: mapShared(x) ? '지도에서 숨기기' : '지도에 보여 주기', run: () => setMapShare(x, !mapShared(x)) } : null,
          editable && dayKey(x) != null ? { icon: '📥', label: '보관함으로 옮기기', run: () => { move.value = 'idea'; move.onchange(); } } : null,
          '-',
          del ? { icon: '🗑', label: '삭제', danger: true, run: () => del.click() } : null,
        ]);
        return row;
      }

      // ═════ 댓글
      function thread(x, cs) {
        const inp = h('input', { type: 'text', maxlength: '500', placeholder: mode === 'together' ? '의견이나 링크 남기기' : '의견을 남겨 주세요', 'aria-label': '댓글' });
        const send = h('button', { class: 'btn small primary', type: 'submit' }, '등록');
        const f = h('form', { class: 'row', novalidate: true }, inp, send);
        f.addEventListener('submit', async e => {
          e.preventDefault();
          const body = inp.value.trim(); if (!body) return;
          send.disabled = true;
          try { comments.push(await B.insert('plan_comments', { event_id: ev.id, item_id: x.id, body })); inp.value = ''; notify(); render(); }
          catch (ex) { send.disabled = false; say('댓글을 남기지 못했어요.'); }
        });
        return h('div', { class: 'thread', 'data-thread': String(x.id) },
          cs.length ? h('ul', { class: 'cmts' }, cs.map(c => {
            const mineC = c.created_by === me.id;
            const delC = async () => {
              if (!await ask({ title: '댓글을 지울까요?' })) return;
              try { await B.remove('plan_comments', c.id); comments = comments.filter(y => y.id !== c.id); notify(); render(); } catch { say('지우지 못했어요.'); }
            };
            const li = h('li', { class: 'cmt' + (mineC ? ' mine' : '') },
              h('div', { class: 'cmt-head' }, h('b', { text: memberName(c.created_by) }), h('span', { class: 'ago', text: ago(c.created_at) }),
                (mineC || isOwner) ? h('button', { type: 'button', class: 'linkbtn', 'aria-label': '댓글 삭제', onclick: delC }, '삭제') : null),
              h('p', { class: 'cmt-body' }, linkify(c.body)));
            ctxMenu(li, () => [
              { icon: '📋', label: '댓글 복사', run: () => U.copyQuiet(c.body) },
              (mineC || isOwner) ? '-' : null,
              (mineC || isOwner) ? { icon: '🗑', label: '댓글 삭제', danger: true, run: delC } : null,
            ]);
            return li;
          })) : h('p', { class: 'hint', text: '아직 댓글이 없어요.' }),
          f);
      }
      // 댓글 속 주소는 눌러서 열 수 있게 (지도 링크면 이름표를 붙임)
      function linkify(text) {
        const out = []; let last = 0;
        text.replace(/https?:\/\/[^\s<>"']+/g, (m, idx) => {
          out.push(text.slice(last, idx));
          const info = mapLinkInfo(m);
          out.push(info ? h('a', { href: m, target: '_blank', rel: 'noopener noreferrer nofollow', class: `maplink own mk-${info.kind}` }, h('i'), MAPS[info.kind].label)
            : h('a', { href: m, target: '_blank', rel: 'noopener noreferrer nofollow', text: m.length > 40 ? m.slice(0, 40) + '…' : m }));
          last = idx + m.length; return m;
        });
        out.push(text.slice(last));
        return out;
      }

      // ═════ 끌어서 옮기기 (마우스·터치 공통)
      function startDrag(e, x, li, grip) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        const r = li.getBoundingClientRect();
        const ghost = li.cloneNode(true);
        ghost.classList.add('drag-ghost');
        Object.assign(ghost.style, { width: r.width + 'px', left: r.left + 'px', top: r.top + 'px' });
        const ph = h('li', { class: 'drop-ph', style: `height:${r.height}px` });
        li.after(ph); li.classList.add('dragging');
        document.body.append(ghost); document.body.classList.add('plan-dragging');
        const idOf = el => (el && el.dataset ? el.dataset.id : null);
        const from = { day: dayKey(x), prev: idOf(li.previousElementSibling), next: idOf(li.nextElementSibling) };
        drag = { x, li, ph, ghost, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, list: li.parentNode, raf: 0 };
        try { grip.setPointerCapture(e.pointerId); } catch {}
        const place = () => {
          const d = drag; if (!d) return;
          d.ghost.style.transform = `translate(${d.cx - d.sx}px, ${d.cy - d.sy}px) rotate(1deg)`;
          const el = document.elementFromPoint(d.cx, d.cy);
          const target = el && el.closest('.items[data-day]');
          document.querySelectorAll('.items.drop-on, .items.drop-no').forEach(l => l.classList.remove('drop-on', 'drop-no'));
          if (!target) return;
          const tday = target.dataset.day === 'idea' ? null : parseInt(target.dataset.day, 10);
          if (!canAddTo(tday)) { target.classList.add('drop-no'); return; }
          target.classList.add('drop-on');
          const sibs = [...target.children].filter(c => c.classList.contains('item') && c !== d.li);
          const before = sibs.find(c => { const b = c.getBoundingClientRect(); return d.cy < b.top + b.height / 2; });
          if (before) { if (before.previousElementSibling !== d.ph) target.insertBefore(d.ph, before); }
          else if (target.lastElementChild !== d.ph) target.append(d.ph);
          d.list = target;
        };
        const tick = () => {
          if (!drag) return;
          const edge = 70;
          if (drag.cy < edge) window.scrollBy(0, -Math.ceil((edge - drag.cy) / 4));
          else if (drag.cy > innerHeight - edge) window.scrollBy(0, Math.ceil((drag.cy - innerHeight + edge) / 4));
          place();
          drag.raf = requestAnimationFrame(tick);
        };
        drag.raf = requestAnimationFrame(tick);
        const move = ev2 => { if (!drag) return; drag.cx = ev2.clientX; drag.cy = ev2.clientY; };
        const finish = async ok => {
          const d = drag; if (!d) return;
          cancelAnimationFrame(d.raf);
          grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', cancel);
          window.removeEventListener('keydown', esc, true);
          document.querySelectorAll('.items.drop-on, .items.drop-no').forEach(l => l.classList.remove('drop-on', 'drop-no'));
          d.ghost.remove(); document.body.classList.remove('plan-dragging');
          const list = d.ph.parentNode;
          const prev = d.ph.previousElementSibling, next = d.ph.nextElementSibling;
          d.ph.remove(); d.li.classList.remove('dragging');
          drag = null;
          if (!ok || !list || !list.dataset || !list.dataset.day) return;
          const tday = list.dataset.day === 'idea' ? null : parseInt(list.dataset.day, 10);
          const near = el => (el && el.classList.contains('item') && el !== d.li ? items.find(y => String(y.id) === el.dataset.id) : null);
          const p = near(prev && prev === d.li ? prev.previousElementSibling : prev), nx = near(next && next === d.li ? next.nextElementSibling : next);
          if (tday === from.day && (p ? String(p.id) : null) === from.prev && (nx ? String(nx.id) : null) === from.next) return; // 제자리
          let sort;
          if (p && nx) sort = (p.sort + nx.sort) / 2;
          else if (p) sort = p.sort + 1000;
          else if (nx) sort = nx.sort - 1000;
          else sort = Date.now();
          if (tday === dayKey(x) && Math.abs(sort - x.sort) < 1e-9) return;
          const before = { day_index: x.day_index, sort: x.sort };
          Object.assign(x, { day_index: tday, sort });
          render();
          try { Object.assign(x, await B.update('plan_items', x.id, { day_index: tday, sort })); notify(); }
          catch { Object.assign(x, before); render(); say('그 자리로는 옮길 수 없어요.'); }
        };
        const up = () => finish(true);
        const cancel = () => finish(false);
        const esc = k => { if (k.key === 'Escape') { k.preventDefault(); finish(false); } };
        grip.addEventListener('pointermove', move);
        grip.addEventListener('pointerup', up);
        grip.addEventListener('pointercancel', cancel);
        window.addEventListener('keydown', esc, true);
      }

      // ═════ 일정 입력 폼
      const EXAMPLES = { sight: '예: 성산일출봉 올라가기', food: '예: 흑돼지 저녁', move: '예: 김포공항 → 제주공항 비행기', stay: '예: 숙소 체크인', activity: '예: 우도 자전거 타기', shop: '예: 동문시장 기념품', etc: '예: 렌터카 반납' };
      // 일정을 올린 사람이 이 장소를 다른 사람들 지도에 보여 줄지 정함 (기본 꺼짐: 켠 일정만 지도에 뜸)
      function mapShared(x) { return x.show_map === true; }
      // 새 일정의 지도 공개 기본값: 아래 "여기에 추가" 막대의 스위치로 정함 (기기마다 기억, 처음엔 꺼짐)
      let newMap = false; try { newMap = localStorage.getItem('eb-new-map') === '1'; } catch {}
      const setNewMap = v => { newMap = v; try { localStorage.setItem('eb-new-map', v ? '1' : '0'); } catch {} };
      // 밀어서 켜고 끄는 스위치 (role=switch)
      function mapSwitch(on, onChange, label) {
        const b = h('button', { type: 'button', role: 'switch', class: 'map-sw' + (on ? ' on' : ''), 'aria-checked': String(on) },
          h('span', { class: 'map-sw-track', 'aria-hidden': 'true' }, h('span', { class: 'map-sw-knob' })),
          h('span', { class: 'map-sw-label' }, label(on)));
        b.onclick = () => {
          on = !on; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
          b.querySelector('.map-sw-label').replaceChildren(label(on)); onChange(on);
        };
        return b;
      }
      // 서버 업데이트(011 show_map, 012 photos) 전이면 그 칸 없이 저장
      const missingCols = new Set();
      async function withMapCol(fn, row) {
        let r = { ...row };
        missingCols.forEach(c => delete r[c]);
        for (let tries = 0; tries < 3; tries++) {
          try { return await fn(r); }
          catch (e) {
            const m = String((e && e.message) || '');
            const c = ['show_map', 'photos'].find(k => k in r && m.includes(k));
            if (!c) throw e;
            missingCols.add(c); if (c === 'photos' && (r.photos || []).length) say('사진은 서버 업데이트 뒤에 저장돼요.');
            delete r[c];
          }
        }
        return fn(r);
      }
      async function setMapShare(x, on) {
        try { Object.assign(x, await withMapCol(r => B.update('plan_items', x.id, r), { show_map: on })); notify(); render(); say(on ? '지도에 보여 줘요' : '지도에서 숨겼어요'); }
        catch { say('바꾸지 못했어요.'); }
      }
      function itemForm(x, dayIdx, holder, presetCat) {
        const asProposal = mode === 'together' && !isOwner;
        const c0 = x ? x.category : (presetCat || 'sight');
        const ttl = h('input', { type: 'text', maxlength: '80', placeholder: EXAMPLES[c0] || EXAMPLES.sight, value: x ? x.title : '' });
        const tm = h('input', { type: 'time', value: x && x.start_time ? x.start_time.slice(0, 5) : '' });
        const cat = h('select', {}, Object.entries(CATS).map(([k, v]) => h('option', { value: k, text: v })));
        cat.value = c0;
        cat.addEventListener('change', () => { ttl.placeholder = EXAMPLES[cat.value] || EXAMPLES.sight; });
        const pl = h('input', { type: 'text', maxlength: '120', placeholder: '장소 (예: 성산일출봉, 서울역)', value: x ? x.place : '' });
        const cs = h('input', { type: 'number', min: '0', step: '1000', inputmode: 'numeric', placeholder: '0', value: x && x.cost ? String(x.cost) : '' });
        const mm = h('input', { type: 'text', maxlength: '500', placeholder: '메모 (예약 번호, 추천 이유 등)', value: x ? x.memo : '' });
        const lk = h('input', { type: 'url', maxlength: '500', placeholder: '지도 공유 링크나 예약·참고 링크 (선택)', value: x ? x.link : '' });
        const propBox = isOwner && mode === 'together' && !x ? h('input', { type: 'checkbox' }) : null;
        let mapOn = x ? mapShared(x) : newMap; // 새 일정은 아래 막대 스위치 값(처음엔 꺼짐)
        // 사진 (최대 4장): 저장할 때 올림
        const MAXP = 4;
        let kept = x && Array.isArray(x.photos) ? x.photos.slice() : [];
        const fresh = []; // { blob, url }
        const phList = h('div', { class: 'if-photos' });
        const phMsg = h('span', { class: 'hint', role: 'status' });
        const phInput = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
        const drawPhotos = () => {
          const n = kept.length + fresh.length;
          phList.replaceChildren(
            ...kept.map(pth => h('span', { class: 'if-ph' }, photoUrl.has(pth) ? h('img', { src: photoUrl.get(pth), alt: '' }) : h('i', { text: '📷' }),
              h('button', { type: 'button', class: 'if-ph-x', 'aria-label': '이 사진 빼기', onclick: () => { kept = kept.filter(q => q !== pth); drawPhotos(); } }, '×'))),
            ...fresh.map(fl => h('span', { class: 'if-ph' }, h('img', { src: fl.url, alt: '' }),
              h('button', { type: 'button', class: 'if-ph-x', 'aria-label': '이 사진 빼기', onclick: () => { fresh.splice(fresh.indexOf(fl), 1); URL.revokeObjectURL(fl.url); drawPhotos(); } }, '×'))),
            n < MAXP ? h('button', { type: 'button', class: 'if-ph-add', onclick: () => phInput.click() }, h('b', { text: '+' }), h('span', { text: n ? '더 넣기' : '사진 넣기' })) : null);
        };
        phInput.onchange = async () => {
          const fs = [...phInput.files].slice(0, MAXP - kept.length - fresh.length); phInput.value = '';
          if (!fs.length) { phMsg.textContent = `사진은 ${MAXP}장까지 넣을 수 있어요.`; return; }
          phMsg.textContent = '사진 준비 중…';
          for (const fl of fs) { try { const blob = await shrinkPhoto(fl); fresh.push({ blob, url: URL.createObjectURL(blob) }); } catch (e) { phMsg.textContent = e.message; } }
          if (phMsg.textContent === '사진 준비 중…') phMsg.textContent = '';
          drawPhotos();
        };
        drawPhotos();
        const mapSw = mapSwitch(mapOn, v => { mapOn = v; if (!x) setNewMap(v); renderDock(); },
          on => on ? '🗺 지도에 보여 줘요' : '🗺 지도에 안 보여 줘요');
        const err = h('p', { class: 'err-text', hidden: true });
        const save = h('button', { class: 'btn primary small', type: 'submit' }, x ? '저장' : (asProposal ? '후보로 올리기' : '추가'));
        const close = () => { openForms.delete(f); holder.replaceChildren(); holder.dispatchEvent(new Event('formclosed')); };
        const f = h('form', { class: 'item-form', novalidate: true },
          !x ? h('div', { class: 'if-head' }, h('i', { class: 'dk cat-' + c0 }), h('b', { text: `${dayIdx == null ? '아이디어 보관함' : dayLabel(dayIdx)} · 새 ${CATS[c0] || ''} 일정` })) : null,
          asProposal && !x ? h('p', { class: 'hint', text: '후보로 올라가요. 방장이 확정하면 일정에 들어가요.' }) : null,
          h('div', { class: 'grid-form' },
            h('label', { class: 'f wide' }, '할 일', ttl),
            h('label', { class: 'f' }, '시간', tm),
            h('label', { class: 'f' }, '종류', cat),
            h('label', { class: 'f wide' }, '장소', pl),
            h('label', { class: 'f' }, '비용(원)', cs),
            h('label', { class: 'f wide' }, '메모', mm),
            h('label', { class: 'f wide' }, '링크', lk),
            h('div', { class: 'f wide if-photo-box' }, h('span', { class: 'if-photo-head' }, '사진', h('small', { text: ` (최대 ${MAXP}장 · 일정표 지도 칸에서 '사진' 버튼으로 볼 수 있어요)` })), phList, phMsg, phInput),
            h('div', { class: 'f wide map-share' }, h('span', { class: 'map-share-row' }, h('b', { text: '다른 사람들에게 지도 보여 주기' }), mapSw),
              h('span', { class: 'hint', text: '켜면 일정표에서 "지도 보기"를 켠 사람에게 이 장소가 핀으로 떠요. 지도 앱 공유 링크를 붙여 넣으면 더 정확해요.' })),
            propBox ? h('label', { class: 'f wide check-line' }, propBox, '후보로 올려서 투표 받기') : null),
          err, h('div', { class: 'row' }, save, h('button', { class: 'btn small ghost', type: 'button', onclick: close }, '취소')));
        openForms.add(f);
        f.addEventListener('submit', async e => {
          e.preventDefault(); err.hidden = true;
          const title = ttl.value.trim();
          if (!title) { err.textContent = '할 일을 적어 주세요.'; err.hidden = false; return; }
          const link = lk.value.trim();
          if (link && !safeUrl(link)) { err.textContent = '링크는 http:// 또는 https:// 로 시작해야 해요.'; err.hidden = false; return; }
          const cost = Math.max(0, Math.min(100000000, parseInt(cs.value || '0', 10) || 0));
          const row = { title, start_time: tm.value || null, category: cat.value, place: pl.value.trim(), cost, memo: mm.value.trim(), link, show_map: mapOn };
          save.disabled = true;
          const before = x && Array.isArray(x.photos) ? x.photos.slice() : [];
          try {
            if (fresh.length && !missingCols.has('photos')) {
              save.textContent = '사진 올리는 중…';
              for (const fl of fresh.splice(0)) kept.push(await B.uploadPhoto(ev.id, fl.blob));
            }
            if (!missingCols.has('photos') && (x || kept.length)) row.photos = kept.slice();
            const timeChanged = x && (x.start_time || '').slice(0, 5) !== (row.start_time || '');
            if (x) Object.assign(x, await withMapCol(r => B.update('plan_items', x.id, r), timeChanged ? { ...row, sort: placeSort(dayKey(x), row.start_time, x.id) } : row));
            else {
              const extra = mode === 'together' && (asProposal || (propBox && propBox.checked)) ? { status: 'proposal' } : {};
              items.push(await withMapCol(r => B.insert('plan_items', r), { ...row, ...extra, event_id: ev.id, day_index: dayIdx, sort: placeSort(dayIdx, row.start_time) }));
            }
            const gone = before.filter(q => !kept.includes(q));
            if (gone.length && !missingCols.has('photos')) B.deletePhotos(gone).catch(() => {});
            await loadPhotoUrls();
            notify(); openForms.delete(f); render();
          } catch (ex) { err.textContent = '저장하지 못했어요: ' + ex.message; err.hidden = false; save.disabled = false; save.textContent = x ? '저장' : (asProposal ? '후보로 올리기' : '추가'); }
        });
        setTimeout(() => ttl.focus({ preventScroll: true }), 0);
        return f;
      }
      const confirmedItems = () => items.filter(y => statusOf(y) === 'set');
      icsBtn.onclick = () => {
        if (!ev.confirmed_start) return;
        const esc = t => String(t || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
        const ymd = iso => iso.replace(/-/g, '');
        const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
        const fold = line => { const out = []; let cur = line; while (new TextEncoder().encode(cur).length > 73) { let cut = 73; while (new TextEncoder().encode(cur.slice(0, cut)).length > 73) cut--; out.push(cur.slice(0, cut)); cur = ' ' + cur.slice(cut); } out.push(cur); return out.join('\r\n'); };
        const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//jinjja-jeonghae//ko', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc(ev.title), 'X-WR-TIMEZONE:Asia/Seoul'];
        for (const sg of visSegs()) {
          L.push('BEGIN:VEVENT', `UID:seg-${sg.id}@jinjja-jeonghae`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${ymd(dayDate(sg.start_day))}`, `DTEND;VALUE=DATE:${ymd(D.addDays(dayDate(sg.end_day), 1))}`,
            `SUMMARY:${esc('📍 ' + sg.name + ' · ' + ev.title)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
        }
        for (const x of confirmedItems().filter(y => y.day_index != null && y.day_index < days)) {
          const date = dayDate(x.day_index);
          L.push('BEGIN:VEVENT', `UID:item-${x.id}@jinjja-jeonghae`, `DTSTAMP:${stamp}`);
          if (x.start_time) {
            const [hh, mm] = x.start_time.slice(0, 5).split(':').map(Number);
            const endH = (hh + 1) % 24, endDate = hh === 23 ? D.addDays(date, 1) : date;
            L.push(`DTSTART;TZID=Asia/Seoul:${ymd(date)}T${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}00`,
              `DTEND;TZID=Asia/Seoul:${ymd(endDate)}T${String(endH).padStart(2, '0')}${String(mm).padStart(2, '0')}00`,
              'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(x.title)}`, 'TRIGGER:-PT30M', 'END:VALARM');
          } else {
            L.push(`DTSTART;VALUE=DATE:${ymd(date)}`, `DTEND;VALUE=DATE:${ymd(D.addDays(date, 1))}`);
          }
          L.push(`SUMMARY:${esc(x.title)}`);
          if (x.place) L.push(`LOCATION:${esc(x.place)}`);
          const desc = [CATS[x.category], x.cost ? won(x.cost) : '', x.memo, safeUrl(x.link)].filter(Boolean).join(' · ');
          L.push(`DESCRIPTION:${esc(desc + (desc ? '\n' : '') + '[' + ev.title + '] ' + shareUrl(code))}`, 'END:VEVENT');
        }
        L.push('END:VCALENDAR');
        const blob = new Blob([L.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
        const a = h('a', { href: URL.createObjectURL(blob), download: `${ev.title.replace(/[\\/:*?"<>|]/g, '')}.ics` });
        document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        icsBtn.textContent = '파일을 열어 캘린더에 추가하세요'; setTimeout(() => { icsBtn.textContent = '휴대폰 캘린더에 넣기'; }, 3000);
      };
      copyBtn.onclick = () => {
        const lines = [`[${ev.title}] 일정표 (${D.tripSummary(ev).label})`];
        const vs = visSegs();
        for (let i = 0; i < days; i++) {
          vs.filter(sg => sg.start_day === i).forEach(sg => lines.push('', `◆ ${sg.name} (${segRange(sg)}${segDates(sg)})` + (sg.assignee && mode === 'zones' ? ` · 담당 ${memberName(sg.assignee)}` : '')));
          const arr = sorted(items.filter(x => x.day_index === i)); if (!arr.length) continue;
          lines.push('', `■ ${dayLabel(i)}`);
          arr.forEach(x => lines.push(`- ${statusOf(x) === 'proposal' ? '(후보) ' : ''}${x.start_time ? x.start_time.slice(0, 5) + ' ' : ''}${x.title}${x.place ? ' @' + x.place : ''}${x.cost ? ' (' + won(x.cost) + ')' : ''}`));
        }
        lines.push('', `예상 비용 합계: ${won(confirmedItems().reduce((s, x) => s + (x.cost || 0), 0))}`, shareUrl(code));
        copyText(lines.join('\n'), copyBtn, copyFb);
      };
      grid.replaceChildren(h('div', { class: 'empty', text: '일정표를 불러오는 중…' }));
      load();
    }

    // ═══════════════ 준비물 ═══════════════
    async function tabCheck() {
      const txt = h('input', { type: 'text', maxlength: '100', placeholder: '예: 보조배터리, 우산, 숙소 예약 확인' });
      const who = h('select', { 'aria-label': '담당', class: 'inline-sel', title: '누가 챙길까요?' }, h('option', { value: '', text: '담당: 다 같이' }), members.map(m => h('option', { value: m.user_id, text: '담당: ' + m.display_name })));
      const add = h('button', { class: 'btn primary', type: 'submit' }, '추가');
      const basics = h('button', { class: 'btn small ghost', type: 'button' }, '기본 준비물 넣기');
      const progress = h('div', { class: 'progress' });
      const whoBox = h('div', { class: 'who-load', hidden: true });
      const list = h('div', { style: 'display:grid;gap:12px' });
      const form = h('form', { class: 'row add-row', novalidate: true }, h('div', { style: 'flex:1;min-width:180px' }, txt), who, add);
      mount(h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: '준비물 · 할 일' }), basics), progress, whoBox, form, list));
      let rows = [];
      async function load() { try { rows = await B.list('checklist_items', ev.id); if (!stale()) render(); } catch { list.replaceChildren(h('div', { class: 'banner err', text: '목록을 불러오지 못했어요.' })); } }
      refresh = load;
      function render() {
        const done = rows.filter(r => r.done).length;
        progress.replaceChildren(h('div', { class: 'bar-lg' }, h('i', { style: `width:${rows.length ? (done / rows.length) * 100 : 0}%` })),
          h('span', { class: 'hint', text: rows.length ? `${done}/${rows.length} 완료` : '아직 항목이 없어요.' }));
        // 누가 몇 개 맡았는지 (남은 것 기준)
        const left = rows.filter(r => !r.done), together = left.filter(r => !r.assignee || !members.some(m => m.user_id === r.assignee)).length;
        whoBox.replaceChildren(...(rows.length ? [
          U.memberChips(members.map(m => {
            const all = rows.filter(r => r.assignee === m.user_id).length, rem = left.filter(r => r.assignee === m.user_id).length;
            return { name: m.display_name, me: m.user_id === me.id, owner: m.user_id === ev.owner_id,
              state: all && !rem ? 'ok' : '', note: !all ? '맡은 것 없음' : rem ? `남은 ${rem}개` : '다 챙김', icon: all && !rem ? '✓' : null };
          }), '멤버별 담당 현황'),
          together ? h('span', { class: 'hint', text: `다 같이 할 일 ${together}개 남음` }) : null].filter(Boolean) : []));
        whoBox.hidden = !rows.length;
        const sortRows = arr => arr.slice().sort((a, b) => a.sort - b.sort);
        const group = (title, arr) => arr.length ? h('div', {}, h('div', { class: 'eyebrow', text: title }), h('ul', { class: 'checks' }, sortRows(arr).map(rowEl))) : null;
        const byMe = rows.filter(r => !r.done && r.assignee === me.id);
        const others = rows.filter(r => !r.done && r.assignee !== me.id);
        list.replaceChildren(...[group('내 담당', byMe), group('할 일', others), group('완료', rows.filter(r => r.done))].filter(Boolean));
      }
      function rowEl(r) {
        const cb = h('input', { type: 'checkbox', class: 'req', 'aria-label': r.text }); cb.checked = r.done;
        cb.onchange = async () => { try { Object.assign(r, await B.update('checklist_items', r.id, { done: cb.checked })); notify(); render(); } catch { cb.checked = !cb.checked; } };
        const sel = h('select', { class: 'mini', 'aria-label': '담당 바꾸기' }, h('option', { value: '', text: '다 같이' }), members.map(m => h('option', { value: m.user_id, text: m.display_name })));
        sel.value = r.assignee || '';
        sel.onchange = async () => { try { Object.assign(r, await B.update('checklist_items', r.id, { assignee: sel.value || null })); notify(); render(); } catch {} };
        const canDel = isOwner || r.created_by === me.id;
        const rm = async () => { try { await B.remove('checklist_items', r.id); rows = rows.filter(y => y.id !== r.id); notify(); render(); } catch {} };
        const li = h('li', { class: r.done ? 'done' : '' }, h('label', {}, cb, h('span', { text: r.text })), sel,
          canDel ? h('button', { class: 'btn small ghost', type: 'button', 'aria-label': '삭제', onclick: rm }, '✕') : null);
        ctxMenu(li, () => [
          { icon: r.done ? '↺' : '✓', label: r.done ? '완료 취소' : '완료로 표시', run: () => { cb.checked = !cb.checked; cb.onchange(); } },
          r.assignee !== me.id ? { icon: '🙋', label: '내가 맡기', run: () => { sel.value = me.id; sel.onchange(); } } : { icon: '👥', label: '다 같이 하기로', run: () => { sel.value = ''; sel.onchange(); } },
          '-',
          canDel ? { icon: '🗑', label: '삭제', danger: true, run: async () => { if (await ask({ title: `'${r.text}'을(를) 지울까요?` })) rm(); } } : null,
        ]);
        return li;
      }
      form.addEventListener('submit', async e => {
        e.preventDefault(); const t = txt.value.trim(); if (!t) return;
        add.disabled = true;
        try { rows.push(await B.insert('checklist_items', { event_id: ev.id, text: t, assignee: who.value || null, sort: Date.now() })); txt.value = ''; notify(); render(); }
        catch (ex) { alertBox(list, '추가하지 못했어요: ' + ex.message); }
        finally { add.disabled = false; txt.focus(); }
      });
      basics.onclick = async () => {
        basics.disabled = true;
        const have = new Set(rows.map(r => r.text));
        for (const t of ['신분증', '충전기·보조배터리', '세면도구', '상비약', '여벌 옷', '숙소 예약 확인', '교통편 예매'].filter(t => !have.has(t))) {
          try { rows.push(await B.insert('checklist_items', { event_id: ev.id, text: t, sort: Date.now() + rows.length })); } catch {}
        }
        notify(); render(); basics.disabled = false;
      };
      list.replaceChildren(h('div', { class: 'empty', text: '불러오는 중…' }));
      load();
    }

    // ═══════════════ 어디로 (여행지 후보 · 투표) ═══════════════
    // 누구나 가고 싶은 곳을 링크(블로그·숙소·지도·영상 등)와 함께 올리고 👍, 방장이 확정
    async function tabWhere() {
      const nameIn = h('input', { type: 'text', maxlength: '40', placeholder: '어디? 예: 강릉, 제주 동쪽, 가평 펜션' });
      const linkIn = h('input', { type: 'text', autocapitalize: 'off', spellcheck: 'false', maxlength: '500', placeholder: '참고 링크 (선택) — 블로그, 숙소, 지도, 영상 아무거나', inputmode: 'url' });
      const memoIn = h('input', { type: 'text', maxlength: '200', placeholder: '한 줄 이유 (선택) — 예: 바다 보이는 숙소가 싸요' });
      const add = h('button', { class: 'btn primary', type: 'submit' }, '후보 올리기');
      const err = h('p', { class: 'err-text', hidden: true });
      const head = h('div');
      const whoBox = h('div', { class: 'who-load', hidden: true });
      const list = h('div', { class: 'dest-list' });
      const form = h('form', { class: 'dest-form', novalidate: true },
        nameIn, linkIn, memoIn, err, h('div', {}, add));
      mount(head, h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h2', { text: '어디로 갈까?' }), h('span', { class: 'hint', text: '가고 싶은 곳을 올리고 마음에 드는 곳에 👍' })),
        whoBox, form, list));
      let ideas = [], votes = [], missing = false;
      async function load() {
        try { [ideas, votes] = await Promise.all([B.list('dest_ideas', ev.id), B.list('dest_votes', ev.id)]); missing = false; }
        catch (ex) { missing = /dest_|relation|schema|does not exist|404/i.test(String(ex && (ex.message || ex.code) || '')); if (!missing) { list.replaceChildren(h('div', { class: 'banner err', text: '목록을 불러오지 못했어요.' })); return; } }
        if (!stale()) render();
      }
      refresh = load;
      const votesOf = x => votes.filter(v => v.idea_id === x.id);
      const linkLabel = siteLabel;
      function render() {
        // 확정된 여행지
        const dest = (ev.destination || '').trim();
        head.replaceChildren(...[dest ? h('section', { class: 'panel dest-set' },
          h('div', { class: 'eyebrow', text: '여행지 확정' }),
          h('div', { class: 'dest-set-row' }, h('b', { class: 'dest-name', text: '📍 ' + dest }),
            isOwner ? h('button', { class: 'btn small ghost', type: 'button', onclick: () => setDest('') }, '확정 취소') : null),
          h('p', { class: 'hint', text: '후보는 그대로 남아 있어요. 숙소·맛집 링크는 일정표의 아이디어 보관함에 모아도 좋아요.' })) : null].filter(Boolean));
        if (missing) {
          whoBox.hidden = true; form.hidden = true;
          list.replaceChildren(h('div', { class: 'banner info', text: isOwner ? '이 기능을 쓰려면 서버 업데이트가 필요해요. 곧 열려요!' : '곧 열려요! 조금만 기다려 주세요.' }));
          return;
        }
        form.hidden = false;
        // 누가 투표했는지
        const voters = new Set(votes.map(v => v.user_id));
        whoBox.replaceChildren(...(ideas.length ? [
          U.memberChips(members.map(m => {
            const n = votes.filter(v => v.user_id === m.user_id).length;
            return { name: m.display_name, me: m.user_id === me.id, owner: m.user_id === ev.owner_id,
              state: n ? 'ok' : 'wait', note: n ? `👍 ${n}곳` : '아직' };
          }).sort((a, b) => (a.state === 'wait') - (b.state === 'wait')), '여행지 투표 현황'),
          h('span', { class: 'hint', text: members.length - voters.size > 0 ? `아직 ${members.filter(m => !voters.has(m.user_id)).length}명이 안 골랐어요` : '모두 골랐어요' })] : []));
        whoBox.hidden = !ideas.length;
        if (!ideas.length) {
          list.replaceChildren(h('div', { class: 'empty' },
            h('p', { text: '아직 올라온 후보가 없어요.' }),
            h('p', { class: 'hint', text: '단톡방에서 돌던 블로그·숙소·지도 링크를 여기 모아 두면 한눈에 비교하고 투표할 수 있어요.' })));
          return;
        }
        const max = Math.max(...ideas.map(x => votesOf(x).length));
        const sorted = ideas.slice().sort((a, b) => votesOf(b).length - votesOf(a).length || String(a.created_at).localeCompare(String(b.created_at)));
        list.replaceChildren(...sorted.map(x => card(x, max)));
      }
      function card(x, max) {
        const vs = votesOf(x), mine = vs.some(v => v.user_id === me.id), n = vs.length;
        const link = safeUrl(x.link);
        const chosen = (ev.destination || '').trim() === x.name;
        const top = n > 0 && n === max && !chosen;
        const vote = h('button', { class: 'btn small vote' + (mine ? ' on' : ''), type: 'button', 'aria-pressed': String(mine), title: mine ? '좋아요 취소' : '여기 좋아요' }, `👍 ${n}`);
        vote.onclick = async () => {
          vote.disabled = true;
          try {
            if (mine) { const v = vs.find(v => v.user_id === me.id); await B.remove('dest_votes', v.id); votes = votes.filter(y => y.id !== v.id); }
            else votes.push(await B.insert('dest_votes', { event_id: ev.id, idea_id: x.id, user_id: me.id }));
            notify(); render();
          } catch { vote.disabled = false; }
        };
        const canDel = isOwner || x.created_by === me.id;
        const rm = async () => {
          if (!(await ask({ title: `'${x.name}' 후보를 지울까요?`, body: '받은 👍도 같이 지워져요.' }))) return;
          try { await B.remove('dest_ideas', x.id); ideas = ideas.filter(y => y.id !== x.id); votes = votes.filter(v => v.idea_id !== x.id); notify(); render(); } catch {}
        };
        const el = h('article', { class: 'dest-card' + (chosen ? ' chosen' : '') + (top ? ' top' : '') },
          h('div', { class: 'dest-main' },
            h('div', { class: 'dest-title' },
              h('b', { text: x.name }),
              chosen ? h('span', { class: 'prop-tag ok', text: '확정' }) : top && ideas.length > 1 ? h('span', { class: 'prop-tag', text: '1위' }) : null),
            x.memo ? h('p', { class: 'dest-memo', text: x.memo }) : null,
            link ? h('a', { class: 'dest-link', href: link, target: '_blank', rel: 'noopener noreferrer nofollow' }, '🔗 ', linkLabel(link), ' 열기') : null,
            h('p', { class: 'hint dest-by' }, `${memberName(x.created_by)} 올림`, n ? ` · 👍 ${vs.map(v => memberName(v.user_id)).join(', ')}` : '')),
          h('div', { class: 'dest-acts' }, vote,
            isOwner && !chosen ? h('button', { class: 'btn small primary', type: 'button', onclick: () => setDest(x.name) }, '여기로 확정') : null,
            canDel ? h('button', { class: 'btn small ghost', type: 'button', 'aria-label': `${x.name} 후보 삭제`, onclick: rm }, '✕') : null));
        ctxMenu(el, () => [
          { icon: '👍', label: mine ? '좋아요 취소' : '여기 좋아요', run: () => vote.onclick() },
          link ? { icon: '🔗', label: '링크 열기', run: () => window.open(link, '_blank', 'noopener') } : null,
          isOwner && !chosen ? { icon: '📍', label: '여기로 확정', run: () => setDest(x.name) } : null,
          canDel ? '-' : null,
          canDel ? { icon: '🗑', label: '삭제', danger: true, run: rm } : null,
        ].filter(Boolean));
        return el;
      }
      async function setDest(name) {
        try { Object.assign(ev, await B.updateEvent(ev.id, { destination: name })); notify(); render(); }
        catch { alertBox(list, '바꾸지 못했어요. 잠시 후 다시 시도해 주세요.'); }
      }
      form.addEventListener('submit', async e => {
        e.preventDefault(); err.hidden = true;
        const name = nameIn.value.trim(), link = linkIn.value.trim(), memo = memoIn.value.trim();
        if (!name) { err.textContent = '어디인지 적어 주세요.'; err.hidden = false; nameIn.focus(); return; }
        const url = link && !/^https?:\/\//i.test(link) ? 'https://' + link : link;
        if (url) { try { new URL(url); } catch { err.textContent = '링크 주소를 확인해 주세요.'; err.hidden = false; linkIn.focus(); return; } }
        add.disabled = true;
        try {
          ideas.push(await B.insert('dest_ideas', { event_id: ev.id, name, link: url, memo }));
          nameIn.value = linkIn.value = memoIn.value = ''; notify(); render();
        } catch (ex) { err.textContent = '올리지 못했어요: ' + (ex.message || ''); err.hidden = false; }
        finally { add.disabled = false; nameIn.focus(); }
      });
      list.replaceChildren(h('div', { class: 'empty', text: '불러오는 중…' }));
      load();
    }

    // ═══════════════ 정산 ═══════════════
    async function tabMoney() {
      const summary = h('div', { style: 'display:grid;gap:12px' });
      const list = h('div');
      const copyBtn = h('button', { class: 'btn small', type: 'button' }, '정산 결과 복사');
      const copyFb = h('textarea', { class: 'copybox', readonly: true, hidden: true, 'aria-label': '복사할 정산 결과' });
      const formBox = h('div');
      const resultPanel = h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: '누가 누구에게 얼마?' }), copyBtn), summary, copyFb,
        h('p', { class: 'hint', text: '송금은 각자 은행 앱에서 해 주세요.' }));
      const recordPanel = h('section', { class: 'panel' }, h('h2', { text: '쓴 돈 기록' }), formBox, list);
      mount(resultPanel, recordPanel);
      let rows = [];
      let syncForm = () => {};
      async function load() { try { rows = await B.list('expenses', ev.id); if (!stale()) render(); } catch { list.replaceChildren(h('div', { class: 'banner err', text: '정산 내역을 불러오지 못했어요.' })); } }
      refresh = load;
      const settle = () => settleRows(rows);
      function render() {
        // 아직 기록이 없으면 "쓴 돈 기록"을 먼저 보여 줌 (결과는 기록이 생겨야 의미가 있음)
        syncForm();
        if (!rows.length && resultPanel.previousElementSibling == null) recordPanel.after(resultPanel);
        else if (rows.length && recordPanel.previousElementSibling == null) resultPanel.after(recordPanel);
        const total = rows.reduce((s, r) => s + r.amount, 0);
        const { net, tx } = settle();
        // 멤버별 현황: 받을 돈 / 보낼 돈 / 정산 끝
        const netOf = u => net.find(x => x.u === u) || { v: 0, paid: 0 };
        const chips = U.memberChips(members.map(m => {
          const x = netOf(m.user_id), v = Math.round(x.v);
          return { name: m.display_name, me: m.user_id === me.id, owner: m.user_id === ev.owner_id,
            state: !rows.length ? '' : v > 0 ? 'ok' : v < 0 ? 'owe' : '',
            icon: rows.length && v > 0 ? '+' : rows.length && v < 0 ? '−' : null,
            note: !rows.length ? '' : v > 0 ? `받을 돈 ${won(v)}` : v < 0 ? `보낼 돈 ${won(-v)}` : x.paid ? '정산 끝' : '낸 돈 없음' };
        }), '멤버별 정산 현황');
        summary.replaceChildren(...[
          h('div', { class: 'stats' }, h('span', {}, '총 지출 ', h('b', { text: won(total) })), h('span', {}, '기록 ', h('b', { text: rows.length + '건' }))),
          chips,
          tx.length ? h('ul', { class: 'tx' }, tx.map(t => h('li', { class: t.from === me.id ? 'mine' : t.to === me.id ? 'tome' : '' },
            h('b', { text: memberName(t.from) }), ' → ', h('b', { text: memberName(t.to) }),
            t.from === me.id ? h('span', { class: 'tx-tag', text: '내가 보낼 돈' }) : t.to === me.id ? h('span', { class: 'tx-tag', text: '내가 받을 돈' }) : null,
            h('span', { class: 'amt', text: won(t.amt) }))))
            : h('p', { class: 'hint', text: rows.length ? '주고받을 돈이 없어요.' : '쓴 돈을 적으면 누가 누구한테 보낼지 나와요.' }),
          rows.length ? h('div', { class: 'matrix-wrap' }, h('table', { class: 'money' },
            h('thead', {}, h('tr', {}, ['멤버', '낸 돈', '부담할 돈', '차액'].map(t => h('th', { text: t })))),
            h('tbody', {}, net.filter(x => x.paid || x.owe).map(x => h('tr', {},
              h('td', { text: memberName(x.u) + (x.u === me.id ? ' (나)' : '') }), h('td', { text: won(x.paid) }), h('td', { text: won(x.owe) }),
              h('td', { class: x.v > 0 ? 'pos' : x.v < 0 ? 'neg' : '', text: (x.v > 0 ? '+' : '') + won(x.v) })))))) : null].filter(Boolean));
        list.replaceChildren(rows.length ? h('ul', { class: 'exp' }, rows.slice().sort((a, b) => (b.spent_on || '').localeCompare(a.spent_on || '') || b.created_at.localeCompare(a.created_at)).map(expRow)) : h('p', { class: 'hint', text: '아직 기록이 없어요.' }));
        copyBtn.onclick = () => {
          const lines = [`[${ev.title}] 정산 · 총 ${won(total)}`];
          tx.forEach(t => lines.push(`${memberName(t.from)} → ${memberName(t.to)}: ${won(t.amt)}`));
          if (!tx.length) lines.push('보낼 돈이 없어요.');
          copyText(lines.join('\n'), copyBtn, copyFb);
        };
      }
      function expRow(r) {
        const canEdit = isOwner || r.created_by === me.id || r.paid_by === me.id;
        const del = canEdit ? h('button', { class: 'btn small ghost danger', type: 'button' }, '삭제') : null;
        if (del) del.onclick = async () => {
          if (!await ask({ title: `'${r.title || '이 지출'}' 내역을 지울까요?`, body: '정산 금액이 다시 계산돼요.' })) return;
          try { await B.remove('expenses', r.id); rows = rows.filter(x => x.id !== r.id); notify(); render(); } catch { del.textContent = '삭제 실패'; }
        };
        const li = h('li', {},
          h('div', { class: 'exp-main' }, h('b', { text: r.title }), h('span', { class: 'amt', text: won(r.amount) })),
          h('div', { class: 'hint' }, `${memberName(r.paid_by)} 냄 · ${r.split.length}명이 나눔 (${r.split.map(memberName).join(', ')})`, r.spent_on ? ' · ' + D.short(r.spent_on) : '', r.memo ? ' · ' + r.memo : ''),
          del ? h('div', { class: 'row', style: 'justify-content:flex-end' }, del) : null);
        if (del) ctxMenu(li, () => [{ icon: '🗑', label: '내역 삭제', danger: true, run: () => del.click() }]);
        return li;
      }
      // 입력 폼
      const ttl = h('input', { type: 'text', maxlength: '60', placeholder: '예: 숙소, 저녁 회, 렌터카' });
      const amt = h('input', { type: 'number', min: '1', step: '100', inputmode: 'numeric', placeholder: '금액' });
      const payer = h('select', { 'aria-label': '낸 사람' }, members.map(m => h('option', { value: m.user_id, text: m.display_name })));
      payer.value = me.id;
      const when = h('input', { type: 'date', value: ev.confirmed_start && D.today() >= ev.confirmed_start && D.today() <= ev.confirmed_end ? D.today() : '' });
      const memo = h('input', { type: 'text', maxlength: '200', placeholder: '메모 (선택)' });
      const splitSel = new Set(members.map(m => m.user_id));
      const chips = h('div', { class: 'who' });
      const drawChips = () => chips.replaceChildren(...members.map(m => h('button', {
        type: 'button', class: 'chip toggle', 'aria-pressed': String(splitSel.has(m.user_id)),
        onclick: () => { splitSel.has(m.user_id) ? splitSel.delete(m.user_id) : splitSel.add(m.user_id); drawChips(); }
      }, m.display_name)));
      drawChips();
      const err = h('p', { class: 'err-text', hidden: true });
      const save = h('button', { class: 'btn primary small', type: 'submit' }, '기록하기');
      const f = h('form', { class: 'item-form', novalidate: true },
        h('div', { class: 'grid-form' },
          h('label', { class: 'f wide' }, '어디에 썼나요', ttl), h('label', { class: 'f' }, '금액(원)', amt),
          h('label', { class: 'f' }, '낸 사람', payer), h('label', { class: 'f' }, '날짜', when), h('label', { class: 'f wide' }, '메모', memo)),
        h('div', { class: 'ctrls' }, h('span', { class: 'eyebrow', text: '나눌 사람' }), chips,
          h('div', { class: 'row' },
            h('button', { class: 'btn small ghost', type: 'button', onclick: () => { members.forEach(m => splitSel.add(m.user_id)); drawChips(); } }, '모두'),
            h('button', { class: 'btn small ghost', type: 'button', onclick: () => { splitSel.clear(); drawChips(); } }, '모두 빼기'))),
        err, h('div', {}, save));
      f.addEventListener('submit', async e => {
        e.preventDefault(); err.hidden = true;
        const a = parseInt(amt.value, 10);
        if (!ttl.value.trim()) { err.textContent = '어디에 썼는지 적어 주세요.'; err.hidden = false; return; }
        if (!(a >= 1 && a <= 100000000)) { err.textContent = '금액을 1원~1억 원 사이로 적어 주세요.'; err.hidden = false; return; }
        if (!splitSel.size) { err.textContent = '나눌 사람을 한 명 이상 골라 주세요.'; err.hidden = false; return; }
        save.disabled = true;
        try {
          rows.push(await B.insert('expenses', { event_id: ev.id, title: ttl.value.trim(), amount: a, paid_by: payer.value, split: [...splitSel], spent_on: when.value || null, memo: memo.value.trim() }));
          ttl.value = ''; amt.value = ''; memo.value = ''; formOpen = false; notify(); render();
        } catch (ex) { err.textContent = '기록하지 못했어요: ' + ex.message; err.hidden = false; }
        finally { save.disabled = false; }
      });
      // 기록이 있으면 폼은 접어 두고 버튼으로 열기 (휴대폰에서 목록이 폼에 밀리지 않게)
      const openBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => { formOpen = true; syncForm(); ttl.focus(); } }, '+ 쓴 돈 기록하기');
      let formOpen = false;
      syncForm = () => { const show = formOpen || !rows.length; f.hidden = !show; openBtn.hidden = show; };
      formBox.append(openBtn, f);
      syncForm();
      list.replaceChildren(h('div', { class: 'empty', text: '불러오는 중…' }));
      load();
    }

    // ═══════════════ 다이어리 ═══════════════
    async function tabDiary() {
      const list = h('div', { style: 'display:grid;gap:16px' });
      const composeBox = h('div');
      mount(composeBox, list);
      let rows = [];
      let urls = {};
      let editing = false;
      async function load() {
        try {
          rows = await B.list('diary_entries', ev.id);
          const paths = rows.flatMap(r => r.photos || []);
          urls = paths.length ? await B.photoUrls(paths) : {};
          if (!stale()) render();
        } catch (e) { list.replaceChildren(h('div', { class: 'banner err', text: '다이어리를 불러오지 못했어요.' })); }
      }
      refresh = () => { if (!editing) load(); };
      function render() {
        if (!rows.length) { list.replaceChildren(h('div', { class: 'empty', text: '아직 기록이 없어요.' })); return; }
        const sortedRows = rows.slice().sort((a, b) => (b.entry_date || '').localeCompare(a.entry_date || '') || b.created_at.localeCompare(a.created_at));
        list.replaceChildren(...sortedRows.map(entryEl));
      }
      function entryEl(r) {
        const mine = r.author_id === me.id;
        const del = (mine || isOwner) ? h('button', { class: 'btn small ghost danger', type: 'button' }, '삭제') : null;
        if (del) del.onclick = async () => {
          if (!await ask({ title: '이 글을 지울까요?', body: (r.photos || []).length ? `올린 사진 ${(r.photos || []).length}장도 같이 지워져요.` : '' })) return;
          try { await B.deletePhotos(r.photos || []).catch(() => {}); await B.remove('diary_entries', r.id); rows = rows.filter(x => x.id !== r.id); notify(); render(); } catch { del.textContent = '삭제 실패'; }
        };
        const edit = mine ? h('button', { class: 'btn small ghost', type: 'button', onclick: () => { composeBox.replaceChildren(composer(r)); composeBox.scrollIntoView({ behavior: 'smooth' }); } }, '수정') : null;
        const art = h('article', { class: 'panel diary' },
          h('div', { class: 'panel-head' },
            h('div', {}, h('div', { class: 'eyebrow', text: (r.entry_date ? D.long(r.entry_date) : '날짜 없음') + ' · ' + memberName(r.author_id) }),
              r.title ? h('h3', { text: r.title }) : null),
            r.mood ? h('span', { class: 'badge mood-' + r.mood, text: MOODS[r.mood] }) : null),
          r.body ? h('p', { class: 'diary-body', text: r.body }) : null,
          (r.photos || []).length ? h('div', { class: 'photos' }, r.photos.map(p => urls[p] ? h('button', { type: 'button', class: 'ph', onclick: () => lightbox(urls[p]) }, h('img', { src: urls[p], alt: '여행 사진', loading: 'lazy' })) : h('div', { class: 'ph missing', text: '사진 없음' }))) : null,
          (edit || del) ? h('div', { class: 'row', style: 'justify-content:flex-end' }, edit, del) : null);
        ctxMenu(art, () => [
          edit ? { icon: '✎', label: '글 수정', run: () => edit.click() } : null,
          '-',
          del ? { icon: '🗑', label: '글 삭제', danger: true, run: () => del.click() } : null,
        ]);
        return art;
      }
      function composer(r) {
        editing = !!r;
        const dt = h('input', { type: 'date', value: r ? (r.entry_date || '') : (ev.confirmed_start && (D.today() < ev.confirmed_start || D.today() > ev.confirmed_end) ? ev.confirmed_start : D.today()) });
        const ttl = h('input', { type: 'text', maxlength: '60', placeholder: '제목 (선택)', value: r ? r.title : '' });
        const bd = h('textarea', { rows: '4', maxlength: '5000', placeholder: '오늘 어땠어요?', value: r ? r.body : '' });
        let mood = r ? r.mood : '';
        const moodBox = h('div', { class: 'who' });
        const drawMood = () => moodBox.replaceChildren(...Object.entries(MOODS).map(([k, v]) => h('button', { type: 'button', class: 'chip toggle', 'aria-pressed': String(mood === k), onclick: () => { mood = mood === k ? '' : k; drawMood(); } }, v)));
        drawMood();
        let keep = r ? (r.photos || []).slice() : [];
        let files = [];
        const preview = h('div', { class: 'photos small' });
        const drawPreview = () => preview.replaceChildren(
          ...keep.map(p => h('div', { class: 'ph' }, urls[p] ? h('img', { src: urls[p], alt: '' }) : null, h('button', { type: 'button', class: 'ph-x', 'aria-label': '사진 빼기', onclick: () => { keep = keep.filter(x => x !== p); drawPreview(); } }, '✕'))),
          ...files.map((f, i) => h('div', { class: 'ph' }, h('img', { src: f.url, alt: '' }), h('button', { type: 'button', class: 'ph-x', 'aria-label': '사진 빼기', onclick: () => { URL.revokeObjectURL(f.url); files.splice(i, 1); drawPreview(); } }, '✕'))));
        drawPreview();
        const fileIn = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic,image/*', multiple: true, id: 'diary-files', class: 'sr' });
        const err = h('p', { class: 'err-text', hidden: true });
        fileIn.onchange = async () => {
          err.hidden = true;
          for (const file of [...fileIn.files]) {
            if (keep.length + files.length >= 6) { err.textContent = '사진은 한 글에 6장까지 올릴 수 있어요.'; err.hidden = false; break; }
            try { const blob = await shrinkPhoto(file); files.push({ blob, url: URL.createObjectURL(blob) }); }
            catch (ex) { err.textContent = ex.message; err.hidden = false; }
          }
          fileIn.value = ''; drawPreview();
        };
        const save = h('button', { class: 'btn primary small', type: 'submit' }, r ? '저장' : '기록 남기기');
        const f = h('form', { class: 'panel', novalidate: true },
          h('h2', { text: r ? '기록 고치기' : '여행 다이어리' }),
          h('div', { class: 'grid-form' }, h('label', { class: 'f' }, '날짜', dt), h('label', { class: 'f wide' }, '제목', ttl)),
          bd,
          h('div', { class: 'ctrls' }, h('span', { class: 'eyebrow', text: '오늘의 기분' }), moodBox),
          h('div', { class: 'row' }, h('label', { class: 'btn small', for: 'diary-files' }, '사진 추가'), fileIn, h('span', { class: 'hint', text: '사진 속 위치 정보는 올릴 때 지워져요. 다른 사람이 나온 사진은 동의를 받고 올려 주세요.' })),
          preview, err,
          h('div', { class: 'row' }, save, h('button', { class: 'btn small ghost', type: 'button', onclick: () => { editing = false; files.forEach(x => URL.revokeObjectURL(x.url)); closed(); } }, '취소')));
        f.addEventListener('submit', async e => {
          e.preventDefault(); err.hidden = true;
          if (!bd.value.trim() && !ttl.value.trim() && !keep.length && !files.length) { err.textContent = '내용이나 사진을 넣어 주세요.'; err.hidden = false; return; }
          save.disabled = true; save.textContent = files.length ? '사진 올리는 중…' : '저장 중…';
          const uploaded = [];
          try {
            for (const fl of files) uploaded.push(await B.uploadPhoto(ev.id, fl.blob));
            const row = { entry_date: dt.value || null, title: ttl.value.trim(), body: bd.value.trim(), mood, photos: [...keep, ...uploaded] };
            if (r) {
              const removed = (r.photos || []).filter(p => !keep.includes(p));
              Object.assign(r, await B.update('diary_entries', r.id, row));
              if (removed.length) B.deletePhotos(removed).catch(() => {});
            } else rows.push(await B.insert('diary_entries', { ...row, event_id: ev.id }));
            files.forEach(x => URL.revokeObjectURL(x.url));
            editing = false; notify();
            closed();
            await load();
          } catch (ex) {
            if (uploaded.length) B.deletePhotos(uploaded).catch(() => {});
            err.textContent = '저장하지 못했어요: ' + (ex.message || ex); err.hidden = false; save.disabled = false; save.textContent = r ? '저장' : '기록 남기기';
          }
        });
        return f;
      }
      function lightbox(src) {
        const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-label': '사진 크게 보기', onclick: () => box.remove() },
          h('img', { src, alt: '여행 사진' }), h('button', { type: 'button', class: 'btn small', onclick: () => box.remove() }, '닫기'));
        document.body.append(box);
        const onKey = e => { if (e.key === 'Escape') { box.remove(); document.removeEventListener('keydown', onKey); } };
        document.addEventListener('keydown', onKey);
        addCleanup(() => box.remove());
      }
      // 처음엔 접어 두고 "기록 쓰기"를 누르면 폼이 열림 (기록이 먼저 보이게)
      function closed() {
        composeBox.replaceChildren(h('section', { class: 'panel diary-cta' },
          h('div', { class: 'panel-head' },
            h('div', {}, h('h2', { text: '여행 다이어리' }), h('p', { class: 'hint', text: '사진과 한 줄 기록을 남기면 같이 간 사람 모두 볼 수 있어요.' })),
            h('button', { class: 'btn primary', type: 'button', onclick: () => { composeBox.replaceChildren(composer(null)); const t = composeBox.querySelector('textarea'); if (t) t.focus(); } }, '+ 기록 쓰기'))));
      }
      closed();
      list.replaceChildren(h('div', { class: 'empty', text: '불러오는 중…' }));
      load();
    }

    // ═══════════════ 멤버·설정 ═══════════════
    // 오른쪽(폰은 위쪽) 메뉴에서 항목을 고르면 그 설정만 보여 줌
    function tabPeople() {
      const SEC_KEY = 'eb-set-sec';
      const meRow = members.find(m => m.user_id === me.id);
      const myName = h('input', { type: 'text', maxlength: '30', value: meRow ? meRow.display_name : me.name });
      const nameMsg = h('span', { class: 'hint' });
      const nameBtn = h('button', { class: 'btn small', type: 'button', onclick: async () => {
        const n = myName.value.trim(); if (!n) return;
        try { await B.renameMember(ev.id, n); nameMsg.textContent = '바꿨어요'; notify(); } catch (e) { nameMsg.textContent = '바꾸지 못했어요'; }
      } }, '이름 바꾸기');
      const memberList = h('ul', { class: 'members' }, members.map(m => {
        const kick = isOwner && m.user_id !== me.id ? h('button', { class: 'btn small ghost danger', type: 'button' }, '내보내기') : null;
        if (kick) kick.onclick = async () => {
          if (!await ask({ title: `${m.display_name}님을 내보낼까요?`, body: '이 사람의 날짜 응답이 지워지고, 초대 링크로 다시 들어올 수 있어요.', ok: '내보내기' })) return;
          try { await B.removeMember(ev.id, m.user_id); notify(); U.route(); } catch { kick.textContent = '실패'; }
        };
        const li = h('li', {}, h('span', { text: m.display_name + (m.user_id === me.id ? ' (나)' : '') }),
          m.role === 'owner' ? h('span', { class: 'badge host', text: '방장' }) : null, kick);
        ctxMenu(li, () => [
          m.user_id === me.id ? { icon: '✎', label: '내 이름 바꾸기', run: () => { myName.focus(); myName.select(); } } : null,
          kick ? { icon: '🚪', label: `${m.display_name}님 내보내기`, danger: true, run: () => kick.click() } : null,
        ]);
        return li;
      }));
      const secs = [
        { key: 'members', icon: '👥', label: '멤버', value: `${members.length}명`, body: () => [
          h('h2', { text: `멤버 ${members.length}명` }), memberList,
          h('div', { class: 'row' }, h('label', { class: 'f', style: 'flex:1;min-width:180px' }, '이 여행에서 내 이름', myName), h('div', { style: 'align-self:flex-end' }, nameBtn), nameMsg)] },
        ...(isOwner ? ownerSecs().filter(Boolean) : [
          { key: 'leave', icon: '↩', label: '여행에서 나가기', danger: true, body: () => {
            const leave = h('button', { class: 'btn solid-danger', type: 'button' }, '여행에서 나가기');
            leave.onclick = async () => {
              if (!await ask({ title: '이 여행에서 나갈까요?', body: '내 날짜 응답은 지워지고, 다시 들어오려면 초대 링크가 있어야 해요.', ok: '나가기' })) return;
              try { await B.leaveEvent(ev.id); go('#/'); } catch { leave.textContent = '나가지 못했어요'; }
            };
            return [h('h2', { text: '여행에서 나가기' }), h('p', { class: 'hint', text: '내 날짜 응답은 지워져요. 내가 쓴 일정표·준비물·다이어리 글은 남아요.' }), h('div', {}, leave)];
          } }]),
      ];
      let sel = (() => { try { return sessionStorage.getItem(SEC_KEY); } catch { return null; } })();
      if (!secs.some(x => x.key === sel)) sel = 'members';
      const pane = h('section', { class: 'panel set-pane', 'aria-live': 'polite' });
      const nav = h('nav', { class: 'set-nav', 'aria-label': '설정 메뉴' });
      function draw() {
        try { sessionStorage.setItem(SEC_KEY, sel); } catch {}
        const cur = secs.find(x => x.key === sel);
        pane.classList.toggle('danger', !!cur.danger);
        pane.replaceChildren(...cur.body().filter(Boolean));
        const btn = x => h('button', { type: 'button', class: 'set-nav-i' + (x.danger ? ' danger' : ''), 'aria-current': x.key === sel ? 'page' : null, onclick: () => { sel = x.key; draw(); if (innerWidth < 860) pane.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
          h('span', { class: 'set-ic', 'aria-hidden': 'true', text: x.icon }), h('span', { class: 'set-lb', text: x.label }), x.value ? h('small', { text: x.value }) : null);
        const normal = secs.filter(x => !x.danger), danger = secs.filter(x => x.danger);
        nav.replaceChildren(...[h('div', { class: 'set-nav-h', text: isOwner ? '여행 설정' : '설정' }), ...normal.map(btn),
          danger.length ? h('div', { class: 'set-nav-sep' }) : null, ...danger.map(btn)].filter(Boolean));
      }
      draw();
      mount(h('div', { class: 'set-layout' }, pane, nav));
    }
    function ownerSecs() {
      const t = h('input', { type: 'text', maxlength: '60', value: ev.title });
      const ds = h('textarea', { rows: '3', maxlength: '500', value: ev.description || '' });
      const msg = h('p', { class: 'hint' });
      const save = h('button', { class: 'btn primary small', type: 'button' }, '저장');
      save.onclick = async () => {
        const title = t.value.trim(); if (!title) { msg.textContent = '여행 이름을 적어 주세요.'; return; }
        save.disabled = true;
        try { await B.updateEvent(ev.id, { title, description: ds.value.trim() }); notify(); U.route(); } catch (e) { msg.textContent = '저장하지 못했어요: ' + e.message; save.disabled = false; }
      };
      const sumS = D.tripSummary(ev);
      const mode = MODES[ev.plan_mode] ? ev.plan_mode : 'free';
      const modeMsg = h('p', { class: 'hint' });
      return [
        { key: 'info', icon: '✎', label: '이름·소개', value: '', body: () => [
          h('h2', { text: '여행 이름·소개' }),
          h('label', { class: 'f' }, '여행 이름', t), h('label', { class: 'f' }, '소개', ds),
          h('div', { class: 'row' }, save), msg] },
        { key: 'dates', icon: '📅', label: '날짜·기간', value: ev.confirmed_start ? D.nightsLabel(days) : '미정', body: () => [
          h('h2', { text: '날짜·기간' }),
          h('p', { class: 'sub', text: ev.confirmed_start ? sumS.label : `${D.nightsLabel(days)} · 날짜 미정` }),
          dateTools(() => U.route(), true)] },
        { key: 'order', icon: '🔢', label: '진행 순서', value: ev.dates_first ? '날짜부터' : '자유롭게', body: () => {
          const omsg = h('p', { class: 'hint' });
          const opts = [
            [true, '날짜부터 정해요', '날짜가 확정될 때까지 일정표·준비물·정산·다이어리를 잠가요. 처음 온 멤버도 뭐부터 할지 헷갈리지 않아요.'],
            [false, '자유롭게 써요', '날짜가 정해지기 전에도 모든 탭을 바로 쓸 수 있어요.'],
          ];
          return [h('h2', { text: '진행 순서' }),
            h('div', { class: 'mode-pick', role: 'radiogroup', 'aria-label': '진행 순서' }, opts.map(([v, name, desc]) => h('button', {
              type: 'button', role: 'radio', class: 'mode-card', 'aria-checked': String(!!ev.dates_first === v),
              onclick: async () => {
                if (!!ev.dates_first === v) return;
                try { await B.updateEvent(ev.id, { dates_first: v }); notify(); U.route(); }
                catch (e) { omsg.textContent = '바꾸지 못했어요: ' + e.message; }
              } }, h('b', { text: name }), h('span', { text: desc })))),
            h('p', { class: 'hint', text: ev.confirmed_start ? '이미 날짜가 확정돼서 지금은 모든 탭이 열려 있어요.' : '어느 쪽이든 한눈에 탭의 "지금 할 일"이 순서대로 안내해요.' }), omsg];
        } },
        { key: 'mode', icon: '🧭', label: '계획 방식', value: MODES[mode].name, body: () => [
          h('h2', { text: '계획 방식' }),
          modeCards(mode, async k => {
            if (k === mode) return;
            try { await B.updateEvent(ev.id, { plan_mode: k }); markModeSet(); notify(); U.route(); }
            catch (e) { modeMsg.textContent = '방식을 바꾸지 못했어요: ' + e.message; }
          }),
          h('p', { class: 'hint', text: '바꿔도 적어 둔 일정은 그대로 남아요.' }), modeMsg] },
        destOn ? { key: 'dest', icon: '📍', label: '여행지', value: ev.dest_mode === 'set' && (ev.destination || '').trim() ? ev.destination.trim() : ev.dest_mode === 'ask' ? ((ev.destination || '').trim() ? '추천받아 ' + ev.destination.trim() : '추천 받는 중') : '아직', body: () => [
          h('h2', { text: '여행지' }),
          destStep(kind => { if (kind === 'ask') go(`#/e/${code}/where`); else U.route(); }),
          h('p', { class: 'hint', text: '"아직 안 정했어요"를 고르면 어디로 탭이 생겨서 팀원들이 가고 싶은 곳을 올리고 투표해요.' })] } : null,
        { key: 'invite', icon: '🔗', label: '초대 링크', body: () => {
          const rotate = h('button', { class: 'btn small', type: 'button' }, '초대 링크 새로 만들기');
          rotate.onclick = async () => {
            if (!await ask({ title: '초대 링크를 새로 만들까요?', body: '지금 링크는 더 이상 열리지 않아요. 이미 들어온 멤버는 그대로예요.', ok: '새로 만들기', danger: false })) return;
            try { const c = await B.rotateCode(ev.id); go(`#/e/${c}/people`); } catch { rotate.textContent = '실패했어요'; }
          };
          const li = h('input', { type: 'text', readonly: true, value: shareUrl(code), 'aria-label': '초대 링크', onfocus: e => e.target.select() });
          const cp = h('button', { class: 'btn primary small', type: 'button', onclick: () => copyText(shareUrl(code), cp, li) }, '복사');
          return [h('h2', { text: '초대 링크' }), h('div', { class: 'row' }, h('div', { style: 'flex:1;min-width:200px' }, li), cp),
            h('p', { class: 'hint', text: '링크가 엉뚱한 데 퍼졌을 때 새로 만들면 돼요. 이미 들어온 멤버는 그대로예요.' }), h('div', {}, rotate)];
        } },
        { key: 'delete', icon: '🗑', label: '여행 삭제', danger: true, body: () => {
          const del = h('button', { class: 'btn solid-danger', type: 'button' }, '이 여행 삭제');
          del.onclick = async () => {
            if (!await ask({ title: `'${ev.title}' 여행을 삭제할까요?`, body: '일정표, 정산, 다이어리 글과 사진까지 전부 지워지고 되돌릴 수 없어요.', ok: '여행 삭제' })) return;
            del.disabled = true;
            try {
              const entries = await B.list('diary_entries', ev.id).catch(() => []);
              await B.deletePhotos(entries.flatMap(r => r.photos || [])).catch(() => {});
              await B.deleteEvent(ev.id); go('#/');
            } catch { del.disabled = false; del.textContent = '삭제하지 못했어요'; }
          };
          return [h('h2', { text: '여행 삭제' }),
            h('p', { class: 'sub', text: `'${ev.title}'의 일정표, 날짜 응답, 준비물, 정산, 다이어리 글과 사진이 모두 지워져요. 되돌릴 수 없어요.` }),
            h('div', {}, del)];
        } },
      ];
    }
    function alertBox(where, text) { where.prepend(h('div', { class: 'banner err', text })); }
  }

  window.EBTrip = { view };
})();
