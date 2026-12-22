// three.js 로 만든 2.5등신 캐릭터. 몸/팔다리/손가락은 InstancedMesh 로 묶어서 그린다(그리기 호출 최소화).
import * as THREE from '../vendor/three.module.js';
import { DIMS as D } from './config.js';
import { FaceCanvas } from './face.js';
import { clamp } from './util.js';

const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const OUTLINE = 0x2d2038;
const deg = THREE.MathUtils.degToRad;

function gradientMap() {
  const t = new THREE.DataTexture(new Uint8Array([85, 165, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}

/** 뒷면을 살짝 부풀려 검은 테두리를 만드는 재질(만화 느낌). 인스턴싱도 지원. */
function outlineMaterial(thick) {
  const m = new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uThick = { value: thick };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uThick;')
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4( transformed, 1.0 );
        vec3 onrm = normal;
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          onrm = mat3( instanceMatrix ) * onrm;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        mvPosition.xyz += normalize( mat3( modelViewMatrix ) * onrm ) * uThick;
        gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'outline-' + thick;
  return m;
}

const spherePt = (yaw, pitch, rad) => {
  const y = deg(yaw), p = deg(pitch);
  return new THREE.Vector3(rad * Math.sin(y) * Math.cos(p), rad * Math.sin(p), rad * Math.cos(y) * Math.cos(p));
};

export class Avatar {
  constructor(scene) {
    this.root = new THREE.Group(); scene.add(this.root);
    this.grad = gradientMap();
    this.outlineOn = true;
    this.outlines = [];
    this.outMat = outlineMaterial(0.0065);
    this.outMatFine = outlineMaterial(0.0035);
    this.face = new FaceCanvas();
    this.cfg = null;
    this.spring = { tailL: { x: 0, z: 0, vx: 0, vz: 0 }, tailR: { x: 0, z: 0, vx: 0, vz: 0 }, earL: { x: 0, z: 0, vx: 0, vz: 0 }, earR: { x: 0, z: 0, vx: 0, vz: 0 } };
    this.prevHead = new THREE.Vector3(); this.headVel = new THREE.Vector3();
    this._t = {
      m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), d: new THREE.Vector3(), qi: new THREE.Quaternion(),
      a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), p: new THREE.Vector3(), hip: new THREE.Vector3(),
    };
    this._buildBody();
  }

  mat(color, side = THREE.FrontSide) {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: this.grad, side });
    return m;
  }

  _addOutline(mesh, fine = false) {
    const o = new THREE.Mesh(mesh.geometry, fine ? this.outMatFine : this.outMat);
    o.visible = this.outlineOn; o.userData.outline = true;
    mesh.add(o); this.outlines.push(o); return o;
  }

  // ───────────────────────── 몸 만들기 ─────────────────────────
  _buildBody() {
    const root = this.root;
    // 그림자
    const sc = document.createElement('canvas'); sc.width = sc.height = 128;
    const g = sc.getContext('2d'); const rg = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    rg.addColorStop(0, 'rgba(20,10,40,0.55)'); rg.addColorStop(1, 'rgba(20,10,40,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = 0.002; root.add(this.shadow);

    // 인스턴싱: 뼈(원기둥) + 관절(구)
    const segGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true); segGeo.translate(0, 0.5, 0);
    const jGeo = new THREE.SphereGeometry(1, 12, 8);
    this.SEG_N = 64; this.J_N = 80;
    this.segs = new THREE.InstancedMesh(segGeo, this.mat(0xffffff), this.SEG_N);
    this.joints = new THREE.InstancedMesh(jGeo, this.mat(0xffffff), this.J_N);
    for (const im of [this.segs, this.joints]) { im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(im); }
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.SEG_N; i++) this.segs.setMatrixAt(i, z);
    for (let i = 0; i < this.J_N; i++) this.joints.setMatrixAt(i, z);
    this.segsOut = new THREE.InstancedMesh(segGeo, this.outMat, this.SEG_N); this.segsOut.instanceMatrix = this.segs.instanceMatrix; this.segsOut.frustumCulled = false;
    this.jointsOut = new THREE.InstancedMesh(jGeo, this.outMat, this.J_N); this.jointsOut.instanceMatrix = this.joints.instanceMatrix; this.jointsOut.frustumCulled = false;
    root.add(this.segsOut, this.jointsOut);
    this.instOut = [this.segsOut, this.jointsOut];
    this.segsOut.count = this.SEG_N; this.jointsOut.count = this.J_N;

    // 몸통(회전체)
    this.chest = new THREE.Group(); this.chest.matrixAutoUpdate = false; root.add(this.chest);
    const prof = [[0.0, -0.5], [0.085, -0.5], [0.112, -0.44], [0.12, -0.2], [0.128, 0.08], [0.145, 0.38], [0.125, 0.5], [0.0, 0.5]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const bodyGeo = new THREE.LatheGeometry(prof, 24);
    this.bodyMat = this.mat(0xffffff);
    this.body = new THREE.Mesh(bodyGeo, this.bodyMat); this.body.scale.set(1, D.spine + 0.07, 0.72); this.body.position.y = D.spine * 0.5;
    this.chest.add(this.body); this._addOutline(this.body);
    // 리본
    this.bowMat = this.mat(0xff7eb0);
    this.bow = new THREE.Group(); this.bow.position.set(0, D.spine - 0.045, 0.098);
    for (const s of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.07, 8), this.bowMat); c.rotation.z = s * Math.PI / 2; c.position.x = s * 0.035; this.bow.add(c); this._addOutline(c, true);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), this.bowMat); this.bow.add(knot); this._addOutline(knot, true);
    this.chest.add(this.bow);

    // 골반(치마/반바지)
    this.pelvis = new THREE.Group(); this.pelvis.matrixAutoUpdate = false; root.add(this.pelvis);
    this.bottomMat = this.mat(0x3d4a9e, THREE.DoubleSide);
    this.skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.215, 0.2, 28, 1, true), this.bottomMat); this.skirt.position.y = -0.02;
    this.shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.128, 0.14, 24, 1, true), this.bottomMat); this.shorts.position.y = -0.0;
    this.pelvis.add(this.skirt, this.shorts); this._addOutline(this.skirt); this._addOutline(this.shorts);

    // 신발
    this.shoeMat = this.mat(0xffffff);
    this.shoes = {};
    for (const s of ['L', 'R']) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), this.shoeMat); this._addOutline(m); root.add(m); this.shoes[s] = m;
    }

    // 손바닥
    this.palmMat = this.mat(0xffffff);
    this.palms = {};
    for (const s of ['L', 'R']) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), this.palmMat); m.matrixAutoUpdate = false; this._addOutline(m, true); root.add(m); this.palms[s] = m;
    }

    // 머리
    this.head = new THREE.Group(); root.add(this.head);
    this.headDeco = new THREE.Group(); this.head.add(this.headDeco);
    this.skullMat = new THREE.MeshToonMaterial({ color: 0xffffff, map: this.face.texture, gradientMap: this.grad });
    this.skull = new THREE.Mesh(new THREE.SphereGeometry(D.headR, 48, 32), this.skullMat);
    this.head.add(this.skull); this._addOutline(this.skull);

    this.skinMat = this.mat(0xffffff);
    this.setConfig({ skin: '#ffe2d1', hair: '#ff9fc6', hairStyle: 'long', tails: false, eye: '#ff5f9f', top: '#ffffff', accent: '#ff7eb0', bottomType: 'skirt', bottom: '#3d4a9e', sock: '#ffffff', shoe: '#ff7eb0', ears: 'none', headphones: false, glasses: false, catMouth: false });
  }

  setOutline(on) {
    this.outlineOn = on;
    for (const o of this.outlines) o.visible = on;
    for (const o of this.instOut) o.visible = on;
  }

  // ───────────────────────── 설정 적용 ─────────────────────────
  setConfig(cfg) {
    this.cfg = { ...cfg };
    const c = new THREE.Color();
    const col = (hex) => c.set(hex).clone();
    this.bodyMat.color.set(cfg.top);
    this.bowMat.color.set(cfg.accent);
    this.bow.visible = cfg.bow !== false;
    this.bottomMat.color.set(cfg.bottom);
    this.shoeMat.color.set(cfg.shoe);
    this.palmMat.color.set(cfg.skin);
    this.skullMat.color.set(0xffffff);
    this.skirt.visible = cfg.bottomType === 'skirt'; this.shorts.visible = cfg.bottomType !== 'skirt';
    this.face.last = '';
    // 인스턴스 색
    this.slot = this._slots();
    const skin = col(cfg.skin), sleeve = col(cfg.top), sock = col(cfg.sock), bot = col(cfg.bottom);
    const setC = (im, i, color) => im.setColorAt(i, color);
    for (const s of [0, 1]) {
      setC(this.segs, this.slot.upper[s], sleeve); setC(this.segs, this.slot.fore[s], skin);
      setC(this.segs, this.slot.thigh[s], cfg.bottomType === 'skirt' ? skin : bot); setC(this.segs, this.slot.shin[s], sock);
      setC(this.joints, this.slot.jSh[s], sleeve); setC(this.joints, this.slot.jEl[s], skin); setC(this.joints, this.slot.jWr[s], skin);
      setC(this.joints, this.slot.jHip[s], cfg.bottomType === 'skirt' ? skin : bot); setC(this.joints, this.slot.jKn[s], sock); setC(this.joints, this.slot.jAn[s], sock);
      for (let i = 0; i < 16; i++) setC(this.segs, this.slot.hSeg[s] + i, skin);
      for (let i = 0; i < 20; i++) setC(this.joints, this.slot.hJ[s] + i, skin);
    }
    setC(this.segs, this.slot.neck, skin);
    this.segs.instanceColor.needsUpdate = true; this.joints.instanceColor.needsUpdate = true;
    this._buildHead();
  }

  _slots() {
    return { upper: [0, 1], fore: [2, 3], thigh: [4, 5], shin: [6, 7], neck: 8, hSeg: [10, 26],
      jSh: [0, 1], jEl: [2, 3], jWr: [4, 5], jHip: [6, 7], jKn: [8, 9], jAn: [10, 11], hJ: [12, 32] };
  }

  _clearGroup(g) {
    while (g.children.length) {
      const ch = g.children.pop();
      ch.traverse((o) => {
        if (o.userData.outline) { const i = this.outlines.indexOf(o); if (i >= 0) this.outlines.splice(i, 1); return; }
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
  }

  _buildHead() {
    const cfg = this.cfg, R = D.headR;
    this._clearGroup(this.headDeco);
    const dec = this.headDeco;
    const hairMat = this.mat(cfg.hair, THREE.DoubleSide);
    const accMat = this.mat(cfg.accent);
    const inner = this.mat('#ffb3c7');
    const add = (obj, parent = dec, outline = true, fine = false) => { parent.add(obj); if (outline) this._addOutline(obj, fine); return obj; };

    // 머리카락: 윗부분 + 뒷부분 + 앞머리
    add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.055, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.43), hairMat));
    const backTheta = cfg.hairStyle === 'short' ? 0.62 : 0.76;
    const back = new THREE.Mesh(new THREE.SphereGeometry(R * (cfg.hairStyle === 'short' ? 1.05 : 1.085), 40, 24, Math.PI * 0.82, Math.PI * 1.36, 0, Math.PI * backTheta), hairMat);
    add(back);
    if (cfg.hairStyle === 'long') {
      const sheet = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.98, R * 0.78, 0.26, 24, 1, true, Math.PI * 0.82 - Math.PI / 2 + Math.PI * 0.0, Math.PI * 1.36), hairMat);
      sheet.rotation.y = Math.PI * 0.0; sheet.position.set(0, -R * 0.72, -R * 0.12); add(sheet);
    }
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = -52 + (104 * i) / (n - 1);
      const mid = 1 - Math.abs(a) / 60;
      const len = 0.075 + 0.05 * mid + (i % 2 ? 0.012 : 0);
      const g = new THREE.ConeGeometry(0.034, len, 6); g.rotateX(Math.PI); g.translate(0, -len / 2, 0);
      const m = new THREE.Mesh(g, hairMat);
      m.position.copy(spherePt(a, 25, R * 1.045)).add(new THREE.Vector3(0, -0.005, 0.004));
      m.rotation.z = -a * 0.006; m.rotation.x = deg(8);
      add(m, dec, true, true);
    }
    // 아호게(삐죽 머리카락)
    if (cfg.hairStyle !== 'short') {
      const a = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.1, 6), hairMat); a.position.set(0.01, R * 1.08, R * 0.1); a.rotation.z = -0.5; add(a, dec, true, true);
    }

    // 귀(동물)
    this.earPivot = { L: null, R: null };
    const earType = cfg.ears;
    for (const s of [-1, 1]) {
      const key = s < 0 ? 'L' : 'R';
      if (earType === 'cat') {
        const piv = new THREE.Group(); piv.position.copy(spherePt(s * 42, 58, R * 1.0)); piv.quaternion.setFromUnitVectors(Y, piv.position.clone().normalize());
        const o = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.12, 4), hairMat); o.position.y = 0.05; o.rotation.y = Math.PI / 4; add(o, piv);
        const i2 = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.085, 4), inner); i2.position.set(0, 0.04, 0.012); i2.rotation.y = Math.PI / 4; piv.add(i2);
        piv.rotateZ(-s * 0.18); dec.add(piv); this.earPivot[key] = piv;
      } else if (earType === 'bunny') {
        const piv = new THREE.Group(); piv.position.copy(spherePt(s * 26, 66, R * 0.98));
        piv.quaternion.setFromUnitVectors(Y, piv.position.clone().normalize()); piv.rotateZ(-s * 0.2);
        const o = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.2, 4, 10), hairMat); o.position.y = 0.12; o.scale.z = 0.62; add(o, piv);
        const i2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.15, 4, 8), inner); i2.position.set(0, 0.12, 0.016); i2.scale.z = 0.5; piv.add(i2);
        dec.add(piv); this.earPivot[key] = piv;
      } else if (earType === 'bear') {
        const piv = new THREE.Group(); piv.position.copy(spherePt(s * 50, 50, R * 1.02));
        const o = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), hairMat); o.scale.z = 0.7; add(o, piv);
        const i2 = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), inner); i2.position.z = 0.025; i2.scale.z = 0.5; piv.add(i2);
        piv.lookAt(piv.position.clone().multiplyScalar(2)); dec.add(piv);
      }
    }

    // 트윈테일
    this.tails = { L: null, R: null };
    if (cfg.tails) {
      for (const s of [-1, 1]) {
        const piv = new THREE.Group(); piv.position.copy(spherePt(s * 78, 30, R * 1.02));
        const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.2, 4, 12), hairMat); tail.position.set(s * 0.02, -0.13, -0.01); tail.scale.z = 0.8; add(tail, piv);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 8), hairMat); tip.rotation.x = Math.PI; tip.position.set(s * 0.02, -0.29, -0.01); add(tip, piv, true, true);
        const tie = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), accMat); tie.position.set(0, -0.005, 0); add(tie, piv, true, true);
        dec.add(piv); this.tails[s < 0 ? 'L' : 'R'] = piv;
      }
    }

    // 헤드폰
    if (cfg.headphones) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(R * 1.13, 0.014, 8, 36, Math.PI), accMat); add(band, dec, true, true);
      for (const s of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.05, 20), accMat);
        cup.rotation.z = Math.PI / 2; cup.position.set(s * R * 1.1, -0.005, -0.005); add(cup);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.058, 20), this.mat('#2a2438'));
        pad.rotation.z = Math.PI / 2; pad.position.copy(cup.position); pad.position.x += s * 0.008; dec.add(pad);
      }
    }

    // 안경
    if (cfg.glasses) {
      const frame = this.mat('#2b2230');
      for (const s of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.0062, 8, 28), frame);
        ring.position.copy(spherePt(s * 24.6, -11, R * 1.035)); ring.quaternion.setFromUnitVectors(Z, ring.position.clone().normalize()); dec.add(ring);
      }
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.035, 6), frame); br.rotation.z = Math.PI / 2; br.position.copy(spherePt(0, -9, R * 1.04)); dec.add(br);
    }
    this.face.last = '';
  }

  // ───────────────────────── 매 프레임 갱신 ─────────────────────────
  _seg(i, a, b, r) {
    const T = this._t;
    T.d.subVectors(b, a); const len = T.d.length() || 1e-4; T.d.multiplyScalar(1 / len);
    T.q.setFromUnitVectors(Y, T.d); T.s.set(r, len, r); T.m.compose(a, T.q, T.s); this.segs.setMatrixAt(i, T.m);
  }
  _joint(i, p, r) {
    const T = this._t; T.s.set(r, r, r); T.m.compose(p, T.qi, T.s); this.joints.setMatrixAt(i, T.m);
  }

  update(S, dt, t) {
    const T = this._t, sl = this.slot;
    const hip = T.hip.set(S.rootX, D.hipH + S.rootY, 0);
    const up = S.up, hq = S.headQ;
    const cR = new THREE.Vector3().copy(S.chestRight); cR.addScaledVector(up, -cR.dot(up)).normalize();
    const pR = new THREE.Vector3().copy(S.pelvisRight); pR.addScaledVector(up, -pR.dot(up)).normalize();
    const fC = new THREE.Vector3().crossVectors(cR, up).normalize();
    const fP = new THREE.Vector3().crossVectors(pR, up).normalize();

    this.chest.matrix.makeBasis(cR, up, fC).setPosition(hip);
    this.pelvis.matrix.makeBasis(pR, up, fP).setPosition(hip);
    this.chest.matrixWorldNeedsUpdate = true; this.pelvis.matrixWorldNeedsUpdate = true;

    const spineTop = new THREE.Vector3().copy(hip).addScaledVector(up, D.spine);
    const side = { L: -1, R: 1 };
    const qI = T.qi;

    // 팔 + 손
    for (const [k, s] of [['L', 0], ['R', 1]]) {
      const sgn = side[k];
      const sh = new THREE.Vector3().copy(spineTop).addScaledVector(cR, sgn * D.shW);
      const el = new THREE.Vector3().copy(sh).addScaledVector(S.arm[k].upper, D.upperArm);
      const wr = new THREE.Vector3().copy(el).addScaledVector(S.arm[k].fore, D.foreArm);
      this._seg(sl.upper[s], sh, el, 0.036); this._seg(sl.fore[s], el, wr, 0.029);
      this._joint(sl.jSh[s], sh, 0.04); this._joint(sl.jEl[s], el, 0.032); this._joint(sl.jWr[s], wr, 0.028);
      this._hand(k, s, wr, S.hands[k].pts);
    }

    // 다리 + 신발
    for (const [k, s] of [['L', 0], ['R', 1]]) {
      const sgn = side[k];
      const hj = new THREE.Vector3().copy(hip).addScaledVector(pR, sgn * D.hipW).addScaledVector(up, -0.02);
      const kn = new THREE.Vector3().copy(hj).addScaledVector(S.leg[k].thigh, D.thigh);
      const an = new THREE.Vector3().copy(kn).addScaledVector(S.leg[k].shin, D.shin);
      this._seg(sl.thigh[s], hj, kn, 0.05); this._seg(sl.shin[s], kn, an, 0.04);
      this._joint(sl.jHip[s], hj, 0.05); this._joint(sl.jKn[s], kn, 0.045); this._joint(sl.jAn[s], an, 0.04);
      const toe = S.leg[k].toe;
      const sh = this.shoes[k];
      sh.position.copy(an).addScaledVector(toe, 0.04).add(T.a.set(0, -0.022, 0));
      sh.quaternion.setFromUnitVectors(Z, toe);
      sh.scale.set(0.056, 0.046, 0.098);
    }

    // 머리 + 목
    const headUp = new THREE.Vector3(0, 1, 0).applyQuaternion(hq);
    const neckDir = new THREE.Vector3().copy(up).multiplyScalar(0.55).addScaledVector(headUp, 0.45).normalize();
    const headBase = new THREE.Vector3().copy(spineTop).addScaledVector(neckDir, D.neck);
    const headC = new THREE.Vector3().copy(headBase).addScaledVector(headUp, D.headR * 0.88);
    this._seg(sl.neck, new THREE.Vector3().copy(spineTop).addScaledVector(up, -0.03), new THREE.Vector3().copy(headBase).addScaledVector(headUp, 0.05), 0.034);
    this.head.position.copy(headC); this.head.quaternion.copy(hq);

    this.segs.instanceMatrix.needsUpdate = true; this.joints.instanceMatrix.needsUpdate = true;

    // 머리카락/귀 흔들림(스프링)
    this.headVel.copy(headC).sub(this.prevHead).multiplyScalar(1 / Math.max(dt, 0.001)); this.prevHead.copy(headC);
    const lv = this.headVel.clone().applyQuaternion(hq.clone().invert());
    this._spring('tailL', this.tails && this.tails.L, lv, dt, 0.6); this._spring('tailR', this.tails && this.tails.R, lv, dt, 0.6);
    this._spring('earL', this.earPivot && this.earPivot.L, lv, dt, 0.25); this._spring('earR', this.earPivot && this.earPivot.R, lv, dt, 0.25);

    // 표정
    this.face.draw(S.bs, S.gaze, this.cfg, t);

    // 그림자
    this.shadow.position.x = S.rootX;
    const lift = clamp(S.rootY, 0, 0.4);
    this.shadow.scale.setScalar(1.25 - lift * 1.2);
    this.shadow.material.opacity = 1 - lift;
  }

  _spring(name, piv, lv, dt, gain) {
    if (!piv) return;
    const st = this.spring[name];
    const tx = clamp(lv.z * 0.28 * gain, -0.9, 0.9), tz = clamp(-lv.x * 0.28 * gain, -0.9, 0.9);
    const K = 140, Dm = 9; const h = Math.min(dt, 0.033);
    st.vx += ((tx - st.x) * K - st.vx * Dm) * h; st.x += st.vx * h;
    st.vz += ((tz - st.z) * K - st.vz * Dm) * h; st.z += st.vz * h;
    const base = piv.userData.base || (piv.userData.base = piv.quaternion.clone());
    const e = new THREE.Quaternion().setFromEuler(new THREE.Euler(st.x, 0, st.z));
    piv.quaternion.copy(base).multiply(e);
  }

  _hand(k, s, wrist, pts) {
    const T = this._t, sl = this.slot;
    const segBase = sl.hSeg[s], jBase = sl.hJ[s];
    const P = (i) => T.a.copy(wrist).add(pts[i]);
    const A = new THREE.Vector3(), B = new THREE.Vector3();
    const r = 0.0135;
    let si = segBase;
    const link = (i, j, rad) => { A.copy(wrist).add(pts[i]); B.copy(wrist).add(pts[j]); this._seg(si++, A, B, rad); };
    link(0, 1, r * 1.1); link(1, 2, r * 1.05); link(2, 3, r); link(3, 4, r * 0.95);
    for (let f = 0; f < 4; f++) { const b = 5 + f * 4; const rr = f === 3 ? r * 0.88 : r; link(b, b + 1, rr); link(b + 1, b + 2, rr * 0.95); link(b + 2, b + 3, rr * 0.9); }
    for (let i = 1; i <= 20; i++) { const tip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20; this._joint(jBase + i - 1, A.copy(wrist).add(pts[i]), tip ? r * 0.97 : r * 1.04); }

    // 손바닥(납작한 타원체)
    const c = new THREE.Vector3();
    for (const i of [0, 1, 5, 9, 13, 17]) c.add(pts[i]);
    c.multiplyScalar(1 / 6).add(wrist);
    const fwd = new THREE.Vector3().copy(pts[9]).sub(pts[0]).normalize();
    const lat = new THREE.Vector3().copy(pts[5]).sub(pts[17]).normalize();
    const n = new THREE.Vector3().crossVectors(fwd, lat).normalize();
    const lat2 = new THREE.Vector3().crossVectors(n, fwd).normalize();
    c.addScaledVector(fwd, 0.006);
    const m = this.palms[k].matrix;
    m.makeBasis(lat2, n, fwd).setPosition(c);
    m.scale(T.s.set(0.047, 0.0245, 0.05));
    this.palms[k].matrixWorldNeedsUpdate = true;
  }
}
