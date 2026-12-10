/* eslint-disable */
// In This Town 3D engine: plays a list of shots in a 9:16 three.js stage.
// Ported from the vanilla demo. A shot is either word-rule staging ({setup, cam, act, fx})
// or AI scene code ({code, seed, cam, fb}); same code + seed always plays the same scene.
import * as THREE from 'three'

const WORLD_TEXT = {
  en: {mayor: 'Mayor', mayorLabel: 'MAYOR', hero: 'Me', heroLabel: '', boardTop: 'Our mayor', boardBig: 'Chenle', shops: ['Noodles', 'Snacks'], closed: 'CLOSED', gate: big => big + ' Town'},
  ko: {mayor: '이장님', mayorLabel: '이장', hero: '나', heroLabel: '', boardTop: '우리 이장님', boardBig: '천러', shops: ['중국집', '분식'], closed: '휴무', gate: big => big + ' 마을'}
}

/**
 * @param {{stage: HTMLElement, subEl: HTMLElement, barsEl: HTMLElement, lang?: 'en'|'ko', voice?: any, on?: (type: string, arg: any) => void}} opts
 */
export function createEngine(opts){
  const {stage, subEl, barsEl} = opts
  const T = WORLD_TEXT[opts.lang] || WORLD_TEXT.en
  const emit = (type, arg) => { try{ opts.on && opts.on(type, arg) }catch(e){} }
  let locked = false, shots = [], cur = 0, loopShot = -1, disposed = false, raf = 0, frameHook = null, popAt = 0
  const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
  function sino(n){
    n = Math.floor(+n || 0); if(n === 0) return '영';
    const four = x => { let o = ''; [...String(x).padStart(4, '0')].forEach((c, i) => { const v = +c, p = 3 - i; if(v) o += (v === 1 && p > 0 ? '' : SINO[v]) + ['', '십', '백', '천'][p]; }); return o; };
    let out = '', k = 0;
    while(n > 0 && k < 4){ const part = n % 10000; if(part) out = (part === 1 && k === 1 ? '' : four(part)) + ['', '만', '억', '조'][k] + out; n = Math.floor(n / 10000); k++; }
    return out;
  }
  function native(n){ if(n === 20) return '스무'; return ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'][Math.floor(n / 10)] + ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'][n % 10]; }
  function koSpoken(text){
    let t = String(text || '').replace(/…/g, ', ');
    if(!/[가-힣]/.test(t)) return t;
    t = t.replace(/(\d),(?=\d{3})/g, '$1');
    t = t.replace(/(\d+)\s*월/g, (m, n) => (+n === 6 ? '유' : +n === 10 ? '시' : sino(n)) + '월');
    t = t.replace(/(\d+)\s*(개|명|살|시(?!간)|마리|번|잔|그릇|권|켤레|벌|송이|군데|가지)/g, (m, n, c) => (+n > 0 && +n < 100 ? native(+n) : sino(n)) + ' ' + c);
    t = t.replace(/(\d+)\.(\d+)/g, (m, a, b) => sino(a) + '점' + [...b].map(c => c === '0' ? '영' : SINO[+c]).join(''));
    t = t.replace(/\d+/g, m => sino(m)).replace(/%/g, ' 퍼센트');
    return t;
  }
  const spokenOf = s => (s.spoken || koSpoken(s.say)).trim();
  const langOf = t => /[가-힣]/.test(t) ? 'ko' : 'en';
  // heard = Whisper가 들은 문장, want = 읽으라고 준 문장. want의 한글 중 몇 %가 들렸는지(영어 단어는 한글로 바뀌어 들리므로 뺀다)
  function similar(heard, want){
    const n = (x, ko) => koSpoken(x).toLowerCase().replace(ko ? /[^0-9가-힣]/g : /[^0-9a-z가-힣]/g, '');
    const ko = /[가-힣]/.test(want), h = n(heard, false), w = n(want, ko);
    if(w.length < 4 || new Set(String(want).toLowerCase().match(/[0-9a-z가-힣]+/g) || []).size < 2) return 1;   // 'huss huss huss' 같은 효과음 줄은 검사 안 함
    if(!h) return 0;
    const bg = x => { const m = new Map(); for(let i = 0; i < x.length - 1; i++){ const k = x.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
    const W2 = bg(w), H2 = bg(h); let hit = 0, all = 0; W2.forEach((v, k) => { all += v; hit += Math.min(v, H2.get(k) || 0); });
    return hit / Math.max(1, all);
  }
  // 목소리는 문장마다 한 번만 만든다(캐시). Whisper가 준 단어 시각으로 앞뒤 무음을 잘라 낸다.
  const VOICE_RATE = 1.15;   // 덤덤한 목소리를 쇼츠 템포로(음 높이는 그대로)
  let voiceNS = opts.voice || null, sound = false;
  const voiceCache = new Map();
  function getVoice(s){
    const text = spokenOf(s); if(!text || !voiceNS) return null;
    if(!voiceCache.has(text)) voiceCache.set(text, voiceNS.prepare(text, langOf(text)).then(p => {
      const w = (p.words || []).filter(x => x && isFinite(x.s) && isFinite(x.e));
      const start = w.length ? Math.max(0, w[0].s - 0.05) : 0, end = w.length ? w[w.length - 1].e + 0.18 : (p.duration || 2);
      return Object.assign(p, {words: w, start, end, len: Math.max(0.6, end - start), match: w.length ? similar(p.heard, text) : 1});
    }, e => { voiceCache.delete(text); throw e; }));
    return voiceCache.get(text);
  }
  const voiceOf = s => s.voice && s.voiceKey === spokenOf(s) ? s.voice : null;
  function durOf(s){ const v = voiceOf(s); if(v) return Math.max(1.8, v.len / VOICE_RATE + 0.35); return Math.max(s.min || 0, 1.2 + [...String(s.say || '')].length * 0.12); }
  function mulberry32(a){ return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const newSeed = () => (Math.random() * 2147483647) | 0;
  function withRandom(rng, f){ const orig = Math.random; Math.random = rng; try{ return f(); } finally { Math.random = orig; } }
  const renderer = new THREE.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.NoToneMapping;
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const lin = c => new THREE.Color(c).convertSRGBToLinear();
  const toon = o => { o = Object.assign({}, o); delete o.roughness; delete o.metalness; return new THREE.MeshLambertMaterial(o); };
  const skyCv = document.createElement('canvas'); skyCv.width = 4; skyCv.height = 256;
  { const c = skyCv.getContext('2d'), gr = c.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#6ec3ff'); gr.addColorStop(0.55, '#a9dcff'); gr.addColorStop(1, '#e9f6ff'); c.fillStyle = gr; c.fillRect(0, 0, 4, 256); }
  const skyTex = new THREE.CanvasTexture(skyCv); skyTex.encoding = THREE.sRGBEncoding;
  scene.background = skyTex;
  const sky = lin('#d3ecff');
  scene.fog = new THREE.Fog(sky, 55, 140);
  const camera = new THREE.PerspectiveCamera(50, 9/16, 0.1, 300);

  scene.add(new THREE.HemisphereLight(lin('#ffffff'), lin('#c9e3a8'), 0.78));
  const sun = new THREE.DirectionalLight(lin('#fff6e6'), 0.62);
  sun.position.set(18, 30, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {left:-40, right:40, top:40, bottom:-40, near:1, far:90});
  sun.shadow.bias = -0.0006;
  scene.add(sun);

  const M = c => toon({color:lin(c), roughness:0.55, metalness:0});
  const box = (w,h,d,c,x,y,z,parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), M(c)); m.position.set(x,y,z); m.castShadow = true; m.receiveShadow = true; (parent||scene).add(m); return m; };
  const flat = (w,d,c,x,z,y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w,d), M(c)); m.rotation.x = -Math.PI/2; m.position.set(x, y||0, z); m.receiveShadow = true; scene.add(m); return m; };

  // rounded blocks (soft toy-like bevels)
  const geoCache = {};
  function rgeo(w, h, d, r, seg){
    const key = [w, h, d, r, seg].join(','); if(geoCache[key]) return geoCache[key];
    seg = seg || 4; r = Math.max(0.001, Math.min(r, w/2 - 0.001, h/2 - 0.001, d/2 - 0.001));
    const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
    const p = g.attributes.position, nrm = g.attributes.normal, v = new THREE.Vector3(), inner = new THREE.Vector3();
    const hw = w/2 - r, hh = h/2 - r, hd = d/2 - r;
    for(let i = 0; i < p.count; i++){
      v.fromBufferAttribute(p, i);
      inner.set(Math.max(-hw, Math.min(hw, v.x)), Math.max(-hh, Math.min(hh, v.y)), Math.max(-hd, Math.min(hd, v.z)));
      v.sub(inner); const L = v.length();
      if(L > 1e-6){ v.divideScalar(L); nrm.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r); }
      v.add(inner); p.setXYZ(i, v.x, v.y, v.z);
    }
    p.needsUpdate = true; nrm.needsUpdate = true;
    return geoCache[key] = g;
  }
  const rbox = (w, h, d, r, c, x, y, z, parent, seg) => { const m = new THREE.Mesh(rgeo(w, h, d, r, seg), Array.isArray(c) ? c : M(c)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; (parent || scene).add(m); return m; };

  // ground, road, plaza
  flat(260, 260, '#5fcf4f', 0, -20, 0);
  flat(6.4, 70, '#5b5f68', 0, -5, 0.01);
  flat(1.8, 70, '#e6e1d6', -4.1, -5, 0.015);
  flat(1.8, 70, '#e6e1d6', 4.1, -5, 0.015);
  for(let z = 28; z > -20; z -= 3.2) flat(0.28, 1.6, '#f3d34a', 0, z, 0.02);
  flat(26, 20, '#efe3c8', 0, -28, 0.012);
  for(let i = -2; i <= 2; i++) flat(0.12, 20, '#dccfae', i*5, -28, 0.014);
  for(const [x, z, c] of [[-10, -20, '#ff8fb5'], [10, -20, '#ffd23f'], [-10, -36, '#b38cff'], [10, -36, '#7fd4ff']]){ flat(4, 2.4, '#6b4a33', x, z, 0.03); for(let k = 0; k < 6; k++) rbox(0.5, 0.5, 0.5, 0.2, k % 2 ? c : '#ffffff', x - 1.5 + k*0.6, 0.3, z + (k % 2 ? 0.4 : -0.4)); }

  function tree(x, z){
    rbox(0.7, 2.6, 0.7, 0.12, '#8a5a35', x, 1.3, z);
    const a1 = new THREE.Mesh(new THREE.SphereGeometry(1.7, 14, 10), M('#4cae4f')); a1.position.set(x, 3.6, z); a1.castShadow = true; scene.add(a1);
    const a2 = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 10), M('#66c06a')); a2.position.set(x + 0.5, 4.8, z + 0.3); a2.castShadow = true; scene.add(a2);
  }
  function lamp(x, z){ rbox(0.3, 4.4, 0.3, 0.1, '#2f3238', x, 2.2, z); const l = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 10), M('#fff8e1')); l.position.set(x, 4.6, z); l.material.emissive = lin('#fff1b0'); l.material.emissiveIntensity = 0.5; scene.add(l); }
  function prism(w, h, d, c){ const sh = new THREE.Shape(); sh.moveTo(-w/2, 0); sh.lineTo(w/2, 0); sh.lineTo(0, h); sh.lineTo(-w/2, 0); const g = new THREE.ExtrudeGeometry(sh, {depth: d, bevelEnabled: false}); g.translate(0, 0, -d/2); const m = new THREE.Mesh(g, M(c)); m.castShadow = true; return m; }
  function house(x, z, wall, roof){
    const side = x > 0 ? -1 : 1;
    rbox(5.2, 4.2, 5.2, 0.12, wall, x, 2.1, z);
    const r = prism(6.2, 2.6, 6, roof); r.position.set(x, 4.2, z); r.rotation.y = Math.PI/2; scene.add(r);
    rbox(0.2, 2.2, 1.3, 0.06, '#8a4a22', x + side*2.62, 1.1, z);
    for(const dz of [-1.7, 1.7]){ rbox(0.16, 1.2, 1.2, 0.05, '#ffffff', x + side*2.62, 2.7, z + dz); rbox(0.18, 0.95, 0.95, 0.04, '#bfe6ff', x + side*2.64, 2.7, z + dz); }
  }
  const walls = ['#fff3dc','#ffe0ea','#e3f1ff','#eef8dc','#fff6c4'], roofs = ['#b5523b','#a0442f','#b5523b','#8f3b28','#a0442f'];
  for(let i = 0; i < 5; i++){ house(-12, 10 - i*9, walls[i], roofs[i]); if(i !== 2) house(12, 6 - i*9, walls[(i+2)%5], roofs[(i+3)%5]); }
  for(let z = 16; z > -20; z -= 6){ tree(-7.4, z); if(z > 12 || z < -16) tree(7.4, z); }
  for(let z = 14; z > -22; z -= 10){ lamp(-5.4, z); lamp(5.4, z); }
  // clouds
  for(const [x, y, z, k] of [[-30, 30, -80, 1.4], [25, 34, -90, 1.8], [0, 40, -110, 2.2], [-45, 26, -40, 1.2]]){ for(const [dx, dy, r] of [[0, 0, 3], [3.2, 0.8, 2.4], [-3, 0.4, 2.2], [1, 1.8, 2]]){ const c = new THREE.Mesh(new THREE.SphereGeometry(r*k, 14, 10), new THREE.MeshBasicMaterial({color: lin('#ffffff'), fog: false})); c.position.set(x + dx*k, y + dy*k, z); scene.add(c); } }
  // village gate over the road
  const gateCv = document.createElement('canvas'); gateCv.width = 1024; gateCv.height = 220;
  const gateTex = new THREE.CanvasTexture(gateCv); gateTex.encoding = THREE.sRGBEncoding;
  let gateText = T.gate(T.boardBig);
  function drawGate(){ const c = gateCv.getContext('2d'); c.fillStyle = '#ffd23f'; c.fillRect(0, 0, 1024, 220); c.strokeStyle = '#c98a00'; c.lineWidth = 16; c.strokeRect(8, 8, 1008, 204);
    let fs = 140; c.font = fs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; while(c.measureText(gateText).width > 920 && fs > 50){ fs -= 8; c.font = fs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; }
    c.textAlign = 'center'; c.fillStyle = '#7a3b00'; c.fillText(gateText, 512, 110 + fs*0.36); gateTex.needsUpdate = true; }
  drawGate();
  rbox(0.9, 6.4, 0.9, 0.15, '#8a5a2a', -4.6, 3.2, 3); rbox(0.9, 6.4, 0.9, 0.15, '#8a5a2a', 4.6, 3.2, 3);
  const gateBoard = new THREE.Mesh(rgeo(10.6, 2.3, 0.5, 0.12), [M('#c98a00'), M('#c98a00'), M('#c98a00'), M('#c98a00'), toon({map: gateTex, roughness: 0.6}), M('#c98a00')]);
  gateBoard.position.set(0, 5.7, 2.75); gateBoard.rotation.y = Math.PI; gateBoard.castShadow = true; scene.add(gateBoard);
  const gateBack = new THREE.Mesh(rgeo(10.6, 2.3, 0.5, 0.12), [M('#c98a00'), M('#c98a00'), M('#c98a00'), M('#c98a00'), toon({map: gateTex, roughness: 0.6}), M('#c98a00')]);
  gateBack.position.set(0, 5.7, 3.25); scene.add(gateBack);

  // kitchen set (left of the village)
  const KX = -34, KZ = -10;
  flat(16, 13, '#f3efe6', KX, KZ, 0.02);
  for(let i = 0; i < 8; i++) for(let j = 0; j < 6; j++) if((i + j) % 2) flat(2, 2, '#d9d2c3', KX - 7 + i*2, KZ - 5 + j*2, 0.025);
  box(16, 6, 0.4, '#ffe3b3', KX, 3, KZ - 6.6); box(0.4, 6, 13, '#ffd79a', KX - 8, 3, KZ);
  box(3, 2, 1.6, '#bfe6ff', KX - 3, 4, KZ - 6.35);
  // 조리대는 방 가운데 아일랜드: 요리·설거지하는 사람이 조리대 뒤에 서서 카메라(+z)를 보고 일한다. 윗면 y=1.7(배우 허리 높이).
  const ICZ = KZ - 2.4, TOP_Y = 1.7, TZ = KZ + 3;
  box(10, 1.5, 2, '#e9e4dc', KX + 1, 0.75, ICZ); box(10, 0.2, 2.2, '#8a6a52', KX + 1, 1.6, ICZ);
  box(2.2, 0.14, 1.6, '#2b2b2f', KX - 1.6, 1.77, ICZ); const burner = box(1, 0.06, 1, '#ff5a3c', KX - 1.6, 1.85, ICZ); burner.material.emissive = lin('#ff3b1f'); burner.material.emissiveIntensity = 0.5;
  box(2.2, 0.2, 1.5, '#b9c2cc', KX + 3.6, 1.72, ICZ); box(0.2, 1.0, 0.2, '#c9d1d9', KX + 3.6, 2.2, ICZ + 0.85); box(0.2, 0.2, 0.6, '#c9d1d9', KX + 3.6, 2.65, ICZ + 0.6);
  box(2.4, 5, 2, '#f7f7f7', KX + 7, 2.5, KZ - 5.4); box(0.12, 1.6, 0.12, '#a9b0b8', KX + 6.1, 3.4, KZ - 4.35);
  box(5, 0.3, 3, '#a8744f', KX - 1, 1.55, TZ); for(const [dx,dz] of [[-2.2,-1.2],[2.2,-1.2],[-2.2,1.2],[2.2,1.2]]) box(0.3, 1.4, 0.3, '#8a5c3c', KX - 1 + dx, 0.7, TZ + dz);
  // 자리: 일하는 사람이 서는 곳(조리대·식탁 뒤, 카메라를 봄)과 물건을 올리는 윗면
  const STATIONS = {stove: {x: KX - 1.6, z: ICZ - 1.5}, sink: {x: KX + 3.6, z: ICZ - 1.5}};
  const TABLE_SEATS = [[KX - 1, TZ - 2], [KX - 2.7, TZ - 2], [KX + 0.7, TZ - 2], [KX - 4.3, TZ], [KX + 2.3, TZ]];
  const sinkFx = new THREE.Group(); sinkFx.position.set(KX + 3.6, 1.86, ICZ); scene.add(sinkFx); sinkFx.visible = false;
  box(1.0, 0.08, 1.0, '#ffffff', 0, 0, 0, sinkFx).rotation.x = -0.5; box(0.9, 0.08, 0.9, '#d9f0ff', 0.4, 0.05, 0.2, sinkFx).rotation.z = 0.4;
  for(let k = 0; k < 6; k++){ const b = new THREE.Mesh(new THREE.SphereGeometry(0.16 + (k % 3) * 0.05, 10, 8), toon({color: 0xffffff, transparent: true, opacity: 0.85})); b.position.set(Math.cos(k * 1.7) * 0.6, 0.15 + (k % 2) * 0.12, Math.sin(k * 1.7) * 0.45); sinkFx.add(b); }
  const wokFx = new THREE.Group(); wokFx.position.set(KX - 1.6, 1.95, ICZ); scene.add(wokFx); wokFx.visible = false;
  box(1.3, 0.25, 1.3, '#2f2f33', 0, 0, 0, wokFx); box(1.0, 0.12, 0.9, '#ffb347', 0, 0.16, 0, wokFx); box(0.25, 0.12, 0.9, '#2f2f33', 0, 0.05, 1.05, wokFx);
  const SET_SOLIDS = [new THREE.Box3(new THREE.Vector3(KX - 4, 0, ICZ - 1.1), new THREE.Vector3(KX + 6, TOP_Y, ICZ + 1.1)), new THREE.Box3(new THREE.Vector3(KX - 3.5, 0, TZ - 1.5), new THREE.Vector3(KX + 1.5, TOP_Y, TZ + 1.5))];
  const SURFACES = [{x0: KX - 4, x1: KX + 6, z0: ICZ - 1.1, z1: ICZ + 1.1}, {x0: KX - 3.5, x1: KX + 1.5, z0: TZ - 1.5, z1: TZ + 1.5}];
  // shop fronts on the right side of the road
  const shopFronts = [];
  function shopSign(text, color){
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const c = cv.getContext('2d');
    c.fillStyle = color; c.fillRect(0,0,512,128); c.fillStyle = '#fff'; c.font = '72px "Black Han Sans", "Noto Sans KR", sans-serif'; c.textAlign = 'center'; c.fillText(text, 256, 92);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return toon({map:t, roughness:0.6});
  }
  // a rolled-down metal shutter: grey slats and a closed notice taped on
  function shutterMat(){
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 396; const c = cv.getContext('2d');
    c.fillStyle = '#a4aab2'; c.fillRect(0, 0, 512, 396);
    for(let y = 0; y < 396; y += 22){ c.fillStyle = '#868c95'; c.fillRect(0, y, 512, 5); c.fillStyle = '#c3c8ce'; c.fillRect(0, y + 5, 512, 3); }
    c.fillStyle = '#6d727a'; c.fillRect(0, 372, 512, 24);
    c.save(); c.translate(256, 110); c.rotate(-0.05);
    c.fillStyle = '#ffffff'; c.fillRect(-150, -70, 300, 140); c.strokeStyle = '#d8342c'; c.lineWidth = 10; c.strokeRect(-138, -58, 276, 116);
    c.fillStyle = '#d8342c'; c.textAlign = 'center'; c.textBaseline = 'middle';
    let fs = 84; c.font = '900 ' + fs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; while(c.measureText(T.closed).width > 240 && fs > 30){ fs -= 4; c.font = '900 ' + fs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; }
    c.fillText(T.closed, 0, 4); c.restore();
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return toon({map: t, roughness: 0.5});
  }
  [[T.shops[0],'#d8342c',6],[T.shops[1],'#2b8a3e',-3]].forEach(([name, col, z]) => {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.2, 4.6), [shopSign(name, col), M('#333'), M('#333'), M('#333'), M('#333'), M('#333')]);
    sign.position.set(9.3, 4.6, z); sign.rotation.y = Math.PI; scene.add(sign);
    for(let k = 0; k < 4; k++) box(1.4, 0.15, 1.15, k % 2 ? '#ffffff' : col, 8.9, 3.7, z - 1.75 + k*1.17);
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.4, 4.4), [M('#7d838b'), shutterMat(), M('#7d838b'), M('#7d838b'), M('#7d838b'), M('#7d838b')]);
    shutter.position.set(9.3, 1.7, z); shutter.castShadow = true; shutter.visible = false; scene.add(shutter);
    shopFronts.push({shutter});
  });
  function setShops(closedNow){ shopFronts.forEach(f => { f.shutter.visible = closedNow; }); }

  // billboard
  const boardCv = document.createElement('canvas'); boardCv.width = 1024; boardCv.height = 640;
  const boardTex = new THREE.CanvasTexture(boardCv); boardTex.encoding = THREE.sRGBEncoding;
  let boardTop = T.boardTop, boardBig = T.boardBig, baseBoard = null, boardPhoto = null;
  function setBoard(top, big){ if(top) boardTop = String(top).slice(0, 14); if(big) boardBig = String(big).slice(0, 14); drawBoard(); if(typeof drawGate === 'function'){ gateText = T.gate(boardBig); drawGate(); } }
  function drawBoard(){
    const c = boardCv.getContext('2d');
    const gr = c.createLinearGradient(0, 0, 1024, 640); gr.addColorStop(0, '#ff9ad5'); gr.addColorStop(1, '#9b6bff'); c.fillStyle = gr; c.fillRect(0, 0, 1024, 640);
    c.fillStyle = 'rgba(255,255,255,.6)'; for(let i = 0; i < 18; i++){ const x = (i*197) % 1024, y = (i*113) % 640, r = 6 + (i % 4)*4; c.save(); c.translate(x, y); c.rotate(Math.PI/4); c.fillRect(-r, -r, r*2, r*2); c.restore(); }
    c.fillStyle = '#ffffff'; c.fillRect(70, 70, 400, 500);
    c.fillStyle = '#ffe3ef'; c.fillRect(86, 86, 368, 468);
    if(boardPhoto){
      // user's photo fills the portrait frame (cover fit, centered)
      const fw = 368, fh = 468, iw = boardPhoto.naturalWidth || boardPhoto.width, ih = boardPhoto.naturalHeight || boardPhoto.height;
      const k = Math.max(fw / iw, fh / ih), dw = iw * k, dh = ih * k;
      c.save(); c.beginPath(); c.rect(86, 86, fw, fh); c.clip(); c.drawImage(boardPhoto, 86 + (fw - dw) / 2, 86 + (fh - dh) / 2, dw, dh); c.restore();
    } else {
      c.fillStyle = '#f9dcc4'; c.beginPath(); c.roundRect ? c.roundRect(150, 170, 240, 240, 40) : c.rect(150, 170, 240, 240); c.fill();
      c.fillStyle = '#3b2a20'; c.beginPath(); c.roundRect ? c.roundRect(140, 150, 260, 90, 40) : c.rect(140, 150, 260, 90); c.fill();
      c.fillStyle = '#1b1b1b'; c.beginPath(); c.ellipse(225, 300, 16, 22, 0, 0, 7); c.ellipse(315, 300, 16, 22, 0, 0, 7); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(220, 292, 6, 0, 7); c.arc(310, 292, 6, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,120,150,.5)'; c.beginPath(); c.ellipse(195, 345, 22, 12, 0, 0, 7); c.ellipse(345, 345, 22, 12, 0, 0, 7); c.fill();
      c.strokeStyle = '#1b1b1b'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.arc(270, 340, 26, 0.2*Math.PI, 0.8*Math.PI); c.stroke();
      c.fillStyle = '#ffffff'; c.fillRect(150, 430, 240, 100);
    }
    c.textAlign = 'center'; c.lineJoin = 'round';
    let tfs = 72; c.font = tfs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; while(c.measureText(boardTop).width > 470 && tfs > 40){ tfs -= 4; c.font = tfs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; } c.lineWidth = 14; c.strokeStyle = '#5a1a8a'; c.fillStyle = '#fff7a8';
    c.strokeText(boardTop, 750, 250); c.fillText(boardTop, 750, 250);
    let fs = 132; c.font = fs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; while(c.measureText(boardBig).width > 470 && fs > 48){ fs -= 6; c.font = fs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; }
    c.strokeText(boardBig, 750, 420); c.fillText(boardBig, 750, 420);
    boardTex.needsUpdate = true;
  }
  drawBoard();
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if(disposed) return; drawBoard(); drawGate(); });
  rbox(0.7,6,0.7,0.12,'#2a2a33',-4.4,3,-38); rbox(0.7,6,0.7,0.12,'#2a2a33',4.4,3,-38);
  const board = new THREE.Mesh(rgeo(11,6.9,0.6,0.2), [M('#22222b'),M('#22222b'),M('#22222b'),M('#22222b'),toon({map:boardTex, roughness:0.7, emissive:new THREE.Color('#ffffff'), emissiveMap:boardTex, emissiveIntensity:0.35}),M('#22222b')]);
  board.position.set(0, 8.6, -38); board.castShadow = true; scene.add(board);

  // basketball hoop in the side yard
  box(0.3,4.6,0.3,'#555b66',13.2,2.3,-15.2);
  box(2.2,1.4,0.12,'#ffffff',13.2,4.4,-15);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.45,0.06,8,20), M('#ff6a2b')); rim.rotation.x = Math.PI/2; rim.position.set(13.2,3.9,-14.45); scene.add(rim);
  flat(8, 8, '#c9a36b', 12.4, -13, 0.013);

  // ---------- avatars ----------
  function drawFace(c, kind){
    c.clearRect(0, 0, 256, 256); c.fillStyle = '#f9dcc4'; c.fillRect(0, 0, 256, 256);
    c.lineCap = 'round'; c.lineJoin = 'round';
    const eye = (x, y) => { c.fillStyle = '#161616'; c.beginPath(); c.ellipse(x, y, 11, 20, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(x - 3, y - 9, 3.2, 0, 7); c.fill(); };
    const blush = (a2) => { c.fillStyle = 'rgba(255,120,150,' + (a2 || 0.45) + ')'; c.beginPath(); c.ellipse(70, 160, 18, 10, 0, 0, 7); c.ellipse(186, 160, 18, 10, 0, 0, 7); c.fill(); };
    const brow = (k) => { c.strokeStyle = '#3b2a20'; c.lineWidth = 6; c.beginPath(); c.moveTo(78, 86 + k); c.lineTo(108, 82 - k); c.moveTo(148, 82 - k); c.lineTo(178, 86 + k); c.stroke(); };
    c.strokeStyle = '#1d1a1f'; c.lineWidth = 6;
    if(kind === 'happy'){ c.lineWidth = 8; c.beginPath(); c.arc(94, 128, 14, Math.PI*1.05, Math.PI*1.95); c.stroke(); c.beginPath(); c.arc(162, 128, 14, Math.PI*1.05, Math.PI*1.95); c.stroke(); blush(0.6);
      c.fillStyle = '#5a1722'; c.beginPath(); c.moveTo(102, 158); c.quadraticCurveTo(128, 196, 154, 158); c.closePath(); c.fill(); c.fillStyle = '#ff6f86'; c.beginPath(); c.ellipse(128, 176, 12, 6, 0, 0, 7); c.fill(); }
    else if(kind === 'shock'){ for(const x of [94, 162]){ c.fillStyle = '#fff'; c.beginPath(); c.arc(x, 122, 18, 0, 7); c.fill(); c.lineWidth = 4; c.stroke(); c.fillStyle = '#1d1a1f'; c.beginPath(); c.arc(x, 122, 6, 0, 7); c.fill(); } c.fillStyle = '#5a1722'; c.beginPath(); c.ellipse(128, 176, 12, 16, 0, 0, 7); c.fill(); brow(-4); }
    else if(kind === 'sad'){ eye(94, 128); eye(162, 128); brow(-6); c.lineWidth = 6; c.beginPath(); c.arc(128, 188, 18, 1.15*Math.PI, 1.85*Math.PI); c.stroke(); c.fillStyle = '#6cc3ff'; c.beginPath(); c.ellipse(90, 158, 7, 14, 0, 0, 7); c.ellipse(166, 158, 7, 14, 0, 0, 7); c.fill(); }
    else if(kind === 'angry'){ eye(94, 130); eye(162, 130); c.strokeStyle = '#1d1a1f'; c.lineWidth = 8; c.beginPath(); c.moveTo(72, 96); c.lineTo(112, 112); c.moveTo(184, 96); c.lineTo(144, 112); c.stroke(); c.lineWidth = 6; c.beginPath(); c.moveTo(108, 176); c.quadraticCurveTo(128, 164, 148, 176); c.stroke(); c.fillStyle = 'rgba(255,80,80,.35)'; c.beginPath(); c.ellipse(70, 160, 18, 10, 0, 0, 7); c.ellipse(186, 160, 18, 10, 0, 0, 7); c.fill(); }
    else if(kind === 'love'){ c.fillStyle = '#ff3d71'; for(const x of [94, 162]){ c.beginPath(); c.moveTo(x, 142); c.bezierCurveTo(x - 26, 118, x - 12, 98, x, 114); c.bezierCurveTo(x + 12, 98, x + 26, 118, x, 142); c.fill(); } blush(0.6); c.strokeStyle = '#1d1a1f'; c.lineWidth = 6; c.beginPath(); c.arc(128, 162, 16, 0.15*Math.PI, 0.85*Math.PI); c.stroke(); }
    else if(kind === 'tired'){ c.lineWidth = 7; c.beginPath(); c.moveTo(80, 128); c.lineTo(108, 128); c.moveTo(148, 128); c.lineTo(176, 128); c.stroke(); c.beginPath(); c.moveTo(116, 174); c.lineTo(140, 174); c.stroke(); blush(0.25); }
    else if(kind === 'cool'){ c.fillStyle = '#1d1a1f'; c.beginPath(); c.roundRect ? c.roundRect(66, 110, 56, 30, 10) : c.rect(66, 110, 56, 30); c.fill(); c.beginPath(); c.roundRect ? c.roundRect(134, 110, 56, 30, 10) : c.rect(134, 110, 56, 30); c.fill(); c.fillRect(118, 116, 20, 6); c.lineWidth = 6; c.strokeStyle = '#1d1a1f'; c.beginPath(); c.moveTo(108, 172); c.quadraticCurveTo(132, 184, 154, 164); c.stroke(); }
    else { eye(100, 120); eye(156, 120); c.lineWidth = 7; c.beginPath(); c.arc(128, 142, 40, 0.2*Math.PI, 0.8*Math.PI); c.stroke(); }
  }
  function shirtTex(o){
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const c = cv.getContext('2d');
    c.fillStyle = o.shirt; c.fillRect(0, 0, 256, 256);
    if(o.outfit === 'suit'){ c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(96, 0); c.lineTo(160, 0); c.lineTo(128, 120); c.fill(); c.fillStyle = o.tie || '#1b2a4a'; c.beginPath(); c.moveTo(118, 14); c.lineTo(138, 14); c.lineTo(144, 150); c.lineTo(128, 172); c.lineTo(112, 150); c.fill(); }
    else { c.fillStyle = 'rgba(0,0,0,.12)'; c.beginPath(); c.moveTo(70, 0); c.quadraticCurveTo(128, 60, 186, 0); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 6; c.beginPath(); c.moveTo(108, 20); c.lineTo(104, 70); c.moveTo(148, 20); c.lineTo(152, 70); c.stroke();
      c.fillStyle = 'rgba(0,0,0,.1)'; c.beginPath(); c.roundRect ? c.roundRect(58, 178, 140, 64, 16) : c.rect(58, 178, 140, 64); c.fill(); }
    if(o.label){ let lfs = o.label.length > 3 ? 40 : 52; c.font = '900 ' + lfs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; while(c.measureText(o.label).width > 210 && lfs > 20){ lfs -= 3; c.font = '900 ' + lfs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; } c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 8; c.strokeStyle = 'rgba(0,0,0,.35)'; c.fillStyle = '#ffffff'; c.strokeText(o.label, 128, 142); c.fillText(o.label, 128, 142); }
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return t;
  }
  function nameTag(text){
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 64;
    const c = cv.getContext('2d');
    c.font = '600 30px "Noto Sans KR", sans-serif';
    const w = Math.min(312, c.measureText(text).width + 40), x0 = 160 - w/2;
    c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.moveTo(x0+18,6); c.arcTo(x0+w,6,x0+w,58,18); c.arcTo(x0+w,58,x0,58,18); c.arcTo(x0,58,x0,6,18); c.arcTo(x0,6,x0+w,6,18); c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(text, 160, 43);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:t, depthTest:false}));
    sp.scale.set(3,0.6,1); return sp;
  }
  const MC = c => toon({color:lin(c), roughness:0.42, metalness:0});
  function avatar(o){
    const g = new THREE.Group();
    const upper = new THREE.Group(); upper.position.y = 2; g.add(upper);
    const skinC = o.skin || '#f9dcc4', skin = MC(skinC);
    const shirt = MC(o.shirt);
    const front = toon({map: shirtTex({shirt: o.shirt, outfit: o.outfit, label: o.label || ''}), roughness: 0.45});
    front.color = new THREE.Color(1, 1, 1);
    const torso = new THREE.Mesh(rgeo(2, 2, 1, 0.07, 3), [shirt, shirt, shirt, shirt, front, shirt]); torso.position.y = 1; torso.castShadow = true; upper.add(torso);
    const faceCv = document.createElement('canvas'); faceCv.width = 256; faceCv.height = 256;
    drawFace(faceCv.getContext('2d'), o.face);
    const faceTex = new THREE.CanvasTexture(faceCv); faceTex.encoding = THREE.sRGBEncoding;
    const head = new THREE.Mesh(rgeo(1.3, 1.3, 1.3, 0.4, 7), [skin, skin, skin, skin, toon({map: faceTex, roughness: 0.42}), skin]);
    head.position.y = 2.68; head.castShadow = true; upper.add(head);
    const hc = o.hair || '#3b2a20', hs = o.hairStyle || 'short';
    if(hs !== 'bald'){
      rbox(1.44, 0.55, 1.44, 0.24, hc, 0, 3.28, -0.02, upper, 4);
      rbox(1.44, hs === 'long' ? 1.9 : 1.0, 0.36, 0.14, hc, 0, hs === 'long' ? 2.5 : 2.95, -0.58, upper, 3);
      if(hs === 'bob' || hs === 'long'){ rbox(0.3, 1.2, 1.3, 0.12, hc, -0.66, 2.75, -0.05, upper, 3); rbox(0.3, 1.2, 1.3, 0.12, hc, 0.66, 2.75, -0.05, upper, 3); }
      if(hs === 'curly'){ for(let k = 0; k < 7; k++){ const q = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), MC(hc)); q.position.set(Math.cos(k*0.9)*0.55, 3.45 + (k % 2)*0.12, Math.sin(k*0.9)*0.5 - 0.05); upper.add(q); } }
      else rbox(1.2, 0.28, 0.24, 0.1, hc, 0.08, 3.12, 0.62, upper, 3);
    }
    const limb = (x, y, top, topLen, tip, tipLen, parent) => { const p = new THREE.Group(); p.position.set(x, y, 0);
      const m1 = new THREE.Mesh(rgeo(0.98, topLen, 0.98, 0.07, 2), MC(top)); m1.position.y = -topLen/2; m1.castShadow = true; p.add(m1);
      const m2 = new THREE.Mesh(rgeo(0.99, tipLen, 1.0, 0.07, 2), MC(tip)); m2.position.y = -topLen - tipLen/2 + 0.02; m2.castShadow = true; p.add(m2);
      parent.add(p); return p; };
    const armL = limb(-1.5, 2, o.shirt, 1.4, skinC, 0.6, upper), armR = limb(1.5, 2, o.shirt, 1.4, skinC, 0.6, upper);
    const legL = limb(-0.5, 2, o.pants, 1.62, o.shoes || '#2a2a30', 0.38, g), legR = limb(0.5, 2, o.pants, 1.62, o.shoes || '#2a2a30', 0.38, g);
    if(o.hat === 'crown'){ rbox(1.5, 0.36, 1.5, 0.08, '#f2b705', 0, 3.7, 0, upper); for(const [x, z] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) rbox(0.32, 0.5, 0.32, 0.1, '#f2b705', x, 4.05, z, upper); const jw = rbox(0.3, 0.3, 0.12, 0.08, '#ff3d71', 0, 3.7, 0.76, upper); jw.material.emissive = lin('#ff3d71'); jw.material.emissiveIntensity = 0.4; }
    if(o.hat === 'cap'){ rbox(1.5, 0.45, 1.5, 0.2, o.capColor || '#2b6be0', 0, 3.55, 0, upper); rbox(1.2, 0.12, 0.75, 0.05, o.capColor || '#2b6be0', 0, 3.36, 0.95, upper); }
    const headG = new THREE.Group(); headG.position.y = 2.68;
    [...upper.children].filter(m => m.position.y > 2.2).forEach(m => { upper.remove(m); m.position.y -= 2.68; headG.add(m); });
    headG.scale.setScalar(1.22); headG.position.y = 2.0 + 0.65*1.22 + 0.04; upper.add(headG);
    const a = {g, upper, armL, armR, legL, legR, head, headG, shirt, base:o.shirt, mode:'idle', t:0, target:null, faceCv, faceTex, baseFace:o.face || 'smile', faceNow:o.face || 'smile', baseName:o.name || '', tag:null, extras:[]};
    // names go on the shirt only (no floating tag above the head)
    a.front = front; a.outfit = o.outfit; a.baseLabel = o.label || ''; a.labelNow = a.baseLabel;
    g.scale.setScalar(0.55);
    scene.add(g);
    return a;
  }
  const FACE_FX = {love:'heart', sad:'tear', angry:'angry', tired:'zzz', shock:'ex', happy:'sparkle'};
  function setFace(a, kind){ if(a.faceNow === kind) return; a.faceNow = kind; if(a.live && FACE_FX[kind]) emote(a, FACE_FX[kind]); drawFace(a.faceCv.getContext('2d'), kind); a.faceTex.needsUpdate = true; }
  function setTag(a, text){ const lb = text ? String(text).slice(0, 10) : a.baseLabel; if(lb === a.labelNow) return; a.labelNow = lb; const old = a.front.map; a.front.map = shirtTex({shirt: a.base, outfit: a.outfit, label: lb}); a.front.needsUpdate = true; if(old) old.dispose(); }

  let mayorLabel = T.mayorLabel;
  const MAYOR_BASE = {shirt:'#ff7eb3', pants:'#3a3550', hat:'crown', name:T.mayor, label:T.mayorLabel, hair:'#2b1d16', outfit:'hoodie'};
  const mayor = avatar(MAYOR_BASE);
  // Restyle the mayor (e.g. from a photo): build a new body and move it into the same actor object,
  // so scene code and animations that hold the mayor keep working. null = back to the default look.
  const HEX = /^#[0-9a-f]{6}$/i;
  function setMayorStyle(st){
    const o = {...MAYOR_BASE, label: mayorLabel};
    if(st){
      for(const k of ['skin', 'hair', 'shirt', 'pants', 'shoes', 'capColor']) if(HEX.test(String(st[k] || ''))) o[k] = st[k];
      if(['short', 'bob', 'curly', 'long', 'bald'].includes(st.hairStyle)) o.hairStyle = st.hairStyle;
      if(['crown', 'cap', 'none'].includes(st.hat)) o.hat = st.hat === 'none' ? null : st.hat;
      if(['hoodie', 'suit'].includes(st.outfit)) o.outfit = st.outfit;
    }
    const n = avatar(o), old = mayor;
    n.g.position.copy(old.g.position); n.g.rotation.copy(old.g.rotation); n.g.scale.copy(old.g.scale);
    old.extras.forEach(x => x.parent && x.parent.remove(x)); old.extras.length = 0;
    scene.remove(old.g);
    for(const k of ['g', 'upper', 'armL', 'armR', 'legL', 'legR', 'head', 'headG', 'shirt', 'front', 'faceCv', 'faceTex', 'base', 'outfit', 'baseLabel']) old[k] = n[k];
    old.labelNow = old.baseLabel;
    drawFace(old.faceCv.getContext('2d'), old.faceNow); old.faceTex.needsUpdate = true;
  }
  const villagerColors = [['#7fb8ff','#3a4a6b'],['#ffc857','#4a4f8f'],['#b79bff','#3a3550'],['#5fd3b8','#4a3a2a'],['#ff9a6b','#3a4a6b'],['#f4f4f6','#2b3a5a'],['#ff7a8a','#3a3550']];
  const hairs = ['#2b1d16','#5a3a22','#111111','#c98a4b','#3b2a20','#7a4a21','#1b1517'], styles = ['short','bob','curly','short','long','short','bob'], skins = ['#f9dcc4','#f3cfae','#ffe1c9','#e8b98f','#f9dcc4','#f1c9a5','#ffe1c9'];
  const villagers = villagerColors.map(([s,p],i) => avatar({shirt:s, pants:p, hat: i===4 ? 'cap' : null, capColor:'#ff4f8b', hair:hairs[i], hairStyle:styles[i], skin:skins[i], outfit: i===5 ? 'suit' : 'hoodie'}));
  const hero = avatar({shirt:'#3d7bff', pants:'#22252d', hat:'cap', capColor:'#1b1b1b', face:'tired', name:T.hero, label:T.heroLabel, hair:'#1b1517'});
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32,16,12), M('#ff7a2b')); ball.castShadow = true; scene.add(ball);

  // mole + hole
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.9,24), M('#3b2716'));
  hole.rotation.x = -Math.PI/2; hole.position.y = 0.03; scene.add(hole);
  const mole = new THREE.Group();
  box(1.2,1,1.1,'#6b4a33',0,0.5,0,mole); box(0.3,0.25,0.2,'#ff8fa3',0,0.65,0.6,mole); box(0.14,0.14,0.05,'#111',-0.25,0.85,0.56,mole); box(0.14,0.14,0.05,'#111',0.25,0.85,0.56,mole);
  scene.add(mole);

  // confetti
  const CONF = 220;
  const conf = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18,0.06,0.12), toon({roughness:0.6}), CONF);
  const confData = []; const confCols = ['#ff4f8b','#3ecf8e','#ffd23f','#4f8df7','#ffffff'];
  for(let i = 0; i < CONF; i++){ conf.setColorAt(i, lin(confCols[i % confCols.length])); confData.push({x:0,y:-10,z:0,vy:0,rx:0,ry:0,s:Math.random()*4}); }
  const dummy = new THREE.Object3D();
  dummy.position.set(0,-10,0); dummy.updateMatrix();
  for(let i = 0; i < CONF; i++) conf.setMatrixAt(i, dummy.matrix);
  scene.add(conf);
  let confOn = false;
  function startConfetti(){ confOn = true; confData.forEach(d => { d.x = (Math.random()-0.5)*16; d.y = 8 + Math.random()*8; d.z = -27 + (Math.random()-0.5)*10; d.vy = 1.5 + Math.random()*2; }); }

  // emote particles
  const EMO = {};
  function emoTex(kind){
    if(EMO[kind]) return EMO[kind];
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
    c.lineJoin = 'round'; c.lineCap = 'round';
    if(kind === 'heart'){ c.fillStyle = '#ff3d71'; c.strokeStyle = '#fff'; c.lineWidth = 8; c.beginPath(); c.moveTo(64, 112); c.bezierCurveTo(4, 70, 18, 10, 64, 38); c.bezierCurveTo(110, 10, 124, 70, 64, 112); c.stroke(); c.fill(); }
    else if(kind === 'tear' || kind === 'sweat'){ c.fillStyle = kind === 'tear' ? '#4fb3ff' : '#9fe0ff'; c.strokeStyle = '#fff'; c.lineWidth = 7; c.beginPath(); c.moveTo(64, 10); c.quadraticCurveTo(112, 80, 64, 116); c.quadraticCurveTo(16, 80, 64, 10); c.stroke(); c.fill(); }
    else if(kind === 'angry'){ c.strokeStyle = '#ff2b2b'; c.lineWidth = 16; for(const [a, b] of [[0.6, 1.0], [2.2, 2.6], [3.8, 4.2], [5.3, 5.7]]){ c.beginPath(); c.arc(64, 64, 44, a, b); c.stroke(); } c.beginPath(); c.moveTo(40, 40); c.lineTo(58, 58); c.moveTo(88, 40); c.lineTo(70, 58); c.moveTo(40, 88); c.lineTo(58, 70); c.moveTo(88, 88); c.lineTo(70, 70); c.stroke(); }
    else if(kind === 'zzz' || kind === 'music' || kind === 'q' || kind === 'ex'){ const t = {zzz:'Z', music:'♪', q:'?', ex:'!'}[kind]; c.font = '900 104px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 14; c.strokeStyle = '#1b1b1b'; c.fillStyle = {zzz:'#bfe4ff', music:'#ffd23f', q:'#ffffff', ex:'#ffe14d'}[kind]; c.strokeText(t, 64, 70); c.fillText(t, 64, 70); }
    else if(kind === 'dust'){ c.fillStyle = 'rgba(255,255,255,.95)'; c.beginPath(); c.arc(64, 64, 46, 0, 7); c.fill(); }
    else { c.fillStyle = '#fff3a0'; c.beginPath(); for(let i = 0; i < 8; i++){ const r = i % 2 ? 18 : 58, a = i * Math.PI / 4 - Math.PI / 2; c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } c.fill(); }
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return EMO[kind] = t;
  }
  const parts = [];
  function burst(kind, x, y, z, n){
    const spec = {heart:[1.2, 2.2, -0.3, 0.7], tear:[0.4, 1.2, -9, 0.45], sweat:[1.4, 1.6, -7, 0.45], angry:[0, 0.4, 0, 0.9], zzz:[0.4, 1.0, 0, 0.6], music:[1.2, 1.6, -0.2, 0.6], q:[0, 0.8, 0, 1.0], ex:[0, 1.2, 0, 1.0], dust:[2.2, 0.6, -0.5, 0.7], sparkle:[2.6, 2.6, -1.5, 0.5]}[kind] || [2, 2, -1, 0.5];
    n = Math.max(1, Math.min(30, n || ({angry:1, q:1, ex:1, zzz:3, tear:6}[kind] || 7)));
    for(let i = 0; i < n; i++){
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: emoTex(kind), transparent: true, depthWrite: false}));
      const sz = spec[3] * (0.8 + Math.random() * 0.4);
      sp.position.set(x + (Math.random() - 0.5) * (kind === 'dust' ? 1.6 : 0.8), y + (kind === 'tear' ? -0.4 : 0), z + (Math.random() - 0.5) * 0.4);
      sp.scale.setScalar(0.01); scene.add(sp);
      const side = kind === 'tear' ? (i % 2 ? 1 : -1) : (Math.random() - 0.5) * 2;
      parts.push({sp, sz, kind, vx: side * spec[0], vy: spec[1] * (0.7 + Math.random() * 0.6), vz: (Math.random() - 0.5) * spec[0] * 0.5, g: spec[2], t: -i * (kind === 'zzz' ? 0.35 : 0.06), life: kind === 'angry' || kind === 'q' || kind === 'ex' ? 1.6 : 1.3});
    }
  }
  function emote(a, kind, n){ const p = a.g.position, k = a.g.scale.x / 0.55; burst(kind, p.x, p.y + 4.0 * k, p.z, n); }
  function updateParts(dt){
    for(let i = parts.length - 1; i >= 0; i--){
      const q = parts[i]; q.t += dt; if(q.t < 0) continue;
      const u = q.t / q.life;
      if(u >= 1){ scene.remove(q.sp); q.sp.material.dispose(); parts.splice(i, 1); continue; }
      q.vy += q.g * dt; q.sp.position.x += q.vx * dt; q.sp.position.y += q.vy * dt; q.sp.position.z += q.vz * dt;
      const pop = u < 0.15 ? u / 0.15 * 1.25 : u < 0.25 ? 1.25 - (u - 0.15) * 2.5 : 1;
      const pulse = q.kind === 'angry' ? 1 + Math.sin(q.t * 18) * 0.12 : 1;
      q.sp.scale.setScalar(q.sz * pop * pulse * (q.kind === 'dust' ? 1 + u * 1.5 : 1));
      q.sp.material.opacity = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1;
    }
  }
  function clearParts(){ parts.forEach(q => scene.remove(q.sp)); parts.length = 0; }

  // homes on the plaza: villagers face the mayor
  const plazaSpots = villagers.map((v,i) => { const a = (i/(villagers.length-1) - 0.5) * 2.2; return new THREE.Vector3(Math.sin(a)*6.5, 0, -29 + Math.cos(a)*6.5); });
  const roadSpots = villagers.map((v,i) => new THREE.Vector3((i%2 ? 1.6 : -1.6), 0, -2 - i*2.2));

  function faceTo(a, p){ a.g.rotation.y = Math.atan2(p.x - a.g.position.x, p.z - a.g.position.z); }

  function resetWorld(index){
    [mayor, hero, ...villagers].forEach(a => a.live = false);
    if(baseBoard && (boardTop !== baseBoard[0] || boardBig !== baseBoard[1])) setBoard(baseBoard[0], baseBoard[1]);
    const shot = shots[index];
    const earlier = shots.slice(0, index);
    const sunkWho = new Set(earlier.flatMap(s => (s.act || []).filter(a => ['sink','launch','run'].includes(a.do)).map(a => a.who).concat(s.gone || [])));
    const green = earlier.some(s => (s.act || []).some(a => a.do === 'shirt'));
    mayor.g.position.set(0,0,-30.5); mayor.g.rotation.y = 0; setMode(mayor,'idle');
    villagers.forEach((v,i) => {
      const spot = shot && shot.setup === 'road' ? roadSpots[i] : plazaSpots[i];
      v.g.position.copy(spot); v.g.visible = !sunkWho.has('v'+i); v.g.rotation.set(0,0,0);
      faceTo(v, mayor.g.position); setMode(v,'idle');
      v.shirt.color.copy(lin(green ? '#3ecf8e' : v.base));
    });
    hero.g.position.set(11,0,-12); hero.g.rotation.y = Math.atan2(-1.6, 6); setMode(hero,'idle');
    ball.position.set(11.4,0.32,-11.4);
    hole.visible = false; mole.visible = false; mole.position.set(0,-2,0);
    props.forEach(g => scene.remove(g)); props.length = 0; bubbles.forEach(b => b.a.g.remove(b.s)); bubbles.length = 0; shakeUntil = -1; clearParts();
    [mayor, hero, ...villagers].forEach(a => { a.g.scale.setScalar(0.55); setFace(a, a.baseFace); a.extras.forEach(x => x.parent && x.parent.remove(x)); a.extras.length = 0; setTag(a, null); });
    setShops(false);
    [mayor, hero, ...villagers].forEach(a => a.live = true);
    confOn = false; confData.forEach(d => d.y = -10); dummy.position.set(0,-10,0); dummy.updateMatrix(); for(let i = 0; i < CONF; i++) conf.setMatrixAt(i, dummy.matrix); conf.instanceMatrix.needsUpdate = true;
  }
  function setMode(a, m, target){ a.mode = m; a.t = 0; a.target = target || null; a.g.position.y = 0; a.g.rotation.x = 0; a.g.rotation.z = 0; a.upper.rotation.set(0,0,0); a.upper.position.y = 2; a.upper.scale.y = 1; [a.armL, a.armR, a.legL, a.legR].forEach(l => l.rotation.set(0,0,0)); }

  function applyActs(shot){
    for(const act of shot.act){
      const who = act.who === 'villagers' ? villagers.filter(v => v.g.visible) : act.who === 'mayor' ? [mayor] : act.who === 'hero' ? [hero] : act.who[0] === 'v' ? [villagers[+act.who.slice(1)]] : [];
      who.forEach((a, k) => {
        if(act.do === 'walkPlaza'){ const i = villagers.indexOf(a); setMode(a, 'walk', plazaSpots[i]); }
        else if(act.do === 'run'){ setMode(a, 'run', new THREE.Vector3(a.g.position.x * 0.3, 0, 30)); a.t = -0.5; }
        else if(act.do === 'shirt'){ a.shirt.color.copy(lin('#3ecf8e')); }
        else if(act.do === 'sink'){ setMode(a, 'sink'); hole.position.set(a.g.position.x, 0.03, a.g.position.z); hole.scale.setScalar(0.01); hole.visible = true; mole.position.set(a.g.position.x + 0.9, -1.2, a.g.position.z + 0.6); mole.visible = true; }
        else { setMode(a, act.do); a.t = -k * 0.08; }
      });
    }
    if((shot.fx || []).includes('confetti')) startConfetti();
  }

  // ---------- playback ----------
  let punchUntil = -1;
  let shotT = 0, playing = true, speaking = false, boxed = false, waitVoice = false;
  const vFrom = new THREE.Vector3(), vTo = new THREE.Vector3(), vLook = new THREE.Vector3();
  const ease = x => x < 0.5 ? 2*x*x : 1 - Math.pow(-2*x + 2, 2)/2;

  let chunks = [], chunkAt = [], chunkIdx = -1, lead = 0.15, speakTok = 0;
  function setChunks(text, v){
    const ws = String(text).trim().split(/\s+/).filter(Boolean), out = [];
    for(const w of ws){ const last = out[out.length - 1]; if(last && ([...last].length <= 1 || [...w].length <= 1) && [...last].length + [...w].length <= 5) out[out.length - 1] = last + ' ' + w; else out.push(w); }
    chunks = out.length ? out : [''];
    chunkIdx = -1; subEl.textContent = '';
    if(v && v.words.length){
      // 자막 덩어리마다 '대본에서 몇 % 지점인지'를 구해서, Whisper 단어 시각에서 같은 % 지점의 시각을 찾는다
      const L = x => [...String(x).replace(/\s/g, '')].length;
      const W = v.words.map(w => ({n: L(w.w) || 1, s: (w.s - v.start) / VOICE_RATE, e: (w.e - v.start) / VOICE_RATE}));
      const tot = W.reduce((a, w) => a + w.n, 0), sayLen = chunks.reduce((a, c) => a + L(c), 0) || 1;
      let acc0 = 0;
      const est = chunks.map(c => { const target = acc0 / sayLen * tot; acc0 += L(c); let acc = 0;
        for(const w of W){ if(acc + w.n > target) return Math.max(0, w.s + (w.e - w.s) * ((target - acc) / w.n)); acc += w.n; }
        return W[W.length - 1].s; });
      // 추정 시각을 가장 가까운 실제 단어 시작으로 붙인다(자막은 단어 위에서만 바뀐다). 영어 단어처럼 글자 수가 달라도 어긋나지 않게.
      if(chunks.length <= W.length){
        let prev = -1;
        chunkAt = est.map((e, k) => { const last = W.length - (chunks.length - k); let best = prev + 1;
          for(let j = prev + 1; j <= last; j++) if(Math.abs(W[j].s - e) < Math.abs(W[best].s - e)) best = j;
          prev = best; return k === 0 ? 0 : W[best].s; });
      } else chunkAt = est;
      return;
    }
    const tot = chunks.reduce((n, c) => n + [...c].length + 1.2, 0), spoken = Math.max(1, [...String(text)].length * 0.12 + 0.6);
    let acc = 0; chunkAt = chunks.map(c => { const t0 = acc; acc += ([...c].length + 1.2) / tot * spoken; return t0; });
    chunkIdx = -1; subEl.textContent = '';
  }
  function showChunk(i){
    if(i === chunkIdx) return; chunkIdx = i;
    if(boxed){ subEl.textContent = shots[cur] ? shots[cur].say : ''; return; }
    subEl.textContent = chunks[i] || ''; popAt = performance.now() / 1000; subEl.classList.remove('pop'); void subEl.offsetWidth; subEl.classList.add('pop');
  }
  function actorOf(id){ if(id === 'mayor') return mayor; if(id === 'hero') return hero; const m = /^v(\d)$/.exec(String(id || '')); return m ? villagers[+m[1]] : null; }
  function frontCam(sh){
    const c = sh.camSpec; if(!c || !['close', 'side', 'heroClose', 'heroFace'].includes(c.preset)) return null;
    let a = actorOf(c.preset.startsWith('hero') ? 'hero' : c.target);
    if(!a && Array.isArray(c.at)){ let best = 4; [mayor, hero, ...villagers].forEach(x => { if(!x.g.visible) return; const d = Math.hypot(x.g.position.x - c.at[0], x.g.position.z - c.at[1]); if(d < best){ best = d; a = x; } }); }
    if(!a || !a.g.visible) return null;
    if(a.atStation && !sh._update){ const kind = a.mode === 'wash' ? 'sink' : a.mode === 'cook' ? 'stove' : 'table', c2 = camFrom(kind); if(kind === 'table'){ const dx = a.g.position.x - (KX - 1); [c2.from, c2.to, c2.look].forEach(v => { v[0] += dx; }); } return c2; }
    const p = a.g.position, ry = a.g.rotation.y + (a.mode === 'sulk' ? Math.PI : 0), k = a.g.scale.x / 0.55;
    const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry);
    const near = c.preset === 'heroFace' ? 4.2 : c.preset === 'side' ? 7.5 : 6.4, sd = c.preset === 'side' ? 3.4 : -1.9;
    const cam = {from: [p.x + fx*(near + 1.6)*k + rx*sd*k, 3.3*k, p.z + fz*(near + 1.6)*k + rz*sd*k], to: [p.x + fx*near*k + rx*sd*0.75*k, 2.9*k, p.z + fz*near*k + rz*sd*0.75*k], look: [p.x, 2.2*k, p.z]};
    // never put the lens behind a wall: ray from the face to both camera positions
    const actorsSet = new Set(); [mayor, hero, ...villagers].forEach(x => x.g.traverse(o => actorsSet.add(o)));
    const solids = []; scene.traverse(o => { if(o.isMesh && !o.isInstancedMesh && !actorsSet.has(o) && o.visible) solids.push(o); });
    const rc = new THREE.Raycaster(), o3 = new THREE.Vector3(...cam.look);
    for(const end of [cam.from, cam.to]){ const e = new THREE.Vector3(...end), d = e.clone().sub(o3), L = d.length(); rc.set(o3, d.normalize()); rc.far = L; if(rc.intersectObjects(solids, false).length) return null; }
    return cam;
  }
  function startShot(i){
    if(!shots.length){ subEl.textContent = ''; return; }
    cur = Math.max(0, Math.min(i, shots.length - 1)); shotT = 0;
    resetWorld(cur);
    const sh = shots[cur]; sh._update = null;
    if(sh.code){
      // the rule-based staging's effects go underneath the AI code (the code runs after, so its moves win)
      if(sh.fb) applyActs({act: (sh.fb.act || []).filter(a => FB_FX.includes(a.do)), fx: sh.fb.fx || []});
      if(sh.fb && (sh.fb.fx || []).includes('shake')) shakeUntil = 1.6;
      textOk = textAllowed(sh.say);
      if(!runShotCode(sh)){ applyActs(sh.fb || {act:[]}); sh.gone = (sh.fb && sh.fb.act || []).filter(a => ['sink','launch','run'].includes(a.do)).map(a => a.who); emit('fail', cur); } }
    else applyActs(sh);
    placeActors(true);
    sh._cam = frontCam(sh) || null;
    lead = cur === shots.length - 1 && shots.length > 2 ? 0.45 : 0.15;
    emit('shot', cur);
    [...barsEl.children].forEach((b, k) => { b.firstChild.style.width = k < cur ? '100%' : '0%'; });
    const tok = ++speakTok, v = sound && voiceNS ? voiceOf(sh) : null;
    waitVoice = false; setChunks(sh.say, v);
    if(v){ speaking = true; setTimeout(() => { if(tok === speakTok) playVoice(v, tok); }, lead * 1000); return; }
    const p = sound && voiceNS ? getVoice(sh) : null;
    if(p){
      // 목소리가 준비될 때까지 장면을 멈춰 둔다(자막과 컷을 목소리에 맞추려고)
      waitVoice = true; speaking = true; const key = spokenOf(sh);
      p.then(vv => { if(tok !== speakTok) return; sh.voice = vv; sh.voiceKey = key; emit('voice', sh); setChunks(sh.say, vv); shotT = 0; waitVoice = false; setTimeout(() => { if(tok === speakTok) playVoice(vv, tok); }, lead * 1000); },
             () => { if(tok !== speakTok) return; waitVoice = false; speaking = false; });
      return;
    }
    const line = spokenOf(sh); speaking = !!sound;
    setTimeout(() => { if(tok === speakTok) speak(line); }, lead * 1000);
  }
  function playVoice(v, tok){ speaking = true; voiceNS.play(v, v.start, v.end, VOICE_RATE).then(() => { if(tok === speakTok) speaking = false; }, () => { if(tok === speakTok) speaking = false; }); }
  function stopVoice(){ if(voiceNS) try{ voiceNS.stop(); }catch(e){} if(window.speechSynthesis) speechSynthesis.cancel(); speaking = false; }
  function speak(text){
    speaking = false;
    if(!sound) return;
    if(!window.speechSynthesis) return;
    try{
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/…/g, ', '));
      u.lang = /[가-힣]/.test(text) ? 'ko-KR' : 'en-US'; u.rate = 1.12; u.pitch = 0.7;
      u.onend = () => { speaking = false; }; u.onerror = () => { speaking = false; };
      speaking = true; speechSynthesis.speak(u);
    }catch(e){ speaking = false; }
  }

  function updateActor(a, dt, time){
    a.t += dt; const t = Math.max(0, a.t);
    const swing = (amp, sp) => { const s = Math.sin(t*sp)*amp; a.armL.rotation.x = s; a.armR.rotation.x = -s; a.legL.rotation.x = -s; a.legR.rotation.x = s; };
    if((a.mode === 'walk' || a.mode === 'run') && a.target){
      if(a.t < 0){ faceTo(a, camera.position); a.g.position.y = Math.abs(Math.sin(a.t*30))*0.15; return; }
      const d = a.target.clone().sub(a.g.position); d.y = 0; const dist = d.length();
      if(dist < 0.05){ if(a.mode === 'run') a.g.visible = false; a.mode = 'idle'; faceTo(a, mayor.g.position); }
      else { const run = a.mode === 'run'; const step = Math.min(dist, (run ? 9 : 3.6)*dt); d.normalize(); a.g.position.addScaledVector(d, step); a.g.rotation.y = Math.atan2(d.x, d.z); swing(run ? 1.3 : 0.8, run ? 18 : 9); a.upper.rotation.x = run ? 0.22 : 0.14; a.g.position.y = Math.abs(Math.sin(t*(run ? 18 : 9)))*(run ? 0.18 : 0.1); }
    } else if(a.mode === 'eat'){
      a.armR.rotation.x = -2.3 + Math.max(0, Math.sin(t*7))*0.6; a.armR.rotation.z = 0.35; a.armL.rotation.x = -0.6; a.upper.rotation.x = 0.05 + Math.sin(t*7)*0.04; a.g.position.y = Math.max(0, Math.sin(t*3.5))*0.12;
    } else if(a.mode === 'cook'){
      a.upper.rotation.x = 0.14; a.armR.rotation.x = -1.2 + Math.sin(t*11)*0.3; a.armR.rotation.z = Math.cos(t*11)*0.15; a.armL.rotation.x = -0.9 + Math.sin(t*5.5)*0.25; a.g.position.y = Math.abs(Math.sin(t*5.5))*0.06;
    } else if(a.mode === 'wash'){
      a.upper.rotation.x = 0.16; a.armL.rotation.x = -1.35 + Math.sin(t*13)*0.25; a.armR.rotation.x = -1.35 - Math.sin(t*13)*0.25; a.armL.rotation.z = 0.25; a.armR.rotation.z = -0.25;
    } else if(a.mode === 'phone'){
      a.armR.rotation.x = -2.5; a.armR.rotation.z = 0.55; a.upper.rotation.z = Math.sin(t*2.2)*0.05; a.upper.rotation.x = Math.max(0, Math.sin(t*4))*0.06; a.armL.rotation.x = Math.sin(t*3)*0.3 - 0.2;
    } else if(a.mode === 'cheer'){
      const p = (t % 0.8)/0.8; a.g.position.y = Math.sin(p*Math.PI)*0.9; a.armL.rotation.z = -2.7 + Math.sin(t*12)*0.15; a.armR.rotation.z = 2.7 - Math.sin(t*12)*0.15; a.upper.scale.y = p < 0.1 || p > 0.92 ? 0.9 : 1.04;
    } else if(a.mode === 'clap'){
      a.armL.rotation.x = -1.3; a.armR.rotation.x = -1.3; const k = Math.abs(Math.sin(t*9)); a.armL.rotation.z = 0.05 + k*0.4; a.armR.rotation.z = -0.05 - k*0.4;
    } else if(a.mode === 'wave'){
      a.armR.rotation.z = 2.5 + Math.sin(t*9)*0.35; a.upper.rotation.z = Math.sin(t*4.5)*0.04;
    } else if(a.mode === 'sulk'){
      a.upper.rotation.x = 0.28; a.armL.rotation.x = -0.9; a.armR.rotation.x = -0.9; a.armL.rotation.z = 0.7; a.armR.rotation.z = -0.7; a.g.position.y = Math.sin(t*1.5)*0.02;
    } else if(a.mode === 'shoot'){
      const p = t % 2.2;
      if(p < 0.35){ a.upper.scale.y = 0.9; a.g.position.y = 0; a.armR.rotation.x = -1.2; a.armL.rotation.x = -1.2; }
      else if(p < 0.9){ const q = (p - 0.35)/0.55; a.upper.scale.y = 1.05; a.g.position.y = Math.sin(q*Math.PI)*1.3; a.armR.rotation.x = -2.9; a.armL.rotation.x = -2.6; }
      else { a.upper.scale.y = 1; a.g.position.y = 0; a.armR.rotation.x = -0.4; a.armL.rotation.x = 0; }
      const hand = new THREE.Vector3(0.83, 4.6, 0.5).applyAxisAngle(new THREE.Vector3(0,1,0), a.g.rotation.y).multiplyScalar(0.55).add(a.g.position);
      const rimP = new THREE.Vector3(13.2, 3.9, -14.45);
      if(p > 0.75 && p < 1.65){ const q = (p - 0.75)/0.9; ball.position.lerpVectors(hand, rimP, q); ball.position.y += Math.sin(q*Math.PI)*3; }
      else if(p >= 1.65){ const q = Math.min(1, (p - 1.65)/0.5); ball.position.set(rimP.x, rimP.y - q*3.55, rimP.z); }
      else ball.position.copy(hand);
    } else if(a.mode === 'bow'){
      const k = Math.min(1, t/0.35) * (t > 1.6 ? Math.max(0, 1 - (t-1.6)/0.4) : 1);
      a.upper.rotation.x = 0.55 * ease(k); swing(0, 1);
    } else if(a.mode === 'jump'){
      const p = (t % 0.85)/0.85; const air = p > 0.18 && p < 0.88; a.g.position.y = air ? Math.sin((p - 0.18)/0.7*Math.PI)*1.15 : 0; a.upper.scale.y = air ? 1.06 : 0.86; a.armL.rotation.z = air ? -2.5 : -0.6; a.armR.rotation.z = air ? 2.5 : 0.6; a.legL.rotation.x = air ? -0.3 : 0.2; a.legR.rotation.x = air ? 0.3 : 0.2;
    } else if(a.mode === 'sink'){
      const k = Math.max(0, t - 0.9);
      a.g.position.y = -k*k*3.2; a.g.rotation.z = Math.sin(t*30)*0.06*Math.min(1,k*3); a.armL.rotation.z = -2.6; a.armR.rotation.z = 2.6;
      hole.scale.setScalar(Math.min(1, t*2.5));
      mole.position.y = t < 0.6 ? -1.2 + t*2.3 : (t < 1.0 ? 0.18 : 0.18 - (t-1)*(t-1)*3);
      if(a.g.position.y < -5) a.g.visible = false;
    } else if(a.mode === 'launch'){
      if(t < 0.5){ a.g.position.y = -Math.sin(t/0.5*Math.PI)*0.25; a.armL.rotation.z = -0.4; a.armR.rotation.z = 0.4; }
      else { const k = t - 0.5; a.g.position.y = k*16 - k*k*1.5; a.g.position.z -= dt*7; a.g.rotation.x = k*9; a.g.rotation.z = k*5; a.armL.rotation.z = -2.6; a.armR.rotation.z = 2.6; a.legL.rotation.x = 0.8; a.legR.rotation.x = -0.8; if(a.g.position.y > 45) a.g.visible = false; }
    } else if(a.mode === 'faint'){
      const k = Math.min(1, Math.max(0, t - 0.4)/0.35);
      a.g.rotation.x = -ease(k)*Math.PI/2; a.g.position.y = ease(k)*0.28; a.armL.rotation.z = -0.3*k; a.armR.rotation.z = 0.3*k;
    } else if(a.mode === 'dance'){
      a.armL.rotation.z = -2.2 + Math.sin(t*8)*0.6; a.armR.rotation.z = 2.2 + Math.sin(t*8 + Math.PI)*0.6; a.g.position.y = Math.abs(Math.sin(t*8))*0.3; a.upper.rotation.y = Math.sin(t*4)*0.4; a.legL.rotation.x = Math.sin(t*8)*0.4; a.legR.rotation.x = -Math.sin(t*8)*0.4;
    } else if(a.mode === 'spin'){
      a.g.rotation.y += dt*10; a.g.position.y = Math.abs(Math.sin(t*5))*0.4; a.armL.rotation.z = -1.4; a.armR.rotation.z = 1.4;
    } else if(a.mode === 'point'){
      a.armR.rotation.x = -1.6 + Math.sin(t*12)*0.05; a.upper.rotation.x = -0.08;
    } else if(a.mode === 'dribble'){
      a.armR.rotation.x = -0.9 + Math.abs(Math.sin(t*7))*0.6; a.armL.rotation.x = 0.2; a.legL.rotation.x = 0.25; a.legR.rotation.x = -0.25;
      a.g.position.y = Math.abs(Math.sin(t*7))*0.05;
      const hand = new THREE.Vector3(0.83, 0, 0.6).applyAxisAngle(new THREE.Vector3(0,1,0), a.g.rotation.y).add(a.g.position);
      ball.position.set(hand.x, 0.32 + Math.abs(Math.cos(t*7))*0.95, hand.z);
    } else if(a.mode === 'stare'){
      a.upper.rotation.y = Math.sin(time*0.7)*0.03; swing(0.03, 2);
    } else {
      a.armL.rotation.set(0,0,0); a.armR.rotation.set(0,0,0); a.legL.rotation.x = a.legR.rotation.x = 0;
      a.upper.position.y = 2 + Math.sin(time*2 + a.g.position.x)*0.03;
    }
  }

  function resize(){
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(stage); resize();

  // ---------- 겹침 풀기 ----------
  // AI 코드는 좌표만 찍어서 캐릭터끼리, 캐릭터와 소품이 자주 겹친다. 매 프레임 바닥(XZ)에서 밀어내 푼다.
  // 캐릭터: 반지름 0.9(기본 크기 기준, 어깨 폭 2.2의 약 80%). 소품: 블록 하나하나의 상자와 비교(엘리베이터처럼 속이 빈 소품 안에는 들어갈 수 있게).
  const NO_PUSH = new Set(['sink', 'launch', 'faint']);
  const DEBUG = false, NO_SEP = false;
  const stats = {frames: 0, actorPairs: 0, actorProp: 0};
  const boxPool = []; let boxN = 0;
  function meshBoxes(g, out){
    g.updateMatrixWorld(true);
    g.traverse(o => { if(!o.isMesh || !o.visible) return; const b = boxPool[boxN] || (boxPool[boxN] = new THREE.Box3()); boxN++; b.setFromObject(o); out.push(b); });
    return out;
  }
  const solids = [];
  function separate(){
    const list = [mayor, hero, ...villagers].filter(a => a.g.visible && !NO_PUSH.has(a.mode));
    const pairs = [];
    for(let i = 0; i < list.length; i++) for(let j = i + 1; j < list.length; j++){
      const a = list[i].g, b = list[j].g, ra = 0.9 * a.scale.x / 0.55, rb = 0.9 * b.scale.x / 0.55;
      let dx = b.position.x - a.position.x, dz = b.position.z - a.position.z, d = Math.hypot(dx, dz);
      if(d >= ra + rb || Math.abs(a.position.y - b.position.y) > 2.2) continue;
      if(d < 1e-4){ dx = (i + j) % 2 ? 1 : -1; dz = 0.3; d = Math.hypot(dx, dz); }
      pairs.push([a, b, dx / d, dz / d, (ra + rb - d) / 2]);
    }
    if(DEBUG){ stats.frames++; stats.actorPairs += pairs.length; }
    if(!NO_SEP) pairs.forEach(([a, b, nx, nz, push]) => { a.position.x -= nx * push; a.position.z -= nz * push; b.position.x += nx * push; b.position.z += nz * push; });
    boxN = 0; solids.length = 0; SET_SOLIDS.forEach(b => solids.push(b)); props.forEach(g => { if(g.visible) meshBoxes(g, solids); });
    for(const A of list){
      const g = A.g, k = g.scale.x / 0.55, r = 0.75 * k, y = g.position.y;
      for(const bx of solids){
        if(bx.max.y < y + 0.9 || bx.min.y > y + 0.6 || y >= bx.max.y - 0.1) continue;   // 낮은 바닥판, 탁자 위 물건·머리 위 현수막, 그 위에 올라선 경우는 통과
        const px = g.position.x, pz = g.position.z;
        const cx = Math.max(bx.min.x, Math.min(px, bx.max.x)), cz = Math.max(bx.min.z, Math.min(pz, bx.max.z));
        let dx = px - cx, dz = pz - cz; const d2 = dx * dx + dz * dz;
        if(d2 >= r * r) continue;
        if(DEBUG) stats.actorProp++;
        if(NO_SEP) continue;
        if(d2 > 1e-8){ const d = Math.sqrt(d2); g.position.x += dx / d * (r - d); g.position.z += dz / d * (r - d); }
        else { // 중심이 블록 안: 가장 가까운 면으로 뺀다
          const out = [[px - bx.min.x + r, -1, 0], [bx.max.x - px + r, 1, 0], [pz - bx.min.z + r, 0, -1], [bx.max.z - pz + r, 0, 1]].sort((p, q) => p[0] - q[0])[0];
          g.position.x += out[1] * out[0]; g.position.z += out[2] * out[0];
        }
      }
    }
  }
  function restOnTop(g){
    g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g); if(b.isEmpty()) return;
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    if(b.min.y < 0.5 || b.min.y > 3.2 || b.max.y - b.min.y > 3) return;
    if(SURFACES.some(f => cx > f.x0 && cx < f.x1 && cz > f.z0 && cz < f.z1)) g.position.y += TOP_Y + 0.02 - b.min.y;
  }
  // 소품을 놓을 때 다른 소품 블록과 크게 겹치면(같은 자리에 둘) 옆으로 비켜 놓는다. 접시를 식탁 위에 올리는 것처럼 위아래로 살짝 닿는 건 그대로 둔다.
  function settleProp(g){
    for(let step = 0; step < 8; step++){
      boxN = 0; const mine = meshBoxes(g, []), others = []; props.forEach(o => { if(o !== g && o.visible) meshBoxes(o, others); });
      let best = null;
      for(const A of mine) for(const B of others){
        if(!A.intersectsBox(B)) continue;
        const ox = Math.min(A.max.x - B.min.x, B.max.x - A.min.x), oz = Math.min(A.max.z - B.min.z, B.max.z - A.min.z), oy = Math.min(A.max.y - B.min.y, B.max.y - A.min.y);
        if(ox < 0.3 || oz < 0.3 || oy < 0.3) continue;
        const alongX = ox <= oz, amt = (alongX ? ox : oz) + 0.15;
        const sgn = alongX ? Math.sign((A.min.x + A.max.x) - (B.min.x + B.max.x)) || 1 : Math.sign((A.min.z + A.max.z) - (B.min.z + B.max.z)) || 1;
        if(!best || amt > best.amt) best = {alongX, amt, sgn};
      }
      if(!best) return;
      if(best.alongX) g.position.x += best.sgn * best.amt; else g.position.z += best.sgn * best.amt;
    }
  }
  // ---------- 자리 잡기 ----------
  // 1) 요리·설거지하는 사람은 가장 가까운 화구/개수대 뒤에, 식탁 근처에서 먹는 사람은 식탁 뒤 자리에 세우고 카메라(+z)를 보게 한다.
  // 2) 이 쇼츠에서는 얼굴이 보여야 한다: 화면에 나온 배우가 카메라에서 70°보다 더 돌아서 있으면 70°까지만 돌려 준다
  //    (다른 배우·이장님을 보게 서 있어도 3/4 옆모습으로). 걷기·달리기·삐짐·슛처럼 방향이 동작의 일부인 경우는 그대로.
  const FREE = new Set(['walk', 'run', 'sulk', 'spin', 'dance', 'launch', 'sink', 'faint', 'shoot', 'dribble']);
  const FACE_MAX = 1.22, ndc = new THREE.Vector3();
  const wrapA = d => Math.atan2(Math.sin(d), Math.cos(d));
  function placeActors(snap){
    const all = [mayor, hero, ...villagers].filter(a => a.g.visible);
    all.forEach(a => { a.atStation = false; });
    for(const [kind, st] of Object.entries(STATIONS)){
      const want = kind === 'sink' ? 'wash' : 'cook';
      let best = null, bd = 4.5;
      all.forEach(a => { if(a.mode !== want || a.atStation) return; const d = Math.hypot(a.g.position.x - st.x, a.g.position.z - st.z); if(d < bd){ bd = d; best = a; } });
      if(best){ best.g.position.x = st.x; best.g.position.z = st.z; best.g.rotation.y = 0; best.atStation = true; }
    }
    const at = kind => all.find(a => a.atStation && a.mode === (kind === 'sink' ? 'wash' : 'cook'));
    sinkFx.visible = !!at('sink'); wokFx.visible = !!at('stove');
    if(wokFx.visible){ wokFx.position.y = 1.95 + Math.abs(Math.sin(shotT * 9)) * 0.18; wokFx.rotation.x = Math.sin(shotT * 9) * 0.12; }
    if(sinkFx.visible) sinkFx.children.forEach((b, k) => { if(k > 1) b.position.y = 0.15 + Math.abs(Math.sin(shotT * 4 + k)) * 0.25; });
    const eaters = all.filter(a => a.mode === 'eat' && Math.hypot(a.g.position.x - (KX - 1), a.g.position.z - TZ) < 4.5).sort((p, q) => p.g.position.x - q.g.position.x);
    const seats = TABLE_SEATS.slice(0, eaters.length).sort((p, q) => p[0] - q[0]);
    eaters.forEach((a, i) => { a.g.position.x = seats[i][0]; a.g.position.z = seats[i][1]; a.g.rotation.y = 0; a.atStation = true; });
    const cx = camera.position.x, cz = camera.position.z;
    for(const a of all){
      if(a.atStation || FREE.has(a.mode)) continue;
      const p = a.g.position; ndc.set(p.x, p.y + 2, p.z).project(camera);
      if(ndc.z > 1 || Math.abs(ndc.x) > 1.15 || Math.abs(ndc.y) > 1.15) continue;
      const want = Math.atan2(cx - p.x, cz - p.z), d = wrapA(a.g.rotation.y - want);
      if(Math.abs(d) <= FACE_MAX) continue;
      const target = want + Math.sign(d) * FACE_MAX;
      a.g.rotation.y = snap ? target : a.g.rotation.y + wrapA(target - a.g.rotation.y) * 0.3;
    }
  }
  const clock = new THREE.Clock();
  const rc2 = new THREE.Raycaster(), tmpDir = new THREE.Vector3(), tmpBox = new THREE.Box3();
  let time = 0;
  function frame(){
    if(disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    if(playing && shots.length && !waitVoice){
      time += dt; shotT += dt;
      const s = shots[cur]; const dur = durOf(s); const k = Math.min(1, shotT / dur);
      const cm = s._cam || s.cam; vFrom.fromArray(cm.from); vTo.fromArray(cm.to); vLook.fromArray(cm.look);
      const kk = shotT / dur, mv = 0.55 * ease(Math.min(1, kk)) + 0.45 * kk;
      camera.position.lerpVectors(vFrom, vTo, mv);
      { const ox = camera.position.x - vLook.x, oz = camera.position.z - vLook.z, ang = Math.sin(time * 0.31 + cur) * 0.05 + (cur % 2 ? 1 : -1) * shotT * 0.035;
        camera.position.x = vLook.x + ox * Math.cos(ang) - oz * Math.sin(ang); camera.position.z = vLook.z + ox * Math.sin(ang) + oz * Math.cos(ang);
        camera.position.y += Math.sin(time * 1.7) * 0.04; camera.position.x += Math.sin(time * 1.21) * 0.05; }
      if(shotT < punchUntil){ const pk = 1 - (punchUntil - shotT) / 0.5, z = 0.28 * Math.sin(Math.min(1, pk * 2) * Math.PI / 2); camera.position.lerp(vLook, z); }
      if(((s.fx || []).includes('shake') && shotT > 0.9 && shotT < 2.2) || shotT < shakeUntil){ camera.position.x += (Math.random()-0.5)*0.18; camera.position.y += (Math.random()-0.5)*0.18; }
      camera.lookAt(vLook);
      if(s._update){ try{ s._update(shotT, dt); }catch(e){ s._update = null; } }
      props.forEach(g => { if(g.userData.to) g.position.lerp(g.userData.to, Math.min(1, dt*2.5)); if(g.userData.spin) g.rotation.y += g.userData.spin*dt; if(g.userData.float != null) g.position.y = g.userData.float + Math.sin(time*2.4)*0.25; });
      [mayor, hero, ...villagers].forEach(a => updateActor(a, dt, time));
      separate(); placeActors(false);
      updateParts(dt);
      if(confOn){ confData.forEach((d,i) => { d.y -= d.vy*dt; d.s += dt*5; dummy.position.set(d.x + Math.sin(d.s)*0.3, d.y, d.z); dummy.rotation.set(d.s, d.s*0.7, 0); dummy.updateMatrix(); conf.setMatrixAt(i, dummy.matrix); }); conf.instanceMatrix.needsUpdate = true; }
      const bar = barsEl.children[cur]; if(bar) bar.firstChild.style.width = (k*100).toFixed(1) + '%';
      { const ts = shotT - lead; if(ts >= 0){ let j = 0; while(j + 1 < chunkAt.length && chunkAt[j + 1] <= ts) j++; showChunk(j); } }
      if(shotT >= dur + lead && (!speaking || shotT > dur + 4)){ startShot(loopShot === cur ? cur : cur + 1 < shots.length ? cur + 1 : 0); }
    }
    const hid = [];
    { const lx = vLook.x - camera.position.x, lz = vLook.z - camera.position.z, L = Math.hypot(lx, lz) || 1;
      [mayor, hero, ...villagers].forEach(a => { if(!a.g.visible) return; const ax = a.g.position.x - camera.position.x, az = a.g.position.z - camera.position.z;
        const t = (ax*lx + az*lz) / L, lat = Math.abs(ax*lz - az*lx) / L;
        if(t > -0.5 && t < Math.min(L - 2, 4.5) && lat < 1.7 * a.g.scale.x / 0.55){ a.g.visible = false; hid.push(a); } }); }
    // AI가 쌓은 소품(벽, 엘리베이터 등)이 카메라를 감싸거나 화면 가운데를 막으면 그 프레임에서만 숨긴다
    if(props.length){
      tmpDir.subVectors(vLook, camera.position); const L = tmpDir.length();
      const ray = L > 2.4 ? (rc2.set(camera.position, tmpDir.normalize()), rc2.far = L - 2.2, rc2.intersectObjects(props, true)) : [];
      props.forEach(g => { if(!g.visible) return;
        tmpBox.setFromObject(g);
        const block = tmpBox.distanceToPoint(camera.position) < 1.2 || ray.some(h => { let o = h.object; while(o && o !== g) o = o.parent; return o === g; });
        if(block){ g.visible = false; hid.push({g}); } });
    }
    renderer.render(scene, camera);
    if(frameHook) try{ frameHook(renderer.domElement, {text: subEl.textContent, boxed, popAge: performance.now() / 1000 - popAt, cur}); }catch(e){ console.warn("frameHook", e); }
    hid.forEach(a => a.g.visible = true);
  }

  // ---------- script -> storyboard (stand-in for the AI step) ----------
  const P = {
    road:  () => ({setup:'road', min:4.6, cam:{from:[0,3.4,16],to:[0,3.8,-4],look:[0,3,-32]}, act:[{who:'villagers',do:'walkPlaza'}]}),
    plaza: () => ({setup:'plaza', min:3, cam:{from:[0,6,-13],to:[0,5,-16.5],look:[0,2,-29]}, act:[]}),
    bow:   () => ({setup:'plaza', min:3.4, cam:{from:[9,4.5,-15],to:[6.5,3.4,-19],look:[0,2.2,-28]}, act:[{who:'villagers',do:'bow'}]}),
    mayor: () => ({setup:'plaza', min:3, cam:{from:[2.6,3.1,-23.6],to:[1.8,2.9,-25.4],look:[0,2.4,-30.5]}, act:[{who:'mayor',do:'jump'}]}),
    party: () => ({setup:'plaza', min:3.8, cam:{from:[0,11,-10],to:[0,9,-14],look:[0,1.5,-27]}, act:[{who:'villagers',do:'shirt'},{who:'villagers',do:'jump'},{who:'mayor',do:'jump'}], fx:['confetti']}),
    heroWide:  () => ({setup:'plaza', min:2.4, cam:{from:[8.6,2.4,-4.5],to:[8.9,2.3,-5.5],look:[11,1.6,-12]}, act:[{who:'hero',do:'dribble'}]}),
    heroClose: () => ({setup:'plaza', min:3, cam:{from:[9.1,2.7,-6.4],to:[9.6,2.6,-7.6],look:[11,2.1,-12]}, act:[{who:'hero',do:'dribble'}]}),
    heroFace:  () => ({setup:'plaza', min:3, cam:{from:[10.1,2.7,-8.9],to:[10.3,2.65,-9.5],look:[11,2.5,-12]}, act:[{who:'hero',do:'stare'}]})
  };
  function scriptToShots(text){
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 20);
    let heroOn = false, heroTurn = 0, sinkTurn = 0; const sinkOrder = ['v2','v5','v0','v4'];
    return lines.map((say, i) => {
      let s;
      if(i === 0) s = P.road();
      else if(/나만|빼고|혼자|except|but me/i.test(say)){ s = heroOn ? P.heroFace() : P.heroWide(); heroOn = true; }
      else if(/huss|헉|하아|숨/i.test(say)){ s = P.heroClose(); heroOn = true; }
      else if(heroOn){ s = (heroTurn++ % 2) ? P.heroClose() : P.heroFace(); }
      else if(/추방|쫓겨|내쫓|쫓아|퇴출|강퇴|날려|날아|kicked|banish|launch|fly|flies|flew/i.test(say)){ const w = sinkOrder[sinkTurn++ % sinkOrder.length]; const v = plazaSpots[+w.slice(1)]; s = P.plaza(); s.cam = {from:[v.x - 4.2, 2.2, v.z + 7.5], to:[v.x - 3.4, 2.8, v.z + 6.2], look:[v.x, 3.6, v.z - 1]}; s.act = [{who:w, do:'launch'},{who:'mayor', do:'jump'}]; s.fx = ['shake']; s.min = 3.6; }
      else if(/도망|튀|달아나|탈출|run away|runs away|escape|flee/i.test(say)){ const w = sinkOrder[sinkTurn++ % sinkOrder.length]; s = P.plaza(); s.cam = {from:[7,3,-17],to:[6.5,3,-11],look:[0,1.6,-14]}; s.act = [{who:w, do:'run'}]; s.min = 3.4; }
      else if(/기절|쓰러|졸도|충격|놀라|faint|collapse|shock/i.test(say)){ const w = sinkOrder[sinkTurn++ % sinkOrder.length]; const v = plazaSpots[+w.slice(1)]; s = P.plaza(); s.cam = {from:[v.x - 3.2, 2.4, v.z + 5.5], to:[v.x - 2.4, 2, v.z + 4], look:[v.x, 0.8, v.z]}; s.act = [{who:w, do:'faint'}]; s.fx = ['shake']; }
      else if(/두더지|끌고|땅속|사라|잡아|mole|underground|drag|vanish/i.test(say)){ s = P.bow(); s.cam = {from:[-6.5,2.6,-17],to:[-5.4,2.2,-19],look:[-3,1.2,-23]}; const w = sinkOrder[sinkTurn++ % sinkOrder.length]; const v = plazaSpots[+w.slice(1)]; s.cam = {from:[v.x - 3.5, 2.6, v.z + 6], to:[v.x - 2.4, 2.2, v.z + 4], look:[v.x, 1.2, v.z]}; s.act = [{who:w, do:'sink'}]; s.fx = ['shake']; }
      else if(/티셔츠|축제|파티|어린이날|다 같이|다같이|모여|생일|party|festival|birthday|together|t-shirt|tee/i.test(say)) s = P.party();
      else if(/인사|절|경례|모두|주민|greet|bow|salute|everyone|villager/i.test(say)) s = P.bow();
      else if(/이장|mayor/i.test(say)) s = P.mayor();
      else s = P.plaza();
      s.say = say; return s;
    });
  }
  // ---------- prop library (multi-part, blocky) ----------
  const cyl = (r, h, c, x, y, z, parent, seg) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg || 20), M(c)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const glow = (m, c) => { m.material.emissive = lin(c); m.material.emissiveIntensity = 0.8; return m; };
  function textBoard(text, bg, fg){
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256; const c = cv.getContext('2d');
    c.fillStyle = bg || '#ffffff'; c.fillRect(0,0,1024,256); c.fillStyle = fg || '#ff3d71';
    let fs = 120; c.font = fs + 'px "Black Han Sans", "Noto Sans KR", sans-serif';
    while(c.measureText(text).width > 960 && fs > 40){ fs -= 8; c.font = fs + 'px "Black Han Sans", "Noto Sans KR", sans-serif'; }
    c.textAlign = 'center'; c.fillText(text, 512, 128 + fs*0.35);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return toon({map:t, roughness:0.6});
  }
  const LIB = {
    heart(g){ const px = ['01010','11111','11111','01110','00100']; px.forEach((row, y) => [...row].forEach((v, x) => { if(v === '1') box(0.5, 0.5, 0.5, '#ff3d71', (x - 2)*0.5, 2.6 - y*0.5, 0, g); })); },
    balloon(g){ const b = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), M('#ff3d71')); b.scale.y = 1.15; b.position.y = 3.6; b.castShadow = true; g.add(b); box(0.04, 2.8, 0.04, '#ffffff', 0, 1.6, 0, g); },
    cake(g){ cyl(1.4, 0.9, '#f7d6e0', 0, 0.45, 0, g); cyl(1.45, 0.15, '#ffffff', 0, 0.95, 0, g); cyl(1, 0.8, '#ff9ec0', 0, 1.4, 0, g); for(let i = 0; i < 5; i++){ const a = i/5*Math.PI*2; box(0.1, 0.5, 0.1, '#7ec8ff', Math.cos(a)*0.6, 2.05, Math.sin(a)*0.6, g); glow(box(0.12, 0.16, 0.12, '#ffd23f', Math.cos(a)*0.6, 2.38, Math.sin(a)*0.6, g), '#ffb000'); } },
    gift(g){ box(1.4, 1.2, 1.4, '#d83a56', 0, 0.6, 0, g); box(1.45, 1.22, 0.25, '#ffd23f', 0, 0.6, 0, g); box(0.25, 1.22, 1.45, '#ffd23f', 0, 0.6, 0, g); box(0.5, 0.3, 0.3, '#ffd23f', -0.25, 1.35, 0, g); box(0.5, 0.3, 0.3, '#ffd23f', 0.25, 1.35, 0, g); },
    plate(g){ cyl(0.9, 0.1, '#ffffff', 0, 0.05, 0, g); },
    tomatoegg(g){ LIB.plate(g); for(let i = 0; i < 9; i++){ const a = i*2.4, r = 0.25 + (i%3)*0.18; box(0.28, 0.2, 0.28, i % 2 ? '#e63b2e' : '#ffd23f', Math.cos(a)*r, 0.2, Math.sin(a)*r, g); } },
    bokchoy(g){ LIB.plate(g); for(let i = 0; i < 6; i++){ const a = i/6*Math.PI*2; const l = box(0.25, 0.14, 0.6, '#3fa34d', Math.cos(a)*0.35, 0.18, Math.sin(a)*0.35, g); l.rotation.y = -a; box(0.12, 0.16, 0.3, '#d8f3c4', Math.cos(a)*0.15, 0.2, Math.sin(a)*0.15, g); } },
    rice(g){ cyl(0.55, 0.5, '#ffffff', 0, 0.25, 0, g); const top = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI*2, 0, Math.PI/2), M('#fbfbf5')); top.position.y = 0.5; g.add(top); },
    wok(g){ cyl(0.9, 0.35, '#2b2b2f', 0, 0.18, 0, g); box(1.2, 0.12, 0.16, '#6b4a33', 1.4, 0.3, 0, g); },
    dishes(g){ for(let i = 0; i < 6; i++) cyl(0.8, 0.1, i % 2 ? '#ffffff' : '#e8f1fb', 0, 0.06 + i*0.13, 0, g); for(let i = 0; i < 5; i++){ const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), M('#ffffff')); b.position.set(Math.cos(i*1.3)*0.5, 0.95 + (i%2)*0.15, Math.sin(i*1.3)*0.5); g.add(b); } },
    laptop(g){ box(1.5, 0.08, 1.0, '#2b2f36', 0, 0.04, 0, g); box(1.3, 0.02, 0.6, '#3d434d', 0, 0.09, -0.1, g); const s2 = new THREE.Group(); s2.position.set(0, 0.08, 0.5); s2.rotation.x = 0.28; box(1.5, 1.0, 0.07, '#2b2f36', 0, 0.5, 0, s2); glow(box(1.36, 0.86, 0.02, '#4fb3ff', 0, 0.5, -0.045, s2), '#2f8fff'); box(0.22, 0.22, 0.02, '#e9edf2', 0, 0.55, 0.045, s2); g.add(s2); },
    phone(g){ box(0.5, 0.9, 0.08, '#111', 0, 0.45, 0, g); glow(box(0.42, 0.75, 0.02, '#4fb3ff', 0, 0.47, 0.05, g), '#2f8fff'); },
    chefhat(g){ cyl(0.55, 0.5, '#ffffff', 0, 0.25, 0, g); const t = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 10), M('#ffffff')); t.position.y = 0.75; t.scale.y = 0.7; g.add(t); },
    table(g){ box(3.2, 0.25, 2, '#a8744f', 0, 1.6, 0, g); for(const [x,z] of [[-1.4,-0.8],[1.4,-0.8],[-1.4,0.8],[1.4,0.8]]) box(0.2, 1.5, 0.2, '#8a5c3c', x, 0.75, z, g); },
    ball(g){ const b = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), M('#ff7a2b')); b.position.y = 0.32; b.castShadow = true; g.add(b); },
    trophy(g){ cyl(0.5, 0.2, '#8a6a52', 0, 0.1, 0, g); cyl(0.15, 0.6, '#f2b705', 0, 0.5, 0, g); cyl(0.45, 0.6, '#f2b705', 0, 1.1, 0, g); },
    cloud(g){ for(const [x,y,s2] of [[-0.6,0,0.7],[0.2,0.15,0.85],[0.9,0,0.6]]){ const b = new THREE.Mesh(new THREE.SphereGeometry(s2, 12, 10), M('#5b6270')); b.position.set(x, y, 0); g.add(b); } for(let i = 0; i < 4; i++) box(0.06, 0.4, 0.06, '#4fb3ff', -0.8 + i*0.5, -0.9 - (i%2)*0.3, 0, g); },
    sparkle(g){ for(let i = 0; i < 6; i++){ const a = i/6*Math.PI*2; glow(box(0.18, 0.18, 0.18, '#ffd23f', Math.cos(a)*1.1, Math.sin(a)*1.1 + 1.5, 0, g), '#ffd23f'); } }
  };

  // ---------- AI director: Claude writes each shot's code ----------
  let shakeUntil = -1, curGone = null;
  const props = [], bubbles = [];
  function bubble(a, text){
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
    const c = cv.getContext('2d');
    c.fillStyle = '#fff'; c.strokeStyle = '#111'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(30,8); c.arcTo(504,8,504,100,24); c.arcTo(504,100,8,100,24); c.arcTo(8,100,8,8,24); c.arcTo(8,8,504,8,24); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#111'; c.font = '700 46px "Noto Sans KR", sans-serif'; c.textAlign = 'center'; c.fillText(String(text).slice(0, 14), 256, 70);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:t, depthTest:false}));
    sp.scale.set(4.4, 1.1, 1); sp.position.y = 7.6; a.g.add(sp); bubbles.push({s:sp, a});
  }
  function makeProp(blocks, x, z, k, y){
    const g = new THREE.Group();
    if(typeof blocks === 'string' && LIB[blocks]) LIB[blocks](g);
    (Array.isArray(blocks) ? blocks : []).slice(0, 40).forEach(b => {
      const sz = (Array.isArray(b.s) ? b.s : [1,1,1]).map(v => Math.max(0.05, Math.min(12, +v || 1)));
      const ps = (Array.isArray(b.p) ? b.p : [0,0,0]).map(v => Math.max(-20, Math.min(20, +v || 0)));
      const col = /^#[0-9a-f]{3,6}$/i.test(String(b.c || '')) ? b.c : '#cccccc';
      box(sz[0], sz[1], sz[2], col, ps[0], ps[1], ps[2], g);
    });
    g.position.set(+x || 0, +y || 0, +z || 0); g.scale.setScalar(Math.max(0.2, Math.min(5, +k || 1)));
    scene.add(g); props.push(g); restOnTop(g); settleProp(g);
    const P2 = {
      moveTo(nx, ny, nz){ g.userData.to = new THREE.Vector3(+nx || 0, +ny || 0, +nz || 0); return P2; },
      spin(v){ g.userData.spin = +v || 2; return P2; },
      setPos(nx, ny, nz){ g.position.set(+nx || 0, +ny || 0, +nz || 0); return P2; },
      remove(){ scene.remove(g); return P2; },
      float(){ g.userData.float = g.position.y; return P2; },
      _g: g
    };
    return P2;
  }
  function makeSign(text, x, z, bg, fg, y){
    const g = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(6, 1.5, 0.2), [M('#333'), M('#333'), M('#333'), M('#333'), textBoard(String(text).slice(0, 24), bg, fg), M('#333')]);
    board.position.y = 3.4; board.castShadow = true; g.add(board);
    box(0.2, 3, 0.2, '#555b66', -2.6, 1.5, 0, g); box(0.2, 3, 0.2, '#555b66', 2.6, 1.5, 0, g);
    g.position.set(+x || 0, +y || 0, +z || 0); scene.add(g); props.push(g); settleProp(g);
    const h = { face(fx, fz){ g.rotation.y = Math.atan2((+fx || 0) - g.position.x, (+fz || 0) - g.position.z); return h; }, remove(){ scene.remove(g); return h; } };
    return h;
  }
  function wrapActor(a, id){
    const mark = () => { if(id[0] === 'v' && curGone) curGone.add(id); };
    const v3 = (x, z) => new THREE.Vector3(+x || 0, 0, +z || 0);
    const w = {
      get x(){ return a.g.position.x; }, get z(){ return a.g.position.z; },
      walkTo(x, z){ setMode(a, 'walk', v3(x, z)); return w; },
      runTo(x, z){ setMode(a, 'run', v3(x, z)); return w; },
      runAway(){ mark(); setMode(a, 'run', v3(a.g.position.x * 0.3, 30)); a.t = -0.4; return w; },
      jump(){ setMode(a, 'jump'); return w; }, bow(){ setMode(a, 'bow'); return w; },
      dance(){ setMode(a, 'dance'); return w; }, spin(){ setMode(a, 'spin'); return w; },
      faint(){ setMode(a, 'faint'); setFace(a, 'shock'); return w; }, stare(){ setMode(a, 'stare'); return w; },
      dribble(){ setMode(a, 'dribble'); return w; },
      eat(){ setMode(a, 'eat'); setFace(a, 'happy'); return w; }, cook(){ setMode(a, 'cook'); return w; },
      wash(){ setMode(a, 'wash'); return w; }, type(){ setMode(a, 'wash'); return w; }, phone(){ setMode(a, 'phone'); attach(a, 'phone'); return w; },
      cheer(){ setMode(a, 'cheer'); setFace(a, 'happy'); return w; }, clap(){ setMode(a, 'clap'); return w; },
      shoot(){ setMode(a, 'shoot'); return w; }, wave(){ setMode(a, 'wave'); return w; },
      sulk(){ a.faced = true; setMode(a, 'sulk'); setFace(a, 'sad'); attach(a, 'cloud', 'head'); a.g.rotation.y += Math.PI; return w; },
      hold(name){ attach(a, name); return w; },
      expr(kind){ setFace(a, String(kind)); return w; },
      emote(kind, n){ emote(a, String(kind), +n || 0); return w; },
      name(text){ setTag(a, text); return w; },
      sink(){ mark(); setMode(a, 'sink'); hole.position.set(a.g.position.x, 0.03, a.g.position.z); hole.scale.setScalar(0.01); hole.visible = true; mole.position.set(a.g.position.x + 0.9, -1.2, a.g.position.z + 0.6); mole.visible = true; return w; },
      launch(){ mark(); setMode(a, 'launch'); setFace(a, 'shock'); return w; },
      hide(){ mark(); a.g.visible = false; return w; },
      point(o){ setMode(a, 'point'); if(o && typeof o.x === 'number'){ a.faced = true; faceTo(a, v3(o.x, o.z)); } return w; },
      face(x, z){ a.faced = true; faceTo(a, v3(x, z)); return w; },
      at(place, n){ const st = STATIONS[place]; const seat = place === 'table' ? TABLE_SEATS[Math.abs(+n || 0) % TABLE_SEATS.length] : null; if(st){ a.g.position.set(st.x, 0, st.z); a.g.rotation.y = 0; } else if(seat){ a.g.position.set(seat[0], 0, seat[1]); a.g.rotation.y = 0; } return w; },
      say(text){ if(textOk.say) bubble(a, text); return w; },
      shirt(c){ if(/^#[0-9a-f]{3,6}$/i.test(String(c))) a.shirt.color.copy(lin(c)); return w; },
      size(k){ a.g.scale.setScalar(0.55 * Math.max(0.3, Math.min(4, +k || 1))); return w; },
      setPos(x, y, z){ a.g.position.set(+x || 0, +y || 0, +z || 0); return w; },
      turn(r){ a.faced = true; a.g.rotation.y = +r || 0; return w; }
    };
    return w;
  }
  function attach(a, name, where){
    if(!LIB[name]) return;
    const g = new THREE.Group(); LIB[name](g);
    if(where === 'head'){ g.position.set(0, 9, 0); g.scale.setScalar(1.3); a.g.add(g); }
    else { g.position.set(0, -2.1, 0.2); g.scale.setScalar(name === 'phone' ? 1.4 : 0.9); a.armR.add(g); }
    a.extras.push(g);
  }
  function makeApi(){
    const vs = villagers.map((v, i) => wrapActor(v, 'v' + i));
    return Object.freeze({
      mayor: wrapActor(mayor, 'mayor'), hero: wrapActor(hero, 'hero'), villagers: vs,
      walkPlaza(){ villagers.forEach((v, i) => setMode(v, 'walk', plazaSpots[i])); },
      prop: makeProp,
      fx(name, x, z, n){ if(name === 'confetti') startConfetti(); else if(name === 'shake') shakeUntil = shotT + 1.3; else if(name === 'punch') punchUntil = shotT + 0.5; else burst(String(name), +x || 0, 3, +z || 0, +n || 10); },
      board: setBoard,
      sign: (...args) => textOk.sign ? makeSign(...args) : noSign(),
      shops(state){ setShops(state === 'closed'); },
      spots: Object.freeze({plaza:{x:0,z:-27}, mayor:{x:0,z:-30.5}, court:{x:11,z:-12}, stove:{x:STATIONS.stove.x,z:STATIONS.stove.z}, sink:{x:STATIONS.sink.x,z:STATIONS.sink.z}, table:{x:KX - 1,z:TZ - 2}, kitchen:{x:-34,z:-9}, shops:{x:6.2,z:3.2}, road:{x:0,z:4}}),
      rand: (lo, hi) => lo + Math.random() * (hi - lo)
    });
  }
  const BANNED = /\b(fetch|XMLHttpRequest|WebSocket|document|window|globalThis|eval|Function|import|localStorage|sessionStorage|indexedDB|navigator|location|parent|top|self|postMessage|setTimeout|setInterval|while|constructor|__proto__|prototype)\b|for\s*\(\s*;/;
  // AI code may only add speech bubbles / signs when the line itself calls for them
  const FB_FX = ['jump', 'cheer', 'dance', 'spin', 'clap', 'wave', 'bow', 'shirt'];
  const SPEECH_RE = /["“”「」『』‘]|(^|[^A-Za-z])'|'([^A-Za-z]|$)|라고|이라고|하라\s*함|하래|하재|말함|말했|외침|외쳐|소리쳐|소리침|물어봄|묻는|\bsays?\b|\bsaid\b|\byell|\bshout|\basks?\b|\btells?\b|calls? out/i;
  const SIGN_RE = /표지판|현수막|간판|팻말|휴무|닫음|닫았|문을 닫|써\s*붙|적혀|적힌|문구|배너|포스터|공지|\bsigns?\b|banner|poster|notice|closed|written/i;
  function textAllowed(say){ const t = String(say || ''); return {say: SPEECH_RE.test(t), sign: SIGN_RE.test(t)}; }
  let textOk = {say: true, sign: true};
  const noSign = () => { const h = { face(){ return h; }, remove(){ return h; } }; return h; };
  function runShotCode(sh){
    sh.err = '';
    if(typeof sh.code !== 'string' || sh.code.length > 3000 || BANNED.test(sh.code)){ sh.err = 'blocked'; return false; }
    curGone = new Set();
    [mayor, hero, ...villagers].forEach(a => { a.faced = false; a.atStation = false; });
    if(sh.seed == null) sh.seed = newSeed();
    try{
      const fn = new Function('api', '"use strict";\n' + sh.code);
      const r = withRandom(mulberry32(sh.seed), () => fn(makeApi()));
      // 매 프레임 난수도 (seed, 프레임 번호)로 고정: 같은 t면 같은 화면
      if(typeof r === 'function') sh._update = (t, dt) => withRandom(mulberry32((sh.seed ^ Math.imul(Math.round(t * 30) + 1, 2654435761)) >>> 0), () => r(t, dt));
      sh.gone = [...curGone]; curGone = null; return true;
    }catch(e){ sh.err = String((e && e.message) || e); curGone = null; return false; }
  }
  function posOf(target, at){
    if(Array.isArray(at) && at.length >= 2) return new THREE.Vector3(Math.max(-45, Math.min(45, +at[0] || 0)), 0, Math.max(-45, Math.min(30, +at[1] || 0)));
    if(target === 'hero') return new THREE.Vector3(11, 0, -12);
    const m = /^v(\d)$/.exec(String(target || ''));
    if(m && plazaSpots[+m[1]]) return plazaSpots[+m[1]];
    return new THREE.Vector3(0, 0, -30.5);
  }
  function camFrom(preset, target, at){
    const p = posOf(target, at);
    switch(preset){
      case 'kitchen': return {from:[-26.5, 8.5, 4], to:[-27.5, 7.4, 1], look:[-33.5, 1.6, -11]};
      case 'stove': case 'sink': { const st = STATIONS[preset]; return {from:[st.x - 2, 5.6, st.z + 8.2], to:[st.x - 1.3, 5.0, st.z + 6.4], look:[st.x, 1.9, st.z + 0.9]}; }
      case 'table': return {from:[KX - 3, 4.6, TZ + 7.5], to:[KX - 2.2, 4.1, TZ + 5.8], look:[KX - 1, 1.8, TZ - 0.6]};
      case 'shops': return {from:[-1.6, 3.3, 7.0], to:[-0.6, 3.0, 6.4], look:[9.3, 2.5, 5.6]};
      case 'court': return {from:[5.5, 4, -3], to:[6.5, 3.6, -5.5], look:[12, 2.2, -14]};
      case 'side': return {from:[p.x + 7, 2.8, p.z + 1.5], to:[p.x + 6, 2.6, p.z - 1.5], look:[p.x, 1.8, p.z]};
      case 'wide': return P.road().cam;
      case 'high': return P.party().cam;
      case 'close': return {from:[p.x - 4.6, 3.4, p.z + 8.2], to:[p.x - 3.6, 3, p.z + 6.8], look:[p.x, 2.1, p.z]};
      case 'sky': return {from:[p.x - 4.2, 2.2, p.z + 7.5], to:[p.x - 3.4, 2.8, p.z + 6.2], look:[p.x, 3.6, p.z - 1]};
      case 'hero': return P.heroWide().cam;
      case 'heroClose': return P.heroClose().cam;
      case 'heroFace': return P.heroFace().cam;
      default: return P.plaza().cam;
    }
  }
  function shotFromAi(r, say, fb, old){
    const c = r.cam || {};
    const s2 = {say, seed: newSeed(), setup: c.preset === 'wide' ? 'road' : (r.cam ? 'plaza' : fb.setup), min: Math.max(3.6, fb.min || 3), cam: r.cam ? camFrom(c.preset, c.target, c.at) : fb.cam, camSpec: r.cam ? {preset: c.preset, target: c.target, at: c.at} : null, read: typeof r.read === 'string' ? r.read.slice(0, 200) : '', code: typeof r.code === 'string' ? r.code : '', act: [], fb: {act: fb.act, fx: fb.fx}};
    if(old) ['spoken', 'spokenEdited', 'voice', 'voiceKey'].forEach(k => { s2[k] = old[k]; });
    return s2;
  }

  // ---------- public API ----------
  // "이장님은 천러임" / "the mayor is Chenle" → the name goes on the mayor's shirt
  function mayorNameOf(list){
    for(const s of list){
      const t = String(s.say || '');
      const m = /이장(?:님)?(?:은|는|이)?\s*(?:사실\s*|바로\s*)?([가-힣A-Za-z0-9]{1,8}?)(?:임|이야|야|이다|입니다|이에요|예요|래)(?=$|[\s.!?,~…])/.exec(t)
        || /\bmayor (?:is|was) ([A-Z][A-Za-z0-9-]{0,11})\b/.exec(t);
      if(m) return m[1];
    }
    return '';
  }
  function setShots(next, from){
    shots = next.map(s => { if(s.seed == null) s.seed = newSeed(); return s; })
    mayorLabel = mayorNameOf(shots) || T.mayorLabel; mayor.baseLabel = mayorLabel;
    barsEl.innerHTML = shots.map(() => '<i><b></b></i>').join('')
    playing = true; startShot(from || 0)
  }
  const api = {
    setShots,
    replaceShot(i, shot){ if(!shots[i]) return; if(shot.seed == null) shot.seed = newSeed(); shots[i] = shot; if(i === cur) startShot(cur) },
    get shots(){ return shots },
    get current(){ return cur },
    get playing(){ return playing },
    play(i){ if(locked) return; playing = true; startShot(i == null ? cur : i) },
    pause(){ if(locked) return; playing = false; stopVoice() },
    loop(i){ if(locked) return; loopShot = i == null ? -1 : i },
    // while recording: clicks elsewhere (play a scene, loop, sound, restyle) must not jump or replay scenes
    lock(on){ locked = !!on },
    setBoxed(on){ boxed = !!on; chunkIdx = -1; subEl.classList.toggle('boxed', boxed) },
    setSound(on){ if(locked) return; sound = !!on; if(sound) startShot(cur); else { stopVoice(); waitVoice = false } },
    setBoard(top, big){ baseBoard = [top || T.boardTop, big || T.boardBig]; setBoard(baseBoard[0], baseBoard[1]) },
    durationOf: durOf,
    // photo on the mayor's billboard (an <img> or canvas), or null for the drawn face
    setBoardPhoto(img){ boardPhoto = img || null; drawBoard(); },
    // the mayor's look (colors, hair, hat, outfit), or null for the default; replays the current scene
    setMayorStyle(st){ setMayorStyle(st); if(shots.length && !locked) startShot(cur); },
    // recording: called right after each rendered frame with the WebGL canvas and the caption state
    setFrameHook(fn){ frameHook = fn || null },
    // fetch every scene's voice up front (export waits for this so playback never stalls)
    prepareVoices(){
      if(!voiceNS) return Promise.resolve();
      return Promise.all(shots.map(s => { if(voiceOf(s)) return null; const key = spokenOf(s), p = getVoice(s); return p ? p.then(v => { s.voice = v; s.voiceKey = key; }, () => {}) : null; }));
    },
    totalDuration(){ return shots.reduce((a, s) => a + durOf(s), 0) },
    scriptToShots,
    shotFromAi,
    camFrom,
    dispose(){ disposed = true; cancelAnimationFrame(raf); stopVoice(); ro.disconnect(); renderer.dispose(); renderer.domElement.remove() }
  }
  frame()
  return api
}


// ---------- text helpers (also used outside the engine) ----------
const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
function sino(n){
  n = Math.floor(+n || 0); if(n === 0) return '영';
  const four = x => { let o = ''; [...String(x).padStart(4, '0')].forEach((c, i) => { const v = +c, p = 3 - i; if(v) o += (v === 1 && p > 0 ? '' : SINO[v]) + ['', '십', '백', '천'][p]; }); return o; };
  let out = '', k = 0;
  while(n > 0 && k < 4){ const part = n % 10000; if(part) out = (part === 1 && k === 1 ? '' : four(part)) + ['', '만', '억', '조'][k] + out; n = Math.floor(n / 10000); k++; }
  return out;
}
function native(n){ if(n === 20) return '스무'; return ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'][Math.floor(n / 10)] + ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'][n % 10]; }
function koSpoken(text){
  let t = String(text || '').replace(/…/g, ', ');
  if(!/[가-힣]/.test(t)) return t;
  t = t.replace(/(\d),(?=\d{3})/g, '$1');
  t = t.replace(/(\d+)\s*월/g, (m, n) => (+n === 6 ? '유' : +n === 10 ? '시' : sino(n)) + '월');
  t = t.replace(/(\d+)\s*(개|명|살|시(?!간)|마리|번|잔|그릇|권|켤레|벌|송이|군데|가지)/g, (m, n, c) => (+n > 0 && +n < 100 ? native(+n) : sino(n)) + ' ' + c);
  t = t.replace(/(\d+)\.(\d+)/g, (m, a, b) => sino(a) + '점' + [...b].map(c => c === '0' ? '영' : SINO[+c]).join(''));
  t = t.replace(/\d+/g, m => sino(m)).replace(/%/g, ' 퍼센트');
  return t;
}
export { koSpoken }
