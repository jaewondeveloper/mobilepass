// 카메라가 없을 때(대기 화면/데모 모드) 쓰는 가짜 모션.
// MediaPipe 가 돌려주는 것과 똑같은 모양({pose, hands, face})으로 만들어서 같은 코드가 처리한다.
import * as THREE from '../vendor/three.module.js';
import { makeHand, REST_CURL, clamp } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// MediaPipe 좌표계: x 오른쪽(사람의 왼쪽이 +x), y 아래, z 멀어짐
const DOWN = V(0, 1, 0);

/** 시간 t(초)에서의 사람 모습을 만든다. mode: 'idle'(대기, 가끔 손 흔들기) | 'demo'(여러 동작) */
export function demoFrame(t, mode = 'idle') {
  const lm = new Array(33);
  const set = (i, v, vis = 1) => { lm[i] = { x: v.x, y: v.y, z: v.z, visibility: vis }; };

  // ── 동작 계획 ─────────────────────────────
  const breathe = Math.sin(t * 1.9) * 0.006;
  const sway = Math.sin(t * 0.9) * 0.025;
  let phase = 0, pt = 0;
  if (mode === 'demo') { const seg = 4.2; phase = Math.floor(t / seg) % 5; pt = (t % seg) / seg; }
  else { const c = t % 14; phase = c > 9 && c < 12.5 ? 0 : -1; pt = (c - 9) / 3.5; }

  // 몸통
  const hip = V(sway * 0.4, 0, 0);
  const lean = sway * 0.8;
  const shC = V(hip.x + lean, -0.50 + breathe, 0);
  const sL = V(shC.x + 0.19, shC.y, 0), sR = V(shC.x - 0.19, shC.y, 0);
  const hL = V(hip.x + 0.10, 0, 0), hR = V(hip.x - 0.10, 0, 0);

  // 팔 기본(쉬는 자세)
  let uL = V(0.18, 1, 0.0), fL = V(0.05, 1, -0.3);
  let uR = V(0.18, 1, 0.0), fR = V(0.05, 1, -0.3); // side 곱해서 대칭으로 쓴다
  let waveR = 0, peaceR = 0, openL = 0;
  let legL = [V(0.02, 1, 0), V(0, 1, 0.02)], legR = [V(-0.02, 1, 0), V(0, 1, 0.02)];
  let toeL = V(0, 0.15, -1), toeR = V(0, 0.15, -1);
  let headYaw = Math.sin(t * 0.7) * 0.18, headPitch = Math.sin(t * 0.5) * 0.06, headRoll = Math.sin(t * 0.6) * 0.06;
  let smile = 0.35 + 0.15 * Math.sin(t * 0.8), talk = 0;

  const raise = (k) => sm(0, 0.18, k) * (1 - sm(0.82, 1, k)); // 올렸다 내리기
  if (phase === 0) { // 손 흔들기(사람의 오른팔 = -x)
    const k = raise(pt);
    uR = V(-0.15, 1, 0).lerp(V(-0.95, -0.15, -0.1), k).normalize();
    fR = V(-0.05, 1, -0.3).lerp(V(-0.1 + Math.sin(t * 9) * 0.55, -1, -0.15), k).normalize();
    waveR = k; smile = 0.8; headRoll += 0.08 * k; talk = 0.3 * k * (0.5 + 0.5 * Math.sin(t * 7));
  } else if (phase === 1) { // 만세
    const k = raise(pt);
    uR = V(-0.15, 1, 0).lerp(V(-0.45, -1, 0), k).normalize(); fR = V(-0.05, 1, -0.3).lerp(V(-0.15, -1, 0), k).normalize();
    uL = V(0.15, 1, 0).lerp(V(0.45, -1, 0), k).normalize(); fL = V(0.05, 1, -0.3).lerp(V(0.15, -1, 0), k).normalize();
    openL = k; waveR = k; smile = 0.9; headPitch -= 0.15 * k;
  } else if (phase === 2) { // 한 발 들기 + 브이
    const k = raise(pt);
    legL = [V(0.02, 1, 0).lerp(V(0.03, 0.55, -0.85), k).normalize(), V(0, 1, 0.02).lerp(V(0.0, 0.5, 0.85), k).normalize()];
    toeL = V(0, 0.15, -1).lerp(V(0, 0.9, -0.4), k).normalize();
    uR = V(-0.15, 1, 0).lerp(V(-0.85, 0.2, -0.2), k).normalize(); fR = V(-0.05, 1, -0.3).lerp(V(-0.25, -1, -0.3), k).normalize();
    peaceR = k; smile = 0.9; headRoll += 0.12 * k;
  } else if (phase === 3) { // 말하기 + 양손 흔들기
    const k = raise(pt);
    uL = V(0.15, 1, 0).lerp(V(0.85, 0.1, -0.2), k).normalize(); fL = V(0.05, 1, -0.3).lerp(V(0.25 + Math.sin(t * 8) * 0.4, -1, -0.2), k).normalize();
    uR = V(-0.15, 1, 0).lerp(V(-0.85, 0.1, -0.2), k).normalize(); fR = V(-0.05, 1, -0.3).lerp(V(-0.25 + Math.sin(t * 8 + 1) * 0.4, -1, -0.2), k).normalize();
    waveR = k; openL = k; talk = 0.7 * (0.5 + 0.5 * Math.sin(t * 11)) * k; smile = 0.5;
  } else if (phase === 4) { // 한쪽 다리 번갈아 + 고개 갸웃
    const k = raise(pt) * Math.sin(t * 5);
    legR = [V(-0.02, 1, 0).lerp(V(-0.03, 0.6, -0.8), Math.max(0, -k)).normalize(), V(0, 1, 0.02).lerp(V(0, 0.5, 0.85), Math.max(0, -k)).normalize()];
    legL = [V(0.02, 1, 0).lerp(V(0.03, 0.6, -0.8), Math.max(0, k)).normalize(), V(0, 1, 0.02).lerp(V(0, 0.5, 0.85), Math.max(0, k)).normalize()];
    headRoll += 0.25 * Math.sin(t * 2.5); smile = 0.8;
  }

  // 관절 위치
  const [uLd, fLd] = [uL.clone().normalize(), fL.clone().normalize()];
  const uRd = V(uR.x, uR.y, uR.z).normalize(), fRd = V(fR.x, fR.y, fR.z).normalize();
  const eL = sL.clone().addScaledVector(uLd, 0.30), wL = eL.clone().addScaledVector(fLd, 0.27);
  const eR = sR.clone().addScaledVector(uRd, 0.30), wR = eR.clone().addScaledVector(fRd, 0.27);
  const kL = hL.clone().addScaledVector(legL[0], 0.42), aL = kL.clone().addScaledVector(legL[1], 0.42);
  const kR = hR.clone().addScaledVector(legR[0], 0.42), aR = kR.clone().addScaledVector(legR[1], 0.42);

  const headC = V(shC.x + lean * 0.5, shC.y - 0.2, 0);
  set(0, V(headC.x + headYaw * -0.1, headC.y - 0.02, headC.z - 0.09));
  set(7, V(headC.x + 0.08, headC.y, 0)); set(8, V(headC.x - 0.08, headC.y, 0));
  set(1, V(headC.x + 0.03, headC.y - 0.03, -0.08)); set(2, V(headC.x + 0.04, headC.y - 0.03, -0.08)); set(3, V(headC.x + 0.05, headC.y - 0.03, -0.07));
  set(4, V(headC.x - 0.03, headC.y - 0.03, -0.08)); set(5, V(headC.x - 0.04, headC.y - 0.03, -0.08)); set(6, V(headC.x - 0.05, headC.y - 0.03, -0.07));
  set(9, V(headC.x + 0.02, headC.y + 0.04, -0.08)); set(10, V(headC.x - 0.02, headC.y + 0.04, -0.08));
  set(11, sL); set(12, sR); set(13, eL); set(14, eR); set(15, wL); set(16, wR);
  set(17, wL.clone().addScaledVector(fLd, 0.06)); set(18, wR.clone().addScaledVector(fRd, 0.06));
  set(19, wL.clone().addScaledVector(fLd, 0.08)); set(20, wR.clone().addScaledVector(fRd, 0.08));
  set(21, wL.clone().addScaledVector(fLd, 0.04)); set(22, wR.clone().addScaledVector(fRd, 0.04));
  set(23, hL); set(24, hR); set(25, kL); set(26, kR); set(27, aL); set(28, aR);
  const heelL = aL.clone().addScaledVector(V(0, 0.04, 0.0), 1), heelR = aR.clone().addScaledVector(V(0, 0.04, 0.0), 1);
  set(29, heelL); set(30, heelR);
  set(31, heelL.clone().addScaledVector(toeL.clone().normalize(), 0.16)); set(32, heelR.clone().addScaledVector(toeR.clone().normalize(), 0.16));

  // 정규화(이미지) 좌표: 사람 키 ≈ 화면의 60%
  const norm = lm.map((p) => ({ x: 0.5 + p.x / 1.9, y: 0.66 + p.y / 1.45, z: p.z, visibility: 1 }));
  const world = lm.map((p) => ({ ...p }));

  // 손
  const hands = [];
  const mkHand = (wrist, foreDir, side, curl, label, spread = 0.15) => {
    const fwd = foreDir.clone().normalize();
    let inward = V(-side, 0, 0); // 몸 안쪽(손바닥이 향하는 쪽)
    const nrm = inward.addScaledVector(fwd, -inward.dot(fwd)); if (nrm.lengthSq() < 1e-4) nrm.set(0, 0, -1); nrm.normalize();
    // 엄지는 앞쪽(-z)으로: lat = 새끼→엄지
    let lat = new THREE.Vector3().crossVectors(fwd, nrm).normalize();
    if (lat.z > 0) lat.negate();
    const rel = makeHand(fwd, nrm, lat, curl, 1, spread);
    const origin = rel.reduce((a, p) => a.add(p), V(0, 0, 0)).multiplyScalar(1 / 21);
    const w = rel.map((p) => { const q = p.clone().sub(origin); return { x: q.x, y: q.y, z: q.z }; });
    const n = rel.map((p) => { const q = wrist.clone().add(p); return { x: 0.5 + q.x / 1.9, y: 0.66 + q.y / 1.45, z: 0 }; });
    return { world: w, norm: n, label };
  };
  const open = [0, 0, 0, 0, 0], fistC = [0.7, 0.8, 0.85, 0.85, 0.9];
  if (waveR > 0.3) hands.push(mkHand(wR, fRd, -1, open, 'R'));
  if (openL > 0.3) hands.push(mkHand(wL, fLd, +1, open, 'L'));
  if (peaceR > 0.3) { hands.length = 0; hands.push(mkHand(wR, fRd, -1, [0.7, 0, 0, 0.95, 0.95], 'R', 1.6)); }

  // 얼굴: 블렌드셰이프 + 회전
  const blinkCycle = (t % 3.6);
  const blink = blinkCycle > 3.45 ? Math.sin((blinkCycle - 3.45) / 0.15 * Math.PI) : 0;
  const bs = {
    eyeBlinkLeft: blink, eyeBlinkRight: blink,
    jawOpen: talk, mouthSmileLeft: smile, mouthSmileRight: smile,
    browInnerUp: 0.1 + 0.25 * Math.max(0, Math.sin(t * 0.4)), cheekSquintLeft: smile * 0.3, cheekSquintRight: smile * 0.3,
    eyeLookInLeft: 0, eyeLookOutLeft: Math.max(0, Math.sin(t * 0.6)) * 0.4, eyeLookInRight: Math.max(0, Math.sin(t * 0.6)) * 0.4, eyeLookOutRight: 0,
    eyeLookUpLeft: 0.05, eyeLookUpRight: 0.05,
  };
  const e = new THREE.Euler(headPitch, -headYaw, headRoll, 'YXZ'); // 카메라 쪽을 보는 얼굴 기준
  const mat = new THREE.Matrix4().makeRotationFromEuler(e);
  return { pose: { norm, world }, hands, face: { bs, matrix: new Float32Array(mat.elements) }, phase };
}
