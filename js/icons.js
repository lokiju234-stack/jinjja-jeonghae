// 화면에 쓰는 선 아이콘 모음 (24×24). 이모지는 기기마다 모양이 달라서 쓰지 않음
(function () {
  const P = {
    link: '<path d="M10 13.5a4.6 4.6 0 0 0 6.9.5l2.8-2.8a4.6 4.6 0 0 0-6.5-6.5l-1.6 1.6"/><path d="M14 10.5a4.6 4.6 0 0 0-6.9-.5l-2.8 2.8a4.6 4.6 0 0 0 6.5 6.5l1.6-1.6"/>',
    settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
    lock: '<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    pin: '<path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    map: '<path d="M9 4 3.5 6.3V20L9 17.7l6 2.3 5.5-2.3V4L15 6.3 9 4z"/><path d="M9 4v13.7M15 6.3V20"/>',
    photo: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="8.8" cy="10" r="1.5"/><path d="m20.5 15.5-4.6-4.3L7.5 19"/>',
    like: '<path d="M7.5 11v9H4v-9h3.5zM7.5 11l3.7-7a2.4 2.4 0 0 1 2.4 2.4V9.5H18a2 2 0 0 1 2 2.3l-1 6.5a2 2 0 0 1-2 1.7H7.5"/>',
    chat: '<path d="M4 5.5h16v11h-9.5L6 20v-3.5H4z"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 13h9.4l.8-13M10.3 10.5v6M13.7 10.5v6"/>',
    edit: '<path d="M4.5 19.5h4L19 9l-4-4L4.5 15.5v4zM13 7l4 4"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 6V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h1"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    open: '<path d="M13.5 4.5h6v6M19.5 4.5 11 13M17.5 14v5.5h-13v-13H10"/>',
    undo: '<path d="M4.5 9.5H15a5 5 0 0 1 0 10h-4M8.5 5.5l-4 4 4 4"/>',
    user: '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20a7.2 7.2 0 0 1 14.4 0"/>',
    users: '<circle cx="9" cy="8.5" r="3.3"/><path d="M2.8 19.5a6.2 6.2 0 0 1 12.4 0M15.5 5.4a3.3 3.3 0 0 1 0 6.2M17.8 14.2a6.2 6.2 0 0 1 3.4 5.3"/>',
    exit: '<path d="M10.5 4.5h-5v15h5M15 8l4 4-4 4M19 12H9.5"/>',
    star: '<path d="m12 4 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8L12 4z"/>',
    route: '<circle cx="6" cy="18" r="2.3"/><circle cx="18" cy="6" r="2.3"/><path d="M8.3 18H16a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h7.7"/>',
    inbox: '<path d="m4 13 2.2-8h11.6L20 13v6.5H4V13zM4 13h4.8l1.2 2.5h4l1.2-2.5H20"/>',
    order: '<path d="M10 6.5h10M10 12h10M10 17.5h10M4.5 5v3M4 11h1.8L4 13.5h2M4 16.2h1.8v3H4"/>',
    square: '<rect x="5" y="5" width="14" height="14" rx="2.5"/>',
    plus: '<path d="M12 5.5v13M5.5 12h13"/>',
    minus: '<path d="M5.5 12h13"/>',
    close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
    down: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>',
    right: '<path d="m9.5 6.5 5.5 5.5-5.5 5.5"/>',
    left: '<path d="m14.5 6.5-5.5 5.5 5.5 5.5"/>',
    more: '<g fill="currentColor" stroke="none"><circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/></g>',
    // 일정 종류
    sight: '<path d="M3 18.5 9 8l3.8 6.6L15 11l6 7.5H3z"/><circle cx="17" cy="6.5" r="1.7"/>',
    food: '<path d="M6 4v5a2.5 2.5 0 0 0 5 0V4M8.5 4v16M17 20v-6.5h-2.5c0-5 .8-8.3 2.5-9.5v9.5"/>',
    move: '<path d="M4 16.5v-4L6 7h12l2 5.5v4H4zM4.3 12h15.4M6 16.5V19M18 16.5V19"/>',
    stay: '<path d="M3.5 19V6M3.5 15.5h17V19M20.5 15.5v-2.3a3 3 0 0 0-3-3H11v5.3"/><circle cx="7.2" cy="11.8" r="1.7"/>',
    activity: '<path d="M4 7.5h16v3a1.8 1.8 0 0 0 0 3.4v3H4v-3a1.8 1.8 0 0 0 0-3.4v-3zM14 7.5v9.4"/>',
    shop: '<path d="M5.5 8.5h13l1 11.5h-15l1-11.5zM9 11V7.5a3 3 0 0 1 6 0V11"/>',
    etc: '<circle cx="12" cy="12" r="7.5"/><path d="M12 8v4.5l2.8 1.7"/>',
    region: '<path d="M4 5h7v7H4zM13 5h7v14h-7zM4 14h7v5H4z"/>',
    plane: '<path fill="currentColor" stroke="none" d="M21.5 12c0-.9-.9-1.5-2-1.5h-4.6L10.2 3.500H8.300l2.300 7H6.200L4.500 8.300H3l1.100 3.700L3 15.700h1.500l1.700-2.200h4.400l-2.300 7h1.900l4.700-7h4.600c1.100 0 2-.6 2-1.500z"/>',
  };
  const NS = 'http://www.w3.org/2000/svg';
  window.EBIcon = (name, size = 18) => {
    const s = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ic' })) s.setAttribute(k, v);
    s.innerHTML = P[name] || '';
    return s;
  };
  window.EBIcon.has = name => name in P;
})();
