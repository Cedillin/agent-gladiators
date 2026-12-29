// Gladiators. Bodies and weapon art: see ASSETS.md. Animations: KayKit Adventurers by Kay Lousberg (CC0).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { retarget, closeHand } from './retarget.js';
const V = THREE.Vector3;

// The weapon decides how a fighter moves
const WEAPONS = {
  gladius: { clips: { guard: 'Blocking', attack: 'Right_Hand_Sword_Slash', heavy: '1H_Melee_Attack_Chop', run: 'Idle' } },
  trident: { trident: true, clips: { guard: 'Blocking', attack: '2H_Melee_Attack_Stab', heavy: '2H_Melee_Attack_Chop', run: 'Idle', block: 'Block' } },
};
const kit = (f) => ({ ...WEAPONS[f.weapon], glb: f.glb, color: new THREE.Color(f.color).multiplyScalar(1.35), tint: f.body && f.color, top: 0.62 });
const COMMON = { read: 'Use_Item', edit: 'Spellcasting', tired: 'Sit_Floor_Idle', win: 'Cheer', dead: 'Death_A', hurt: 'Hit_B', block: 'Block_Hit', dodge: 'Dodge_Backward' };
const LOOPS = new Set(['guard', 'read', 'edit', 'run', 'tired', 'win']);
const SPEED = { attack: 0.78, heavy: 0.62, dodge: 0.8, block: 0.8, read: 0.7, run: 0.85, edit: 0.9, hurt: 0.9 };

// Weapons built from the artwork: the outline comes from the drawing, which is also the texture
const tex = (f) => { const t = new THREE.TextureLoader().load(`models/tex/${f}`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
function gladius() {
  // y, half width and thickness in pixels of the drawing (525 x 700)
  const P = [[26, 1, 0.2], [60, 13, 0.2], [100, 24, 0.2], [140, 28, 0.2], [230, 29, 0.2], [310, 27, 0.2], [400, 30, 0.2], [476, 32, 0.2], [479, 43, 0.8], [495, 43, 0.8], [513, 24, 1], [520, 17, 1], [570, 17, 1], [620, 16, 1], [627, 23, 1], [645, 28, 1], [664, 23, 1], [672, 9, 1], [681, 6, 1]];
  const S = 0.72 / 655, N = 24, pos = [], uv = [], idx = [];
  P.forEach(([y, w, d], r) => { for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), f = d < 0.5 ? (1 - Math.abs(x)) * Math.sign(z) : z; pos.push(x * w * S, (568 - y) * S, f * w * d * S); uv.push((263 + x * w * 0.94) / 525, 1 - y / 700); if (r && i < N) { const q = r * (N + 1) + i; idx.push(q, q - N - 1, q + 1, q + 1, q - N - 1, q - N); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex('sword.jpg'), roughness: 0.32, metalness: 0.55, side: 2 }));
}
function scutum() {
  const g = new THREE.PlaneGeometry(1, 1, 40, 60), p = g.attributes.position, uv = g.attributes.uv, H = 0.82, W = 0.5, back = [];
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i); if (Math.abs(x) > 0.46 && Math.abs(y) > 0.47) { x *= 0.965; y *= 0.982; } const px = 263 + x * 330, py = 350 - y * 574; uv.setXY(i, px / 525, 1 - py / 700);
    const a = x * 1.5, r = Math.hypot(px - 263, py - 350), boss = r < 46 ? Math.sqrt(46 * 46 - r * r) * 0.0014 : 0, rim = Math.abs(x) > 0.465 || Math.abs(y) > 0.475 ? 0.012 : 0;
    p.setXYZ(i, Math.sin(a) * (W / 1.36), y * H, (Math.cos(a) - 1) * (W / 1.5) + boss + rim);
  }
  g.computeVertexNormals(); const o = new THREE.Group(), front = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex('shield.jpg'), roughness: 0.5, metalness: 0.3 })), rear = new THREE.Mesh(g.clone().translate(0, 0, -0.012), new THREE.MeshStandardMaterial({ color: 0x4a2c1c, roughness: 0.9, side: THREE.BackSide }));
  o.add(front, rear); return o;
}
function trident() {
  // Left half of the head and outline of the shaft, in pixels of the drawing (1572 x 2800)
  const S = 1.45 / 2580, GRIP = 1660, H = [[280, 22], [238, 165], [224, 272], [245, 300], [249, 420], [243, 540], [215, 582], [160, 565], [128, 510], [126, 440], [133, 347], [148, 353], [122, 265], [62, 170], [80, 290], [75, 355], [90, 350], [88, 430], [45, 550], [95, 590], [118, 660], [165, 652], [205, 665], [225, 712], [280, 712]].map(([x, y]) => [x - 280, GRIP - 90 - y]);
  const sh = new THREE.Shape([...H, ...H.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector2(x * 0.97, y)));
  const head = new THREE.ExtrudeGeometry(sh, { depth: 16, bevelEnabled: true, bevelThickness: 16, bevelSize: 9, bevelOffset: -9, bevelSegments: 2 }); head.translate(0, 0, -8);
  const rod = new THREE.LatheGeometry([[2680, 2], [2650, 40], [2520, 60], [2490, 44], [1400, 44], [1050, 44], [1045, 52], [820, 50], [812, 62], [790, 60], [785, 2]].map(([y, r]) => new THREE.Vector2(r, GRIP - y)), 20).toNonIndexed();
  const g = mergeGeometries([head, rod]), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + (p.getX(i) * 0.94) / 1572, 1 - (GRIP - p.getY(i)) / 2800);
  g.scale(S, S, S); g.computeVertexNormals(); return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex('trident.jpg'), roughness: 0.35, metalness: 0.5 }));
}
// Puts sword and shield on the hands while the character is in T-pose
function arm(m, guardToT, K) {
  const B = (n) => m.getObjectByName(n), at = (n) => B(n).getWorldPosition(new V());
  const sword = K.trident ? trident() : gladius(), r = at('RightHand'), l = at('LeftHand'), e = at('LeftForeArm');
  sword.position.copy(r).add(new V(-0.095, -0.03, 0)); sword.rotation.set(Math.PI / 2, 0, 0); // tip forwards
  m.add(sword); m.updateMatrixWorld(true); B('RightHand').attach(sword); if (K.trident) return sword;
  const shield = scutum(); // on guard it faces forwards, turned slightly inwards; from there it is taken to the T-pose
  const face = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.15, 0)), out = new V(0, 0, 0.13).applyQuaternion(face);
  shield.quaternion.copy(guardToT).multiply(face); shield.position.copy(l).lerp(e, 0.15).add(out.applyQuaternion(guardToT));
  m.add(shield); m.updateMatrixWorld(true); B('LeftHand').attach(shield); shield.userData.rest = shield.quaternion.clone(); m.userData.shield = shield; return sword;
}

export class Gladiator {
  static async load(fighter) {
    const K = kit(fighter), L = new GLTFLoader(), g = await L.loadAsync(K.glb);
    {
      const src = await L.loadAsync('models/Knight.glb'), names = new Set(Object.values({ ...COMMON, ...K.clips })), own = g.animations; let mesh; g.scene.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
      own.forEach((c) => names.delete(c.name)); g.scene.updateMatrixWorld(true); for (const s of ['Left', 'Right']) closeHand(mesh, g.scene.getObjectByName(`${s}Hand`), g.scene.getObjectByName(`${s}Hand_End`));
      const { clips, guardToT, restore } = retarget(src, g.scene, [...names]); g.weapon = arm(g.scene, guardToT, K); restore(); g.animations = [...own, ...clips];
    }
    return new Gladiator(K, g);
  }
  constructor(K, gltf) {
    this.color = K.color;
    this.root = new THREE.Group(); const m = gltf.scene; this.root.add(m);
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (o === gltf.weapon) { this.weapon = o; o.material.emissive.set(K.color); o.material.emissiveIntensity = 0; }
    });
    this.shield = m.userData.shield;
    let skin; m.traverse((o) => { if (o.isSkinnedMesh) skin = o; }); if (K.tint) skin.material.color.lerp(new THREE.Color(K.tint), 0.55); const box = new THREE.Box3().setFromObject(skin); this.top = K.top; m.scale.multiplyScalar(2.35 / box.max.y);
    this.head = m.getObjectByName('Head'); this.chest = m.getObjectByName('Spine');
    // weapon tip, for the trail and the sparks
    this.weapon.geometry.computeBoundingBox(); const b = this.weapon.geometry.boundingBox, s = b.getSize(new V()), ax = s.x > s.y && s.x > s.z ? 'x' : s.y > s.z ? 'y' : 'z';
    const end = Math.abs(b.max[ax]) > Math.abs(b.min[ax]) ? b.max[ax] : b.min[ax], mk = (k) => { const o = new THREE.Object3D(); b.getCenter(o.position); o.position[ax] = end * k; this.weapon.add(o); return o; };
    this.tip = mk(1); this.base = mk(0.45);
    // coloured ring on the sand
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.92, 56), new THREE.MeshBasicMaterial({ color: new THREE.Color(K.color).multiplyScalar(1.5), transparent: true, opacity: 0.8, depthWrite: false })); this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.02; this.root.add(this.ring);
    this.mixer = new THREE.AnimationMixer(m); this.act = {};
    for (const [k, n] of Object.entries({ ...COMMON, ...K.clips })) { const src = gltf.animations.find((a) => a.name === n), a = this.mixer.clipAction(k === 'run' ? src.clone() : src); this.act[k] = a; a.timeScale = SPEED[k] || 1; if (!LOOPS.has(k)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } }
    this.impact = { attack: this.findImpact('attack'), heavy: this.findImpact('heavy') };
    const N = (this.trailN = 16), g = new THREE.BufferGeometry(), idx = [], col = [];
    for (let i = 0; i < N; i++) { const f = 1 - i / (N - 1); col.push(f, f, f, f * 0.3, f * 0.3, f * 0.3); if (i < N - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: K.color, vertexColors: true, transparent: true, opacity: 0.8, side: 2, depthWrite: false, blending: THREE.AdditiveBlending })); this.trail.frustumCulled = false; this.hist = [];
    this.heat = 0; this.dash = 0; this.reset(); this.mixer.update(Math.random());
  }
  // Outside the guard the arm turns a lot: the shield tends to stay upright and facing forwards
  holdShield(dt) {
    const s = this.shield; if (!s) return; const want = this.dead || this.curName === 'tired' || this.curName === 'win' ? 0 : 0.7; this.up = (this.up ?? want) + (want - (this.up ?? want)) * (1 - Math.exp(-5 * dt));
    s.quaternion.copy(s.userData.rest); const L = (s.userData.gap ??= s.position.length() * 1.15), put = () => s.position.set(0, 0, L).applyQuaternion(s.quaternion); put(); if (this.up < 0.01) return; this.root.updateMatrixWorld(true);
    const Q = THREE.Quaternion, side = this.curName === 'guard' || this.curName === 'block' ? -0.15 : 0.45, q = this.root.getWorldQuaternion(new Q()).multiply(new Q().setFromEuler(new THREE.Euler(0, side, 0)));
    s.quaternion.slerp(s.parent.getWorldQuaternion(new Q()).invert().multiply(q), this.up); put();
  }
  // The blow lands when the weapon tip moves fastest
  findImpact(k) {
    const a = this.act[k], n = 60, d = a.getClip().duration, p = new V(), q = new V(); let best = 0, at = d * 0.4; a.play();
    for (let i = 0; i <= n; i++) { a.time = (i / n) * d; this.mixer.update(0); this.root.updateMatrixWorld(true); this.tip.getWorldPosition(p); const v = p.distanceTo(q); if (i > 3 && v > best) { best = v; at = a.time; } q.copy(p); }
    a.stop(); return at;
  }
  fade(k, t = 0.18) { const a = this.act[k]; if (this.cur === a && LOOPS.has(k)) return; a.reset().setEffectiveWeight(1).fadeIn(t).play(); if (this.cur && this.cur !== a) this.cur.fadeOut(t); this.cur = a; this.curName = k; }
  once(k, dash = 0, hold = 0) { this.oneShot = this.act[k].getClip().duration / this.act[k].timeScale + hold; this.busy = true; this.dashTo = dash; this.fade(k, 0.1); }
  die() { this.dead = true; this.busy = false; this.dashTo = -0.5; this.fade('dead', 0.12); }
  reset() { this.dead = false; this.busy = false; this.state = 'guard'; this.dashTo = 0; this.fade('guard', 0.2); }
  update(dt) {
    if (this.busy && (this.oneShot -= dt) <= 0.12) { this.busy = false; this.dashTo = 0; }
    if (!this.busy && !this.dead) this.fade(this.act[this.state] ? this.state : 'guard', 0.22);
    this.dash += (this.dashTo - this.dash) * (1 - Math.exp(-9 * dt));
    this.mixer.update(dt); this.holdShield(dt);
    const striking = this.busy && ['attack', 'heavy'].includes(this.curName), hot = striking || (this.state === 'edit' && !this.busy && !this.dead);
    this.heat += ((hot ? 1 : 0) - this.heat) * (1 - Math.exp(-5 * dt)); this.weapon.material.emissiveIntensity = this.heat * 0.45;
    this.ring.material.opacity = this.dead ? 0.15 : 0.55 + this.heat * 0.45;
    this.root.updateMatrixWorld(true);
    this.hist.unshift([this.tip.getWorldPosition(new V()), this.base.getWorldPosition(new V())]); this.hist.length = Math.min(this.hist.length, this.trailN);
    const p = this.trail.geometry.attributes.position; for (let i = 0; i < this.trailN; i++) { const h = this.hist[Math.min(i, this.hist.length - 1)]; h[0].toArray(p.array, i * 6); h[1].toArray(p.array, i * 6 + 3); } p.needsUpdate = true; this.trail.visible = striking;
  }
}
