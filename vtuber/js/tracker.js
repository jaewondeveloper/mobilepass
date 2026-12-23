// 카메라 + MediaPipe(몸 / 손 / 얼굴) 추적기. 모든 파일이 로컬(vendor/, models/)에 있어서 인터넷이 없어도 동작한다.
import { FilesetResolver, PoseLandmarker, HandLandmarker, FaceLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const QUALITY = {
  // interval: 각 모델을 최소 몇 ms마다 돌릴지, budget: 한 프레임에 추적에 쓸 최대 시간(ms)
  light: { interval: { pose: 70, hands: 90, face: 70 }, budget: 18, pose: 'lite' },
  normal: { interval: { pose: 34, hands: 45, face: 45 }, budget: 30, pose: 'lite' },
  high: { interval: { pose: 0, hands: 0, face: 0 }, budget: 1000, pose: 'full' },
};

export class Tracker {
  constructor() {
    this.video = document.createElement('video');
    this.video.setAttribute('playsinline', '');
    this.video.muted = true;
    this.video.autoplay = true;
    this.models = {};
    this.enabled = { pose: true, hands: true, face: true };
    this.quality = 'normal';
    this.latest = { pose: null, hands: null, face: null };
    this.lastRun = { pose: 0, hands: 0, face: 0 };
    this.lastTs = { pose: 0, hands: 0, face: 0 };
    this.cost = { pose: 12, hands: 10, face: 8 };
    this.fps = { pose: 0, hands: 0, face: 0 };
    this._cnt = { pose: 0, hands: 0, face: 0 };
    this._cntT = performance.now();
    this.delegate = 'GPU';
    this.ready = false;
    this.cameraOn = false;
    this.lastVideoTime = -1;
    this.stream = null;
    this.errors = [];
  }

  async init(onStatus = () => {}) {
    onStatus('AI 엔진 준비 중…');
    const vision = await FilesetResolver.forVisionTasks('./vendor/mediapipe/wasm');
    const make = async (kind, opts, creator, url) => {
      for (const delegate of ['GPU', 'CPU']) {
        try {
          const m = await creator.createFromOptions(vision, { baseOptions: { modelAssetPath: url, delegate }, runningMode: 'VIDEO', ...opts });
          if (kind === 'pose') this.delegate = delegate;
          return m;
        } catch (e) {
          this.errors.push(`${kind}/${delegate}: ${e && e.message ? e.message : e}`);
          console.warn('모델 생성 실패', kind, delegate, e);
        }
      }
      return null;
    };
    onStatus('몸 인식 모델 불러오는 중…');
    this.models.pose = await make('pose', { numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 }, PoseLandmarker, './models/pose_lite.task');
    onStatus('손 인식 모델 불러오는 중…');
    this.models.hands = await make('hands', { numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 }, HandLandmarker, './models/hand.task');
    onStatus('얼굴 인식 모델 불러오는 중…');
    this.models.face = await make('face', { numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true, minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5 }, FaceLandmarker, './models/face.task');
    this.ready = true;
  }

  /** 정밀 모드에서만 쓰는 풀 모델은 필요할 때 불러온다 */
  async setQuality(q) {
    this.quality = q;
    const want = QUALITY[q].pose;
    if (this._poseVariant === want || (want === 'lite' && !this._poseVariant)) { this._poseVariant = want; return; }
    try {
      const vision = await FilesetResolver.forVisionTasks('./vendor/mediapipe/wasm');
      const m = await PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: `./models/pose_${want}.task`, delegate: this.delegate }, runningMode: 'VIDEO', numPoses: 1 });
      try { this.models.pose && this.models.pose.close(); } catch (e) { /* 무시 */ }
      this.models.pose = m; this._poseVariant = want; this.lastTs.pose = 0;
    } catch (e) { console.warn('포즈 모델 교체 실패', e); }
  }

  async listCameras() {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === 'videoinput');
    } catch (e) { return []; }
  }

  async startCamera(deviceId) {
    this.stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(window.isSecureContext ? '이 기기에서는 카메라를 쓸 수 없어요.' : '카메라는 https 또는 앱 안에서만 쓸 수 있어요.');
    }
    const base = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
    const tries = deviceId ? [{ ...base, deviceId: { exact: deviceId } }, base] : [{ ...base, facingMode: 'user' }, base, true];
    let lastErr;
    for (const v of tries) {
      try { this.stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: false }); break; } catch (e) { lastErr = e; }
    }
    if (!this.stream) throw lastErr || new Error('카메라를 열 수 없어요.');
    this.video.srcObject = this.stream;
    await new Promise((res) => { this.video.onloadedmetadata = res; setTimeout(res, 2500); });
    try { await this.video.play(); } catch (e) { /* 자동재생 정책 */ }
    this.cameraOn = true;
    this.lastVideoTime = -1;
  }

  stopCamera() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null; this.cameraOn = false;
    this.latest = { pose: null, hands: null, face: null };
  }

  /** 매 프레임 호출. 새 카메라 프레임이 있을 때만 모델을 돌린다. */
  step(now) {
    if (!this.ready || !this.cameraOn || this.video.readyState < 2) return;
    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;
    const Q = QUALITY[this.quality];
    const order = ['pose', 'face', 'hands'].filter((k) => this.enabled[k] && this.models[k])
      .map((k) => ({ k, u: (now - this.lastRun[k]) / Math.max(1, Q.interval[k] || 1) }))
      .sort((a, b) => b.u - a.u);
    let spent = 0;
    for (const { k, u } of order) {
      if (u < 1 && Q.interval[k] > 0) continue;
      if (spent > 0 && spent + this.cost[k] > Q.budget) continue;
      const t0 = performance.now();
      this._run(k, now);
      const dt = performance.now() - t0;
      this.cost[k] = this.cost[k] * 0.8 + dt * 0.2;
      spent += dt;
      this.lastRun[k] = now;
      this._cnt[k]++;
    }
    if (now - this._cntT > 1000) {
      const s = (now - this._cntT) / 1000;
      for (const k of ['pose', 'hands', 'face']) { this.fps[k] = this._cnt[k] / s; this._cnt[k] = 0; }
      this._cntT = now;
    }
  }

  _run(kind, now) {
    const ts = Math.max(this.lastTs[kind] + 1, Math.round(now));
    this.lastTs[kind] = ts;
    try {
      if (kind === 'pose') {
        const r = this.models.pose.detectForVideo(this.video, ts);
        if (r.landmarks && r.landmarks.length) this.latest.pose = { norm: r.landmarks[0], world: r.worldLandmarks[0], t: now };
        else if (this.latest.pose && now - this.latest.pose.t > 400) this.latest.pose = null;
      } else if (kind === 'hands') {
        const r = this.models.hands.detectForVideo(this.video, ts);
        const hands = (r.landmarks || []).map((lm, i) => ({ norm: lm, world: r.worldLandmarks[i] }));
        if (hands.length) this.latest.hands = { list: hands, t: now };
        else if (this.latest.hands && now - this.latest.hands.t > 250) this.latest.hands = null;
      } else {
        const r = this.models.face.detectForVideo(this.video, ts);
        if (r.faceLandmarks && r.faceLandmarks.length) {
          const bs = {};
          const cats = r.faceBlendshapes && r.faceBlendshapes[0] ? r.faceBlendshapes[0].categories : [];
          for (const c of cats) bs[c.categoryName] = c.score;
          const m = r.facialTransformationMatrixes && r.facialTransformationMatrixes[0];
          this.latest.face = { bs, matrix: m ? m.data : null, norm: r.faceLandmarks[0], t: now };
        } else if (this.latest.face && now - this.latest.face.t > 400) this.latest.face = null;
      }
    } catch (e) {
      if (!this._warned) { console.warn('추적 오류', kind, e); this._warned = true; }
    }
  }
}
