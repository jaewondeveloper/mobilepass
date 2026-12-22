#!/usr/bin/env python3
"""mirror-idol.html(인터넷에서 라이브러리·모델을 불러오는 단일 HTML)을
아티팩트용 index.html(같은 폴더의 파일만 불러오는 버전)로 바꾼다.
사용: python3 tools/make_artifact.py   (vtuber/ 에서 실행, 결과: dist/artifact/index.html)
필요한 파일(dist/artifact 아래): vendor/, models/, character.vrm — README 의 '아티팩트' 항목 참고."""
import re, os, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
s = open(os.path.join(root, 'mirror-idol.html'), encoding='utf-8').read()

def rep(old, new):
    global s
    assert s.count(old) == 1, ('찾지 못함/중복', old[:70])
    s = s.replace(old, new, 1)

a = s.index('<!--\n  와 내가'); b = s.index('-->', a) + 3
s = s[:a] + '''<!--
  와 내가 여자라니! — 카메라 앞의 나를 거울처럼 따라 하는 3D 캐릭터 (아티팩트용: 모든 파일을 같은 폴더에서 불러옴)
  캐릭터: VRM1 Constraint Twist Sample © pixiv Inc. (VRM 라이선스 1.0, 출처 표기 불필요)
  글꼴: 주아(Jua, Google Fonts, OFL) · 아이콘: Lucide (https://lucide.dev, ISC)
  라이브러리: three.js(MIT), @pixiv/three-vrm(MIT), MediaPipe Tasks Vision(Apache-2.0)
  단축키: M 거울/따라하기 · C 정면 맞추기 · P 사진 · F 전체화면 · D 진단 표시
-->''' + s[b:]
rep('<title>와 내가 여자라니!</title>', '<title>와 내가 여자라니!</title>\n<meta name="claude:search" content="카메라 앞에 서면 3D 아이돌 캐릭터가 거울처럼 똑같이 움직이는 웹 체험 페이지. 몸, 팔, 다리, 손가락, 얼굴 표정을 인식해서 핑크 배경 위의 VRM 캐릭터가 따라 하고 사진으로 저장할 수 있다. 버추얼 유튜버(VTuber) 체험, 모션 캡처 거울 같은 느낌.">')
a = s.index('<script type="importmap">'); b = s.index('</script>', a) + 9
s = s[:a] + '''<script type="importmap">
{ "imports": {
  "three": "./vendor/three.module.js",
  "three/addons/": "./vendor/addons/",
  "@pixiv/three-vrm": "./vendor/three-vrm.module.min.js"
} }
</script>''' + s[b:]
rep("from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/vision_bundle.mjs'", "from './vendor/mediapipe/vision_bundle.mjs'")
rep("const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';", "const MP_BASE = './vendor/mediapipe/wasm';")
a = s.index("const MP_MODELS = "); b = s.index("const FACE_URL = ")
b = s.index("\n", b) + 1
s = s[:a] + """const POSE_URLS = ['./models/pose_full.task', './models/pose_lite.task'];
const HAND_URL = './models/hand.task';
const FACE_URL = './models/face.task';
""" + s[b:]
a = s.index('const MODEL_URLS = ['); b = s.index('];', a) + 2
s = s[:a] + "const MODEL_URLS = ['./character.vrm'];" + s[b:]
rep("$('bFull').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); };",
    "$('bFull').onclick = async () => { try { document.fullscreenElement ? await document.exitFullscreen() : await document.documentElement.requestFullscreen(); } catch (e) { toast('여기서는 전체화면을 쓸 수 없어요'); } };")
rep("""  shotCb = (blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `photo-${Date.now()}.png`; document.body.append(a); a.click(); a.remove(); toast('사진을 저장했어요'); };""",
"""  shotCb = async (blob) => {
    const name = `photo-${Date.now()}.png`;
    try { const dl = await claude.use('downloads'); if (!dl) throw new Error('no-downloads'); await dl.save({ filename: name, data: blob }); toast('사진을 저장했어요'); }
    catch (e) {
      if (e && e.code === 'declined') return;
      // 저장 기능이 없는 화면: 사진을 화면에 띄워서 길게 눌러/우클릭으로 저장
      const url = URL.createObjectURL(blob); const ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;z-index:50;background:rgba(59,24,48,.8);display:grid;place-items:center;padding:20px';
      ov.innerHTML = '<div style="text-align:center;color:#fff"><img style="max-width:88vw;max-height:76vh;border-radius:16px;display:block;margin:0 auto 14px"><div style="font-size:15px">사진을 길게 누르거나 우클릭해서 저장하세요 · 아무 곳이나 눌러 닫기</div></div>';
      ov.querySelector('img').src = url; ov.onclick = () => ov.remove(); document.body.append(ov);
    }
  };""")
rep("msg.textContent = e.name === 'NotAllowedError' ? '카메라를 허용해 주세요. (주소창 왼쪽 자물쇠 → 카메라 허용)'",
    "msg.textContent = e.name === 'NotAllowedError' ? '카메라를 허용해 주세요. 허용 후 페이지가 다시 불러와지면 시작하기를 다시 눌러 주세요. (이 화면에서 카메라를 쓸 수 없다면 PC 브라우저에서 열어 보세요)'")
out = os.path.join(root, 'dist', 'artifact', 'index.html')
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write(s)
print('만들었어요:', out, len(s), '글자')
