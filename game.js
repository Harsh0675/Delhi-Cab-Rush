/* DILLI CAB WALA — a 3D Delhi taxi driving game (Three.js r149) */
(function () {
'use strict';

// ───────────────────────── helpers ─────────────────────────
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function angDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry32(20241221);
const rr = (a, b) => a + rnd() * (b - a);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const mpick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ───────────────────────── world constants ─────────────────────────
const P = 110;            // road pitch
const R = 16;             // road width
const BS = P - R;         // block size (94)
const HB = BS / 2;        // 47
const roadC = (k) => (k - 4.5) * P;     // k = 0..9  road centre lines
const WORLD = 4.5 * P + R / 2 + 4;      // play-area half extent
const LANE = 3.8;

// ───────────────────────── renderer / scene ─────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
document.body.insertBefore(renderer.domElement, document.body.firstChild);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xaaaaaa, 70, 620);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.12, 1500);
scene.add(camera);

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

// ───────────────────────── time of day ─────────────────────────
const TIME_SCALE = 0.04;       // game hours per real second (24h = 10 min)
let tod = 7.0, dayNum = 1;
const SKY = [
  [0, '#04060f', '#0a0f1e'], [4.5, '#0a1030', '#1a2040'], [5.7, '#2b3a6e', '#c0705a'],
  [6.6, '#4a80c8', '#ffb882'], [8.5, '#4a8fe0', '#c8dff2'], [12, '#3a82e0', '#b8dcf5'],
  [16, '#4580d0', '#d6e0e8'], [17.8, '#4068b0', '#f4b878'], [18.8, '#2a3470', '#e8703e'],
  [19.6, '#101840', '#3a2a48'], [21, '#060a1a', '#0c1224'], [24, '#04060f', '#0a0f1e']
].map((k) => [k[0], new THREE.Color(k[1]), new THREE.Color(k[2])]);
const skyTop = new THREE.Color(), skyBot = new THREE.Color(), fogCol = new THREE.Color();
const HAZE = new THREE.Color('#b0a595');

// sky dome
const skyUniforms = { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } };
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(1000, 24, 16),
  new THREE.ShaderMaterial({
    uniforms: Object.assign(skyUniforms, { uSun: { value: new THREE.Vector3(0, 1, 0) }, uDay: { value: 1 }, uLow: { value: 0 }, uTime: { value: 0 } }), side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying float vY; varying vec3 vD; void main(){ vD = normalize(position); vY = vD.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; uniform vec3 uSun; uniform float uDay; uniform float uLow; uniform float uTime; varying float vY; varying vec3 vD; float ch(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); } float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(ch(i),ch(i+vec2(1.0,0.0)),f.x), mix(ch(i+vec2(0.0,1.0)),ch(i+vec2(1.0,1.0)),f.x), f.y); } float fbm(vec2 p){ float a = 0.5, v = 0.0; for(int i=0;i<5;i++){ v += a*cn(p); p = p*2.13 + 7.1; a *= 0.5; } return v; } void main(){ float t = pow(clamp(vY,0.0,1.0),0.55); vec3 c = mix(bottom, top, t); vec3 d = normalize(vD); float s = max(dot(d,uSun),0.0); vec3 warm = mix(vec3(1.0,0.93,0.78), vec3(1.0,0.5,0.18), uLow); c += warm * (pow(s,6.0)*(0.16+0.3*uLow) + pow(s,60.0)*0.35 + pow(s,600.0)*0.6) * uDay; float m = max(dot(d,-uSun),0.0); c += vec3(0.45,0.56,0.82) * (pow(m,20.0)*0.1 + pow(m,300.0)*0.28) * (1.0-uDay); if (d.y > 0.0) { vec2 q = d.xz / (d.y + 0.16) * 1.6 + vec2(uTime*0.006, uTime*0.002); float k = fbm(q + fbm(q*0.7)*0.9); float cov = smoothstep(0.5, 0.82, k) * smoothstep(0.0, 0.12, d.y); float lit = clamp((k - fbm(q + uSun.xz*0.14 + 0.45)) * 2.2 + 0.55, 0.0, 1.0); vec3 cc = mix(vec3(0.62,0.67,0.76), vec3(1.0,0.98,0.95), lit); cc = mix(cc, mix(vec3(0.55,0.3,0.34), vec3(1.0,0.66,0.38), lit), uLow); cc = mix(vec3(0.05,0.065,0.11) + vec3(0.1,0.12,0.18)*pow(m,8.0), cc, uDay); cc += warm * pow(s,24.0) * 0.45 * uDay * (1.0 - cov*0.5); c = mix(c, cc, cov*0.9); } gl_FragColor = vec4(c,1.0); }'
  }));
skyDome.frustumCulled = false; skyDome.renderOrder = -10;
scene.add(skyDome);

function glowTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(0.35, outer); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,250,225,1)', 'rgba(255,200,120,0.55)'), fog: false, depthWrite: false, transparent: true }));
sunSprite.scale.set(230, 230, 1); sunSprite.renderOrder = -9; scene.add(sunSprite);
const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(235,242,255,1)', 'rgba(150,175,230,0.35)'), fog: false, depthWrite: false, transparent: true }));
moonSprite.scale.set(150, 150, 1); moonSprite.renderOrder = -9; scene.add(moonSprite);
const discSprite = (draw, size) => { const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d')); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false, depthWrite: false, transparent: true, toneMapped: false })); sp.scale.set(size, size, 1); sp.renderOrder = -7; scene.add(sp); return sp; };
const sunDisc = discSprite((x) => { const g = x.createRadialGradient(128, 128, 70, 128, 128, 124); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#fff6cf'); g.addColorStop(1, 'rgba(255,220,130,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }, 62);
const moonDisc = discSprite((x) => { x.save(); x.beginPath(); x.arc(128, 128, 118, 0, 7); x.clip(); const g = x.createRadialGradient(100, 96, 10, 128, 128, 130); g.addColorStop(0, '#fbfcff'); g.addColorStop(1, '#b9c0cf'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); for (const [a, b, r, o] of [[88, 92, 30, .3], [150, 76, 18, .25], [164, 138, 36, .28], [104, 166, 22, .25], [70, 140, 12, .3], [134, 196, 14, .22], [190, 100, 10, .3], [120, 122, 9, .3]]) { x.fillStyle = 'rgba(110,118,140,' + o + ')'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); } for (let i = 0; i < 260; i++) { x.fillStyle = 'rgba(90,98,120,' + Math.random() * 0.2 + ')'; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, Math.random() * 3.5, 0, 7); x.fill(); } x.restore(); }, 52);
let starPts;
{
  const n = 700, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random(), v = Math.random() * 0.95 + 0.05, th = u * Math.PI * 2, r = Math.sqrt(1 - v * v);
    arr[i * 3] = Math.cos(th) * r * 950; arr[i * 3 + 1] = v * 950; arr[i * 3 + 2] = Math.sin(th) * r * 950;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  starPts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  starPts.frustumCulled = false; starPts.renderOrder = -9; scene.add(starPts);
}

const cloudTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 26; i++) { const px = 40 + Math.random() * 176, py = 40 + Math.random() * 50, r = 18 + Math.random() * 30; const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); } return new THREE.CanvasTexture(c); })();
const clouds = [];
for (let i = 0; i < 28; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: 0.8 })); const a = Math.random() * Math.PI * 2, r = 250 + Math.random() * 600; sp.userData = { a, r, h: 160 + Math.random() * 120, sp: 0.002 + Math.random() * 0.004 }; sp.scale.set(300 + Math.random() * 300, 120 + Math.random() * 80, 1); sp.renderOrder = -8; sp.visible = false; scene.add(sp); clouds.push(sp); }
// lights
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x6b5d4a, 0.7); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 1); sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
{ const sc = sun.shadow.camera; sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 1; sc.far = 500; }
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.35;
scene.add(sun); scene.add(sun.target);

// shared "night" uniform + night-reactive materials
const uNight = { value: 0 };
const lampHeadMat = new THREE.MeshBasicMaterial({ color: 0x777766 });
const lampPoolMat = new THREE.MeshBasicMaterial({ map: glowTexture('rgba(255,214,140,1)', 'rgba(255,190,100,0.45)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: true });
const nightEmissiveMats = [];   // {mat, color}

let night = 0, dayF = 1, sinAng = 1, envReady = false;
const sunDir = new THREE.Vector3();
function updateEnvironment() {
  const ang = (tod - 6) / 12 * Math.PI;
  sinAng = Math.sin(ang);
  sunDir.set(Math.cos(ang) * 0.85, Math.sin(ang) * 0.36, 0.45).normalize();   // kept low so it can be seen from the road
  night = 1 - smooth(-0.12, 0.2, sinAng); dayF = 1 - night;
  // sky colours
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i], b = SKY[i + 1];
    if (tod >= a[0] && tod <= b[0]) { const t = (tod - a[0]) / (b[0] - a[0]); skyTop.copy(a[1]).lerp(b[1], t); skyBot.copy(a[2]).lerp(b[2], t); break; }
  }
  fogCol.copy(skyBot).lerp(HAZE.clone().multiplyScalar(0.25 + 0.75 * dayF), 0.22 * dayF);
  skyUniforms.top.value.copy(skyTop); skyUniforms.bottom.value.copy(fogCol);
  scene.fog.color.copy(fogCol); renderer.setClearColor(fogCol);
  scene.fog.far = lerp(480, 640, dayF); scene.fog.near = lerp(45, 80, dayF);
  // light
  hemi.color.setRGB(lerp(0.12, 0.75, dayF), lerp(0.16, 0.85, dayF), lerp(0.3, 1.0, dayF));
  hemi.groundColor.setRGB(lerp(0.06, 0.42, dayF), lerp(0.06, 0.37, dayF), lerp(0.1, 0.29, dayF));
  hemi.intensity = lerp(0.5, 0.72, dayF);
  if (sinAng >= 0) {
    sun.color.setRGB(1, lerp(0.62, 0.96, smooth(0, 0.45, sinAng)), lerp(0.4, 0.88, smooth(0, 0.45, sinAng)));
    sun.intensity = 1.05 * smooth(0, 0.18, sinAng);
    sun.position.copy(sunDir).multiplyScalar(160);
  } else {
    sun.color.setRGB(0.55, 0.65, 1.0);
    sun.intensity = 0.34 * smooth(0, 0.2, -sinAng);
    sun.position.set(-sunDir.x, -sunDir.y, -sunDir.z).multiplyScalar(160);
  }
  uNight.value = night; renderer.toneMappingExposure = lerp(1.5, 1.12, dayF);
  lampHeadMat.color.setRGB(lerp(0.45, 1.0, night), lerp(0.45, 0.82, night), lerp(0.4, 0.5, night));
  lampPoolMat.opacity = night * 0.65;
  starPts.material.opacity = clamp((night - 0.35) * 1.5, 0, 0.95);
  sunSprite.material.opacity = sinAng > -0.08 ? 1 : 0; sunSprite.visible = sinAng > -0.1;
  moonSprite.visible = sinAng < 0.1; moonSprite.material.opacity = clamp(night * 1.2, 0, 1);
  for (const e of nightEmissiveMats) e.mat.emissiveIntensity = night * e.k;
  if (typeof envMats !== 'undefined' && envReady) for (const m of envMats) m.envMapIntensity = lerp(0.12, 1.0, dayF);
}
function fmtTime(h, withAmPm = true) {
  let hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  const ap = hh >= 12 ? 'PM' : 'AM'; let h12 = hh % 12; if (h12 === 0) h12 = 12;
  const s = String(h12).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  return withAmPm ? s + ' ' + ap : s;
}
function phaseName(h) {
  if (h < 5) return 'Late night'; if (h < 8) return 'Early morning'; if (h < 12) return 'Morning';
  if (h < 16) return 'Afternoon'; if (h < 19) return 'Evening'; if (h < 22) return 'Night'; return 'Late night';
}
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// ───────────────────────── textures & materials ─────────────────────────
function makeAsphalt(marks) {
  const W = marks ? 512 : 256, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#3a3a3e'; x.fillRect(0, 0, W, H);
  if (marks) { // wheel tracks (darker, polished) and dusty edges
    for (const yc of [64, 192]) { const g = x.createLinearGradient(0, yc - 34, 0, yc + 34); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(10,10,12,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, yc - 34, W, 68); }
    for (const e of [0, 1]) { const g = x.createLinearGradient(0, e ? H : 0, 0, e ? H - 36 : 36); g.addColorStop(0, 'rgba(150,135,105,0.45)'); g.addColorStop(1, 'rgba(150,135,105,0)'); x.fillStyle = g; x.fillRect(0, e ? H - 36 : 0, W, 36); }
  }
  for (let i = 0; i < 5000; i++) { const v = 35 + Math.random() * 55; x.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 4) + ',0.55)'; x.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5); }
  for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(' + (30 + Math.random() * 20) + ',' + (30 + Math.random() * 20) + ',' + (32 + Math.random() * 20) + ',0.5)'; x.fillRect(Math.random() * W, Math.random() * H, 30 + Math.random() * 60, 14 + Math.random() * 30); } // patches
  for (let i = 0; i < 10; i++) { x.strokeStyle = 'rgba(15,15,18,0.55)'; x.lineWidth = 1 + Math.random(); x.beginPath(); let px = Math.random() * W, py = Math.random() * H; x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += (Math.random() - 0.5) * 40; py += (Math.random() - 0.5) * 40; x.lineTo(px, py); } x.stroke(); } // cracks
  for (let i = 0; i < 4; i++) { const px = Math.random() * W, py = 20 + Math.random() * (H - 40); const g = x.createRadialGradient(px, py, 0, px, py, 14 + Math.random() * 14); g.addColorStop(0, 'rgba(8,8,10,0.55)'); g.addColorStop(1, 'rgba(8,8,10,0)'); x.fillStyle = g; x.fillRect(px - 30, py - 30, 60, 60); } // oil
  if (marks) {
    x.fillStyle = '#e9e6dc'; x.fillRect(0, 8, W, 4); x.fillRect(0, 244, W, 4);
    x.fillStyle = '#f2c230'; x.fillRect(0, 124, W, 3); x.fillRect(0, 130, W, 3);
    x.fillStyle = 'rgba(60,58,56,0.35)'; for (let i = 0; i < 40; i++) x.fillRect(Math.random() * W, 8 + Math.random() * 4, 6 + Math.random() * 20, 4); // worn edge line
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16;
  if (marks) t.repeat.set(BS / 16, 1);
  return t;
}
// height noise turned into a normal map, so chippings glint when the sun is low
function makeGrain(rx, ry) {
  const N = 256, h = new Float32Array(N * N); for (let i = 0; i < h.length; i++) h[i] = Math.random();
  for (let n = 0; n < 2600; n++) { const px = Math.random() * N | 0, py = Math.random() * N | 0, v = Math.random() * 1.4; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) h[((py + b) % N) * N + (px + a) % N] += v * (a === 1 && b === 1 ? 0.8 : 0.4); }
  const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), img = x.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let i = 0; i < N; i++) { const k = (y * N + i) * 4, dx = h[y * N + (i + 1) % N] - h[y * N + (i + N - 1) % N], dy = h[((y + 1) % N) * N + i] - h[((y + N - 1) % N) * N + i], l = Math.hypot(dx, dy, 1.6); img.data[k] = (-dx / l * 0.5 + 0.5) * 255; img.data[k + 1] = (dy / l * 0.5 + 0.5) * 255; img.data[k + 2] = (1.6 / l * 0.5 + 0.5) * 255; img.data[k + 3] = 255; }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t;
}
const tarmac = (map, grain) => new THREE.MeshStandardMaterial({ map, normalMap: grain, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.86, metalness: 0, color: 0xeee8de });
const roadMap = makeAsphalt(true);
// the colour map keeps its own tiling; the grain repeats every four metres
const roadGrain = makeGrain(1, 1); 
const roadMat = tarmac(roadMap, roadGrain);
const interMat = tarmac((() => { const t = makeAsphalt(false); t.repeat.set(2, 2); return t; })(), roadGrain);
const zebraMat = new THREE.MeshLambertMaterial({ color: 0xe8e4d8 });
const groundMat = new THREE.MeshLambertMaterial({ color: 0x8b7f63 }); addNoise(groundMat, 0.06, 0.3);
const slabMat = new THREE.MeshLambertMaterial({ color: 0xffffff }); addNoise(slabMat, 0.35, 0.22);
const laneMat = new THREE.MeshLambertMaterial({ color: 0x4a4a4e });
const unitBox = new THREE.BoxGeometry(1, 1, 1); unitBox.translate(0, 0.5, 0);
const softBox = (() => { const c = 0.045, h = 0.5; const sh = new THREE.Shape(); [[-h + c, -h], [h - c, -h], [h, -h + c], [h, h - c], [h - c, h], [-h + c, h], [-h, h - c], [-h, -h + c]].forEach((p, i) => (i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]))); return new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2); })();
function addNoise(mat, sc, amp) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 nw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          nw = instanceMatrix * nw;
        #endif
        vNW = (modelMatrix * nw).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vNW;
      float nh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(nh(i), nh(i + vec2(1.0, 0.0)), f.x), mix(nh(i + vec2(0.0, 1.0)), nh(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float n = vn(vNW.xz * ${sc.toFixed(3)}) * 0.5 + vn(vNW.xz * ${(sc * 4.3).toFixed(3)}) * 0.3 + vn(vNW.xz * ${(sc * 15.0).toFixed(3)}) * 0.2;
        diffuseColor.rgb *= ${(1 - amp).toFixed(3)} + ${(amp * 2).toFixed(3)} * n; }`);
  };
}

// building material with procedural windows that light up at night
const bldMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
bldMat.onBeforeCompile = (sh) => {
  sh.uniforms.uNight = uNight;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp4 = vec4(transformed,1.0); vec3 wn3 = objectNormal;
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4; wn3 = mat3(instanceMatrix) * wn3;
      #endif
      wp4 = modelMatrix * wp4; vWPos = wp4.xyz; vWN = normalize(mat3(modelMatrix) * wn3);`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vWPos; varying vec3 vWN; uniform float uNight;
      float hash21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float sideMask = step(abs(vWN.y), 0.5);
        float u = abs(vWN.x) > 0.5 ? vWPos.z : vWPos.x;
        float yy = vWPos.y;
        float seed = 0.0;
        #ifdef USE_COLOR
          seed = vColor.r * 37.0 + vColor.g * 91.0 + vColor.b * 53.0;
        #endif
        float g1 = hash21(floor(vec2(u, yy) * 3.0) + seed);
        float g2 = hash21(floor(vec2(u, yy) * 0.6) + seed * 1.7);
        diffuseColor.rgb *= 0.88 + 0.12 * g1 + 0.10 * g2;
        diffuseColor.rgb *= mix(1.0, 0.8 + 0.2 * smoothstep(0.0, 12.0, yy), sideMask);   // dirt near the ground
        vec2 cell = vec2(u / 3.3, yy / 3.5);
        vec2 id = floor(cell); vec2 f = fract(cell);
        float above = step(3.5, yy);
        float streak = step(0.62, hash21(vec2(id.x, seed)));
        diffuseColor.rgb *= 1.0 - sideMask * above * 0.22 * (1.0 - f.y) * streak;       // rain stains
        diffuseColor.rgb *= 1.0 - sideMask * above * step(f.y, 0.06) * 0.25;             // floor slab band
        float inner = step(0.22, f.x) * step(f.x, 0.78) * step(0.28, f.y) * step(f.y, 0.78);
        float outer = step(0.15, f.x) * step(f.x, 0.85) * step(0.22, f.y) * step(f.y, 0.85);
        float win = inner * above * sideMask;
        float frm = (outer - inner) * above * sideMask;
        float h = hash21(id + seed); float lit = step(0.52, h);
        vec3 wN = normalize(vec3(vWN.x, 0.0, vWN.z) + 1e-5);
        vec3 V = normalize(vWPos - cameraPosition);
        float along = abs(vWN.x) > 0.5 ? V.z : V.x;
        float into = max(-dot(V, wN), 0.04);
        vec3 ro = vec3((f.x - 0.22) / 0.56, (f.y - 0.28) / 0.50, 0.0);               // inside the window: 0..1
        vec3 rd = vec3(along / 1.85, V.y / 1.75, into / 1.6);
        rd = sign(rd) * max(abs(rd), vec3(1e-4));
        vec3 tw = (step(0.0, rd) - ro) / rd; tw.z = 1.0 / abs(rd.z);
        float th = min(min(tw.x, tw.y), tw.z);
        vec3 hp = ro + rd * th;
        float roomHue = hash21(id * 2.3 + seed);
        vec3 paint = 0.45 + 0.4 * vec3(roomHue, fract(roomHue * 3.7), fract(roomHue * 7.9));
        vec3 room = th == tw.z ? paint * (0.55 + 0.45 * step(0.45, max(abs(hp.x - 0.5) * 2.0, hp.y))) : th == tw.y ? (rd.y > 0.0 ? vec3(0.75) : vec3(0.32, 0.22, 0.16)) : paint * 0.7;
        room *= 1.0 - 0.45 * clamp(hp.z, 0.0, 1.0);
        float drape = step(0.6, hash21(id + seed * 5.0)) * step(0.7, ro.x);
        room = mix(room, paint.zxy * (0.75 + 0.25 * sin(ro.x * 60.0)), drape);
        float fres = 0.12 + 0.88 * pow(1.0 - into, 3.0);
        vec3 refl = mix(vec3(0.42, 0.46, 0.5), vec3(0.62, 0.76, 0.95), clamp(reflect(V, wN).y * 2.0 + 0.2, 0.0, 1.0));
        refl *= 0.85 + 0.3 * step(0.55, fract((u + yy * 0.8) * 0.11 + hash21(id) * 0.3));
        vec3 glass = mix(room * 0.42, refl * (1.0 - uNight * 0.85), clamp(fres + 0.18 * (1.0 - uNight), 0.0, 1.0));
        glass *= 1.0 - 0.45 * step(0.86, ro.y);                                       // shade under the lintel
        glass = mix(glass, vec3(0.1), step(abs(ro.x - 0.5), 0.015) + step(abs(ro.y - 0.68), 0.02));   // wooden frame bars
        
        diffuseColor.rgb *= 1.0 - sideMask * 0.1 * step(0.8, hash21(floor(vec2(u * 1.3, yy * 9.0)) + seed));   // plaster grain
        diffuseColor.rgb = mix(diffuseColor.rgb, glass, win * 0.85 * (1.0 - uNight * lit));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + 0.07, frm * 0.85);
        float ac = step(0.82, hash21(id * 1.37 + seed)) * step(0.5, f.x) * step(f.x, 0.74) * step(0.1, f.y) * step(f.y, 0.38) * above * sideMask;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.8, 0.78), ac);              // window AC units
        float curtain = hash21(id + seed * 3.1);
        vec3 warm = mix(vec3(1.0, 0.72, 0.36), vec3(0.75, 0.88, 1.0), step(0.78, curtain));
        totalEmissiveRadiance += warm * win * lit * uNight * (0.45 + 0.95 * room) * (0.8 + 0.3 * f.y);
        // ground floor: shops with shutters / lit fronts
        float gf = sideMask * (1.0 - above) * step(0.3, yy);
        float sc = floor(u / 5.0); float sf = fract(u / 5.0);
        vec3 shop = 0.35 + 0.65 * vec3(hash21(vec2(sc, seed)), hash21(vec2(sc, seed + 1.0)), hash21(vec2(sc, seed + 2.0)));
        float rib = 0.72 + 0.28 * step(0.5, fract(yy * 5.0));
        float openShop = step(0.42, hash21(vec2(sc, seed + 5.0)));
        float shopMask = gf * step(0.1, sf) * step(sf, 0.9) * step(yy, 3.2);
        vec3 closed = shop * rib * 0.75;
        vec3 opened = shop * mix(0.55, 1.0, step(1.2, yy));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(closed, opened, openShop), shopMask * 0.9);
        totalEmissiveRadiance += shop * shopMask * openShop * uNight * 1.15;
      }`);
};

function makeInstanced(geo, mat, items, cast, receive) {
  if (items.length > 24) {
    const cells = new Map(); for (const it of items) { const k = Math.floor(it.x / 160) + ':' + Math.floor(it.z / 160); (cells.get(k) || cells.set(k, []).get(k)).push(it); }
    if (cells.size > 1) {
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      let first = null;
      for (const list of cells.values()) {
        const g = new THREE.BufferGeometry(); for (const name in geo.attributes) g.setAttribute(name, geo.attributes[name]); g.setIndex(geo.index); g.groups = geo.groups;
        const box = new THREE.Box3(), v = new THREE.Vector3(); let reach = 0;
        for (const it of list) { box.expandByPoint(v.set(it.x, it.y || 0, it.z)); reach = Math.max(reach, (geo.boundingSphere.center.length() + geo.boundingSphere.radius) * Math.max(Math.abs(it.sx === undefined ? 1 : it.sx), Math.abs(it.sy === undefined ? 1 : it.sy), Math.abs(it.sz === undefined ? 1 : it.sz))); }
        g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += reach;
        const m = fillInstanced(g, mat, list, cast, receive); m.frustumCulled = true; first = first || m;
      }
      return first;
    }
  }
  return fillInstanced(geo, mat, items, cast, receive);
}
function fillInstanced(geo, mat, items, cast, receive) {
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const d = new THREE.Object3D(), c = new THREE.Color();
  items.forEach((it, i) => {
    d.position.set(it.x, it.y || 0, it.z); d.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
    d.scale.set(it.sx === undefined ? 1 : it.sx, it.sy === undefined ? 1 : it.sy, it.sz === undefined ? 1 : it.sz);
    d.updateMatrix(); m.setMatrixAt(i, d.matrix);
    if (it.color !== undefined) { c.set(it.color); m.setColorAt(i, c); }
  });
  m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.frustumCulled = false; m.castShadow = !!cast; m.receiveShadow = receive !== false;
  scene.add(m); return m;
}

// ───────────────────────── city generation ─────────────────────────
const rects = [];     // {x0,x1,z0,z1}
const circles = [];   // {x,z,r}
const addRect = (cx, cz, w, d) => rects.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 });

const VROADS = ['Outer Ring Road', 'Ring Road', 'Mathura Road', 'Janpath', 'Rajpath', 'Aurobindo Marg', 'Akbar Road', 'Lodhi Road', 'Mehrauli Road', 'GT Karnal Road'];
const HROADS = ['Pusa Road', 'Barakhamba Road', 'Vikas Marg', 'Tilak Marg', 'Sardar Patel Marg', 'Africa Avenue', 'Shanti Path', 'Press Enclave Marg', 'Rohtak Road', 'Najafgarh Road'];
const NAMES = ['Karol Bagh', 'Lajpat Nagar', 'Saket', 'Hauz Khas', 'Rajouri Garden', 'Janakpuri', 'Dwarka', 'Rohini', 'Pitampura', 'Vasant Kunj', 'Vasant Vihar', 'Greater Kailash', 'Defence Colony', 'Nehru Place', 'Okhla', 'Mayur Vihar', 'Preet Vihar', 'Laxmi Nagar', 'Shahdara', 'Paharganj', 'Chandni Chowk', 'Daryaganj', 'Model Town', 'Mukherjee Nagar', 'Kamla Nagar', 'Civil Lines', 'Patel Nagar', 'Tilak Nagar', 'Uttam Nagar', 'Vikaspuri', 'Paschim Vihar', 'Punjabi Bagh', 'Moti Nagar', 'Kalkaji', 'Malviya Nagar', 'Green Park', 'Safdarjung', 'Munirka', 'R.K. Puram', 'Sarojini Nagar', 'Lodhi Colony', 'Jangpura', 'Nizamuddin', 'Sadar Bazaar', 'Azadpur', 'Narela', 'Badarpur', 'Sarita Vihar', 'Jasola', 'Krishna Nagar', 'Gandhi Nagar', 'Yamuna Vihar', 'Shalimar Bagh', 'Ashok Vihar', 'Mehrauli', 'Tughlakabad', 'Kirti Nagar', 'Subhash Nagar', 'East of Kailash', 'C.R. Park', 'Dilshad Garden', 'Vivek Vihar', 'Sheikh Sarai', 'Khan Market', 'Moolchand', 'Bhikaji Cama', 'Lado Sarai', 'Ber Sarai', 'Shastri Park', 'Burari', 'Mangolpuri', 'Palam', 'Najafgarh', 'Mandawali', 'Anand Vihar'];
const LAND = { '0,0': ['connaught', 'Connaught Place'], '-3,-3': ['redfort', 'Red Fort'], '3,-3': ['lotus', 'Lotus Temple'], '-3,3': ['qutub', 'Qutub Minar'], '3,3': ['indiagate', 'India Gate'] };
const COLONY_COLS = ['#f2d6b3', '#e8b4a0', '#c9d8c5', '#f5e1a4', '#b8c9e0', '#e6c0d0', '#d9c3a0', '#a8d0c8', '#f0b88a', '#cfd8dc', '#c98a6a', '#e7e2d3', '#9fbfd6', '#d8a7a0'];
const MARKET_COLS = ['#e0653a', '#e8b02f', '#3f8f8a', '#c4476b', '#6a7fc4', '#d9d1b8', '#8fb65a', '#b8734a', '#e6a0b4'];
const TOWER_COLS = ['#7d8c9a', '#9aa8b4', '#6b7a8c', '#a9b6bf', '#85909a', '#5f7388', '#b9c2c8'];

const blocks = [];
const nameBag = NAMES.slice(); for (let i = nameBag.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [nameBag[i], nameBag[j]] = [nameBag[j], nameBag[i]]; }
let nameIdx = 0;
for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
  const key = i + ',' + j; let type, name;
  if (LAND[key]) { type = LAND[key][0]; name = LAND[key][1]; }
  else {
    name = nameBag[nameIdx++ % nameBag.length];
    const r = rnd(); type = r < 0.5 ? 'colony' : r < 0.7 ? 'market' : r < 0.85 ? 'tower' : 'park';
  }
  blocks.push({ i, j, cx: i * P, cz: j * P, type, name, top: 14 });
}
const blockAt = (x, z) => { const i = Math.round(x / P), j = Math.round(z / P); if (Math.abs(i) > 4 || Math.abs(j) > 4) return null; return blocks[(i + 4) * 9 + (j + 4)]; };

// ground
{
  const g = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), groundMat);
  g.rotation.x = -Math.PI / 2; g.position.y = -0.02; g.receiveShadow = true; scene.add(g);
}
// roads (instanced)
{
  const segGeo = new THREE.PlaneGeometry(BS, R); segGeo.rotateX(-Math.PI / 2);
  const items = [];
  for (let k = 0; k < 10; k++) for (let m = 0; m < 9; m++) {
    const mid = (roadC(m) + roadC(m + 1)) / 2;
    items.push({ x: mid, y: 0.05, z: roadC(k) });                       // runs along x
    items.push({ x: roadC(k), y: 0.05, z: mid, ry: Math.PI / 2 });      // runs along z
  }
  makeInstanced(segGeo, roadMat, items, false, true);
  const iGeo = new THREE.PlaneGeometry(R, R); iGeo.rotateX(-Math.PI / 2);
  const ii = [];
  for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) ii.push({ x: roadC(a), y: 0.055, z: roadC(b) });
  makeInstanced(iGeo, interMat, ii, false, true);
  // zebra crossings
  const zItems = [];
  const zg = new THREE.BoxGeometry(1, 0.03, 1);
  for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) {
    const cx = roadC(a), cz = roadC(b);
    for (let s = -1; s <= 1; s += 2) for (let o = -7; o <= 7; o += 2) {
      zItems.push({ x: cx + s * 10.8, y: 0.07, z: cz + o, sx: 3.2, sz: 1.0 });
      zItems.push({ x: cx + o, y: 0.07, z: cz + s * 10.8, sx: 1.0, sz: 3.2 });
    }
  }
  makeInstanced(zg, zebraMat, zItems, false, true);
}

// building collection
const bItems = [], tankItems = [], mumtyItems = [], slabItems = [], laneItems = [], treeItems = [], crenItems = [];
const SLAB_COL = { colony: '#a49d90', market: '#938d84', tower: '#aeb0b2', park: '#5c9042', connaught: '#cfc8b4', redfort: '#6f9a4a', lotus: '#5c9042', qutub: '#8aa35c', indiagate: '#5c9042' };

function addBuilding(cx, cz, w, d, h, color, blk, withRoof) {
  bItems.push({ x: cx, y: 0.2, z: cz, sx: w, sy: h, sz: d, color });
  addRect(cx, cz, w, d);
  blk.top = Math.max(blk.top, h);
  if (withRoof) {
    if (rnd() < 0.85) tankItems.push({ x: cx + rr(-w / 3, w / 3), y: 0.2 + h, z: cz + rr(-d / 3, d / 3), sx: 1.4, sy: 1.5, sz: 1.4, color: '#1d1d20' });
    if (rnd() < 0.7) mumtyItems.push({ x: cx + rr(-w / 4, w / 4), y: 0.2 + h, z: cz + rr(-d / 4, d / 4), sx: 3.2, sy: 2.8, sz: 3.2, color: pick(COLONY_COLS) });
  }
}
function addTrees(x, z, n, spread, blk) {
  for (let i = 0; i < n; i++) treeItems.push({ x: x + rr(-spread, spread), z: z + rr(-spread, spread), s: rr(0.8, 1.35), col: pick(['#3f7d34', '#4d8f3b', '#2f6a2d', '#5a9a40', '#6aa545']) });
}

for (const b of blocks) {
  slabItems.push({ x: b.cx, y: 0, z: b.cz, sx: BS, sy: 0.2, sz: BS, color: SLAB_COL[b.type] });
  if (b.type === 'colony') {
    for (const [px, pz] of [[-30, -30], [0, -30], [30, -30], [-30, 0], [0, 0], [30, 0], [-30, 30], [0, 30], [30, 30]]) {
      const w = rr(17, 22), d = rr(17, 22), h = 3.4 * (2 + Math.floor(rnd() * 4));
      addBuilding(b.cx + px + rr(-1, 1), b.cz + pz + rr(-1, 1), w, d, h, pick(COLONY_COLS), b, true);
    }
    for (const o of [-15, 15]) {
      laneItems.push({ x: b.cx, y: 0.2, z: b.cz + o, sx: BS, sy: 0.03, sz: 6 });
      laneItems.push({ x: b.cx + o, y: 0.2, z: b.cz, sx: 6, sy: 0.03, sz: BS });
    }
  } else if (b.type === 'market') {
    for (const [px, pz] of [[-23, -23], [23, -23], [-23, 23], [23, 23]]) {
      const w = rr(28, 35), d = rr(28, 35), h = 3.4 * (3 + Math.floor(rnd() * 4));
      addBuilding(b.cx + px, b.cz + pz, w, d, h, pick(MARKET_COLS), b, true);
    }
    laneItems.push({ x: b.cx, y: 0.2, z: b.cz, sx: BS, sy: 0.03, sz: 8 }, { x: b.cx, y: 0.2, z: b.cz, sx: 8, sy: 0.03, sz: BS });
  } else if (b.type === 'tower') {
    for (const [px, pz] of [[-23, -23], [23, -23], [-23, 23], [23, 23]]) {
      const w = rr(21, 27), d = rr(21, 27), h = 3.5 * (8 + Math.floor(rnd() * 10));
      addBuilding(b.cx + px, b.cz + pz, w, d, h, pick(TOWER_COLS), b, false);
    }
    laneItems.push({ x: b.cx, y: 0.2, z: b.cz, sx: BS, sy: 0.03, sz: 8 }, { x: b.cx, y: 0.2, z: b.cz, sx: 8, sy: 0.03, sz: BS });
  } else if (b.type === 'park') {
    addTrees(b.cx, b.cz, 46, 40, b);
    laneItems.push({ x: b.cx, y: 0.2, z: b.cz, sx: BS * 0.9, sy: 0.03, sz: 3, color: '#cbbf9a' }, { x: b.cx, y: 0.2, z: b.cz, sx: 3, sy: 0.03, sz: BS * 0.9, color: '#cbbf9a' });
    b.top = 6;
  }
  // street trees along block edges
  for (const s of [-1, 1]) for (let t = -40; t <= 40; t += 13) {
    if (rnd() < 0.7) { treeItems.push({ x: b.cx + t + rr(-2, 2), z: b.cz + s * 43.5, s: rr(0.8, 1.2), col: pick(['#3f7d34', '#4d8f3b', '#2f6a2d']) }); }
    if (rnd() < 0.7) { treeItems.push({ x: b.cx + s * 43.5, z: b.cz + t + rr(-2, 2), s: rr(0.8, 1.2), col: pick(['#3f7d34', '#4d8f3b', '#2f6a2d']) }); }
  }
}

// ─── landmarks ───
const stoneMat = (c) => new THREE.MeshLambertMaterial({ color: c });
function mk(geo, mat, x, y, z, parent, cast) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast !== false; m.receiveShadow = true; (parent || scene).add(m); return m; }

function buildConnaught(b) {
  const g = new THREE.Group(); g.position.set(b.cx, 0.2, b.cz); scene.add(g);
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#efe9d8'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#d8d0ba'; x.fillRect(0, 0, 256, 6); x.fillRect(0, 56, 256, 5);
  for (let i = 0; i < 16; i++) { x.fillStyle = '#fbf8ee'; x.fillRect(i * 16 + 3, 61, 10, 67); x.fillStyle = '#6a6458'; x.fillRect(i * 16 + 3, 8, 10, 40); }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(5, 1);
  const wall = new THREE.MeshLambertMaterial({ map: tex });
  mk(new THREE.CylinderGeometry(38, 38, 15, 48, 1, true), wall, 0, 7.5, 0, g);
  mk(new THREE.CylinderGeometry(38, 38, 0.6, 48), stoneMat(0xd8d0ba), 0, 15.2, 0, g);
  const inner = new THREE.MeshLambertMaterial({ color: 0xe6dfcb, side: THREE.BackSide });
  mk(new THREE.CylinderGeometry(24, 24, 15, 48, 1, true), inner, 0, 7.5, 0, g);
  mk(new THREE.CylinderGeometry(24, 24, 0.5, 48), stoneMat(0x6aa04a), 0, 14.7, 0, g);
  mk(new THREE.CylinderGeometry(38, 38, 0.2, 48), stoneMat(0xcfc7b0), 0, 0.2, 0, g, false);
  const fl = mk(new THREE.CylinderGeometry(2, 2.4, 22, 10), stoneMat(0xf1ece0), 0, 26, 0, g); // flagpole-ish mast
  mk(new THREE.BoxGeometry(5, 3, 0.2), stoneMat(0xf08a24), 3, 35, 0, g);
  circles.push({ x: b.cx, z: b.cz, r: 39 }); b.top = 40;
}
function buildRedFort(b) {
  const g = new THREE.Group(); g.position.set(b.cx, 0.2, b.cz); scene.add(g);
  const red = stoneMat(0xa4452d), redD = stoneMat(0x8a3824), white = stoneMat(0xf0ebe0), dark = stoneMat(0x2a1a14);
  mk(new THREE.BoxGeometry(84, 17, 8), red, 0, 8.5, 34, g);
  mk(new THREE.BoxGeometry(12, 12, 1), dark, 0, 6, 38.2, g);          // gate (Lahori)
  mk(new THREE.BoxGeometry(20, 21, 9), redD, 0, 10.5, 34, g);
  for (const sx of [-1, 1]) {
    mk(new THREE.CylinderGeometry(3, 3.4, 22, 8), red, sx * 40, 11, 34, g);
    mk(new THREE.SphereGeometry(3.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), white, sx * 40, 22, 34, g);
    mk(new THREE.CylinderGeometry(2, 2.3, 8, 8), white, sx * 6, 25, 34, g);
    mk(new THREE.SphereGeometry(2.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), white, sx * 6, 29, 34, g);
  }
  for (let t = -40; t <= 40; t += 4) crenItems.push({ x: b.cx + t, y: 0.2 + 17, z: b.cz + 34 + 3.4, sx: 2, sy: 1.6, sz: 1.2, color: '#9a3f29' });
  mk(new THREE.BoxGeometry(36, 11, 20), stoneMat(0xe6d6bd), 0, 5.5, -8, g);       // Diwan-i-Aam
  for (let i = -3; i <= 3; i++) mk(new THREE.BoxGeometry(2, 11, 2), white, i * 5, 5.5, 3, g);
  mk(new THREE.BoxGeometry(40, 1.4, 22), red, 0, 11.7, -8, g);
  for (const sx of [-1, 1]) { mk(new THREE.CylinderGeometry(2, 2.2, 3, 8), white, sx * 14, 13.9, -8, g); mk(new THREE.SphereGeometry(2.2, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), white, sx * 14, 15.4, -8, g); }
  addRect(b.cx, b.cz + 34, 84, 10); addRect(b.cx, b.cz - 8, 38, 22);
  addTrees(b.cx, b.cz - 20, 20, 36, b); b.top = 32;
}
function buildQutub(b) {
  const g = new THREE.Group(); g.position.set(b.cx, 0.2, b.cz); scene.add(g);
  const cols = [0xb4502c, 0xb85a33, 0xa9482a, 0xd6a27a, 0xe8dcc6];
  const hs = [20, 17, 14, 11, 8], rb = [8, 6.6, 5.4, 4.5, 3.8], rt = [6.7, 5.5, 4.6, 3.9, 3.1];
  let y = 0;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rt[i], rb[i], hs[i], 16), new THREE.MeshLambertMaterial({ color: cols[i], flatShading: true }));
    seg.position.y = y + hs[i] / 2; seg.castShadow = true; seg.receiveShadow = true; g.add(seg);
    y += hs[i];
    mk(new THREE.CylinderGeometry(rt[i] + 1.6, rt[i] + 1.2, 0.9, 16), stoneMat(0xc9a47a), 0, y, 0, g);
  }
  mk(new THREE.SphereGeometry(2.6, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), stoneMat(0xe8dcc6), 0, y + 0.5, 0, g);
  mk(new THREE.CylinderGeometry(0.15, 0.15, 5, 6), stoneMat(0x333333), 0, y + 4, 0, g);
  // ruined arches around
  for (let a = 0; a < 6; a++) { const ang = a / 6 * Math.PI * 2, rx = Math.cos(ang) * 24, rz = Math.sin(ang) * 24; mk(new THREE.BoxGeometry(3, 9, 3), stoneMat(0xb5693c), rx, 4.5, rz, g); addRect(b.cx + rx, b.cz + rz, 3, 3); }
  circles.push({ x: b.cx, z: b.cz, r: 8.4 });
  addTrees(b.cx, b.cz, 24, 40, b); b.top = 74;
}
function buildLotus(b) {
  const g = new THREE.Group(); g.position.set(b.cx, 0.2, b.cz); scene.add(g);
  mk(new THREE.CylinderGeometry(33, 33, 0.25, 40), new THREE.MeshLambertMaterial({ color: 0x4aa3c8 }), 0, 0.12, 0, g, false);
  const petal = new THREE.MeshLambertMaterial({ color: 0xf6f3ee });
  const sph = new THREE.SphereGeometry(1, 14, 10);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + r * 0.35;
    const rad = [12.5, 9.2, 5.8][r], hh = [8.5, 11.5, 14][r], tilt = [0.33, 0.26, 0.2][r];
    const pv = new THREE.Group(); pv.rotation.y = a; pv.position.y = 0;
    const m = new THREE.Mesh(sph, petal); m.scale.set(3.9 - r * 0.5, hh, 2.1); m.position.set(0, hh * 0.92, rad); m.castShadow = true; m.receiveShadow = true;
    const hold = new THREE.Group(); hold.position.set(0, 0, rad); hold.rotation.x = -tilt; m.position.set(0, hh * 0.92, 0); hold.add(m); pv.add(hold);
    g.add(pv);
  }
  mk(new THREE.CylinderGeometry(7, 7, 2, 18), stoneMat(0xe9e5dc), 0, 1, 0, g);
  circles.push({ x: b.cx, z: b.cz, r: 19 });
  b.top = 30;
}
function buildIndiaGate(b) {
  const g = new THREE.Group(); g.position.set(b.cx, 0.2, b.cz); scene.add(g);
  const st = new THREE.MeshLambertMaterial({ color: 0xc89a6a });
  mk(new THREE.BoxGeometry(34, 3, 34), stoneMat(0xb98a5c), 0, 1.5, 0, g);           // plinth
  for (const sx of [-1, 1]) { mk(new THREE.BoxGeometry(9, 38, 9), st, sx * 13, 22, 0, g); mk(new THREE.BoxGeometry(11, 2, 11), stoneMat(0xa9784c), sx * 13, 41.5, 0, g); addRect(b.cx + sx * 13, b.cz, 9, 9); }
  mk(new THREE.BoxGeometry(35, 8, 9), st, 0, 36, 0, g);
  mk(new THREE.BoxGeometry(37, 2, 11), stoneMat(0xa9784c), 0, 41, 0, g);
  mk(new THREE.BoxGeometry(33, 3, 8), st, 0, 44, 0, g);
  mk(new THREE.CylinderGeometry(3, 3, 0.6, 12), stoneMat(0x555555), 0, 46, 0, g);
  // amar jawan flame + pond lines
  mk(new THREE.BoxGeometry(2, 2, 2), stoneMat(0x222222), 0, 4, 20, g);
  mk(new THREE.ConeGeometry(0.5, 1.4, 8), new THREE.MeshBasicMaterial({ color: 0xffa000 }), 0, 5.6, 20, g, false);
  addTrees(b.cx, b.cz, 28, 42, b); b.top = 48;
}
for (const b of blocks) {
  if (b.type === 'connaught') buildConnaught(b); else if (b.type === 'redfort') buildRedFort(b);
  else if (b.type === 'qutub') buildQutub(b); else if (b.type === 'lotus') buildLotus(b); else if (b.type === 'indiagate') buildIndiaGate(b);
}

// shop signboards (lit at night)
{
  const SIGNS = [['SHARMA SWEETS', '#c0392b', '#fff'], ['HALDIRAM NAMKEEN', '#e67e22', '#fff'], ['MOBILE REPAIR', '#1f6fb2', '#fff'], ['KHAN TAILORS', '#2c3e50', '#ffd54a'], ['PUNJABI DHABA', '#16a085', '#fff'], ['CHAI SUTTA BAR', '#8e5a2b', '#fff'], ['MEDICAL STORE', '#27ae60', '#fff'], ['ELECTRONICS', '#6c3483', '#fff'], ['GOLD JEWELLERS', '#b9770e', '#fff'], ['GENERAL STORE', '#34495e', '#fff'], ['BIKANERVALA', '#d4ac0d', '#7b241c'], ['ROYAL PHARMACY', '#1abc9c', '#003'], ['BOMBAY STORES', '#cb4335', '#fff'], ['SAINI MOTORS', '#2e86c1', '#fff']];
  const groups = SIGNS.map(() => []);
  for (const it of bItems) {
    const b = blockAt(it.x, it.z); if (!b || (b.type !== 'market' && b.type !== 'colony')) continue;
    const rx = it.x - b.cx, rz = it.z - b.cz;
    const faces = [];
    if (rx + it.sx / 2 > HB - 12) faces.push([1, 0]); if (rx - it.sx / 2 < -HB + 12) faces.push([-1, 0]);
    if (rz + it.sz / 2 > HB - 12) faces.push([0, 1]); if (rz - it.sz / 2 < -HB + 12) faces.push([0, -1]);
    for (const [fx, fz] of faces) {
      const wd = Math.min(8.5, (fx ? it.sz : it.sx) - 5), gi = Math.floor(rnd() * SIGNS.length);
      groups[gi].push({ x: it.x + fx * (it.sx / 2 + 0.08), y: 3.85, z: it.z + fz * (it.sz / 2 + 0.08), sx: wd, sy: 1.5, sz: 1, ry: fx > 0 ? Math.PI / 2 : fx < 0 ? -Math.PI / 2 : fz > 0 ? 0 : Math.PI });
    }
  }
  const plane = new THREE.PlaneGeometry(1, 1);
  SIGNS.forEach((sg, i) => {
    if (!groups[i].length) return;
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d');
    x.fillStyle = sg[1]; x.fillRect(0, 0, 512, 96); x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 5; x.strokeRect(5, 5, 502, 86);
    x.fillStyle = sg[2]; x.font = '800 50px "Segoe UI", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(sg[0], 256, 52, 480);
    const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8;
    const m = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.0 }); nightEmissiveMats.push({ mat: m, k: 0.85 });
    makeInstanced(plane, m, groups[i], false, false);
  });
}
// repair garages on open park plots, drive in from the road
const garages = [];
{
  const parks = blocks.filter((b) => b.type === 'park'); const chosen = [];
  for (const want of [[0, -1], [-3, 1], [2, 2], [3, -1]]) { const b = parks.filter((q) => !chosen.includes(q)).sort((a, c) => Math.hypot(a.i - want[0], a.j - want[1]) - Math.hypot(c.i - want[0], c.j - want[1]))[0]; if (b) chosen.push(b); }
  const c = document.createElement('canvas'); c.width = 768; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#b3201a'; x.fillRect(0, 0, 768, 128); x.strokeStyle = '#ffd54a'; x.lineWidth = 8; x.strokeRect(6, 6, 756, 116); x.fillStyle = '#fff'; x.font = '800 62px "Segoe UI", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🔧 SHARMA MOTOR GARAGE', 384, 68, 730);
  const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8; const signM = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 });
  const m = (col) => new THREE.MeshLambertMaterial({ color: col });
  for (const b of chosen) {
    const gx = b.cx, gz = b.cz - 33;
    const add = (w, h, d, mat, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(gx + px, 0.2 + py, gz + pz); o.castShadow = true; o.receiveShadow = true; scene.add(o); return o; };
    add(18, 0.06, 26, m(0x55565a), 0, 0.03, -2);                                   // concrete forecourt
    add(16, 5, 0.4, m(0xd9cbb0), 0, 2.5, 8); addRect(gx, gz + 8, 16, 0.6);
    for (const sx of [-1, 1]) { add(0.4, 5, 12, m(0xcdbd9f), sx * 8, 2.5, 2); addRect(gx + sx * 8, gz + 2, 0.6, 12); add(0.35, 5, 0.35, m(0x333338), sx * 7.6, 2.5, -4); add(0.22, 0.02, 9, m(0xffc21c), sx * 2.2, 0.08, 0); }
    add(17, 0.35, 13.5, m(0x3a5a7a), 0, 5.15, 1.6);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(15, 2.5), signM); sign.position.set(gx, 6.8, gz - 5.2); sign.rotation.y = Math.PI; scene.add(sign);
    for (let i = 0; i < 4; i++) { const ty = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.17, 10, 20).rotateX(Math.PI / 2), m(0x151515)); ty.position.set(gx - 6.6, 0.4 + i * 0.34, gz + 6.4); ty.castShadow = true; scene.add(ty); }
    add(2.4, 1.0, 0.9, m(0xb3201a), 5.6, 0.5, 6.8); add(1.2, 0.5, 0.6, m(0x8a8f94), 5.4, 1.25, 6.8); add(0.7, 1.1, 0.7, m(0x2a6fb0), 6.9, 0.55, 4.6);
    for (let i = treeItems.length - 1; i >= 0; i--) if (Math.abs(treeItems[i].x - gx) < 12 && treeItems[i].z < gz + 12 && treeItems[i].z > gz - 16) treeItems.splice(i, 1);
    garages.push({ x: gx, z: gz, name: 'Sharma Motor Garage, ' + b.name });
  }
}
// finalise instanced collections
makeInstanced(unitBox, slabMat, slabItems, false, true);
laneMat.color.set(0xffffff);
makeInstanced(unitBox, laneMat, laneItems.map((l) => Object.assign({ color: '#4a4a4e' }, l)), false, true);
makeInstanced(softBox, bldMat, bItems, true, true);
makeInstanced(softBox, bldMat, mumtyItems, true, true);
{ // parapets, floor ledges, balconies, awnings, rooftop domes and tower crowns
  const parapet = [], ledge = [], balc = [], rail = [], awn = [], dome = [], chhatri = [], fin = [], mast = [];
  const TRIM = ['#f1ece0', '#d9cfba', '#c7745a', '#e8dcc2', '#b9c4c9'];
  for (const it of bItems) {
    const b = blockAt(it.x, it.z); if (!b) continue;
    const top = it.y + it.sy, w = it.sx, d = it.sz, trim = pick(TRIM);
    for (const s of [-1, 1]) { parapet.push({ x: it.x, y: top, z: it.z + s * (d / 2 - 0.2), sx: w * 0.93, sy: 1.0, sz: 0.3, color: trim }); parapet.push({ x: it.x + s * (w / 2 - 0.2), y: top, z: it.z, sx: 0.3, sy: 1.0, sz: d * 0.93, color: trim }); }
    ledge.push({ x: it.x, y: top - 0.15, z: it.z, sx: w + 0.7, sy: 0.3, sz: d + 0.7, color: trim });
    const rx = it.x - b.cx, rz = it.z - b.cz;
    const faces = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    if (b.type === 'colony') {
      const f1 = Math.abs(rx) > 12 ? [Math.sign(rx), 0] : [rnd() < 0.5 ? 1 : -1, 0], f2 = Math.abs(rz) > 12 ? [0, Math.sign(rz)] : [0, rnd() < 0.5 ? 1 : -1];
      for (let y = 3.5; y < it.sy - 1; y += 3.5) {
        ledge.push({ x: it.x, y, z: it.z, sx: w + 0.3, sy: 0.14, sz: d + 0.3, color: trim });
        for (const [fx, fz] of [f1, f2]) {
          const bw = (fx ? d : w) * 0.55, px = it.x + fx * (w / 2 + 0.55), pz = it.z + fz * (d / 2 + 0.55);
          balc.push({ x: px, y: y - 0.05, z: pz, sx: fx ? 1.2 : bw, sy: 0.2, sz: fx ? bw : 1.2, color: trim });
          rail.push({ x: it.x + fx * (w / 2 + 1.12), y: y + 0.65, z: it.z + fz * (d / 2 + 1.12), sx: bw, sy: 1.0, sz: 1, ry: fx ? Math.PI / 2 : 0 });
          for (const e of [-1, 1]) rail.push({ x: px + (fz ? e * bw / 2 : 0), y: y + 0.65, z: pz + (fx ? e * bw / 2 : 0), sx: 1.15, sy: 1.0, sz: 1, ry: fx ? 0 : Math.PI / 2 });
        }
      }
      if (rnd() < 0.14) { const cx = it.x + rr(-w / 4, w / 4), cz = it.z + rr(-d / 4, d / 4); for (const a of [-1, 1]) for (const c of [-1, 1]) chhatri.push({ x: cx + a * 1.4, y: top, z: cz + c * 1.4, sx: 0.3, sy: 2.6, sz: 0.3, color: '#e9dfc8' }); dome.push({ x: cx, y: top + 2.6, z: cz, sx: 2.1, sy: 1.8, sz: 2.1, color: pick(['#e9dfc8', '#c7745a', '#f3f0e8']) }); }
    } else if (b.type === 'market') {
      for (let y = 7; y < it.sy - 1; y += 3.5) ledge.push({ x: it.x, y, z: it.z, sx: w + 0.6, sy: 0.2, sz: d + 0.6, color: trim });
      for (const [fx, fz] of faces) awn.push({ x: it.x + fx * (w / 2 + 0.75), y: 3.0, z: it.z + fz * (d / 2 + 0.75), sx: (fx ? d : w) * 0.86, sy: 1, sz: 1, ry: fx > 0 ? Math.PI / 2 : fx < 0 ? -Math.PI / 2 : fz > 0 ? 0 : Math.PI, color: pick(['#d8432f', '#2b7bbf', '#e8a822', '#2f9a5f', '#a84391']) });
    } else if (b.type === 'tower') {
      for (const a of [-1, 1]) for (const c of [-1, 1]) fin.push({ x: it.x + a * w / 2, y: it.y, z: it.z + c * d / 2, sx: 0.9, sy: it.sy + 2.5, sz: 0.9, color: '#dfe3e6' });
      for (let y = 14; y < it.sy - 2; y += 10.5) ledge.push({ x: it.x, y, z: it.z, sx: w + 0.9, sy: 0.45, sz: d + 0.9, color: '#dfe3e6' });
      parapet.push({ x: it.x, y: top, z: it.z, sx: w * 0.5, sy: 4, sz: d * 0.5, color: '#8b98a5' });
      mast.push({ x: it.x, y: top + 4, z: it.z, sx: 0.25, sy: 7, sz: 0.25, color: '#c43a2a' });
    }
  }
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff });
  makeInstanced(softBox, white, parapet, true, true); makeInstanced(unitBox, white, ledge, true, true); makeInstanced(unitBox, white, balc, true, true);
  makeInstanced(unitBox, white, chhatri, true, true); makeInstanced(softBox, white, fin, true, true); makeInstanced(unitBox, white, mast, false, false);
  makeInstanced(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), white, dome, true, true);
  const rc = document.createElement('canvas'); rc.width = 256; rc.height = 64; const rx2 = rc.getContext('2d');
  rx2.fillStyle = '#2d2f34'; rx2.fillRect(0, 0, 256, 7); rx2.fillRect(0, 56, 256, 8); for (let i = 0; i <= 256; i += 17) rx2.fillRect(i - 2, 0, 4, 64);
  makeInstanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(rc), alphaTest: 0.4, side: THREE.DoubleSide }), rail, false, false);
  const ac = document.createElement('canvas'); ac.width = 256; ac.height = 8; const ax = ac.getContext('2d'); for (let i = 0; i < 16; i++) { ax.fillStyle = i % 2 ? '#ffffff' : '#c8c8c8'; ax.fillRect(i * 16, 0, 16, 8); }
  const awnGeo = new THREE.PlaneGeometry(1, 1.7, 1, 1).rotateX(-Math.PI / 2 + 0.42);
  makeInstanced(awnGeo, new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(ac), side: THREE.DoubleSide }), awn, true, false);
}
makeInstanced(new THREE.CylinderGeometry(0.7, 0.7, 1, 10).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), tankItems, true, true);
makeInstanced(unitBox, new THREE.MeshLambertMaterial({ color: 0xffffff }), crenItems, true, true);
{ // lane colors for parks (paths) override handled by instance colors; give default colour to lane items without colour
  // (InstancedMesh needs colour on all or none: fix by re-creating below if needed)
}
{ // trees
  const trunk = new THREE.CylinderGeometry(0.18, 0.28, 2.6, 6).translate(0, 1.3, 0);
  const clump = (r, x, y, z) => { const g = new THREE.IcosahedronGeometry(r, 1); const p = g.attributes.position, nor = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i); const j = 1 + 0.26 * Math.sin(vx * 7.3 + vy * 11.1 + vz * 5.7 + x * 3); p.setXYZ(i, vx * j + x, vy * j * 0.85 + y, vz * j + z); const l = Math.hypot(vx, vy, vz); nor[i * 3] = vx / l; nor[i * 3 + 1] = vy / l; nor[i * 3 + 2] = vz / l; } g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return g; };
  const mergeGeos = (list) => { let n = 0; list.forEach((g) => (n += g.attributes.position.count)); const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0; for (const g of list) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; } const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return m; };
  // crowns made of many small leaf sprigs rather than solid lumps
  const crown = (() => {
    const pos = [], nor = [], uv = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const [r, cx, cy, cz] of [[1.55, 0, 4.2, 0], [1.15, 1.35, 3.8, 0.4], [1.2, -1.25, 3.9, -0.45], [1.0, 0.25, 5.4, -0.2], [1.05, -0.35, 3.7, 1.35], [0.95, 0.55, 3.8, -1.3], [0.8, -0.8, 5.0, 0.7]]) {
      for (let n = 0; n < Math.round(r * 13); n++) {
        v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); const d = r * (0.55 + Math.random() * 0.55);
        const px = cx + v.x * d, py = cy + v.y * d * 0.85, pz = cz + v.z * d, size = 0.55 + Math.random() * 0.36;
        q.setFromEuler(e.set(Math.random() * 3.14, Math.random() * 6.28, Math.random() * 3.14));
        const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.Vector3(a * size, b * size, 0).applyQuaternion(q).add(new THREE.Vector3(px, py, pz)));
        const nn = new THREE.Vector3(px, (py - 4.0) * 1.2 + 0.5, pz).normalize();
        for (const i of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) { pos.push(c[i].x, c[i].y, c[i].z); nor.push(nn.x, nn.y, nn.z); uv.push(i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
  })();
  const leafTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); for (let n = 0; n < 70; n++) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * 50, lx = 64 + Math.cos(a) * d, ly = 64 + Math.sin(a) * d, v = 165 + Math.random() * 90 | 0; x.save(); x.translate(lx, ly); x.rotate(Math.random() * 6.28); x.fillStyle = 'rgb(' + (v - 8) + ',' + v + ',' + (v - 24) + ')'; x.beginPath(); x.ellipse(0, 0, 12, 5.5, 0, 0, 7); x.fill(); x.strokeStyle = 'rgba(60,80,30,0.5)'; x.lineWidth = 1; x.beginPath(); x.moveTo(-11, 0); x.lineTo(11, 0); x.stroke(); x.restore(); } const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; })();
  const branch = (x, z) => new THREE.CylinderGeometry(0.07, 0.13, 1.9, 6).toNonIndexed().rotateZ(-x * 0.6).rotateX(z * 0.6).translate(x * 0.55, 3.0, z * 0.55);
  const wood = mergeGeos([new THREE.CylinderGeometry(0.17, 0.34, 2.8, 10).toNonIndexed().translate(0, 1.4, 0), branch(1, 0), branch(-1, 0), branch(0, 1), branch(0, -1)]);
  makeInstanced(wood, new THREE.MeshLambertMaterial({ color: 0x5b4332 }), treeItems.map((t) => ({ x: t.x, y: 0.2, z: t.z, sx: t.s, sy: t.s, sz: t.s })), false, false);
  const cm = new THREE.MeshLambertMaterial({ color: 0xffffff, map: leafTex, alphaTest: 0.45, emissive: 0x0c1606 });
  makeInstanced(crown, cm, treeItems.map((t) => ({ x: t.x, y: 0.2, z: t.z, sx: t.s, sy: t.s, sz: t.s, ry: t.x, color: t.col })), true, false);
}
// street lamps
{
  const pole = new THREE.CylinderGeometry(0.11, 0.16, 8, 6).translate(0, 4, 0);
  const head = new THREE.SphereGeometry(0.42, 8, 6);
  const poolG = new THREE.PlaneGeometry(17, 17); poolG.rotateX(-Math.PI / 2);
  const poles = [], heads = [], pools = [];
  const add = (x, z, sx, sz) => { poles.push({ x, y: 0.2, z, ry: Math.atan2(-sz, sx) }); heads.push({ x: x + sx * 0.9, y: 8.2, z: z + sz * 0.9, sx: 1.3, sy: 0.6, sz: 1.3 }); pools.push({ x: x + sx * 4, y: 0.27, z: z + sz * 4 }); };
  for (let k = 0; k < 10; k++) for (let m = 0; m < 9; m++) {
    const a0 = roadC(m) + 8;
    for (const t of [0.2, 0.5, 0.8]) {
      const s = a0 + BS * t;
      for (const side of [-1, 1]) { add(s, roadC(k) + side * 9.4, 0, -side); add(roadC(k) + side * 9.4, s, -side, 0); }
    }
  }
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x4d5258 });
  makeInstanced(pole, poleMat, poles, true, false);
  makeInstanced(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 7.7, 0), new THREE.Vector3(0.15, 8.75, 0), new THREE.Vector3(0.95, 8.25, 0)), 8, 0.07, 6), poleMat, poles, false, false);
  makeInstanced(head, lampHeadMat, heads, false, false);
  makeInstanced(poolG, lampPoolMat, pools, false, false);
}
// distant skyline ring
{
  const sk = [];
  for (let n = 0; n < 340; n++) {
    const ang = rnd() * Math.PI * 2, rad = rr(580, 980), w = rr(18, 46), h = rr(25, 130);
    sk.push({ x: Math.cos(ang) * rad, y: 0, z: Math.sin(ang) * rad, sx: w, sy: h, sz: rr(18, 46), color: pick(TOWER_COLS.concat(COLONY_COLS)) });
  }
  makeInstanced(unitBox, bldMat, sk, false, false);
}

const LANDK = new Set(['connaught', 'redfort', 'lotus', 'qutub', 'indiagate']);
// block labels
const labels = [];
function labelSprite(text, landmark) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  x.font = '700 54px "Segoe UI", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const w = Math.min(500, x.measureText(text).width + 56);
  x.fillStyle = landmark ? 'rgba(160,30,20,0.88)' : 'rgba(18,40,28,0.86)';
  x.beginPath(); x.roundRect ? x.roundRect(256 - w / 2, 14, w, 100, 22) : x.rect(256 - w / 2, 14, w, 100); x.fill();
  x.strokeStyle = landmark ? '#ffcc66' : '#e8e8e8'; x.lineWidth = 5; x.stroke();
  x.fillStyle = '#ffffff'; x.fillText(text, 256, 66, 470);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  s.scale.set(landmark ? 48 : 38, landmark ? 12 : 9.5, 1); return s;
}
for (const b of blocks) {
  const lm = ['connaught', 'redfort', 'lotus', 'qutub', 'indiagate'].includes(b.type);
  const s = labelSprite(b.name, lm); s.position.set(b.cx, b.top + 9, b.cz); s.visible = false; scene.add(s); labels.push({ s, b });
}

// ─── elevated metro line along road k=5 ───
const metro = new THREE.Group(); scene.add(metro);
{
  const mx = roadC(5);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.3, 1010), stoneMat(0xb9b4ac)); deck.position.set(mx, 10.2, 0); deck.castShadow = true; deck.receiveShadow = true; scene.add(deck);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.5, 1010), stoneMat(0xe35d8a)); rail.position.set(mx, 11.1, 0); scene.add(rail);
  const items = [];
  for (let m = 0; m < 9; m++) {
    const mid = (roadC(m) + roadC(m + 1)) / 2;
    for (const o of [-24, 24]) { items.push({ x: mx, y: 0, z: mid + o }); circles.push({ x: mx, z: mid + o, r: 1.5 }); }
  }
  makeInstanced(new THREE.CylinderGeometry(1.0, 1.25, 9.6, 10).translate(0, 4.8, 0), stoneMat(0xc8c3bb), items, true, true);
  // train
  const trainMat = new THREE.MeshLambertMaterial({ color: 0xf2f2f4 });
  const winMat = new THREE.MeshLambertMaterial({ color: 0x1c2733, emissive: 0xffe9a8, emissiveIntensity: 0 }); nightEmissiveMats.push({ mat: winMat, k: 0.9 });
  const stripe = new THREE.MeshLambertMaterial({ color: 0xe0357a });
  const train = new THREE.Group();
  for (let c = 0; c < 4; c++) {
    const car = new THREE.Group(); car.position.z = c * 13.4;
    const b = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.2, 13), trainMat); b.position.y = 1.6; b.castShadow = true; car.add(b);
    const w = new THREE.Mesh(new THREE.BoxGeometry(3.14, 0.9, 11.6), winMat); w.position.y = 2.2; car.add(w);
    const s = new THREE.Mesh(new THREE.BoxGeometry(3.14, 0.35, 13.02), stripe); s.position.y = 1.0; car.add(s);
    train.add(car);
  }
  train.position.set(mx, 11.4, -400); metro.add(train); metro.userData.train = train;
  metro.userData.dir = 1;
}

// ───────────────────────── vehicles ─────────────────────────
const mats = {};
const lam = (c, extra) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, extra || {}));
const glassMat = new THREE.MeshStandardMaterial({ color: 0x24333f, metalness: 0.85, roughness: 0.06, transparent: true, opacity: 0.85 });
const capMat = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, metalness: 1, roughness: 0.2 });
const envMats = [glassMat, capMat], paintCache = {};
const paintMat = (c) => paintCache[c] || (paintCache[c] = (envMats.push(new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.42, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide })), envMats[envMats.length - 1]));
{ // reflection environment: sky gradient with a bright horizon and dark ground
  const es = new THREE.Scene();
  es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: 'varying vec3 vP; void main(){ vec3 sky = mix(vec3(0.95,0.93,0.88), vec3(0.22,0.45,0.85), clamp(vP.y*1.6,0.0,1.0)); float city = step(vP.y, 0.12 + 0.08*step(0.5, fract(atan(vP.x,vP.z)*5.0))); sky = mix(sky, vec3(0.32,0.28,0.25), city); sky = mix(sky, vec3(0.12,0.11,0.1), step(vP.y,-0.02)); sky += vec3(2.5)*pow(max(dot(vP, normalize(vec3(0.4,0.7,0.5))),0.0), 80.0); gl_FragColor = vec4(sky,1.0); }' })));
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.02).texture; pm.dispose();
}
const rubberMat = lam(0x161616), hubMat = lam(0xb8bcc2), bumperMat = lam(0x2b2b2e), trimMat = lam(0x222226);
const headMat = new THREE.MeshLambertMaterial({ color: 0xf3f1e4, emissive: 0xfff0b0, emissiveIntensity: 0 }); nightEmissiveMats.push({ mat: headMat, k: 0.9 });
const tailMat = new THREE.MeshLambertMaterial({ color: 0x8a0f0f, emissive: 0xff1010, emissiveIntensity: 0.0 });
const brakeMat = new THREE.MeshLambertMaterial({ color: 0x8a0f0f, emissive: 0xff1010, emissiveIntensity: 0.0 });
nightEmissiveMats.push({ mat: tailMat, k: 0.45 });

function extrudeProfile(pts, depth, bevel) {
  const s = new THREE.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])));
  const b = bevel || 0, d = b ? depth - 2 * b : depth;
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: !!b, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 4, curveSegments: 6 });
  g.rotateY(-Math.PI / 2); g.translate(d / 2, 0, 0); return g;
}
const archY = (z) => { let y = 0.26; for (const c of [1.04, -1.0]) { const d = Math.abs(z - c); if (d < 0.38) y = Math.max(y, 0.29 + Math.sqrt(0.38 * 0.38 - d * d)); } return y; };
const bottomEdge = (z0, z1) => { const out = []; for (let i = 0; i <= 24; i++) { const z = z1 + (z0 - z1) * i / 24; out.push([z, archY(z)]); } return out; };
const carG = {};
carG.front = extrudeProfile([[0.8, 0.99], [1.08, 0.95], [1.4, 0.9], [1.6, 0.85], [1.68, 0.74], ...bottomEdge(0.8, 1.69)], 1.48, 0.09);
carG.rear = extrudeProfile([[-1.56, 0.99], [-1.42, 0.99], ...bottomEdge(-1.69, -1.42), [-1.69, 0.9], [-1.65, 0.96]], 1.48, 0.09);
carG.side = extrudeProfile([[-1.6, 0.99], [0.82, 0.99], ...bottomEdge(-1.6, 0.82)], 0.08, 0.025);
carG.glass = extrudeProfile([[-1.56, 0.99], [0.8, 0.99], [0.45, 1.34], [0.3, 1.41], [-1.2, 1.41], [-1.34, 1.35]], 1.34, 0);
carG.roof = extrudeProfile([[-1.3, 1.395], [0.38, 1.395], [0.26, 1.455], [-0.45, 1.48], [-1.18, 1.455]], 1.42, 0.028);
carG.wheel = new THREE.LatheGeometry([[0.17, -0.085], [0.235, -0.1], [0.275, -0.085], [0.292, -0.045], [0.292, 0.045], [0.275, 0.085], [0.235, 0.1], [0.17, 0.085]].map((p) => new THREE.Vector2(p[0], p[1])), 28).rotateZ(Math.PI / 2);
carG.hub = new THREE.CylinderGeometry(0.175, 0.175, 0.15, 24).rotateZ(Math.PI / 2);
carG.cap = new THREE.SphereGeometry(0.085, 16, 10).scale(1.35, 1, 1);
carG.pillarA = new THREE.BoxGeometry(0.045, 0.66, 0.04);
carG.box = new THREE.BoxGeometry(1, 1, 1);
carG.plane = new THREE.PlaneGeometry(1, 1); carG.disc = new THREE.CircleGeometry(0.19, 32);
carG.mirror = new THREE.SphereGeometry(0.08, 14, 10).scale(1.05, 0.75, 0.55);
carG.exhaust = new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10).rotateX(Math.PI / 2);
carG.bumperF = extrudeProfile([[1.6, 0.33], [1.6, 0.54], [1.73, 0.54], [1.77, 0.48], [1.77, 0.38], [1.71, 0.32]], 1.54, 0.06);
carG.bumperR = extrudeProfile([[-1.6, 0.33], [-1.6, 0.54], [-1.73, 0.54], [-1.77, 0.48], [-1.77, 0.38], [-1.71, 0.32]], 1.54, 0.06);
const amberMat = new THREE.MeshLambertMaterial({ color: 0xe8860c, emissive: 0x331a00 });
function canvasMat(w, h, draw, extra) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return new THREE.MeshLambertMaterial(Object.assign({ map: t, transparent: true }, extra || {})); }
const faceTex = {
  grille: canvasMat(384, 128, (x) => { x.fillStyle = '#17181b'; x.fillRect(0, 0, 384, 128); x.fillStyle = '#4a4e55'; for (let y = 12; y < 120; y += 20) x.fillRect(8, y, 368, 6); x.beginPath(); x.arc(192, 64, 36, 0, Math.PI * 2); x.fillStyle = '#d9dde2'; x.fill(); x.fillStyle = '#b3121c'; x.font = 'italic 900 58px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('S', 192, 68); }),
  lamp: canvasMat(256, 144, (x) => { const g = x.createLinearGradient(0, 0, 0, 144); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#aeb8c2'); x.fillStyle = g; x.fillRect(0, 0, 256, 144); x.strokeStyle = 'rgba(90,100,115,0.45)'; x.lineWidth = 3; for (let i = 16; i < 256; i += 18) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 144); x.stroke(); } x.beginPath(); x.arc(128, 72, 40, 0, Math.PI * 2); x.fillStyle = '#eef2f6'; x.fill(); x.stroke(); }, { emissive: 0xfff0b0, emissiveIntensity: 0 }),
  badge: canvasMat(384, 80, (x) => { x.fillStyle = '#e9ecf0'; x.font = 'italic 800 56px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.strokeStyle = '#333'; x.lineWidth = 7; x.strokeText('MARUTI 800', 192, 42, 370); x.fillText('MARUTI 800', 192, 42, 370); }),
  hubcap: canvasMat(256, 256, (x) => { const g = x.createRadialGradient(100, 90, 20, 128, 128, 128); g.addColorStop(0, '#f4f6f8'); g.addColorStop(1, '#8d949c'); x.fillStyle = g; x.beginPath(); x.arc(128, 128, 126, 0, Math.PI * 2); x.fill(); x.fillStyle = '#262a30'; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; x.save(); x.translate(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80); x.rotate(a); x.beginPath(); x.ellipse(0, 0, 14, 22, 0, 0, Math.PI * 2); x.fill(); x.restore(); } x.strokeStyle = '#6b7178'; x.lineWidth = 6; x.beginPath(); x.arc(128, 128, 112, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.arc(128, 128, 40, 0, Math.PI * 2); x.stroke(); })
};
nightEmissiveMats.push({ mat: faceTex.lamp, k: 0.9 });

const PANEL = () => [carG.front, carG.rear, carG.side, carG.roof, carG.glass, carG.bumperF, carG.bumperR];
const widthAt = (y, z) => (1 - clamp((y - 0.98) / 0.5, 0, 1) * 0.1) * (1 - Math.pow(clamp((Math.abs(z) - 1.15) / 0.65, 0, 1), 2) * 0.09) * (1 - clamp((0.55 - y) / 0.3, 0, 1) * 0.04);
const shapedCache = {};
// narrows the cabin towards the roof and rounds the nose and tail in plan view
function shapeBody(shell) {
  const panels = PANEL();
  for (const m of shell.children) {
    if (!m.isMesh) continue;
    if (panels.includes(m.geometry)) {
      const key = m.geometry.uuid + ':' + m.position.x + ':' + m.position.y + ':' + m.position.z;
      if (!shapedCache[key]) {
        const g = subdivide(m.geometry, 0.2), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const x = p.getX(i) + m.position.x, y = p.getY(i) + m.position.y, z = p.getZ(i) + m.position.z; p.setX(i, x * widthAt(y, z) - m.position.x); }
        g.userData.panel = true; shapedCache[key] = g;
      }
      m.geometry = shapedCache[key];
    } else m.position.x *= widthAt(m.position.y, m.position.z);
  }
}
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.filter = 'blur(14px)'; x.fillStyle = 'rgba(0,0,0,0.85)'; x.beginPath(); x.moveTo(38, 24); x.lineTo(90, 24); x.quadraticCurveTo(104, 24, 104, 40); x.lineTo(104, 90); x.quadraticCurveTo(104, 104, 90, 104); x.lineTo(38, 104); x.quadraticCurveTo(24, 104, 24, 90); x.lineTo(24, 40); x.quadraticCurveTo(24, 24, 38, 24); x.fill(); return new THREE.CanvasTexture(c); })();
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function groundShadow(root, w, l) { const m = new THREE.Mesh(blobGeo, blobMat); m.scale.set(w * 1.45, 1, l * 1.25); m.position.y = 0.035; root.add(m); }
function buildMaruti(color, full, opts) {
  opts = opts || {};
  const root = new THREE.Group(); const shell = new THREE.Group(); root.add(shell);
  const paint = paintMat(color);
  const add = (geo, mat, x, y, z, par) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = full; (par || shell).add(m); return m; };
  add(carG.front, paint, 0, 0, 0); add(carG.rear, paint, 0, 0, 0);
  for (const sx of [-1, 1]) add(carG.side, paint, sx * 0.705, 0, 0);
  if (!full) add(carG.box, lam(0x1b1b1f), 0, 0.62, -0.38).scale.set(1.3, 0.72, 2.3);
  add(carG.glass, glassMat, 0, 0, 0).castShadow = false;
  const roof = add(carG.roof, paint, 0, 0, 0);
  add(carG.box, lam(0x9a9484, { emissive: 0x1e1c16, side: THREE.DoubleSide }), 0, 1.395, -0.46).scale.set(1.36, 0.01, 1.66);
  // pillars (A slanted, B, C)
  for (const sx of [-1, 1]) {
    const a = add(carG.pillarA, paint, sx * 0.67, 1.18, 0.58); a.rotation.x = -0.88; a.scale.set(1, 0.84, 1);
    const c = add(carG.pillarA, paint, sx * 0.67, 1.2, -1.42); c.rotation.x = 0.78; c.scale.set(1, 0.84, 1);
    add(carG.pillarA, paint, sx * 0.67, 1.2, -0.42).scale.set(1, 0.65, 1);
  }
  // Maruti 800 face: slatted grille with S badge, rectangular headlamps, amber corner indicators, black bumpers
  add(carG.bumperF, bumperMat, 0, 0, 0); add(carG.bumperR, bumperMat, 0, 0, 0);
  add(carG.plane, faceTex.grille, 0, 0.69, 1.701).scale.set(0.6, 0.19, 1);
  for (const sx of [-1, 1]) {
    add(carG.box, trimMat, sx * 0.475, 0.69, 1.685).scale.set(0.34, 0.21, 0.03);
    add(carG.plane, faceTex.lamp, sx * 0.475, 0.69, 1.703).scale.set(0.3, 0.17, 1);
    add(carG.box, amberMat, sx * 0.68, 0.69, 1.672).scale.set(0.07, 0.17, 0.05);
    add(carG.box, amberMat, sx * 0.52, 0.44, 1.772).scale.set(0.16, 0.06, 0.02);
    add(carG.box, trimMat, sx * 0.6, 0.79, -1.69).scale.set(0.24, 0.34, 0.025);
    add(carG.box, tailMat, sx * 0.6, 0.79, -1.702).scale.set(0.2, 0.13, 0.02);
    add(carG.box, amberMat, sx * 0.6, 0.905, -1.702).scale.set(0.2, 0.08, 0.02);
    add(carG.box, brakeMat, sx * 0.6, 0.675, -1.702).scale.set(0.2, 0.08, 0.02);
    add(carG.box, trimMat, sx * 0.76, 1.03, 0.66).scale.set(0.06, 0.03, 0.03);      // mirror stalk
    add(carG.mirror, trimMat, sx * 0.83, 1.06, 0.65);
  }
  // door shut lines, handles, rubbing strips, window frames, mud flaps
  const bar = (x, z0, y0, z1, y1, t, mat) => { const m = add(carG.box, mat, x, (y0 + y1) / 2, (z0 + z1) / 2); m.scale.set(0.012, t, Math.hypot(z1 - z0, y1 - y0)); m.rotation.x = -Math.atan2(y1 - y0, z1 - z0); m.castShadow = false; return m; };
  for (const sx of [-1, 1]) {
    const x = sx * 0.747, xg = sx * 0.673;
    bar(x, 0.72, 0.5, 0.74, 0.96, 0.012, trimMat); bar(x, -0.14, 0.34, -0.14, 0.97, 0.012, trimMat); bar(x, -0.92, 0.74, -0.96, 0.97, 0.012, trimMat);
    bar(x, -0.62, 0.34, 0.66, 0.34, 0.012, trimMat); bar(x, -0.9, 0.74, -0.62, 0.34, 0.012, trimMat);
    bar(sx * 0.752, -0.58, 0.6, 0.64, 0.6, 0.065, bumperMat);
    for (const hz of [0.0, -0.78]) add(carG.box, trimMat, sx * 0.752, 0.87, hz).scale.set(0.025, 0.035, 0.14);
    bar(xg, -1.5, 1.0, 0.77, 1.0, 0.035, trimMat); bar(xg, 0.77, 1.0, 0.44, 1.33, 0.035, trimMat); bar(xg, 0.44, 1.33, 0.27, 1.39, 0.035, trimMat); bar(xg, 0.27, 1.39, -1.18, 1.39, 0.035, trimMat);
    bar(xg, -0.14, 1.0, -0.14, 1.39, 0.075, trimMat); bar(xg, -0.92, 1.0, -0.9, 1.39, 0.045, trimMat);
    add(carG.box, trimMat, sx * 0.67, 0.21, -1.39).scale.set(0.2, 0.2, 0.02);
  }
  add(carG.plane, faceTex.badge, 0.3, 0.87, -1.696).scale.set(0.34, 0.07, 1); shell.children[shell.children.length - 1].rotation.y = Math.PI;
  add(carG.box, trimMat, 0, 0.72, -1.697).scale.set(0.2, 0.035, 0.02);                  // hatch handle
  const rw = add(carG.box, trimMat, -0.08, 1.04, -1.56); rw.scale.set(0.5, 0.018, 0.018); rw.rotation.z = 0.12;
  add(carG.exhaust, hubMat, -0.45, 0.25, -1.68);
  add(carG.box, trimMat, -0.6, 1.62, -1.05).scale.set(0.012, 0.36, 0.012);              // aerial
  for (const wx of [-0.3, 0.28]) { const w = add(carG.box, trimMat, wx, 1.035, 0.775); w.scale.set(0.48, 0.016, 0.016); w.rotation.z = 0.09; }
  if (opts.stripe) for (const sx of [-1, 1]) add(carG.box, lam(0xf2c200), sx * 0.749, 0.76, -0.1).scale.set(0.008, 0.055, 1.9);
  if (opts.taxiSign) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 48; const x = c.getContext('2d');
    x.fillStyle = '#f2c200'; x.fillRect(0, 0, 128, 48); x.fillStyle = '#111'; x.font = '700 34px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TAXI', 64, 26);
    const tm = new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c), emissive: 0xffd24a, emissiveIntensity: 0 }); nightEmissiveMats.push({ mat: tm, k: 0.6 });
    add(carG.box, tm, 0, 1.52, -0.5).scale.set(0.5, 0.14, 0.2);
  }
  // number plates
  const plate = (txt, yellow) => { const c = document.createElement('canvas'); c.width = 128; c.height = 40; const x = c.getContext('2d'); x.fillStyle = yellow ? '#f2c200' : '#f4f4ee'; x.fillRect(0, 0, 128, 40); x.fillStyle = '#111'; x.font = '700 22px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 64, 22); return new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) }); };
  const pf = add(carG.box, plate('DL 1C 0800', false), 0, 0.42, 1.79); pf.scale.set(0.34, 0.1, 0.01); pf.castShadow = false;
  const pb = add(carG.box, plate('DL 3C 0800', true), 0, 0.5, -1.79); pb.scale.set(0.34, 0.1, 0.01); pb.castShadow = false;
  // wheels
  const wheels = [];
  for (const [wx, wz, front] of [[0.7, 1.04, true], [-0.7, 1.04, true], [0.7, -1.0, false], [-0.7, -1.0, false]]) {
    const piv = new THREE.Group(); piv.position.set(wx, 0.29, wz); root.add(piv);
    const spin = new THREE.Group(); piv.add(spin);
    const w = new THREE.Mesh(carG.wheel, rubberMat); w.castShadow = true; spin.add(w);
    const h = new THREE.Mesh(carG.hub, hubMat); h.position.x = Math.sign(wx) * 0.02; spin.add(h);
    const cap = new THREE.Mesh(carG.cap, capMat); cap.scale.set(0.35, 0.45, 0.45); cap.position.x = Math.sign(wx) * 0.095; spin.add(cap);
    const hc = new THREE.Mesh(carG.disc, faceTex.hubcap); hc.position.x = Math.sign(wx) * 0.088; hc.rotation.y = Math.sign(wx) * Math.PI / 2; spin.add(hc);
    wheels.push({ piv, spin, front });
  }
  shapeBody(shell);
  const out = { root, shell, wheels, paint };
  if (full) buildInterior(out);
  return out;
}

// dashboard canvases
const clockCv = document.createElement('canvas'); clockCv.width = 256; clockCv.height = 112;
const clockTex = new THREE.CanvasTexture(clockCv);
const speedoCv = document.createElement('canvas'); speedoCv.width = 256; speedoCv.height = 256;
const speedoTex = new THREE.CanvasTexture(speedoCv);
let lastClockStr = '';
function drawDashClock() {
  const s = fmtTime(tod, false), ap = tod >= 12 ? 'PM' : 'AM';
  const hp = Math.round(100 - car.damage); const key = s + ap + (night > 0.5 ? 'n' : 'd') + hp; if (key === lastClockStr) return; lastClockStr = key;
  const x = clockCv.getContext('2d');
  x.fillStyle = '#071007'; x.fillRect(0, 0, 256, 112);
  x.strokeStyle = '#2a3a2a'; x.lineWidth = 6; x.strokeRect(3, 3, 250, 106);
  x.fillStyle = '#183318'; x.font = '700 62px "Consolas","Courier New",monospace'; x.textBaseline = 'middle'; x.textAlign = 'left';
  x.fillText('88:88', 12, 58);
  x.fillStyle = '#9dff6a'; x.shadowColor = '#7dff4a'; x.shadowBlur = 12;
  x.fillText(s, 12, 58);
  x.font = '700 26px "Consolas",monospace'; x.fillText(ap, 200, 44, 48); x.shadowBlur = 0;
  x.fillStyle = '#5aa04a'; x.font = '700 14px sans-serif'; x.fillText('CAR ' + hp + '%', 14, 96); x.fillStyle = '#1c2a1c'; x.fillRect(92, 89, 150, 14); x.fillStyle = hp > 60 ? '#38e58a' : hp > 30 ? '#ffb81c' : '#ff5a4a'; x.fillRect(92, 89, 1.5 * hp, 14);
  clockTex.needsUpdate = true;
}
function drawSpeedo(kmh) {
  const x = speedoCv.getContext('2d'), ang = (v) => Math.PI * 0.75 + (v / 140) * Math.PI * 1.5;
  x.clearRect(0, 0, 256, 256);
  const rim = x.createLinearGradient(0, 0, 256, 256); rim.addColorStop(0, '#e9ebee'); rim.addColorStop(0.5, '#565a60'); rim.addColorStop(1, '#c9ccd1');
  x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fillStyle = rim; x.fill();
  x.beginPath(); x.arc(128, 128, 116, 0, 7); x.fillStyle = '#0e0f11'; x.fill();
  x.fillStyle = '#ece8da'; x.font = '600 19px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let v = 0; v <= 140; v += 5) { const a = ang(v), big = v % 20 === 0; x.strokeStyle = '#ece8da'; x.lineWidth = big ? 4 : 1.5; x.beginPath(); x.moveTo(128 + Math.cos(a) * 110, 128 + Math.sin(a) * 110); x.lineTo(128 + Math.cos(a) * (big ? 96 : 103), 128 + Math.sin(a) * (big ? 96 : 103)); x.stroke(); if (big) x.fillText(String(v), 128 + Math.cos(a) * 78, 128 + Math.sin(a) * 78); }
  x.font = '700 14px Arial'; x.fillText('MARUTI', 128, 94); x.font = '12px Arial'; x.fillText('km/h', 128, 160);
  x.fillStyle = '#222'; x.fillRect(90, 176, 76, 20); x.fillStyle = '#e8e4d6'; x.font = '700 15px monospace'; x.fillText('048' + String(Math.floor(Math.abs(car.wheelAng) * 0.29 / 100) % 1000).padStart(3, '0'), 128, 187);
  const a = ang(clamp(kmh, 0, 140));
  x.strokeStyle = '#ff6a1f'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(128 - Math.cos(a) * 18, 128 - Math.sin(a) * 18); x.lineTo(128 + Math.cos(a) * 94, 128 + Math.sin(a) * 94); x.stroke();
  x.beginPath(); x.arc(128, 128, 13, 0, 7); x.fillStyle = '#1b1c1f'; x.fill(); x.strokeStyle = '#777'; x.lineWidth = 2; x.stroke();
  speedoTex.needsUpdate = true;
}
const dashMats = {};
// ───── 1990s Maruti 800 cabin ─────
function paintCanvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; }
function std(opts) { const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide }, opts)); envMats.push(m); return m; }
let armRig = [];
function buildInterior(o) {
  const cab = new THREE.Group(); o.shell.add(cab);       // one group, so crash dents leave the cabin alone
  const add = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; (parent || cab).add(m); return m; };
  const box = (w, h, d, mat, x, y, z, parent) => { const m = add(carG.box, mat, x, y, z, parent); m.scale.set(w, h, d); return m; };
  const cyl = (r0, r1, len, mat, x, y, z, parent, seg) => add(new THREE.CylinderGeometry(r0, r1, len, seg || 16), mat, x, y, z, parent);
  const seg = (a, b, r0, r1, mat, parent) => { const d = b.clone().sub(a), m = add(new THREE.CylinderGeometry(r1, r0, d.length(), 12), mat, 0, 0, 0, parent); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const grain = paintCanvas(256, 256, (x) => { x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 5200; i++) { const g = 80 + Math.random() * 110 | 0; x.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')'; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, 0.6 + Math.random() * 1.6, 0, 7); x.fill(); } });
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(5, 5);
  const cloth = paintCanvas(256, 256, (x) => { x.fillStyle = '#6d6a66'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 256; i += 32) { x.fillStyle = '#54514f'; x.fillRect(i, 0, 9, 256); x.fillStyle = '#8a3f38'; x.fillRect(i + 14, 0, 2, 256); x.fillStyle = '#4a617c'; x.fillRect(i + 19, 0, 2, 256); } for (let i = 0; i < 9000; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.14)'; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); } });
  cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping; cloth.repeat.set(2, 2);
  const vinyl = std({ color: 0x3b3c3f, roughness: 0.72, bumpMap: grain, bumpScale: 0.0025 });
  const vinylLo = std({ color: 0x55565a, roughness: 0.78, bumpMap: grain, bumpScale: 0.002 });
  const black = std({ color: 0x151517, roughness: 0.55 });
  const wheelM = std({ color: 0x1c1d20, roughness: 0.42, bumpMap: grain, bumpScale: 0.001 });
  const chrome = std({ color: 0xd6d9de, metalness: 1, roughness: 0.22 });
  const fabric = std({ map: cloth, roughness: 0.97, bumpMap: grain, bumpScale: 0.0015 });
  const carpet = std({ color: 0x2b2825, roughness: 1, bumpMap: grain, bumpScale: 0.006 });
  const liner = std({ color: 0xbdb5a3, roughness: 0.95, bumpMap: grain, bumpScale: 0.0015 });
  const textPanel = (w, h, pw, ph, draw, x, y, z, tilt, glow) => { const tex = paintCanvas(pw, ph, draw); const m = add(new THREE.PlaneGeometry(w, h), glow ? new THREE.MeshBasicMaterial({ map: tex }) : std({ map: tex, roughness: 0.5 }), x, y, z); m.rotation.order = 'YXZ'; m.rotation.set(tilt || 0, Math.PI, 0); return m; };

  box(1.36, 0.04, 3.0, carpet, 0, 0.3, -0.2);
  // dashboard: one moulded shape with soft edges, padded top and a lower shelf
  add(extrudeProfile([[0.47, 0.955], [0.53, 0.995], [0.76, 1.0], [0.86, 0.97], [0.86, 0.8], [0.46, 0.84]], 1.38, 0.035), vinyl, 0, 0, 0);
  add(extrudeProfile([[0.47, 0.845], [0.86, 0.8], [0.86, 0.66], [0.6, 0.66], [0.49, 0.71]], 1.36, 0.025), vinylLo, 0, 0, 0);
  box(1.3, 0.008, 0.008, chrome, 0, 0.838, 0.452);
  // speedometer and fuel / temperature dials, set low in the dashboard face, under the line of sight
  const clusterFrom = cab.children.length;
  box(0.42, 0.21, 0.02, black, -0.36, 1.085, 0.592).rotation.x = 0.62;
  const sp = add(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: speedoTex, transparent: true }), -0.36, 1.087, 0.555); sp.rotation.order = 'YXZ'; sp.rotation.set(-0.62, Math.PI, 0);
  const dial = (label, lo, hi, v) => (x) => { x.fillStyle = '#0e0f11'; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill(); x.strokeStyle = '#b9bcc2'; x.lineWidth = 5; x.stroke(); x.strokeStyle = '#ece8da'; x.lineWidth = 3; for (let i = 0; i <= 4; i++) { const a = Math.PI * (1.15 + i * 0.175); x.beginPath(); x.moveTo(64 + Math.cos(a) * 50, 72 + Math.sin(a) * 50); x.lineTo(64 + Math.cos(a) * 40, 72 + Math.sin(a) * 40); x.stroke(); } x.fillStyle = '#ece8da'; x.font = '700 17px Arial'; x.textAlign = 'center'; x.fillText(lo, 24, 78); x.fillText(hi, 104, 78); x.fillText(label, 64, 104); const a = Math.PI * (1.15 + v * 0.7); x.strokeStyle = '#ff6a1f'; x.lineWidth = 4; x.beginPath(); x.moveTo(64, 72); x.lineTo(64 + Math.cos(a) * 44, 72 + Math.sin(a) * 44); x.stroke(); };
  textPanel(0.085, 0.085, 128, 128, dial('FUEL', 'E', 'F', 0.68), -0.215, 1.07, 0.56, -0.62, true);
  textPanel(0.085, 0.085, 128, 128, dial('TEMP', 'C', 'H', 0.42), -0.505, 1.07, 0.56, -0.62, true);
  { const g = new THREE.Group(), k = 0.66; g.scale.setScalar(k); g.position.set(-0.36 + 0.36 * k, 0.875 - 1.087 * k, 0.352 - 0.565 * k); for (const m of cab.children.slice(clusterFrom)) g.add(m); cab.add(g); }
  // centre stack: dash clock, cassette stereo, heater sliders, ash tray
  const ck = add(new THREE.PlaneGeometry(0.23, 0.1006), new THREE.MeshBasicMaterial({ map: clockTex }), 0.0, 1.056, 0.55); ck.rotation.order = 'YXZ'; ck.rotation.set(-0.45, Math.PI, 0);
  box(0.26, 0.125, 0.05, black, 0.0, 1.045, 0.585).rotation.x = 0.45;
  box(0.34, 0.25, 0.03, black, 0.0, 0.82, 0.462);
  textPanel(0.3, 0.09, 600, 180, (x) => { const g = x.createLinearGradient(0, 0, 0, 180); g.addColorStop(0, '#4a4c52'); g.addColorStop(1, '#1d1e22'); x.fillStyle = g; x.fillRect(0, 0, 600, 180); x.fillStyle = '#08090a'; x.fillRect(150, 26, 300, 46); x.fillStyle = '#ffb347'; x.fillRect(190, 96, 220, 36); x.fillStyle = '#2b1a00'; x.font = '700 24px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('FM 93.5 ▸▸ STEREO', 300, 115); x.fillStyle = '#d8dade'; x.font = '700 22px Arial'; x.fillText('PHILIPS  CASSETTE', 300, 49); for (let i = 0; i < 6; i++) { x.fillStyle = '#c9ccd2'; x.fillRect(152 + i * 51, 142, 42, 24); x.fillStyle = '#222'; x.fillText(['◂◂', '▸', '▸▸', '■', '⏏', 'AM'][i], 173 + i * 51, 155); } }, 0.0, 0.875, 0.443, 0, false);
  for (const sx of [-1, 1]) { const k = cyl(0.022, 0.024, 0.03, black, sx * 0.112, 0.875, 0.43); k.rotation.x = Math.PI / 2; box(0.003, 0.018, 0.003, chrome, sx * 0.112, 0.887, 0.413); }
  textPanel(0.28, 0.07, 560, 140, (x) => { x.fillStyle = '#242529'; x.fillRect(0, 0, 560, 140); x.fillStyle = '#e8e4d6'; x.font = '700 20px Arial'; x.textAlign = 'center'; [['FAN', 34], ['TEMP', 76], ['AIR', 118]].forEach(([n, y]) => { x.fillStyle = '#e8e4d6'; x.fillText(n, 50, y + 6); x.fillStyle = '#000'; x.fillRect(100, y - 4, 420, 8); x.fillStyle = '#d9472b'; x.fillRect(120 + y * 2.4, y - 14, 22, 28); }); }, 0.0, 0.78, 0.443, 0, false);
  // round air vents with slats
  for (const vx of [-0.62, 0.22, 0.61]) {
    const g = new THREE.Group(); g.position.set(vx, 0.908, 0.45); cab.add(g);
    add(new THREE.CircleGeometry(0.043, 28), black, 0, 0, 0.004, g);
    add(new THREE.TorusGeometry(0.046, 0.008, 10, 32), chrome, 0, 0, 0, g);
    for (let i = -2; i <= 2; i++) box(0.082 - Math.abs(i) * 0.01, 0.005, 0.012, vinylLo, 0, i * 0.015, -0.002, g);
    box(0.008, 0.022, 0.012, chrome, 0, 0, -0.01, g);
  }
  // glovebox with lock and chrome name
  for (const [w, h, x, y] of [[0.34, 0.004, 0.45, 0.825], [0.34, 0.004, 0.45, 0.715], [0.004, 0.11, 0.28, 0.77], [0.004, 0.11, 0.62, 0.77]]) box(w, h, 0.004, black, x, y, 0.47);
  cyl(0.014, 0.014, 0.014, chrome, 0.45, 0.8, 0.465).rotation.x = Math.PI / 2;
  textPanel(0.17, 0.028, 340, 56, (x) => { x.fillStyle = '#3b3c3f'; x.fillRect(0, 0, 340, 56); x.fillStyle = '#e3e6ea'; x.font = 'italic 800 38px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('MARUTI 800', 170, 30); }, 0.45, 0.87, 0.425, 0, false);
  // gear lever with leather boot and numbered knob, handbrake
  box(0.22, 0.2, 0.75, vinylLo, 0, 0.4, 0.14);
  add(new THREE.LatheGeometry([[0.075, 0], [0.058, 0.022], [0.063, 0.03], [0.044, 0.052], [0.048, 0.06], [0.026, 0.085], [0.016, 0.095]].map((p) => new THREE.Vector2(p[0], p[1])), 24), black, 0, 0.5, 0.08);
  seg(V(0, 0.58, 0.08), V(0, 0.72, 0.01), 0.011, 0.011, chrome);
  add(new THREE.SphereGeometry(0.033, 20, 16), black, 0, 0.74, 0.0).scale.y = 0.85;
  const kn = add(new THREE.CircleGeometry(0.024, 24), std({ map: paintCanvas(128, 128, (x) => { x.fillStyle = '#111'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#eee'; x.fillStyle = '#eee'; x.lineWidth = 4; x.font = '700 24px Arial'; x.textAlign = 'center'; x.beginPath(); for (const px of [34, 64, 94]) { x.moveTo(px, 42); x.lineTo(px, 88); } x.moveTo(34, 65); x.lineTo(94, 65); x.stroke(); [['1', 34, 32], ['3', 64, 32], ['R', 94, 112], ['2', 34, 112], ['4', 64, 112]].forEach(([n, a, b]) => x.fillText(n, a, b)); }) }), 0, 0.7685, 0.0); kn.rotation.set(-Math.PI / 2, 0, Math.PI);
  seg(V(0.02, 0.5, -0.3), V(0.02, 0.63, -0.06), 0.02, 0.018, black); add(new THREE.SphereGeometry(0.02, 12, 10), chrome, 0.02, 0.632, -0.056);
  // seats: rounded cushions in striped cloth, headrests on chrome stalks
  const cushion = (w, h, d, r, x, y, z) => { const sh = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; sh.moveTo(-a, -h / 2); sh.lineTo(a, -h / 2); sh.quadraticCurveTo(w / 2, -h / 2, w / 2, -b); sh.lineTo(w / 2, b); sh.quadraticCurveTo(w / 2, h / 2, a, h / 2); sh.lineTo(-a, h / 2); sh.quadraticCurveTo(-w / 2, h / 2, -w / 2, b); sh.lineTo(-w / 2, -b); sh.quadraticCurveTo(-w / 2, -h / 2, -a, -h / 2); const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.022, bevelOffset: -0.022, bevelSegments: 4, curveSegments: 8 }); g.translate(0, 0, -d / 2); return add(g, fabric, x, y, z); };
  for (const sx of [-1, 1]) {
    cushion(0.5, 0.5, 0.09, 0.09, sx * 0.36, 0.52, -0.42).rotation.x = Math.PI / 2;
    const bk = cushion(0.48, 0.6, 0.08, 0.14, sx * 0.36, 0.85, -0.7); bk.rotation.x = -0.12;
    const hr = cushion(0.22, 0.14, 0.06, 0.05, sx * 0.36, 1.23, -0.75);
    const posts = [-0.05, 0.05].map((dx) => cyl(0.006, 0.006, 0.1, chrome, sx * 0.36 + dx, 1.155, -0.735));
    (o.frontSeats || (o.frontSeats = [])).push(bk, hr, ...posts);
  }
  cushion(1.3, 0.5, 0.1, 0.1, 0, 0.52, -1.18).rotation.x = Math.PI / 2; cushion(1.3, 0.55, 0.08, 0.16, 0, 0.86, -1.46);
  // doors: panel, armrest, pull handle and hand-wound window crank
  for (const sx of [-1, 1]) {
    box(0.05, 0.64, 2.5, vinylLo, sx * 0.640, 0.66, -0.2); box(0.012, 0.3, 1.5, fabric, sx * 0.612, 0.68, -0.2);
    box(0.08, 0.05, 0.6, vinyl, sx * 0.590, 0.74, -0.15); box(0.02, 0.035, 0.13, chrome, sx * 0.605, 0.9, 0.12);
    cyl(0.028, 0.028, 0.02, chrome, sx * 0.602, 0.62, 0.18).rotation.z = Math.PI / 2;
    seg(V(sx * 0.595, 0.62, 0.18), V(sx * 0.595, 0.565, 0.11), 0.008, 0.008, chrome); add(new THREE.SphereGeometry(0.018, 10, 8), black, sx * 0.580, 0.565, 0.11);
    box(0.012, 0.012, 1.9, black, sx * 0.615, 0.995, -0.4);
  }
  // roof lining, sun visors, mirror, garland, little idol, wipers
  box(1.3, 0.012, 1.35, liner, 0, 1.385, -0.55);
  for (const sx of [-1, 1]) { const v = box(0.46, 0.03, 0.14, liner, sx * 0.36, 1.362, 0.17); v.rotation.x = 0.16; }
  cyl(0.006, 0.006, 0.07, black, 0, 1.345, 0.42); box(0.21, 0.065, 0.028, black, 0, 1.3, 0.42); box(0.19, 0.048, 0.004, chrome, 0, 1.3, 0.403);
  const idol = add(new THREE.ConeGeometry(0.028, 0.06, 12), std({ color: 0xc99a2a, metalness: 0.8, roughness: 0.35 }), 0.2, 1.035, 0.68); add(new THREE.SphereGeometry(0.014, 10, 8), idol.material, 0.2, 1.075, 0.68);
  for (const wx of [-0.15, 0.35]) { const w = box(0.42, 0.012, 0.012, black, wx, 1.015, 0.775); w.rotation.z = wx < 0 ? 0.12 : -0.05; }
  const garland = new THREE.Group(); garland.position.set(0.13, 1.28, 0.42); cab.add(garland);
  const petal = [std({ color: 0xf07d00, roughness: 0.9 }), std({ color: 0xf2b400, roughness: 0.9 })];
  for (let i = 0; i < 5; i++) add(new THREE.DodecahedronGeometry(0.016, 1), petal[i % 2], Math.sin(i) * 0.005, -0.024 * i - 0.04, 0, garland);
  o.garland = garland;
  // steering column, stalks, ignition key, two-spoke wheel
  seg(V(-0.36, 0.95, 0.33), V(-0.36, 0.78, 0.6), 0.032, 0.045, black);
  for (const sx of [-1, 1]) { seg(V(-0.36, 0.925, 0.37), V(-0.36 + sx * 0.17, 0.945, 0.37), 0.009, 0.008, black); add(new THREE.SphereGeometry(0.012, 10, 8), black, -0.36 + sx * 0.17, 0.945, 0.37); }
  box(0.008, 0.03, 0.018, chrome, -0.29, 0.875, 0.4); add(new THREE.TorusGeometry(0.014, 0.003, 8, 16), chrome, -0.29, 0.846, 0.4);
  // upright two-spoke wheel: grip-moulded rim, stitching, tapered spokes, horn pad with screws
  const sw = new THREE.Group(); sw.position.set(-0.36, 0.95, 0.32); cab.add(sw); o.steerWheel = sw;
  const hands = new THREE.Group(); hands.position.copy(sw.position); cab.add(hands); o.hands = hands;
  const rimM = std({ color: 0x17181b, roughness: 0.36, bumpMap: grain, bumpScale: 0.0025 }), stitch = std({ color: 0xb9ab8c, roughness: 0.8 });
  add(new THREE.TorusGeometry(0.165, 0.0175, 22, 96), rimM, 0, 0, 0, sw);
  for (let n = 0; n < 72; n++) { const a = n / 72 * Math.PI * 2, st = box(0.0022, 0.009, 0.0016, stitch, Math.cos(a) * 0.15, Math.sin(a) * 0.15, -0.0095, sw); st.rotation.z = a + 0.5; }
  for (let n = 0; n < 22; n++) { const a = Math.PI * (1.12 + n / 21 * 0.76); add(new THREE.SphereGeometry(0.0062, 8, 6), rimM, Math.cos(a) * 0.149, Math.sin(a) * 0.149, 0.004, sw); }   // finger ridges
  box(0.012, 0.012, 0.004, std({ color: 0xc9a227, metalness: 0.8, roughness: 0.3 }), 0, 0.165, -0.0175, sw);   // straight-ahead mark
  for (const sx of [-1, 1]) {
    const sh = new THREE.Shape(); sh.moveTo(sx * 0.04, 0.012); sh.quadraticCurveTo(sx * 0.1, -0.004, sx * 0.155, -0.008); sh.lineTo(sx * 0.15, -0.05); sh.quadraticCurveTo(sx * 0.09, -0.044, sx * 0.035, -0.048); sh.closePath();
    add(new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 3 }), rimM, 0, 0, -0.008, sw);
    box(0.05, 0.004, 0.003, chrome, sx * 0.098, -0.026, -0.016, sw).rotation.z = -sx * 0.18;
  }
  const pad = cushion(0.135, 0.088, 0.024, 0.03, 0, 0, 0); pad.material = rimM; sw.add(pad); pad.position.set(0, -0.016, -0.01);
  for (const [bx, by] of [[-0.052, 0.014], [0.052, 0.014], [-0.052, -0.046], [0.052, -0.046]]) add(new THREE.CircleGeometry(0.004, 10), chrome, bx, by, -0.037, sw).rotation.y = Math.PI;
  const horn = add(new THREE.CircleGeometry(0.024, 28), std({ map: paintCanvas(128, 128, (x) => { x.fillStyle = '#d5d8dd'; x.beginPath(); x.arc(64, 64, 64, 0, 7); x.fill(); x.fillStyle = '#a3141c'; x.font = 'italic 900 92px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('S', 64, 68); }), roughness: 0.3, metalness: 0.4 }), 0, -0.016, -0.0385, sw); horn.rotation.y = Math.PI;

  /* ── taxi details ── */
  // fare meter with a FOR HIRE flag
  const meterCv = document.createElement('canvas'); meterCv.width = 256; meterCv.height = 128; o.meterCv = meterCv; o.meterTex = new THREE.CanvasTexture(meterCv); o.meterKey = '';
  box(0.17, 0.1, 0.07, black, 0.34, 1.05, 0.62); box(0.18, 0.008, 0.08, chrome, 0.34, 1.104, 0.62); seg(V(0.34, 1.0, 0.64), V(0.34, 0.985, 0.66), 0.012, 0.016, chrome);
  add(new THREE.PlaneGeometry(0.15, 0.075), new THREE.MeshBasicMaterial({ map: o.meterTex }), 0.34, 1.05, 0.583).rotation.y = Math.PI;
  // stickers and licence card
  textPanel(0.13, 0.038, 390, 114, (x) => { x.fillStyle = '#c8141d'; x.fillRect(0, 0, 390, 114); x.fillStyle = '#ffe27a'; x.font = '800 66px "Nirmala UI","Mangal",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('जय माता दी', 195, 62); }, 0.47, 0.93, 0.424, 0, false);
  textPanel(0.075, 0.098, 190, 248, (x) => { x.fillStyle = '#f3efe2'; x.fillRect(0, 0, 190, 248); x.fillStyle = '#1f4e9a'; x.fillRect(0, 0, 190, 46); x.fillStyle = '#fff'; x.font = '700 22px Arial'; x.textAlign = 'center'; x.fillText('DELHI TAXI', 95, 31); x.fillStyle = '#b98663'; x.beginPath(); x.arc(95, 105, 34, 0, 7); x.fill(); x.fillStyle = '#222'; x.beginPath(); x.arc(95, 92, 34, Math.PI, 0); x.fill(); x.fillRect(75, 118, 40, 8); x.fillStyle = '#222'; x.font = '700 20px Arial'; x.fillText('DL 1T 0800', 95, 180); x.fillText('BADGE 4821', 95, 215); }, -0.585, 0.9, 0.43, 0, false);
  // defroster slots, screws, speaker grille
  for (const dx of [-0.42, -0.14, 0.14, 0.42]) for (let n = 0; n < 5; n++) box(0.014, 0.003, 0.07, black, dx - 0.05 + n * 0.025, 1.002, 0.7);
  for (const [bx, by] of [[-0.65, 0.945], [-0.08, 0.945], [0.65, 0.945], [-0.65, 0.73], [0.65, 0.73]]) add(new THREE.CircleGeometry(0.006, 12), chrome, bx, by, 0.444).rotation.y = Math.PI;
  for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) add(new THREE.CircleGeometry(0.0055, 8), black, 0.36 + c * 0.022, 0.665 + r * 0.018, 0.462).rotation.y = Math.PI;
  // pedals, ribbed floor mats, seat belts, door lock knobs, roof lamp
  for (const [px, w, h] of [[-0.49, 0.06, 0.09], [-0.37, 0.07, 0.09], [-0.24, 0.045, 0.14]]) { seg(V(px, 0.62, 0.72), V(px, 0.46, 0.62), 0.008, 0.008, chrome); const p = box(w, h, 0.016, black, px, 0.45, 0.61); p.rotation.x = 0.5; for (let n = -2; n <= 2; n++) box(w * 0.85, 0.005, 0.006, chrome, 0, n * h * 0.17, -0.01, p); }
  for (const sx of [-1, 1]) { for (let n = 0; n < 9; n++) box(0.42, 0.008, 0.022, black, sx * 0.36, 0.322, -0.15 + n * 0.055);
    seg(V(sx * 0.6, 1.3, -0.66), V(sx * 0.53, 0.58, -0.55), 0.016, 0.016, black); box(0.05, 0.07, 0.025, std({ color: 0xc7342a, roughness: 0.5 }), sx * 0.17, 0.6, -0.5);
    cyl(0.008, 0.008, 0.035, chrome, sx * 0.617, 1.015, -0.55); }
  cyl(0.05, 0.05, 0.015, std({ color: 0xfff4d2, emissive: 0x554422, roughness: 0.4 }), 0, 1.372, -0.35);
  buildHands(cab, hands, { add, box, seg, V });
  o.eye = new THREE.Vector3(-0.36, 1.2, -0.42);
}
// hands with four fingers wrapped round the rim and a thumb; forearms follow them as the wheel turns
function buildHands(cab, sw, k) {
  const { add, box, seg, V } = k;
  const skin = std({ color: 0xa96f4c, roughness: 0.58 }), nail = std({ color: 0xc99585, roughness: 0.3 }), shirt = std({ color: 0x9fb4cc, roughness: 0.92 });
  const tube = (pts, r, mat, parent) => { const curve = new THREE.CatmullRomCurve3(pts); add(new THREE.TubeGeometry(curve, 24, r, 10), mat, 0, 0, 0, parent); for (const p of [pts[0], pts[pts.length - 1]]) add(new THREE.SphereGeometry(r, 10, 8), mat, p.x, p.y, p.z, parent); };
  const R = 0.165;
  armRig = [-1, 1].map((side) => {          // -1 is the driver's right hand, +1 the left
    const th = side > 0 ? 0.42 : Math.PI - 0.42, up = side > 0 ? 1 : -1;
    const at = (dAng, rad, z) => V(Math.cos(th + dAng * up) * (R + rad), Math.sin(th + dAng * up) * (R + rad), z);
    [-0.2, -0.065, 0.07, 0.2].forEach((d, i) => {
      const r = [0.0082, 0.0094, 0.0092, 0.0085][3 - i];
      tube([at(d * 0.85, -0.022, -0.028), at(d, 0.004, -0.031), at(d, 0.029, -0.006), at(d, 0.021, 0.021), at(d, -0.004, 0.028)], r, skin, sw);
      for (const [rad, z] of [[0.004, -0.031], [0.029, -0.006]]) { const p = at(d, rad, z); add(new THREE.SphereGeometry(r * 1.12, 10, 8), skin, p.x, p.y, p.z, sw); }
    });
    tube([at(-0.13, -0.052, -0.038), at(0.06, -0.036, -0.036), at(0.24, -0.021, -0.021), at(0.34, -0.019, -0.006)], 0.0105, skin, sw);
    const tip = at(0.34, -0.019, -0.016); add(new THREE.SphereGeometry(0.0065, 10, 8), nail, tip.x, tip.y, tip.z, sw).scale.z = 0.5;
    const pc = at(-0.04, -0.03, -0.035), palm = add(new THREE.SphereGeometry(1, 24, 18), skin, pc.x, pc.y, pc.z, sw); palm.scale.set(0.036, 0.04, 0.019); palm.rotation.z = th;
    const wrist = at(-0.14, -0.072, -0.048);
    seg(pc, wrist, 0.028, 0.026, skin, sw);
    // forearm in its own group: built along +Y from the elbow, then aimed at the wrist each frame
    const arm = new THREE.Group(); cab.add(arm); const elbow = V(-0.36 + side * 0.25, 0.73, -0.2); arm.position.copy(elbow);
    const lathe = (pts, mat) => add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), 24), mat, 0, 0, 0, arm);
    lathe([[0.001, 0.14], [0.046, 0.16], [0.043, 0.5], [0.033, 0.78], [0.0245, 0.95], [0.0255, 1.0], [0.001, 1.02]], skin);
    lathe([[0.001, -0.05], [0.055, 0], [0.052, 0.3], [0.05, 0.42], [0.057, 0.425], [0.057, 0.49], [0.044, 0.5]], shirt);
    if (side > 0) {     // wristwatch on the left arm
      add(new THREE.TorusGeometry(0.029, 0.007, 10, 28).rotateX(Math.PI / 2), std({ color: 0x3a2616, roughness: 0.6 }), 0, 0.9, 0, arm);
      add(new THREE.CylinderGeometry(0.019, 0.019, 0.008, 20).rotateX(Math.PI / 2), std({ color: 0xd9b45a, metalness: 0.9, roughness: 0.3 }), 0, 0.9, -0.033, arm);
      add(new THREE.CircleGeometry(0.015, 20).rotateY(Math.PI), std({ color: 0xf4f1e6, roughness: 0.2 }), 0, 0.9, -0.0375, arm);
    }
    return { arm, elbow, wrist, sw };
  });
  poseArms();
}
const _wr = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
function poseArms() {
  for (const a of armRig) { _wr.copy(a.wrist).applyQuaternion(a.sw.quaternion).add(a.sw.position).sub(a.elbow); const len = _wr.length(); a.arm.quaternion.setFromUnitVectors(_UP, _wr.normalize()); a.arm.scale.set(1, len, 1); }
}

const autoG = {
  body: extrudeProfile([[-1.25, 0.45], [-1.2, 1.0], [0.45, 1.0], [0.9, 1.05], [1.22, 0.82], [1.28, 0.55], [1.0, 0.42]], 1.34, 0.14),
  cab: extrudeProfile([[-1.18, 0.98], [-1.14, 1.68], [-0.7, 1.7], [-0.55, 1.0]], 1.3, 0.07),
  hood: extrudeProfile([[-1.22, 1.66], [-1.05, 1.82], [-0.4, 1.9], [0.3, 1.84], [0.55, 1.68], [0.2, 1.72], [-0.4, 1.77], [-1.0, 1.72]], 1.36, 0.04),
  bus: extrudeProfile([[-5.3, 0.65], [-5.3, 2.9], [-5.0, 3.22], [4.7, 3.25], [5.15, 3.0], [5.32, 1.9], [5.32, 0.65]], 2.6, 0.2)
};
function buildAuto(color) {
  const root = new THREE.Group(); const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; root.add(m); return m; };
  add(autoG.body, paintMat(0x2e8b4f), 0, 0, 0); add(autoG.cab, paintMat(0xe8c21c), 0, 0, 0); add(autoG.hood, lam(0x151515), 0, 0, 0);
  add(carG.box, glassMat, 0, 1.38, 0.47).scale.set(1.2, 0.62, 0.04);
  add(carG.box, headMat, 0, 0.75, 1.27).scale.set(0.3, 0.2, 0.05);
  add(carG.box, tailMat, 0.4, 0.8, -1.26).scale.set(0.2, 0.14, 0.04);
  const wheels = [];
  for (const [wx, wz] of [[0, 1.0], [0.62, -0.85], [-0.62, -0.85]]) {
    const piv = new THREE.Group(); piv.position.set(wx, 0.28, wz); root.add(piv); const spin = new THREE.Group(); piv.add(spin);
    const w = new THREE.Mesh(carG.wheel, rubberMat); w.castShadow = true; spin.add(w); wheels.push({ piv, spin, front: false });
  }
  return { root, wheels, shell: root };
}
function buildBus() {
  const root = new THREE.Group(); const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; root.add(m); return m; };
  add(autoG.bus, paintMat(0x2c8a4e), 0, 0, 0);
  add(carG.box, lam(0xf2f2ea), 0, 0.95, 0).scale.set(2.62, 0.5, 10.62);
  const bw = new THREE.MeshLambertMaterial({ color: 0x1c2733, emissive: 0xffe9a8, emissiveIntensity: 0 }); nightEmissiveMats.push({ mat: bw, k: 0.6 });
  add(carG.box, bw, 0, 2.3, 0).scale.set(2.64, 1.0, 9.2);
  add(carG.box, glassMat, 0, 2.2, 5.31).scale.set(2.2, 1.3, 0.04);
  add(carG.box, headMat, 0.9, 0.9, 5.32).scale.set(0.4, 0.25, 0.05); add(carG.box, headMat, -0.9, 0.9, 5.32).scale.set(0.4, 0.25, 0.05);
  add(carG.box, tailMat, 0.9, 1.0, -5.32).scale.set(0.4, 0.25, 0.05); add(carG.box, tailMat, -0.9, 1.0, -5.32).scale.set(0.4, 0.25, 0.05);
  const wheels = [];
  for (const [wx, wz] of [[1.2, 3.2], [-1.2, 3.2], [1.2, -3.0], [-1.2, -3.0]]) {
    const piv = new THREE.Group(); piv.position.set(wx, 0.5, wz); piv.scale.set(1.6, 1.6, 1.6); root.add(piv); const spin = new THREE.Group(); piv.add(spin);
    const w = new THREE.Mesh(carG.wheel, rubberMat); w.castShadow = true; spin.add(w); wheels.push({ piv, spin, front: false });
  }
  return { root, wheels, shell: root };
}

function buildBike(color) {
  const root = new THREE.Group(); const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; root.add(m); return m; };
  add(carG.box, lam(color), 0, 0.66, 0.05).scale.set(0.3, 0.3, 0.7);
  add(carG.box, lam(0x151515), 0, 0.62, -0.55).scale.set(0.3, 0.1, 0.7);
  add(carG.box, lam(0x222222), 0, 0.95, 0.5).scale.set(0.55, 0.05, 0.06);
  add(carG.box, headMat, 0, 0.84, 0.72).scale.set(0.2, 0.17, 0.1);
  add(carG.box, tailMat, 0, 0.72, -0.95).scale.set(0.14, 0.09, 0.05);
  const rg = makeHuman(Object.assign(humanSpec(false, Math.random), { turban: false, h: 1 }));
  rg.pelvis.position.set(0, 0.76, -0.38); rg.torso.rotation.x = 0.28;
  for (const [k, s] of [['L', 1], ['R', -1]]) { rg['leg' + k].rotation.set(-1.38, 0, s * 0.12); rg['shin' + k].rotation.x = 1.3; rg['arm' + k].rotation.x = -1.0; rg['fore' + k].rotation.x = -0.35; }
  root.add(rg.root);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), paintMat(mpick([0x111111, 0xdddddd, 0xc0392b, 0x2a6fb0]))); helmet.position.set(0, 0.06, -0.012); helmet.scale.set(1, 0.95, 1.05); rg.head.add(helmet);
  const wheels = [];
  for (const wz of [0.72, -0.78]) { const piv = new THREE.Group(); piv.position.set(0, 0.3, wz); root.add(piv); const spin = new THREE.Group(); piv.add(spin); const w = new THREE.Mesh(carG.wheel, rubberMat); w.scale.set(0.55, 1.05, 1.05); w.castShadow = true; spin.add(w); wheels.push({ piv, spin, front: false }); }
  return { root, wheels, shell: root };
}
function buildTruck() {
  const root = new THREE.Group(); const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; root.add(m); return m; };
  add(carG.box, lam(mpick([0xd84a2a, 0x2a6fb0, 0xe0a020, 0x2e8b4f])), 0, 1.6, 2.5).scale.set(2.3, 2.0, 1.9);
  add(carG.box, glassMat, 0, 2.0, 3.47).scale.set(2.0, 0.8, 0.04);
  add(carG.box, lam(0x222226), 0, 0.7, 0).scale.set(2.2, 0.35, 7.4);
  add(carG.box, lam(mpick([0xd9a441, 0x3e7cb1, 0xb5503c, 0x8a8f94])), 0, 2.0, -1.0).scale.set(2.45, 2.2, 4.8);
  add(carG.box, headMat, 0.7, 1.0, 3.48).scale.set(0.4, 0.2, 0.05); add(carG.box, headMat, -0.7, 1.0, 3.48).scale.set(0.4, 0.2, 0.05);
  add(carG.box, tailMat, 0.8, 0.9, -3.45).scale.set(0.35, 0.2, 0.05); add(carG.box, tailMat, -0.8, 0.9, -3.45).scale.set(0.35, 0.2, 0.05);
  const wheels = [];
  for (const [wx, wz] of [[1.1, 2.5], [-1.1, 2.5], [1.1, -1.8], [-1.1, -1.8], [1.1, -3.0], [-1.1, -3.0]]) { const piv = new THREE.Group(); piv.position.set(wx, 0.45, wz); piv.scale.set(1.5, 1.5, 1.5); root.add(piv); const spin = new THREE.Group(); piv.add(spin); const w = new THREE.Mesh(carG.wheel, rubberMat); w.castShadow = true; spin.add(w); wheels.push({ piv, spin, front: false }); }
  return { root, wheels, shell: root };
}
// ─── AI traffic ───
const vehicles = [];
let vid = 0;
function spawnVehicle(initial) {
  const r = Math.random(); let type, b, color, len, w, circ, cruise;
  if (r < 0.34) { type = 'car'; color = mpick([0xe8e6dc, 0xd8d8d8, 0xb23a2e, 0x2e5aa6, 0x1c1c1e, 0x9aa3a8, 0xc9b27a, 0x3b7a4a, 0xf0f0f0, 0x7d3b3b]); b = buildMaruti(color, false, { stripe: Math.random() < 0.25 }); len = 3.5; w = 1.5; circ = [[1.0, 0.85], [-1.0, 0.85]]; cruise = 9 + Math.random() * 6; }
  else if (r < 0.55) { type = 'auto'; b = buildAuto(); len = 2.7; w = 1.35; circ = [[0.5, 0.8], [-0.6, 0.8]]; cruise = 7 + Math.random() * 4; }
  else if (r < 0.80) { type = 'bike'; b = buildBike(mpick([0x1c1c1e, 0xb23a2e, 0x2e5aa6, 0x9aa3a8, 0xe8e6dc])); len = 2.0; w = 0.8; circ = [[0.5, 0.42], [-0.5, 0.42]]; cruise = 11 + Math.random() * 6; }
  else if (r < 0.91) { type = 'truck'; b = buildTruck(); len = 7.6; w = 2.5; circ = [[2.4, 1.3], [0.2, 1.3], [-2.2, 1.3]]; cruise = 7 + Math.random() * 3; }
  else { type = 'bus'; b = buildBus(); len = 10.6; w = 2.6; circ = [[3.6, 1.45], [0, 1.45], [-3.6, 1.45]]; cruise = 7 + Math.random() * 3; }
  const axis = Math.random() < 0.5 ? 'x' : 'z', j = Math.floor(Math.random() * 10), d = Math.random() < 0.5 ? 1 : -1;
  const v = { id: vid++, type, b, len, w, circ, cruise, axis, line: roadC(j), j, d, s: (Math.random() * 2 - 1) * 480, lat: 0, speed: cruise * 0.7, h: 0, blockedT: 0, ghost: 0, lastKey: '' };
  v.lat = axis === 'x' ? -LANE * d : LANE * d;
  v.h = axis === 'x' ? (d > 0 ? Math.PI / 2 : -Math.PI / 2) : (d > 0 ? 0 : Math.PI);
  scene.add(b.root);
  vehPos(v, tmpP); b.root.position.set(tmpP[0], 0.2, tmpP[1]); b.root.rotation.y = v.h;
  vehicles.push(v); return v;
}
const tmpP = [0, 0];
function vehPos(v, out) { if (v.axis === 'x') { out[0] = v.s; out[1] = v.line + v.lat; } else { out[0] = v.line + v.lat; out[1] = v.s; } }

// ─── people: jointed figures with faces and clothes ───
const HG = (() => {
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg || 14);
  const limb = (r0, r1, len) => lathe([[0.001, -len - r1 * 0.5], [r1, -len], [(r0 + r1) / 2 * 1.04, -len * 0.55], [r0, -len * 0.1], [r0 * 0.8, 0.02], [0.001, r0 * 0.6]], 10);
  return {
    torso: lathe([[0.001, -0.02], [0.135, 0], [0.128, 0.14], [0.168, 0.33], [0.182, 0.45], [0.15, 0.52], [0.065, 0.565], [0.001, 0.57]]).scale(1, 1, 0.66),
    hips: lathe([[0.001, -0.12], [0.1, -0.09], [0.145, 0], [0.136, 0.07], [0.001, 0.08]]).scale(1, 1, 0.72),
    neck: new THREE.CylinderGeometry(0.045, 0.052, 0.11, 10),
    head: new THREE.SphereGeometry(0.112, 22, 18).scale(0.93, 1.16, 1),
    nose: new THREE.ConeGeometry(0.018, 0.05, 8).rotateX(0.35),
    hair: new THREE.SphereGeometry(0.12, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.97, 1.16, 1.04).rotateX(-0.38),
    longHair: new THREE.SphereGeometry(0.1, 14, 10).scale(1.05, 1.7, 0.62),
    turban: new THREE.SphereGeometry(0.135, 18, 12).scale(1, 0.72, 1.1),
    upperArm: limb(0.055, 0.04, 0.27), forearm: limb(0.04, 0.027, 0.25), hand: new THREE.SphereGeometry(0.038, 10, 8).scale(0.7, 1.35, 1),
    thigh: limb(0.085, 0.056, 0.42), shin: limb(0.056, 0.038, 0.42),
    shoe: new THREE.SphereGeometry(0.065, 12, 8).scale(0.85, 0.6, 1.8),
    skirt: lathe([[0.001, -0.72], [0.235, -0.72], [0.205, -0.45], [0.168, -0.15], [0.138, 0.06], [0.001, 0.07]], 18).scale(1, 1, 0.8)
  };
})();
const faceMap = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 256);
  const cx = 128; for (const s of [-1, 1]) { x.fillStyle = '#f4f4f4'; x.beginPath(); x.ellipse(cx + s * 23, 118, 11, 6, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = '#1a0f0a'; x.beginPath(); x.arc(cx + s * 23, 118, 5.5, 0, Math.PI * 2); x.fill(); x.fillRect(cx + s * 23 - 14, 101, 28, 6); }
  x.fillStyle = 'rgba(120,60,50,0.25)'; x.fillRect(cx - 4, 122, 8, 28); x.fillStyle = '#9a4a48'; x.beginPath(); x.ellipse(cx, 168, 17, 5.5, 0, 0, Math.PI * 2); x.fill();
  return new THREE.CanvasTexture(c); })();
const SKIN = ['#c58c62', '#a9714b', '#d9a47c', '#8d5a3a', '#b57e55'];
const SHIRTS = ['#e8e4da', '#2a6fb0', '#8c2f39', '#4a7c59', '#c9a227', '#33415c', '#d5dbe1', '#7a4f7c', '#5b8ab5'];
const KURTAS = ['#c0392b', '#8e44ad', '#16807a', '#d68910', '#d35498', '#2e6f9e', '#e0b03a', '#7b9a3a'];
const PANTS = ['#23262e', '#3b4a63', '#5a5248', '#2f3b33', '#6b6f76', '#2b3a55'];
function humanSpec(female, r) {
  const p = (a) => a[Math.floor(r() * a.length)]; const turban = !female && r() < 0.12;
  return { female, turban, skin: p(SKIN), top: female ? p(KURTAS) : p(SHIRTS), bottom: female ? p(KURTAS) : p(PANTS), hair: r() < 0.12 ? '#8d8a86' : '#14100e', cap: p(['#c0392b', '#1f4e8c', '#e08a1e', '#111111', '#7a1f5c']), shoe: p(['#1c1a19', '#4a2e1c', '#2b2b2b', '#d9d6cf']), h: (female ? 0.94 : 1.0) * (0.95 + r() * 0.09) };
}
// part list: [name, geometry, joint names, colour of spec, visible]
const HPARTS = [
  ['torso', HG.torso, ['torso'], (p) => p.top], ['hips', HG.hips, ['pelvis'], (p) => p.female ? p.top : p.bottom], ['neck', HG.neck, ['neck'], (p) => p.skin],
  ['head', HG.head, ['head'], (p) => p.skin, null, true], ['nose', HG.nose, ['nose'], (p) => p.skin], ['hair', HG.hair, ['head'], (p) => p.hair, (p) => !p.turban],
  ['longHair', HG.longHair, ['back'], (p) => p.hair, (p) => p.female], ['turban', HG.turban, ['crown'], (p) => p.cap, (p) => p.turban],
  ['upperArm', HG.upperArm, ['armL', 'armR'], (p) => p.top], ['forearm', HG.forearm, ['foreL', 'foreR'], (p) => p.skin], ['hand', HG.hand, ['handL', 'handR'], (p) => p.skin],
  ['thigh', HG.thigh, ['legL', 'legR'], (p) => p.bottom], ['shin', HG.shin, ['shinL', 'shinR'], (p) => p.bottom], ['shoe', HG.shoe, ['footL', 'footR'], (p) => p.shoe],
  ['skirt', HG.skirt, ['pelvis'], (p) => p.top, (p) => p.female]
];
const partMat = (isHead, color) => new THREE.MeshLambertMaterial(isHead ? { color, map: faceMap } : { color });
function makeSkeleton() {
  const j = {}; const n = (name, parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); if (parent) parent.add(o); j[name] = o; return o; };
  n('root', null, 0, 0, 0); n('pelvis', j.root, 0, 0.93, 0); n('torso', j.pelvis, 0, 0.02, 0); n('neck', j.torso, 0, 0.59, 0); n('head', j.torso, 0, 0.73, 0.005);
  n('nose', j.head, 0, -0.005, 0.115); n('back', j.head, 0, -0.08, -0.075); n('crown', j.head, 0, 0.085, -0.01);
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    n('arm' + k, j.torso, s * 0.2, 0.47, 0).rotation.z = s * 0.09; n('fore' + k, j['arm' + k], 0, -0.28, 0); n('hand' + k, j['fore' + k], 0, -0.29, 0);
    n('leg' + k, j.pelvis, s * 0.082, -0.03, 0); n('shin' + k, j['leg' + k], 0, -0.43, 0); n('foot' + k, j['shin' + k], 0, -0.43, 0.045);
  }
  return j;
}
function walkPose(j, ph, amp) {
  const s = Math.sin(ph), c = Math.cos(ph);
  j.legL.rotation.x = s * 0.48 * amp; j.legR.rotation.x = -s * 0.48 * amp;
  j.shinL.rotation.x = Math.max(0, c) * 0.85 * amp; j.shinR.rotation.x = Math.max(0, -c) * 0.85 * amp;
  j.armL.rotation.x = -s * 0.42 * amp; j.armR.rotation.x = s * 0.42 * amp;
  j.foreL.rotation.x = -0.18 - Math.max(0, s) * 0.3 * amp; j.foreR.rotation.x = -0.18 - Math.max(0, -s) * 0.3 * amp;
  j.pelvis.position.y = 0.93 + Math.abs(c) * 0.03 * amp;
}
function makeHuman(spec) {
  const j = makeSkeleton(), mats = {};
  for (const [name, geo, joints, col, vis, isHead] of HPARTS) {
    if (vis && !vis(spec)) continue; const c = col(spec), key = (isHead ? 'h' : '') + c; const mat = mats[key] || (mats[key] = partMat(isHead, c));
    for (const jn of joints) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; j[jn].add(m); }
  }
  j.root.scale.setScalar(spec.h); return j;
}
const peds = [];
{
  for (let i = 0; i < 160; i++) { const b = blocks[Math.floor(rnd() * blocks.length)]; const spec = humanSpec(rnd() < 0.42, rnd); const age = rnd(); if (age < 0.13) { spec.h = 0.64; spec.turban = false; } else if (age < 0.26) spec.hair = '#dcd9d3'; peds.push({ b, side: Math.floor(rnd() * 4), off: 45.0 + rr(-1, 1), p: rr(-40, 40), dir: rnd() < 0.5 ? 1 : -1, sp: rr(0.9, 1.5), ph: rnd() * 6.28, spec }); }
  peds.sk = makeSkeleton(); const cc = new THREE.Color();
  peds.meshes = HPARTS.map(([name, geo, joints, col, vis, isHead]) => {
    const m = new THREE.InstancedMesh(geo, partMat(isHead, 0xffffff), peds.length * joints.length);
    peds.forEach((p, i) => joints.forEach((jn, k) => { cc.set(col(p.spec)); m.setColorAt(i * joints.length + k, cc); }));
    m.instanceColor.needsUpdate = true; m.frustumCulled = false; m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m);
    return { m, joints, vis };
  });
}
function pedXZ(p) { const o = p.off, b = p.b; if (p.side === 0) return [b.cx + p.p, b.cz - o, p.dir > 0 ? Math.PI / 2 : -Math.PI / 2]; if (p.side === 1) return [b.cx + p.p, b.cz + o, p.dir > 0 ? Math.PI / 2 : -Math.PI / 2]; if (p.side === 2) return [b.cx - o, b.cz + p.p, p.dir > 0 ? 0 : Math.PI]; return [b.cx + o, b.cz + p.p, p.dir > 0 ? 0 : Math.PI]; }
function simPeds(dt) { for (const p of peds) { if (p.alert > 0) { p.alert -= dt; if (p.alert <= 0) p.kind = null; continue; } p.p += p.dir * p.sp * dt; p.ph += p.sp * dt * 4.6; if (p.p > 41) p.dir = -1; else if (p.p < -41) p.dir = 1; } }
const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
// kind: 'look' (car close), 'scared' (coming fast), 'point' (your car is damaged), 'angry' (horn or near hit)
function reactPose(j, p, x, z) {
  const t = performance.now() / 1000 + p.ph, w = Math.sin(t * 11), a = p.arch;
  j.root.rotation.y = Math.atan2(car.x - x, car.z - z);
  for (const k of ['L', 'R']) { j['leg' + k].rotation.x = 0; j['shin' + k].rotation.x = 0; j['arm' + k].rotation.x = 0; j['fore' + k].rotation.x = -0.15; }
  j.pelvis.position.y = 0.93;
  const arm = (k, x1, z1, f) => { j['arm' + k].rotation.set(x1, 0, z1); j['fore' + k].rotation.x = f; };
  if (a === 'kid') { j.root.position.y += Math.abs(Math.sin(t * 7)) * 0.28; arm('L', -0.3, 2.5 + w * 0.3, -0.3); arm('R', -0.3, -2.5 + w * 0.3, -0.3); }
  else if (p.kind === 'scared') {
    if (a === 'filmy') { j.root.rotation.x = -1.35; j.root.position.y += 0.22; arm('L', -0.2, 1.4, -0.2); arm('R', -2.2, -0.3, -2.0); }          // faints, hand on forehead
    else if (a === 'aunty') { j.torso.rotation.x = -0.25; arm('L', -1.0, -0.35, -2.2); arm('R', -0.4, -2.2 + w * 0.25, -0.5); }
    else if (a === 'uncle') { j.torso.rotation.x = 0.2; arm('R', -2.6 + w * 0.5, -0.2, -0.6); arm('L', -0.2, 0.5, -1.6); j.legR.rotation.x = -Math.max(0, w) * 0.5; }
    else { j.torso.rotation.x = -0.2; arm('L', -1.5, 0.2, -1.1); arm('R', -1.5, -0.2, -1.1); }
  } else if (p.kind === 'angry') {
    if (a === 'aunty') { arm('L', 0.1, 0.75, -1.7); arm('R', -1.5, -0.15, -0.5 + w * 0.4); j.head.rotation.y = w * 0.25; }               // hand on hip, wagging finger
    else if (a === 'filmy') { arm('L', -0.4, 1.7, -0.2); arm('R', -0.4, -1.7, -0.2); j.torso.rotation.x = -0.18; j.head.rotation.x = -0.3; }
    else { arm('R', -2.3 + w * 0.35, -0.2, -0.8 + w * 0.5); arm('L', -0.1, 0.55, -1.5); j.torso.rotation.x = 0.12; }
  } else if (p.kind === 'point') {
    if (a === 'filmy') { arm('L', -1.1, -0.45, -1.9); arm('R', -1.2, -0.9 + w * 0.08, -0.1); j.torso.rotation.z = 0.12; }                  // hand on heart
    else if (a === 'youth') { arm('L', -1.35, -0.28, -0.9); arm('R', -1.35, 0.28, -0.9); j.head.rotation.x = 0.1; }                        // filming on the phone
    else if (a === 'aunty') { arm('R', -0.9, 0.35, -2.2); arm('L', -0.3, 0.3, -1.4); j.head.rotation.z = w * 0.06; }                      // hand over mouth
    else { arm('R', -1.45, 0, 0); arm('L', -2.6, -0.4, -1.9); }                                                                           // pointing, hand on head
  } else {
    if (a === 'filmy') { arm('R', -2.5, 0.25, -2.2); arm('L', -0.2, 0.6, -1.3); j.torso.rotation.z = 0.1; }                                // runs a hand through the hair
    else if (a === 'uncle') { arm('L', 0.45, 0.1, -0.5); arm('R', 0.45, -0.1, -0.5); j.torso.rotation.x = 0.14; }                          // hands behind back
    else { j.head.rotation.x = -0.08 + Math.sin(t * 2) * 0.06; arm('R', -0.4, -2.4 + w * 0.35, -0.4); }
  }
}
function idlePose(j, p) {
  const t = performance.now() / 1000 + p.ph;
  if (p.act === 'phone') { j.armR.rotation.set(-0.35, 0, 0.18); j.foreR.rotation.x = -2.5; j.head.rotation.z = -0.12; j.armL.rotation.x = -0.3 - Math.max(0, Math.sin(t * 2)) * 0.6; }
  else { j.legL.rotation.x = j.legR.rotation.x = j.shinL.rotation.x = j.shinR.rotation.x = 0; j.pelvis.position.y = 0.93; j.armR.rotation.set(-0.5 + Math.sin(t * 2.3) * 0.5, 0, -0.15); j.foreR.rotation.x = -1.2 + Math.sin(t * 3.1) * 0.5; j.armL.rotation.z = 0.35; j.foreL.rotation.x = -0.9; j.head.rotation.y = Math.sin(t * 0.9) * 0.35; }
}
const EMO = { look: '👀', scared: '😨', angry: '😠', point: '😮' }, emoTex = {};
for (const k in EMO) { const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d'); x.fillStyle = 'rgba(255,255,255,0.92)'; x.beginPath(); x.arc(48, 46, 40, 0, 7); x.fill(); x.font = '52px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(EMO[k], 48, 50); emoTex[k] = new THREE.CanvasTexture(c); }
const emos = Array.from({ length: 14 }, () => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); sp.scale.set(0.55, 0.55, 1); sp.visible = false; scene.add(sp); return sp; });
function drawEmos() {
  let n = 0;
  for (const p of peds) { if (!p.kind || n >= emos.length) continue; const [x, z] = pedXZ(p); const sp = emos[n++]; sp.position.set(x, 0.2 + 2.15 * p.spec.h, z); if (sp.material.map !== emoTex[p.kind]) { sp.material.map = emoTex[p.kind]; sp.material.needsUpdate = true; } sp.visible = true; }
  for (; n < emos.length; n++) emos[n].visible = false;
}
function drawPeds() {
  drawEmos();
  const cx = camera.position.x, cz = camera.position.z, j = peds.sk;
  peds.forEach((p, i) => {
    const [x, z, th] = pedXZ(p); const near = Math.abs(x - cx) < 120 && Math.abs(z - cz) < 120;
    if (near) { j.root.position.set(x, 0.2, z); j.root.rotation.y = th; j.root.scale.setScalar(p.spec.h); j.root.rotation.x = 0; j.head.rotation.set(0, 0, 0); j.torso.rotation.set(0, 0, 0); j.armL.rotation.set(0, 0, 0.09); j.armR.rotation.set(0, 0, -0.09); walkPose(j, p.ph, p.spec.female ? 0.75 : 1); if (p.kind) reactPose(j, p, x, z); else if (p.act) idlePose(j, p); j.root.updateMatrixWorld(true); }
    for (const part of peds.meshes) { const show = near && (!part.vis || part.vis(p.spec)); const n = part.joints.length; for (let k = 0; k < n; k++) part.m.setMatrixAt(i * n + k, show ? j[part.joints[k]].matrixWorld : ZERO_M); }
  });
  for (const part of peds.meshes) part.m.instanceMatrix.needsUpdate = true;
}
// ───────────────────────── player car ─────────────────────────
const car = { x: 58.8, z: -150, h: 0, v: 0, steer: 0, wheelAng: 0, roll: 0, pitch: 0, brake: false, thr: 0 };
const playerB = buildMaruti(0xf1efe6, true, { stripe: true, taxiSign: true });
const carRoot = playerB.root; scene.add(carRoot);
carRoot.position.set(car.x, 0.2, car.z);
const headSpots = [];
for (const sx of [-0.5, 0.5]) {
  const sl = new THREE.SpotLight(0xfff0c8, 0, 85, 0.5, 0.55, 1.0); sl.position.set(sx, 0.75, 1.7);
  const tg = new THREE.Object3D(); tg.position.set(sx * 0.7, 0.2, 14); carRoot.add(tg); sl.target = tg; carRoot.add(sl); headSpots.push(sl);
}
let lightsManual = null;

// ───────────────────────── markers & passenger ─────────────────────────
function makeMarker(color) {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 90, 20, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  beam.position.y = 45; g.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(5, 6.2, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, fog: false }));
  ring.position.y = 0.4; g.add(ring);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color, fog: false }));
  arrow.position.y = 9; g.add(arrow); g.userData.arrow = arrow; g.userData.ring = ring;
  g.visible = false; scene.add(g); return g;
}
const pickMarker = makeMarker(0xffc933), dropMarker = makeMarker(0x44ff88);
const passenger = new THREE.Group();
const FEMALE_NAMES = ['Priya', 'Sunita', 'Neha', 'Pooja', 'Meena', 'Anjali', 'Kavita'];
const MEN = ['Rahul', 'Amit', 'Vikram', 'Arjun', 'Farhan', 'Sandeep', 'Imran', 'Gurpreet'], WOMEN = ['Priya', 'Neha', 'Pooja', 'Anjali', 'Kavita', 'Simran', 'Ayesha', 'Ritu'];
const BOYS = ['Chintu', 'Aarav', 'Kabir', 'Golu'], GIRLS = ['Pinky', 'Anaya', 'Myra', 'Gudiya'], DADAS = ['Sharma dadaji', 'Verma uncle', 'Khan chacha'], DADIS = ['Kamla dadi', 'Sushila aunty', 'Gurmeet biji'];
function person(name, female, age) {
  const spec = humanSpec(female, Math.random); spec.age = age;
  if (age === 'child') { spec.h = 0.64; spec.turban = false; spec.top = mpick(['#e63946', '#ffb703', '#219ebc', '#8ac926', '#ff70a6']); }
  if (age === 'old') { spec.h *= 0.95; spec.hair = '#dcd9d3'; }
  return { name, female, age, spec };
}
function makeParty() {
  const type = mpick(['man', 'man', 'woman', 'woman', 'boy', 'girl', 'dada', 'dadi', 'couple', 'couple', 'family']);
  const one = (n, f, a) => ({ type, title: n, members: [person(n, f, a)] });
  if (type === 'man') return one(mpick(MEN), false, 'adult');
  if (type === 'woman') return one(mpick(WOMEN), true, 'adult');
  if (type === 'boy') return one(mpick(BOYS), false, 'child');
  if (type === 'girl') return one(mpick(GIRLS), true, 'child');
  if (type === 'dada') return one(mpick(DADAS), false, 'old');
  if (type === 'dadi') return one(mpick(DADIS), true, 'old');
  const two = (a, b) => ({ type, title: a.name + ' & ' + b.name, members: [a, b] });
  if (type === 'couple') return two(person(mpick(MEN), false, 'adult'), person(mpick(WOMEN), true, 'adult'));
  const kidF = Math.random() < 0.5; return two(person(mpick(WOMEN), true, 'adult'), person(mpick(kidF ? GIRLS : BOYS), kidF, 'child'));
}
const TYPE_LABEL = { man: 'Man', woman: 'Woman', boy: 'Boy', girl: 'Girl', dada: 'Elderly man', dadi: 'Elderly woman', couple: 'Couple', family: 'Mum and child' };
let riders = [], seated = [];
// build the people for this ride: once standing at the pickup, once sitting in the car
function dressParty(party) {
  riders.forEach((j) => passenger.remove(j.root)); seated.forEach((j) => playerB.shell.remove(j.root));
  const n = party.members.length;
  riders = party.members.map((m, i) => {
    const j = makeHuman(m.spec); j.root.position.x = n > 1 ? (i ? 0.42 : -0.42) : 0;
    if (m.age !== 'child') { const bag = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.32), lam(0x3a2a1e)); bag.position.set(0, -0.12, 0); j.handR.add(bag); }
    if (m.age === 'child') j.head.scale.setScalar(1.18);
    if (m.age === 'old') j.torso.rotation.x = 0.16;
    passenger.add(j.root); return j;
  });
  seated = party.members.map((m, i) => {
    const h = m.spec.h * 0.9, j = makeHuman(Object.assign({}, m.spec, { h }));
    // alone: front passenger seat. Two people: both on the back seat
    j.root.position.set(n > 1 ? (i ? 0.33 : -0.33) : 0.36, 0, n > 1 ? -1.12 : -0.3); j.pelvis.position.set(0, 0.5 / h, -0.1);
    for (const k of ['L', 'R']) { j['leg' + k].rotation.x = -1.45; j['shin' + k].rotation.x = 1.3; }
    if (m.age === 'child') j.head.scale.setScalar(1.18);
    j.root.visible = false; playerB.shell.add(j.root); return j;
  });
  passenger.userData.rig = riders[0];
}
passenger.visible = false; scene.add(passenger);

for (const g of garages) { const j = makeHuman(Object.assign(humanSpec(false, Math.random), { top: '#2f4f8f', bottom: '#2f4f8f', turban: false })); j.root.position.set(g.x + 4.6, 0.2, g.z + 4.5); j.root.rotation.y = Math.PI + 0.5; scene.add(j.root); }
// ───── Delhi street life: thelas, chai stalls, rickshaws, cows, dogs, wires, hoardings ─────
const stalls = [], cows = [], dogs = [];
{
  const M = {}; const mt = (c) => M[c] || (M[c] = lam(c));
  const put = (g, geo, col, x, y, z) => { const m = new THREE.Mesh(geo, typeof col === 'number' ? mt(col) : col); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d), CYL = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n || 10), BALL = (r) => new THREE.SphereGeometry(r, 10, 8);
  const sign = (text, bg, fg, w, h) => { const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(8, 8, c.width - 16, c.height - 16); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; const lines = text.split('|'); lines.forEach((l, i) => { x.font = '800 ' + Math.round(c.height / (lines.length + 0.9)) + 'px "Nirmala UI","Mangal",sans-serif'; x.fillText(l, c.width / 2, c.height * (i + 1) / (lines.length + 1), c.width - 40); }); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return new THREE.MeshLambertMaterial({ map: t }); };
  const wheel = (g, x, z, r) => { const w = put(g, new THREE.TorusGeometry(r, 0.035, 8, 20), 0x1a1a1a, x, r, z); w.rotation.y = Math.PI / 2; for (let i = 0; i < 4; i++) put(g, BOX(0.02, r * 2, 0.02), 0x888888, x, r, z).rotation.x = i * Math.PI / 4; };
  const KINDS = {
    sabzi: { title: 'Sabzi wala', face: '🥕', pitch: 0.9, rate: 0.85, calls: ['Aaloo le lo, pyaaz le lo, tamaatar laal laal!', 'Sabziiiii le lo sabzi!'], build(g) { put(g, BOX(1.0, 0.12, 1.8), 0x8a5a2b, 0, 0.82, 0); for (const sx of [-1, 1]) wheel(g, sx * 0.55, 0, 0.42); const cols = [0xd23b2a, 0x4e9a33, 0xc9a05a, 0x7a2d8a, 0xf08a1d]; for (let i = 0; i < 70; i++) put(g, BALL(0.075), cols[Math.floor((i / 14) % 5)], -0.38 + (i % 5) * 0.19, 0.94 + (i % 3) * 0.02, -0.75 + Math.floor(i / 5) * 0.115); } },
    chai: { title: 'Chai wala', face: '☕', pitch: 0.82, rate: 1.05, calls: ['Chai garam! Adrak wali chai!', 'Aao sahab, ek cutting ho jaye!'], build(g) { put(g, BOX(0.8, 0.95, 1.7), 0x2f6f8f, 0, 0.48, 0); put(g, BOX(0.9, 0.06, 1.8), 0xb9bdc2, 0, 0.98, 0); put(g, CYL(0.14, 0.17, 0.24), 0xcfd3d8, 0, 1.13, -0.4); put(g, CYL(0.1, 0.1, 0.2), 0x222222, 0, 1.06, 0.05); for (let i = 0; i < 6; i++) put(g, CYL(0.04, 0.03, 0.1), 0xc98a4a, -0.18 + (i % 2) * 0.16, 1.06, 0.35 + Math.floor(i / 2) * 0.13); for (const sx of [-0.35, 0.35]) for (const sz of [-0.85, 0.85]) put(g, CYL(0.025, 0.025, 2.3), 0x555555, sx, 1.15, sz); put(g, BOX(1.2, 0.05, 2.1), 0xd8432f, 0, 2.32, 0).rotation.z = 0.08; put(g, new THREE.PlaneGeometry(1.7, 0.45), sign('☕ गरमा गरम चाय', '#f6c21c', '#8a1c10', 1.7, 0.45), -0.56, 2.05, 0).rotation.y = -Math.PI / 2; put(g, new THREE.PlaneGeometry(1.7, 0.45), sign('☕ गरमा गरम चाय', '#f6c21c', '#8a1c10', 1.7, 0.45), 0.56, 2.05, 0).rotation.y = Math.PI / 2; } },
    golgappa: { title: 'Golgappe wala', face: '🫓', pitch: 1.0, rate: 1.2, calls: ['Golgappe! Teekha meetha golgappe!', 'Aao behenji, sookhi papdi free!'], build(g) { put(g, BOX(0.9, 0.5, 1.3), 0xb3201a, 0, 0.7, 0); for (const sx of [-1, 1]) wheel(g, sx * 0.5, 0, 0.36); put(g, BOX(0.6, 0.55, 0.8), new THREE.MeshLambertMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.28, depthWrite: false }), 0, 1.23, 0); for (let i = 0; i < 40; i++) put(g, BALL(0.065), 0xd9a14a, -0.2 + (i % 4) * 0.13, 1.03 + Math.floor(i / 12) * 0.11, -0.27 + (Math.floor(i / 4) % 3) * 0.26); put(g, CYL(0.16, 0.13, 0.25), 0x2e8b4f, 0, 1.08, 0.55); } },
    rickshaw: { title: 'Rickshaw wala', face: '🛺', pitch: 0.95, rate: 1.1, calls: ['Rickshaw! Metro station bees rupaye!', 'Chalo sahab, sasta mein chhod dunga!'], build(g) { wheel(g, -0.5, -0.55, 0.36); wheel(g, 0.5, -0.55, 0.36); wheel(g, 0, 0.75, 0.36); put(g, BOX(0.9, 0.18, 0.55), 0xb3201a, 0, 0.75, -0.55); put(g, BOX(0.9, 0.6, 0.08), 0xb3201a, 0, 1.1, -0.82); put(g, new THREE.CylinderGeometry(0.55, 0.55, 0.95, 14, 1, true, 0, Math.PI), new THREE.MeshLambertMaterial({ color: 0x1f6f4a, side: THREE.DoubleSide }), 0, 1.45, -0.62).rotation.z = Math.PI / 2; put(g, BOX(0.06, 0.06, 1.3), 0x333333, 0, 0.6, 0.1); put(g, BOX(0.5, 0.04, 0.04), 0x333333, 0, 1.0, 0.65); } }
  };
  // momos, chai with a bench and regulars, chole bhature, jalebi and pav bhaji
  const umbrella = (g, col, z) => { put(g, CYL(0.025, 0.025, 2.1), 0x666666, 0, 1.3, z); put(g, new THREE.ConeGeometry(1.05, 0.42, 10), col, 0, 2.45, z); };
  const counter = (g, col, text, bg, fg) => { put(g, BOX(0.85, 0.9, 1.6), col, 0, 0.46, 0); put(g, BOX(0.95, 0.06, 1.7), 0xc4c8cd, 0, 0.94, 0); for (const sx of [-1, 1]) { const p = put(g, new THREE.PlaneGeometry(1.45, 0.42), sign(text, bg, fg, 1.45, 0.42), sx * 0.44, 0.55, 0); p.rotation.y = sx * Math.PI / 2; } };
  const kadhai = (g, z, oil) => { put(g, CYL(0.3, 0.16, 0.14, 14), 0x1c1c1e, 0, 1.04, z); put(g, CYL(0.27, 0.27, 0.01, 14), oil, 0, 1.11, z); };
  const customer = (g, x, z, ry) => { const c = makeHuman(humanSpec(Math.random() < 0.4, Math.random)); c.root.position.set(x, 0, z); c.root.rotation.y = ry; c.armR.rotation.x = -0.5; c.foreR.rotation.x = -1.5; g.add(c.root); };
  Object.assign(KINDS, {
    momo: { title: 'Momo wala', face: '🥟', pitch: 1.05, rate: 1.1, calls: ['Momos garam! Veg, paneer, chicken!', 'Teekhi chutney ke saath, aa jao!'], build(g) { counter(g, 0xb3201a, 'गरम मोमोज़ 🥟', '#b3201a', '#ffffff'); for (let i = 0; i < 4; i++) { put(g, CYL(0.26, 0.26, 0.11, 14), 0xc9ccd2, 0, 1.03 + i * 0.12, -0.42); put(g, CYL(0.28, 0.28, 0.015, 14), 0x8d9096, 0, 1.09 + i * 0.12, -0.42); } for (let i = 0; i < 14; i++) put(g, BALL(0.055), 0xf2ead8, -0.2 + (i % 4) * 0.12, 1.02, 0.15 + Math.floor(i / 4) * 0.13).scale.y = 0.75; put(g, CYL(0.07, 0.06, 0.1), 0xd2291c, 0.25, 1.02, 0.65); umbrella(g, 0xd8432f, -0.1); customer(g, -0.95, 0.35, Math.PI / 2); } },
    teastall: { title: 'Tapri wala', face: '🫖', pitch: 0.86, rate: 1.0, calls: ['Cutting chai! Bun maska!', 'Arre baitho na, chai pi ke jaana.'], build(g) { counter(g, 0x6a4a2a, 'गुप्ता टी स्टॉल', '#1f6f4a', '#ffe9a8'); put(g, CYL(0.15, 0.18, 0.22), 0xcfd3d8, 0, 1.08, -0.45); for (let i = 0; i < 5; i++) put(g, CYL(0.07, 0.07, 0.2), 0xe9d9a0, -0.15, 1.07, -0.05 + i * 0.16); umbrella(g, 0x1f4e8c, 0.2); put(g, BOX(0.32, 0.05, 1.1), 0x7a5230, -1.15, 0.45, 0); for (const sz of [-0.45, 0.45]) put(g, BOX(0.28, 0.45, 0.05), 0x5a3a20, -1.15, 0.22, sz); customer(g, -1.4, -0.3, Math.PI / 2); customer(g, -1.3, 0.55, 2.2); } },
    chole: { title: 'Chole Bhature wala', face: '🍛', pitch: 0.92, rate: 1.08, calls: ['Chole bhature! Ek plate mein pet full!', 'Garam bhature, aaja bhai!'], build(g) { counter(g, 0xe08a1e, 'छोले भटूरे', '#f2c230', '#7a1408'); kadhai(g, -0.4, 0xc79a2a); for (let i = 0; i < 5; i++) put(g, BALL(0.11), 0xd9a14a, 0.05, 1.0 + i * 0.045, 0.25).scale.y = 0.35; put(g, CYL(0.18, 0.15, 0.22), 0x8a3a1c, -0.05, 1.08, 0.62); umbrella(g, 0x2e8b4f, 0); } },
    jalebi: { title: 'Jalebi wala', face: '🍥', pitch: 1.0, rate: 0.95, calls: ['Garam jalebi! Desi ghee wali!', 'Rabri jalebi le lo ji!'], build(g) { counter(g, 0x8a1466, 'ताज़ी जलेबी', '#8a1466', '#ffd34d'); kadhai(g, -0.4, 0xb9831c); for (let i = 0; i < 16; i++) put(g, new THREE.TorusGeometry(0.055, 0.016, 6, 10).rotateX(Math.PI / 2), 0xf28a12, -0.2 + (i % 4) * 0.13, 1.0 + Math.floor(i / 8) * 0.035, 0.2 + (Math.floor(i / 4) % 2) * 0.16 + (i % 2) * 0.05); umbrella(g, 0xf28a12, 0.1); } },
    pavbhaji: { title: 'Pav Bhaji wala', face: '🍞', pitch: 1.08, rate: 1.18, calls: ['Pav bhaji, extra butter!', 'Tawa pulao, pav bhaji!'], build(g) { counter(g, 0x10357a, 'पाव भाजी', '#10357a', '#ffffff'); put(g, CYL(0.36, 0.36, 0.04, 18), 0x222224, 0, 0.99, -0.35); put(g, CYL(0.17, 0.2, 0.06, 14), 0xc0431c, 0, 1.03, -0.35); for (let i = 0; i < 8; i++) put(g, BOX(0.13, 0.07, 0.13), 0xd9a45a, -0.12 + (i % 2) * 0.16, 1.01, 0.2 + Math.floor(i / 2) * 0.15); umbrella(g, 0x8a1466, 0); customer(g, -0.95, -0.2, Math.PI / 2); } }
  });
  const kinds = Object.keys(KINDS); const spots = [];
  for (const b of blocks) { if (b.type !== 'market' && b.type !== 'colony') continue; for (let side = 0; side < 4; side++) if (rnd() < (b.type === 'market' ? 0.45 : 0.14)) spots.push({ b, side, p: rr(-30, 30) }); }
  spots.push({ b: blockAt(110, -220) || blocks[0], side: 2, p: -12 });
  spots.push({ b: blockAt(110, -220) || blocks[0], side: 2, p: 6 });
  spots.forEach((s0, n) => {
    const { b, side, p } = s0, o = 45.6, x = side === 2 ? b.cx - o : side === 3 ? b.cx + o : b.cx + p, z = side === 0 ? b.cz - o : side === 1 ? b.cz + o : b.cz + p;
    const k = KINDS[kinds[n % kinds.length]], g = new THREE.Group(); g.position.set(x, 0.2, z); g.rotation.y = side < 2 ? Math.PI / 2 : 0; scene.add(g); k.build(g);
    const v = makeHuman(humanSpec(false, Math.random)); v.root.position.set(side === 3 ? -0.85 : 0.85, 0, 0.15); v.root.rotation.y = side === 3 ? Math.PI / 2 : -Math.PI / 2; v.armR.rotation.x = -0.6; v.foreR.rotation.x = -1.1; g.add(v.root);
    circles.push({ x, z, r: 0.85 });
    stalls.push(Object.assign({ x, z, g, v }, k));
  });
  /* cows and street dogs */
  const animal = (spec, x, z, h) => {
    const g = new THREE.Group(); g.position.set(x, 0.2, z); g.rotation.y = h; scene.add(g); const S = spec.s;
    const body = put(g, BALL(1), spec.col, 0, 0.9 * S, 0); body.scale.set(0.34 * S, 0.42 * S, 0.8 * S);
    const legs = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const piv = new THREE.Group(); piv.position.set(sx * 0.2 * S, 0.66 * S, sz * 0.48 * S); g.add(piv); put(piv, CYL(0.075 * S, 0.05 * S, 0.66 * S), spec.col, 0, -0.33 * S, 0); legs.push(piv); }
    const head = new THREE.Group(); head.position.set(0, 1.12 * S, 0.72 * S); g.add(head);
    put(head, CYL(0.13 * S, 0.2 * S, 0.42 * S), spec.col, 0, 0, 0.02).rotation.x = 0.9;
    put(head, BALL(0.17 * S), spec.col, 0, 0.14 * S, 0.22 * S).scale.set(1, 1, 1.35);
    put(head, BALL(0.1 * S), spec.muzzle, 0, 0.08 * S, 0.42 * S);
    for (const sx of [-1, 1]) { put(head, BALL(0.025 * S), 0x111111, sx * 0.11 * S, 0.2 * S, 0.34 * S); put(head, BALL(0.08 * S), spec.col, sx * 0.21 * S, 0.22 * S, 0.14 * S).scale.set(1.2, 0.5, 0.8); if (spec.horns) put(head, CYL(0.012 * S, 0.035 * S, 0.2 * S), 0xd8cfbb, sx * 0.12 * S, 0.36 * S, 0.16 * S).rotation.z = -sx * 0.5; }
    if (spec.horns) { const hump = put(g, BALL(0.2), spec.col, 0, 1.27 * S, 0.35 * S); hump.scale.set(1, 0.8, 1.3); }
    const tail = put(g, CYL(0.025 * S, 0.015 * S, 0.7 * S), spec.col, 0, 0.85 * S, -0.84 * S);
    return { x, z, h, g, legs, head, tail, t: Math.random() * 9 };
  };
  const edge = (b, side, p, o) => [side === 2 ? b.cx - o : side === 3 ? b.cx + o : b.cx + p, side === 0 ? b.cz - o : side === 1 ? b.cz + o : b.cz + p];
  const homes = blocks.filter((b) => b.type === 'colony' || b.type === 'market');
  for (let i = 0; i < 30; i++) { const b = i < 3 ? (blockAt(0, -220) || homes[0]) : homes[Math.floor(rnd() * homes.length)], side = i % 4, [x, z] = edge(b, side, rr(-34, 34), 47.6); const c = animal({ s: 1, col: pick([0xece7dc, 0xc8b79a, 0x8a5c3a, 0xe0ddd4]), muzzle: 0x5a463c, horns: true }, x, z, (side < 2 ? Math.PI / 2 : 0) + rr(-0.5, 0.5)); circles.push({ x, z, r: 0.8 }); cows.push(c); }
  for (let i = 0; i < 46; i++) { const b = homes[Math.floor(rnd() * homes.length)], side = i % 4, p = rr(-34, 34), [x, z] = edge(b, side, p, 45.2 + rr(-0.6, 0.6)); const d = animal({ s: 0.45, col: pick([0xb07a46, 0xd9b98c, 0x3a2f28, 0xc9c2b4]), muzzle: 0x2a211c }, x, z, side < 2 ? Math.PI / 2 : 0); d.along = side < 2 ? 'x' : 'z'; d.home = d.along === 'x' ? x : z; dogs.push(d); }
  /* tangled overhead wires */
  const pts = [];
  for (const b of homes) for (let side = 0; side < 4; side++) { if (rnd() < 0.45) continue; for (let w = 0; w < 3; w++) { const hgt = rr(5.4, 7.2), sag = rr(0.3, 1.1), o = 44.6 + rr(-0.7, 0.7); let prev = null; for (let i = 0; i <= 24; i++) { const u = i / 24, f = (u * 3) % 1, [x, z] = edge(b, side, -44 + u * 88, o), v = [x, hgt - Math.sin(f * Math.PI) * sag + w * 0.12, z]; if (prev) pts.push(...prev, ...v); prev = v; } } }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x17140f })));
  /* Hindi hoardings */
  const ADS = [['शर्मा स्वीट्स|ताज़ी जलेबी', '#c8141d', '#ffe27a'], ['गुप्ता कोचिंग|IAS · SSC · बैंक', '#10357a', '#ffffff'], ['शादी ही शादी|बैंड बाजा बारात', '#8a1466', '#ffd34d'], ['दिलवालों की दिल्ली', '#f28a12', '#1a1a1a'], ['बाबा मोबाइल|रिचार्ज · रिपेयर', '#0c7a53', '#ffffff'], ['डॉ. खान|दाँतों का क्लिनिक', '#ffffff', '#0b4f8a'], ['यहाँ कूड़ा न डालें|आदेशानुसार', '#e8e0c8', '#a3140c'], ['वर्मा टेलर्स|सूट · शेरवानी', '#2a2118', '#f2c96b']].map(([t2, bg, fg]) => sign(t2, bg, fg, 3.6, 1.7));
  const panel = new THREE.PlaneGeometry(3.6, 1.7), post = CYL(0.06, 0.06, 4.2, 6); let n = 0;
  for (const b of homes) { if (rnd() < 0.3) continue; const side = Math.floor(rnd() * 4), [x, z] = edge(b, side, rr(-28, 28), 44.4), g = new THREE.Group(); g.position.set(x, 0.2, z); g.rotation.y = [Math.PI, 0, -Math.PI / 2, Math.PI / 2][side]; scene.add(g); for (const sx of [-1.6, 1.6]) put(g, post, 0x555a60, sx, 2.1, -0.04); put(g, panel, ADS[n++ % ADS.length], 0, 4.3, 0); }
}
const workers = [];
{
  const paint = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; };
  const words = (x, t, px, py, size, col, max, stroke) => { x.font = '900 ' + size + 'px "Nirmala UI","Mangal",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; if (stroke) { x.lineWidth = size / 7; x.strokeStyle = stroke; x.strokeText(t, px, py, max); } x.fillStyle = col; x.fillText(t, px, py, max); };
  const face = (x, cx, cy, r, o) => {
    x.fillStyle = o.shirt; x.beginPath(); x.ellipse(cx, cy + r * 2.05, r * 1.75, r * 1.25, 0, Math.PI, 0); x.fill();
    if (o.long) { x.fillStyle = '#1a100c'; x.beginPath(); x.ellipse(cx, cy + r * 0.35, r * 1.28, r * 1.55, 0, 0, 7); x.fill(); }
    x.fillStyle = o.skin; x.fillRect(cx - r * 0.35, cy + r * 0.7, r * 0.7, r * 0.5); x.beginPath(); x.ellipse(cx, cy, r * 0.9, r * 1.08, 0, 0, 7); x.fill();
    x.fillStyle = o.hair; x.beginPath(); x.ellipse(cx, cy - r * 0.55, r * 0.98, r * 0.66, 0, Math.PI, 0); x.fill();
    if (o.shades) { x.fillStyle = '#101014'; for (const k of [-1, 1]) { x.beginPath(); x.ellipse(cx + k * r * 0.38, cy - r * 0.08, r * 0.3, r * 0.2, 0, 0, 7); x.fill(); } x.fillRect(cx - r * 0.2, cy - r * 0.14, r * 0.4, r * 0.06); }
    else for (const k of [-1, 1]) { x.fillStyle = '#fff'; x.beginPath(); x.ellipse(cx + k * r * 0.36, cy - r * 0.08, r * 0.17, r * 0.1, 0, 0, 7); x.fill(); x.fillStyle = '#2a1608'; x.beginPath(); x.arc(cx + k * r * 0.36, cy - r * 0.08, r * 0.085, 0, 7); x.fill(); x.fillRect(cx + k * r * 0.36 - r * 0.2, cy - r * 0.3, r * 0.4, r * 0.07); }
    if (o.moustache) { x.fillStyle = o.hair; x.beginPath(); x.ellipse(cx, cy + r * 0.42, r * 0.4, r * 0.1, 0, 0, 7); x.fill(); }
    x.strokeStyle = o.long ? '#c0203a' : '#7a3a2a'; x.lineWidth = r * 0.1; x.beginPath(); x.arc(cx, cy + r * 0.35, r * 0.35, 0.5, Math.PI - 0.5); x.stroke();
    if (o.garland) for (let i = 0; i <= 12; i++) { const a = Math.PI * (0.08 + i * 0.07); x.fillStyle = i % 2 ? '#f07d00' : '#f2b400'; x.beginPath(); x.arc(cx - Math.cos(a) * r * 1.2, cy + r * 0.9 + Math.sin(a) * r * 0.95, r * 0.17, 0, 7); x.fill(); }
  };
  const SYM = {
    samosa: (x, a, b) => { x.fillStyle = '#d99a3a'; x.beginPath(); x.moveTo(a, b - 46); x.lineTo(a + 48, b + 34); x.lineTo(a - 48, b + 34); x.closePath(); x.fill(); x.strokeStyle = '#8a5a14'; x.lineWidth = 5; x.stroke(); },
    kulhad: (x, a, b) => { x.fillStyle = '#b4562c'; x.beginPath(); x.moveTo(a - 34, b - 30); x.lineTo(a + 34, b - 30); x.lineTo(a + 22, b + 38); x.lineTo(a - 22, b + 38); x.fill(); x.strokeStyle = '#999'; x.lineWidth = 4; for (const k of [-14, 6]) { x.beginPath(); x.moveTo(a + k, b - 36); x.quadraticCurveTo(a + k + 14, b - 48, a + k, b - 60); x.stroke(); } },
    jalebi: (x, a, b) => { x.strokeStyle = '#f28a12'; x.lineWidth = 11; x.beginPath(); for (let t = 0; t < 19; t += 0.2) { const r = 3 + t * 2.5, px = a + Math.cos(t) * r, py = b + Math.sin(t) * r; t ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
  };
  const politics = [['समोसा विकास पार्टी', 'हर थाली में समोसा!', 'samosa', 'श्री गोलू प्रसाद', '#f28a12', '#fff4dd'], ['कुल्हड़ जनता दल', 'चाय सबका अधिकार', 'kulhad', 'श्रीमती चायवती देवी', '#0c7a53', '#e9fff4'], ['जलेबी एकता मंच', 'सीधी बात, गोल जलेबी', 'jalebi', 'श्री बब्बन मिठाईलाल', '#10357a', '#eaf0ff']].map(([party, slogan, sym, leader, col, bg], i) => paint(768, 448, (x) => {
    x.fillStyle = bg; x.fillRect(0, 0, 768, 448); x.fillStyle = col; x.fillRect(0, 0, 768, 92); x.fillRect(0, 388, 768, 60); words(x, party, 384, 48, 56, '#fff', 720);
    face(x, 150, 190, 66, { skin: '#c48a62', hair: i === 2 ? '#d8d4cc' : '#171210', shirt: '#ffffff', moustache: i !== 1, long: i === 1, garland: true });
    words(x, slogan, 480, 165, 46, col, 420); words(x, 'वोट दीजिए', 440, 250, 54, '#c8141d', 300); x.fillStyle = '#fff'; x.beginPath(); x.arc(660, 275, 72, 0, 7); x.fill(); x.strokeStyle = col; x.lineWidth = 6; x.stroke(); SYM[sym](x, 660, 280);
    words(x, leader + ' · चुनाव चिन्ह (काल्पनिक पार्टी)', 384, 420, 30, '#fff', 730);
  }));
  const films = [['दिल्ली का दूल्हा', 'रॉकी राठौर · पिंकी चड्ढा', ['#3a0a4a', '#e8552a']], ['ऑटो वाला आशिक़', 'विक्की तूफ़ान · नीना नायर', ['#08284a', '#1fa3a0']]].map(([name, cast, [c0, c1]], i) => paint(768, 448, (x) => {
    const g = x.createLinearGradient(0, 0, 768, 448); g.addColorStop(0, c0); g.addColorStop(1, c1); x.fillStyle = g; x.fillRect(0, 0, 768, 448);
    face(x, 190, 165, 92, { skin: '#c99068', hair: '#120c0a', shirt: i ? '#c8141d' : '#14141a', shades: true, moustache: !!i }); face(x, 560, 165, 86, { skin: '#dba47c', hair: '#1a100c', shirt: i ? '#f2c230' : '#c2185b', long: true });
    words(x, name, 384, 352, 78, '#ffe27a', 730, '#3a0800'); words(x, cast + ' · इस शुक्रवार!', 384, 418, 32, '#fff', 720);
  }));
  const brands = [['फ़िज़ो कोला', 'ठंडा ठंडा, कूल कूल!', '#c8141d', { skin: '#c99068', hair: '#120c0a', shirt: '#ffffff', shades: true }], ['चमको साबुन', 'स्टार जैसी चमक ✨', '#c2185b', { skin: '#dba47c', hair: '#1a100c', shirt: '#7b1fa2', long: true }], ['बजरंग बनियान', 'हीरो की पहली पसंद', '#10357a', { skin: '#b77c55', hair: '#120c0a', shirt: '#ffffff', moustache: true }]].map(([name, tag, col, o]) => paint(768, 448, (x) => {
    x.fillStyle = col; x.fillRect(0, 0, 768, 448); x.fillStyle = 'rgba(255,255,255,0.14)'; for (let k = 0; k < 14; k++) { x.beginPath(); x.moveTo(200, 190); x.arc(200, 190, 620, k * 0.45, k * 0.45 + 0.2); x.fill(); }
    face(x, 200, 185, 110, o); words(x, name, 535, 170, 84, '#fff', 420, '#000'); words(x, tag, 535, 270, 40, '#ffe27a', 420); words(x, '(काल्पनिक विज्ञापन)', 535, 400, 24, 'rgba(255,255,255,.75)', 400);
  }));
  const designs = [...politics, ...films, ...brands], lists = designs.map(() => []), posts = [];
  const homes = blocks.filter((b) => b.type === 'colony' || b.type === 'market' || b.type === 'tower');
  let n = 0;
  const board = (b, side, p) => { const o = 45.0, x = side === 2 ? b.cx - o : side === 3 ? b.cx + o : b.cx + p, z = side === 0 ? b.cz - o : side === 1 ? b.cz + o : b.cz + p, ry = [Math.PI, 0, -Math.PI / 2, Math.PI / 2][side]; lists[n++ % designs.length].push({ x, y: 6.1, z, ry }); for (const k of [-2.2, 2.2]) posts.push({ x: x + Math.cos(ry) * k, y: 0.2, z: z - Math.sin(ry) * k }); };
  const start = blockAt(110, -220) || homes[0]; for (let k = 0; k < 4; k++) board(start, k, 24);
  for (const b of homes) if (rnd() < 0.85) board(b, Math.floor(rnd() * 4), rr(-30, 30));
  const geo = new THREE.PlaneGeometry(5.6, 3.3);
  designs.forEach((t, i) => makeInstanced(geo, new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide, emissive: 0x222222, emissiveMap: t }), lists[i], false, false));
  makeInstanced(new THREE.CylinderGeometry(0.08, 0.09, 4.6, 6).translate(0, 2.3, 0), new THREE.MeshLambertMaterial({ color: 0x55595f }), posts, false, false);

  /* people doing their jobs */
  const mats = {}; const mt = (c) => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c }));
  const add = (par, geo2, col, x, y, z) => { const m = new THREE.Mesh(geo2, mt(col)); m.position.set(x, y, z); par.add(m); return m; };
  const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d), CYL = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 10);
  const cap = (j, col, badge) => { add(j.head, CYL(0.125, 0.12, 0.07), col, 0, 0.115, 0); add(j.head, BOX(0.15, 0.015, 0.08), 0x141414, 0, 0.085, 0.12); if (badge) add(j.head, BOX(0.03, 0.03, 0.01), 0xd4af37, 0, 0.12, 0.125); };
  const JOBS = {
    police: { title: 'Police wale', face: '👮', pitch: 0.76, rate: 1.02, top: '#a08a58', bottom: '#8a764a', lines: ['Aye! Gaadi side mein lagao!', 'Licence, RC, insurance... sab dikhao.', 'Chalo chalo, bheed mat lagao.'], dress(j) { cap(j, 0x6e5c34, true); add(j.torso, BOX(0.36, 0.05, 0.25), 0x141414, 0, 0.07, 0); add(j.handR, CYL(0.016, 0.02, 0.85), 0x5a3a1c, 0, -0.36, 0.02); }, move(j, t) { j.armR.rotation.x = -0.25 + Math.sin(t) * 0.1; j.head.rotation.y = Math.sin(t * 0.5) * 0.7; } },
    traffic: { title: 'Traffic Police', face: '🚦', pitch: 0.82, rate: 1.12, top: '#f4f4f2', bottom: '#22324e', lines: ['Ruko! Idhar se nahi!', 'Chalo chalo, jaldi nikalo!', 'Helmet, seatbelt, sab pehno!'], dress(j) { cap(j, 0xf4f4f2, true); add(j.torso, BOX(0.37, 0.26, 0.255), 0xd8f23a, 0, 0.3, 0); }, move(j, t) { const k = Math.floor(t / 2.5) % 2; j.armL.rotation.set(k ? -1.55 : 0, 0, k ? 0.09 : 1.5); j.armR.rotation.set(k ? 0 : -1.55, 0, -0.09); j.foreL.rotation.x = 0; j.foreR.rotation.x = k ? Math.sin(t * 6) * 0.7 - 0.7 : 0; } },
    doctor: { title: 'Doctor sahab', face: '👩‍⚕️', female: true, pitch: 1.04, rate: 1.0, top: '#f7f9fb', bottom: '#3a4a5c', lines: ['Dheere chalaiye, emergency ward already full hai.', 'Roz subah paidal chalo, gaadi kam chalao.', 'Chot lagi ho toh clinic aa jaana.'], dress(j) { add(j.torso, BOX(0.35, 0.34, 0.25), 0xf7f9fb, 0, 0.02, 0); add(j.torso, new THREE.TorusGeometry(0.09, 0.009, 6, 18).rotateX(1.25), 0x1c1c1e, 0, 0.44, 0.085); add(j.torso, CYL(0.03, 0.03, 0.02), 0xb9bdc4, 0.05, 0.31, 0.135).rotation.x = Math.PI / 2; add(j.handL, BOX(0.2, 0.15, 0.08), 0x8a1c1c, 0, -0.12, 0); }, move(j, t) { j.armR.rotation.x = -0.5 + Math.sin(t * 1.4) * 0.3; j.foreR.rotation.x = -1.1; } },
    sweeper: { title: 'Safai karamchari', face: '🧹', female: true, pitch: 1.0, rate: 0.95, top: '#e0701c', bottom: '#4a3424', lines: ['Arre, abhi saaf kiya tha! Kooda mat phenko.', 'Sadak tumhare ghar ki nahi hai kya?'], dress(j) { add(j.handR, CYL(0.012, 0.012, 1.1), 0x7a5a30, 0, -0.3, 0.12).rotation.x = -0.6; add(j.handR, new THREE.ConeGeometry(0.14, 0.34, 9), 0xc9a24a, 0, -0.75, 0.43).rotation.x = -0.6; }, move(j, t) { j.torso.rotation.x = 0.42; j.armR.rotation.x = -0.65 + Math.sin(t * 2.6) * 0.3; j.armR.rotation.z = Math.sin(t * 2.6) * 0.3; j.armL.rotation.x = -0.7; j.foreL.rotation.x = -0.7; } },
    postman: { title: 'Dakiya', face: '📮', pitch: 0.95, rate: 1.05, top: '#b9a36a', bottom: '#6e5c34', lines: ['Chitthi aayi hai! Sharma ji ka ghar kidhar hai?', 'Speed post hai bhai, sign kar do.'], dress(j) { cap(j, 0xc8141d); add(j.torso, BOX(0.14, 0.24, 0.24), 0x6a3a1c, 0.23, 0.0, 0); add(j.handR, BOX(0.012, 0.09, 0.14), 0xf7f2e2, 0, -0.08, 0.04); }, move(j, t) { j.armR.rotation.x = -0.9 + Math.sin(t) * 0.15; j.foreR.rotation.x = -0.9; j.head.rotation.x = 0.2; } },
    labour: { title: 'Mistri ji', face: '👷', pitch: 0.82, rate: 0.95, top: '#4a6a8c', bottom: '#57504a', lines: ['Oye, gaadi dheere! Kaam chal raha hai.', 'Chhotu, cement la jaldi!'], dress(j) { add(j.head, new THREE.SphereGeometry(0.135, 12, 8, 0, 7, 0, 1.55), 0xf2c230, 0, 0.055, 0); add(j.torso, BOX(0.37, 0.28, 0.255), 0xf2741c, 0, 0.28, 0); add(j.handR, CYL(0.014, 0.014, 0.4), 0x6a4a2a, 0, -0.14, 0); add(j.handR, BOX(0.17, 0.08, 0.08), 0x555a60, 0, -0.33, 0); }, move(j, t) { const h = Math.max(0, Math.sin(t * 3.4)); j.armR.rotation.x = -0.4 - h * 1.6; j.foreR.rotation.x = -0.7; j.torso.rotation.x = 0.28 - h * 0.15; } }
  };
  const place = (kind, x, z, ry) => { const J = JOBS[kind], spec = humanSpec(!!J.female, Math.random); spec.top = J.top; spec.bottom = J.bottom; spec.turban = false; const j = makeHuman(spec); J.dress(j); j.root.position.set(x, 0.2, z); j.root.rotation.y = ry; scene.add(j.root); j.root.visible = false; workers.push({ x, z, j, J, kind, t: Math.random() * 9 }); };
  // a traffic policeman on a little stand at many crossroads
  for (let a = 1; a < 9; a += 2) for (let c = 1; c < 9; c += 2) { const x = roadC(a) + 7.0, z = roadC(c) + 7.0; const stand = new THREE.Mesh(CYL(0.55, 0.65, 0.3), mt(0xc8141d)); stand.position.set(x, 0.35, z); scene.add(stand); place('traffic', x, z, -2.36); workers[workers.length - 1].j.root.position.y = 0.5; circles.push({ x, z, r: 0.65 }); }
  const kinds = ['police', 'doctor', 'sweeper', 'postman', 'labour'];
  const near = (b, side, p, kind) => { const o = 46.3, x = side === 2 ? b.cx - o : side === 3 ? b.cx + o : b.cx + p, z = side === 0 ? b.cz - o : side === 1 ? b.cz + o : b.cz + p; place(kind, x, z, [Math.PI, 0, -Math.PI / 2, Math.PI / 2][side]); };
  kinds.forEach((k, i) => near(start, 2, -30 + i * 7.5, k));
  for (let i = 0; i < 70; i++) near(homes[Math.floor(rnd() * homes.length)], i % 4, rr(-36, 36), kinds[i % kinds.length]);
}
let jobTalk = 4, fineCool = 0;
function updateWorkers(dt) {
  jobTalk -= dt; fineCool -= dt; const t = performance.now() / 1000, far = gfx.high ? 75 : 45, spd = Math.abs(car.v);
  for (const w of workers) {
    show(w.j.root, Math.hypot(w.x - camera.position.x, w.z - camera.position.z) < far); if (!w.j.root.visible) continue;
    w.J.move(w.j, t + w.t);
    const d = Math.hypot(w.x - car.x, w.z - car.z), isCop = w.kind === 'police' || w.kind === 'traffic';
    if (isCop && d < 15 && spd > 16 && fineCool <= 0) { fineCool = 45; const fine = Math.min(200, stats.money); stats.money -= fine; whistle(); meme('police'); say({ name: w.J.title, face: w.J.face, pitch: w.J.pitch, rate: w.J.rate }, 'Ruko! Itni tez? Challan katega, do sau rupaye!', 2, 'angry'); toast('Speeding challan: -₹' + fine, 3200); }
    else if (d < 9 && jobTalk <= 0) { jobTalk = 11; say({ name: w.J.title, face: w.J.face, female: w.J.female, pitch: w.J.pitch, rate: w.J.rate }, mpick(w.J.lines), 0, isCop ? 'angry' : 'neutral'); }
  }
}
let mooCool = 0, noiseT = 2;
function animals(dt) {
  mooCool -= dt; const t = performance.now() / 1000;
  for (const st of stalls) st.g.visible = Math.abs(st.x - camera.position.x) < 110 && Math.abs(st.z - camera.position.z) < 110;
  for (const st of stalls) if (st.g.visible) { st.v.armR.rotation.x = -0.6 - Math.max(0, Math.sin(t * 1.7 + st.x)) * 0.9; st.v.head.rotation.y = Math.sin(t * 0.8 + st.z) * 0.6; }
  for (const c of cows) { c.g.visible = Math.abs(c.x - camera.position.x) < 150 && Math.abs(c.z - camera.position.z) < 150; if (!c.g.visible) continue; c.head.rotation.x = Math.max(0, Math.sin(t * 0.5 + c.t)) * 0.7; c.tail.rotation.z = Math.sin(t * 2.4 + c.t) * 0.3;
    if (mooCool <= 0 && keys['h'] && Math.hypot(c.x - car.x, c.z - car.z) < 14) { mooCool = 6; moo(); meme('cow'); c.head.rotation.y = 0.9; say({ name: 'Gaay mata', face: '🐄', pitch: 0.4, rate: 0.55 }, 'Mooooo!', 0, 'neutral'); } }
  for (const d of dogs) { d.g.visible = Math.abs(d.x - camera.position.x) < 90 && Math.abs(d.z - camera.position.z) < 90; if (!d.g.visible) continue; d.t += dt;
    const run = Math.hypot(d.x - car.x, d.z - car.z) < 12 && Math.abs(car.v) > 4; const trot = run || Math.sin(d.t * 0.35) > 0;
    if (trot) { if (d.dir === undefined) d.dir = 1; const sp = (run ? 3.4 : 0.8) * d.dir * dt; if (d.along === 'x') d.x += sp; else d.z += sp; const off = (d.along === 'x' ? d.x : d.z) - d.home; if (Math.abs(off) > 9) d.dir = -Math.sign(off); d.g.position.set(d.x, 0.2, d.z); d.g.rotation.y = d.along === 'x' ? d.dir * Math.PI / 2 : d.dir > 0 ? 0 : Math.PI; if (run && d.t % 1.2 < dt) bark(); }
    d.legs.forEach((l, i) => (l.rotation.x = trot ? Math.sin(d.t * (run ? 16 : 7) + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.55 : 0)); d.tail.rotation.x = -0.9 + Math.sin(d.t * 9) * 0.3; }
}
// street sounds made with oscillators: passing horns, cycle bells, dogs and cows
function tone(f0, f1, dur, type, vol, when) { if (!actx || muted) return; const t0 = actx.currentTime + (when || 0), o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur); g.gain.setValueAtTime(0.001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur); o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.02); }
const moo = () => tone(150, 95, 1.3, 'sawtooth', 0.12), bark = () => { tone(520, 300, 0.09, 'square', 0.05); tone(560, 320, 0.09, 'square', 0.05, 0.16); };
function streetNoise(dt) {
  noiseT -= dt; if (noiseT > 0) return; noiseT = 1.2 + Math.random() * 3.5;
  const r = Math.random(), v = 0.012 + Math.random() * 0.03;
  if (r < 0.35) { tone(440, 440, 0.18, 'square', v); tone(440, 440, 0.3, 'square', v, 0.24); }        // car pip-pip
  else if (r < 0.55) tone(310, 300, 0.7, 'sawtooth', v);                                                // bus horn
  else if (r < 0.75) { for (let i = 0; i < 4; i++) tone(2100, 1900, 0.12, 'sine', v, i * 0.11); }       // cycle bell
  else if (r < 0.85) { for (let i = 0; i < 6; i++) tone(700, 520, 0.08, 'square', v * 0.7, i * 0.12); }  // auto horn
  else if (r < 0.93) bark(); else moo();
}
// ───────────────────────── ride system ─────────────────────────
const PNAMES = ['Rahul', 'Priya', 'Amit', 'Sunita', 'Vikram', 'Neha', 'Imran', 'Pooja', 'Arjun', 'Meena', 'Gurpreet', 'Farhan', 'Anjali', 'Sanjay', 'Kavita', 'Rohit'];
const stats = { money: 0, rides: 0, ratingSum: 0, day: 0 };
try { const s = JSON.parse(localStorage.getItem('dilliCab') || 'null'); if (s) { stats.money = s.money || 0; stats.rides = s.rides || 0; stats.ratingSum = s.ratingSum || 0; } } catch (e) {}
const ride = { state: 'idle', idleT: 0, offer: null, pick: null, drop: null, pname: '', t: 0, allow: 0, bumps: 0, boardT: 0, est: 0, dist: 0 };

function spotOnRoad(blk, side) {
  const t = rr(-32, 32), e = HB + 3.2;   // inside left kerb lane of the adjacent road
  if (side === 0) return { x: blk.cx + t, z: blk.cz - e }; if (side === 1) return { x: blk.cx + t, z: blk.cz + e };
  if (side === 2) return { x: blk.cx - e, z: blk.cz + t }; return { x: blk.cx + e, z: blk.cz + t };
}
function randomSpot() {
  const blk = blocks[Math.floor(Math.random() * blocks.length)];
  const sp = spotOnRoad(blk, Math.floor(Math.random() * 4)); sp.name = blk.name;
  sp.x = clamp(sp.x, -WORLD + 6, WORLD - 6); sp.z = clamp(sp.z, -WORLD + 6, WORLD - 6);
  return sp;
}
function createOffer() {
  let pickSp, dropSp, tries = 0;
  do {
    pickSp = randomSpot(); const d1 = Math.hypot(pickSp.x - car.x, pickSp.z - car.z);
    dropSp = randomSpot(); const d2 = Math.hypot(pickSp.x - dropSp.x, pickSp.z - dropSp.z);
    if (d1 > 90 && d1 < 380 && d2 > 220 && d2 < 720 && pickSp.name !== dropSp.name) break;
  } while (++tries < 200);
  const dist = Math.hypot(pickSp.x - dropSp.x, pickSp.z - dropSp.z);
  ride.offer = { pick: pickSp, drop: dropSp, party: makeParty(), dist, est: Math.round(30 + dist / 100 * 24) };
  ride.state = 'offer';
}
function acceptOffer() {
  const o = ride.offer; ride.pick = o.pick; ride.drop = o.drop; ride.party = o.party; ride.speaker = 0; ride.pname = o.party.title; dressParty(o.party); ride.dist = o.dist; ride.est = o.est;
  ride.persona = mpick(PERSONAS); ride.state = 'toPickup'; ride.crashes = 0; ride.reckless = 0; ride.quit = false; ride.boardT = 0; ride.bumps = 0; navGarage = false;
  setTimeout(() => { if (ride.state === 'toPickup') say(riderWho(), line('call'), 2); }, 500);
  pickMarker.position.set(ride.pick.x, 0.3, ride.pick.z); pickMarker.visible = true;
  passenger.position.set(ride.pick.x + (Math.abs(ride.pick.x % P) > 40 ? 0 : 0), 0.2, ride.pick.z); passenger.visible = true;
  toast('Ride accepted — ' + ride.pname + (ride.party.members.length > 1 ? ' are' : ' is') + ' waiting at ' + ride.pick.name);
  beep(660, 0.08);
}
function skipOffer() { ride.state = 'idle'; ride.idleT = 0.9; ride.offer = null; }
function boardPassenger() {
  meme('board');
  ride.state = 'toDrop'; ride.t = 0; ride.bumps = 0; ride.allow = ride.dist / 9.5 + 28;
  pickMarker.visible = false; passenger.visible = false;
  dropMarker.position.set(ride.drop.x, 0.3, ride.drop.z); dropMarker.visible = true;
  chatT = 12; stopT = 0; lateSaid = false; praised = false; smoothT = 0; smoothBumps = 0; say(riderWho(), car.damage > 55 ? line('broken') : line('greet'), 2);
  beep(880, 0.1); setTimeout(() => beep(1100, 0.1), 120);
}
function completeRide() {
  const base = 30, distFare = Math.round(ride.dist / 100 * 24);
  const left = ride.allow - ride.t;
  const bonus = left > 0 ? Math.round((base + distFare) * 0.3 * clamp(left / ride.allow, 0, 1)) : 0;
  const latePen = left < 0 ? -Math.round((base + distFare) * clamp(-left / 120, 0, 0.4)) : 0;
  const bumpPen = -Math.min(Math.round((base + distFare) * 0.4), ride.bumps * 8);
  let sub = base + distFare + bonus + latePen + bumpPen;
  const nightSur = (tod >= 22 || tod < 5) ? Math.round(sub * 0.25) : 0;
  const total = Math.max(20, sub + nightSur);
  if (!ride.bumps && !ride.reckless) meme('done');
  const rating = clamp(5 - ride.bumps * 0.5 - (ride.reckless || 0) * 0.2 - (left < 0 ? clamp(-left / 25, 0, 2.5) : 0), 1, 5);
  stats.money += total; stats.rides++; stats.ratingSum += rating;
  try { localStorage.setItem('dilliCab', JSON.stringify(stats)); } catch (e) {}
  dropMarker.visible = false;
  say(riderWho(), line(rating >= 4.5 ? 'good' : rating >= 3 ? 'okay' : 'bad'), 2);
  showReceipt({ base, distFare, bonus, latePen, bumpPen, nightSur, total, rating, name: ride.pname, to: ride.drop.name });
  ride.state = 'idle'; ride.idleT = -3.5;
  beep(1040, 0.12); setTimeout(() => beep(1320, 0.16), 140);
}
function onBump(speed, other) {
  const hard = speed > 11;
  const lx = -(hitNx * Math.cos(car.h) - hitNz * Math.sin(car.h)), lz = -(hitNx * Math.sin(car.h) + hitNz * Math.cos(car.h));
  dentCar(clamp(lx * 1.3, -1, 1) * 0.74, clamp(lz * 1.3, -1, 1) * 1.72, clamp(speed * 0.011, 0.05, 0.3));
  car.damage = Math.min(100, car.damage + speed * 1.25);
  crowdAfterCrash();
  if (ride.state === 'toDrop') { ride.bumps++; if (hard) ride.crashes = (ride.crashes || 0) + 1; if (ride.crashes >= 3) ride.quit = true; say(riderWho(), line(ride.quit ? 'demand' : ride.crashes === 2 && hard ? 'crash2' : hard ? 'crash' : 'bump'), 2); if (hard && !ride.quit) setTimeout(() => say(ME, line('sorry'), 1), 3600); }
  else if (other) say({ name: 'Other driver', face: '😠' }, line('other'), 2);
  if (car.damage > 70) toast('Car badly damaged — press G for the garage route', 2600);
  shake = Math.min(1, shake + speed / 14);
  thud(speed);
}
// ───────────────────────── talking ─────────────────────────
let talkUntil = 0, talkTimer = 0, voices = [];
const synth = window.speechSynthesis || null;
if (synth) { voices = synth.getVoices(); synth.onvoiceschanged = () => { voices = synth.getVoices(); }; }
// who: {name, female, rider}. pri 0 = chatter (skipped if someone is talking), 1 = reaction, 2 = important
let pendingMood = null, riderMood = 'neutral', moodUntil = 0, speakingUntil = 0;
const PROSODY = { neutral: [1, 1, 0.95], crying: [1.22, 0.88, 1], happy: [1.12, 1.06, 1], impressed: [1.16, 0.96, 1], shy: [1.08, 0.86, 0.6], funny: [1.12, 1.1, 1], angry: [0.9, 1.2, 1], scared: [1.28, 1.26, 1] };
const MOODS = { neutral: ['🙂', '#eef1f5'], crying: ['😭', '#cfe3ff'], happy: ['😄', '#fff1b8'], impressed: ['🤩', '#d8f5c8'], shy: ['☺️', '#ffdfe6'], funny: ['😂', '#ffe2b8'], angry: ['😠', '#ffc2bb'], scared: ['😨', '#d6e4ff'] };
function pickVoice(female) {
  const F = /neerja|swara|heera|kalpana|zira|aria|jenny|ananya|female/i, M = /prabhat|madhur|ravi|hemant|david|mark|guy|\bmale/i;
  const score = (v) => (/en[-_]IN/i.test(v.lang) ? 40 : /hi[-_]IN/i.test(v.lang) ? 30 : /^en/i.test(v.lang) ? 10 : -100) + (/natural/i.test(v.name) ? 25 : /online/i.test(v.name) ? 8 : 0) + ((female ? F : M).test(v.name) ? 50 : 0);
  const ranked = voices.slice().sort((a, b) => score(b) - score(a)), good = ranked.filter((v) => score(v) >= score(ranked[0]) - 12);
  return good.length ? good[voiceSeed % good.length] : ranked[0];
}
let voiceSeed = 0;
const FILLERS = { angry: ['Oye! ', 'Abey yaar, ', 'Arre o! '], happy: ['Arre waah! ', 'Oho ji, '], impressed: ['Kya baat hai! '], scared: ['Hai Ram! ', 'Arre baap re! '], shy: ['Woh... ji... '], funny: ['He he, ', 'Suno suno, '], crying: ['Hai hai... '], neutral: ['Accha ji, ', 'Dekho, ', 'Haan toh, '] };
const spice = (text, mood) => (Math.random() < 0.32 && FILLERS[mood] && !/^(arre|oye|hai|abey|accha|dekho|o |uff|hello|haan|namaste|moo)/i.test(text) ? mpick(FILLERS[mood]) + text : text);
function say(who, text, pri, forced) {
  const mood = forced || pendingMood || 'neutral'; pendingMood = null;
  const now = performance.now(); if (now < talkUntil && !pri) return false;
  voiceSeed = [...String(who.name)].reduce((n, ch) => n + ch.charCodeAt(0), 0); text = spice(text, mood);
  const dur = 1800 + text.length * 70; talkUntil = now + dur * 0.8; speakingUntil = now + dur - 1400;
  if (who.rider) { riderMood = mood; moodUntil = now + dur + 2500; }
  const el = $('talk'); $('talkWho').textContent = who.name + (who.rider && mood !== 'neutral' ? ' · ' + mood + ' ' + MOODS[mood][0] : ''); $('talkText').textContent = text;
  el.style.background = MOODS[mood][1]; el.classList.toggle('rider', !!who.rider); el.classList.toggle('angry', mood === 'angry' || mood === 'scared');
  $('talkFace').textContent = who.rider ? '' : who.face || (who.female ? '👩' : '👨');
  hideReplies(); el.classList.add('show'); clearTimeout(talkTimer); talkTimer = setTimeout(() => { el.classList.remove('show'); hideReplies(); }, dur);
  if (synth && !muted) { try {
    synth.cancel(); const v = pickVoice(who.female), p = PROSODY[mood];
    const agePitch = who.age === 'child' ? 1.45 : who.age === 'old' ? 0.82 : 1, ageRate = who.age === 'child' ? 1.08 : who.age === 'old' ? 0.8 : 1;
    // one utterance per sentence, so pauses and pitch move the way speech does
    for (const part of (text.replace(/[…—]/g, ', ').match(/[^.!?]+[.!?]*/g) || [text])) {
      if (!/[a-z0-9]/i.test(part)) continue;
      if (playOwnVoice(mood)) break;
      const u = new SpeechSynthesisUtterance(part.trim()); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-IN';
      const q = /\?\s*$/.test(part) ? 1.07 : /!\s*$/.test(part) ? (mood === 'angry' ? 0.95 : 1.05) : 0.98;
      u.pitch = clamp(p[0] * agePitch * (who.pitch || 1) * q * (0.97 + Math.random() * 0.06), 0.1, 2); u.rate = p[1] * ageRate * (who.rate || 1) * (0.96 + Math.random() * 0.08); u.volume = p[2]; synth.speak(u);
    }
  } catch (e) {} }
  return true;
}
const riderWho = () => {
  const m = ride.party.members; ride.speaker = m.length > 1 && Math.random() < 0.5 ? 1 : 0;
  const p = m[ride.speaker]; return { name: p.name, female: p.female, age: p.age, rider: true };
};
const TP = {
  child: { call: ['Hello uncle! Main {from} mein hoon. Mummy ne bola gaadi number check karna.'], greet: ['Hello uncle! {to} jaana hai. Kya main horn bajaa sakta hoon?', 'Uncle, {to}! Tuition ke liye late ho gaya. Mummy ko mat batana.'], chat: ['Uncle, aapki gaadi udti bhi hai kya?', 'Mujhe bade hoke cab driver banna hai! Ya astronaut. Dono.', 'Aaj school mein maine poora homework... bhool gaya. He he.', 'Uncle, ice cream wala! Do minute ruko na, please please!'], fast: ['Wheee! Aur tez uncle! ...nahi nahi, darr lag raha hai!'], crash: ['Mummy! Uncle ne gaadi thok di!'], late: ['Uncle, ab toh teacher mujhe murga banayegi.'], good: ['Thank you uncle! Aap best ho!'] },
  old: { call: ['Hello? Beta, sunai de raha hai? Hum {from} mein khade hain. Ghutne dard kar rahe hain, jaldi aana.'], greet: ['Jeete raho beta. {to} le chalo, aaram se.', 'Arre beta, haath pakad ke bithao... haan. {to} chalna hai.'], chat: ['Hamare zamane mein na, yahan sirf khet hi khet the.', 'Yeh gaadi dekh ke jawani yaad aa gayi. Hamne bhi li thi, pachaasi mein.', 'Beta shaadi hui tumhari? Nahi? Ek ladki hai nazar mein.', 'Phone mein yeh awaaz kaise badhate hain? Zara dekhna.'], fast: ['Ram Ram! Beta dheere, is umar mein dil kamzor hota hai.'], crash: ['Hey Ram! Haddi pasli ek kar di!'], late: ['Beta, ab toh mandir ki aarti nikal gayi.'], good: ['Khush raho beta. Yeh lo, mithai bhi rakh lo.'] },
  couple: { greet: ['Bhaiya {to}. Aur please mirror thoda upar kar lijiye.', '{to} chaliye bhaiya. Aaj hamari anniversary hai!'], good: ['Thank you bhaiya! Anniversary ban gayi.'] },
  family: { greet: ['Bhaiya {to} chaliye. Bachcha saath hai, aaram se.'], crash: ['Bachcha baitha hai gaadi mein! Kya kar rahe ho!'] }
};
const BANTER = {
  couple: [['Tumne gas band ki thi na?', 'Maine? Aakhri baar kitchen mein tum the!'], ['Aaj dinner bahar karenge.', 'Pichli baar bhi yahi bola tha, aur maggi khilayi thi.'], ['Tum kitni acchi lag rahi ho aaj.', 'Dhat! Bhaiya sun rahe hain.'], ['Mummy ka phone aaya tha.', 'Phir? Kab aa rahi hain... hai Bhagwan.']],
  family: [['Beta, seedha baitho.', 'Mummy, uncle ki gaadi mein AC kyun nahi hai?'], ['Homework ho gaya?', 'Mummy dekho, kitna bada bus!']]
};
const ME = { name: 'You (driver)', face: '🧢' };
const L = {
  brake: ['Aaram se brake maaro bhaiya! Naak aage lag gayi.', 'Itna zor se brake? Chai hoti toh sab gir jaati!'],
  turn: ['Arre arre! Mod pe dheere, main idhar se udhar ho gaye!', 'Yeh taxi hai ya race car? Dheere modo!'],
  wrong: ['Bhaiya wrong side chal rahe ho! Saamne se truck aa jayega!', 'Left mein chalo! Challan kategi aapki.'],
  offroad: ['Footpath pe kyun chadha diya? Sadak kam pad gayi kya?', 'Yeh sadak nahi hai bhaiya! Neeche utaro!'],
  nearped: ['Aadmi dekho! Kisi ko maar doge!', 'Bhaiya sambhal ke, log chal rahe hain!'],
  crash2: ['Phir se thok di?! Aapko licence kisne diya?', 'Bas bahut hua! Ek aur baar aur main utar jaunga.'],
  demand: ['Gaadi roko! Abhi ke abhi! Mujhe yahin utarna hai!', 'Rok do bhaiya! Jaan pyaari hai mujhe!'],
  quit: ['Kiraya? Ek paisa nahi milega. Complaint alag karunga!', 'Aise driver ke saath kabhi nahi. Main auto le lunga.'],
  call: ['Hello bhaiya? Main {from} mein road ke kinare wait kar rahe hain. Jaldi aa jaiye na.', 'Haan ji, cab wale bhaiya? {from} pe hoon, peeli light ke paas. Kitna time lagega?', 'Bhaiya location mil gayi na? {from} mein hi hoon. Dhoop bahut hai, jaldi aana.'],
  greet: ['Namaste bhaiya! {to} chalna hai. Meter se hi chaloge na?', 'Uff, finally! {to} le chalo. Thoda jaldi, meeting hai.', 'Haan bhaiya, {to}. Ring Road se mat le jaana, wahan jam rehta hai.', 'Chaliye {to}. Aur AC hai kya is gaadi mein? Nahi? Koi baat nahi.'],
  chat: ['Aur bhaiya, aaj dhanda kaisa chal raha hai?', 'Yeh purani Maruti abhi bhi badhiya chalti hai, haan!', 'Delhi ka traffic na, poochho hi mat.', 'Bhaiya aap Delhi ke hi ho, ya bahar se aaye ho?', 'Petrol ke daam dekhe aapne? Aag lagi hui hai.', 'Haan mummy, raaste mein hoon. Bas pahunch rahe hain.', 'Wahan ke chhole bhature bade famous hain, kabhi khaaye aapne?'],
  night: ['Raat ko Delhi kitni alag lagti hai na.', 'Itni raat ho gayi, ghar pe sab wait kar rahe honge.'],
  morning: ['Subah subah itni thand! Ek adrak wali chai ho jaati toh mazaa aa jaata.', 'Office ke liye late ho raha hai bhaiya, thoda tez.'],
  fast: ['Bhaiya dheere! Plane nahi udaana hai.', 'Arre arre, itni speed? Mujhe zinda pahunchna hai.'],
  stuck: ['Kya hua bhaiya? Ruk kyun gaye?', 'Meter chal raha hai aur gaadi khadi hai. Chaliye na.'],
  late: ['Bhaiya bahut late ho gaya. Itni der toh auto mein bhi nahi lagti.', 'Mera boss aaj meri class lagayega, pakka.'],
  horn: ['Itna horn mat bajaiye bhaiya, sar dard ho raha hai.', 'Horn bajane se jam thodi khulega.'],
  bump: ['Ouch! Aaram se bhaiya!', 'Arre! Dhyan se chalaiye.', 'Kya kar rahe ho yaar, chai gir jaati meri!'],
  crash: ['Hey Bhagwan! Pagal ho kya? Accident ho gaya!', 'Bas! Aise chalate hain? Meri kamar gayi!', 'Mummy! Bhaiya brake hota hai gaadi mein, pata hai na?'],
  broken: ['Bhaiya gaadi ki halat toh dekho, dhuaan nikal raha hai. Garage le jao isko.', 'Yeh gaadi pahunchayegi bhi ya dhakka lagana padega?'],
  good: ['Bahut badhiya chalayi bhaiya! Yeh lo paise, chai pee lena.', 'Shukriya ji. Full five star!', 'Arre wah, time se pehle pahuncha diya. Thank you bhaiya.'],
  okay: ['Theek hai bhaiya, yeh lo. Thoda sambhal ke chalaya karo.', 'Pahunch toh gaye. Chalo, thank you.'],
  bad: ['Kabhi nahi baithungi... matlab, baithenge is cab mein! Ek star.', 'Licence kisne diya aapko? Paise kaat ke de rahe hain.'],
  sorry: ['Sorry ji, galti ho gayi.', 'Maaf karna, woh saamne wala achanak aa gaya.', 'Tension mat lo ji, main hoon na.'],
  reply: ['Haan ji, bas pahunchne hi wale hain.', 'Sab badhiya ji, aapki dua hai.', 'Ji, shortcut pata hai mujhe.'],
  other: ['Abey andha hai kya? Dekh ke chala!', 'O bhai! Meri gaadi thok di!', 'Licence jeb mein rakh ke chalata hai kya?'],
  ped: ['Oye! Dekh ke!', 'Arre bhaiya, maaroge kya?', 'Footpath pe gaadi chadha rahe ho!', 'Andhe ho kya?']
};
// each passenger has a temperament that changes what they say and how they feel about it
const PERSONAS = ['cheerful', 'hothead', 'shy', 'joker', 'filmy', 'gossip'];
const LP = {
  greet: { cheerful: ['Namaste bhaiya! Kitna accha din hai na? {to} chaliye.', 'Hello ji! Wah, Maruti 800! Mere papa ke paas bhi yahi thi. {to} chalna hai.'], hothead: ['Aadha ghanta ho gaya khade khade! {to}. Jaldi!', 'Finally aa gaye! Ab {to} chalo, aur bahana mat banana.'], shy: ['Ji... namaste. {to} jaana tha... agar aapko dikkat na ho toh.', 'Um... bhaiya... {to}. Thank you ji.'], joker: ['Bhaiya, {to} le chalo. Rocket mode hai gaadi mein, ya sirf dhakka mode?', 'Namaste ji! {to}. Kiraya zyada hua toh main gaana sunaunga, soch lo!'] },
  chat: { cheerful: ['Aaj na, mera promotion hua hai! Ghar pe mithai le ja rahe hain.', 'Gaana lagaiye na bhaiya, koi purana Kishore Kumar wala.'], hothead: ['Yeh sarkar bhi na, sadak banati hai aur agle din khod deti hai!', 'Office wale samajhte hain hum insaan nahi, machine hain.'], shy: ['Aap... aap bahut aaram se chalate hain. Accha lagta hai.', 'Woh... aaj pehli baar akele cab mein baithe hain.'], joker: ['Bhaiya pata hai, Delhi mein teen cheez fix hain. Jam, garmi, aur padosi ka sawaal, beta shaadi kab?', 'Maine gym join kiya tha. Fees bhari, bas. Paisa fit ho gaya unka!', 'Ha ha! Woh auto wala dekho, ulta indicator de ke seedha ja raha hai!'] },
  bump: { cheerful: ['Arre! Koi baat nahi, sambhal ke ji.'], hothead: ['Aankhein hain ya button? Dhyan se!'], shy: ['Aah... ji... thoda dheere, please...'], joker: ['Wah bhaiya, free mein jhoola bhi mil raha hai!'] },
  crash: { cheerful: ['Oh no! Aap theek ho na bhaiya? Chot toh nahi lagi?'], hothead: ['Pagal ho kya?! Police mein complaint karunga!'], shy: ['Mummy... mujhe bahut darr lag raha hai...'], joker: ['Hey Bhagwan! Bhaiya, seedha upar ka ride book nahi kiya tha!'] },
  smooth: { cheerful: ['Wah bhaiya! Kya smooth chalate ho, mazaa aa gaya!'], hothead: ['Hmm. Pehli baar koi dhang se chala raha hai. Accha hai.'], shy: ['Aap... sach mein bahut accha chalate hain ji.'], joker: ['Itni smooth? Bhaiya aap pehle hawai jahaz udate the kya?'] },
  r_polite: { cheerful: ['Aap kitne sweet ho bhaiya, dil khush kar diya!'], hothead: ['Theek hai, theek hai. Aap aadmi acche lagte ho.'], shy: ['Ji... thank you... aap bhi bahut acche hain.'], joker: ['Itni tameez? Bhaiya Delhi mein naye ho kya?'] },
  r_joke: { cheerful: ['Ha ha ha! Bhaiya aap toh kamaal ho!'], hothead: ['Heh... chalo, hasa diya aapne. Gussa thoda kam hua.'], shy: ['Hee hee... aap bhi na...'], joker: ['Ha ha ha! Arre yaar, yeh waala main copy karunga!'] },
  r_rude: { cheerful: ['Arre, aise kyun bol rahe ho? Mood kharab kar diya.'], hothead: ['Kya bola?! Tameez se baat karo, warna yahin utar do!'], shy: ['S... sorry ji... main chup rehti hoon.'], joker: ['Oho! Bhaiya ne aaj karela khaya hai lagta hai!'] }
};
LP.greet.filmy = ['Driver sahab! Zindagi aur maut ka sawaal hai... {to} le chalo!', 'Aa gaye aap! Meri aankhein taras gayi thi. {to}, jaldi!'];
LP.greet.gossip = ['Haan bhaiya {to}. Aur sunao, aapke mohalle mein kya chal raha hai?', '{to} chalo. Raaste mein poori kahani sunati hoon, padosan wali!'];
LP.chat.filmy = ['Jis din meri picture banegi na, aapko bhi role dilaunga.', 'Usne mujhe chhod diya bhaiya... sirf isliye ki mere paas Maruti nahi thi!', 'Yeh sheher... yeh sadkein... sab mujhse kuch kehte hain.'];
LP.chat.gossip = ['Aapko pata hai? Upar wale Gupta ji ne nayi gaadi li hai, loan pe!', 'Meri saas ne phir wahi daal banayi. Teesra din!', 'Kisi ko batana mat, par hamari colony mein na... chhodo, batati hoon!'];
LP.bump.filmy = ['Aah! Meri kamar! Meri jawani!']; LP.bump.gossip = ['Uff! Lagta hai licence jugaad se mila hai.'];
LP.crash.filmy = ['Nahiii! Bhagwan! Maine abhi duniya dekhi hi kya hai!', 'Agar main na bachu... toh meri maa se kehna... kiraya de diya tha!'];
LP.crash.gossip = ['Hai Ram! Yeh toh poori colony ko bataungi!'];
LP.smooth.filmy = ['Wah ustaad! Kya haath hai... chooom loon?']; LP.smooth.gossip = ['Accha chalate ho. Verma ji ke driver se toh lakh guna behtar.'];
LP.brake = { filmy: ['Aise brake maaroge toh dil bahar aa jayega!'], hothead: ['Brake hai ya hathoda?! Dimaag ghuma diya!'], shy: ['Ji... thoda... aaram se...'], joker: ['Brake test ho gaya, pass! Ab meri gardan wapas jodo.'] };
LP.wrong = { filmy: ['Ulti raah pe mat le chalo mujhe... zindagi pehle hi ulti hai!'], gossip: ['Wrong side! Kal akhbaar mein hamara naam aayega!'], joker: ['Bhaiya London mein nahi hain... arre nahi, yahan bhi left hi chalta hai!'] };
LP.r_polite.filmy = ['Aap... aap insaan nahi, farishta ho!']; LP.r_polite.gossip = ['Kitne sanskari ho! Meri bhatiji se shaadi karoge?'];
LP.r_joke.filmy = ['Ha ha! Comedy, action, drama... full paisa vasool!']; LP.r_joke.gossip = ['Hi hi hi! Yeh toh kitty party mein sunaungi!'];
LP.r_rude.filmy = ['Itni beizzati... is dil ke tukde tukde kar diye aapne!']; LP.r_rude.gossip = ['Achha?! Ab dekhna, poore Delhi mein aapki burai karungi!'];
const KEYMOOD = {
  filmy: { call: 'impressed', greet: 'impressed', chat: 'crying', bump: 'crying', crash: 'crying', smooth: 'impressed', r_polite: 'impressed', r_joke: 'funny', r_rude: 'crying' },
  gossip: { call: 'happy', greet: 'happy', chat: 'funny', bump: 'angry', crash: 'scared', smooth: 'happy', r_polite: 'happy', r_joke: 'funny', r_rude: 'angry' },
  cheerful: { call: 'happy', greet: 'happy', chat: 'happy', bump: 'scared', crash: 'scared', smooth: 'impressed', r_polite: 'happy', r_joke: 'funny', r_rude: 'angry' },
  hothead: { call: 'angry', greet: 'angry', chat: 'angry', bump: 'angry', crash: 'angry', smooth: 'impressed', r_polite: 'neutral', r_joke: 'funny', r_rude: 'angry' },
  shy: { call: 'shy', greet: 'shy', chat: 'shy', bump: 'scared', crash: 'scared', smooth: 'shy', r_polite: 'shy', r_joke: 'shy', r_rude: 'shy' },
  joker: { call: 'funny', greet: 'funny', chat: 'funny', bump: 'funny', crash: 'scared', smooth: 'impressed', r_polite: 'funny', r_joke: 'funny', r_rude: 'funny' }
};
const ANYMOOD = { brake: 'angry', turn: 'scared', wrong: 'angry', offroad: 'angry', nearped: 'scared', crash2: 'angry', demand: 'angry', quit: 'angry', morning: 'neutral', night: 'neutral', fast: 'scared', stuck: 'angry', late: 'angry', horn: 'angry', broken: 'scared', good: 'happy', okay: 'neutral', bad: 'angry', sorry: 'shy', reply: 'neutral', other: 'angry', ped: 'angry' };
function line(k) {
  const per = ride.persona || 'cheerful', sp = ride.party && ride.party.members[ride.speaker];
  const kind = sp ? (sp.age !== 'adult' ? sp.age : ride.party.type) : '', special = TP[kind] && TP[kind][k];
  const own = special || (LP[k] && LP[k][per]);
  pendingMood = KEYMOOD[per][k] || ANYMOOD[k] || 'neutral';
  if (k === 'good' && (per === 'cheerful' || per === 'joker')) pendingMood = 'impressed';
  let text = own && (special || !L[k] || Math.random() < 0.8) ? mpick(own) : mpick(L[k]);
  if (sp && sp.age === 'child') text = text.replace(/bhaiya/gi, 'uncle'); else if (sp && sp.age === 'old') text = text.replace(/bhaiya/gi, 'beta');
  if (ride.persona === 'shy' && k === 'good') pendingMood = 'shy';
  return text.replace('{from}', ride.pick ? ride.pick.name : '').replace('{to}', ride.drop ? ride.drop.name : '');
}
// answering the passenger: 1 polite, 2 joke, 3 rude
const REPLIES = [['polite', ['Ji bilkul, aap aaram se baithiye.', 'Aapki baat sahi hai ji. Pani chahiye toh batana.']], ['joke', ['Ji, meri gaadi aur main, dono ko chai se hi chalna aata hai!', 'Tension mat lo, brake kabhi kabhi kaam karta hai!']], ['rude', ['Chup chaap baitho na, gaadi chalane do.', 'Itna bolna hai toh metro se jao.']]];
let replyUntil = 0, replyTimer = 0;
function banter(lines) {
  const speak = (i) => { const p = ride.party.members[i]; ride.speaker = i; return say({ name: p.name, female: p.female, age: p.age, rider: true }, lines[i], 0, ride.party.type === 'couple' ? (i ? 'shy' : 'happy') : (i ? 'funny' : 'neutral')); };
  const party = ride.party; if (speak(0)) setTimeout(() => { if (ride.state === 'toDrop' && ride.party === party) { talkUntil = 0; if (speak(1)) showReplies(); } }, 2000 + lines[0].length * 70);
}
function showReplies() { clearTimeout(replyTimer); replyTimer = setTimeout(() => { if (ride.state !== 'toDrop') return; replyUntil = performance.now() + 7000; $('replies').style.display = 'flex'; $('talk').classList.add('show'); clearTimeout(talkTimer); talkTimer = setTimeout(() => { $('talk').classList.remove('show'); hideReplies(); }, 7000); }, 900); }
function hideReplies() { clearTimeout(replyTimer); replyUntil = 0; $('replies').style.display = 'none'; }
function answer(i) {
  if (performance.now() > replyUntil || ride.state !== 'toDrop') return;
  const [kind, texts] = REPLIES[i]; say(ME, mpick(texts), 2, kind === 'rude' ? 'angry' : kind === 'joke' ? 'funny' : 'happy');
  chatT = 16; setTimeout(() => { if (ride.state === 'toDrop') say(riderWho(), line('r_' + kind), 2); }, 3400);
}
document.querySelectorAll('#replies button').forEach((el, i) => { el.addEventListener('mousedown', (e) => e.stopPropagation()); el.addEventListener('click', () => { answer(i); el.blur(); }); });
let chatT = 14, stopT = 0, fastCool = 0, hornT = 0, pedCool = 0, lateSaid = false, smoothT = 0, smoothBumps = 0, praised = false;
function updateTalk(dt) {
  updateFaces(dt);
  fastCool -= dt; pedCool -= dt; hornT = keys['h'] ? hornT + dt : 0;
  const spd = Math.abs(car.v);
  if (ride.state === 'toDrop') {
    chatT -= dt; stopT = spd < 0.5 ? stopT + dt : 0;
    if (spd > 23 && fastCool <= 0) { if (say(riderWho(), line('fast'), 1)) fastCool = 18; }
    if (stopT > 9) { say(riderWho(), line('stuck'), 1); stopT = -8; }
    if (!lateSaid && ride.t > ride.allow) { lateSaid = say(riderWho(), line('late'), 1); }
    smoothT = spd > 6 && spd < 20 && ride.bumps === smoothBumps ? smoothT + dt : 0; smoothBumps = ride.bumps;
    if (smoothT > 14 && !praised) { praised = say(riderWho(), line('smooth'), 1); }
    if (hornT > 1.4) { say(riderWho(), line('horn'), 1); hornT = -10; }
    if (chatT <= 0) { const r = Math.random(), k = car.damage > 55 && r < 0.4 ? 'broken' : (tod >= 20 || tod < 5) && r < 0.6 ? 'night' : tod < 10 && r < 0.6 ? 'morning' : 'chat'; const pair = BANTER[ride.party.type];
      if (pair && k === 'chat' && Math.random() < 0.6) banter(mpick(pair)); else if (say(riderWho(), line(k), 0) && k === 'chat') showReplies(); chatT = 15 + Math.random() * 14; }
  }
  watchStreet(dt);
  ambientChatter(dt); streetNoise(dt); animals(dt); updateWorkers(dt); checkWaypoint(); watchDrift(dt);
  watchDriving(dt);
}
// each kind of person on the footpath has a voice (pitch, rate), lines and body language
const CHARS = {
  filmy: { title: 'Filmy Raju', face: '🕺', pitch: 1.1, rate: 0.9, look: ['Wah! Kya gaadi hai... bilkul hero wali entry!', 'Ae meri Maruti... tu kahan thi itne saal!'], scared: ['Nahiiiii! Main itni jaldi nahi mar sakta!', 'Rukooo! Ghar pe boodhi maa intezaar kar rahi hai!'], angry: ['Tumne mujhe horn maara? Mujhe?! Yeh beizzati yaad rakhunga!', 'Kutte... kameene... nahi nahi, gaadi waale!'], point: ['Hai! Is bechari gaadi pe itna zulm... kisne kiya?', 'Yeh zakhm... yeh dard... bumper ro raha hai!'], idle: ['Picture abhi baaki hai mere dost!', 'Zindagi badi honi chahiye, lambi nahi.'] },
  aunty: { title: 'Gossip Aunty', face: '👵', female: true, pitch: 1.18, rate: 1.22, look: ['Arre yeh toh wahi taxi wala hai! Sunita bol rahi thi iske baare mein.', 'Beta, shaadi hui tumhari? Gaadi toh theek thaak hai.'], scared: ['Hai Ram hai Ram! Mera dil! Pani laao koi!', 'Uii maa! Aajkal ke ladke, bilkul tameez nahi!'], angry: ['Aye! Tumhari mummy ko bataun? Horn bajata hai!', 'Sharam nahi aati? Ghar mein maa behen nahi hai kya!'], point: ['Dekho dekho! Gaadi thok ke ghoom raha hai. Pakka peeke chalayi hogi!', 'Hmm! Maine toh pehle hi kaha tha, yeh ladka theek nahi chalata.'], idle: ['Suna? Sharma ji ki beti ne love marriage kar li!', 'Tamatar assi rupaye! Loot macha rakhi hai.'] },
  uncle: { title: 'Gussewale Uncle', face: '👴', pitch: 0.72, rate: 1.05, look: ['Kya ghoor raha hai? Aage dekh ke chala.', 'Hamare zamane mein aisi gaadi ki izzat hoti thi.'], scared: ['Ruk! Ruk saale! Abhi batata hoon!', 'Arre O! Jaan leni hai kya sadak pe!'], angry: ['Band kar yeh pon pon! Kaan phaad diye!', 'Jaanta hai main kaun hoon? Mera saala police mein hai!'], point: ['Aur chalao tez! Ab bharo paise!', 'Yeh haal kar diya? Licence khareeda tha kya?'], idle: ['Is desh ka kuch nahi ho sakta.', 'Bijli ka bill dekha? Dimaag kharab!'] },
  youth: { title: 'College wala', face: '🧑', pitch: 1.06, rate: 1.16, look: ['Bro, vintage ride! Full aesthetic yaar.', 'Bhai ek selfie le loon gaadi ke saath?'], scared: ['Bro bro BRO! Kya kar raha hai!', 'Oh teri! Bach gaya yaar!'], angry: ['Chill kar bhai, horn se raasta nahi banta.', 'Abey! Scene kya hai tera?'], point: ['Bhai video bana raha hoon, viral hoga yeh!', 'Gaadi ka toh kalyaan ho gaya bro. RIP bumper.'], idle: ['Yaar kal exam hai aur syllabus bhi nahi pata.', 'Metro se chalein? Jam dekh le.'] },
  kid: { title: 'Chhotu', face: '🧒', pitch: 1.6, rate: 1.15, look: ['Taxi taxi! Uncle ek round!', 'Mummy dekho, peeli patti wali gaadi!'], scared: ['Mummyyyy! Gaadi aa gayi!', 'Bhaago bhaago!'], angry: ['Pee pee poo poo! Aur bajao uncle!', 'Uncle gande! Darra diya!'], point: ['Hawww! Gaadi toot gayi! Ab daant padegi!', 'Uncle ne gaadi phod di! He he he!'], idle: ['Gola wale bhaiya! Ek kala khatta!', 'Aaj toh patang udaunga!'] },
  office: { title: 'Office wale', face: '👔', pitch: 0.95, rate: 1.12, look: ['Taxi! Nehru Place chaloge? Nahi? Theek hai.', 'Haan sir, bas pahunch raha hoon... abhi ghar se nikla hoon.'], scared: ['Excuse me! Are you mad?!', 'Arre yaar! Coffee gira di meri!'], angry: ['Itna horn? Meeting chal rahi hai phone pe!', 'Traffic police! Koi toh pakdo isko!'], point: ['Insurance hai na? Warna gaye.', 'Itna bada dent... mahine ki salary gayi.'], idle: ['Boss ne phir Sunday ko bulaya hai.', 'Haan haan, report kal tak pakka.'] }
};
const castPed = (p) => { const h = p.spec.h; p.arch = h < 0.8 ? 'kid' : p.spec.female ? (Math.random() < 0.55 ? 'aunty' : 'youth') : p.spec.hair === '#dcd9d3' ? 'uncle' : mpick(['filmy', 'uncle', 'youth', 'office', 'office']); };
for (const p of peds) { castPed(p); const r = Math.random(); if (r < 0.12) { p.act = 'chat'; p.sp = 0; } else if (r < 0.2) { p.act = 'phone'; p.sp *= 0.6; } }
const whoIs = (p, face) => { const c = CHARS[p.arch]; return { name: c.title, female: c.female || p.spec.female, face: face || c.face, pitch: c.pitch, rate: c.rate }; };
const PEDMOOD = { look: 'happy', scared: 'scared', angry: 'angry', point: 'impressed' };
let ambientT = 6;
function ambientChatter(dt) {
  ambientT -= dt; if (ambientT > 0) return; ambientT = 9 + Math.random() * 9;
  const near = (o) => Math.hypot(o.x - car.x, o.z - car.z) < 20;
  const v = stalls.find((st) => near(st)); if (v && Math.random() < 0.65) { say({ name: v.title, face: v.face, pitch: v.pitch, rate: v.rate }, mpick(v.calls), 0, 'happy'); return; }
  for (const p of peds) { const [x, z] = pedXZ(p); if (Math.abs(x - car.x) < 14 && Math.abs(z - car.z) < 14 && !p.kind) { say(whoIs(p), mpick(CHARS[p.arch].idle), 0, 'neutral'); return; } }
}
let streetCool = 0, missCool = 0;
function alertPed(p, kind, secs) { p.kind = kind; p.alert = secs; }
function watchStreet(dt) {
  streetCool -= dt; missCool -= dt;
  const spd = Math.abs(car.v), horn = keys['h'];
  for (const p of peds) {
    const q = pedXZ(p), dx = q[0] - car.x, dz = q[1] - car.z; if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;
    const d = Math.hypot(dx, dz); if (d > 12) continue;
    let kind = null;
    if (d < 3.2 && spd > 3) { kind = 'angry'; p.off += (p.off > 45 ? -1 : 1) * 1.6; p.dir *= -1; }
    else if (spd > 12 && d < 11) kind = 'scared';
    else if (horn && d < 11) kind = 'angry';
    else if (car.damage > 30 && d < 10) kind = 'point';
    else if (d < 6) kind = 'look';
    if (!kind || (p.kind === kind && p.alert > 0.4) || (kind === 'look' && p.kind)) continue;
    alertPed(p, kind, kind === 'look' ? 2 : 2.8);
    if (streetCool <= 0 && say(whoIs(p, EMO[kind]), mpick(CHARS[p.arch][kind]), 0, PEDMOOD[kind])) streetCool = 6;
  }
  // near misses with other traffic
  if (spd > 9 && missCool <= 0) for (const v of vehicles) { vehPos(v, tmpP); const d = Math.hypot(tmpP[0] - car.x, tmpP[1] - car.z); if (d < 3.4 && d > 2.2) { say({ name: 'Other driver', face: '😠' }, mpick(['O bhai! Dekh ke!', 'Lane mein chalo yaar!', 'Jaldi hai toh udke jao!']), 0, 'angry'); thud(3); missCool = 8; break; } }
}
// a crash draws a crowd
function crowdAfterCrash() {
  meme('crash');
  let spoke = false;
  for (const p of peds) { const q = pedXZ(p); if (Math.hypot(q[0] - car.x, q[1] - car.z) > 30) continue; alertPed(p, car.damage > 30 ? 'point' : 'scared', 5 + Math.random() * 3); if (!spoke) { spoke = true; setTimeout(() => say(whoIs(p, '😱'), mpick(CHARS[p.arch][car.damage > 30 ? 'point' : 'scared']), 0, 'scared'), 6500); } }
}
// the passenger keeps an eye on how you drive
let prevV = 0, wrongT = 0, offT = 0, gripeCool = 0; const lastGripe = {};
function gripe(k) {
  const now = performance.now(); if (ride.state !== 'toDrop' || ride.quit || gripeCool > 0 || now - (lastGripe[k] || -1e9) < 16000) return;
  if (say(riderWho(), line(k), 1)) { meme('gripe'); lastGripe[k] = now; gripeCool = 5; ride.reckless = (ride.reckless || 0) + 1; }
}
function watchDriving(dt) {
  const spd = Math.abs(car.v), decel = (prevV - spd) / Math.max(dt, 0.001); prevV = spd; gripeCool -= dt;
  if (ride.state !== 'toDrop') { wrongT = offT = 0; return; }
  if (ride.quit) { if (spd < 1.5) passengerQuits(); return; }
  if (decel > 11 && decel < 60 && spd > 4) gripe('brake');
  if (spd * spd * Math.abs(Math.tan(car.steer)) / 2.4 > 8.5) gripe('turn');
  const dx = car.x - roadC(nearK(car.x)), dz = car.z - roadC(nearK(car.z)), sh = Math.sin(car.h), ch = Math.cos(car.h);
  const crossing = Math.abs(dx) < 10 && Math.abs(dz) < 10;
  const wrong = !crossing && car.v > 5 && ((Math.abs(sh) < 0.3 && Math.abs(dx) < 8 && dx * ch < -0.8) || (Math.abs(ch) < 0.3 && Math.abs(dz) < 8 && -dz * sh < -0.8));
  wrongT = wrong ? wrongT + dt : 0; if (wrongT > 1.6) gripe('wrong');
  offT = Math.abs(dx) > 9.5 && Math.abs(dz) > 9.5 && spd > 4 ? offT + dt : 0; if (offT > 0.4) gripe('offroad');
  if (spd > 8) for (const p of peds) { const q = pedXZ(p); if (Math.abs(q[0] - car.x) < 4.5 && Math.abs(q[1] - car.z) < 4.5) { gripe('nearped'); break; } }
}
function passengerQuits() {
  meme('quit');
  say(riderWho(), line('quit'), 2);
  stats.rides++; stats.ratingSum += 1; try { localStorage.setItem('dilliCab', JSON.stringify(stats)); } catch (e) {}
  ride.quit = false; ride.state = 'idle'; ride.idleT = -6; dropMarker.visible = false;
  toast('Passenger walked out — no fare, 1★ rating', 3600);
}
// ───────────────────────── faces and body language ─────────────────────────
// draws eyes, brows and mouth for a mood; used on the 3D head and the portrait
function features(x, cx, cy, k, mood, open, blink) {
  const E = (px, py, rx, ry, col) => { x.fillStyle = col; x.beginPath(); x.ellipse(cx + px * k, cy + py * k, rx * k, Math.max(0.5, ry * k), 0, 0, 7); x.fill(); };
  const Ln = (pts, col, w) => { x.strokeStyle = col; x.lineWidth = w * k; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx + pts[0] * k, cy + pts[1] * k); if (pts.length === 6) x.quadraticCurveTo(cx + pts[2] * k, cy + pts[3] * k, cx + pts[4] * k, cy + pts[5] * k); else x.lineTo(cx + pts[2] * k, cy + pts[3] * k); x.stroke(); };
  const wide = mood === 'scared' || mood === 'impressed';
  for (const s of [-1, 1]) {
    if (blink || mood === 'funny' || mood === 'happy') Ln([s * 23 - 10, -8, s * 23, -18, s * 23 + 10, -8], '#1a0f0a', 4);
    else { E(s * 23, -10, 11, wide ? 10 : 7, '#f6f6f6'); E(s * 23 + (mood === 'shy' ? 4 : 0), mood === 'shy' ? -7 : -10, wide ? 4.5 : 5.5, wide ? 4.5 : 5.5, '#1a0f0a'); if (mood === 'impressed') E(s * 23 + 2, -12, 2, 2, '#fff'); }
    const inner = mood === 'angry' ? 8 : mood === 'scared' || mood === 'shy' || mood === 'crying' ? -8 : wide ? -5 : 0, lift = wide ? -5 : 0;
    Ln([s * 37, -27 + lift - inner * 0.4, s * 10, -27 + lift + inner], '#1a0f0a', 6);
  }
  if (mood === 'shy' || mood === 'funny') for (const s of [-1, 1]) E(s * 36, 14, 12, 7, 'rgba(230,80,100,0.45)');
  if (mood === 'crying') { for (const s of [-1, 1]) { E(s * 25, 8, 4.5, 16, '#57b4ff'); E(s * 27, 32, 4, 6, '#8fd0ff'); } E(0, 44, 13, 9 + open * 6, '#4a1210'); }
  else if (mood === 'angry') { if (open > 0.3) E(0, 42, 17, 10, '#4a1210'); else Ln([-18, 46, 0, 32, 18, 46], '#7a1f1c', 6); }
  else if (mood === 'happy' || mood === 'funny' || mood === 'impressed') { const h = (mood === 'funny' ? 17 : 11) * (0.55 + open * 0.6); x.fillStyle = '#5a1614'; x.beginPath(); x.ellipse(cx, cy + 36 * k, 20 * k, h * k, 0, 0, Math.PI); x.fill(); Ln([-20, 36, 20, 36], '#9a4a48', 4); Ln([-13, 39, 13, 39], '#fff', 3); }
  else if (mood === 'scared') E(0, 43, 9, 7 + open * 7, '#4a1210');
  else if (mood === 'shy') Ln([-9, 41, 0, 45, 9, 41], '#9a4a48', 4);
  else E(0, 40, 15, 3.5 + open * 7, '#8a3a38');
}
const faceCache = {};
function faceTexFor(mood, open) {
  const key = mood + open;
  if (!faceCache[key]) { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 256); x.fillStyle = 'rgba(120,60,50,0.25)'; x.fillRect(124, 122, 8, 28); features(x, 128, 128, 1, mood, open); faceCache[key] = new THREE.CanvasTexture(c); }
  return faceCache[key];
}
const faceMatOf = (j) => j.head.children.find((m) => m.geometry === HG.head).material;
function poseSeated(j, mood, talking, t) {
  const A = (s) => j['arm' + s], F = (s) => j['fore' + s];
  j.torso.rotation.set(-0.08, 0, 0); j.head.rotation.set(0, 0, 0);
  A('L').rotation.set(-0.35, 0, 0.1); A('R').rotation.set(-0.35, 0, -0.1); F('L').rotation.set(-1.0, 0, 0); F('R').rotation.set(-1.0, 0, 0);
  const w = Math.sin(t * 11);
  if (talking) { j.head.rotation.y = -0.75; j.head.rotation.x = Math.sin(t * 6) * 0.06; A('R').rotation.x = -0.55 + Math.sin(t * 4.3) * 0.18; F('R').rotation.x = -1.35 + Math.sin(t * 5.1) * 0.3; }
  if (mood === 'angry') { j.torso.rotation.x = 0.1; j.head.rotation.y = -0.85 + Math.sin(t * 9) * 0.18; A('R').rotation.set(-1.5 + w * 0.2, 0, -0.35); F('R').rotation.x = -1.3 + w * 0.45; }
  else if (mood === 'happy') { j.head.rotation.x = Math.sin(t * 7) * 0.14; A('L').rotation.x = -0.6; }
  else if (mood === 'impressed') { j.head.rotation.z = 0.14; A('R').rotation.set(-1.45, 0, -0.2); F('R').rotation.x = -0.55; A('L').rotation.set(-1.0, 0, 0.3); F('L').rotation.x = -1.6; }
  else if (mood === 'shy') { j.head.rotation.set(0.38, 0.55, 0.1); A('R').rotation.set(-0.9, 0, 0.45); F('R').rotation.x = -2.15; }
  else if (mood === 'funny') { const q = Math.abs(Math.sin(t * 9)); j.torso.rotation.x = -0.08 + q * 0.14; j.head.rotation.x = -0.25 + q * 0.2; A('L').rotation.set(-0.75, 0, -0.2); F('L').rotation.x = -1.7; }
  else if (mood === 'crying') { j.head.rotation.x = 0.2 + Math.sin(t * 13) * 0.06; j.torso.rotation.x = 0.06 + Math.sin(t * 9) * 0.03; A('L').rotation.set(-1.25, 0, -0.25); A('R').rotation.set(-1.25, 0, 0.25); F('L').rotation.x = -2.0; F('R').rotation.x = -2.0; }
  else if (mood === 'scared') { j.torso.rotation.x = -0.22; j.head.rotation.x = -0.12; for (const s of ['L', 'R']) { A(s).rotation.x = -1.35 + w * 0.06; F(s).rotation.x = -0.3; } }
}
const portrait = $('portrait').getContext('2d');
function updateFaces() {
  poseArms();
  for (const m of playerB.frontSeats || []) m.visible = camMode !== 3;
  const now = performance.now(), t = now / 1000, mood = now < moodUntil ? riderMood : 'neutral', talking = now < speakingUntil && riderMood === mood && now < moodUntil;
  const open = talking ? (Math.sin(t * 17) + Math.sin(t * 29) > 0 ? 1 : 0) : 0;
  if (!ride.party || !seated.length) return;
  const riding = ride.state === 'toDrop', idx = Math.min(ride.speaker, ride.party.members.length - 1);
  ride.party.members.forEach((m, i) => {
    const sit = seated[i]; sit.root.visible = riding; const mine = i === idx;
    if (riding) { poseSeated(sit, mood, talking && mine, t + i); if (m.age === 'old') sit.torso.rotation.x += 0.14; faceMatOf(sit).map = faceTexFor(mood, mine ? open : 0); }
    else if (ride.state === 'toPickup') faceMatOf(riders[i]).map = faceTexFor(mood === 'neutral' ? 'happy' : mood, mine ? open : 0);
  });
  if (!$('talk').classList.contains('rider')) return;
  const who = ride.party.members[idx], sp = who.spec, fem = who.female, x = portrait, shake = mood === 'angry' ? Math.sin(t * 40) * 1.5 : mood === 'funny' ? Math.sin(t * 18) * 2 : 0;
  x.clearRect(0, 0, 160, 160); x.save(); x.translate(shake, talking ? Math.sin(t * 6) * 1.5 : 0);
  x.fillStyle = sp.top; x.beginPath(); x.ellipse(80, 170, 62, 34, 0, 0, 7); x.fill();
  if (fem) { x.fillStyle = sp.hair; x.beginPath(); x.ellipse(80, 90, 56, 66, 0, 0, 7); x.fill(); }
  x.fillStyle = mood === 'angry' ? '#c9704f' : sp.skin; x.beginPath(); x.ellipse(80, who.age === 'child' ? 88 : 82, who.age === 'child' ? 48 : 45, who.age === 'child' ? 50 : 56, 0, 0, 7); x.fill();
  x.fillStyle = sp.turban ? sp.cap : sp.hair; x.beginPath(); x.ellipse(80, 48, 47, sp.turban ? 30 : 24, 0, Math.PI, 0); x.fill();
  features(x, 80, 84, 0.95, mood, talking ? 0.2 + Math.abs(Math.sin(t * 13)) * 0.8 : 0, (t % 3.7) < 0.12);
  if (who.age === 'old') { x.strokeStyle = '#333'; x.lineWidth = 3; for (const e of [-1, 1]) { x.beginPath(); x.arc(80 + e * 22, 74, 15, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(73, 74); x.lineTo(87, 74); x.stroke(); x.strokeStyle = 'rgba(70,35,20,0.45)'; x.lineWidth = 2; for (const y of [46, 53]) { x.beginPath(); x.moveTo(60, y); x.quadraticCurveTo(80, y - 4, 100, y); x.stroke(); } }
  x.font = '30px sans-serif'; x.textAlign = 'center';
  if (mood === 'angry') x.fillText('💢', 134, 36); else if (mood === 'scared') x.fillText('💦', 134, 50); else if (mood === 'impressed') x.fillText('✨', 134, 40); else if (mood === 'funny') x.fillText('🤣', 136, 40); else if (mood === 'shy') x.fillText('🙈', 136, 134);
  x.restore();
}
// ───────────────────────── damage + garage ─────────────────────────
car.damage = 0;
function subdivide(geo, maxLen) {
  const src = (geo.index ? geo.toNonIndexed() : geo).attributes, P0 = src.position.array, N0 = src.normal.array, pos = [], nor = [];
  const stack = [];
  for (let i = 0; i < P0.length; i += 9) stack.push([0, 3, 6].map((o) => [P0[i + o], P0[i + o + 1], P0[i + o + 2], N0[i + o], N0[i + o + 1], N0[i + o + 2]]));
  while (stack.length) {
    const tri = stack.pop(); let best = 0, len = 0;
    for (let e = 0; e < 3; e++) { const a = tri[e], b = tri[(e + 1) % 3], d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d > len) { len = d; best = e; } }
    if (len <= maxLen) { for (const v of tri) { pos.push(v[0], v[1], v[2]); nor.push(v[3], v[4], v[5]); } continue; }
    const a = tri[best], b = tri[(best + 1) % 3], c = tri[(best + 2) % 3], m = a.map((v, k) => (v + b[k]) / 2);
    stack.push([a, m, c], [m, b, c]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
const dentables = [], trims = [], scratches = [];
{
  const panels = [carG.front, carG.rear, carG.side, carG.roof, carG.bumperF, carG.bumperR];
  playerB.shell.children.forEach((m) => {
    if (!m.isMesh) return;
    if (panels.includes(m.geometry) || m.geometry.userData.panel) { m.geometry = subdivide(m.geometry, 0.16); dentables.push({ m, pos: m.geometry.attributes.position.array.slice(), nor: m.geometry.attributes.normal.array.slice() }); }
    else trims.push({ m, p: m.position.clone(), r: m.rotation.clone() });
  });
}
const scratchMat = canvasMat(256, 128, (x) => { x.strokeStyle = 'rgba(25,22,20,0.85)'; for (let i = 0; i < 22; i++) { x.lineWidth = 1 + Math.random() * 3; x.beginPath(); const y = 30 + Math.random() * 68, px = 20 + Math.random() * 130; x.moveTo(px, y); x.lineTo(px + 30 + Math.random() * 90, y + (Math.random() - 0.5) * 18); x.stroke(); } for (let i = 0; i < 90; i++) { x.fillStyle = 'rgba(90,70,55,0.6)'; x.beginPath(); x.arc(128 + (Math.random() - 0.5) * 150, 64 + (Math.random() - 0.5) * 70, Math.random() * 4, 0, 7); x.fill(); } }, { depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide });
// lx, lz = contact point in car space
function dentCar(lx, lz, amount) {
  const hit = new THREE.Vector3(lx, 0.62, lz), inward = new THREE.Vector3(-lx, 0, -lz).normalize(), v = new THREE.Vector3(), R0 = 0.85;
  for (const d of dentables) {
    const g = d.m.geometry, a = g.attributes.position.array, moved = [];
    for (let i = 0; i < a.length; i += 3) {
      v.set(a[i], a[i + 1], a[i + 2]).add(d.m.position); const dist = v.distanceTo(hit); if (dist > R0) continue;
      const f = (1 - dist / R0); const crumple = 0.7 + 0.6 * Math.abs(Math.sin(a[i] * 23.1 + a[i + 1] * 31.7 + a[i + 2] * 17.3));
      a[i] += inward.x * amount * f * crumple; a[i + 2] += inward.z * amount * f * crumple; a[i + 1] -= amount * f * 0.25 * crumple; moved.push(i);
    }
    if (!moved.length) continue; g.attributes.position.needsUpdate = true;
    const n = g.attributes.normal.array, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (const t0 of new Set(moved.map((i) => Math.floor(i / 9) * 9))) { A.fromArray(a, t0); B.fromArray(a, t0 + 3).sub(A); C.fromArray(a, t0 + 6).sub(A); B.cross(C).normalize(); for (let k = 0; k < 3; k++) B.toArray(n, t0 + k * 3); }
    g.attributes.normal.needsUpdate = true;
  }
  for (const tr of trims) { const dist = tr.m.position.distanceTo(hit); if (dist < 0.6) { const f = 1 - dist / 0.6; tr.m.position.addScaledVector(inward, amount * f * 0.8); tr.m.position.y -= amount * f * 0.3; tr.m.rotation.z += (Math.random() - 0.5) * amount * 2.2 * f; } }
  if (scratches.length < 14) {
    const sc = new THREE.Mesh(carG.plane, scratchMat), side = Math.abs(lx) > 0.5 && Math.abs(lz) < 1.5;
    sc.scale.set(0.75, 0.38, 1);
    if (side) { sc.position.set(Math.sign(lx) * 0.768, 0.64 + Math.random() * 0.2, clamp(lz, -1.2, 1.2)); sc.rotation.y = Math.sign(lx) * Math.PI / 2; }
    else { sc.position.set(clamp(lx, -0.4, 0.4), 0.62 + Math.random() * 0.2, Math.sign(lz) * 1.787); sc.rotation.y = lz > 0 ? 0 : Math.PI; }
    playerB.shell.add(sc); scratches.push(sc);
  }
}
function repairCar() {
  for (const d of dentables) { const g = d.m.geometry; g.attributes.position.array.set(d.pos); g.attributes.normal.array.set(d.nor); g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; }
  for (const tr of trims) { tr.m.position.copy(tr.p); tr.m.rotation.copy(tr.r); }
  for (const sc of scratches) playerB.shell.remove(sc); scratches.length = 0; car.damage = 0;
}
const smokeTex = glowTexture('rgba(210,210,210,0.8)', 'rgba(150,150,150,0.35)');
const smoke = Array.from({ length: 36 }, () => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 })); sp.visible = false; sp.userData.life = 0; scene.add(sp); return sp; });
let smokeT = 0, repairing = 0, navGarage = false, clankT = 0;
function nearestGarage() { let best = garages[0], bd = 1e9; for (const g of garages) { const d = Math.hypot(g.x - car.x, g.z - car.z); if (d < bd) { bd = d; best = g; } } return best; }
const atGarage = () => Math.hypot(nearestGarage().x - car.x, nearestGarage().z - car.z) < 8 && Math.abs(car.v) < 2;
const repairCost = () => Math.max(30, Math.round(car.damage * 4));
const MECH = { name: 'Sharma ji (mechanic)', face: '👨‍🔧' };
function startRepair() {
  if (repairing > 0 || !atGarage()) return;
  if (car.damage < 1) { say(MECH, 'Gaadi toh ekdum chakachak hai bhai, kya theek karun?', 2); return; }
  repairing = 3.2; car.v = 0; say(MECH, car.damage > 55 ? 'Arre baap re! Kya haal kar diya gaadi ka? Baitho, ' + repairCost() + ' rupaye lagenge.' : 'Chhota sa kaam hai. ' + repairCost() + ' rupaye, abhi kar deta hoon.', 2);
}
function updateDamage(dt) {
  if (repairing > 0) {
    repairing -= dt; car.v = 0; clankT -= dt; if (clankT <= 0) { beep(180 + Math.random() * 500, 0.04); clankT = 0.25; }
    if (repairing <= 0) { const cost = repairCost(); stats.money -= cost; repairCar(); navGarage = false; try { localStorage.setItem('dilliCab', JSON.stringify(stats)); } catch (e) {} say(MECH, 'Lo ji, ho gayi naye jaisi! Ab dhyan se chalana.', 2); toast('Car repaired · −₹' + cost, 2400); }
  }
  smokeT -= dt;
  if (car.damage > 45 && smokeT <= 0) { const sp = smoke.find((q) => q.userData.life <= 0); if (sp) { const f = 1.25 + Math.random() * 0.2, side = (Math.random() - 0.5) * 0.7; sp.position.set(car.x + Math.sin(car.h) * f + Math.cos(car.h) * side, 1.15, car.z + Math.cos(car.h) * f - Math.sin(car.h) * side); sp.userData.life = 1; sp.visible = true; } smokeT = car.damage > 75 ? 0.07 : 0.2; }
  for (const sp of smoke) { const u = sp.userData; if (u.life <= 0) continue; u.life -= dt * 0.55; sp.position.y += dt * 1.3; const k = 0.25 + (1 - u.life) * 1.5; sp.scale.set(k, k, 1); sp.material.opacity = Math.max(0, u.life) * 0.55; sp.material.color.setScalar(car.damage > 75 ? 0.35 : 0.85); if (u.life <= 0) sp.visible = false; }
}
function updateDamageHud() {
  const hp = Math.round(100 - car.damage); $('hpct').textContent = hp + '%'; const bar = $('hbar'); bar.style.width = hp + '%'; bar.style.background = hp > 60 ? '#38e58a' : hp > 30 ? '#ffb81c' : '#ff5a4a';
  $('crack').style.opacity = camMode === 1 && car.damage > 40 ? clamp((car.damage - 30) / 45, 0, 1) : 0;
  const gp = $('garage'), show = atGarage() || repairing > 0; gp.style.display = show ? 'block' : 'none';
  if (show) { $('gmsg').textContent = repairing > 0 ? 'Repairing… 🔧' : car.damage < 1 ? 'Car is in perfect shape' : 'Repair car for ₹' + repairCost(); $('repairBtn').style.display = repairing > 0 || car.damage < 1 ? 'none' : 'inline-block'; }
  $('garageBtn').textContent = navGarage ? '🔧 Stop garage route' : '🔧 Go to garage';
}
for (const [id, fn] of [['repairBtn', startRepair], ['garageBtn', () => { navGarage = !navGarage; }]]) { const el = $(id); el.addEventListener('mousedown', (e) => e.stopPropagation()); el.addEventListener('click', () => { fn(); el.blur(); }); }
// ───────────────────────── input ─────────────────────────
const keys = {};
let mapOpen = false, started = false, paused = false, camMode = 1, shake = 0, lookYaw = 0, lookPitch = 0, mouseDown = false, camZoom = 1;
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k)) e.preventDefault();
  if (keys[k]) return; keys[k] = true;
  if (!started) return;
  if (k === 'c') cycleView();
  else if (k === 'l') lightsManual = !(lightsManual === null ? night > 0.45 : lightsManual);
  else if (k === 't') { tod += 3; if (tod >= 24) { tod -= 24; dayNum++; } toast('Time skipped → ' + fmtTime(tod)); }
  else if (k === 'e') { if (ride.state === 'offer') acceptOffer(); }
  else if (k === 'n') { if (ride.state === 'offer') skipOffer(); }
  else if (k === 'r') resetCar();
  else if (k === '1' || k === '2' || k === '3') answer(+k - 1);
  else if (k === 'q') resetView();
  else if (k === 'f') startRepair();
  else if (k === 'g') { navGarage = !navGarage; toast(navGarage ? 'Route to the nearest garage' : 'Garage route off', 1600); }
  else if (k === 'm' || k === 'tab') toggleMap();
  else if (k === 'escape' && mapOpen) toggleMap(false);
  else if (k === 'v') { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; toast(muted ? 'Sound off' : 'Sound on', 900); }
  else if (k === 'p' || k === 'escape') { paused = !paused; $('pause').style.display = paused ? 'flex' : 'none'; }
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
function resetView() { lookYaw = 0; lookPitch = 0; camZoom = 1; }
window.addEventListener('mousedown', (e) => { if ((e.button === 0 || e.button === 2) && !mapOpen) mouseDown = true; });
window.addEventListener('wheel', (e) => { if (!started || mapOpen) return; e.preventDefault(); camZoom = clamp(camZoom * (e.deltaY > 0 ? 1.1 : 1 / 1.1), 0.5, camMode % 2 === 1 ? 1.35 : 2.4); }, { passive: false });
window.addEventListener('mouseup', () => { mouseDown = false; });
window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => { if (mouseDown && started) { lookYaw -= e.movementX * 0.005; lookYaw = camMode % 2 === 1 ? clamp(lookYaw, -2.6, 2.6) : Math.atan2(Math.sin(lookYaw), Math.cos(lookYaw)); lookPitch = clamp(lookPitch - e.movementY * 0.004, -0.8, 0.7); } });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

function resetCar() {
  // snap to nearest road, aligned, in left lane
  let bi = 0, bd = 1e9, ax = 'x';
  for (let k = 0; k < 10; k++) {
    const dx = Math.abs(car.x - roadC(k)), dz = Math.abs(car.z - roadC(k));
    if (dx < bd) { bd = dx; bi = k; ax = 'z'; } if (dz < bd) { bd = dz; bi = k; ax = 'x'; }
  }
  if (ax === 'z') { car.x = roadC(bi) + LANE; car.h = 0; car.z = clamp(car.z, -WORLD + 20, WORLD - 20); }
  else { car.z = roadC(bi) - LANE; car.h = Math.PI / 2; car.x = clamp(car.x, -WORLD + 20, WORLD - 20); }
  car.v = 0; car.steer = 0;
}

// ───────────────────────── audio ─────────────────────────
let actx = null, master = null, engOsc = null, engOsc2 = null, engGain = null, engFilt = null, hornGain = null, muted = false;
function initAudio() {
  if (actx) return;
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)(); master = actx.createGain(); master.gain.value = 0.5; master.connect(actx.destination);
    engFilt = actx.createBiquadFilter(); engFilt.type = 'lowpass'; engFilt.frequency.value = 380; engGain = actx.createGain(); engGain.gain.value = 0.0;
    engOsc = actx.createOscillator(); engOsc.type = 'sawtooth'; engOsc2 = actx.createOscillator(); engOsc2.type = 'square';
    engOsc.connect(engFilt); engOsc2.connect(engFilt); engFilt.connect(engGain); engGain.connect(master); engOsc.start(); engOsc2.start();
    hornGain = actx.createGain(); hornGain.gain.value = 0; hornGain.connect(master);
    for (const f of [392, 494]) { const o = actx.createOscillator(); o.type = 'square'; o.frequency.value = f; const g = actx.createGain(); g.gain.value = 0.35; o.connect(g); g.connect(hornGain); o.start(); }
  } catch (e) { actx = null; }
}
function beep(f, d) { if (!actx || muted) return; const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.2, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + d + 0.08); o.connect(g); g.connect(master); o.start(); o.stop(actx.currentTime + d + 0.1); }
function thud(sp) { if (!actx || muted) return; const o = actx.createOscillator(), g = actx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(110, actx.currentTime); o.frequency.exponentialRampToValueAtTime(40, actx.currentTime + 0.25); g.gain.setValueAtTime(clamp(sp / 16, 0.1, 0.7), actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.3); o.connect(g); g.connect(master); o.start(); o.stop(actx.currentTime + 0.32); }

// ───────────────────────── UI helpers ─────────────────────────
let toastT = 0;
function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms || 2600); }
function stars(r) { const f = Math.round(r * 2) / 2; let s = ''; for (let i = 1; i <= 5; i++) s += i <= f ? '★' : (i - 0.5 === f ? '⯨' : '☆'); return s; }
let receiptT = 0;
function showReceipt(r) {
  const el = $('receipt');
  const row = (a, b, cls) => '<div class="rr ' + (cls || '') + '"><span>' + a + '</span><span>' + b + '</span></div>';
  el.innerHTML = '<h3>Ride complete ✔</h3><div class="sub">' + r.name + ' → ' + r.to + '</div>' +
    row('Base fare', '₹' + r.base) + row('Distance', '₹' + r.distFare) +
    (r.bonus ? row('Quick-drop bonus', '+₹' + r.bonus, 'pos') : '') + (r.latePen ? row('Late', '−₹' + (-r.latePen), 'neg') : '') +
    (r.bumpPen ? row('Bumps', '−₹' + (-r.bumpPen), 'neg') : '') + (r.nightSur ? row('Night surcharge', '+₹' + r.nightSur, 'pos') : '') +
    '<div class="rr tot"><span>Total</span><span>₹' + r.total + '</span></div><div class="stars">' + stars(r.rating) + '</div>';
  el.classList.add('show'); clearTimeout(receiptT); receiptT = setTimeout(() => el.classList.remove('show'), 5200);
}

// ───────── navigation route ─────────
const nearK = (v) => clamp(Math.round(v / P + 4.5), 0, 9);
function snapRoad(p) { const kx = nearK(p.x), kz = nearK(p.z); const dx = Math.abs(p.x - roadC(kx)), dz = Math.abs(p.z - roadC(kz)); return dx < dz ? { v: true, x: roadC(kx), z: p.z } : { v: false, x: p.x, z: roadC(kz) }; }
function routeTo(tgt) {
  const a = snapRoad(car), b = snapRoad(tgt); const pts = [{ x: a.x, z: a.z }];
  if (a.v && b.v) { if (a.x !== b.x) { const z = roadC(nearK((a.z + b.z) / 2)); pts.push({ x: a.x, z }, { x: b.x, z }); } }
  else if (!a.v && !b.v) { if (a.z !== b.z) { const x = roadC(nearK((a.x + b.x) / 2)); pts.push({ x, z: a.z }, { x, z: b.z }); } }
  else if (a.v) pts.push({ x: a.x, z: b.z }); else pts.push({ x: b.x, z: a.z });
  pts.push({ x: b.x, z: b.z });
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 1);
}
function turnHint(pts) {
  if (pts.length < 2) return { icon: '●', text: 'You are here — stop at the beam' };
  const h1 = Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z), d1 = Math.hypot(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
  if (d1 > 14 && Math.abs(angDiff(car.h, h1)) > 2.2) return { icon: '⤵', text: 'Make a U-turn' };
  if (pts.length < 3) return { icon: '↑', text: 'Go straight ' + Math.round(d1) + ' m' };
  const h2 = Math.atan2(pts[2].x - pts[1].x, pts[2].z - pts[1].z), left = angDiff(h1, h2) > 0;
  const road = Math.abs(pts[2].x - pts[1].x) < 1 ? VROADS[nearK(pts[1].x)] : HROADS[nearK(pts[1].z)];
  return { icon: left ? '↰' : '↱', text: (d1 < 18 ? 'Turn ' + (left ? 'LEFT' : 'RIGHT') + ' now' : 'In ' + Math.round(d1) + ' m turn ' + (left ? 'LEFT' : 'RIGHT')) + ' on ' + road };
}
// arrows painted on the road along the route
const chevGeo = new THREE.BufferGeometry();
chevGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 1.4, 1.5, 0, -0.5, 0.7, 0, -0.9, 0, 0, 1.4, 0.7, 0, -0.9, 0, 0, 0.1, 0, 0, 1.4, 0, 0, 0.1, -0.7, 0, -0.9, 0, 0, 1.4, -0.7, 0, -0.9, -1.5, 0, -0.5]), 3));
const chevMat = new THREE.MeshBasicMaterial({ color: 0x27a8ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
const chevs = new THREE.InstancedMesh(chevGeo, chevMat, 26); chevs.frustumCulled = false; chevs.count = 0; scene.add(chevs);
const _cv = new THREE.Object3D();
let waypoint = null, clearWaypoint = () => {};
const wayBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 40, 16, 1, true).translate(0, 20, 0), new THREE.MeshBasicMaterial({ color: 0xff4436, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); wayBeam.visible = false; scene.add(wayBeam);
function navTarget() { return waypoint || (navGarage ? nearestGarage() : currentTarget()); }
function drawChevrons() {
  const tgt = navTarget(); let n = 0;
  if (tgt) {
    const pts = routeTo(tgt); chevMat.color.set(ride.state === 'toDrop' ? 0x2eea78 : 0x27a8ff);
    let carry = 10 - (performance.now() / 110) % 9 + 0;
    for (let i = 0; i + 1 < pts.length && n < 26; i++) {
      const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z, len = Math.hypot(dx, dz), h = Math.atan2(dx, dz);
      let d = carry; for (; d < len && n < 26; d += 9) { _cv.position.set(pts[i].x + dx / len * d + Math.cos(h) * LANE, 0.33, pts[i].z + dz / len * d - Math.sin(h) * LANE); _cv.rotation.set(0, h, 0); _cv.updateMatrix(); chevs.setMatrixAt(n++, _cv.matrix); }
      carry = d - len;
    }
  }
  chevs.count = n; chevs.instanceMatrix.needsUpdate = true;
}

// ───────── minimap + city map, drawn in the style of a phone street map ─────────
const mm = $('minimap'), mctx = mm.getContext('2d'); const MMS = 0.62;
const BCOL = { park: '#c3ecb2', indiagate: '#c3ecb2', lotus: '#c3ecb2', qutub: '#c3ecb2', tower: '#e9ebee', market: '#fdefc8', colony: '#f1efe9', redfort: '#f6dfd6', connaught: '#fdefc8' };
const MAJOR_V = [1, 4, 7], MAJOR_H = [2, 4, 7], EXT = 760;
const PINS = { connaught: ['#00897b', '★'], redfort: ['#00897b', '★'], lotus: ['#00897b', '★'], qutub: ['#00897b', '★'], indiagate: ['#00897b', '★'], market: ['#4285f4', '🛍'], park: ['#34a853', '🌳'], tower: ['#78909c', '🏢'] };
const PLACE = { market: ' Market', park: ' Park' };
const placeName = (b) => /market|park|fort|temple|minar|gate|place/i.test(b.name) ? b.name : b.name + (PLACE[b.type] || '');
// the ground, water, parks, buildings and roads, painted once at one pixel per metre
const cityBase = (() => {
  const c = document.createElement('canvas'); c.width = c.height = EXT * 2; const x = c.getContext('2d'); x.translate(EXT, EXT);
  let seed = 9; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#f5f3ef'; x.fillRect(-EXT, -EXT, EXT * 2, EXT * 2);
  // neighbourhoods beyond the game's roads: faint lanes and green patches
  x.strokeStyle = '#ffffff'; x.lineWidth = 5; for (let v = -EXT; v <= EXT; v += 58) { x.beginPath(); x.moveTo(v + r() * 20, -EXT); x.lineTo(v - r() * 20, EXT); x.moveTo(-EXT, v + r() * 20); x.lineTo(EXT, v - r() * 20); x.stroke(); }
  x.fillStyle = '#d5efc9'; for (let n = 0; n < 26; n++) { x.beginPath(); x.ellipse((r() - 0.5) * EXT * 2, (r() - 0.5) * EXT * 2, 20 + r() * 50, 14 + r() * 34, r() * 3, 0, 7); x.fill(); }
  // the Yamuna, east of the city
  const river = () => { x.beginPath(); x.moveTo(590, -EXT); x.bezierCurveTo(540, -420, 690, -240, 612, 0); x.bezierCurveTo(545, 220, 700, 420, 640, EXT); };
  x.lineCap = 'round'; x.strokeStyle = '#d9ecc9'; x.lineWidth = 120; river(); x.stroke(); x.strokeStyle = '#9cc7f7'; x.lineWidth = 62; river(); x.stroke();
  x.fillStyle = '#f5f3ef'; x.fillRect(-WORLD - 12, -WORLD - 12, WORLD * 2 + 24, WORLD * 2 + 24);
  for (const b of blocks) {
    const x0 = b.cx - HB, z0 = b.cz - HB; x.fillStyle = BCOL[b.type]; x.fillRect(x0, z0, BS, BS);
    if (BCOL[b.type] === '#c3ecb2') { x.strokeStyle = '#ffffff'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(x0, z0 + 20 + r() * 50); x.quadraticCurveTo(b.cx, b.cz + (r() - 0.5) * 60, x0 + BS, z0 + 20 + r() * 50); x.stroke(); x.fillStyle = '#aee09c'; for (let n = 0; n < 9; n++) { x.beginPath(); x.arc(x0 + 10 + r() * 74, z0 + 10 + r() * 74, 3 + r() * 5, 0, 7); x.fill(); } continue; }
    x.strokeStyle = '#ffffff'; x.lineWidth = 4; x.beginPath(); x.moveTo(b.cx, z0); x.lineTo(b.cx, z0 + BS); x.moveTo(x0, b.cz); x.lineTo(x0 + BS, b.cz); x.stroke();   // inner lanes
    x.fillStyle = b.type === 'market' || b.type === 'connaught' ? '#f8dfa0' : b.type === 'tower' ? '#d3d7de' : '#e3e0d8'; x.strokeStyle = 'rgba(0,0,0,0.07)'; x.lineWidth = 1;
    for (let qx = 0; qx < 2; qx++) for (let qz = 0; qz < 2; qz++) for (let a = 0; a < 3; a++) for (let d = 0; d < 3; d++) { if (r() < 0.22) continue; const w = 9 + r() * 4, h = 9 + r() * 4, px = x0 + 4 + qx * 48 + a * 13, pz = z0 + 4 + qz * 48 + d * 13; x.fillRect(px, pz, w, h); x.strokeRect(px, pz, w, h); }
  }
  const road = (v, horiz, casing, fill, wc, w) => { x.lineCap = 'round'; for (const [col, lw] of [[casing, wc], [fill, w]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); if (horiz) { x.moveTo(-WORLD, v); x.lineTo(WORLD, v); } else { x.moveTo(v, -WORLD); x.lineTo(v, WORLD); } x.stroke(); } };
  for (let k = 0; k < 10; k++) { if (!MAJOR_V.includes(k)) road(roadC(k), false, '#d4d7dc', '#ffffff', 17, 13); if (!MAJOR_H.includes(k)) road(roadC(k), true, '#d4d7dc', '#ffffff', 17, 13); }
  for (const k of MAJOR_V) road(roadC(k), false, '#f2b53c', '#ffe08a', 21, 16);
  for (const k of MAJOR_H) road(roadC(k), true, '#f2b53c', '#ffe08a', 21, 16);
  // metro line
  x.strokeStyle = '#8e44ad'; x.lineWidth = 4; x.setLineDash([14, 7]); x.beginPath(); x.moveTo(-WORLD, roadC(3) + 6); x.lineTo(WORLD, roadC(3) + 6); x.stroke(); x.setLineDash([]);
  return c;
})();
function label(x, text, px, py, size, color, maxW) {
  x.font = '600 ' + size + 'px Roboto, "Segoe UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const words = text.split(' '), lines = [''];
  for (const w of words) { const c = lines[lines.length - 1]; const n = c ? c + ' ' + w : w; if (c && x.measureText(n).width > maxW) lines.push(w); else lines[lines.length - 1] = n; }
  x.lineWidth = 3.5; x.lineJoin = 'round'; x.strokeStyle = 'rgba(255,255,255,0.95)'; x.fillStyle = color;
  lines.forEach((l, i) => { const y = py + (i - (lines.length - 1) / 2) * (size + 1); x.strokeText(l, px, y); x.fillText(l, px, y); });
}
// teardrop marker with its tip on (px, py)
function pin(x, px, py, color, letter, scale) {
  const k = scale || 1; x.save(); x.translate(px, py); x.scale(k, k);
  x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = 4; x.shadowOffsetY = 2; x.fillStyle = color; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(-3, -9, -11, -12, -11, -20); x.arc(0, -20, 11, Math.PI, 0); x.bezierCurveTo(11, -12, 3, -9, 0, 0); x.fill();
  x.shadowColor = 'transparent'; x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 1.2; x.stroke(); x.fillStyle = '#fff'; x.font = '800 12px "Segoe UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(letter, 0, -20); x.restore();
}
function poi(x, px, py, color, glyph, r) { x.fillStyle = color; x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.font = '700 ' + Math.round(r * 1.15) + 'px "Segoe UI Emoji", "Segoe UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(glyph, px, py + 0.5); }
function routeLine(x, pts, x0, y0, w) { x.lineJoin = 'round'; x.lineCap = 'round'; for (const [col, lw] of [['#1558d6', w + 4], ['#4b90ff', w]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.moveTo(x0, y0); pts.forEach((p) => x.lineTo(p[0], p[1])); x.stroke(); } }
// blue location dot with a heading beam
function youDot(x, px, py, ang, k) {
  x.save(); x.translate(px, py); x.rotate(ang); x.scale(k, k);
  const g = x.createRadialGradient(0, 0, 4, 0, 0, 40); g.addColorStop(0, 'rgba(66,133,244,0.55)'); g.addColorStop(1, 'rgba(66,133,244,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 40, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); x.closePath(); x.fill();
  x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = 5; x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, 11, 0, 7); x.fill(); x.shadowColor = 'transparent'; x.fillStyle = '#1a73e8'; x.beginPath(); x.moveTo(0, -9); x.lineTo(6.5, 6.5); x.lineTo(0, 3); x.lineTo(-6.5, 6.5); x.closePath(); x.fill(); x.restore();
}
const destColor = () => (ride.state === 'toDrop' ? '#ea4335' : '#188038');
function drawMinimap() {
  const w = mm.width, h = mm.height, ang = car.h - Math.PI, ca = Math.cos(ang), sa = Math.sin(ang);
  const toS = (x, z) => { const dx = (x - car.x) * MMS, dz = (z - car.z) * MMS; return [w / 2 + dx * ca - dz * sa, h / 2 + dx * sa + dz * ca]; };
  mctx.clearRect(0, 0, w, h);
  mctx.save(); mctx.beginPath(); mctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); mctx.clip();
  mctx.fillStyle = '#f5f3ef'; mctx.fillRect(0, 0, w, h);
  mctx.save(); mctx.translate(w / 2, h / 2); mctx.rotate(ang); mctx.scale(MMS, MMS); mctx.translate(-car.x, -car.z); mctx.drawImage(cityBase, -EXT, -EXT); mctx.restore();
  const tgt = navTarget();
  if (tgt) routeLine(mctx, routeTo(tgt).map((p) => toS(p.x, p.z)), w / 2, h / 2, 6);
  // names of the roads beside you, then places
  const road = (k, horiz) => { const [px, py] = toS(horiz ? car.x + 34 : roadC(k), horiz ? roadC(k) : car.z + 34); let a = ang + (horiz ? 0 : Math.PI / 2); while (a > Math.PI / 2) a -= Math.PI; while (a < -Math.PI / 2) a += Math.PI; mctx.save(); mctx.translate(px, py); mctx.rotate(a); label(mctx, (horiz ? HROADS : VROADS)[k], 0, 0, 9, '#5f6368', 200); mctx.restore(); };
  if (Math.abs(car.x - roadC(nearK(car.x))) < 30) road(nearK(car.x), false);
  if (Math.abs(car.z - roadC(nearK(car.z))) < 30) road(nearK(car.z), true);
  for (const b of blocks) {
    const [px, py] = toS(b.cx, b.cz); if (Math.hypot(px - w / 2, py - h / 2) > w / 2 - 8) continue;
    const p = PINS[b.type]; if (p) poi(mctx, px, py - 9, p[0], p[1], 7);
    label(mctx, placeName(b), px, py + (p ? 7 : 0), 10, p ? p[0] : '#44474c', 60);
  }
  for (const g of garages) { const [gx, gy] = toS(g.x, g.z); poi(mctx, gx, gy, '#5f6368', '🔧', 9); }
  if (tgt === waypoint && tgt) { const [px, py] = toS(tgt.x, tgt.z), d = Math.hypot(px - w / 2, py - h / 2), m = w / 2 - 20, k = d > m ? m / d : 1; pin(mctx, w / 2 + (px - w / 2) * k, h / 2 + (py - h / 2) * k + 8, '#d93025', '★', 1); }
  else if (tgt) { let [px, py] = toS(tgt.x, tgt.z); const d = Math.hypot(px - w / 2, py - h / 2), m = w / 2 - 20; if (d > m) { px = w / 2 + (px - w / 2) * m / d; py = h / 2 + (py - h / 2) * m / d; } pin(mctx, px, py + 8, destColor(), ride.state === 'toDrop' ? 'D' : 'P', 1); }
  mctx.restore();
  youDot(mctx, w / 2, h / 2, 0, 1);
  const [nx, ny] = [w / 2 + Math.sin(ang) * (w / 2 - 13), h / 2 - Math.cos(ang) * (w / 2 - 13)];
  mctx.beginPath(); mctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); mctx.strokeStyle = '#fff'; mctx.lineWidth = 4; mctx.stroke();
  poi(mctx, nx, ny, '#d93025', 'N', 9);
  if (mapOpen) drawBigMap();
}
const VIEWS = { 1: 'Driver', 0: 'Chase', 2: 'High', 3: 'Passengers' };
function cycleView() { camMode = (camMode + 1) % 4; resetView(); toast('View: ' + VIEWS[camMode], 1200); }
for (const [id, fn] of [['povBtn', cycleView], ['mapBtn', () => toggleMap()], ['viewReset', resetView]]) { const el = $(id); el.addEventListener('mousedown', (e) => e.stopPropagation()); el.addEventListener('click', () => { fn(); el.blur(); }); }
const bm = $('bigCanvas'), bctx = bm.getContext('2d');
function drawBigMap() {
  const W = bm.width, L = -WORLD - 45, span = WORLD + 45 - L + 175, sc = W / span, X = (v) => (v - L) * sc, Y = (v) => (v + span / 2) * sc;
  bctx.fillStyle = '#f5f3ef'; bctx.fillRect(0, 0, W, W);
  bctx.drawImage(cityBase, X(-EXT), Y(-EXT), EXT * 2 * sc, EXT * 2 * sc);
  const tgt = navTarget() || (ride.state === 'offer' ? ride.offer.pick : null);
  if (tgt) routeLine(bctx, routeTo(tgt).map((p) => [X(p.x), Y(p.z)]), X(car.x), Y(car.z), 7);
  // road names along the roads, highway shields on the main ones
  for (let k = 0; k < 10; k++) {
    label(bctx, HROADS[k], X(-WORLD + 165 + (k % 3) * 220), Y(roadC(k)), 10, '#5f6368', 300);
    bctx.save(); bctx.translate(X(roadC(k)), Y(-WORLD + 275 + (k % 3) * 220)); bctx.rotate(-Math.PI / 2); label(bctx, VROADS[k], 0, 0, 10, '#5f6368', 300); bctx.restore();
  }
  for (const [n, k] of MAJOR_V.entries()) { const px = X(roadC(k)), py = Y(-WORLD + 55); bctx.fillStyle = '#188038'; bctx.fillRect(px - 17, py - 8, 34, 16); bctx.strokeStyle = '#fff'; bctx.lineWidth = 1.5; bctx.strokeRect(px - 17, py - 8, 34, 16); bctx.fillStyle = '#fff'; bctx.font = '800 10px "Segoe UI", sans-serif'; bctx.textAlign = 'center'; bctx.textBaseline = 'middle'; bctx.fillText(['NH 44', 'NH 48', 'NH 9'][n], px, py); }
  for (const b of blocks) {
    const p = PINS[b.type];
    if (p) poi(bctx, X(b.cx), Y(b.cz) - 13, p[0], p[1], LANDK.has(b.type) ? 12 : 9);
    label(bctx, placeName(b), X(b.cx), Y(b.cz) + (p ? 9 : 0), LANDK.has(b.type) ? 13 : 11, p ? p[0] : '#3c4043', 74);
  }
  bctx.save(); bctx.translate(X(628), Y(-90)); bctx.rotate(Math.PI / 2 - 0.2); label(bctx, 'Yamuna River', 0, 0, 16, '#1967d2', 300); bctx.restore();
  bctx.fillStyle = 'rgba(95,99,104,0.55)'; bctx.font = '800 34px "Segoe UI", sans-serif'; bctx.textAlign = 'center'; bctx.fillText('NEW DELHI', X(0), Y(55));
  for (const g of garages) poi(bctx, X(g.x), Y(g.z), '#5f6368', '🔧', 11);
  if (tgt && tgt !== waypoint) pin(bctx, X(tgt.x), Y(tgt.z), destColor(), ride.state === 'toDrop' ? 'D' : 'P', 1.35);
  if (waypoint) { pin(bctx, X(waypoint.x), Y(waypoint.z), '#d93025', '★', 1.5); label(bctx, waypoint.name, X(waypoint.x), Y(waypoint.z) + 14, 13, '#a50e0e', 160); }
  youDot(bctx, X(car.x), Y(car.z), Math.PI - car.h, 1.3);
  label(bctx, 'You are here', X(car.x), Y(car.z) + 25, 12, '#1a73e8', 120);
  // compass and scale bar
  poi(bctx, W - 30, 30, '#d93025', 'N', 15);
  bctx.fillStyle = '#3c4043'; bctx.fillRect(W - 40 - 100 * sc, W - 22, 100 * sc, 3); label(bctx, '100 m', W - 40 - 50 * sc, W - 33, 11, '#3c4043', 100);
}
function toggleMap(v) { mapOpen = v === undefined ? !mapOpen : v; $('bigmap').style.display = mapOpen ? 'flex' : 'none'; if (mapOpen) drawBigMap(); }
function currentTarget() { if (ride.state === 'toPickup') return ride.pick; if (ride.state === 'toDrop') return ride.drop; return null; }

let hudT = 0;
function updateHud(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  $('money').textContent = stats.money.toLocaleString('en-IN');
  $('rides').textContent = stats.rides;
  $('rating').textContent = stats.rides ? (stats.ratingSum / stats.rides).toFixed(1) + ' ★' : '—';
  $('timeText').textContent = fmtTime(tod);
  $('povBtn').textContent = '🎥 View: ' + VIEWS[camMode];
  $('dayText').textContent = DAYS[(dayNum - 1) % 7] + ' · ' + phaseName(tod);
  $('sunIcon').textContent = night > 0.5 ? '🌙' : (sinAng < 0.25 ? '🌇' : '☀️');
  const kmh = Math.abs(car.v) * 3.6;
  $('speedNum').textContent = Math.round(kmh);
  $('lcd').textContent = fmtTime(tod, false); $('lcdAp').textContent = tod >= 12 ? 'PM' : 'AM';
  // area
  const b = blockAt(car.x, car.z); let area = '', road = '';
  if (b && Math.abs(car.x - b.cx) < HB && Math.abs(car.z - b.cz) < HB) { area = b.name; road = 'inside colony'; if (b.type === 'park') road = 'park'; if (b.type === 'market') road = 'market area'; if (b.type === 'tower') road = 'business district'; }
  else {
    const kx = Math.round(car.x / P + 4.5), kz = Math.round(car.z / P + 4.5);
    const dx = Math.abs(car.x - roadC(clamp(kx, 0, 9))), dz = Math.abs(car.z - roadC(clamp(kz, 0, 9)));
    road = dx < dz ? VROADS[clamp(kx, 0, 9)] : HROADS[clamp(kz, 0, 9)];
    const nb = blockAt(car.x, car.z) || blockAt(clamp(car.x, -WORLD, WORLD), clamp(car.z, -WORLD, WORLD)); area = nb ? 'Near ' + nb.name : 'City outskirts';
  }
  $('areaName').textContent = area; $('roadName').textContent = road;
  // mission card
  const mc = $('mission'), tgt = currentTarget();
  let html = '';
  if (ride.state === 'offer') {
    const o = ride.offer;
    html = '<div class="mh">New ride request · ' + TYPE_LABEL[o.party.type] + '</div><div class="mb"><b>' + o.party.title + '</b> · ' + o.pick.name + ' → ' + o.drop.name + '</div><div class="ms">≈ ₹' + o.est + ' · ' + (o.dist / 100).toFixed(1) + ' km · pickup ' + Math.round(Math.hypot(o.pick.x - car.x, o.pick.z - car.z)) + ' m away</div><div class="mk"><kbd>E</kbd> Accept &nbsp; <kbd>N</kbd> Skip</div>';
  } else if (ride.state === 'toPickup') {
    const d = Math.hypot(tgt.x - car.x, tgt.z - car.z);
    html = '<div class="mh">Pick up ' + ride.pname + '</div><div class="mb">' + ride.pick.name + '</div><div class="ms">' + Math.round(d) + ' m · stop near the yellow beam to board' + (ride.boardT > 0 ? ' — boarding…' : '') + '</div>';
  } else if (ride.state === 'toDrop') {
    const d = Math.hypot(tgt.x - car.x, tgt.z - car.z), left = ride.allow - ride.t;
    html = '<div class="mh green">Drop ' + ride.pname + '</div><div class="mb">' + ride.drop.name + '</div><div class="ms">' + Math.round(d) + ' m · ' + (left >= 0 ? 'bonus time ' + Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0') : '<span class="neg">late ' + Math.floor(-left) + 's</span>') + ' · bumps ' + ride.bumps + '</div>';
  } else { html = '<div class="mh">Looking for passengers…</div>'; }
  if (mc.dataset.h !== html) { mc.innerHTML = html; mc.dataset.h = html; }
  mc.classList.toggle('green', ride.state === 'toDrop');
  // arrow
  updateDamageHud();
  const na = $('navArrow'), ntgt = navTarget();
  if (ntgt) {
    na.style.display = 'flex'; const th = turnHint(routeTo(ntgt)); $('navIcon').textContent = th.icon; $('navDist').textContent = th.text; na.classList.toggle('green', ride.state === 'toDrop');
  } else na.style.display = 'none';
}

// ───────────────────────── update logic ─────────────────────────
const fwdV = new THREE.Vector3();
function updateCar(dt) {
  const up = keys['w'] || keys['arrowup'], dn = keys['s'] || keys['arrowdown'], lf = keys['a'] || keys['arrowleft'], rt = keys['d'] || keys['arrowright'];
  const hb = keys[' '];
  const VMAX = 31 * (1 - car.damage * 0.004), VREV = 8;
  let a = 0;
  if (up) a = car.v >= -0.2 ? 7.2 * (1 - Math.pow(Math.max(car.v, 0) / VMAX, 1.4)) : 16;
  else if (dn) a = car.v > 0.4 ? -18 : (car.v > -VREV ? -5.5 : 0);
  car.thr = up ? 1 : dn ? -1 : 0; car.brake = (dn && car.v > 0.4) || hb;
  const drag = (up || dn) ? 0 : 1.6; const dv = (drag + 0.0014 * car.v * car.v) * Math.sign(car.v);
  let nv = car.v + (a - dv) * dt;
  if (hb) { const br = 24 * dt; nv = Math.abs(nv) <= br ? 0 : nv - Math.sign(nv) * br; }
  if (!up && !dn && !hb && Math.sign(nv) !== Math.sign(car.v)) nv = 0;
  car.v = clamp(nv, -VREV, VMAX);
  const maxSteer = 0.6 / (1 + Math.abs(car.v) / 10);
  const tgt = ((lf ? 1 : 0) - (rt ? 1 : 0)) * maxSteer;
  car.steer += clamp(tgt - car.steer, -dt * (tgt === 0 ? 5 : 3.2), dt * (tgt === 0 ? 5 : 3.2));
  car.h += car.v * Math.tan(car.steer) / 2.4 * dt * (hb ? 1.35 : 1);
  car.x += Math.sin(car.h) * car.v * dt; car.z += Math.cos(car.h) * car.v * dt;
  car.wheelAng += car.v * dt / 0.29;
  collideCar();
  // roll/pitch
  const latAcc = car.v * car.v * Math.tan(car.steer) / 2.4;
  car.roll = lerp(car.roll, clamp(-latAcc * 0.0016, -0.05, 0.05), clamp(dt * 6, 0, 1));
  car.pitch = lerp(car.pitch, clamp((up ? -0.012 : 0) + (car.brake ? 0.03 * Math.min(1, Math.abs(car.v) / 12) : 0), -0.04, 0.05), clamp(dt * 5, 0, 1));
}
function collideCar() {
  car.x = clamp(car.x, -WORLD, WORLD); car.z = clamp(car.z, -WORLD, WORLD);
  let impact = 0, hitCar = null;
  const pts = [1.0, -1.0];
  for (let pass = 0; pass < 2; pass++) for (const off of pts) {
    const px = car.x + Math.sin(car.h) * off, pz = car.z + Math.cos(car.h) * off, r = 0.88;
    // rects
    for (let i = 0; i < rects.length; i++) {
      const q = rects[i];
      if (px < q.x0 - r || px > q.x1 + r || pz < q.z0 - r || pz > q.z1 + r) continue;
      const cx = clamp(px, q.x0, q.x1), cz = clamp(pz, q.z0, q.z1);
      let dx = px - cx, dz = pz - cz, d = Math.hypot(dx, dz);
      if (d < r) {
        if (d < 1e-4) { dx = 0; dz = 1; d = 1; }  // centre inside: push out on z
        const nx = dx / d, nz = dz / d, pen = r - d;
        car.x += nx * pen; car.z += nz * pen;
        const vn = -(Math.sin(car.h) * nx + Math.cos(car.h) * nz) * car.v; if (vn > impact) { impact = vn; hitNx = nx; hitNz = nz; }
      }
    }
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i]; const dx = px - c.x, dz = pz - c.z, rr2 = r + c.r;
      if (Math.abs(dx) > rr2 || Math.abs(dz) > rr2) continue;
      const d = Math.hypot(dx, dz);
      if (d < rr2) { const nx = dx / (d || 1), nz = dz / (d || 1), pen = rr2 - d; car.x += nx * pen; car.z += nz * pen; const vn = -(Math.sin(car.h) * nx + Math.cos(car.h) * nz) * car.v; if (vn > impact) { impact = vn; hitNx = nx; hitNz = nz; } }
    }
    for (const v of vehicles) {
      vehPos(v, tmpP); const fx = v.axis === 'x' ? v.d : 0, fz = v.axis === 'z' ? v.d : 0;
      if (Math.abs(tmpP[0] - px) > 8 || Math.abs(tmpP[1] - pz) > 8) continue;
      for (const [o, rad] of v.circ) {
        const cx = tmpP[0] + fx * o, cz = tmpP[1] + fz * o, dx = px - cx, dz = pz - cz, rs = r + rad, d = Math.hypot(dx, dz);
        if (d < rs) { const nx = dx / (d || 1), nz = dz / (d || 1), pen = rs - d; car.x += nx * pen; car.z += nz * pen; const vn = -(Math.sin(car.h) * nx + Math.cos(car.h) * nz) * car.v + v.speed * 0.3; if (vn > impact) { impact = vn; hitNx = nx; hitNz = nz; } hitCar = v; }
      }
    }
  }
  if (impact > 1.5) {
    if (impact > 4.5 && bumpCool <= 0) { onBump(impact, hitCar); bumpCool = 0.8; }
    car.v *= impact > 6 ? 0.35 : 0.8;
  }
}
let bumpCool = 0, hitNx = 0, hitNz = 0;

function cullTraffic() { const far = gfx.high ? 210 : 110; for (const v of vehicles) show(v.b.root, Math.hypot(v.b.root.position.x - camera.position.x, v.b.root.position.z - camera.position.z) < far); }
function updateTraffic(dt) {
  const pf = [Math.sin(car.h), Math.cos(car.h)];
  for (const v of vehicles) {
    vehPos(v, tmpP); const px = tmpP[0], pz = tmpP[1];
    const fx = v.axis === 'x' ? v.d : 0, fz = v.axis === 'z' ? v.d : 0;
    let blocked = false;
    if (v.ghost <= 0) {
      const chk = (ox, oz, oFx, oFz, olen, ow, isPlayer, oid) => {
        const dx = ox - px, dz = oz - pz, fd = dx * fx + dz * fz;
        const gap = v.len / 2 + olen / 2 + 3.5 + v.speed * 0.8;
        if (fd <= 0 || fd > gap) return false;
        const lat = Math.abs(dx * fz - dz * fx); if (lat > v.w / 2 + ow / 2 + 0.5) return false;
        const par = fx * oFx + fz * oFz;
        if (par > 0.5) return true;                  // same direction ahead
        if (par < -0.5) return false;                // oncoming in other lane
        return isPlayer || oid < v.id;               // crossing: yield to lower id / player
      };
      if (chk(car.x, car.z, pf[0], pf[1], 3.4, 1.5, true, -1)) blocked = true;
      if (!blocked) for (const o of vehicles) {
        if (o === v) continue; vehPos(o, tmpQ); if (Math.abs(tmpQ[0] - px) > 30 || Math.abs(tmpQ[1] - pz) > 30) continue;
        const ofx = o.axis === 'x' ? o.d : 0, ofz = o.axis === 'z' ? o.d : 0;
        if (chk(tmpQ[0], tmpQ[1], ofx, ofz, o.len, o.w, false, o.id)) { blocked = true; break; }
      }
    } else v.ghost -= dt;
    if (blocked) { v.blockedT += dt; if (v.blockedT > 6) { v.ghost = 4; v.blockedT = 0; } } else v.blockedT = Math.max(0, v.blockedT - dt * 2);
    const target = blocked ? 0 : v.cruise;
    v.speed += clamp(target - v.speed, -14 * dt, 4 * dt);
    const prev = v.s; v.s += v.d * v.speed * dt;
    const laneT = v.axis === 'x' ? -LANE * v.d : LANE * v.d; v.lat += clamp(laneT - v.lat, -dt * 2.4, dt * 2.4);
    // intersections
    const idx = clamp(Math.round(v.s / P + 4.5), 0, 9), c = roadC(idx), key = v.axis + v.j + ':' + idx;
    if (key !== v.lastKey && (prev - c) * (v.s - c) <= 0) {
      v.lastKey = key;
      const forced = (idx === 0 && v.d < 0) || (idx === 9 && v.d > 0);
      if (forced || Math.random() < 0.26) {
        const opts = []; if (!(v.j === 0)) opts.push(-1); if (!(v.j === 9)) opts.push(1);
        const nd = opts[Math.floor(Math.random() * opts.length)];
        const newS = v.line + v.lat, newLat = v.s - c, oldLine = v.line;
        v.axis = v.axis === 'x' ? 'z' : 'x'; v.j = idx; v.line = c; v.s = newS; v.lat = newLat; v.d = nd;
        v.lastKey = v.axis + v.j + ':' + clamp(Math.round(oldLine / P + 4.5), 0, 9);
        if (v.speed > 6) v.speed = 6;
      }
    }
    const th = v.axis === 'x' ? (v.d > 0 ? Math.PI / 2 : -Math.PI / 2) : (v.d > 0 ? 0 : Math.PI);
    v.h += angDiff(v.h, th) * Math.min(1, dt * 4.5);
    vehPos(v, tmpP);
    v.b.root.position.set(tmpP[0], 0.2, tmpP[1]); v.b.root.rotation.y = v.h;
    for (const w of v.b.wheels) w.spin.rotation.x += v.speed * dt / 0.3;
  }
}
const tmpQ = [0, 0];

function updateRide(dt) {
  const spd = Math.abs(car.v);
  if (ride.state === 'idle') { ride.idleT += dt; if (ride.idleT > 1.2) createOffer(); }
  else if (ride.state === 'toPickup') {
    const d = Math.hypot(ride.pick.x - car.x, ride.pick.z - car.z);
    if (d < 12 && spd < 6) { ride.boardT += dt; if (ride.boardT > 1.0) boardPassenger(); } else ride.boardT = Math.max(0, ride.boardT - dt);
    const rg = passenger.userData.rig; rg.armL.rotation.z = 2.55; rg.foreL.rotation.z = 0.3 + Math.sin(performance.now() / 160) * 0.45;
    passenger.rotation.set(0, Math.atan2(car.x - passenger.position.x, car.z - passenger.position.z), 0);
  } else if (ride.state === 'toDrop') {
    ride.t += dt;
    const d = Math.hypot(ride.drop.x - car.x, ride.drop.z - car.z);
    if (d < 12 && spd < 6) { ride.boardT += dt; if (ride.boardT > 0.9) { ride.boardT = 0; completeRide(); } } else ride.boardT = Math.max(0, ride.boardT - dt);
  }
  for (const m of [pickMarker, dropMarker]) if (m.visible) { m.userData.arrow.position.y = 9 + Math.sin(performance.now() / 300) * 0.8; m.userData.arrow.rotation.y += dt * 2; m.userData.ring.scale.setScalar(1 + Math.sin(performance.now() / 350) * 0.08); }
}

const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmpV = new THREE.Vector3(), tmpQuat = new THREE.Quaternion(), qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
let camH = 0, camInit = false, menuAng = 0;
function updateCamera(dt) {
  if (window.__free) { camera.position.set(...window.__free.p); camera.lookAt(...window.__free.l); camera.fov = 60; camera.updateProjectionMatrix(); return; }
  shake = Math.max(0, shake - dt * 2.2);
  const sp = Math.abs(car.v);
  if (!camInit) { camH = car.h; camInit = true; }
  if (!started) {          // menu orbit
    menuAng += dt * 0.25; const r = 10;
    camera.position.set(car.x + Math.sin(menuAng) * r, 3.4, car.z + Math.cos(menuAng) * r); camera.lookAt(car.x, 1.0, car.z);
    camera.fov = 55; camera.updateProjectionMatrix(); return;
  }
  const asp = camera.aspect; let want = camMode === 1 ? 72 : 62 + Math.min(sp, 31) * 0.35; if (asp < 1.4) want = Math.min(105, want + (1.4 - asp) * 45);
  if (camMode === 1) want = clamp(want * camZoom, 35, 108);
  camera.fov = lerp(camera.fov, want, clamp(dt * 6, 0, 1)); camera.updateProjectionMatrix();
  if (camMode === 3) {          // from the windscreen, looking back at the passengers
    tmpV.set(-0.05, 1.3, 0.3); playerB.shell.localToWorld(tmpV); camera.position.copy(tmpV);
    playerB.shell.getWorldQuaternion(camera.quaternion); camera.rotateY(lookYaw); camera.rotateX(-0.2 + lookPitch);
    camera.fov = clamp(82 * camZoom, 45, 105); camera.updateProjectionMatrix();
  } else if (camMode === 1) {
    tmpV.copy(playerB.eye); playerB.shell.localToWorld(tmpV);
    camera.position.copy(tmpV);
    playerB.shell.getWorldQuaternion(tmpQuat);
    camera.quaternion.copy(tmpQuat).multiply(qY);
    if (!mouseDown && sp > 4) { const k = Math.exp(-dt * 1.6); lookYaw *= k; lookPitch *= k; }   // ease back to the road while driving
    camera.rotateY(car.steer * 0.25 + lookYaw); camera.rotateX(-0.09 + lookPitch);
    camera.position.y += Math.sin(performance.now() / 55) * 0.0035 * Math.min(1, sp / 12);
  } else {
    camH += angDiff(camH, car.h) * clamp(dt * (camMode === 0 ? 4.0 : 2.5), 0, 1);
    const dist = camMode === 0 ? 8.6 : 22, hgt = camMode === 0 ? 3.7 : 17;
    const R = Math.hypot(dist, hgt - 1.2) * camZoom, el = clamp(Math.atan2(hgt - 1.2, dist) - lookPitch, 0.04, 1.45), az = camH + lookYaw;
    camPos.set(car.x - Math.sin(az) * Math.cos(el) * R, 1.2 + Math.sin(el) * R, car.z - Math.cos(az) * Math.cos(el) * R);
    camera.position.lerp(camPos, 1);
    const ahead = 5 * Math.max(0, Math.cos(lookYaw));
    camLook.set(car.x + Math.sin(car.h) * ahead, camMode === 0 ? 1.4 : 0.5, car.z + Math.cos(car.h) * ahead);
    camera.lookAt(camLook);
  }
  if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake * 0.35; camera.position.y += (Math.random() - 0.5) * shake * 0.35; }
}

function updateCarVisual(dt) {
  carRoot.position.set(car.x, 0.2, car.z); carRoot.rotation.y = car.h;
  playerB.shell.rotation.z = car.roll; playerB.shell.rotation.x = car.pitch;
  for (const w of playerB.wheels) { w.spin.rotation.x = car.wheelAng; if (w.front) w.piv.rotation.y = car.steer * 0.9; }
  if (playerB.steerWheel) {
    // the wheel follows your steering hand at any speed: further, and with a shudder, when drifting
    const lock = 0.6 / (1 + Math.abs(car.v) / 10), input = clamp(car.steer / lock, -1, 1);
    const drifting = keys[' '] && Math.abs(car.v) > 4 && Math.abs(input) > 0.2;
    const want = -input * (drifting ? 3.4 : 2.3) + (drifting ? Math.sin(performance.now() / 45) * 0.07 : 0);   // negative = top of the wheel goes left
    car.wheelTurn = lerp(car.wheelTurn || 0, want, clamp(dt * 10, 0, 1));
    playerB.steerWheel.rotation.z = car.wheelTurn;
    playerB.hands.rotation.z = clamp(car.wheelTurn, -1.15, 1.15);   // hands stop here and let the rim slide through
  }
  if (playerB.meterTex) {
    const txt = ride.state === 'toDrop' ? 'HIRED' : ride.state === 'toPickup' ? 'ON CALL' : 'FOR HIRE';
    if (txt !== playerB.meterKey) { playerB.meterKey = txt; const x = playerB.meterCv.getContext('2d'); x.fillStyle = '#10140f'; x.fillRect(0, 0, 256, 128); x.fillStyle = txt === 'HIRED' ? '#ff6a4a' : '#5cff8a'; x.font = '800 40px Arial'; x.textAlign = 'center'; x.fillText(txt, 128, 56); x.fillStyle = '#ffb347'; x.font = '700 30px monospace'; x.fillText('₹ METER', 128, 102); playerB.meterTex.needsUpdate = true; }
  }
  // lights
  const on = lightsManual === null ? night > 0.45 : lightsManual;
  for (const s of headSpots) s.intensity = on ? 2.0 : 0;
  headMat.emissiveIntensity = on ? 1.0 : 0.0; faceTex.lamp.emissiveIntensity = on ? 0.9 : 0.0;
  tailMat.emissiveIntensity = on ? 0.5 : 0.0;
  brakeMat.emissiveIntensity = car.brake ? 1.2 : (on ? 0.4 : 0);
  carRoot.visible = true;
  if (playerB.garland) playerB.garland.rotation.z = Math.sin(performance.now() / 380) * 0.06 * Math.min(1, Math.abs(car.v) / 8) - car.roll * 4;
  drawDashClock();
  if (camMode === 1) { spedoT -= dt; if (spedoT <= 0) { drawSpeedo(Math.abs(car.v) * 3.6); spedoT = 0.05; } }
}
let spedoT = 0;

// glare over the screen when the sun is in front of you and not hidden behind a building
const _ray = new THREE.Ray(), _box = new THREE.Box3(), _hit = new THREE.Vector3(), _proj = new THREE.Vector3(), _fwd = new THREE.Vector3();
let glareNow = 0;
function updateGlare() {
  const el = $('glare'); let want = 0;
  camera.getWorldDirection(_fwd);
  if (sinAng > 0.02 && _fwd.dot(sunDir) > 0.35) {
    _ray.set(camera.position, sunDir); let blocked = false;
    for (const b of bItems) { if (Math.abs(b.x - camera.position.x) > 130 || Math.abs(b.z - camera.position.z) > 130) continue; _box.min.set(b.x - b.sx / 2, 0, b.z - b.sz / 2); _box.max.set(b.x + b.sx / 2, b.y + b.sy, b.z + b.sz / 2); if (_ray.intersectBox(_box, _hit)) { blocked = true; break; } }
    camera.updateMatrixWorld(); _proj.copy(camera.position).addScaledVector(sunDir, 100).project(camera);
    if (!blocked && Math.abs(_proj.x) < 1.4 && Math.abs(_proj.y) < 1.4) { want = clamp((_fwd.dot(sunDir) - 0.35) * 2, 0, 1); el.style.setProperty('--sx', ((_proj.x + 1) * 50).toFixed(1) + '%'); el.style.setProperty('--sy', ((1 - _proj.y) * 50).toFixed(1) + '%'); el.style.setProperty('--fx', ((1 - _proj.x * 0.55) * 50).toFixed(1) + '%'); el.style.setProperty('--fy', ((1 + _proj.y * 0.55) * 50).toFixed(1) + '%'); }
  }
  glareNow = lerp(glareNow, want, 0.25); el.style.opacity = glareNow.toFixed(2);
}
function updateSky() {
  skyDome.position.copy(camera.position);
  for (const c of clouds) { const u = c.userData; u.a += u.sp * 0.016; c.position.set(camera.position.x + Math.cos(u.a) * u.r, u.h, camera.position.z + Math.sin(u.a) * u.r); const warm = sinAng > 0 && sinAng < 0.3 ? 1 : 0; c.material.color.setRGB(lerp(0.22, 1, dayF) * (1 + warm * 0.1), lerp(0.25, 0.97, dayF) * (1 - warm * 0.18), lerp(0.35, 0.95, dayF) * (1 - warm * 0.35)); c.material.opacity = lerp(0.35, 0.85, dayF); }
  sunSprite.position.copy(camera.position).addScaledVector(sunDir, 850);
  moonSprite.position.copy(camera.position).addScaledVector(sunDir, -850);
  sunDisc.position.copy(camera.position).addScaledVector(sunDir, 830); moonDisc.position.copy(camera.position).addScaledVector(sunDir, -830);
  sunDisc.visible = sinAng > -0.05; moonDisc.visible = sinAng < 0.05; moonDisc.material.opacity = clamp(night * 1.3, 0, 1);
  skyUniforms.uSun.value.copy(sunDir); skyUniforms.uDay.value = dayF; skyUniforms.uLow.value = 1 - smooth(0.05, 0.6, sinAng);
  updateGlare();
  starPts.position.copy(camera.position);
  // shadow camera follows car
  sun.target.position.set(car.x, 0, car.z);
  const dir = sinAng >= 0 ? sunDir : tmpV.set(-sunDir.x, -sunDir.y, -sunDir.z);
  sun.position.set(car.x + dir.x * 160, dir.y * 160, car.z + dir.z * 160);
  for (const l of labels) {
    const d = Math.hypot(l.b.cx - camera.position.x, l.b.cz - camera.position.z);
    l.s.visible = d < 300; if (l.s.visible) l.s.material.opacity = clamp((300 - d) / 120, 0, 1);
  }
}

let engineT = 0;
function updateAudio() {
  if (!actx) return;
  const sp = Math.abs(car.v), th = car.thr > 0 ? 1 : 0;
  const f = 42 + sp * 3.6 + th * 9;
  engOsc.frequency.value = f; engOsc2.frequency.value = f * 0.5 + 1.5;
  engFilt.frequency.value = 260 + sp * 22 + th * 160;
  engGain.gain.value = muted ? 0 : 0.06 + 0.05 * th + Math.min(0.05, sp * 0.002);
  hornGain.gain.value = (keys['h'] && !muted) ? 0.22 : 0;
}

// ───────────────────────── main loop ─────────────────────────
envReady = true;
for (let i = 0; i < 66; i++) spawnVehicle(true);
for (const v of vehicles) { const b = new THREE.Box3().setFromObject(v.b.root), sz = b.getSize(new THREE.Vector3()); groundShadow(v.b.root, Math.min(sz.x, sz.z), Math.max(sz.x, sz.z)); }
groundShadow(carRoot, 1.5, 3.5);
// make sure no AI spawns on player
for (const v of vehicles) { vehPos(v, tmpP); if (Math.hypot(tmpP[0] - car.x, tmpP[1] - car.z) < 40) { v.s += 160; } }

let last = performance.now(), fps = 60, fpsT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsT += dt; fps = lerp(fps, 1 / Math.max(dt, 0.001), 0.05);
  if (started && !paused && !mapOpen) simStep(dt);
  updateEnvironment(); updateCarVisual(dt); updateCamera(dt); updateSky(); updateAudio(); drawPeds(); drawChevrons();
  if (started) { updateHud(dt); drawMinimap(); }
  watchSpeed(); renderFrame();
}
function simStep(dt) {
  tod += dt * TIME_SCALE; if (tod >= 24) { tod -= 24; dayNum++; }
  bumpCool -= dt;
  updateCar(dt); updateTraffic(dt); updateRide(dt); simPeds(dt); updateTalk(dt); updateDamage(dt);
  const tr = metro.userData.train; tr.position.z += metro.userData.dir * 20 * dt; if (tr.position.z > 560) tr.position.z = -620;
}
// ───────── camera-like finishing: soft contact shadows, bloom, sun rays, colour grade ─────────
// integrated laptop graphics start on Low unless the player has chosen otherwise
// phones and tablets: on-screen buttons that press the same keys a keyboard would
const isTouch = window.matchMedia('(pointer: coarse)').matches || /[?&]touch=1/.test(location.search);
if (isTouch) {
  document.body.classList.add('touch');
  const send = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key }));
  for (const el of document.querySelectorAll('#touch [data-key]')) {
    const key = el.dataset.key, up = () => { if (!el.classList.contains('on')) return; el.classList.remove('on'); send('keyup', key); };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('on'); send('keydown', key); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, up);
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }
  setTimeout(() => { document.getElementById('btns').classList.add('min'); document.getElementById('hideBtn').textContent = '☰ Menu'; }, 0);
  setInterval(() => { document.getElementById('offerKeys').style.display = ride.state === 'offer' ? 'flex' : 'none'; }, 250);
}
const weakGpu = (() => { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return !!e && /Intel.*(HD|UHD) Graphics|SwiftShader|llvmpipe/i.test(String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL))); })();
// three settings: High (everything), Clear (sharp, no shadows), Low (fastest)
const savedMode = localStorage.getItem('dilliCabMode'), startMode = savedMode || (weakGpu || isTouch ? 'clear' : 'high');
const gfx = { high: startMode === 'high', sharp: startMode !== 'low', chosen: savedMode !== null, slow: 0, last: 0 };
const fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); fsQuad.frustumCulled = false; fsScene.add(fsQuad);
const pass = (uniforms, body) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, toneMapped: false, extensions: { derivatives: true }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 vUv;\n' + body });
const U = (v) => ({ value: v });
const aoMat = pass({ tDepth: U(null), proj: U(new THREE.Matrix4()), inv: U(new THREE.Matrix4()), texel: U(new THREE.Vector2()) }, `
  uniform sampler2D tDepth; uniform mat4 proj; uniform mat4 inv; uniform vec2 texel;
  vec3 vpos(vec2 p){ float d = texture2D(tDepth, p).x; vec4 v = inv * vec4(p * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
  void main(){
    vec3 P = vpos(vUv); if (-P.z > 90.0) { gl_FragColor = vec4(1.0); return; }
    vec3 px = vpos(vUv + vec2(texel.x, 0.0)) - P, nx = P - vpos(vUv - vec2(texel.x, 0.0)), py = vpos(vUv + vec2(0.0, texel.y)) - P, ny = P - vpos(vUv - vec2(0.0, texel.y));
    vec3 N = normalize(cross(abs(px.z) < abs(nx.z) ? px : nx, abs(py.z) < abs(ny.z) ? py : ny));
    float rad = clamp(-P.z * 0.09, 0.09, 1.1), occ = 0.0, a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.283;
    for (int i = 0; i < 12; i++) {
      float r = rad * (float(i) + 0.6) / 12.0; a += 2.399;
      vec4 q = proj * vec4(P + vec3(cos(a) * r, sin(a) * r, 0.0) + N * rad * 0.25, 1.0);
      vec3 S = vpos(q.xy / q.w * 0.5 + 0.5) - P; float L = length(S);
      occ += max(dot(N, S / max(L, 1e-4)) - 0.12, 0.0) * (1.0 - smoothstep(rad, rad * 2.0, L));
    }
    float ao = clamp(1.0 - occ / 12.0 * 1.9, 0.25, 1.0);
    gl_FragColor = vec4(vec3(mix(ao, 1.0, smoothstep(55.0, 90.0, -P.z))), 1.0);
  }`);
const blurMat = pass({ tSrc: U(null), dir: U(new THREE.Vector2()), cut: U(0) }, `
  uniform sampler2D tSrc; uniform vec2 dir; uniform float cut;
  vec3 take(vec2 p){ vec3 c = texture2D(tSrc, p).rgb; if (cut > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(cut, 1.0, l); } return c; }
  void main(){ vec3 c = take(vUv) * 0.227; float w[4]; w[0] = 0.194; w[1] = 0.122; w[2] = 0.054; w[3] = 0.016;
    for (int i = 0; i < 4; i++) { vec2 o = dir * float(i + 1); c += (take(vUv + o) + take(vUv - o)) * w[i]; }
    gl_FragColor = vec4(c, 1.0); }`);
const rayMat = pass({ tDepth: U(null), tSrc: U(null), sun: U(new THREE.Vector2()) }, `
  uniform sampler2D tDepth; uniform sampler2D tSrc; uniform vec2 sun;
  void main(){ vec2 p = vUv, d = (sun - vUv) / 32.0; float acc = 0.0, w = 1.0;
    for (int i = 0; i < 32; i++) { p += d; float open = step(0.99999, texture2D(tDepth, p).x); acc += open * w * smoothstep(0.55, 0.0, length(p - sun)); w *= 0.95; }
    gl_FragColor = vec4(vec3(acc / 14.0), 1.0); }`);
const finMat = pass({ tColor: U(null), tAO: U(null), tB1: U(null), tB2: U(null), tRay: U(null), texel: U(new THREE.Vector2()), rayCol: U(new THREE.Color()), glow: U(0.3), time: U(0) }, `
  uniform sampler2D tColor, tAO, tB1, tB2, tRay; uniform vec2 texel; uniform vec3 rayCol; uniform float glow; uniform float time;
  void main(){
    vec3 c = texture2D(tColor, vUv).rgb;
    vec3 n = (texture2D(tColor, vUv + vec2(texel.x, 0.0)).rgb + texture2D(tColor, vUv - vec2(texel.x, 0.0)).rgb + texture2D(tColor, vUv + vec2(0.0, texel.y)).rgb + texture2D(tColor, vUv - vec2(0.0, texel.y)).rgb) * 0.25;
    c += clamp(c - n, -0.08, 0.08) * 0.55;                                            // crisper detail
    c *= texture2D(tAO, vUv).r;
    vec3 bloom = texture2D(tB1, vUv).rgb * 0.7 + texture2D(tB2, vUv).rgb;
    c = 1.0 - (1.0 - c) * (1.0 - clamp(bloom * glow, 0.0, 1.0));
    c = 1.0 - (1.0 - c) * (1.0 - clamp(rayCol * texture2D(tRay, vUv).r, 0.0, 1.0));
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 1.12);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);                                        // gentle film contrast
    c *= mix(vec3(0.96, 0.99, 1.05), vec3(1.04, 1.01, 0.95), smoothstep(0.15, 0.8, l));  // cool shadows, warm light
    c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.018;
    gl_FragColor = vec4(c, 1.0);
  }`);
let rt = null; const _size = new THREE.Vector2(), _sp = new THREE.Vector3(), _cf = new THREE.Vector3();
function makeTargets() {
  renderer.getDrawingBufferSize(_size); const w = _size.x | 0, h = _size.y | 0;
  if (rt && rt.w === w && rt.h === h) return;
  if (rt) for (const k in rt) if (rt[k] && rt[k].dispose) rt[k].dispose();
  const T = (a, b, o) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), Object.assign({ depthBuffer: false }, o));
  const main = T(w, h, { depthBuffer: true, samples: 4 }); main.depthTexture = new THREE.DepthTexture(w, h); main.depthTexture.type = THREE.UnsignedIntType;
  rt = { w, h, main, ao: T(w / 2, h / 2), ao2: T(w / 2, h / 2), b1: T(w / 4, h / 4), b1b: T(w / 4, h / 4), b2: T(w / 8, h / 8), b2b: T(w / 8, h / 8), ray: T(w / 4, h / 4) };
}
function quad(mat, target) { fsQuad.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); }
function blur(src, dst, dx, dy, cut) { blurMat.uniforms.tSrc.value = src.texture; blurMat.uniforms.dir.value.set(dx, dy); blurMat.uniforms.cut.value = cut || 0; quad(blurMat, dst); }
const own = { voice: [], song: [], meme: [] };
let memeAudio = null;
let voiceAudio = null, songAudio = null, station = 0, radioGain = null, beat = 0, beatAt = 0, songNo = 0, memeAt = 0;
const STATIONS = ['off', 'FM 93.5 Dhol Beats', 'FM 98.3 Purane Sur', 'FM 104 Auto Disco', 'My songs'];
const note = (n) => 220 * Math.pow(2, n / 12);
function play(f0, f1, dur, type, vol, at, out) { const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), at + dur); g.gain.setValueAtTime(0.001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.015); g.gain.exponentialRampToValueAtTime(0.001, at + dur); o.connect(g); g.connect(out || master); o.start(at); o.stop(at + dur + 0.03); }
let noiseBuf = null;
function hiss(at, dur, vol, hp, out) { if (!noiseBuf) { noiseBuf = actx.createBuffer(1, actx.sampleRate / 2, actx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain(); src.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = hp; g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + dur); src.connect(f); f.connect(g); g.connect(out); src.start(at); src.stop(at + dur); }
// three made-up tunes, one step (a sixteenth) at a time
const TUNES = [null,
  { bpm: 98, mel: [12, -1, 12, 15, -1, 17, 19, -1, 17, -1, 15, 12, -1, 10, 12, -1, 19, -1, 19, 22, -1, 19, 17, -1, 15, 17, -1, 15, 12, -1, -1, -1], kick: [0, 3, 8, 11], tak: [4, 6, 12, 14, 15], wave: 'square', len: 0.14, bass: -12 },
  { bpm: 72, mel: [7, -1, -1, 9, 11, -1, 12, -1, -1, -1, 11, 9, 7, -1, 6, -1, 4, -1, -1, 6, 7, -1, 9, -1, 7, -1, -1, -1, -1, -1, -1, -1], kick: [0, 10], tak: [4, 7, 12], wave: 'triangle', len: 0.55, bass: -17 },
  { bpm: 120, mel: [0, 12, -1, 7, -1, 12, 10, -1, 3, 15, -1, 10, -1, 15, 14, -1, 5, 17, -1, 12, -1, 17, 15, -1, 7, 19, -1, 14, 17, 15, 14, 10], kick: [0, 4, 8, 12], tak: [4, 12], wave: 'sawtooth', len: 0.1, bass: -24 }];
function radioTick() {
  if (!actx || !station || station > 3) return;
  const T = TUNES[station], step = 60 / T.bpm / 4;
  if (beatAt < actx.currentTime) beatAt = actx.currentTime + 0.05;
  radioGain.gain.value = paused || document.hidden ? 0 : performance.now() < speakingUntil ? 0.25 : 0.8;
  while (beatAt < actx.currentTime + 0.35) {
    const i = beat % 32, q = i % 16, m = T.mel[i];
    if (m >= 0) { play(note(m), note(m), T.len * 2, T.wave, T.wave === 'triangle' ? 0.11 : 0.04, beatAt, radioGain); if (station === 2) play(note(m) * 2.005, note(m) * 2, T.len, 'sine', 0.025, beatAt, radioGain); }
    if (i % 4 === 0) play(note(T.bass + (i >= 16 ? 5 : 0)), note(T.bass + (i >= 16 ? 5 : 0)), step * 3, 'triangle', 0.13, beatAt, radioGain);
    if (T.kick.includes(q)) play(140, 48, 0.16, 'sine', 0.3, beatAt, radioGain);
    if (T.tak.includes(q)) hiss(beatAt, 0.07, 0.09, 1800, radioGain);
    if (station === 3 && i % 2) hiss(beatAt, 0.03, 0.04, 6000, radioGain);
    beatAt += step; beat++;
  }
}
function playSong() { if (!own.song.length) return; if (!songAudio) songAudio = new Audio(); songAudio.src = own.song[songNo++ % own.song.length].url; songAudio.volume = muted ? 0 : 0.6; songAudio.onended = playSong; songAudio.play().catch(() => {}); }
function setStation(n) {
  station = n; if (station === 4 && !own.song.length) station = 0;
  initAudio(); if (actx && !radioGain) { radioGain = actx.createGain(); radioGain.connect(master); setInterval(radioTick, 90); }
  if (songAudio) songAudio.pause(); if (station === 4) playSong(); beat = 0;
  document.getElementById('radioBtn').textContent = '📻 Radio: ' + (station ? STATIONS[station].replace(/^FM [\d.]+ /, '') : 'off');
  toast(station ? '📻 ' + STATIONS[station] : '📻 Radio off', 1600);
}
function playOwnVoice(mood) {
  if (voiceAudio && !voiceAudio.paused && !voiceAudio.ended) return true;
  const list = own.voice.filter((v) => v.name.toLowerCase().startsWith(mood));
  if (!list.length) return false;
  voiceAudio = new Audio(mpick(list).url); voiceAudio.volume = 1; voiceAudio.play().catch(() => {}); return true;
}
const MEMES = { crash: ['GAYA BUMPER! 💥', 'EMI pe gaadi, aur yeh haal 😭', 'Dilli style parking 😎'], gripe: ['BHAI BHAI BHAI... 😳', 'Licence kahan se liya? 🤨', 'Mummy ko bataun? 😤'], quit: ['Sawari has left the chat 🚶', 'Kiraya? Sapne mein! 🙃'], done: ['PAISA VASOOL! 🤑', 'Full izzat, five star ⭐'], police: ['CHALLAN UNLOCKED 👮', 'Beta, ab do sau nikalo 💸'], board: ['Nayi sawari, naya drama 🎬', 'Baitho ji, rocket ready 🚀'], drift: ['TOKYO nahi, TILAK NAGAR DRIFT 🏎️', 'Tyre ro rahe hain 😂'], cow: ['Gau mata ne ignore kiya 🐄', 'Horn bajao, gaay hasao 🤭'] };
// how each one is spoken: [pitch, speed]
const MEME_VOICE = { crash: [0.6, 0.8], gripe: [1.7, 1.25], quit: [0.7, 0.9], done: [1.4, 1.15], police: [0.5, 1.0], board: [1.3, 1.2], drift: [1.8, 1.35], cow: [0.4, 0.7] };
const SFX = {
  crash: (t) => [[311, 0], [293, 0.22], [277, 0.44], [261, 0.68]].forEach(([f, d], i) => play(f, i === 3 ? f * 0.8 : f * 0.97, i === 3 ? 0.6 : 0.2, 'sawtooth', 0.09, t + d)),
  gripe: (t) => { play(180, 620, 0.14, 'sine', 0.2, t); play(620, 140, 0.32, 'sine', 0.14, t + 0.14); },
  quit: (t) => { for (let i = 0; i < 3; i++) play(233, 225, i === 2 ? 0.5 : 0.14, 'square', 0.07, t + i * 0.19); },
  done: (t) => [0, 4, 7, 12, 16].forEach((n, i) => play(note(n + 3), note(n + 3), 0.22, 'triangle', 0.16, t + i * 0.09)),
  police: (t) => { play(2300, 2450, 0.18, 'sine', 0.14, t); play(2350, 2250, 0.45, 'sine', 0.16, t + 0.24); },
  board: (t) => [0, 7, 12].forEach((n, i) => play(note(n), note(n), 0.14, 'square', 0.07, t + i * 0.08)),
  drift: (t) => play(1500, 500, 0.6, 'sawtooth', 0.06, t),
  cow: (t) => { play(520, 260, 0.2, 'triangle', 0.14, t); play(260, 520, 0.2, 'triangle', 0.14, t + 0.22); }
};
// your own clip for this situation if you loaded one, else the line said in a silly voice
function memeSound(kind, line) {
  if (muted) return;
  const list = own.meme.filter((v) => v.name.toLowerCase().startsWith(kind));
  if (list.length) { if (memeAudio) memeAudio.pause(); memeAudio = new Audio(mpick(list).url); memeAudio.play().catch(() => {}); return; }
  if (actx) SFX[kind](actx.currentTime);
  if (!synth) return;
  try { const u = new SpeechSynthesisUtterance(line.replace(/[^\p{L}\p{M}\p{N} ,.!?'-]/gu, '').toLowerCase()), v = pickVoice(false); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-IN'; [u.pitch, u.rate] = MEME_VOICE[kind]; synth.speak(u); } catch (e) {}
}
let driftCool = 0;
function watchDrift(dt) { driftCool -= dt; if (driftCool <= 0 && keys[' '] && Math.abs(car.v) > 8 && Math.abs(car.steer) > 0.08) { driftCool = 12; meme('drift'); } }
function whistle() { if (actx && !muted) SFX.police(actx.currentTime); }
function meme(kind) {
  const now = performance.now(); if (!started || now - memeAt < 5000) return; memeAt = now;
  const el = document.getElementById('meme'); el.textContent = mpick(MEMES[kind]); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  memeSound(kind, el.textContent);
}
function addFile(kind, name, blob) { own[kind].push({ name, url: URL.createObjectURL(blob) }); }
function setupFun() {
  // files you choose are kept in this browser only
  let db = null; const req = window.indexedDB && indexedDB.open('dilliCabFiles', 1);
  if (req) { req.onupgradeneeded = () => req.result.createObjectStore('f', { autoIncrement: true }); req.onsuccess = () => { db = req.result; db.transaction('f').objectStore('f').openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { addFile(c.value.kind, c.value.name, c.value.blob); c.continue(); } }; }; }
  for (const [btn, kind] of [['voiceBtn', 'voice'], ['songBtn', 'song'], ['memeBtn', 'meme']]) {
    const b = document.getElementById(btn), pick = document.createElement('input'); pick.type = 'file'; pick.accept = 'audio/*'; pick.multiple = true;
    b.addEventListener('mousedown', (e) => e.stopPropagation());
    b.addEventListener('click', () => { pick.click(); b.blur(); });
    pick.addEventListener('change', () => { const files = [...pick.files]; for (const f of files) { addFile(kind, f.name, f); if (db) db.transaction('f', 'readwrite').objectStore('f').add({ kind, name: f.name, blob: f }); } if (files.length) { if (kind === 'song') setStation(4); else if (kind === 'meme') toast(files.length + ' meme clip(s) added. Start each name with crash, gripe, quit, done, police, board, drift or cow.', 6000); else toast(files.length + ' voice clip(s) added. Name them angry, happy, scared, neutral and so on.', 5000); } pick.value = ''; });
  }
  const r = document.getElementById('radioBtn'); r.addEventListener('mousedown', (e) => e.stopPropagation()); r.addEventListener('click', () => { setStation((station + 1) % (own.song.length ? 5 : 4)); r.blur(); });
  addEventListener('keydown', (e) => { if (e.code === 'KeyB' && !e.repeat && started) setStation((station + 1) % (own.song.length ? 5 : 4)); });
}
const show = (o, on) => { o.visible = on; o.matrixWorldAutoUpdate = on; };
let cells = null, nearTick = 0;
function cullFar() {
  if (--nearTick > 0) return; nearTick = 8;
  if (!cells) {
    scene.updateMatrixWorld(true); scene.matrixAutoUpdate = false;
    cells = scene.children.filter((o) => o.isInstancedMesh && o.frustumCulled && o.geometry.boundingSphere);
    for (const c of cells) c.matrixAutoUpdate = false;
  }
  const p = camera.position, within = (x, z, d) => Math.hypot(x - p.x, z - p.z) < d;
  for (const c of cells) { const b = c.geometry.boundingSphere; show(c, gfx.high || within(b.center.x, b.center.z, (gfx.sharp ? 300 : 210) + b.radius)); }
  for (const st of stalls) show(st.g, within(st.x, st.z, gfx.high ? 180 : 75));
  for (const a of cows.concat(dogs)) show(a.g || a, within((a.g || a).position.x, (a.g || a).position.z, gfx.high ? 150 : 65));
}
function renderFrame() {
  skyUniforms.uTime.value = performance.now() / 1000;
  roadMat.envMapIntensity = interMat.envMapIntensity = 0.03 + 0.09 * dayF;
  cullTraffic(); cullFar();
  if (!gfx.high) { scene.fog.near = gfx.sharp ? 90 : 50; scene.fog.far = gfx.sharp ? 340 : 240; renderer.render(scene, camera); return; }
  makeTargets();
  renderer.setRenderTarget(rt.main); renderer.render(scene, camera);
  const d = rt.main.depthTexture, au = aoMat.uniforms;
  au.tDepth.value = d; au.proj.value.copy(camera.projectionMatrix); au.inv.value.copy(camera.projectionMatrixInverse); au.texel.value.set(1 / rt.w, 1 / rt.h); quad(aoMat, rt.ao);
  blur(rt.ao, rt.ao2, 1.2 / rt.ao.width, 0); blur(rt.ao2, rt.ao, 0, 1.2 / rt.ao.height);
  blur(rt.main, rt.b1b, 1.5 / rt.b1.width, 0, 0.78); blur(rt.b1b, rt.b1, 0, 1.5 / rt.b1.height);
  blur(rt.b1, rt.b2b, 2 / rt.b2.width, 0); blur(rt.b2b, rt.b2, 0, 2 / rt.b2.height);
  // shafts of sunlight between buildings and leaves
  camera.getWorldDirection(_cf); const facing = _cf.dot(sunDir); let ray = 0;
  if (sinAng > 0 && facing > 0.2) { _sp.copy(camera.position).addScaledVector(sunDir, 100).project(camera); rayMat.uniforms.sun.value.set(_sp.x * 0.5 + 0.5, _sp.y * 0.5 + 0.5); rayMat.uniforms.tDepth.value = d; quad(rayMat, rt.ray); ray = clamp((facing - 0.2) * 1.6, 0, 1) * dayF; }
  else { renderer.setRenderTarget(rt.ray); renderer.setClearColor(0x000000); renderer.clear(); renderer.setClearColor(fogCol); }
  const f = finMat.uniforms;
  f.tColor.value = rt.main.texture; f.tAO.value = rt.ao.texture; f.tB1.value = rt.b1.texture; f.tB2.value = rt.b2.texture; f.tRay.value = rt.ray.texture; f.texel.value.set(1 / rt.w, 1 / rt.h);
  f.rayCol.value.setRGB(1.0, lerp(0.62, 0.9, smooth(0.05, 0.6, sinAng)), lerp(0.3, 0.7, smooth(0.05, 0.6, sinAng))).multiplyScalar(ray * 0.55); f.glow.value = lerp(0.75, 0.28, dayF); f.time.value = (performance.now() % 1000);
  quad(finMat, null);
}
function setGfx(high, remember, sharp) {
  gfx.high = high; gfx.slow = 0; if (sharp !== undefined) gfx.sharp = sharp;
  const mode = high ? 'high' : gfx.sharp ? 'clear' : 'low';
  renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio || 1, 1.75) : gfx.sharp ? Math.min(window.devicePixelRatio || 1, 1.25) : 0.7); renderer.setSize(window.innerWidth, window.innerHeight);
  const res = high ? 2048 : 1024; if (sun.shadow.mapSize.x !== res) { sun.shadow.mapSize.set(res, res); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  camera.far = high ? 1500 : 1100; camera.updateProjectionMatrix();
  // shadows are the dearest thing to draw: High only
  if (renderer.shadowMap.enabled !== high) { renderer.shadowMap.enabled = high; scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); }
  document.body.classList.toggle('low', !high); nearTick = 0;
  renderer.domElement.style.filter = high ? 'sepia(0.05)' : 'none';
  const b = document.getElementById('gfxBtn'); if (b) b.textContent = '✨ Graphics: ' + { high: 'High', clear: 'Clear', low: 'Low' }[mode];
  if (remember) { gfx.chosen = true; localStorage.setItem('dilliCabMode', mode); }
}
// if High stutters on this computer (and the player never picked a setting), drop to Low once
function watchSpeed() {
  const now = performance.now(), dt = now - gfx.last; gfx.last = now;
  if (!gfx.high || gfx.chosen || !started || document.hidden || dt > 500) return;
  gfx.slow = dt > 40 ? gfx.slow + dt : Math.max(0, gfx.slow - dt);
  if (gfx.slow > 6000) { setGfx(false, false, true); toast('Switched to Clear graphics to keep the game smooth', 3600); }
}
{ const b = document.getElementById('gfxBtn'); b.addEventListener('mousedown', (e) => e.stopPropagation()); b.addEventListener('click', () => { if (gfx.high) setGfx(false, true, false); else if (gfx.sharp) setGfx(true, true); else setGfx(false, true, true); b.blur(); }); }
function stepN(n, dt) { for (let i = 0; i < n; i++) simStep(dt || 0.033); updateEnvironment(); updateCarVisual(0.03); updateCamera(0.03); updateSky(); drawPeds(); drawChevrons(); hudT = 0; updateHud(0.2); drawMinimap(); renderFrame(); }

// start/ui
function startDriving() {
  started = true; $('hud').style.display = 'block'; initAudio();
  if (actx && actx.state === 'suspended') actx.resume();
  toast(isTouch ? 'Welcome to Delhi! Tap Accept to take a ride.' : 'Welcome to Delhi! Press E to accept a ride, K for controls.', 4500);
}
$('resumeBtn').addEventListener('click', () => { paused = false; $('pause').style.display = 'none'; });
drawSpeedo(0);
setGfx(gfx.high, false);
setTimeout(startDriving, 0);   // straight into the game, no guide screen
// browsers keep sound off until the first key press or click
for (const ev of ['keydown', 'mousedown', 'pointerup', 'touchend']) addEventListener(ev, () => { if (actx && actx.state === 'suspended') actx.resume(); });
window.G = { setWaypoint, get waypoint() { return waypoint; }, workers, meme, setStation, get station() { return station; }, own, setGfx, gfx, renderer, stalls, cows, dogs, peds2: peds, glare: () => glareNow, sunDir, party: () => ride.party, seatedNow: () => seated, answer, mood: () => riderMood, persona: (p) => { ride.persona = p; }, look: (y, p, z) => { lookYaw = y; lookPitch = p; if (z) camZoom = z; }, garages, dentCar, repairCar, say, onBump, startRepair, peds, passenger, toggleMap, stepN, camera, scene, playerB, car, ride, stats, setTime: (h) => { tod = h; }, start: startDriving, teleport: (x, z, h) => { car.x = x; car.z = z; if (h !== undefined) car.h = h; car.v = 0; }, cam: (m) => { camMode = m; }, vehicles, blocks, createOffer, acceptOffer, get tod() { return tod; }, get paused() { return paused; }, get started() { return started; }, keys, get fps() { return fps; } };
function setWaypoint(x, z) {
  const spot = snapRoad({ x, z }), b = blockAt(x, z), inBlock = b && Math.abs(x - b.cx) < HB && Math.abs(z - b.cz) < HB;
  const name = inBlock ? placeName(b) : (spot.v ? VROADS[nearK(spot.x)] : HROADS[nearK(spot.z)]) + (b ? ', ' + b.name : '');
  waypoint = { x: spot.x, z: spot.z, name };
  wayBeam.position.set(spot.x, 0, spot.z); wayBeam.visible = true;
  const metres = Math.round(Math.hypot(spot.x - car.x, spot.z - car.z));
  document.getElementById('gdest').textContent = '★ ' + name + ' · ' + metres + ' m away. Close the map and follow the arrows.';
  toast('Guiding you to ' + name, 2600); drawBigMap();
}
function checkWaypoint() {
  if (waypoint && Math.hypot(waypoint.x - car.x, waypoint.z - car.z) < 14) { toast('You have arrived: ' + waypoint.name, 3200); clearWaypoint(); }
}
function joinParts(group, keep) {
  const sets = new Map();
  for (const m of group.children) { if (!m.isMesh || m.isInstancedMesh || m.children.length || Array.isArray(m.material) || (keep && keep.has(m))) continue; m.updateMatrix(); if (m.matrix.determinant() < 0) continue; const k = m.material.uuid + (m.castShadow ? 'c' : '') + (m.receiveShadow ? 'r' : ''); (sets.get(k) || sets.set(k, []).get(k)).push(m); }
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const parts = list.map((m) => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrix); return g; });
    const total = parts.reduce((n, g) => n + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) { const arr = new Float32Array(total * size); let o = 0; for (const g of parts) { if (g.attributes[name]) arr.set(g.attributes[name].array, o); o += g.attributes.position.count * size; } out.setAttribute(name, new THREE.BufferAttribute(arr, size)); }
    const joined = new THREE.Mesh(out, list[0].material); joined.castShadow = list[0].castShadow; joined.receiveShadow = list[0].receiveShadow;
    for (const m of list) group.remove(m); group.add(joined);
  }
}
for (const v of vehicles) joinParts(v.b.shell || v.b.root);
{ const sw = playerB.steerWheel; if (sw) { joinParts(sw); joinParts(playerB.hands); joinParts(sw.parent, new Set(playerB.frontSeats || [])); } }
for (const st of stalls) joinParts(st.g);
setupFun();
{ // tap the small map to open the city map; tap any spot there to be guided to it
  const card = document.querySelector('.mapcard.gm'), info = document.getElementById('gdest');
  for (const el of [mm, document.getElementById('bigmap')]) el.addEventListener('mousedown', (e) => e.stopPropagation());
  mm.addEventListener('click', () => toggleMap(true));
  document.getElementById('bigmap').addEventListener('click', (e) => { if (!card.contains(e.target)) toggleMap(false); });
  document.getElementById('gclose').addEventListener('click', () => toggleMap(false));
  const clear = () => { waypoint = null; wayBeam.visible = false; info.textContent = 'Tap anywhere on the map to go there'; };
  clearWaypoint = clear;
  bm.addEventListener('contextmenu', (e) => { e.preventDefault(); clear(); drawBigMap(); });
  bm.addEventListener('click', (e) => {
    const r = bm.getBoundingClientRect(), L = -WORLD - 45, span = WORLD + 45 - L + 175, sc = bm.width / span;
    const x = clamp((e.clientX - r.left) / r.width * bm.width / sc + L, -WORLD, WORLD), z = clamp((e.clientY - r.top) / r.height * bm.width / sc - span / 2, -WORLD, WORLD);
    if (waypoint && Math.hypot(waypoint.x - x, waypoint.z - z) < 26) { clear(); drawBigMap(); return; }
    setWaypoint(x, z);
  });
}
requestAnimationFrame(frame);
})();
// the controls help stays hidden unless asked for
addEventListener('keydown', (e) => { if (e.code === 'KeyK' && !e.repeat) { const k = document.getElementById('keys'); k.style.display = k.style.display === 'block' ? 'none' : 'block'; } });
// one button folds the left-hand button panel away and brings it back; the choice is remembered
{
  const panel = document.getElementById('btns'), b = document.getElementById('hideBtn');
  const apply = (min) => { panel.classList.toggle('min', min); b.textContent = min ? '☰ Menu' : '✖ Hide buttons'; };
  apply(localStorage.getItem('dilliCabMenu') === '1');
  b.addEventListener('mousedown', (e) => e.stopPropagation());
  b.addEventListener('click', () => { const min = !panel.classList.contains('min'); apply(min); localStorage.setItem('dilliCabMenu', min ? '1' : '0'); b.blur(); });
}
