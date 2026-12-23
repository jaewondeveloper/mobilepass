// 손·몸 동작 인식(규칙 기반). 추적 결과에서 "브이", "손가락 하트", "만세" 같은 동작을 찾아 이벤트로 알려 준다.
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const HOLD = { wave: 0.1, peace: 0.35, thumbs: 0.35, fingerHeart: 0.35, bigHeart: 0.35, armsUp: 0.3, foot: 0.4, wow: 0.3, smile: 0.9 };
const COOL = { wave: 5, peace: 3.5, thumbs: 3.5, fingerHeart: 3.5, bigHeart: 3.5, armsUp: 4, foot: 4, wow: 4, smile: 8 };

export class Gestures {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.hold = {}; this.last = {};
    this.wristHist = { L: [], R: [] };
    this.flags = {}; // 지금 감지되고 있는 동작(디버그/표시용)
  }

  static ext(h) {
    const w = h[0], s = d2(w, h[9]) || 1e-3;
    const f = (tip, pip) => d2(h[tip], w) > d2(h[pip], w) * 1.08;
    return {
      s,
      thumb: d2(h[4], h[17]) > d2(h[3], h[17]) * 1.08 && d2(h[4], h[9]) > 0.55 * s,
      index: f(8, 6), middle: f(12, 10), ring: f(16, 14), pinky: f(20, 18),
    };
  }

  update(now, ctx) {
    // ctx: { hands:{L,R} (norm 배열 또는 null), pose:{norm,world}|null, bs }
    const t = now / 1000;
    const on = {};
    const H = { L: ctx.hands.L, R: ctx.hands.R };
    const E = { L: H.L ? Gestures.ext(H.L) : null, R: H.R ? Gestures.ext(H.R) : null };
    const pose = ctx.pose;

    for (const k of ['L', 'R']) {
      const h = H[k], e = E[k];
      if (!h) { this.wristHist[k].length = 0; continue; }
      const folded = (...n) => n.every((x) => !e[x]);
      if (e.index && e.middle && folded('ring', 'pinky') && d2(h[8], h[12]) > 0.3 * e.s) on.peace = true;
      if (e.thumb && folded('index', 'middle', 'ring', 'pinky') && h[4].y < h[0].y - 0.45 * e.s) on.thumbs = true;
      // 손가락 하트: 엄지와 검지 끝을 모으고 나머지 세 손가락은 접는다
      if (d2(h[4], h[8]) < 0.42 * e.s && folded('middle', 'ring', 'pinky')) on.fingerHeart = true;
      // 손 흔들기: 손바닥을 펴고 어깨 위로 들어 좌우로 흔든다
      const open = e.thumb && e.index && e.middle && e.ring && e.pinky;
      const hist = this.wristHist[k];
      hist.push({ t, x: h[9].x });
      while (hist.length && t - hist[0].t > 1.3) hist.shift();
      if (open && pose) {
        const shy = (pose.norm[11].y + pose.norm[12].y) / 2;
        if (h[0].y < shy + 0.05) {
          let rev = 0, dir = 0, ref = hist[0].x, amp = 0;
          for (const p of hist) { const dx = p.x - ref; if (Math.abs(dx) > 0.025) { const nd = Math.sign(dx); if (dir && nd !== dir) rev++; dir = nd; ref = p.x; amp = Math.max(amp, Math.abs(dx)); } }
          if (rev >= 2) on.wave = true;
        }
      }
    }
    // 두 손 하트
    if (H.L && H.R) {
      const s = (E.L.s + E.R.s) / 2;
      // 두 엄지 끝과 두 검지 끝이 맞닿은 모양
      if (d2(H.L[4], H.R[4]) < 0.9 * s && d2(H.L[8], H.R[8]) < 1.1 * s && d2(H.L[0], H.R[0]) < 3.2 * s) on.bigHeart = true;
    }
    if (pose) {
      const N = pose.norm, W = pose.world;
      const v = (i) => (N[i].visibility === undefined ? 1 : N[i].visibility);
      if (v(15) > 0.5 && v(16) > 0.5 && v(0) > 0.5 && N[15].y < N[0].y - 0.02 && N[16].y < N[0].y - 0.02) on.armsUp = true;
      if (W[27].visibility > 0.6 && W[28].visibility > 0.6 && Math.abs(W[27].y - W[28].y) > 0.2) on.foot = true;
    }
    const bs = ctx.bs || {};
    if ((bs.jawOpen || 0) > 0.55) on.wow = true;
    if (((bs.mouthSmileLeft || 0) + (bs.mouthSmileRight || 0)) / 2 > 0.65) on.smile = true;

    this.flags = on;
    for (const type of Object.keys(HOLD)) {
      if (on[type]) {
        this.hold[type] = (this.hold[type] || 0) + (this._dt || 0.033);
        if (this.hold[type] >= HOLD[type] && t - (this.last[type] || -99) > COOL[type]) {
          this.last[type] = t; this.hold[type] = 0; this.onEvent(type);
        }
      } else this.hold[type] = 0;
    }
  }
  tick(dt) { this._dt = dt; }
}
