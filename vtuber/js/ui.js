// 옆 패널: 캐릭터 고르기·꾸미기 / 배경 / 설정
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};

export function buildPanel(api) {
  const panel = document.getElementById('panel'), body = document.getElementById('panelBody'), tabs = document.getElementById('tabs');
  const TABS = [['char', '🎭 캐릭터'], ['bg', '🖼️ 배경'], ['set', '⚙️ 설정']];
  let cur = 'char';

  function seg(options, value, onPick) {
    const box = h('div', { class: 'seg' });
    for (const [v, label] of options) {
      const b = h('button', { class: v === value ? 'on' : '', onclick: () => { [...box.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); onPick(v); } }, label);
      box.append(b);
    }
    return box;
  }
  function swatches(colors, value, onPick) {
    const box = h('div', { class: 'sw' });
    for (const c of colors) {
      const b = h('button', { style: `background:${c}`, class: c.toLowerCase() === (value || '').toLowerCase() ? 'on' : '', 'aria-label': c, onclick: () => { [...box.children].forEach((x) => x.classList.remove('on')); b.classList.add('on'); onPick(c); } });
      box.append(b);
    }
    return box;
  }
  function toggle(label, on, onChange) {
    const t = h('div', { class: 'tg' + (on ? ' on' : ''), role: 'switch', onclick: () => { const v = !t.classList.contains('on'); t.classList.toggle('on', v); onChange(v); } }, h('span', {}, label), h('i', { class: 'sw2' }));
    return t;
  }
  const sec = (title, ...kids) => h('div', { class: 'sec' }, title ? h('h3', {}, title) : null, ...kids);

  function renderChar() {
    const cfg = api.settings.cfg;
    const grid = h('div', { class: 'grid' });
    for (const p of api.PRESETS) {
      const b = h('button', { class: 'cardbtn' + (cfg.id === p.id ? ' on' : ''), onclick: () => { api.setPreset(p.id); render(); } }, h('span', { class: 'em' }, p.emoji), h('b', {}, p.name), h('small', {}, p.desc));
      grid.append(b);
    }
    body.replaceChildren(
      sec('캐릭터 고르기', grid),
      sec('머리 모양', seg([['short', '짧은 머리'], ['bob', '단발'], ['long', '긴 머리']], cfg.hairStyle, (v) => api.setCfg({ hairStyle: v }))),
      sec('머리 색', swatches(api.HAIR_COLORS, cfg.hair, (c) => api.setCfg({ hair: c }))),
      sec('옷 색', swatches(api.OUTFIT_COLORS, cfg.top, (c) => api.setCfg({ top: c }))),
      sec('치마·바지 색', swatches(api.OUTFIT_COLORS, cfg.bottom, (c) => api.setCfg({ bottom: c }))),
      sec('눈 색', swatches(['#ff5f9f', '#33c9ff', '#b27cff', '#ffb02e', '#4a6cff', '#3ddc84', '#ff5a5a'], cfg.eye, (c) => api.setCfg({ eye: c }))),
      sec('피부 색', swatches(api.SKIN_COLORS, cfg.skin, (c) => api.setCfg({ skin: c }))),
      sec('귀', seg([['none', '없음'], ['cat', '고양이'], ['bunny', '토끼'], ['bear', '곰']], cfg.ears, (v) => api.setCfg({ ears: v }))),
      sec('옷차림', seg([['skirt', '치마'], ['shorts', '반바지']], cfg.bottomType, (v) => api.setCfg({ bottomType: v }))),
      sec('꾸미기',
        toggle('🎧 헤드폰', cfg.headphones, (v) => api.setCfg({ headphones: v })),
        toggle('👓 안경', cfg.glasses, (v) => api.setCfg({ glasses: v })),
        toggle('🎀 트윈테일', cfg.tails, (v) => api.setCfg({ tails: v })),
        toggle('😺 고양이 입', cfg.catMouth, (v) => api.setCfg({ catMouth: v }))),
    );
  }

  function renderBg() {
    const grid = h('div', { class: 'grid' });
    for (const b of api.BACKGROUNDS) {
      const el = h('button', { class: 'cardbtn' + (api.settings.bg === b.id ? ' on' : ''), onclick: () => { api.setBg(b.id); render(); } }, h('span', { class: 'em' }, b.emoji), h('b', {}, b.name));
      grid.append(el);
    }
    body.replaceChildren(sec('배경 고르기', grid), h('p', { class: 'note' }, '“내 카메라”는 내 모습 뒤에 실제 방 배경이 보여요. “초록 화면”은 방송 프로그램의 크로마키용이에요.'));
  }

  function renderSet() {
    const s = api.settings;
    const camSel = h('select', {}, h('option', { value: '' }, '자동 선택'));
    api.cameras().then((list) => { list.forEach((d, i) => camSel.append(h('option', { value: d.deviceId, selected: d.deviceId === s.cam }, d.label || `카메라 ${i + 1}`))); });
    const info = h('p', { class: 'note', id: 'infoLine' }, '');
    const upd = () => { const i = api.info(); info.textContent = `모드: ${i.mode} · 가속: ${i.delegate} · 몸 ${i.fps.pose.toFixed(0)} / 손 ${i.fps.hands.toFixed(0)} / 얼굴 ${i.fps.face.toFixed(0)} fps` + (i.errors.length ? ' · 일부 오류: ' + i.errors.length : ''); };
    upd(); const iv = setInterval(() => { if (cur !== 'set' || panel.classList.contains('closed')) return clearInterval(iv); upd(); }, 1000);

    body.replaceChildren(
      sec('방송 이름', h('div', { class: 'field' }, h('label', {}, '방송 제목'), h('input', { value: s.title, maxlength: 24, oninput: (e) => api.setText('title', e.target.value) })),
        h('div', { class: 'field' }, h('label', {}, '채널 이름'), h('input', { value: s.channel, maxlength: 16, oninput: (e) => api.setText('channel', e.target.value) }))),
      sec('카메라', h('div', { class: 'field' }, camSel), h('button', { class: 'btn', onclick: async () => { await api.reconnect(camSel.value); } }, '📷 이 카메라로 다시 연결'),
        h('button', { class: 'btn alt', onclick: () => api.calibrate() }, '🙂 지금 모습을 정면으로 맞추기'),
        h('p', { class: 'note' }, '카메라가 위나 옆에 달려 있어 고개가 항상 기울어 보이면, 정면을 보고 이 버튼을 눌러 주세요.')),
      sec('인식할 부위', toggle('🧍 몸 · 팔 · 다리 · 발', s.track.pose, (v) => api.setTrack('pose', v)), toggle('🖐️ 손가락', s.track.hands, (v) => api.setTrack('hands', v)), toggle('🙂 얼굴 · 표정', s.track.face, (v) => api.setTrack('face', v)),
        h('p', { class: 'note' }, '기기가 느리면 일부를 꺼 보세요. 꺼진 부분은 캐릭터가 알아서 움직여요.')),
      sec('인식 성능', seg([['light', '가볍게'], ['normal', '보통'], ['high', '정밀']], s.quality, (v) => api.setQuality(v)), info),
      sec('화면', toggle('✏️ 캐릭터 윤곽선', s.outline, (v) => api.setFlag('outline', v)), toggle('💬 시청자 채팅', s.chat, (v) => api.setFlag('chat', v)), toggle('🎯 미션 목록', s.missions, (v) => api.setFlag('missions', v)),
        toggle('🧍 내 모습(카메라) 보기', s.pip, (v) => api.setFlag('pip', v)), toggle('🦴 뼈대 표시', s.skeleton, (v) => api.setFlag('skeleton', v)), toggle('🔊 효과음', s.sound, (v) => api.setFlag('sound', v))),
      sec('기타', h('button', { class: 'btn alt', onclick: () => { api.toggleDemo(); } }, '🎬 데모 모드 켜기/끄기'), h('button', { class: 'btn alt', onclick: () => api.fullscreen() }, '⛶ 전체화면')),
    );
  }

  function render() { ({ char: renderChar, bg: renderBg, set: renderSet })[cur](); [...tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.t === cur)); }
  for (const [id, label] of TABS) tabs.append(h('button', { 'data-t': id, onclick: () => { cur = id; render(); } }, label));

  return {
    open(tab) { cur = tab || cur; render(); panel.classList.remove('closed'); },
    close() { panel.classList.add('closed'); },
  };
}
