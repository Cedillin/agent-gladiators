// Brings the KayKit animations (CC0) to the skeleton of the gladiators.
import * as THREE from 'three';
const V = THREE.Vector3, Q = THREE.Quaternion;
// target bone, source bone, and the target and source child that mark the direction (to match A-pose with T-pose)
const MAP = [['Hips', 'hips'], ['Spine02', 'spine'], ['Spine01', 'spine'], ['Spine', 'chest'], ['Head', 'head'],
  ...[['Left', 'l'], ['Right', 'r']].flatMap(([S, s]) => [[`${S}Arm`, `upperarm.${s}`, `${S}ForeArm`, `lowerarm.${s}`], [`${S}ForeArm`, `lowerarm.${s}`, `${S}Hand`, `wrist.${s}`], [`${S}Hand`, `hand.${s}`, `${S}Hand_End`, `handslot.${s}`, true],
    [`${S}UpLeg`, `upperleg.${s}`, `${S}Leg`, `lowerleg.${s}`], [`${S}Leg`, `lowerleg.${s}`, `${S}Foot`, `foot.${s}`], [`${S}Foot`, `foot.${s}`], [`${S}ToeBase`, `toes.${s}`]])];
const RADIUS = { Head: 0.13, neck: 0.09, Spine: 0.16, Spine01: 0.15, Hips: 0.14, LeftLeg: 0.07, RightLeg: 0.07, LeftHand: 0.05, RightHand: 0.05, LeftForeArm: 0.06, RightForeArm: 0.06 };
const bone = (r, n) => r.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n)), wp = (o) => o.getWorldPosition(new V()), wq = (o) => o.getWorldQuaternion(new Q());

export function retarget(src, dst, names) {
  const mx = new THREE.AnimationMixer(src.scene), pose = (n, t) => { mx.stopAllAction(); const a = mx.clipAction(src.animations.find((c) => c.name === n)); a.reset().play(); a.time = t; mx.update(0); src.scene.updateMatrixWorld(true); };
  pose('T-Pose', 0); dst.updateMatrixWorld(true);
  const J = MAP.map(([d, s, dc, sc, sideways]) => {
    const D = bone(dst, d), S = bone(src.scene, s), A = new Q();
    if (dc) { const a = wp(bone(dst, dc)).sub(wp(D)).normalize(), b = sideways ? new V(Math.sign(wp(D).x), 0, 0) : wp(bone(src.scene, sc)).sub(wp(S)).normalize(); A.setFromUnitVectors(a, b); }
    return { D, S, s0: wq(S).invert(), rest: A.multiply(wq(D)) };
  });
  const hip = J[0], h0 = wp(hip.D), sh0 = wp(hip.S), k = h0.y / sh0.y, all = []; dst.traverse((o) => { if (o.isBone && !/end|front/i.test(o.name)) all.push([o, RADIUS[o.name] ?? (/(Foot|Toe)/.test(o.name) ? wp(o).y : 0.06)]); });
  const setWorld = (o, q) => o.quaternion.copy(wq(o.parent).invert().multiply(q)), saved = all.map(([o]) => [o, o.quaternion.clone(), o.position.clone()]);
  const apply = () => { for (const j of J) { j.D.parent.updateWorldMatrix(true, false); setWorld(j.D, wq(j.S).multiply(j.s0).multiply(j.rest)); j.D.updateMatrixWorld(true); } };
  const clips = names.map((n) => {
    const c = src.animations.find((x) => x.name === n), N = Math.max(2, Math.ceil(c.duration * 30)), times = [], q = J.map(() => []), pos = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * c.duration * 0.9999; times.push((i / N) * c.duration); pose(n, t); hip.D.position.copy(saved.find(([o]) => o === hip.D)[2]); dst.updateMatrixWorld(true); apply();
      const p = wp(hip.S).sub(sh0).multiply(new V(k * 0.5, k, k * 0.5)).add(h0); hip.D.position.copy(hip.D.parent.worldToLocal(p.clone())); hip.D.updateMatrixWorld(true);
      const low = Math.min(...all.map(([o, r]) => wp(o).y - r)); if (!/Dodge/.test(n) || low < 0) { p.y -= low; hip.D.position.copy(hip.D.parent.worldToLocal(p)); }
      J.forEach((j, m) => j.D.quaternion.toArray(q[m], i * 4)); hip.D.position.toArray(pos, i * 3);
    }
    return new THREE.AnimationClip(n, c.duration, [new THREE.VectorKeyframeTrack(`${hip.D.name}.position`, times, pos), ...J.map((j, m) => new THREE.QuaternionKeyframeTrack(`${j.D.name}.quaternion`, times, q[m]))]);
  });
  // leaves the target in T-pose so the weapons can be placed
  pose('Blocking', 0.5); const guard = wq(bone(src.scene, 'hand.l')).invert();
  pose('T-Pose', 0); const guardToT = wq(bone(src.scene, 'hand.l')).multiply(guard); saved.forEach(([o, a, b]) => { o.quaternion.copy(a); o.position.copy(b); }); dst.updateMatrixWorld(true); apply();
  return { clips, guardToT, restore: () => saved.forEach(([o, a, b]) => { o.quaternion.copy(a); o.position.copy(b); }) };
}

// The models come with open hands: bend the fingers so they grip
export function closeHand(mesh, hand, end) {
  mesh.updateMatrixWorld(true); const g = mesh.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, idx = mesh.skeleton.bones.indexOf(hand), side = Math.sign(wp(hand).x);
  const bind = new THREE.Matrix4().copy(mesh.skeleton.boneInverses[idx]).invert(), o = new V().setFromMatrixPosition(bind), endI = mesh.skeleton.bones.indexOf(end), u = (endI >= 0 ? new V().setFromMatrixPosition(new THREE.Matrix4().copy(mesh.skeleton.boneInverses[endI]).invert()) : o.clone().add(end.position.clone().applyMatrix4(bind).sub(o))).sub(o).normalize();
  const n = new V(0, -1, 0).applyQuaternion(new Q().setFromUnitVectors(u, new V(side, 0, 0)).invert()).normalize(), v = new V(), pts = [];
  for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === idx || SI.getComponent(i, k) === endI) w += SW.getComponent(i, k); if (w > 0.6) { v.fromBufferAttribute(P, i).sub(o); pts.push([i, v.dot(u), v.dot(n)]); } }
  const L = pts.reduce((a, p) => Math.max(a, p[1]), 0), s0 = L * 0.5, r = (L - s0) / 3.6;
  for (const [i, s, d] of pts) { if (s <= s0) continue; const a = (s - s0) / r, R = r - d, ds = s0 + Math.sin(a) * R - s, dn = r - Math.cos(a) * R - d; v.fromBufferAttribute(P, i).addScaledVector(u, ds).addScaledVector(n, dn); P.setXYZ(i, v.x, v.y, v.z); }
  P.needsUpdate = true; g.computeVertexNormals(); return L;
}
