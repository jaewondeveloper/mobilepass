// 캐릭터 치수와 기본 캐릭터(프리셋)

// 단위: 장면 단위(≈ m). 머리가 큰 2.5등신 캐릭터.
export const DIMS = {
  headR: 0.17,
  neck: 0.05,
  spine: 0.30,      // 엉덩이 중심 → 어깨 중심
  shW: 0.145,       // 어깨 폭(한쪽)
  hipW: 0.072,      // 엉덩이 폭(한쪽)
  upperArm: 0.235,
  foreArm: 0.215,
  thigh: 0.255,
  shin: 0.245,
  ankleH: 0.045,
  footLen: 0.10,
  palm: 0.090,      // 손목 → 중지 뿌리 길이(캐릭터 손 크기)
};
DIMS.hipH = DIMS.thigh + DIMS.shin + DIMS.ankleH; // 바닥에서 엉덩이까지 높이

export const PRESETS = [
  { id: 'miyu', name: '미유', emoji: '🐱', desc: '고양이 귀 · 분홍 트윈테일',
    skin: '#ffe2d1', hair: '#ff9fc6', hairStyle: 'long', tails: true, eye: '#ff5f9f', top: '#ffffff', accent: '#ff7eb0',
    bottomType: 'skirt', bottom: '#3d4a9e', sock: '#ffffff', shoe: '#ff7eb0', ears: 'cat', headphones: false, glasses: false, catMouth: true },
  { id: 'sora', name: '소라', emoji: '🎧', desc: '헤드폰 게이머',
    skin: '#ffe0cc', hair: '#4f8cff', hairStyle: 'bob', tails: false, eye: '#33c9ff', top: '#2f3358', accent: '#00d4ff',
    bottomType: 'shorts', bottom: '#20243f', sock: '#2f3358', shoe: '#ffffff', ears: 'none', headphones: true, glasses: false, catMouth: false, bow: false },
  { id: 'haru', name: '하루', emoji: '🐰', desc: '토끼 귀 · 은발',
    skin: '#fff0e6', hair: '#f1f2ff', hairStyle: 'long', tails: false, eye: '#b27cff', top: '#ffffff', accent: '#c4a8ff',
    bottomType: 'skirt', bottom: '#b9a1ff', sock: '#ffffff', shoe: '#c4a8ff', ears: 'bunny', headphones: false, glasses: false, catMouth: false },
  { id: 'doyun', name: '도윤', emoji: '🐻', desc: '곰돌이 후드',
    skin: '#f6d2b4', hair: '#7b4a2c', hairStyle: 'short', tails: false, eye: '#ffb02e', top: '#ffcf5a', accent: '#ff8a3d',
    bottomType: 'shorts', bottom: '#3f7a4b', sock: '#ffffff', shoe: '#7b4a2c', ears: 'bear', headphones: false, glasses: false, catMouth: false, bow: false },
  { id: 'leo', name: '레오', emoji: '🤓', desc: '안경 모범생',
    skin: '#f9dcc4', hair: '#2d2d3a', hairStyle: 'short', tails: false, eye: '#4a6cff', top: '#f4f4f8', accent: '#e24a4a',
    bottomType: 'shorts', bottom: '#3a4a6a', sock: '#ffffff', shoe: '#2d2d3a', ears: 'none', headphones: false, glasses: true, catMouth: false },
  { id: 'neon', name: '네온', emoji: '⚡', desc: '사이버 트윈테일',
    skin: '#f3e3ff', hair: '#38ffd1', hairStyle: 'long', tails: true, eye: '#ff3fd8', top: '#1b1f3a', accent: '#ff3fd8',
    bottomType: 'skirt', bottom: '#ff3fd8', sock: '#1b1f3a', shoe: '#38ffd1', ears: 'none', headphones: true, glasses: false, catMouth: false },
];

export const HAIR_COLORS = ['#2d2d3a', '#7b4a2c', '#ffd36b', '#ff9fc6', '#ff5a5a', '#b27cff', '#4f8cff', '#38ffd1', '#f1f2ff'];
export const OUTFIT_COLORS = ['#ffffff', '#2f3358', '#ff7eb0', '#ff5a5a', '#ffcf5a', '#5ad08a', '#4f8cff', '#b27cff', '#1b1f3a'];
export const SKIN_COLORS = ['#fff0e6', '#ffe2d1', '#f6d2b4', '#e9b88f', '#c98f66', '#f3e3ff'];
