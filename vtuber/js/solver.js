// 추적 결과(몸/손/얼굴) → 캐릭터 자세로 바꿔 주는 부분.
// 모든 값은 "방향 벡터"로 다룬다: 사람의 뼈 방향을 그대로 따라 하고, 캐릭터의 뼈 길이로 다시 만든다(리타게팅).
// 거울 모드: 사람의 왼쪽이 화면 왼쪽(-x)에 오도록 x 를 뒤집는다.
import * as THREE from '../vendor/three.module.js';
import { clamp, damp, smoothDir, smoothstep, mp2v, makeHand, REST_CURL } from './util.js';
import { DIMS } from './config.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const SIDES = ['L', 'R'];
// 포즈 랜드마크 번호(사람 기준 왼쪽 = 'L')
const IDX = {
  L: { sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27, heel: 29, toe: 31, pinky: 17, index: 19 },
  R: { sh: 12, el: 14, wr: 16, hip: 24, kn: 26, an: 28, heel: 30, toe: 32, pinky: 18, index: 20 },
};

const REST = {
  L: { upper: V3(-0.20, -1, 0).normalize(), fore: V3(-0.06, -1, 0.28).normalize(), thigh: V3(-0.03, -1, 0).normalize(), shin: V3(0, -1, -0.03).normalize(), toe: V3(0, -0.1, 1).normalize() },
  R: { upper: V3(0.20, -1, 0).normalize(), fore: V3(0.06, -1, 0.28).normalize(), thigh: V3(0.03, -1, 0).normalize(), shin: V3(0, -1, -0.03).normalize(), toe: V3(0, -0.1, 1).normalize() },
};

export const BS_FAST = new Set(['eyeBlinkLeft', 'eyeBlinkRight', 'jawOpen']);
export const BS_NAMES = ['eyeBlinkLeft', 'eyeBlinkRight', 'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft', 'eyeWideRight',
  'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight', 'eyeLookUpLeft', 'eyeLookUpRight', 'eyeLookDownLeft', 'eyeLookDownRight',
  'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'jawOpen', 'jawLeft', 'jawRight',
  'mouthSmileLeft', 'mouthSmileRight', 'mouthFrownLeft', 'mouthFrownRight', 'mouthFunnel', 'mouthPucker', 'mouthStretchLeft', 'mouthStretchRight',
  'mouthPressLeft', 'mouthPressRight', 'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight', 'tongueOut'];

export class Solver {
  constructor() {
    const S = this.state = {
      up: V3(0, 1, 0), chestRight: V3(1, 0, 0), pelvisRight: V3(1, 0, 0),
      arm: { L: { upper: REST.L.upper.clone(), fore: REST.L.fore.clone() }, R: { upper: REST.R.upper.clone(), fore: REST.R.fore.clone() } },
      leg: { L: { thigh: REST.L.thigh.clone(), shin: REST.L.shin.clone(), toe: REST.L.toe.clone() }, R: { thigh: REST.R.thigh.clone(), shin: REST.R.shin.clone(), toe: REST.R.toe.clone() } },
      conf: { armL: 0, armR: 0, legL: 0, legR: 0 },
      hands: { L: { w: 0, pts: this._restPts('L', REST.L.fore) }, R: { w: 0, pts: this._restPts('R', REST.R.fore) } },
      headQ: new THREE.Quaternion(), bs: {}, gaze: { x: 0, y: 0 },
      rootX: 0, rootY: 0, upperOnly: 0, present: 0,
    };
    for (const n of BS_NAMES) S.bs[n] = 0;
    this.baseY = null;
    this.calQ = new THREE.Quaternion(); // 머리 기준 자세(정면 맞추기)
    this.rawHeadQ = new THREE.Quaternion();
    this._tmp = { a: V3(0, 0, 0), b: V3(0, 0, 0), c: V3(0, 0, 0) };
    this.confT = { armL: 0, armR: 0, legL: 0, legR: 0 };
  }

  calibrateHead() { this.calQ.copy(this.rawHeadQ).invert(); }
  resetCalibration() { this.calQ.identity(); }

  _restPts(side, foreDir) {
    const fwd = foreDir.clone().normalize();
    const inward = V3(side === 'L' ? 1 : -1, 0, 0);
    const nrm = inward.addScaledVector(fwd, -inward.dot(fwd)); if (nrm.lengthSq() < 1e-4) nrm.set(0, 0, 1); nrm.normalize();
    const lat = new THREE.Vector3().crossVectors(fwd, nrm).normalize();
    if (lat.z < 0) lat.negate(); // 엄지는 앞쪽(+z)
    const s = DIMS.palm / 0.09;
    return makeHand(fwd, nrm, lat, REST_CURL, s);
  }

  /**
   * inputs: { pose:{norm,world}|null, hands:[{norm,world}], face:{bs,matrix}|null, idle:{pose,face}|null }
   * 실제 추적이 없는 부분은 idle(합성 모션)으로 채운다.
   */
  update(dt, inputs) {
    const S = this.state;
    const pose = inputs.pose || (inputs.idle ? inputs.idle.pose : null);
    const live = !!inputs.pose;
    S.present = damp(S.present, live || inputs.face ? 1 : 0, 6, dt);
    if (pose) this._body(dt, pose, live);
    this._head(dt, inputs, pose);
    this._hands(dt, inputs, live ? pose : null);
    this._face(dt, inputs.face || (inputs.idle ? inputs.idle.face : null), !!inputs.face);
  }

  _body(dt, pose, live) {
    const S = this.state, W = pose.world, N = pose.norm;
    const w = (i) => mp2v(W[i], new THREE.Vector3());
    const vis = (i) => (W[i].visibility === undefined ? 1 : W[i].visibility);
    const conf = (a, b) => smoothstep(0.35, 0.75, Math.min(vis(a), vis(b)));

    // 몸통
    const hipC = w(23).add(w(24)).multiplyScalar(0.5);
    const shC = w(11).add(w(12)).multiplyScalar(0.5);
    const torsoOK = Math.min(vis(11), vis(12)) > 0.3;
    if (torsoOK) {
      const up = shC.clone().sub(hipC);
      if (up.lengthSq() > 1e-4) {
        up.normalize();
        // 너무 누워 있으면(오검출) 무시
        if (up.y > 0.4) smoothDir(S.up, up, dt, 12);
      }
      const r = w(12).sub(w(11)).normalize();
      r.addScaledVector(S.up, -r.dot(S.up)).normalize();
      if (r.lengthSq() > 0.5) smoothDir(S.chestRight, r, dt, 12);
      const pr = w(24).sub(w(23)).normalize();
      pr.addScaledVector(S.up, -pr.dot(S.up));
      if (pr.lengthSq() > 0.1) smoothDir(S.pelvisRight, pr.normalize(), dt, 8);
      else smoothDir(S.pelvisRight, S.chestRight, dt, 8);
    }

    // 팔 · 다리
    for (const s of SIDES) {
      const I = IDX[s], R = REST[s];
      const armC = live ? conf(I.sh, I.el) * conf(I.el, I.wr) : 1;
      const upperT = w(I.el).sub(w(I.sh)).normalize();
      const foreT = w(I.wr).sub(w(I.el)).normalize();
      this.confT['arm' + s] = armC;
      S.conf['arm' + s] = damp(S.conf['arm' + s], armC, 8, dt);
      const ca = S.conf['arm' + s];
      smoothDir(S.arm[s].upper, this._tmp.a.copy(R.upper).lerp(upperT, ca).normalize(), dt, 16);
      smoothDir(S.arm[s].fore, this._tmp.a.copy(R.fore).lerp(foreT, ca).normalize(), dt, 18);

      const legC = live ? conf(I.hip, I.kn) * conf(I.kn, I.an) : 1;
      S.conf['leg' + s] = damp(S.conf['leg' + s], legC, 6, dt);
      const cl = S.conf['leg' + s];
      const thighT = w(I.kn).sub(w(I.hip)).normalize();
      const shinT = w(I.an).sub(w(I.kn)).normalize();
      const toeT = w(I.toe).sub(w(I.heel));
      toeT.y *= 0.8; toeT.normalize();
      smoothDir(S.leg[s].thigh, this._tmp.a.copy(R.thigh).lerp(thighT, cl).normalize(), dt, 14);
      smoothDir(S.leg[s].shin, this._tmp.a.copy(R.shin).lerp(shinT, cl).normalize(), dt, 14);
      smoothDir(S.leg[s].toe, this._tmp.a.copy(R.toe).lerp(toeT, cl * conf(I.heel, I.toe)).normalize(), dt, 12);
    }
    // 허벅지가 안쪽으로 너무 꼬이지 않게
    S.leg.L.thigh.x = Math.min(S.leg.L.thigh.x, 0.25); S.leg.R.thigh.x = Math.max(S.leg.R.thigh.x, -0.25);

    // 위치: 어깨 중심의 화면 위치를 따라가고, 위아래는 천천히 움직이는 기준선과의 차이(점프/쭈그리기)
    const shNx = (N[11].x + N[12].x) / 2, shNy = (N[11].y + N[12].y) / 2;
    if (this.baseY === null) this.baseY = shNy;
    this.baseY += (shNy - this.baseY) * Math.min(1, dt * 0.5);
    const tx = live ? clamp(-(shNx - 0.5), -0.45, 0.45) : 0;
    const ty = live ? clamp(-(shNy - this.baseY) * 1.2, -0.35, 0.3) : 0;
    S.rootX = damp(S.rootX, tx, 10, dt);
    S.rootY = damp(S.rootY, ty, 14, dt);
    const lower = Math.max(S.conf.legL, S.conf.legR);
    S.upperOnly = damp(S.upperOnly, live ? 1 - smoothstep(0.2, 0.7, lower) : 0, 2.5, dt);
  }

  _head(dt, inputs, pose) {
    const S = this.state;
    const f = inputs.face || (inputs.idle ? inputs.idle.face : null);
    const q = new THREE.Quaternion();
    if (f && f.matrix) {
      const m = new THREE.Matrix4().fromArray(f.matrix);
      const pos = new THREE.Vector3(), sc = new THREE.Vector3();
      m.decompose(pos, q, sc);
      q.set(q.x, -q.y, -q.z, q.w); // 거울(좌우 반전)
    } else if (pose) {
      // 얼굴을 못 찾으면 포즈의 코/귀 위치로 대충 추정
      const W = pose.world;
      const nose = mp2v(W[0], V3(0, 0, 0)), eL = mp2v(W[7], V3(0, 0, 0)), eR = mp2v(W[8], V3(0, 0, 0));
      const mid = eL.clone().add(eR).multiplyScalar(0.5);
      const x = eR.clone().sub(eL).normalize();
      let z = nose.clone().sub(mid); z.addScaledVector(x, -z.dot(x)); z.normalize();
      const y = new THREE.Vector3().crossVectors(z, x).normalize();
      const mt = new THREE.Matrix4().makeBasis(x, y, z);
      q.setFromRotationMatrix(mt);
    }
    this.rawHeadQ.copy(q);
    const target = this.calQ.clone().multiply(q);
    // 한계: 고개가 너무 돌아가면 제한
    const e = new THREE.Euler().setFromQuaternion(target, 'YXZ');
    e.y = clamp(e.y, -1.1, 1.1); e.x = clamp(e.x, -0.8, 0.8); e.z = clamp(e.z, -0.7, 0.7);
    target.setFromEuler(e);
    const ang = S.headQ.angleTo(target);
    S.headQ.slerp(target, 1 - Math.exp(-(14 + 50 * Math.min(ang, 0.6)) * dt));
  }

  _face(dt, face, live) {
    const S = this.state;
    const bs = face ? face.bs : null;
    for (const n of BS_NAMES) {
      const t = bs && bs[n] !== undefined ? bs[n] : 0;
      S.bs[n] = damp(S.bs[n], t, BS_FAST.has(n) ? 32 : 16, dt);
    }
    const g = (n) => S.bs[n] || 0;
    const gx = ((g('eyeLookInLeft') - g('eyeLookOutLeft')) + (g('eyeLookOutRight') - g('eyeLookInRight'))) * 0.5;
    const gy = ((g('eyeLookUpLeft') + g('eyeLookUpRight')) - (g('eyeLookDownLeft') + g('eyeLookDownRight'))) * 0.5;
    S.gaze.x = damp(S.gaze.x, clamp(gx * 1.6, -1, 1), 20, dt);
    S.gaze.y = damp(S.gaze.y, clamp(gy * 1.6, -1, 1), 20, dt);
  }

  _hands(dt, inputs, livePose) {
    const S = this.state;
    const found = { L: null, R: null };
    const list = inputs.hands || [];
    if (livePose && list.length) {
      const wr = { L: livePose.norm[15], R: livePose.norm[16] };
      const vis = { L: livePose.norm[15].visibility, R: livePose.norm[16].visibility };
      const cand = [];
      for (const h of list) for (const s of SIDES) {
        const d = Math.hypot(h.norm[0].x - wr[s].x, h.norm[0].y - wr[s].y);
        if (d < 0.22 && vis[s] > 0.2) cand.push({ h, s, d });
      }
      cand.sort((a, b) => a.d - b.d);
      const usedH = new Set();
      for (const c of cand) { if (found[c.s] || usedH.has(c.h)) continue; found[c.s] = c.h; usedH.add(c.h); }
    }
    for (const s of SIDES) {
      const H = S.hands[s];
      const rest = this._restPts(s, S.arm[s].fore);
      const h = found[s];
      H.w = damp(H.w, h ? 1 : 0, h ? 18 : 9, dt);
      let tracked = null;
      if (h) {
        const pts = h.world.map((p) => mp2v(p, new THREE.Vector3()));
        const w0 = pts[0];
        const palm = pts[9].distanceTo(w0);
        const sc = clamp(DIMS.palm / Math.max(0.04, palm), 0.6, 1.8);
        tracked = pts.map((p) => p.sub(w0).multiplyScalar(sc));
      }
      H.seen = !!h;
      // 목표 = 추적 손(있으면) / 쉬는 손
      for (let i = 0; i < 21; i++) {
        const t = tracked ? tracked[i] : rest[i];
        H.pts[i].lerp(t, 1 - Math.exp(-(tracked ? 30 : 12) * dt));
      }
    }
    // 노출용: 현재 손이 실제로 추적되는지
    S.handFound = { L: !!found.L, R: !!found.R };
    S.handNorm = found;
  }
}
