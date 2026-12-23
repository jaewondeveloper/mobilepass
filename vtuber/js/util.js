// 공통 수학 도우미 + 손 모양 생성기
import * as THREE from '../vendor/three.module.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** MediaPipe 좌표(x 오른쪽, y 아래, z 멀어짐) → three 좌표(거울 모드: x 반전, y 위, z 카메라 쪽) */
export function mp2v(p, out) {
  return (out || new THREE.Vector3()).set(-p.x, -p.y, -p.z);
}

/** 방향 벡터를 목표 쪽으로 부드럽게. 많이 바뀔수록 빠르게 따라가서 지연이 적다. */
export function smoothDir(cur, target, dt, kBase = 14) {
  if (cur.lengthSq() < 1e-6) { cur.copy(target); return cur; }
  const ang = Math.acos(clamp(cur.dot(target), -1, 1));
  const k = kBase + 60 * Math.min(ang, 1);
  cur.lerp(target, 1 - Math.exp(-k * dt));
  if (cur.lengthSq() < 1e-8) cur.copy(target);
  return cur.normalize();
}

/**
 * 손 21점 생성(손목 기준 상대 좌표). 데모/기본(쉬는) 손 모양에 쓴다.
 *  fwd: 손가락이 향하는 방향, nrm: 손가락이 말려 들어가는 방향(손바닥 쪽), lat: 새끼→엄지 쪽
 *  curl: 손가락 5개(엄지, 검지, 중지, 약지, 새끼) 구부림 0~1, scale: 크기(1 = 실제 사람 손)
 */
export function makeHand(fwd, nrm, lat, curl, scale = 1, spread = 0.15) {
  const P = [];
  for (let i = 0; i < 21; i++) P.push(new THREE.Vector3());
  const at = (base, d, len) => base.clone().addScaledVector(d, len * scale);
  const dirAt = (theta, sp, latSign) => fwd.clone().multiplyScalar(Math.cos(theta))
    .addScaledVector(nrm, Math.sin(theta)).addScaledVector(lat, sp * latSign).normalize();

  // 엄지
  const c0 = curl[0];
  P[1].copy(at(P[0], fwd, 0.018)).addScaledVector(lat, 0.026 * scale);
  const t1 = fwd.clone().multiplyScalar(0.55).addScaledVector(lat, 0.75).addScaledVector(nrm, 0.25 * c0).normalize();
  P[2].copy(at(P[1], t1, 0.040));
  const t2 = t1.clone().lerp(nrm, 0.35 * c0 + 0.0).normalize();
  P[3].copy(at(P[2], t2, 0.032));
  const t3 = t2.clone().lerp(nrm, 0.45 * c0).normalize();
  P[4].copy(at(P[3], t3, 0.027));

  // 검지~새끼
  const lat0 = [0.030, 0.011, -0.010, -0.030];
  const lens = [[0.043, 0.026, 0.021], [0.047, 0.030, 0.023], [0.043, 0.027, 0.021], [0.034, 0.020, 0.018]];
  for (let f = 0; f < 4; f++) {
    const c = curl[f + 1];
    const base = at(P[0], fwd, 0.090 - Math.abs(lat0[f]) * 0.25).addScaledVector(lat, lat0[f] * scale);
    const sp = spread * (lat0[f] / 0.03);
    const th1 = c * 1.30, th2 = th1 + c * 1.55, th3 = th2 + c * 0.95;
    const i0 = 5 + f * 4;
    P[i0].copy(base);
    P[i0 + 1].copy(at(P[i0], dirAt(th1, sp, 1), lens[f][0]));
    P[i0 + 2].copy(at(P[i0 + 1], dirAt(th2, sp * 0.6, 1), lens[f][1]));
    P[i0 + 3].copy(at(P[i0 + 2], dirAt(th3, sp * 0.3, 1), lens[f][2]));
  }
  return P;
}

export const REST_CURL = [0.35, 0.3, 0.38, 0.42, 0.5];
