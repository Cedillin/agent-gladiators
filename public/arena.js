import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const { PI } = Math, V = THREE.Vector3;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

export class Arena {
  constructor(canvas, fighters) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio, 1.6)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92;
    const s = (this.s = new THREE.Scene()); s.fog = new THREE.Fog(0xe6a672, 32, 105);
    const pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.28;
    this.cam = new THREE.PerspectiveCamera(38, 1, 0.1, 260);
    s.add(new THREE.HemisphereLight(0xffd9b0, 0x6a3a22, 0.55));
    const sun = new THREE.DirectionalLight(0xffc888, 3.4); sun.position.set(-20, 21, 12); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 5, far: 60 }); s.add(sun);
    this.build();
    this.g = fighters;
    for (const g of this.g) s.add(g.root, g.trail);
    this.initParticles();
    this.comp = new EffectComposer(r, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.comp.addPass(new RenderPass(s, this.cam)); this.comp.addPass((this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.38, 0.55, 0.92))); this.comp.addPass(new OutputPass());
    this.angle = 0.25; this.spin = 0; this.camA = 0; this.shake = 0; this.slow = 0; this.zoom = 0; this.mode = 'setup'; this.time = 0; this.pos = new V(0, 3, 12); this.look = new V(0, 1.2, 0); this.focus = null;
    const size = () => { const w = innerWidth, h = innerHeight; r.setSize(w, h, false); this.comp.setPixelRatio(r.getPixelRatio()); this.comp.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
    let last = performance.now(); r.setAnimationLoop((n) => { const dt = Math.min(0.05, (n - last) / 1000); last = n; this.update(dt); this.comp.render(); });
  }
  build() {
    const s = this.s;
    s.add(new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.ShaderMaterial({ side: 1, depthWrite: false, fog: false, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 p;void main(){float h=max(p.y,0.);vec3 c=mix(vec3(1.,.55,.26),vec3(.30,.42,.62),smoothstep(0.,.55,h));float d=max(dot(p,normalize(vec3(-20.,21.,12.))),0.);c+=vec3(1.,.6,.25)*(pow(d,8.)*.35+pow(d,300.)*3.);gl_FragColor=vec4(c,1.);}` })));
    const sand = canvasTex(1024, 1024, (c, w) => {
      c.fillStyle = '#cfa06a'; c.fillRect(0, 0, w, w);
      for (let i = 0; i < 26000; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '90,50,25' : '255,225,170'},${Math.random() * 0.16})`; c.fillRect(Math.random() * w, Math.random() * w, 1 + Math.random() * 3, 1 + Math.random() * 2); }
      for (let i = 0; i < 70; i++) { c.strokeStyle = `rgba(110,62,30,${0.05 + Math.random() * 0.1})`; c.lineWidth = 2 + Math.random() * 7; c.beginPath(); const a = Math.random() * 7; c.arc(w / 2, w / 2, Math.random() * w * 0.48, a, a + 0.5 + Math.random() * 2); c.stroke(); }
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(16.2, 96), new THREE.MeshStandardMaterial({ map: sand, bumpMap: sand, bumpScale: 2.5, roughness: 1 })); floor.rotation.x = -PI / 2; floor.receiveShadow = true; s.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(6.1, 6.28, 96), new THREE.MeshStandardMaterial({ color: 0xa3291a, roughness: 1, transparent: true, opacity: 0.55 })); ring.rotation.x = -PI / 2; ring.position.y = 0.008; ring.receiveShadow = true; s.add(ring);
    const stoneT = canvasTex(1024, 256, (c, w, h) => { c.fillStyle = '#c9a67e'; c.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = -1; x < 9; x++) { const v = Math.random() * 26 - 13; c.fillStyle = `rgb(${200 + v},${164 + v},${124 + v})`; c.fillRect(x * 128 + (y % 2) * 64 + 2, y * 64 + 2, 124, 60); } for (let i = 0; i < 6000; i++) { c.fillStyle = `rgba(80,45,25,${Math.random() * 0.12})`; c.fillRect(Math.random() * w, Math.random() * h, 3, 2); } });
    stoneT.wrapS = stoneT.wrapT = THREE.RepeatWrapping; stoneT.repeat.set(10, 1);
    const stone = new THREE.MeshStandardMaterial({ map: stoneT, roughness: 0.95, side: 2 }), plain = new THREE.MeshStandardMaterial({ color: 0xc09a72, roughness: 0.95, side: 2 });
    const podium = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 2.7, 96, 1, true), stone); podium.position.y = 1.35; s.add(podium);
    // stands
    const prof = [new THREE.Vector2(15.9, 2.7), new THREE.Vector2(16.5, 2.7), new THREE.Vector2(16.5, 2.3)]; this.rows = [];
    let R = 16.5, y = 2.3; for (let i = 0; i < 15; i++) { if (i === 7) { prof.push(new THREE.Vector2(R, y + 1.6)); y += 1.6; } prof.push(new THREE.Vector2(R + 1.15, y)); this.rows.push([R + 0.6, y]); R += 1.15; y += 0.72; prof.push(new THREE.Vector2(R, y)); }
    prof.push(new THREE.Vector2(R + 1.5, y)); s.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 96), plain));
    // upper arcade
    const RR = R + 1.5, N = 44, bw = (2 * PI * RR) / N, sh = new THREE.Shape(); sh.moveTo(-bw / 2, 0); sh.lineTo(bw / 2, 0); sh.lineTo(bw / 2, 7); sh.lineTo(-bw / 2, 7); sh.closePath();
    const hole = new THREE.Path(); hole.moveTo(-1.35, 0.5); hole.lineTo(-1.35, 3.6); hole.absarc(0, 3.6, 1.35, PI, 0, true); hole.lineTo(1.35, 0.5); hole.closePath(); sh.holes.push(hole);
    const arc = new THREE.ExtrudeGeometry(sh, { depth: 1.1, bevelEnabled: false }), col = new THREE.CylinderGeometry(0.28, 0.33, 6.1, 10).toNonIndexed(), cap = new THREE.BoxGeometry(bw, 0.4, 1.7).toNonIndexed(); col.translate(-bw / 2, 3.05, 1.25); cap.translate(0, 6.6, 0.75);
    const walls = new THREE.InstancedMesh(mergeGeometries([arc, col, cap]), plain, N), m = new THREE.Object3D();
    for (let i = 0; i < N; i++) { const a = (i / N) * PI * 2; m.position.set(Math.sin(a) * RR, y, Math.cos(a) * RR); m.rotation.y = a + PI; m.updateMatrix(); walls.setMatrixAt(i, m.matrix); } s.add(walls);
    // banners and torches
    this.banners = []; const bt = [['#b8401c', '#ffd9a8', 0], ['#0f6563', '#c9fff6', 1]].map(([bg, fg, k]) => canvasTex(256, 512, (c) => { c.fillStyle = bg; c.fillRect(0, 0, 256, 512); c.strokeStyle = fg; c.lineWidth = 8; c.strokeRect(18, 18, 220, 476); c.translate(128, 220); c.lineCap = 'round'; const n = k ? 4 : 10; for (let i = 0; i < n; i++) { c.rotate((PI * 2) / n); c.lineWidth = k ? 14 : 12; c.beginPath(); c.moveTo(0, k ? 0 : 22); c.lineTo(0, 82); c.stroke(); } if (k) { c.lineWidth = 7; c.beginPath(); c.arc(0, 0, 58, 0, 7); c.stroke(); } }));
    for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2 + PI / 16, k = Math.sin(a) < 0 ? 0 : 1; const b = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 2.3, 4, 10), new THREE.MeshStandardMaterial({ map: bt[k], roughness: 0.9, side: 2 })); b.position.set(Math.sin(a) * 15.8, 1.42, Math.cos(a) * 15.8); b.rotation.y = a + PI; b.userData.o = b.geometry.attributes.position.array.slice(); s.add(b); this.banners.push(b); }
    this.flames = []; const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.5, 0.35) });
    for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2; const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.14, 0.34, 12), new THREE.MeshStandardMaterial({ color: 0x3a2417, metalness: 0.7, roughness: 0.5 })); bowl.position.set(Math.sin(a) * 16.2, 2.9, Math.cos(a) * 16.2); const f = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.8, 8), fm); f.position.copy(bowl.position); f.position.y += 0.5; s.add(bowl, f); this.flames.push(f); }
    // crowd: half of it backs each gladiator
    const body = new THREE.CapsuleGeometry(0.23, 0.42, 3, 8), head = new THREE.SphereGeometry(0.15, 8, 6); body.translate(0, 0.42, 0); head.translate(0, 0.98, 0);
    const tint = (g, v) => { g = g.index ? g.toNonIndexed() : g; g.setAttribute('skin', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1)); return g; };
    const geo = mergeGeometries([tint(body, 0), tint(head, 1)]), spots = []; for (const [rr, yy] of this.rows) { const n = Math.floor((2 * PI * rr) / 0.78); for (let i = 0; i < n; i++) if (Math.random() < 0.9) spots.push([(i + Math.random() * 0.35) / n * PI * 2, rr, yy]); }
    const cm = new THREE.MeshStandardMaterial({ roughness: 0.95 }); this.cheer = { a: { value: 0 }, b: { value: 0 }, t: { value: 0 } };
    cm.onBeforeCompile = (S) => { S.uniforms.cA = this.cheer.a; S.uniforms.cB = this.cheer.b; S.uniforms.T = this.cheer.t; S.vertexShader = 'attribute float skin;attribute vec2 fan;varying float vS;uniform float cA,cB,T;\n' + S.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvS=skin;float ch=mix(cA,cB,fan.x);transformed.y+=abs(sin(T*(5.+fan.y*4.)+fan.y*40.))*ch*.55;transformed.x+=sin(T*1.5+fan.y*50.)*.05;`); S.fragmentShader = 'varying float vS;\n' + S.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif(vS>.5)diffuseColor.rgb=vec3(.62,.38,.25);'); };
    const crowd = new THREE.InstancedMesh(geo, cm, spots.length), fan = new Float32Array(spots.length * 2), c = new THREE.Color(), pal = [[0xc9481d, 0xe08a4a, 0xe9d6b8, 0xa3291a, 0xd9b27c], [0x12716f, 0x5fb3ad, 0xe6e2d3, 0x2f5a68, 0xb9cfc8]];
    m.rotation.set(0, 0, 0); spots.forEach(([a, rr, yy], i) => { const k = Math.sin(a) < 0 ? 0 : 1; m.position.set(Math.sin(a) * rr, yy, Math.cos(a) * rr); m.rotation.y = a + PI; const z = 0.88 + Math.random() * 0.25; m.scale.setScalar(z); m.updateMatrix(); crowd.setMatrixAt(i, m.matrix); crowd.setColorAt(i, c.set(pal[k][Math.floor(Math.random() * 5)])); fan[i * 2] = k; fan[i * 2 + 1] = Math.random(); }); geo.setAttribute('fan', new THREE.InstancedBufferAttribute(fan, 2)); s.add(crowd);
  }
  initParticles() {
    const N = (this.pn = 1400), g = new THREE.BufferGeometry(); this.pp = Array.from({ length: N }, () => ({ l: 0 })); this.pi = 0;
    for (const [n, k] of [['position', 3], ['color', 3], ['size', 1]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(N * k), k));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute float size;attribute vec3 color;varying vec3 c;varying float a;void main(){c=color;a=min(1.,size*8.);vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=size*900./-m.z;gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec3 c;varying float a;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(c,a*smoothstep(.5,.25,d));}' })); this.pts.frustumCulled = false; this.s.add(this.pts);
  }
  burst(p, n, color, { speed = 4, up = 2, size = 0.05, life = 0.7, grav = 9, bright = 1, spread = 0.1 } = {}) {
    const c = new THREE.Color(color).multiplyScalar(bright);
    for (let i = 0; i < n; i++) { const q = this.pp[(this.pi = (this.pi + 1) % this.pn)], a = Math.random() * PI * 2, v = Math.random() * speed; Object.assign(q, { x: p.x + (Math.random() - 0.5) * spread, y: p.y + (Math.random() - 0.5) * spread, z: p.z + (Math.random() - 0.5) * spread, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: Math.random() * up + (Math.random() - 0.3) * speed * 0.6, l: life * (0.5 + Math.random() * 0.5), L: life, s: size * (0.5 + Math.random()), c, grav }); }
  }
  petals() { for (let i = 0; i < 9; i++) this.burst({ x: (Math.random() - 0.5) * 12, y: 8, z: (Math.random() - 0.5) * 12 }, 1, Math.random() < 0.7 ? 0xc22a20 : 0xf3d9c0, { speed: 0.8, up: 0, size: 0.07, life: 6, grav: 0.35 }); }
  headPos(i, out = new V()) { this.g[i].head.getWorldPosition(out); out.y += this.g[i].top; return out; }
  project(v) { const p = v.clone().project(this.cam); return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight, ok: p.z < 1 }; }
  // Returns a promise that resolves at the moment of impact
  strike(i, kind, big = false) {
    const A = this.g[i], B = this.g[1 - i], clip = big ? 'heavy' : 'attack', hitAt = A.impact[clip] / A.act[clip].timeScale;
    this.zoom = big ? 1.3 : 0.8; A.once(clip, 2.35);
    if (kind === 'miss') this.after(Math.max(0, hitAt - 0.25), () => B.once('dodge', -0.9));
    if (kind === 'block') this.after(Math.max(0, hitAt - 0.15), () => B.once('block', -0.1));
    return new Promise((ok) => this.after(hitAt, () => {
      const p = B.chest.getWorldPosition(new V()); p.y += 0.25;
      if (kind === 'hit') { if (!big) B.once('hurt', -0.45); this.burst(p, 60, A.color, { speed: 6, bright: 3, size: 0.045 }); this.burst(p, 25, 0xffe2ad, { speed: 8, bright: 4, size: 0.03, life: 0.4 }); this.shake = big ? 0.5 : 0.24; this.cheer[i ? 'b' : 'a'].value = 1; if (big) this.slow = 1.5; }
           if (kind === 'block') { this.burst(p, 40, 0xffd58a, { speed: 7, bright: 4, size: 0.025, life: 0.35 }); this.shake = 0.1; }
      if (kind === 'miss') { const q = A.root.position.clone(); q.y = 0.1; this.burst(q, 40, 0xc79a66, { speed: 2.5, up: 1.4, size: 0.13, life: 1, grav: 1.5, spread: 0.6 }); }
      ok(p);
    }));
  }
  pause(t) { return new Promise((ok) => this.after(t, ok)); }
  after(t, fn) { (this.tasks ||= []).push([this.time + t, fn]); }
  kill(i) { const g = this.g[i]; g.die(); this.after(0.45, () => { const p = g.root.position.clone(); p.y = 0.15; this.burst(p, 130, 0xc79a66, { speed: 3.6, up: 1.8, size: 0.2, life: 1.6, grav: 1.2, spread: 1.6 }); this.shake = 0.3; }); }
  victory(i) { this.g[i].busy = false; this.g[i].dashTo = 0; this.g[i].state = 'win'; this.mode = 'win'; this.winner = i; }
  reset(mode) { this.mode = mode; this.winner = null; this.tasks = []; this.zoom = 0; this.focus = null; for (const g of this.g) g.reset(); }
  update(raw) {
    this.slow = Math.max(0, this.slow - raw); const dt = raw * (this.slow > 0.25 ? 0.22 : 1); this.time += dt;
    if (this.tasks?.length) { const due = this.tasks.filter((t) => t[0] <= this.time); this.tasks = this.tasks.filter((t) => t[0] > this.time); due.forEach((t) => t[1]()); }
    if (this.mode === 'fight' && !calm) this.angle += dt * 0.045; // they circle each other
    const ax = new V(Math.cos(this.angle), 0, Math.sin(this.angle));
    this.g.forEach((g, i) => { const k = i ? 1 : -1, dist = 2.05 - g.dash; g.root.position.copy(ax).multiplyScalar(k * dist); g.root.rotation.y = Math.atan2(-ax.x * k, -ax.z * k); if (this.winner === i) g.root.rotation.y = Math.atan2(this.pos.x - g.root.position.x, this.pos.z - g.root.position.z); g.update(dt); if (g.heat > 0.6 && !g.busy && Math.random() < 0.35) this.burst(g.tip.getWorldPosition(new V()), 1, g.color, { speed: 0.5, up: 0.8, size: 0.035, life: 0.6, grav: -1, bright: 3 }); });
    // camera
    this.zoom = Math.max(0, this.zoom - raw * 0.55); const z = Math.min(1, this.zoom * 1.6); this.camA += raw * (calm ? 0 : 0.07);
    let ca = this.angle + PI / 2 + Math.sin(this.camA) * 0.6, rad = 8.2 - z * 2.5, hgt = 2.5 + Math.sin(this.camA * 0.7) * 0.6 - z * 0.7, look = new V(0, 1.35, 0);
    if (this.mode === 'fight') look.add(new V((this.g[0].root.position.x + this.g[1].root.position.x) / 2, 0, (this.g[0].root.position.z + this.g[1].root.position.z) / 2));
    if (this.mode === 'setup') { rad = 9.4; hgt = 1.9; if (innerWidth > 900) look.add(new V(Math.cos(this.angle), 0, Math.sin(this.angle)).multiplyScalar(-1.9)); }
    if (this.mode === 'win') { const p = this.g[this.winner].root.position; ca = this.angle + PI / 2 + Math.sin(this.camA * 1.5) * 0.35; rad = 7; hgt = 1.4; look = p.clone().add(new V(0, 1.5, 0)); if (innerWidth > 900) look.add(new V(Math.cos(this.angle), 0, Math.sin(this.angle)).multiplyScalar(-1.5)); if (Math.random() < raw * 9) this.petals(); }
    if (innerWidth < innerHeight) rad *= 1.6;
    const want = new V(Math.cos(ca) * rad, hgt, Math.sin(ca) * rad); if (this.mode === 'win') want.add(new V(this.g[this.winner].root.position.x, 0, this.g[this.winner].root.position.z));
    const e = 1 - Math.exp(-2.6 * raw); this.pos.lerp(want, e); this.look.lerp(look, e); this.cam.position.copy(this.pos); this.shake *= Math.exp(-6 * raw); if (!calm) this.cam.position.add(new V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(this.shake)); this.cam.lookAt(this.look);
    // atmosphere
    const T = (this.cheer.t.value += raw); for (const k of ['a', 'b']) { const lo = this.mode === 'win' ? ((k === 'a') === (this.winner === 0) ? 0.9 : 0.05) : 0.06; this.cheer[k].value += (lo - this.cheer[k].value) * (1 - Math.exp(-0.8 * raw)); }
    this.flames.forEach((f, i) => { f.scale.set(1, 0.8 + Math.sin(T * 13 + i * 2) * 0.2 + Math.sin(T * 7 + i) * 0.15, 1); f.rotation.z = Math.sin(T * 5 + i) * 0.12; });
    this.banners.forEach((b, i) => { const p = b.geometry.attributes.position, o = b.userData.o; for (let j = 0; j < p.count; j++) p.array[j * 3 + 2] = Math.sin(T * 2 + o[j * 3 + 1] * 2.4 + i) * 0.07 * (1.15 - o[j * 3 + 1]); p.needsUpdate = true; });
    if (Math.random() < raw * 14) this.burst({ x: (Math.random() - 0.5) * 16, y: 0.3 + Math.random() * 3, z: (Math.random() - 0.5) * 16 }, 1, 0xffd9a0, { speed: 0.3, up: 0.2, size: 0.02, life: 5, grav: 0 });
    const A = this.pts.geometry.attributes; this.pp.forEach((q, i) => { if (q.l > 0) { q.l -= dt; q.vy -= q.grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < 0.03) { q.y = 0.03; q.vy *= -0.3; q.vx *= 0.7; q.vz *= 0.7; } A.position.setXYZ(i, q.x, q.y, q.z); A.color.setXYZ(i, q.c.r, q.c.g, q.c.b); A.size.setX(i, q.s * Math.min(1, (q.l / q.L) * 2)); } else A.size.setX(i, 0); }); for (const k in A) A[k].needsUpdate = true;
    this.onFrame?.();
  }
}
