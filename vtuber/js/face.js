// 얼굴(눈·눈썹·입·볼터치)을 2D 캔버스에 그려서 머리 구에 입혀 주는 텍스처.
// 가로 1024 = 구 한 바퀴(360°), 세로 512 = 180° → 1° ≈ 2.84px. 정면은 가로 중앙(x=256)이 아니라 u=0.25 → x=256.
import * as THREE from '../vendor/three.module.js';

export const FACE_FRONT_X = 256;   // 정면 중심 x (u = 0.25)
export const FACE_MID_Y = 256;     // 적도

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class FaceCanvas {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024; this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.texture.wrapS = THREE.RepeatWrapping;
    this.last = '';
  }

  draw(bs, gaze, cfg, t = 0) {
    const g = (n) => bs[n] || 0;
    const key = [g('eyeBlinkLeft'), g('eyeBlinkRight'), g('jawOpen'), g('mouthSmileLeft'), g('mouthSmileRight'), g('browInnerUp'),
      g('browDownLeft'), g('browDownRight'), g('mouthFunnel'), g('mouthPucker'), g('eyeWideLeft'), g('eyeSquintLeft'), g('mouthFrownLeft'), g('cheekPuff'), g('tongueOut'),
      gaze.x, gaze.y, cfg.skin, cfg.eye, cfg.hair, cfg.catMouth].map((v) => (typeof v === 'number' ? Math.round(v * 40) : v)).join('|');
    if (key === this.last) return;
    this.last = key;

    const c = this.ctx, cx = FACE_FRONT_X, cy = FACE_MID_Y;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = cfg.skin; c.fillRect(0, 0, 1024, 512);
    c.lineCap = 'round'; c.lineJoin = 'round';

    const smile = (g('mouthSmileLeft') + g('mouthSmileRight')) / 2;
    const frown = (g('mouthFrownLeft') + g('mouthFrownRight')) / 2;

    // 볼터치
    const blush = 0.35 + smile * 0.35 + g('cheekPuff') * 0.2;
    for (const sx of [-1, 1]) {
      const grd = c.createRadialGradient(cx + sx * 92, cy + 62, 2, cx + sx * 92, cy + 62, 30);
      grd.addColorStop(0, `rgba(255,105,135,${blush})`); grd.addColorStop(1, 'rgba(255,105,135,0)');
      c.fillStyle = grd; c.fillRect(cx + sx * 92 - 34, cy + 62 - 30, 68, 60);
    }

    // 눈
    for (const sx of [-1, 1]) { // -1: 사람의 왼쪽 눈(화면 왼쪽), +1: 오른쪽 눈
      const side = sx < 0 ? 'Left' : 'Right';
      const ex = cx + sx * 70, ey = cy + 36;
      const blink = clamp01(g('eyeBlink' + side));
      const squint = g('eyeSquint' + side), wide = g('eyeWide' + side);
      const open = Math.max(0.02, (1 - blink) * (1 - squint * 0.35 + wide * 0.18));
      this._eye(c, ex, ey, open, gaze, cfg, sx, smile);
      // 눈썹
      const down = g('browDown' + side), outer = g('browOuterUp' + side), inner = g('browInnerUp');
      const by = ey - 56 - inner * 10 - outer * 12 + down * 14;
      const innerY = by - inner * 12 + down * 12, outerY = by - outer * 10 - down * 2;
      c.strokeStyle = cfg.hair; c.globalAlpha = 0.9; c.lineWidth = 6.5;
      c.beginPath(); c.moveTo(ex - sx * 24, innerY); c.quadraticCurveTo(ex, by - 5, ex + sx * 26, outerY + 3); c.stroke();
      c.globalAlpha = 1;
    }

    // 코
    c.strokeStyle = 'rgba(160,90,80,0.55)'; c.lineWidth = 3.5;
    c.beginPath(); c.moveTo(cx - 3, cy + 66); c.quadraticCurveTo(cx, cy + 71, cx + 4, cy + 66); c.stroke();

    this._mouth(c, cx, cy + 100, bs, smile, frown, cfg);
    this.texture.needsUpdate = true;
  }

  _eye(c, ex, ey, open, gaze, cfg, sx, smile) {
    const rx = 25, ry = 32;
    const dark = '#2b1d2e';
    if (open < 0.16) { // 감은 눈: ‿ 모양(웃으면 더 둥글게)
      c.strokeStyle = dark; c.lineWidth = 7;
      c.beginPath(); c.moveTo(ex - rx, ey + 4); c.quadraticCurveTo(ex, ey + 4 + 12 + smile * 8, ex + rx, ey + 4); c.stroke();
      c.lineWidth = 5; c.beginPath(); c.moveTo(ex + sx * rx, ey + 4); c.lineTo(ex + sx * (rx + 8), ey - 2); c.stroke();
      return;
    }
    const h = ry * open;
    c.save();
    c.beginPath(); c.ellipse(ex, ey, rx, h, 0, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#ffffff'; c.fillRect(ex - rx - 2, ey - h - 2, rx * 2 + 4, h * 2 + 4);
    // 홍채
    const ix = ex + gaze.x * 9, iy = ey + 2 - gaze.y * 8;
    const ir = 21, irY = Math.min(26, h * 0.98) + 2;
    const grad = c.createLinearGradient(0, iy - irY, 0, iy + irY);
    grad.addColorStop(0, shade(cfg.eye, -0.35)); grad.addColorStop(0.55, cfg.eye); grad.addColorStop(1, shade(cfg.eye, 0.4));
    c.fillStyle = grad; c.beginPath(); c.ellipse(ix, iy, ir, irY, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1b1220'; c.beginPath(); c.ellipse(ix, iy + 1, 11, Math.min(15, irY * 0.62), 0, 0, Math.PI * 2); c.fill();
    // 반짝임
    c.fillStyle = '#ffffff';
    c.beginPath(); c.ellipse(ix - 7, iy - Math.min(11, irY * 0.5), 6.5, 7.5, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(ix + 8, iy + 8, 3.2, 3.6, 0, 0, Math.PI * 2); c.fill();
    c.restore();
    // 윗눈꺼풀(굵은 속눈썹 선)
    c.strokeStyle = dark; c.lineWidth = 7.5;
    c.beginPath(); c.ellipse(ex, ey, rx, h, 0, Math.PI * 1.04, Math.PI * 1.96); c.stroke();
    c.lineWidth = 5.5;
    c.beginPath(); c.moveTo(ex + sx * (rx - 1), ey - h * 0.55); c.lineTo(ex + sx * (rx + 9), ey - h * 0.55 - 5); c.stroke();
  }

  _mouth(c, mx, my, bs, smile, frown, cfg) {
    const g = (n) => bs[n] || 0;
    const jo = clamp01(g('jawOpen'));
    const funnel = g('mouthFunnel'), pucker = g('mouthPucker');
    const stretch = (g('mouthStretchLeft') + g('mouthStretchRight')) / 2;
    const w = 24 + smile * 20 - (funnel + pucker) * 12 + stretch * 8;
    const h = jo * 56;
    const ink = '#7a2a3d';
    if (h < 6 && smile > 0.55) { // 활짝 웃는 입(ㅎㅎ): 반달 모양 + 윗니
      const gw = w * 1.05, gh = 12 + smile * 26;
      c.save(); c.beginPath(); c.moveTo(mx - gw, my - 3); c.quadraticCurveTo(mx, my - 6, mx + gw, my - 3); c.quadraticCurveTo(mx, my + gh * 1.9, mx - gw, my - 3); c.closePath(); c.clip();
      c.fillStyle = '#8c2036'; c.fillRect(mx - gw, my - 8, gw * 2, gh * 2.2);
      c.fillStyle = '#ff6f91'; c.beginPath(); c.ellipse(mx, my + gh * 1.05, gw * 0.5, gh * 0.4, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffffff'; c.fillRect(mx - gw, my - 8, gw * 2, 11);
      c.restore();
      c.strokeStyle = ink; c.lineWidth = 5; c.beginPath(); c.moveTo(mx - gw, my - 3); c.quadraticCurveTo(mx, my - 6, mx + gw, my - 3); c.quadraticCurveTo(mx, my + gh * 1.9, mx - gw, my - 3); c.closePath(); c.stroke();
      return;
    }
    if (h < 6) {
      c.strokeStyle = ink; c.lineWidth = 5.5;
      const curve = 6 + smile * 24 - frown * 18;
      if (cfg.catMouth) { // ω 고양이 입
        const q = Math.max(10, w * 0.55);
        c.beginPath(); c.moveTo(mx - q * 1.6, my - 2 - frown * 5); c.quadraticCurveTo(mx - q * 0.8, my + 8 + smile * 10, mx, my - 2);
        c.quadraticCurveTo(mx + q * 0.8, my + 8 + smile * 10, mx + q * 1.6, my - 2 - frown * 5); c.stroke();
      } else {
        c.beginPath(); c.moveTo(mx - w, my - smile * 6 + frown * 6); c.quadraticCurveTo(mx, my + curve, mx + w, my - smile * 6 + frown * 6); c.stroke();
      }
      if (g('tongueOut') > 0.3) { c.fillStyle = '#ff7b9c'; c.beginPath(); c.ellipse(mx, my + 10, 9, 13, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = ink; c.lineWidth = 3; c.stroke(); }
      return;
    }
    // 벌린 입
    const rx = Math.max(12, w * (1 - jo * 0.15)), ry = Math.max(6, h * 0.5);
    const cyy = my + ry * 0.6;
    c.save();
    c.beginPath(); c.ellipse(mx, cyy, rx, ry, 0, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#8c2036'; c.fillRect(mx - rx, cyy - ry, rx * 2, ry * 2);
    c.fillStyle = '#ff6f91'; c.beginPath(); c.ellipse(mx, cyy + ry * 0.75, rx * 0.62, ry * 0.55, 0, 0, Math.PI * 2); c.fill();
    if (jo > 0.12) { c.fillStyle = '#ffffff'; c.fillRect(mx - rx, cyy - ry, rx * 2, Math.min(9, ry * 0.4)); }
    c.restore();
    c.strokeStyle = ink; c.lineWidth = 5.5;
    c.beginPath(); c.ellipse(mx, cyy, rx, ry, 0, 0, Math.PI * 2); c.stroke();
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return `rgb(${r},${g},${b})`;
}
