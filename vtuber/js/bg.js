// 배경 그리기(2D 캔버스). 화면 뒤 배경과 사진 촬영 합성에 같은 함수를 쓴다.
export const BACKGROUNDS = [
  { id: 'neon', name: '네온 스튜디오', emoji: '🌌' },
  { id: 'room', name: '방송 방', emoji: '🏠' },
  { id: 'stage', name: '콘서트 무대', emoji: '🎤' },
  { id: 'sky', name: '맑은 하늘', emoji: '☀️' },
  { id: 'space', name: '우주', emoji: '🪐' },
  { id: 'class', name: '교실', emoji: '🏫' },
  { id: 'camera', name: '내 카메라', emoji: '📷' },
  { id: 'green', name: '초록 화면', emoji: '🟩' },
];

// 매번 똑같은 무작위(별, 보케 등)가 나오도록 간단한 난수
function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
const R = rng(42);
const STARS = Array.from({ length: 160 }, () => ({ x: R(), y: R(), r: 0.4 + R() * 1.6, p: R() * 6.28, s: 0.5 + R() * 2 }));
const BOKEH = Array.from({ length: 26 }, () => ({ x: R(), y: R(), r: 0.02 + R() * 0.06, h: 280 + R() * 80, s: 0.01 + R() * 0.03, p: R() * 6.28 }));
const CROWD = Array.from({ length: 34 }, () => ({ x: R(), h: 0.07 + R() * 0.05, p: R() * 6.28, c: Math.floor(R() * 5), r: 0.018 + R() * 0.012 }));
const CITY = Array.from({ length: 16 }, () => ({ w: 0.04 + R() * 0.06, h: 0.15 + R() * 0.5, lit: R() }));
const CLOUDS = Array.from({ length: 6 }, () => ({ x: R(), y: 0.1 + R() * 0.4, s: 0.6 + R() * 0.9, v: 0.004 + R() * 0.008 }));
const STICK = ['#ff4d8d', '#4dd2ff', '#ffe14d', '#7dff6b', '#c07bff'];

const grad = (c, x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, col]) => g.addColorStop(o, col)); return g; };

const painters = {
  neon(c, w, h, t) {
    c.fillStyle = grad(c, 0, 0, 0, h, [[0, '#1b0f3d'], [0.55, '#5a2a8f'], [1, '#e0509a']]); c.fillRect(0, 0, w, h);
    for (const b of BOKEH) {
      const x = ((b.x + t * b.s) % 1.1) * w, y = (b.y + Math.sin(t * 0.4 + b.p) * 0.03) * h, r = b.r * h;
      const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `hsla(${b.h},90%,70%,0.55)`); g.addColorStop(1, `hsla(${b.h},90%,70%,0)`);
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.lineWidth = h * 0.012;
    for (let i = 0; i < 3; i++) {
      const rr = h * (0.28 + i * 0.12) + Math.sin(t + i) * h * 0.01;
      c.strokeStyle = `hsla(${300 + i * 25},100%,70%,${0.55 - i * 0.12})`; c.beginPath(); c.arc(w / 2, h * 0.52, rr, 0, 6.283); c.stroke();
    }
    c.fillStyle = grad(c, 0, h * 0.84, 0, h, [[0, 'rgba(255,120,200,0.0)'], [1, 'rgba(255,120,200,0.55)']]); c.fillRect(0, h * 0.84, w, h * 0.16);
  },
  room(c, w, h, t) {
    c.fillStyle = grad(c, 0, 0, 0, h, [[0, '#2a2145'], [1, '#4b3470']]); c.fillRect(0, 0, w, h);
    // 창문(밤 도시)
    const wx = w * 0.62, wy = h * 0.1, ww = w * 0.32, wh = h * 0.5;
    c.fillStyle = grad(c, 0, wy, 0, wy + wh, [[0, '#0f1b4d'], [1, '#6a4a9e']]); c.fillRect(wx, wy, ww, wh);
    let x = wx; c.save(); c.beginPath(); c.rect(wx, wy, ww, wh); c.clip();
    for (const b of CITY) { const bw = b.w * ww * 2.2, bh = b.h * wh; c.fillStyle = '#1a1535'; c.fillRect(x, wy + wh - bh, bw, bh);
      c.fillStyle = '#ffd86b'; for (let yy = wy + wh - bh + 6; yy < wy + wh - 4; yy += 14) if (((yy * 7 + x) % 5) < 2 + b.lit * 2) c.fillRect(x + 4, yy, 4, 5); x += bw + 2; }
    c.restore(); c.strokeStyle = '#d8c8ff'; c.lineWidth = 6; c.strokeRect(wx, wy, ww, wh);
    c.beginPath(); c.moveTo(wx + ww / 2, wy); c.lineTo(wx + ww / 2, wy + wh); c.moveTo(wx, wy + wh / 2); c.lineTo(wx + ww, wy + wh / 2); c.stroke();
    // LED 띠
    const hue = (t * 40) % 360; c.fillStyle = grad(c, 0, 0, w, 0, [[0, `hsl(${hue},90%,60%)`], [0.5, `hsl(${hue + 90},90%,60%)`], [1, `hsl(${hue + 180},90%,60%)`]]); c.fillRect(0, 0, w, h * 0.018);
    // 포스터
    const poster = (px, py, pw, ph, col) => { c.fillStyle = col; c.fillRect(px, py, pw, ph); c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.arc(px + pw / 2, py + ph * 0.4, pw * 0.22, 0, 6.28); c.fill(); c.fillRect(px + pw * 0.2, py + ph * 0.72, pw * 0.6, ph * 0.06); };
    poster(w * 0.07, h * 0.14, w * 0.09, h * 0.24, '#ff7eb0'); poster(w * 0.19, h * 0.18, w * 0.08, h * 0.2, '#4dd2ff'); poster(w * 0.3, h * 0.12, w * 0.07, h * 0.18, '#ffd36b');
    // LIVE 네온
    c.font = `900 ${h * 0.06}px sans-serif`; c.textAlign = 'center'; c.shadowColor = '#ff3b7a'; c.shadowBlur = 24; c.fillStyle = '#ff9ac0'; c.fillText('ON AIR', w * 0.22, h * 0.52); c.shadowBlur = 0;
    // 책상
    c.fillStyle = '#2a1f3f'; c.fillRect(0, h * 0.86, w, h * 0.14); c.fillStyle = '#3e2f5c'; c.fillRect(0, h * 0.86, w, h * 0.012);
    c.fillStyle = '#10101c'; c.fillRect(w * 0.06, h * 0.7, w * 0.16, h * 0.16); c.fillStyle = hsl(t, 0); c.fillRect(w * 0.065, h * 0.705, w * 0.15, h * 0.1);
  },
  stage(c, w, h, t) {
    c.fillStyle = grad(c, 0, 0, 0, h, [[0, '#0a0620'], [1, '#2a1250']]); c.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) {
      const bx = w * (0.1 + i * 0.2), ang = Math.sin(t * 0.8 + i * 1.3) * 0.5, hue = (i * 70 + t * 30) % 360;
      c.save(); c.translate(bx, -10); c.rotate(ang * 0.6 * (i % 2 ? 1 : -1));
      c.fillStyle = grad(c, 0, 0, 0, h, [[0, `hsla(${hue},100%,70%,0.55)`], [1, `hsla(${hue},100%,70%,0)`]]);
      c.beginPath(); c.moveTo(-6, 0); c.lineTo(6, 0); c.lineTo(w * 0.1, h * 1.1); c.lineTo(-w * 0.1, h * 1.1); c.closePath(); c.fill(); c.restore();
    }
    c.fillStyle = grad(c, 0, h * 0.8, 0, h, [[0, '#3b1d6e'], [1, '#12082a']]); c.fillRect(0, h * 0.8, w, h * 0.2);
    for (const p of CROWD) {
      const x = p.x * w, base = h * 1.02, hh = p.h * h * (1 + 0.04 * Math.sin(t * 3 + p.p));
      c.fillStyle = '#07040f'; c.beginPath(); c.ellipse(x, base - hh, p.r * h * 1.1, p.r * h * 1.3, 0, 0, 6.28); c.fill(); c.fillRect(x - p.r * h * 1.7, base - hh + p.r * h, p.r * h * 3.4, hh);
      const sx = x + Math.sin(t * 4 + p.p) * h * 0.02; c.strokeStyle = STICK[p.c]; c.lineWidth = 5; c.shadowColor = STICK[p.c]; c.shadowBlur = 14;
      c.beginPath(); c.moveTo(sx, base - hh - h * 0.02); c.lineTo(sx + Math.sin(t * 4 + p.p) * h * 0.03, base - hh - h * 0.1); c.stroke(); c.shadowBlur = 0;
    }
  },
  sky(c, w, h, t) {
    c.fillStyle = grad(c, 0, 0, 0, h, [[0, '#5cb8ff'], [1, '#dff4ff']]); c.fillRect(0, 0, w, h);
    const g = c.createRadialGradient(w * 0.82, h * 0.2, 0, w * 0.82, h * 0.2, h * 0.3); g.addColorStop(0, 'rgba(255,245,190,1)'); g.addColorStop(0.25, 'rgba(255,240,170,.9)'); g.addColorStop(1, 'rgba(255,240,170,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (const cl of CLOUDS) {
      const x = ((cl.x + t * cl.v) % 1.3 - 0.15) * w, y = cl.y * h, s = cl.s * h * 0.08;
      c.fillStyle = 'rgba(255,255,255,.92)'; for (const [dx, dy, r] of [[0, 0, 1], [1.2, 0.2, 0.8], [-1.2, 0.25, 0.7], [0.5, -0.5, 0.8]]) { c.beginPath(); c.arc(x + dx * s, y + dy * s, r * s, 0, 6.28); c.fill(); }
    }
    c.fillStyle = '#7bd36a'; c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * 0.82); c.quadraticCurveTo(w * 0.3, h * 0.7, w * 0.6, h * 0.84); c.quadraticCurveTo(w * 0.85, h * 0.9, w, h * 0.8); c.lineTo(w, h); c.fill();
    c.fillStyle = '#5fbf55'; c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * 0.92); c.quadraticCurveTo(w * 0.5, h * 0.84, w, h * 0.93); c.lineTo(w, h); c.fill();
  },
  space(c, w, h, t) {
    c.fillStyle = grad(c, 0, 0, w, h, [[0, '#05031a'], [0.5, '#150a3a'], [1, '#2a0f4a']]); c.fillRect(0, 0, w, h);
    for (const [x, y, col] of [[0.3, 0.3, 'rgba(120,80,255,.28)'], [0.75, 0.7, 'rgba(255,80,160,.22)']]) { const g = c.createRadialGradient(x * w, y * h, 0, x * w, y * h, h * 0.6); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    for (const s of STARS) { c.globalAlpha = 0.5 + 0.5 * Math.sin(t * s.s + s.p); c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x * w, s.y * h, s.r, 0, 6.28); c.fill(); }
    c.globalAlpha = 1;
    const px = w * 0.8, py = h * 0.3, pr = h * 0.17; const pg = c.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
    pg.addColorStop(0, '#ffd9a0'); pg.addColorStop(1, '#c0592e'); c.fillStyle = pg; c.beginPath(); c.arc(px, py, pr, 0, 6.28); c.fill();
    c.strokeStyle = 'rgba(255,220,170,.8)'; c.lineWidth = pr * 0.12; c.beginPath(); c.ellipse(px, py, pr * 1.7, pr * 0.4, -0.35, 0, 6.28); c.stroke();
  },
  class(c, w, h, t) {
    c.fillStyle = '#f2e6cf'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#c9a56b'; c.fillRect(0, h * 0.82, w, h * 0.18);
    c.fillStyle = '#7a5a30'; for (let x = 0; x < w; x += w / 9) c.fillRect(x, h * 0.82, 3, h * 0.18);
    const bx = w * 0.12, by = h * 0.1, bw = w * 0.76, bh = h * 0.52;
    c.fillStyle = '#8b5a2b'; c.fillRect(bx - 12, by - 12, bw + 24, bh + 24); c.fillStyle = '#245c3d'; c.fillRect(bx, by, bw, bh);
    c.fillStyle = 'rgba(255,255,255,.9)'; c.font = `700 ${h * 0.07}px "Malgun Gothic", sans-serif`; c.textAlign = 'center'; c.fillText('오늘의 방송 ✨', w / 2, by + bh * 0.28);
    c.font = `500 ${h * 0.04}px "Malgun Gothic", sans-serif`; c.fillText('♥ 동아리 발표회 ♥', w / 2, by + bh * 0.46);
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 4; c.beginPath(); c.moveTo(bx + bw * 0.1, by + bh * 0.8); c.bezierCurveTo(bx + bw * 0.3, by + bh * 0.6, bx + bw * 0.5, by + bh * 0.95, bx + bw * 0.9, by + bh * 0.72); c.stroke();
    c.fillStyle = '#b08a55'; c.fillRect(bx, by + bh, bw, 10);
    for (const x of [0.04, 0.92]) { c.fillStyle = '#9fd8ff'; c.fillRect(w * x, h * 0.18, w * 0.06, h * 0.36); c.strokeStyle = '#fff'; c.lineWidth = 4; c.strokeRect(w * x, h * 0.18, w * 0.06, h * 0.36); }
  },
  green(c, w, h) { c.fillStyle = '#00b140'; c.fillRect(0, 0, w, h); },
};
function hsl(t) { return `hsl(${(t * 40) % 360},70%,45%)`; }

/** 배경을 그린다. camera 배경은 video 를 거울처럼 뒤집어 꽉 채움. */
export function paintBackground(c, w, h, t, type, video) {
  if (type === 'camera') {
    if (video && video.readyState >= 2 && video.videoWidth) {
      const vw = video.videoWidth, vh = video.videoHeight, s = Math.max(w / vw, h / vh);
      c.save(); c.translate(w / 2, h / 2); c.scale(-s, s); c.drawImage(video, -vw / 2, -vh / 2); c.restore();
      c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(0, 0, w, h); return;
    }
    return painters.neon(c, w, h, t);
  }
  (painters[type] || painters.neon)(c, w, h, t);
}
export const isAnimatedBg = (type) => type !== 'green' && type !== 'class';
