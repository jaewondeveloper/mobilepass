// 화면(렌더러 + 카메라 프레이밍 + 배경 캔버스)
import * as THREE from '../vendor/three.module.js';
import { paintBackground, isAnimatedBg } from './bg.js';
import { Avatar } from './avatar.js';
import { clamp, damp } from './util.js';

export class Stage {
  constructor(glCanvas, bgCanvas) {
    this.gl = glCanvas; this.bg = bgCanvas; this.bgCtx = bgCanvas.getContext('2d');
    this.renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 50);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.25));
    const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(1.2, 2.6, 3); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfa8ff, 0.8); rim.position.set(-2, 1.5, -2); this.scene.add(rim);
    this.avatar = new Avatar(this.scene);
    this.bgType = 'neon'; this.bgT = 0; this.bgDirty = true;
    this.camY = 0.68; this.camH = 1.55; this.camX = 0;
    this.maxRenderW = 1920;
    this.resize();
    this.shot = null;
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const cssW = this.gl.clientWidth || window.innerWidth, cssH = this.gl.clientHeight || window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, 1.5, this.maxRenderW / Math.max(1, cssW));
    this.renderer.setPixelRatio(pr); this.renderer.setSize(cssW, cssH, false);
    this.camera.aspect = cssW / cssH; this.camera.updateProjectionMatrix();
    // 배경 캔버스는 더 작게 그려서 늘린다(가볍게)
    const bw = Math.min(960, Math.round(cssW)), bh = Math.round(bw * cssH / cssW);
    this.bg.width = bw; this.bg.height = bh; this.bgDirty = true;
  }

  setBackground(type) { this.bgType = type; this.bgDirty = true; }
  setOutline(on) { this.avatar.setOutline(on); }

  update(dt, upperOnly, rootX) {
    const fullH = 1.62, fullY = 0.7, upH = 1.02, upY = 1.0;
    const k = clamp(upperOnly, 0, 1);
    let targetH = fullH + (upH - fullH) * k; const targetY = fullY + (upY - fullY) * k;
    const aspect = this.camera.aspect;
    targetH = Math.max(targetH, 1.7 / aspect * (aspect < 1 ? 1 : 0.6));
    this.camH = damp(this.camH, targetH, 3, dt); this.camY = damp(this.camY, targetY, 3, dt);
    this.camX = damp(this.camX, rootX * 0.15, 3, dt);
    const dist = this.camH / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.camera.position.set(this.camX, this.camY, dist);
    this.camera.lookAt(this.camX, this.camY, 0);
  }

  /** 아바타의 화면 위치(0~1)를 돌려준다(이모지 효과 위치용) */
  project(x, y, z = 0) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5), y: (1 - (v.y * 0.5 + 0.5)) };
  }

  render(t, video) {
    // 배경
    if (this.bgDirty || (isAnimatedBg(this.bgType) && t - this.bgT > 1 / 18)) {
      paintBackground(this.bgCtx, this.bg.width, this.bg.height, t, this.bgType, video);
      this.bgT = t; this.bgDirty = false;
    }
    this.renderer.render(this.scene, this.camera);
    if (this.shot) { const cb = this.shot; this.shot = null; cb(this._compose(t, video)); }
  }

  _compose(t, video) {
    const w = this.gl.width, h = this.gl.height;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    paintBackground(ctx, w, h, t, this.bgType, video);
    ctx.drawImage(this.gl, 0, 0, w, h);
    return c;
  }

  /** 다음 프레임에 촬영 */
  capture(cb) { this.shot = cb; }
}
