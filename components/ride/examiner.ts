import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** The ticket examiner. Hands and feet are placed where they should be; elbows and knees follow. */

const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0, Math.PI - 0.12));
const NONE = new THREE.Quaternion();

class Limb {
  upper = new THREE.Group();
  lower = new THREE.Group();
  private elbow = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private side = new THREE.Vector3();
  constructor(private root: THREE.Vector3, private a: number, private b: number, private pole: THREE.Vector3) {}
  /** The turn that makes the hand point up, whatever the forearm does. */
  raise(hand: THREE.Object3D, amount: number) {
    hand.quaternion.copy(this.lower.quaternion).invert().multiply(UP).slerp(NONE, 1 - amount);
  }
  /** Bends the limb so its end reaches the target. */
  reach(target: THREE.Vector3) {
    const { root, a, b, elbow, dir, side } = this;
    dir.subVectors(target, root);
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(a - b) + 0.01, a + b - 0.002);
    dir.normalize();
    side.copy(this.pole).addScaledVector(dir, -this.pole.dot(dir)).normalize();
    const along = (a * a - b * b + d * d) / (2 * d);
    elbow.copy(root).addScaledVector(dir, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
    this.upper.position.copy(root);
    this.upper.quaternion.setFromUnitVectors(DOWN, side.subVectors(elbow, root).normalize());
    this.lower.position.copy(elbow);
    this.lower.quaternion.setFromUnitVectors(DOWN, side.copy(root).addScaledVector(dir, d).sub(elbow).normalize());
  }
}

export type Pose = {
  time: number;
  /** distance walked, for the steps */
  walked: number;
  /** 0 standing, 1 walking */
  walking: number;
  /** holding out a hand for the ticket */
  asking: number;
  /** where the wrist should be, in the examiner's own space, and how much the arm is up */
  punch: THREE.Vector3;
  punching: number;
  /** jaws closed */
  bite: number;
  /** hands folded in front */
  resting: number;
  lookX: number;
  lookY: number;
};

export function createExaminer() {
  const g = new THREE.Group();
  const std = (color: string, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const coat = std("#1b1e29", 0.82);
  const coatEdge = std("#2a2e3c", 0.75);
  const trouser = std("#14161e", 0.85);
  const shirt = std("#f1efe8", 0.8);
  const skin = std("#a56a42", 0.55);
  const skinDeep = std("#8f5835", 0.6);
  const hair = std("#120e0c", 0.6);
  const maroon = std("#8a1540", 0.55);
  const gold = std("#e8b64c", 0.42, 0.7);
  const leather = std("#6b3f1f", 0.6);
  const shoe = std("#0c0c0f", 0.25);
  const chrome = std("#dfe3e7", 0.18, 0.95);
  const white = std("#f7f4ec", 0.4);
  const put = (p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    p.add(o);
    return o;
  };
  const round = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 4, r);
  const body = new THREE.Group();
  g.add(body);

  // the coat: a turned shape, flattened front to back
  const profile = [[0.05, 1.525], [0.085, 1.515], [0.15, 1.488], [0.2, 1.44], [0.214, 1.37], [0.21, 1.26], [0.194, 1.12], [0.188, 1.04], [0.2, 0.93], [0.216, 0.8], [0.222, 0.735], [0.2, 0.733]];
  const torso = put(body, new THREE.LatheGeometry(new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(44).reverse(), 40), coat);
  torso.scale.z = 0.62;
  const flat = (points: number[][], m: THREE.Material, z: number, tilt = 0) => {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const o = put(body, new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2 }), m, 0, 0, z);
    o.rotation.x = tilt;
    return o;
  };
  flat([[-0.062, 1.5], [0.062, 1.5], [0.05, 1.38], [0, 1.2], [-0.05, 1.38]], shirt, 0.127);
  flat([[-0.018, 1.485], [0.018, 1.485], [0.013, 1.455], [0.024, 1.27], [0, 1.225], [-0.024, 1.27], [-0.013, 1.455]], maroon, 0.134);
  for (const y of [1.42, 1.36, 1.3]) {
    const stripe = put(body, new THREE.BoxGeometry(0.03, 0.006, 0.003), gold, 0, y, 0.143);
    stripe.rotation.z = 0.6;
  }
  for (const s of [-1, 1]) {
    flat([[s * 0.06, 1.505], [s * 0.105, 1.47], [s * 0.096, 1.37], [s * 0.118, 1.36], [s * 0.004, 1.17], [s * 0.045, 1.38]], coatEdge, 0.131);
    flat([[s * 0.012, 1.52], [s * 0.07, 1.512], [s * 0.052, 1.462]], shirt, 0.136);
    // epaulettes with a gold thread
    put(body, round(0.1, 0.014, 0.06, 0.006), coatEdge, s * 0.165, 1.487, 0).rotation.z = -s * 0.42;
    put(body, new THREE.SphereGeometry(0.009, 12, 8), gold, s * 0.138, 1.508, 0.012);
  }
  for (const y of [1.13, 1.045, 0.96]) put(body, new THREE.SphereGeometry(0.0105, 14, 10), gold, 0.012, y, 0.124);
  put(body, round(0.07, 0.022, 0.006, 0.003), gold, 0.118, 1.325, 0.121).rotation.y = 0.35;
  put(body, round(0.085, 0.012, 0.008, 0.003), coatEdge, -0.118, 1.3, 0.121).rotation.y = -0.35;
  // the bag across the shoulder
  const belt = new THREE.CatmullRomCurve3([[-0.13, 1.5, 0.0], [-0.112, 1.46, 0.092], [0, 1.235, 0.143], [0.13, 1.03, 0.118], [0.224, 0.9, 0.04], [0.21, 0.9, -0.05], [0.05, 1.2, -0.14], [-0.1, 1.46, -0.09]].map(([x, y, z]) => new THREE.Vector3(x, y, z)), true);
  const strap = put(body, new THREE.TubeGeometry(belt, 60, 0.014, 6, true), leather);
  strap.scale.z = 1.02;
  put(body, round(0.085, 0.2, 0.25, 0.025), leather, 0.262, 0.82, 0.0);
  put(body, round(0.02, 0.12, 0.255, 0.008), std("#57310f", 0.55), 0.303, 0.862, 0);
  put(body, round(0.012, 0.03, 0.03, 0.004), gold, 0.316, 0.81, 0);

  // head
  const head = new THREE.Group();
  head.position.set(0, 1.555, 0.004);
  body.add(head);
  put(body, new THREE.CylinderGeometry(0.05, 0.058, 0.09, 24), skinDeep, 0, 1.53, 0);
  const face = put(head, new THREE.SphereGeometry(0.1, 36, 28), skin, 0, 0.115, 0);
  face.scale.set(0.93, 1.2, 1.02);
  const jaw = put(head, new THREE.SphereGeometry(0.078, 28, 20), skin, 0, 0.052, 0.016);
  jaw.scale.set(0.96, 0.82, 0.96);
  const back = put(head, new THREE.SphereGeometry(0.1, 28, 20), hair, 0, 0.122, -0.014);
  back.scale.set(0.965, 1.14, 0.98);
  for (const s of [-1, 1]) {
    const ear = put(head, new THREE.SphereGeometry(0.024, 14, 10), skinDeep, s * 0.095, 0.1, 0.002);
    ear.scale.set(0.45, 1.15, 0.8);
    put(head, new THREE.SphereGeometry(0.0165, 18, 14), white, s * 0.036, 0.127, 0.084);
    put(head, new THREE.SphereGeometry(0.0108, 14, 10), hair, s * 0.036, 0.125, 0.0925);
    const brow = put(head, new THREE.CapsuleGeometry(0.006, 0.03, 4, 8), hair, s * 0.037, 0.159, 0.094);
    brow.rotation.z = Math.PI / 2 - s * 0.14;
    const rim = put(head, new THREE.TorusGeometry(0.027, 0.0026, 8, 30), hair, s * 0.036, 0.126, 0.108);
    rim.scale.y = 0.88;
    const temple = put(head, new THREE.CylinderGeometry(0.002, 0.002, 0.1, 6), hair, s * 0.08, 0.13, 0.056);
    temple.rotation.set(Math.PI / 2, 0, s * 0.32);
    // the moustache, thick in the middle and turned up at the ends
    const m = put(head, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.063, 0.103), new THREE.Vector3(s * 0.032, 0.046, 0.106), new THREE.Vector3(s * 0.062, 0.073, 0.078)), 14, 0.011, 10), hair);
    m.scale.y = 1;
    put(head, new THREE.SphereGeometry(0.0105, 10, 8), hair, s * 0.061, 0.073, 0.078).scale.set(1, 0.8, 0.8);
  }
  put(head, new THREE.CylinderGeometry(0.0024, 0.0024, 0.02, 6), hair, 0, 0.13, 0.11).rotation.z = Math.PI / 2;
  put(head, new THREE.SphereGeometry(0.017, 16, 12), skin, 0, 0.09, 0.111).scale.set(0.85, 0.75, 0.95);
  put(head, new THREE.CapsuleGeometry(0.0085, 0.035, 6, 10), skin, 0, 0.115, 0.104).rotation.x = -0.22;
  const mouth = put(head, new THREE.CapsuleGeometry(0.004, 0.024, 4, 8), std("#6e2f25", 0.5), 0, 0.034, 0.09);
  mouth.rotation.z = Math.PI / 2;
  const lids = [-1, 1].map((s) => {
    const l = put(head, new THREE.SphereGeometry(0.0186, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), skin, s * 0.036, 0.127, 0.0835);
    return l;
  });
  // the cap
  put(head, new THREE.CylinderGeometry(0.107, 0.103, 0.045, 40), maroon, 0, 0.198, 0).scale.z = 1.06;
  const crown = put(head, new THREE.LatheGeometry([[0, 0.292], [0.09, 0.29], [0.134, 0.268], [0.138, 0.252], [0.108, 0.218]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 40), coat, 0, 0, 0.004);
  crown.rotation.x = -0.05;
  coat.side = THREE.DoubleSide;
  put(head, new THREE.TorusGeometry(0.106, 0.003, 8, 40), gold, 0, 0.219, 0).rotation.x = Math.PI / 2;
  const visor = put(head, new THREE.SphereGeometry(0.118, 28, 10, 0, Math.PI, Math.PI / 2 - 0.16, 0.2), shoe, 0, 0.176, 0.034);
  visor.scale.set(0.92, 0.7, 0.98);
  shoe.side = THREE.DoubleSide;
  visor.rotation.x = 0.16;
  put(head, new THREE.CylinderGeometry(0.02, 0.02, 0.006, 20), gold, 0, 0.243, 0.133).rotation.x = Math.PI / 2 - 0.12;

  // limbs
  const arms = [-1, 1].map((s) => new Limb(new THREE.Vector3(s * 0.19, 1.435, 0), 0.29, 0.27, new THREE.Vector3(s * 0.5, -0.75, -0.55)));
  const legs = [-1, 1].map((s) => new Limb(new THREE.Vector3(s * 0.088, 0.86, 0), 0.4, 0.4, new THREE.Vector3(s * 0.08, 0, 1)));
  const taper = (r0: number, r1: number, len: number, m: THREE.Material, p: THREE.Object3D) => {
    put(p, new THREE.CylinderGeometry(r0, r1, len, 20), m, 0, -len / 2, 0);
    put(p, new THREE.SphereGeometry(r0, 20, 14), m);
  };
  const jaws: THREE.Object3D[] = [];
  const hands: THREE.Object3D[] = [];
  arms.forEach((l, i) => {
    body.add(l.upper, l.lower);
    taper(0.062, 0.05, 0.29, coat, l.upper);
    taper(0.051, 0.043, 0.245, coat, l.lower);
    put(l.lower, new THREE.CylinderGeometry(0.036, 0.036, 0.03, 20), shirt, 0, -0.252, 0);
    put(l.lower, new THREE.TorusGeometry(0.044, 0.0035, 8, 24), gold, 0, -0.226, 0).rotation.x = Math.PI / 2;
    const hand = new THREE.Group();
    hand.position.y = -0.268;
    l.lower.add(hand);
    hands.push(hand);
    put(hand, round(0.068, 0.078, 0.03, 0.014), skin, 0, -0.045, 0);
    const holds = i === 1;
    for (let f = 0; f < 4; f++) {
      const finger = put(hand, new THREE.CapsuleGeometry(0.0088, 0.045, 4, 10), skin, -0.0255 + f * 0.017, holds ? -0.082 : -0.108, holds ? 0.024 : 0.004);
      finger.rotation.x = holds ? -1.25 : -0.16;
      if (holds) put(hand, new THREE.CapsuleGeometry(0.0086, 0.026, 4, 10), skin, -0.0255 + f * 0.017, -0.062, 0.046).rotation.x = -2.7;
    }
    const thumb = put(hand, new THREE.CapsuleGeometry(0.0105, 0.04, 4, 10), skin, (i ? -1 : 1) * 0.041, -0.05, 0.016);
    thumb.rotation.set(-0.5, 0, (i ? -1 : 1) * 0.6);
    if (holds) {
      // the punch: two handles and a head that closes
      const tool = new THREE.Group();
      tool.position.set(0, -0.066, 0.03);
      hand.add(tool);
      for (const s of [-1, 1]) {
        const jaw = new THREE.Group();
        tool.add(jaw);
        put(jaw, new THREE.CapsuleGeometry(0.0075, 0.11, 4, 10), chrome, s * 0.016, 0.0, 0);
        put(jaw, round(0.02, 0.05, 0.026, 0.006), chrome, s * 0.012, -0.082, 0);
        jaws.push(jaw);
      }
      put(tool, new THREE.CylinderGeometry(0.011, 0.011, 0.034, 16), gold, 0, -0.05, 0).rotation.x = Math.PI / 2;
    }
  });
  legs.forEach((l) => {
    body.add(l.upper, l.lower);
    taper(0.09, 0.066, 0.4, trouser, l.upper);
    taper(0.066, 0.056, 0.38, trouser, l.lower);
  });
  const shoes = [0, 1].map(() => {
    const s = new THREE.Group();
    put(s, round(0.095, 0.075, 0.25, 0.034), shoe, 0, 0.0, 0.05);
    body.add(s);
    return s;
  });

  const t = new THREE.Vector3();
  const rest = new THREE.Vector3();
  function pose(p: Pose) {
    const phase = p.walked * 5.4;
    const breath = Math.sin(p.time * 1.7) * 0.004;
    body.position.y = Math.abs(Math.cos(phase)) * 0.022 * p.walking - 0.012 * p.walking;
    body.rotation.z = Math.sin(phase) * 0.018 * p.walking;
    body.rotation.x = 0.035 * p.walking + 0.05 * p.punching;
    torso.scale.set(1 + breath, 1, 0.62 + breath);
    legs.forEach((l, i) => {
      const f = phase + i * Math.PI;
      const s = i ? 1 : -1;
      t.set(s * 0.09, 0.085 + Math.max(0, Math.cos(f)) * 0.085 * p.walking - body.position.y, Math.sin(f) * 0.25 * p.walking);
      l.reach(t);
      shoes[i].position.set(t.x, t.y - 0.045, t.z);
      shoes[i].rotation.x = (Math.sin(f) < 0 ? 0.5 : -0.25) * Math.abs(Math.sin(f)) * p.walking;
    });
    arms.forEach((l, i) => {
      const s = i ? 1 : -1;
      const f = phase + (i ? 0 : Math.PI);
      t.set(s * 0.285, 0.885 + breath, 0.035 + Math.sin(f) * 0.2 * p.walking);
      t.y += Math.max(0, Math.sin(f)) * 0.06 * p.walking;
      if (i === 0) t.lerp(rest.set(-0.23, 1.12 + Math.sin(p.time * 2.1) * 0.008, 0.4), p.asking);
      else {
        t.lerp(rest.set(0.2, 1.1, 0.27), Math.max(p.asking, p.punching));
        t.lerp(p.punch, p.punching);
      }
      t.lerp(rest.set(s * 0.045, 1.02 + breath, 0.2), p.resting);
      l.reach(t);
      if (i) l.raise(hands[1], p.punching * (1 - p.resting));
    });
    jaws.forEach((j, k) => (j.rotation.z = (k % 2 ? 1 : -1) * 0.16 * (1 - p.bite)));
    head.rotation.set(p.lookY + Math.sin(p.time * 0.8) * 0.018, p.lookX + Math.sin(p.time * 0.55) * 0.05, Math.sin(p.time * 0.4) * 0.015);
    const t0 = p.time % 3.9;
    const shut = t0 < 0.18 ? Math.sin((t0 / 0.18) * Math.PI) : 0;
    lids.forEach((l) => (l.rotation.x = 0.52 + shut * 1.05));
  }
  return { group: g, pose };
}
