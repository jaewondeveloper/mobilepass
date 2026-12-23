import * as THREE from '../vendor/three.module.js';
import { Tracker } from './tracker.js';
import { Solver } from './solver.js';
import { Stage } from './stage.js';
import { Gestures } from './gestures.js';
import { Show } from './show.js';
import { demoFrame } from './demo.js';
import { PRESETS, HAIR_COLORS, OUTFIT_COLORS, SKIN_COLORS } from './config.js';
import { BACKGROUNDS } from './bg.js';
import { buildPanel } from './ui.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ───────────── 설정(저장) ─────────────
const DEFAULTS = {
  cfg: { ...PRESETS[0] }, bg: 'neon', quality: 'normal',
  track: { pose: true, hands: true, face: true },
  outline: true, sound: true, chat: true, missions: true, pip: true, skeleton: true,
  title: '첫 방송!', channel: '내 채널', cam: '',
};
function loadSettings() {
  try { const s = JSON.parse(localStorage.getItem('vt.settings') || '{}'); return { ...DEFAULTS, ...s, track: { ...DEFAULTS.track, ...(s.track || {}) }, cfg: { ...DEFAULTS.cfg, ...(s.cfg || {}) } }; } catch (e) { return { ...DEFAULTS }; }
}
const settings = loadSettings();
const save = () => { try { localStorage.setItem('vt.settings', JSON.stringify(settings)); } catch (e) { /* 무시 */ } };

// ───────────── 핵심 객체 ─────────────
const stage = new Stage($('gl'), $('bg'));
const tracker = new Tracker();
const solver = new Solver();
const show = new Show({ chat: $('chatList'), supers: $('superBox'), viewers: $('viewerCount'), fx: $('fx'), banner: $('banner'), missions: $('missions'), missionCount: $('missionCount'), subBtn: $('subBtn') });
const headPos = new THREE.Vector3();
const gestures = new Gestures((type) => {
  stage.avatar.head.getWorldPosition(headPos);
  const p = stage.project(headPos.x, headPos.y + 0.15, 0);
  show.onGesture(type, { x: p.x, y: Math.max(0.12, p.y) });
});
let mode = 'idle';          // 'idle'(카메라 없음/대기) | 'camera' | 'demo'
let started = false;

// 틱 상태
const tickState = { pipT: 0, hudT: 0, lastPresent: 0 };

// ───────────── 적용 함수 ─────────────
function applyAll() {
  stage.avatar.setConfig(settings.cfg);
  stage.setBackground(settings.bg);
  stage.setOutline(settings.outline);
  tracker.enabled = { ...settings.track };
  show.sound = settings.sound;
  document.body.classList.toggle('nochat', !settings.chat);
  document.body.classList.toggle('nomission', !settings.missions);
  $('pip').classList.toggle('off', !settings.pip || mode !== 'camera');
  $('chTitle').textContent = settings.title || '방송 중'; $('chName').textContent = settings.channel || '내 채널';
}
const api = {
  settings, save, PRESETS, HAIR_COLORS, OUTFIT_COLORS, SKIN_COLORS, BACKGROUNDS,
  setCfg(patch) { Object.assign(settings.cfg, patch); stage.avatar.setConfig(settings.cfg); save(); },
  setPreset(id) { const p = PRESETS.find((x) => x.id === id); settings.cfg = { ...p }; stage.avatar.setConfig(settings.cfg); save(); },
  setBg(id) { settings.bg = id; stage.setBackground(id); save(); },
  setQuality(q) { settings.quality = q; tracker.setQuality(q); save(); },
  setTrack(k, v) { settings.track[k] = v; tracker.enabled = { ...settings.track }; save(); },
  setFlag(k, v) { settings[k] = v; save(); applyAll(); },
  setText(k, v) { settings[k] = v; save(); applyAll(); },
  calibrate() { solver.calibrateHead(); show.banner('🙂 정면을 기준으로 맞췄어요', 1800); },
  resetCalibration() { solver.resetCalibration(); },
  toggleDemo() { if (mode === 'demo') { mode = tracker.cameraOn ? 'camera' : 'idle'; } else mode = 'demo'; applyAll(); return mode === 'demo'; },
  isDemo: () => mode === 'demo',
  async cameras() { return tracker.listCameras(); },
  async reconnect(id) { settings.cam = id || ''; save(); await connectCamera(); },
  fullscreen() { const d = document, el = d.documentElement; if (d.fullscreenElement) d.exitFullscreen(); else (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el); },
  info() { return { delegate: tracker.delegate, fps: tracker.fps, cost: tracker.cost, errors: tracker.errors, mode }; },
};
const panel = buildPanel(api);

// ───────────── 카메라/모델 시작 ─────────────
async function connectCamera() {
  try {
    await tracker.startCamera(settings.cam || undefined);
    mode = mode === 'demo' ? 'demo' : 'camera';
    const v = tracker.video; $('pipVideo').replaceWith(v); v.id = 'pipVideo';
    applyAll();
    return true;
  } catch (e) {
    console.warn(e);
    let msg = '카메라를 열 수 없어요.';
    if (e && e.name === 'NotAllowedError') msg = '카메라 사용을 허용해 주세요. (주소창 왼쪽 자물쇠 → 카메라 허용)';
    else if (e && e.name === 'NotFoundError') msg = '연결된 카메라가 없어요. 데모 모드로 볼 수 있어요.';
    else if (e && e.message) msg = e.message;
    $('startMsg').textContent = msg;
    return false;
  }
}

async function start(withCamera) {
  $('startMsg').textContent = '';
  show.unlockAudio();
  $('loading').classList.remove('hidden');
  const setMsg = (m) => { $('loadMsg').textContent = m; };
  try {
    if (!tracker.ready) {
      setMsg('AI 엔진 불러오는 중… (처음엔 조금 걸려요)');
      await tracker.init(setMsg);
      if (settings.quality !== 'normal') tracker.setQuality(settings.quality);
    }
  } catch (e) {
    console.error(e);
    $('loading').classList.add('hidden');
    $('startMsg').textContent = 'AI 엔진을 불러오지 못했어요: ' + (e && e.message ? e.message : e) + ' — 데모 모드로 시작해요.';
    withCamera = false;
  }
  if (withCamera) {
    setMsg('카메라 연결 중…');
    const ok = await connectCamera();
    if (!ok) { $('loading').classList.add('hidden'); return; }
  } else {
    mode = 'demo';
  }
  $('loading').classList.add('hidden');
  $('start').classList.add('hidden');
  started = true; applyAll();
  show.banner(mode === 'demo' ? '🎬 데모 모드예요' : '🔴 방송 시작!', 2200);
  try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(() => {}); } catch (e) { /* 무시 */ }
}

$('btnStart').addEventListener('click', () => start(true));
$('btnDemo').addEventListener('click', () => start(false));
$('subBtn').addEventListener('click', () => { show.unlockAudio(); show.subscribe(); });
for (const b of document.querySelectorAll('#toolbar button')) {
  b.addEventListener('click', () => {
    show.unlockAudio();
    const a = b.dataset.act;
    if (a === 'char' || a === 'bg' || a === 'set') panel.open(a);
    else if (a === 'full') api.fullscreen();
    else if (a === 'pip') { settings.pip = !settings.pip; save(); applyAll(); }
    else if (a === 'shot') takePhoto();
  });
}
$('panelClose').addEventListener('click', () => panel.close());

// ───────────── 사진 ─────────────
let shotUrl = null;
async function takePhoto() {
  if (!started) return;
  const cnt = $('count');
  for (const n of ['3', '2', '1']) { cnt.textContent = n; show.beep([[660, 0.08]]); await new Promise((r) => setTimeout(r, 800)); }
  cnt.textContent = '';
  $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
  show.beep([[1200, 0.05], [800, 0.1]]);
  stage.capture((canvas) => {
    shotUrl = canvas.toDataURL('image/png');
    $('shotImg').src = shotUrl; $('shotModal').classList.remove('hidden');
  });
}
$('shotClose').addEventListener('click', () => $('shotModal').classList.add('hidden'));
$('shotSave').addEventListener('click', () => {
  if (!shotUrl) return;
  const name = `버튜버_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.png`;
  if (window.AndroidBridge && window.AndroidBridge.saveImage) {
    const ok = window.AndroidBridge.saveImage(shotUrl.split(',')[1], name);
    show.banner(ok ? '✅ 사진을 저장했어요' : '저장하지 못했어요', 1800);
  } else { const a = document.createElement('a'); a.href = shotUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
});

// 키보드 단축키(노트북으로 테스트할 때)
window.addEventListener('keydown', (e) => {
  if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === 'f') api.fullscreen();
  else if (e.key === 'd') api.toggleDemo();
  else if (e.key === 'c') api.calibrate();
  else if (e.key === 'p') takePhoto();
  else if (e.key === 'Escape') panel.close();
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

// ───────────── PIP 뼈대 그리기 ─────────────
const POSE_LINES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [28, 30], [30, 32], [27, 31], [28, 32]];
const HAND_LINES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const skel = $('pipSkel'), sctx = skel.getContext('2d');
function drawSkeleton(now) {
  if (!settings.pip || !settings.skeleton || mode !== 'camera') return;
  const v = tracker.video, w = v.videoWidth || 640, h = v.videoHeight || 480;
  if (skel.width !== 320) { skel.width = 320; skel.height = Math.round(320 * h / w); }
  const W = skel.width, H = skel.height;
  sctx.clearRect(0, 0, W, H);
  const L = tracker.latest;
  sctx.lineWidth = 3; sctx.lineCap = 'round';
  if (L.pose) {
    const p = L.pose.norm; sctx.strokeStyle = '#ffd36b';
    for (const [a, b] of POSE_LINES) { if ((p[a].visibility ?? 1) < 0.4 || (p[b].visibility ?? 1) < 0.4) continue; sctx.beginPath(); sctx.moveTo(p[a].x * W, p[a].y * H); sctx.lineTo(p[b].x * W, p[b].y * H); sctx.stroke(); }
  }
  if (L.hands) for (const hd of L.hands.list) {
    sctx.strokeStyle = '#7dff9b';
    for (const [a, b] of HAND_LINES) { sctx.beginPath(); sctx.moveTo(hd.norm[a].x * W, hd.norm[a].y * H); sctx.lineTo(hd.norm[b].x * W, hd.norm[b].y * H); sctx.stroke(); }
  }
  if (L.face && L.face.norm) { sctx.fillStyle = 'rgba(255,120,200,.8)'; for (let i = 0; i < L.face.norm.length; i += 6) { const q = L.face.norm[i]; sctx.fillRect(q.x * W - 1, q.y * H - 1, 2.2, 2.2); } }
}
const chips = { pose: document.querySelector('#chips [data-k=pose]'), hands: document.querySelector('#chips [data-k=hands]'), face: document.querySelector('#chips [data-k=face]') };

// ───────────── 메인 루프 ─────────────
let last = performance.now(), frames = 0, fpsT = last, fps = 0, slowFrames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
  frames++; if (now - fpsT > 1000) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; autoQuality(fps); }
  const t = now / 1000;
  if (!started) { // 시작 화면 뒤에서 대기 모션
    const f = demoFrame(t, 'idle');
    solver.update(dt, { pose: null, face: null, hands: [], idle: f });
    stage.avatar.update(solver.state, dt, t); stage.update(dt, 0, 0); stage.render(t, null);
    return;
  }
  const L = tracker.latest;
  let pose = null, face = null, hands = [];
  if (mode === 'camera') {
    tracker.step(now);
    pose = L.pose && now - L.pose.t < 500 ? L.pose : null;
    face = L.face && now - L.face.t < 500 ? L.face : null;
    hands = L.hands && now - L.hands.t < 300 ? L.hands.list : [];
  } else if (mode === 'demo') {
    const f = demoFrame(t, 'demo'); pose = f.pose; face = f.face; hands = f.hands;
  }
  const present = !!(pose || face);
  const idle = present && pose && face ? null : demoFrame(t, 'idle');
  solver.update(dt, { pose, face, hands, idle });
  const S = solver.state;
  stage.avatar.update(S, dt, t);
  stage.update(dt, S.upperOnly, S.rootX);
  stage.render(t, tracker.video);

  // 동작 인식 + 방송 효과
  gestures.tick(dt);
  gestures.update(now, { hands: { L: S.handNorm && S.handNorm.L ? S.handNorm.L.norm : null, R: S.handNorm && S.handNorm.R ? S.handNorm.R.norm : null }, pose, bs: face ? face.bs : null });
  if (present) tickState.lastPresent = now;
  const people = present || now - tickState.lastPresent < 1500;
  show.tick(dt, people);
  $('hint').classList.toggle('on', !people && mode === 'camera');

  // 느린 주기 UI
  tickState.hudT += dt;
  if (tickState.hudT > 0.12) {
    tickState.hudT = 0;
    if (mode === 'camera') {
      chips.pose.classList.toggle('ok', !!pose); chips.hands.classList.toggle('ok', !!(hands && hands.length)); chips.face.classList.toggle('ok', !!face);
      $('fps').textContent = `${Math.round(fps)}fps`;
      drawSkeleton(now);
    }
  }
}

// 렌더가 계속 느리면 윤곽선을 끄고 해상도를 낮춰 부드럽게
let lowCount = 0, autoLight = false;
function autoQuality(f) {
  if (!started) return;
  if (f < 18) lowCount++; else lowCount = Math.max(0, lowCount - 1);
  if (lowCount >= 4) {
    lowCount = 0;
    if (stage.maxRenderW > 1100) { stage.maxRenderW = 1100; stage.resize(); console.info('렌더 해상도 낮춤'); }
    else if (mode === 'camera' && settings.quality !== 'light' && !autoLight) { autoLight = true; api.setQuality('light'); show.banner('기기가 느려서 인식을 가볍게 바꿨어요', 3000); }
    else if (stage.avatar.outlineOn) { stage.setOutline(false); console.info('윤곽선 끔'); }
  }
}

applyAll();
requestAnimationFrame(frame);

// 서비스 워커(오프라인) — 안드로이드 앱(WebView) 안에서는 필요 없음
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.AndroidBridge) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// 안드로이드 뒤로가기 버튼: 열려 있는 창을 먼저 닫는다(닫을 게 없으면 false)
window.__vtBack = () => {
  if (!$('shotModal').classList.contains('hidden')) { $('shotModal').classList.add('hidden'); return true; }
  if (!$('panel').classList.contains('closed')) { panel.close(); return true; }
  return false;
};

// 디버그/테스트용 훅
window.__vt = { api, stage, solver, tracker, show, gestures, start, get mode() { return mode; } };
if (params.has('demo')) setTimeout(() => start(false), 300);
if (params.has('camera')) setTimeout(() => start(true), 300);
