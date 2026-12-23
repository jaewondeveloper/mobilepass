// "내가 방송을 하고 있다" 느낌을 만드는 부분: 가짜 시청자 채팅, 후원 알림, 시청자 수, 미션, 이모지 효과, 효과음
import { pick, rand } from './util.js';

const NAMES = ['별빛토끼', '민트초코', '급식왕', '새벽감성', '코딩하는곰', '야식요정', '쉬는시간', '방과후탐험대', '도토리', '쿠키몬스터', '우주먼지', '말랑젤리', '졸린고양이', '번개맨', '하늘색연필', '떡볶이덕후', '체육관지박령', '3반반장', '기타치는펭귄', '딸기우유'];
const COLORS = ['#ff8fb8', '#7ad7ff', '#ffd36b', '#9bff8f', '#c9a2ff', '#ffa37a', '#6ef0d2'];

const LINES = {
  wave: ['안녕하세요~~ 👋', '손 흔든다ㅋㅋㅋ 귀여워', '첫 방송 축하해요!!', '인사 받았다 ㅠㅠ', '반가워요~~ 👋👋'],
  peace: ['브이다 브이 ✌️', '찰칵 ✌️ 포즈 좋다', 'ㅋㅋㅋ 브이 해줘서 고마워', '✌️✌️✌️'],
  thumbs: ['엄지척 👍👍', '굿굿 👍', '이 방송 인정 👍', '👍👍👍👍'],
  fingerHeart: ['손하트 💖💖 심쿵', '헐 손하트 받았다 ㅠㅠ', '사랑해요 ❤️', '아 귀여워 ㅠㅠ 💕'],
  bigHeart: ['큰 하트!!! 💗', '두 손 하트 미쳤다 ㅠㅠ', '하트 폭격 💖💖💖', '심장 아프다 ㅠㅠ'],
  armsUp: ['만세!!! 🙌', '우와아아 🎉', '오늘 텐션 최고다 ㅋㅋㅋ', '🙌🙌🙌'],
  foot: ['발 들었다ㅋㅋㅋ 밸런스 좋다', '한 발 서기 ㅋㅋㅋㅋ', '다리까지 따라한다 신기해', '헐 발도 인식돼??'],
  wow: ['입 크게 벌렸다 ㅋㅋㅋㅋㅋ', '헐 놀랐나봐 😮', '와 입 진짜 크다 ㅋㅋㅋ', '😮😮😮'],
  smile: ['웃는 거 너무 귀엽다 ☺️', '표정 풍부하네 ㅋㅋㅋ', '분위기 밝다~', '웃음 바이러스 😆'],
};
const AMBIENT = ['여기 처음 왔는데 분위기 좋다', '캐릭터 너무 귀엽다', '몸 움직임 부드럽다 신기', '이거 어떻게 만든 거야??', '눈 깜빡이는 거 자연스럽다 ㅋㅋ', '저도 해보고 싶다', 'ㅋㅋㅋㅋㅋ', '고개 돌려봐요~', '손가락도 움직인다 대박', 'ㄹㅇ 신기', '동아리 발표회 1등 가자!!', '화질 좋다', '구독하고 갑니다~', '오 표정 따라한다', '다음엔 뭐 보여줄 거예요?', '와 손가락 하나하나 움직여'];
const IDLE = ['아직 방송 시작 안 했나?', '👋 앞에 서 보세요~', '대기 중… ⏳', '버튜버 체험 해볼 사람~'];
const SUPER = [[1000, '#4aa3ff'], [3000, '#32c48d'], [5000, '#f5c542'], [10000, '#ff9a3c'], [50000, '#ff4d6d']];

export const MISSIONS = [
  { id: 'wave', emoji: '👋', text: '손 흔들기' },
  { id: 'peace', emoji: '✌️', text: '브이 하기' },
  { id: 'thumbs', emoji: '👍', text: '엄지척' },
  { id: 'heart', emoji: '🫰', text: '손가락 하트' },
  { id: 'armsUp', emoji: '🙌', text: '두 팔 번쩍' },
  { id: 'foot', emoji: '🦶', text: '한 발 들기' },
];
const EVENT_TO_MISSION = { wave: 'wave', peace: 'peace', thumbs: 'thumbs', fingerHeart: 'heart', bigHeart: 'heart', armsUp: 'armsUp', foot: 'foot' };
const EMOJI = { wave: ['👋', '✨'], peace: ['✌️', '⭐'], thumbs: ['👍', '✨'], fingerHeart: ['💖', '💕'], bigHeart: ['💗', '💖', '💝'], armsUp: ['🎉', '🙌', '✨'], foot: ['🦶', '💨'], wow: ['😮', '❗'], smile: ['😆', '✨'] };

export class Show {
  constructor(els) {
    this.el = els;
    this.viewers = 12; this.viewerShown = 12;
    this.sound = true; this.actx = null;
    this.chatT = 0; this.done = new Set(); this.rounds = 0; this.celebrating = false;
    this.subscribed = false; this.hearts = 0;
    this._renderMissions();
    this.updateViewers();
  }

  // ── 소리 ──
  unlockAudio() {
    if (this.actx) return;
    try { this.actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* 소리 없음 */ }
  }
  beep(seq, vol = 0.07) {
    if (!this.sound || !this.actx) return;
    const a = this.actx; let t = a.currentTime;
    for (const [f, d] of seq) {
      const o = a.createOscillator(), g = a.createGain();
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.7;
    }
  }

  // ── 채팅 ──
  chat(text, name, color, cls = '') {
    const li = document.createElement('div'); li.className = 'msg ' + cls;
    const n = document.createElement('b'); n.textContent = name || pick(NAMES); n.style.color = color || pick(COLORS);
    const s = document.createElement('span'); s.textContent = text;
    li.append(n, s); this.el.chat.appendChild(li);
    while (this.el.chat.children.length > 40) this.el.chat.firstChild.remove();
    this.el.chat.scrollTop = this.el.chat.scrollHeight;
  }

  superChat(amount, msg) {
    const tier = SUPER.filter(([a]) => amount >= a).pop() || SUPER[0];
    const d = document.createElement('div'); d.className = 'super'; d.style.setProperty('--c', tier[1]);
    d.innerHTML = '<div class="h"><i></i><b></b><em></em></div><p></p>';
    d.querySelector('b').textContent = pick(NAMES); d.querySelector('em').textContent = '₩' + amount.toLocaleString('ko-KR'); d.querySelector('p').textContent = msg;
    d.querySelector('i').textContent = '💎';
    this.el.supers.appendChild(d); setTimeout(() => d.classList.add('out'), 5200); setTimeout(() => d.remove(), 5800);
    this.beep([[880, 0.12], [1175, 0.12], [1568, 0.2]]);
  }

  // ── 시청자 ──
  addViewers(n) { this.viewers += n; }
  updateViewers() { this.el.viewers.textContent = Math.round(this.viewerShown).toLocaleString('ko-KR'); }

  // ── 효과 ──
  burst(type, ox = 0.5, oy = 0.45, n = 10) {
    const list = EMOJI[type] || ['✨'];
    for (let i = 0; i < n; i++) {
      const e = document.createElement('div'); e.className = 'fl'; e.textContent = pick(list);
      e.style.left = (ox * 100 + rand(-9, 9)) + '%'; e.style.top = (oy * 100 + rand(-6, 8)) + '%';
      e.style.setProperty('--dx', rand(-120, 120) + 'px'); e.style.setProperty('--dy', -rand(160, 420) + 'px');
      e.style.setProperty('--r', rand(-40, 40) + 'deg'); e.style.fontSize = rand(28, 64) + 'px'; e.style.animationDelay = rand(0, 0.35) + 's';
      this.el.fx.appendChild(e); setTimeout(() => e.remove(), 2600);
    }
  }
  confetti(n = 70) {
    const cols = ['#ff5d8f', '#ffd24d', '#4dd2ff', '#7dff6b', '#c07bff'];
    for (let i = 0; i < n; i++) {
      const e = document.createElement('div'); e.className = 'cf'; e.style.left = rand(0, 100) + '%'; e.style.background = pick(cols);
      e.style.setProperty('--dx', rand(-160, 160) + 'px'); e.style.setProperty('--r', rand(180, 900) + 'deg');
      e.style.animationDuration = rand(1.8, 3.2) + 's'; e.style.animationDelay = rand(0, 0.8) + 's';
      this.el.fx.appendChild(e); setTimeout(() => e.remove(), 4400);
    }
  }
  banner(text, ms = 2800) {
    const b = this.el.banner; b.textContent = text; b.classList.add('on'); clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('on'), ms);
  }

  // ── 미션 ──
  _renderMissions() {
    const ul = this.el.missions; ul.innerHTML = '';
    for (const m of MISSIONS) { const li = document.createElement('li'); li.dataset.id = m.id; li.innerHTML = `<span class="e">${m.emoji}</span><span class="t">${m.text}</span><span class="ck">✓</span>`; ul.appendChild(li); }
    this.el.missionCount.textContent = `0/${MISSIONS.length}`;
  }
  _mission(id) {
    if (this.done.has(id) || this.celebrating) return;
    this.done.add(id);
    const li = this.el.missions.querySelector(`[data-id="${id}"]`); if (li) li.classList.add('done');
    this.el.missionCount.textContent = `${this.done.size}/${MISSIONS.length}`;
    this.beep([[660, 0.1], [990, 0.16]]);
    if (this.done.size === MISSIONS.length) this._celebrate();
  }
  _celebrate() {
    this.celebrating = true; this.rounds++;
    this.confetti(120); this.burst('armsUp', 0.5, 0.5, 18);
    this.banner('🎉 미션 완료! 구독자 10,000명 달성!', 5200);
    this.viewers += 900; this.superChat(50000, '미션 올클리어 축하해요!! 🎉');
    for (let i = 0; i < 6; i++) setTimeout(() => this.chat(pick(['축하해요!!!! 🎉', '미션 다 깼다 ㄷㄷ', '프로 버튜버네', '대박 ㅠㅠ 🎉', '구독자 1만 명 가자!!']), null, null, 'hl'), i * 350);
    this.beep([[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.3]], 0.09);
    setTimeout(() => { this.done.clear(); this.celebrating = false; this._renderMissions(); }, 9000);
  }

  // ── 동작 이벤트 ──
  onGesture(type, origin = { x: 0.5, y: 0.4 }) {
    const lines = LINES[type]; if (!lines) return;
    this.chat(pick(lines), null, null, 'hl');
    setTimeout(() => this.chat(pick(lines), null, null), rand(300, 900));
    this.burst(type, origin.x, origin.y, type === 'bigHeart' || type === 'armsUp' ? 16 : 9);
    this.addViewers(Math.round(rand(8, 40)));
    this.beep([[784, 0.08], [1047, 0.12]]);
    if (type === 'armsUp') this.confetti(50);
    if (type === 'fingerHeart' || type === 'bigHeart') { this.hearts++; if (this.hearts % 2 === 1) this.superChat(pick([1000, 3000, 5000, 10000]), pick(['하트 고마워요 ㅠㅠ', '방송 응원합니다!', '떡볶이 사 드세요~', '귀여워서 후원 ㅋㅋ'])); }
    const m = EVENT_TO_MISSION[type]; if (m) this._mission(m);
  }

  subscribe() {
    this.subscribed = !this.subscribed;
    this.el.subBtn.classList.toggle('on', this.subscribed);
    this.el.subBtn.textContent = this.subscribed ? '🔔 구독 중' : '구독';
    if (this.subscribed) { this.addViewers(30); this.burst('fingerHeart', 0.15, 0.1, 8); this.chat('구독 눌렀다!! 감사합니다 💖', '방송 알림', '#ffd36b', 'hl'); this.beep([[880, 0.1], [1320, 0.2]]); }
  }

  /** 매 프레임(느슨하게) 호출 */
  tick(dt, present) {
    // 시청자 수 부드럽게
    const target = this.viewers + (present ? 0 : -this.viewers * 0.02 * dt);
    this.viewerShown += (target - this.viewerShown) * Math.min(1, dt * 2);
    if (present) this.viewers += dt * rand(0.2, 1.2); else this.viewers = Math.max(3, this.viewers - dt * 0.8);
    this.updateViewers();
    // 평소 채팅
    this.chatT -= dt;
    if (this.chatT <= 0) {
      this.chatT = present ? rand(2.2, 4.8) : rand(6, 11);
      this.chat(pick(present ? AMBIENT : IDLE));
    }
  }
}
