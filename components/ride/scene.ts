import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createExaminer } from "./examiner";
import { glide, Spring, WindowBlur } from "./motion";
import * as T from "./textures";

export type Stop = { title: string; small: string; image: string; text: string };
export type Board = { title: string; text: string };
export type RideData = { stops: Stop[]; boards: Board[]; skills: string[] };

/** Chapters along the scroll: 0 platform, 1 about, 2-4 experience, 5 skills, then one per stop, open source, the alarm chain, contact. */
export const FIRST_STOP = 6;
const COACH = 15;
const SEAT = -52; // where the visitor sits by the window

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Which skill the passing train shows, as a number that rests on each one. */
export function skillAt(u: number, count: number) {
  const s = clamp((u - 5.1) / 0.78) * count - 0.5;
  const k = Math.floor(s + 0.5);
  return k - 0.5 + smooth(0.0, 0.5, s + 0.5 - k) * 0.5 + smooth(0.62, 1, s + 0.5 - k) * 0.5;
}

const GAP = 30; // metres between two stops
/** How far down the line the train is, in metres; it rests at each stop, and crosses a long tunnel before the last. */
function lineAt(stops: number) {
  const keys: number[][] = [];
  for (let k = 0; k <= stops; k++) keys.push([k - (k ? 0.02 : 0), k * GAP], [k + 0.68, k * GAP]);
  const end = stops * GAP;
  keys.push([stops + 1.05, end + 22], [stops + 1.72, end + 52], [stops + 2.04, end + 90]);
  return glide(keys);
}

/** When, where the camera is, and what it looks at. */
const CAMERA: [number, number[], number[]][] = [
  [0, [-4.7, 1.55, 9], [-3.7, 1.85, -10]],
  [0.3, [-4.65, 1.55, 7.6], [-3.6, 1.8, -10]],
  [0.6, [-4.75, 1.45, -6.4], [-1, 1.35, -7]],
  [0.78, [-3, 1.45, -7], [1, 1.35, -7]],
  [0.9, [-1.3, 1.5, -7], [1.3, 1.4, -8.4]],
  [1.02, [-0.2, 1.5, -5.6], [0.1, 1.42, -13]],
  [1.2, [0, 1.5, -4.4], [0, 1.4, -12]],
  [1.88, [0, 1.5, -4.6], [0, 1.4, -12]],
  [2.06, [0, 1.5, -14], [0, 1.45, -24]],
  [2.3, [-0.75, 1.5, -20.2], [1.5, 1.45, -23.2]],
  [2.76, [-0.75, 1.5, -20.9], [1.5, 1.45, -23.2]],
  [3.0, [0, 1.5, -29.4], [0, 1.45, -40]],
  [3.28, [0.75, 1.5, -35.2], [-1.5, 1.45, -38.2]],
  [3.76, [0.75, 1.5, -35.9], [-1.5, 1.45, -38.2]],
  [4.0, [0, 1.5, -44.4], [0, 1.45, -55]],
  [4.28, [0.7, 1.5, -48.6], [-1.5, 1.45, -51.8]],
  [4.76, [0.7, 1.5, -49.2], [-1.5, 1.45, -51.8]],
  [5.02, [-0.65, 1.42, SEAT], [1.45, 1.42, SEAT]],
  [99, [-0.65, 1.42, SEAT], [1.45, 1.42, SEAT]],
];
const cameraPath = glide(CAMERA.map(([u, p, l]) => [u, ...p, ...l]));

export function createRide(el: HTMLCanvasElement, data: RideData, onFrame: (u: number, time: number) => void) {
  const phone = window.innerWidth < 820 || matchMedia("(pointer: coarse)").matches;
  const lite = phone || (navigator.hardwareConcurrency || 8) <= 4;
  T.setDetail(phone ? 0.5 : 1);
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: lite, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 1.75));
  let gone = false;
  let portrait = false;
  let lift = 0; // how much higher the ticket is held on a phone, to stay above the words
  // reading each program back for errors would hold up the page
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#05070d");
  const camera = new THREE.PerspectiveCamera(45, 1, 0.08, 160);
  scene.add(camera);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.26;
  pmrem.dispose();
  const daylight = new THREE.HemisphereLight("#f1efff", "#4a403c", 0.85);
  scene.add(daylight);

  /* ---------- small helpers ---------- */
  const std = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const lit = (map: THREE.Texture | null, color = "#ffffff", transparent = false) =>
    new THREE.MeshBasicMaterial({ map, color, transparent });
  const glow = (color: string, k = 1.5) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
  const add = <M extends THREE.Object3D>(parent: THREE.Object3D, o: M, x = 0, y = 0, z = 0, ry = 0) => {
    o.position.set(x, y, z);
    o.rotation.y = ry;
    parent.add(o);
    return o;
  };
  const box = (p: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) =>
    add(p, new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z);
  const plane = <M extends THREE.Material>(p: THREE.Object3D, m: M, w: number, h: number, x: number, y: number, z: number, ry = 0) =>
    add(p, new THREE.Mesh(new THREE.PlaneGeometry(w, h), m), x, y, z, ry);
  const sign = (p: THREE.Object3D, lines: Parameters<typeof T.ledBoard>[0], height: number, x: number, y: number, z: number, ry = 0) => {
    const b = T.ledBoard(lines);
    const m = lit(b.tex);
    m.color.multiplyScalar(1.45);
    return plane(p, m, height * b.aspect, height, x, y, z, ry);
  };
  const part = (p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0) =>
    add(p, new THREE.Mesh(geo, m), x, y, z, ry);
  const LEFT = Math.PI / 2; // faces +x
  const RIGHT = -Math.PI / 2; // faces -x

  const steel = std("#b9bec4", 0.35, 0.75);
  const chrome = std("#e6e9ec", 0.18, 0.95);
  const dark = std("#15171c", 0.8);
  const floorMat = std("#3a3d43", 0.28, 0.25);
  const strip = glow("#fffaf0", 1.25);

  /* ---------- the train ---------- */
  const train = new THREE.Group();
  scene.add(train);

  type Hole = [center: number, width: number, bottom: number, top: number];
  const wallShape = (holes: Hole[], bottom: number, top: number) => {
    const s = new THREE.Shape();
    s.moveTo(-7, bottom).lineTo(7, bottom).lineTo(7, top).lineTo(-7, top).closePath();
    for (const [c, w, y0, y1] of holes) {
      const r = 0.12;
      const [a, b] = [c - w / 2, c + w / 2];
      const p = new THREE.Path();
      p.moveTo(a + r, y0).lineTo(b - r, y0).quadraticCurveTo(b, y0, b, y0 + r);
      p.lineTo(b, y1 - r).quadraticCurveTo(b, y1, b - r, y1).lineTo(a + r, y1);
      p.quadraticCurveTo(a, y1, a, y1 - r).lineTo(a, y0 + r).quadraticCurveTo(a, y0, a + r, y0);
      s.holes.push(p);
    }
    return s;
  };
  const DOOR: Hole = [0, 1.5, 0.02, 2.02];
  const SIDE: Hole[] = [[-3.9, 3.4, 1.06, 1.98], [3.9, 3.4, 1.06, 1.98]];
  const straps: { mesh: THREE.InstancedMesh; bands: THREE.InstancedMesh; spots: THREE.Vector3[]; group: THREE.Group }[] = [];
  const doorLeaves: THREE.Object3D[] = [];
  const doorGlow = new THREE.MeshBasicMaterial({ color: "#000" });
  const strapMat = std("#a9acae", 0.38, 0.35);

  const tickers: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  const shineMat = new THREE.MeshBasicMaterial({
    map: T.texture(128, 8, (c, w, h) => {
      for (const x of [0.28, 0.72]) {
        const r = c.createLinearGradient((x - 0.2) * w, 0, (x + 0.2) * w, 0);
        r.addColorStop(0, "rgba(255,246,226,0)");
        r.addColorStop(0.5, "rgba(255,246,226,1)");
        r.addColorStop(1, "rgba(255,246,226,0)");
        c.fillStyle = r;
        c.fillRect(0, 0, w, h);
      }
    }),
    transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false,
  });

  function coach(i: number, o: { wall: string; seat: string; left: Hole[]; right: Hole[]; seatsLeft: [number, number][]; seatsRight: [number, number][] }) {
    const g = add(train, new THREE.Group(), 0, 0, -COACH * i - 7);
    const wall = std(o.wall, 0.55);
    const paint = std(o.seat, 0.6);
    const outside = std("#c3c8cd", 0.5, 0.35);
    for (const [x, holes] of [[-1.38, o.left], [1.46, o.right]] as const) {
      add(g, new THREE.Mesh(new THREE.ExtrudeGeometry(wallShape(holes as Hole[], 0, 2.36), { depth: 0.08, bevelEnabled: false }), wall), x, 0, 0, RIGHT);
    }
    // outside skin on the platform side, with the maroon band and its gold thread
    const skin = new THREE.Mesh(new THREE.ShapeGeometry(wallShape(o.left, -0.75, 2.8)), outside);
    outside.side = THREE.DoubleSide;
    add(g, skin, -1.475, 0, 0, RIGHT);
    for (const [y, h, c] of [[0.62, 0.3, T.COLOR.silk], [0.8, 0.05, T.COLOR.zari], [2.32, 0.16, T.COLOR.peacock]] as const)
      for (const side of [-1, 1]) box(g, std(c, 0.45), 0.02, h, 6.2, -1.49, y, side * 3.9);

    // window frames
    const frame = std("#24262b", 0.5);
    for (const [x, holes] of [[-1.36, o.left], [1.36, o.right]] as const)
      for (const [c, w, y0, y1] of holes as Hole[]) {
        if (y0 < 0.5) continue;
        for (const y of [y0, y1]) box(g, frame, 0.07, 0.045, w + 0.05, x, y, c);
        for (const z of [c - w / 2, c + w / 2]) box(g, frame, 0.07, y1 - y0, 0.045, x, (y0 + y1) / 2, z);
      }

    box(g, floorMat, 2.9, 0.06, COACH, 0, -0.03, 0);
    box(g, std("#d9dcdf", 0.7), 2.9, 0.05, COACH, 0, 2.38, 0);
    for (const x of [-0.42, 0.42]) box(g, strip, 0.16, 0.03, 13.4, x, 2.34, 0);
    for (let k = 0; k < 14; k++) box(g, std("#aeb3b8", 0.7), 2.9, 0.02, 0.05, 0, 2.35, -6.5 + k);
    // lights stay in the scene for good: a change in their number rebuilds every material
    add(scene, new THREE.PointLight("#ffeccf", 1.7, 9, 1.4), 0, 1.75, g.position.z);

    // ends, with the way through to the next coach
    const end = new THREE.Shape();
    end.moveTo(-1.45, 0).lineTo(1.45, 0).lineTo(1.45, 2.36).lineTo(-1.45, 2.36).closePath();
    const way = new THREE.Path();
    way.moveTo(-0.62, 0.001).lineTo(0.62, 0.001).lineTo(0.62, 1.86).quadraticCurveTo(0.62, 1.98, 0.5, 1.98).lineTo(-0.5, 1.98).quadraticCurveTo(-0.62, 1.98, -0.62, 1.86).closePath();
    end.holes.push(way);
    const endGeo = new THREE.ShapeGeometry(end);
    wall.side = THREE.DoubleSide;
    for (const z of [6.98, -6.98]) add(g, new THREE.Mesh(endGeo, wall), 0, 0, z);
    for (let k = 0; k < 5; k++)
      for (const s of [-1, 1]) box(g, dark, 0.1 + (k % 2) * 0.05, 2.1, 0.18, s * 0.72, 1.02, -7.1 - k * 0.2);
    box(g, dark, 1.5, 0.1, 1.05, 0, 2.05, -7.5);

    // the lower half of each end is painted in the coach's own colour
    for (const z of [6.965, -6.965])
      for (const x of [-1, 1]) box(g, paint, 0.7, 0.98, 0.012, x * 1.0, 0.49, z);
    for (const x of [-1.365, 1.365]) box(g, paint, 0.012, 0.98, 13.9, x, 0.49, 0).visible = i > 0 || x > 0;
    // the lights shine back from the floor
    const shine = plane(g, shineMat, 1.9, 13.6, 0, 0.004, 0);
    shine.rotation.x = -Math.PI / 2;
    for (const x of [-1.33, 1.33]) {
      const t = plane(g, lit(null), 13.2, 0.17, x, 2.235, 0, x < 0 ? LEFT : RIGHT);
      tickers.push(t);
    }
    const bottle = add(g, new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.26, 6, 16), std("#c4221c", 0.3)), 0.88, 0.95, -6.86);
    box(bottle, dark, 0.05, 0.07, 0.05, 0, 0.22, 0);

    // seats
    const count = [...o.seatsLeft, ...o.seatsRight].reduce((n, [a, b]) => n + Math.floor((b - a) / 0.52), 0);
    const seatMat = std(o.seat, 0.42);
    const base = new THREE.InstancedMesh(new RoundedBoxGeometry(0.46, 0.09, 0.49, 3, 0.04), seatMat, count);
    const back = new THREE.InstancedMesh(new RoundedBoxGeometry(0.08, 0.52, 0.49, 3, 0.035), seatMat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    let n = 0;
    for (const [side, runs] of [[-1, o.seatsLeft], [1, o.seatsRight]] as const)
      for (const [a, b] of runs) {
        for (let z = a + 0.26; z < b - 0.2 && n < count; z += 0.52, n++) {
          base.setMatrixAt(n, m.makeTranslation(side * 1.1, 0.46, z));
          q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -side * 0.13);
          back.setMatrixAt(n, m.compose(new THREE.Vector3(side * 1.3, 0.75, z), q, new THREE.Vector3(1, 1, 1)));
        }
        box(g, dark, 0.3, 0.4, b - a, side * 1.2, 0.2, (a + b) / 2);
        for (const z of [a, b]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.3, 10), chrome);
          add(g, pole, side * 0.88, 1.18, z);
        }
      }
    base.count = back.count = n;
    g.add(base, back);

    // rails and hanging straps
    const spots: THREE.Vector3[] = [];
    for (const x of [-0.88, 0.88]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 13.6, 10), chrome);
      rail.rotation.x = Math.PI / 2;
      add(g, rail, x, 2.09, 0);
      rail.rotation.x = Math.PI / 2;
      for (let z = -6.2; z < 6.4; z += 0.9) {
        const poster = (i === 1 && x > 0) || (i > 1 && x < 0);
        if (!(poster && z > -3.8 && z < 2.6)) spots.push(new THREE.Vector3(x, 2.09, z));
      }
    }
    // a rounded triangle, as in the local trains
    const grip = new THREE.CatmullRomCurve3([[0, 0.086], [-0.034, 0.062], [-0.084, -0.042], [-0.066, -0.07], [0.066, -0.07], [0.084, -0.042], [0.034, 0.062]].map(([a, b]) => new THREE.Vector3(a, b, 0)), true, "centripetal");
    const ring = new THREE.TubeGeometry(grip, 44, 0.0105, 8, true);
    ring.rotateY(Math.PI / 2);
    ring.translate(0, -0.23, 0);
    const band = new THREE.BoxGeometry(0.008, 0.14, 0.03);
    band.translate(0, -0.07, 0);
    const mesh = new THREE.InstancedMesh(ring, strapMat, spots.length);
    const bands = new THREE.InstancedMesh(band, dark, spots.length);
    mesh.frustumCulled = bands.frustumCulled = false;
    g.add(mesh, bands);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bands.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    straps.push({ mesh, bands, spots, group: g });

    // doors
    for (const [x, holes] of [[-1.42, o.left], [1.42, o.right]] as const) {
      if (!(holes as Hole[]).some((h) => h[2] < 0.5)) continue;
      for (const s of [-1, 1]) {
        const leaf = add(g, new THREE.Group(), x, 1.02, s * 0.375);
        box(leaf, steel, 0.05, 2.0, 0.74, 0, 0, 0);
        box(leaf, std("#0c1016", 0.1, 0.4), 0.06, 0.86, 0.48, 0, 0.42, 0);
        if (i === 0 && x < 0) {
          doorLeaves.push(leaf);
          box(leaf, doorGlow, 0.056, 2.0, 0.022, 0, 0, -s * 0.362);
        }
        leaf.userData.side = s;
      }
    }
    return g;
  }

  const full: [number, number][] = [[-6.6, 6.6]];
  const split: [number, number][] = [[-6.6, -0.95], [0.95, 6.6]];
  const c0 = coach(0, { wall: "#e9e4d6", seat: "#0f7f86", left: [...SIDE, DOOR], right: SIDE, seatsLeft: split, seatsRight: full });
  const c1 = coach(1, { wall: "#e3e8dc", seat: "#2f7d4e", left: SIDE, right: [[4.6, 2.4, 1.06, 1.98]], seatsLeft: full, seatsRight: full });
  const c2 = coach(2, { wall: "#f0e2cf", seat: "#c2622a", left: [[4.6, 2.4, 1.06, 1.98]], right: SIDE, seatsLeft: full, seatsRight: full });
  const c3 = coach(3, {
    wall: "#e4e0e6", seat: "#7a1238", left: [[4.9, 2.2, 1.06, 1.98]],
    right: [[0, 3.02, 1.05, 2.15], [-4.6, 3, 1.06, 1.98], [4.6, 3, 1.06, 1.98]], seatsLeft: full, seatsRight: full,
  });

  sign(c0, [{ text: "NEXT  TRICHY" }], 0.25, 0, 2.17, -6.93);
  sign(c1, [{ text: "JUDAH CODE" }], 0.25, 0, 2.17, -6.93);
  sign(c2, [{ text: "FREELANCE" }], 0.25, 0, 2.17, -6.93);
  sign(c3, [{ text: "CHENNAI" }], 0.25, 0, 2.17, -6.93);
  sign(c0, [{ text: "ROSHAN EXPRESS" }], 0.34, -1.51, 2.56, 0, RIGHT);

  box(c0, new THREE.MeshBasicMaterial({ color: T.COLOR.zari }), 0.09, 0.012, 1.48, -1.4, 0.005, 0);

  // the running text over the windows
  const notices = [
    "WELCOME ABOARD",
    "TICKET PLEASE",
    "THANK YOU",
    "JUDAH CODE   AUG - OCT 2025",
    "FREELANCE   MAY - SEP 2026",
    "MODOFX   NOV 2026 - PRESENT",
    ...data.stops.map((s) => `NEXT STATION  ${s.title.toUpperCase()}`),
    "NEXT STATION  OPEN SOURCE",
    "PULL THE CHAIN TO STOP THE TRAIN",
    "YOUR STATION",
  ].map((text) => {
    const n = T.ticker(text);
    n.tex.repeat.x = 13.2 / (0.17 * n.aspect);
    const m = lit(n.tex);
    m.color.multiplyScalar(1.3);
    return { ...n, m };
  });
  tickers.forEach((t) => (t.material = notices[0].m));
  const noticeAt = (u: number) => {
    if (u < 1.24) return 0;
    if (u < 1.7) return 1;
    if (u < 2) return 2;
    if (u < 5) return Math.floor(u) + 1;
    const k = u < FIRST_STOP ? 0 : Math.floor(u - FIRST_STOP + 0.32);
    return 6 + Math.min(k, data.stops.length + 2);
  };

  // posters, one per job
  const poster = (g: THREE.Group, side: 1 | -1, w: number, z: number, bg: string, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) => {
    const tex = T.texture(Math.round(1000 * w), 1150, (c, W, H) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, W, H);
      draw(c, W, H);
    });
    box(g, chrome, 0.03, 1.21, w + 0.06, side * 1.365, 1.52, z);
    plane(g, lit(tex), w, 1.15, side * 1.345, 1.52, z, side === 1 ? RIGHT : LEFT);
  };
  poster(c1, 1, 4.3, -1.4, "#f4efd9", (c, W, H) => {
    c.fillStyle = "#1e5c39";
    c.font = T.font(800, 150);
    c.textBaseline = "alphabetic";
    c.fillText("Data in.", 110, 230);
    c.fillText("Answers out.", 110, 390);
    c.font = T.font(600, 62);
    c.fillText("PyTorch    RAG    Power BI", 110, 1040);
    const layers = [4, 6, 6, 3];
    const at = (l: number, k: number) => [1960 + l * 620, H / 2 + (k - (layers[l] - 1) / 2) * 165] as const;
    c.lineWidth = 5;
    for (let l = 0; l < 3; l++)
      for (let a = 0; a < layers[l]; a++)
        for (let b = 0; b < layers[l + 1]; b++) {
          c.strokeStyle = (a * 7 + b * 3 + l) % 5 ? "rgba(30,92,57,.28)" : "#e08a1e";
          c.beginPath();
          c.moveTo(...at(l, a));
          c.lineTo(...at(l + 1, b));
          c.stroke();
        }
    layers.forEach((n, l) => {
      for (let k = 0; k < n; k++) {
        c.fillStyle = l === 3 ? "#e08a1e" : "#1e5c39";
        c.beginPath();
        c.arc(...at(l, k), 50, 0, 7);
        c.fill();
      }
    });
    for (const [k, v] of [0.35, 0.6, 0.48, 0.82].entries()) {
      c.fillStyle = "#2f7d4e";
      c.fillRect(120 + k * 210, 900 - v * 400, 150, v * 400);
    }
    void W;
  });

  poster(c0, 1, 2.7, 0, T.COLOR.silk, (c, W, H) => {
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = T.COLOR.zari;
    for (const y of [70, H - 70]) c.fillRect(70, y - 7, W - 140, 14);
    T.fitText(c, "Welcome", 800, 440, W - 420);
    c.fillText("Welcome", W / 2, 440);
    c.fillStyle = T.COLOR.jasmine;
    c.font = T.font(700, 150);
    c.fillText("aboard the Roshan Express", W / 2, 800);
  });

  const loader = new THREE.ImageLoader();
  const pictures = new Map<string, Promise<HTMLImageElement | null>>();
  const picture = (src: string) => {
    if (!pictures.has(src)) pictures.set(src, loader.loadAsync(src).catch(() => null));
    return pictures.get(src)!;
  };
  const screens = async (g: THREE.Group, side: 1 | -1, z0: number, items: { src?: string; title: string; sub: string; hue: string }[]) => {
    for (const [k, it] of items.entries()) {
      const img = it.src ? await picture(it.src) : null;
      if (gone) return;
      poster(g, side, 1.55, z0 + (side === 1 ? 1 : -1) * k * 1.72, it.hue, (c, W) => {
        if (img) c.drawImage(img, 0, 260, W, (W * 10) / 16);
        c.fillStyle = T.COLOR.jasmine;
        c.textBaseline = "alphabetic";
        if (!img) {
          c.font = T.font(800, 210);
          T.wrap(c, it.title, 90, 420, W - 160, 210);
        } else {
          T.fitText(c, it.title, 800, 124, W - 140);
          c.fillText(it.title, 70, 136);
        }
        c.font = T.font(500, 58);
        c.fillText(it.sub, img ? 70 : 90, img ? 214 : 700);
      });
    }
  };

  const examiner = createExaminer();
  const man = examiner.group;
  train.add(man);

  // the season ticket, held up to the visitor
  const ticketCanvas = T.canvas(1080, 580, (c, w, h) => T.drawTicket(c, w, h, 0));
  const ticketTex = new THREE.CanvasTexture(ticketCanvas);
  ticketTex.colorSpace = THREE.SRGBColorSpace;
  ticketTex.anisotropy = 8;
  const ticket = new THREE.Mesh(new THREE.PlaneGeometry(0.93, 0.5), new THREE.MeshBasicMaterial({ map: ticketTex, transparent: true, alphaTest: 0.4 }));
  camera.add(ticket);
  let punched = 0;
  const holes = Array.from({ length: 5 }, (_, i) => new THREE.Vector3(((44 + 198.4 * (i + 0.5)) / 1080 - 0.5) * 0.93, (0.5 - 522 / 580) * 0.5, 0.01));
  // the little discs the punch leaves
  const chads = holes.map(() => {
    const c = new THREE.Mesh(new THREE.CircleGeometry(0.017, 16), new THREE.MeshBasicMaterial({ color: T.COLOR.jasmine, side: THREE.DoubleSide }));
    c.visible = false;
    camera.add(c);
    return { mesh: c, age: 9 };
  });

  // the alarm chain hangs from the ceiling at the edge of the view all the way, until it is needed
  const alarm = new THREE.Group();
  camera.add(alarm);
  const LINKS = 17;
  const linkGeo = new THREE.TorusGeometry(0.0125, 0.0036, 8, 18);
  linkGeo.scale(1, 1.55, 1);
  const links = Array.from({ length: LINKS }, (_, i) => part(alarm, linkGeo, chrome, 0, 0, 0, i % 2 ? Math.PI / 2 : 0));
  const tag = new THREE.Group();
  alarm.add(tag);
  part(tag, new RoundedBoxGeometry(0.17, 0.056, 0.024, 4, 0.012), std("#cf2a2a", 0.35), 0, -0.028, 0);
  plane(tag, lit(T.chainTag()), 0.15, 0.047, 0, -0.028, 0.0125);
  const swing = new Spring(0, 26, 1.1);
  const tug = new Spring(0, 160, 9);

  /* ---------- the platform ---------- */
  const platform = new THREE.Group();
  scene.add(platform);
  const tiles = T.texture(512, 512, (g, w, h) => {
    g.fillStyle = "#20232b";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#0e1016";
    g.lineWidth = 4;
    g.strokeRect(0, 0, w, h);
    g.fillStyle = "#262a33";
    g.fillRect(6, 6, w - 12, h - 12);
  });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
  tiles.repeat.set(9, 60);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(11, 78), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.25, metalness: 0.2, transparent: !lite, opacity: lite ? 1 : 0.62 }));
  ground.rotation.x = -Math.PI / 2;
  add(platform, ground, -7.4, 0.001, -25);
  ground.rotation.x = -Math.PI / 2;
  let mirror: Reflector | null = null;
  if (!lite) {
    mirror = new Reflector(new THREE.PlaneGeometry(11, 78), { textureWidth: 640, textureHeight: 400, color: 0x8a8f9a, multisample: 0 });
    mirror.position.set(-7.4, -0.004, -25);
    mirror.rotation.x = -Math.PI / 2;
    platform.add(mirror);
  }
  const tactile = T.texture(128, 128, (g, w, h) => {
    g.fillStyle = "#d59a1c";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#f0bb3f";
    for (let i = 0; i < 16; i++) {
      g.beginPath();
      g.arc(16 + (i % 4) * 32, 16 + Math.floor(i / 4) * 32, 9, 0, 7);
      g.fill();
    }
  });
  tactile.wrapS = tactile.wrapT = THREE.RepeatWrapping;
  tactile.repeat.set(1, 130);
  const tactileStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 78), new THREE.MeshStandardMaterial({ map: tactile, roughness: 0.6 }));
  add(platform, tactileStrip, -2.75, 0.008, -25);
  tactileStrip.rotation.x = -Math.PI / 2;
  box(platform, std("#dfe3e6", 0.6), 0.12, 0.02, 78, -1.98, 0.004, -25);
  box(platform, std("#12141b", 0.9), 14, 0.1, 78, -8, 4.1, -25);
  box(platform, std("#1b1e27", 0.9), 0.2, 4.2, 78, -12.5, 2, -25);
  const tubes = Array.from({ length: 13 }, () => glow("#000"));
  for (let k = 0; k < 13; k++) {
    box(platform, tubes[k], 0.14, 0.05, 3.4, -5.9, 3.95, 8 - k * 5);
    box(platform, tubes[k], 0.14, 0.05, 3.4, -3.1, 3.95, 8 - k * 5);
    box(platform, std("#262a35", 0.8), 14, 0.22, 0.16, -8, 3.95, 5.6 - k * 5);
  }
  const shopLight = add(scene, new THREE.PointLight("#ffd9a0", 0, 12, 1.5), -5.4, 2.4, 1);
  const headlight = add(scene, new THREE.PointLight("#fff0d2", 0, 30, 1.3), -4, 3.2, -9);
  /** Everything on the platform that lights up, with the second it does so. */
  const switches: { m: THREE.MeshBasicMaterial; at: number; full: THREE.Color }[] = [];
  const later = (m: THREE.MeshBasicMaterial, at: number) => switches.push({ m, at, full: m.color.clone() });
  tubes.forEach((m, k) => switches.push({ m, at: 2.35 + k * 0.05, full: new THREE.Color("#fffaf0").multiplyScalar(1.35) }));
  const nameBoard = sign(platform, [{ text: "SAMUEL ROSHAN", rows: 26 }, { text: "AI ENGINEER, CHENNAI", color: "#c4d0ea", rows: 20 }], 1.62, -4.45, 2.92, -1.2);
  later(nameBoard.material, 2.75);
  for (const x of [-6.2, -2.8]) box(platform, dark, 0.04, 0.5, 0.04, x, 3.85, -1.2);

  let shop = 0;
  const stall = (z: number, color: string, name: string, goods: (g: CanvasRenderingContext2D, w: number, h: number) => void, menu: string[]) => {
    const front = T.texture(900, 800, (g, w, h) => {
      g.fillStyle = "#ffdf9e";
      g.fillRect(0, 0, w, h);
      goods(g, w, h);
      g.fillStyle = color;
      g.fillRect(0, h - 210, w, 210);
      g.fillRect(0, 0, w, 130);
      g.fillStyle = T.COLOR.jasmine;
      g.textAlign = "center";
      g.textBaseline = "middle";
      T.fitText(g, name, 800, 96, w - 60);
      g.fillText(name, w / 2, 70);
    });
    const side = std(color, 0.7);
    const wall = T.texture(512, 752, (g, w, h) => {
      g.fillStyle = color;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = T.COLOR.zari;
      g.lineWidth = 8;
      g.strokeRect(34, 34, w - 68, h - 68);
      g.fillStyle = T.COLOR.jasmine;
      g.textAlign = "center";
      g.textBaseline = "middle";
      menu.forEach((m, k) => {
        T.fitText(g, m, 700, 100, w - 130);
        g.fillText(m, w / 2, 125 + k * 122);
      });
      g.fillStyle = "rgba(5,7,13,.3)";
      g.fillRect(0, 0, w, h);
    });
    const top = std("#20242c", 0.9);
    const [shelves, menuWall] = [lit(front), lit(wall)];
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.5, 2.9), [shelves, side, top, top, menuWall, side]);
    const at = 3.0 + shop++ * 0.24;
    later(shelves, at);
    later(menuWall, at);
    add(platform, b, -8.1, 1.25, z);
    const s = T.texture(420, 340, (g, w, h) => {
      g.fillStyle = color;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = T.COLOR.zari;
      g.lineWidth = 12;
      g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = T.COLOR.jasmine;
      g.textAlign = "center";
      g.textBaseline = "middle";
      T.fitText(g, name, 800, 150, w - 80);
      g.fillText(name, w / 2, h / 2 + 8);
    });
    later(plane(platform, lit(s), 1.0, 0.81, -6.85, 2.62, z + 1.4).material, at - 0.12);
  };
  const shelf = (hues: string[], r: number) => (g: CanvasRenderingContext2D, w: number, h: number) => {
    for (let y = 0; y < 4; y++) {
      g.fillStyle = "#6d4222";
      g.fillRect(0, 250 + y * 112, w, 10);
      for (let x = 0; x < 15; x++) {
        g.fillStyle = hues[(x * 3 + y * 5) % hues.length];
        g.beginPath();
        g.roundRect(18 + x * 58, 172 + y * 112, 44, 78, r);
        g.fill();
      }
    }
    void h;
  };
  stall(1.5, "#a3221c", "TEA", shelf(["#c3342b", "#e8b64c", "#f7f1df", "#8a4a20"], 8), ["Tea", "Coffee", "Vada", "Bajji"]);
  stall(-5, "#1d6b45", "FLOWERS", shelf(["#ffffff", "#ffb02e", "#e2467a", "#fff3b0"], 22), ["Jasmine", "Rose", "Marigold"]);
  stall(-11.5, "#234b9b", "BOOKS", shelf(["#0f8f95", "#7a1238", "#e8b64c", "#31558f", "#2f7d4e"], 2), ["Stories", "Poetry", "Science"]);
  stall(-18, "#8b4a12", "TIFFIN", shelf(["#fffdf5", "#e6d3a8", "#c9771b"], 20), ["Idli", "Dosa", "Pongal"]);
  const totem = T.texture(420, 900, (g, w, h) => {
    g.fillStyle = "#f6efdc";
    g.fillRect(0, 0, w, h);
    g.fillStyle = T.COLOR.silk;
    g.fillRect(0, 0, w, 150);
    g.fillStyle = T.COLOR.jasmine;
    g.font = T.font(800, 48);
    g.textBaseline = "middle";
    g.fillText("ROSHAN", 40, 52);
    g.fillText("EXPRESS", 40, 106);
    g.strokeStyle = T.COLOR.peacock;
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(64, 230);
    g.lineTo(64, 800);
    g.stroke();
    ["About", "Experience", "Skills", "Projects", "Contact"].forEach((s, i) => {
      const y = 230 + i * 142;
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(64, y, 20, 0, 7);
      g.fill();
      g.lineWidth = 9;
      g.stroke();
      g.fillStyle = "#1d1a16";
      g.font = T.font(600, 50);
      g.fillText(s, 112, y);
    });
  });
  box(platform, dark, 0.98, 2.1, 0.12, -5.95, 1.05, -3.6);
  later(plane(platform, lit(totem), 0.93, 2.0, -5.95, 1.05, -3.53).material, 3.2);
  plane(platform, lit(T.stationBoard("CHENNAI", "Tamil Nadu")), 2.0, 1.0, -5.4, 2.0, -24);

  const flareTex = T.texture(256, 256, (g) => {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, "rgba(255,250,235,1)");
    r.addColorStop(0.12, "rgba(255,236,200,.75)");
    r.addColorStop(1, "rgba(255,220,160,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
  });
  // the rest of the train, seen only from outside: it arrives, goes by and slows down
  const sides = ["ROSHAN EXPRESS", "CHENNAI"].map((name) => lit(T.coachSide(name)));
  const shell = add(train, new THREE.Group(), 0, 0, 0);
  for (let k = 0; k < 5; k++) plane(shell, sides[k % 2], 15, 3.55, -1.478, 1.025, 8 + k * 15, RIGHT);
  const front = add(train, new THREE.Group(), 0, 0, 0);
  const faceMat = lit(T.trainFront(), "#8d8d8d", true);
  plane(front, faceMat, 2.98, 3.55, 0.01, 1.025, 0);
  const lamp = (x: number, y: number, size: number) => {
    const l = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    l.scale.setScalar(size);
    return add(front, l, x, y, 0.2);
  };

  // when it goes by too fast to see, its bands are smeared into light
  const streaks = [11, 97].map((seed, k) => {
    const t = T.rushing(seed);
    t.repeat.set(1.3, 1);
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: k ? THREE.AdditiveBlending : THREE.NormalBlending });
    if (!k) m.color.multiplyScalar(1.15);
    plane(platform, m, 100, 3.1, -1.5 - k * 0.03, 1.2, -30, RIGHT);
    return m;
  });
  const flares = [lamp(0, 2.62, 3.2), lamp(-1.02, 0.02, 0.9), lamp(1.02, 0.02, 0.9)];
  const rays = new THREE.Sprite(new THREE.SpriteMaterial({
    map: T.texture(512, 512, (g) => {
      g.translate(256, 256);
      for (let i = 0; i < 46; i++) {
        const len = 90 + ((i * 97) % 160);
        const grd = g.createLinearGradient(0, 0, len, 0);
        grd.addColorStop(0, "rgba(255,240,212,.34)");
        grd.addColorStop(1, "rgba(255,240,212,0)");
        g.fillStyle = grd;
        g.rotate(Math.PI * 2 * 0.381966);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(len, -3 - (i % 4) * 2);
        g.lineTo(len, 3 + (i % 3) * 2);
        g.fill();
      }
    }),
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  add(front, rays, 0, 2.62, 0.25);

  /* ---------- outside the windows ---------- */
  const city = [T.cityStrip(3), T.cityStrip(19)];
  const cityMats = city.map((t, k) => {
    t.repeat.set(3, 1);
    const m = lit(t, "#ffffff", true);
    plane(scene, m, 130, 11, k ? 9 : -9, 3.2, -30, k ? RIGHT : LEFT);
    return m;
  });

  const passing = new THREE.Group();
  scene.add(passing);
  data.skills.forEach((s, k) => plane(passing, lit(T.passingCar(s, k + 1)), 4.5, 2.25, 2.75, 1.56, SEAT - k * 4.7, RIGHT));
  box(passing, dark, 0.05, 2.0, data.skills.length * 4.7, 2.8, 1.5, SEAT - ((data.skills.length - 1) * 4.7) / 2);

  const outdoors = new THREE.Group();
  scene.add(outdoors);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() } },
    vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: "varying vec2 v; uniform vec3 a,b; void main(){ gl_FragColor=vec4(mix(b,a,smoothstep(.28,.85,v.y)),1.); \n#include <colorspace_fragment>\n }",
    depthWrite: false,
  });
  plane(outdoors, skyMat, 170, 40, 60, 6, SEAT, RIGHT);
  const groundMat = new THREE.MeshBasicMaterial();
  const land = new THREE.Mesh(new THREE.PlaneGeometry(56, 170), groundMat);
  add(outdoors, land, 32, -0.92, SEAT);
  land.rotation.x = -Math.PI / 2;
  const line = new THREE.Group();
  outdoors.add(line);
  const total = data.stops.length + 2;
  const along = (k: number) => (k < total - 1 ? k * GAP : (total - 2) * GAP + 90);
  const reach = along(total - 1) + 34;
  const postMat = new THREE.MeshBasicMaterial({ color: "#1b1e26" });
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 4.6, 0.09), postMat, Math.ceil(reach / 10));
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.07, 1.5), strip, posts.count);
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.9, 0.03), postMat, Math.ceil(reach * 2));
  const mm = new THREE.Matrix4();
  for (let i = 0; i < posts.count; i++) {
    const z = SEAT + 18 - i * 10;
    posts.setMatrixAt(i, mm.makeTranslation(6.4, 1.3, z - 3));
    lamps.setMatrixAt(i, mm.makeTranslation(6.35, 3.6, z - 3));
  }
  for (let i = 0; i < rails.count; i++) rails.setMatrixAt(i, mm.makeTranslation(7, 0.1, SEAT + 15 - i * 0.5));
  posts.frustumCulled = lamps.frustumCulled = rails.frustumCulled = false;
  line.add(posts, lamps, rails);
  box(line, postMat, 0.05, 0.06, reach, 7, 0.56, SEAT + 15 - reach / 2);
  box(line, new THREE.MeshBasicMaterial({ color: "#6d7076" }), 3.4, 0.6, reach + 40, 5.2, -0.6, SEAT + 15 - reach / 2);
  box(line, new THREE.MeshBasicMaterial({ color: "#e0a92c" }), 0.3, 0.02, reach + 40, 3.8, -0.29, SEAT + 15 - reach / 2);

  // between two stops the train goes through a tunnel
  const bore = lit(T.texture(512, 256, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h);
    r.addColorStop(0, "#17181d");
    r.addColorStop(0.5, "#34343a");
    r.addColorStop(1, "#191a1f");
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(0,0,0,.35)";
    for (let x = 0; x < w; x += 128) g.fillRect(x, 0, 5, h);
    g.fillRect(0, 150, w, 4);
    g.fillRect(0, 170, w, 3);
  }));
  bore.map!.wrapS = THREE.RepeatWrapping;
  bore.map!.repeat.x = 4;
  for (let k = 0; k < total - 1; k++) {
    const last = k === total - 2;
    const from = along(k) + 8.5;
    const to = along(k + 1) - (last ? 13 : 8.5);
    box(line, bore, 0.1, 7, to - from, 3.25, 1.4, SEAT - (from + to) / 2);
    if (!last) box(line, strip, 0.05, 0.1, 1.4, 3.15, 2.1, SEAT - (from + to) / 2);
  }
  const tunnelLamps = [0, 1, 2].map(() => box(outdoors, strip, 0.05, 0.11, 1.5, 3.12, 2.02, SEAT));

  const tube = glow("#fff4d8", 1.5);
  const life = new Map<T.Floater, THREE.MeshBasicMaterial>();
  const alive: { mesh: THREE.Mesh; kind: T.Floater; seed: number; stop: number }[] = [];
  const liven = (g: THREE.Object3D, stop: number, kinds: T.Floater[]) => {
    for (let i = 0; i < 13; i++) {
      const kind = kinds[i % kinds.length];
      if (!life.has(kind)) {
        const m = lit(T.floater(kind), "#ffffff", true);
        m.side = THREE.DoubleSide;
        m.depthWrite = false;
        if (kind === "bubble") m.color.multiplyScalar(1.5);
        if (kind === "spark" || kind === "car") {
          m.blending = THREE.AdditiveBlending;
          m.color.multiplyScalar(1.6);
        }
        life.set(kind, m);
      }
      const size = { bubble: 0.72, mail: 0.46, paper: 0.58, kite: 0.95, bird: 0.42, spark: 0.3, car: 0.55 }[kind];
      alive.push({ mesh: plane(g, life.get(kind)!, size, size, 8, 2, 0, RIGHT), kind, seed: (i * 0.618034 + stop * 0.27) % 1, stop });
    }
  };
  const fract = (x: number) => x - Math.floor(x);
  function moveLife(time: number, near: number) {
    for (const { mesh, kind, seed, stop } of alive) {
      if (Math.abs(stop - near) > 0.9) continue;
      const wide = seed * 7.3;
      const p = mesh.position;
      if (kind === "bubble" || kind === "mail" || kind === "paper" || kind === "spark") {
        const f = fract(seed + time * (kind === "spark" ? 0.16 : 0.055));
        p.set(7.5 + fract(wide) * 5, 0.6 + f * 4.6, (fract(wide * 3.7) - 0.5) * 13 + Math.sin(time * 0.5 + seed * 20) * 0.4);
        mesh.scale.setScalar(Math.min(1, f * 8, (1 - f) * 5));
        mesh.rotation.x = Math.sin(time * 0.7 + seed * 30) * (kind === "bubble" ? 0.12 : 0.55);
        mesh.rotation.y = RIGHT + (kind === "paper" || kind === "mail" ? Math.sin(time * 0.9 + seed * 12) * 0.9 : 0);
      } else if (kind === "car") {
        const dir = seed > 0.5 ? 1 : -1;
        p.set(14.6, 0.98 + (dir > 0 ? 0.1 : 0), dir * (fract(seed * 5 + time * 0.035) * 32 - 16));
        mesh.scale.set(dir, 1, 1);
      } else if (kind === "kite") {
        p.set(10 + fract(wide) * 2, 2.9 + fract(wide * 2.3) * 1.8 + Math.sin(time * 0.6 + seed * 9) * 0.22, (fract(wide * 3.7) - 0.5) * 13 + Math.sin(time * 0.43 + seed * 17) * 0.6);
        mesh.rotation.x = Math.sin(time * 1.1 + seed * 14) * 0.25;
      } else {
        p.set(9 + fract(wide) * 3, 3 + fract(wide * 2.3) * 1.6 + Math.sin(time + seed * 9) * 0.12, fract(seed + time * 0.022) * 18 - 9);
        mesh.scale.y = 0.65 + Math.sin(time * 7 + seed * 40) * 0.55;
      }
    }
  }

  // "your project" is drawn on the beach while you look: a page and a phone, line by line
  const plan: [number[], number[]][] = [];
  const outline = (z0: number, y0: number, z1: number, y1: number, x = 0) => {
    const c = [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]];
    c.forEach((q, i) => plan.push([q, c[(i + 1) % 4]]));
  };
  outline(-1.7, 0.7, 1.7, 2.95);
  outline(-1.7, 0.7, 1.7, 2.95, 0.7);
  for (const [z, y] of [[-1.7, 0.7], [1.7, 0.7], [-1.7, 2.95], [1.7, 2.95]]) plan.push([[0, y, z], [0.7, y, z]]);
  plan.push([[0, 2.65, -1.7], [0, 2.65, 1.7]], [[0, 0.7, -0.95], [0, 2.65, -0.95]]);
  for (let i = 0; i < 4; i++) plan.push([[0, 2.35 - i * 0.28, -1.55], [0, 2.35 - i * 0.28, -1.1]]);
  for (let i = 0; i < 3; i++) outline(-0.75 + i * 0.8, 1.85, -0.09 + i * 0.8, 2.42);
  for (let i = 0; i < 7; i++) plan.push([[0, 0.9, -0.65 + i * 0.3], [0, 1.1 + [0.12, 0.25, 0.2, 0.4, 0.34, 0.52, 0.6][i], -0.65 + i * 0.3]]);
  outline(1.35, 0.55, 2.2, 2.05, -0.5);
  plan.push([[-0.5, 1.88, 1.35], [-0.5, 1.88, 2.2]], [[-0.5, 0.8, 1.5], [-0.5, 0.8, 2.05]]);
  for (const z of [-1.4, 1.4]) plan.push([[0.35, 0.7, z], [0.35, -0.6, z]]);
  const ink = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: "#0c5f86" }), plan.length);
  ink.frustumCulled = false;
  let drawn = 0;
  const [from, to, mid] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  function drawPlan() {
    plan.forEach(([a, b], i) => {
      const f = smooth(0, 0.4, drawn - i * 0.045);
      from.fromArray(a);
      to.fromArray(b).lerp(from, 1 - f);
      mid.addVectors(from, to).multiplyScalar(0.5);
      to.sub(from);
      const w = f > 0 ? 0.022 : 0;
      ink.setMatrixAt(i, mm.compose(mid, quatId, v3b.set(Math.abs(to.x) + w, Math.abs(to.y) + w, Math.abs(to.z) + w)));
    });
    ink.instanceMatrix.needsUpdate = true;
  }
  const quatId = new THREE.Quaternion();
  const v3b = new THREE.Vector3();

  const holders: THREE.Group[] = [];
  const wide: THREE.Object3D[][] = [];
  const standing = (g: THREE.Object3D, map: THREE.Texture, w: number, h: number, y: number, z: number, x = 4.6) => {
    const o = add(g, new THREE.Group(), x, y, z);
    box(o, tube, 0.05, 0.045, w * 0.9, -0.12, h / 2 + 0.13, 0);
    box(o, postMat, 0.08, h + 0.12, w + 0.12, 0.06, 0, 0);
    for (const s of [-1, 1]) box(o, postMat, 0.09, 3, 0.09, 0.1, -h / 2 - 1.45, s * w * 0.36);
    plane(o, lit(map), w, h, 0, 0, 0, RIGHT);
    return o;
  };
  const stopScenes = T.STOPS;
  for (let k = 0; k < total; k++) {
    const g = add(line, new THREE.Group(), 0, 0, SEAT - along(k));
    holders.push(g);
    liven(g, k, T.LIFE[Math.min(k, T.LIFE.length - 1)]);
    const theme = stopScenes[Math.min(k, stopScenes.length - 1)];
    // the landmark rises over the name board, so it sits left of the middle
    const view = T.landmark(theme.scene);
    view.wrapS = THREE.RepeatWrapping;
    view.repeat.x = 1.6;
    view.offset.x = -0.3;
    plane(g, lit(view, "#ffffff", true), 36.8, 7.86, 15 + (k % 2) * 0.5, 3.3, k < data.stops.length ? -5.4 : 0, RIGHT);
    if (k < data.stops.length) {
      const s = data.stops[k];
      const b = standing(g, T.stationBoard(s.title.toUpperCase(), s.small), 2.9, 1.45, 1.52, -1.72);
      const add2 = (img: HTMLImageElement | null) => {
        if (gone) return;
        const v = standing(g, T.billboard(s.title, img, { text: s.text, hue: "#0c5a60" }), 3.15, 2.21, 1.98, 1.68, 4.7);
        wide.push([b, v]);
        layout();
      };
      if (s.image) picture(s.image).then(add2);
      else add2(null);
    } else if (k === data.stops.length) {
      const hues = ["#7a1238", "#0c5a60", "#1f4f8f", "#a04a12"];
      const row = data.boards.map((b, i) =>
        standing(g, T.billboard(b.title, null, { text: b.text, hue: hues[i % 4] }), 1.72, 1.21, i % 2 ? 2.25 : 1.45, (i - (data.boards.length - 1) / 2) * 1.82));
      wide.push(row);
    } else {
      wide.push([standing(g, T.stationBoard("YOUR PROJECT", "Stops here on request"), 3.2, 1.6, 1.6, -1.6)]);
      add(g, ink, 5.6, 0, 1.5);
    }
  }

  screens(c2, -1, 1.35, [
    { src: "/images/live/gora.jpg", title: "GORA", sub: "Online store, Trichy", hue: "#1b1b1d" },
    { src: "/images/live/albo.jpg", title: "ALBO Fitness", sub: "Gym website, Trichy", hue: "#5a1f0c" },
    { title: "YWAM Trichy", sub: "Contributions, loans, training", hue: "#0c5a60" },
  ]);
  screens(c3, -1, 1.55, [
    { src: "/images/live/reach.jpg", title: "ModofX Reach", sub: "AI replies from company data", hue: "#0b2a6b" },
    { src: "/images/live/one-business.jpg", title: "One Business", sub: "Shops, stock and online store", hue: "#0b0d19" },
    { title: "|X| One", sub: "Invoices into TallyPrime", hue: "#31558f" },
  ]);

  // rain on the window, until the morning
  const drops = plane(c3, lit(T.rain(), "#ffffff", true), 3.0, 1.1, 1.4, 1.6, 0, RIGHT);
  drops.material.depthWrite = false;
  drops.renderOrder = 5;

  /* ---------- drawing ---------- */
  let composer: EffectComposer | null = null;
  const blur = new WindowBlur(camera);
  if (!lite) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4) }));
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(blur);
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.55, 1.0));
    composer.addPass(new OutputPass());
  }

  function layout() {
    portrait = camera.aspect < 0.85;
    // on a phone the picture sits above the name board
    for (const [a, b] of wide.filter((w) => w.length === 2)) {
      a.position.set(portrait ? 4.5 : 4.6, portrait ? 0.95 : 1.36, portrait ? 0 : -1.72);
      a.scale.setScalar(portrait ? 0.5 : 0.86);
      b.position.set(4.7, portrait ? 2.24 : 1.98, portrait ? 0 : 1.68);
      b.scale.setScalar(portrait ? 0.76 : 1);
    }
    const row = wide.find((w) => w.length > 2);
    row?.forEach((o, i) => {
      o.position.y = portrait ? (i < 2 ? 2.55 : 1.4) : i % 2 ? 2.25 : 1.45;
      o.position.z = portrait ? (i % 2 ? 0.66 : -0.66) : (i - (row.length - 1) / 2) * 1.82;
      o.scale.setScalar(portrait ? 0.7 : 1);
    });
    const last = wide.find((w) => w.length === 1)?.[0];
    last?.position.set(4.6, portrait ? 1.7 : 1.6, portrait ? 0 : -1.6);
    last?.scale.setScalar(portrait ? 0.74 : 1);
    ink.position.set(portrait ? 6.4 : 5.6, portrait ? 0.9 : 0, portrait ? 0 : 1.5);
    ink.scale.setScalar(portrait ? 0.62 : 1);
    nameBoard.scale.setScalar(portrait ? 0.74 : 1);
    nameBoard.position.x = portrait ? -4.25 : -4.45;
  }
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.85 ? 58 : camera.aspect < 1.35 ? 52 : 45;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(w, h);
    layout();
  }
  resize();

  let target = 0;
  let u = 0;
  const travel = new Spring(0, 90, 19); // follows the scroll with weight and no overshoot
  const lean = new Spring(0, 34, 3.4); // handles and passengers when the train speeds up or brakes
  let raf = 0;
  let paused = false;
  let last = performance.now();
  let time = 0;
  let rehearsing = false;
  let slow = 0;
  let lineSpeed = 0;
  const was = { line: 0, passing: 0, man: -14 };
  let walked = 0;
  let walking = 0;
  let turn = 0;
  let ticking = 0;
  const lineTo = lineAt(total - 2);
  const view: number[] = [];
  const one1: number[] = [];
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const axis = new THREE.Vector3(1, 0, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const colA = new THREE.Color();
  const colB = new THREE.Color();
  const tip = new THREE.Vector3();
  const PUNCH_TO_WRIST = new THREE.Vector3(-0.02, -0.168, 0.012);

  /** A tube light coming on: a blink, a gap, a blink, then steady. */
  const flicker = (t: number) => (t < 0 ? 0 : t < 0.06 ? 0.9 : t < 0.15 ? 0.08 : t < 0.2 ? 0.7 : t < 0.27 ? 0.2 : 1);

  function draw(now: number) {
    raf = requestAnimationFrame(draw);
    if (paused) return;
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
    last = now;
    // counted in drawn frames, so a hiccup never skips part of the arrival
    time += Math.min(dt, 0.04);
    u = travel.step(target, dt);
    if (Math.abs(target - u) < 0.0002 && Math.abs(travel.speed) < 0.001) u = travel.value = target;

    // camera along its path
    cameraPath(u, view);
    pos.set(view[0], view[1], view[2]);
    look.set(view[3], view[4], view[5]);
    const seated = smooth(4.8, 5.02, u);
    const riding = smooth(0.95, 1.1, u);
    if (portrait) {
      // a phone holds the text below, so the view looks a little lower
      look.y -= 0.26 * seated + (0.95 + lift * 4) * smooth(1.2, 1.4, u) * (1 - smooth(1.84, 2, u));
    } else if (camera.aspect < 1.7) pos.x -= Math.min(0.7, 1.5 * (1.78 / camera.aspect) ** 0.9 - 1.5) * seated;
    const steps = riding * (1 - seated);
    pos.y += Math.sin(time * 5.1) * 0.003 * riding + Math.sin(pos.z * 4.4) * 0.011 * steps;
    pos.x += Math.sin(time * 1.7) * 0.006 * riding + Math.sin(pos.z * 2.2) * 0.008 * steps;
    pos.z -= lean.value * 0.09 * seated;
    camera.position.copy(pos);
    camera.lookAt(look);
    camera.rotation.z += Math.sin(time * 1.3) * 0.002 * riding + lean.value * 0.055 * seated;

    // the arrival: one light in the dark, the train, then the station wakes up
    const early = u < 0.3;
    const wake = early ? smooth(2.3, 3.1, time) : 1;
    platform.visible = u < 1.15;
    nameBoard.visible = pos.z > 2.6;
    if (mirror) mirror.visible = u < 0.8;
    for (const s of switches) s.m.color.copy(s.full).multiplyScalar(early ? flicker(time - s.at) : 1);
    daylight.intensity = 0.05 + 0.8 * wake;
    scene.environmentIntensity = 0.03 + 0.23 * wake;
    shopLight.intensity = 6 * (early ? smooth(3.0, 3.4, time) : 1);
    const arriving = early && time < 2.6;
    front.visible = arriving;
    shell.visible = arriving || (u > 0.26 && u < 0.7);
    for (const c of [c0, c1, c2, c3]) c.visible = u > 0.26;
    const rush = (early ? smooth(1.55, 2.05, time) : 1) * (1 - smooth(0.4, 0.56, u));
    streaks.forEach((m, k) => {
      m.opacity = rush * (k ? 0.35 : 0.94);
      m.map!.offset.x -= dt * (k ? 2.3 : 1.7) * (0.3 + rush);
    });
    if (arriving) {
      const t = clamp(time / 2.15);
      const z = THREE.MathUtils.lerp(-95, 30, t ** 2.6);
      train.position.z = 0;
      front.position.z = z;
      shell.position.z = z - 75.5;
      const shine = 0.5 + 0.5 * smooth(0, 0.5, time);
      flares.forEach((f, k) => {
        f.material.opacity = shine;
        f.scale.setScalar((k ? 0.55 : 1.9) + smooth(-60, 6, z) * (k ? 0.5 : 2.2));
      });
      rays.scale.setScalar(5 + smooth(-60, 6, z) * 7);
      rays.material.opacity = shine * 0.8;
      rays.material.rotation = time * 0.12;
      faceMat.color.setScalar(0.1 + smooth(-60, 0, z) * 0.5);
      sides.forEach((m) => m.color.setScalar(0.25 + smooth(-50, 6, z) * 0.6));
      headlight.position.set(-2.6, 2.2, Math.min(z + 3, 12));
      headlight.intensity = 30 * smooth(-60, -8, z) * (1 - smooth(2.05, 2.4, time));
    } else {
      headlight.position.set(-4, 3.2, -9);
      headlight.intensity = 4.5 * wake;
      shell.position.z = 0;
      sides.forEach((m) => m.color.setScalar(0.85));
      // it slows down beside the visitor and stops with its door in front
      const t = clamp((u - 0.27) / 0.35);
      train.position.z = -62 * (1 - t) ** 2.4;
    }
    const open = smooth(0.63, 0.76, u) * (1 - smooth(0.98, 1.1, u));
    doorLeaves.forEach((d) => (d.position.z = d.userData.side * (0.375 + open * 0.72)));
    doorGlow.color.set(T.COLOR.zari).multiplyScalar(1.7 * smooth(0.6, 0.64, u) * (1 - smooth(0.98, 1.05, u)));

    // how fast the world goes by
    const outside = u > FIRST_STOP - 0.2;
    const inTunnel = smooth(total - 2 + FIRST_STOP + 0.8, total - 1 + FIRST_STOP + 0.05, u) * (1 - smooth(total + FIRST_STOP - 0.26, total + FIRST_STOP - 0.12, u));
    lineTo(u - FIRST_STOP, one1);
    const metres = outside ? one1[0] : 0;
    const speed = outside ? (metres - was.line) / dt : 0;
    was.line = metres;
    const smoothSpeed = lineSpeed + (speed - lineSpeed) * (1 - Math.exp(-dt * 14));
    const push = THREE.MathUtils.clamp((smoothSpeed - lineSpeed) / dt, -60, 60);
    lineSpeed = smoothSpeed;
    lean.step(0, dt, -push * 0.16);
    lean.value = THREE.MathUtils.clamp(lean.value, -0.5, 0.5);

    // hanging straps
    for (const s of straps) {
      if (Math.abs(s.group.position.z - pos.z) > 23) continue;
      s.spots.forEach((p, k) => {
        quat.setFromAxisAngle(axis, Math.sin(time * 1.9 + k * 0.35) * 0.07 * riding + lean.value * (1 + (k % 5) * 0.06));
        mat.compose(p, quat, one);
        s.mesh.setMatrixAt(k, mat);
        s.bands.setMatrixAt(k, mat);
      });
      s.mesh.instanceMatrix.needsUpdate = s.bands.instanceMatrix.needsUpdate = true;
    }

    // running text, one row of dots at a time
    const notice = notices[noticeAt(u)];
    ticking += dt * 26;
    notice.tex.offset.x = (Math.floor(ticking) % notice.cols) / notice.cols;
    for (const t of tickers) t.material = notice.m;

    // the examiner walks up, asks, punches the ticket, and leads the way to the last coach
    man.visible = u > 0.7 && u < 5.05;
    if (man.visible) {
      const leave = smooth(1.8, 1.95, u);
      let z = -14.5 + smooth(0.9, 1.24, u) * 8.2;
      if (u > 1.8) z = Math.max(-6.3 - leave * 5 + (Math.min(-4.6, pos.z) + 4.6) * leave, -55.4);
      const moved = z - was.man;
      was.man = z;
      const pace = Math.min(1, Math.abs(moved) / dt / 0.7);
      walking += (pace - walking) * (1 - Math.exp(-dt * 9));
      walked += Math.abs(moved);
      const away = u > 1.8 && u < 4.12 ? 1 : 0;
      turn += (away - turn) * (1 - Math.exp(-dt * 5.5));
      const at = smooth(1.42, 1.72, u) * 5; // which year, and how far through its punch
      const year = Math.min(4, Math.floor(at));
      const punching = smooth(1.36, 1.43, u) * (1 - smooth(1.73, 1.8, u));
      man.position.set(THREE.MathUtils.lerp(-0.16 + 0.24 * punching * (at / 5), 0.3, smooth(1.84, 2, u)) + Math.sin(walked * 2.7) * 0.02 * walking, 0, z);
      man.rotation.y = turn * Math.PI;

      const show = smooth(1.29, 1.42, u) * (1 - smooth(1.76, 1.88, u));
      ticket.visible = show > 0.01;
      if (portrait) ticket.position.set(0.03, 0.04 + lift - (1 - show) * 0.9, -1.45);
      else ticket.position.set(0.44, -0.1 - (1 - show) * 1.0, -1.42);
      ticket.scale.setScalar(portrait ? 0.7 : 0.86);
      const f = at - year;
      const bite = at > 0 && at < 5 ? smooth(0.42, 0.56, f) * (1 - smooth(0.66, 0.82, f)) : 0;
      ticket.rotation.set(-0.04 - bite * 0.05, portrait ? 0 : -0.14, -0.05 + Math.sin(time * 1.2) * 0.009 + (1 - show) * 0.4 + bite * 0.012);
      camera.updateMatrixWorld();
      man.updateMatrixWorld();
      const next = holes[Math.min(4, year + (f > 0.82 ? 1 : 0))];
      const k = f > 0.82 ? smooth(0.82, 1, f) : 1;
      tip.copy(holes[year]).lerp(next, k);
      // the punch comes from below, in front of the ticket
      tip.z += 0.012;
      tip.y -= 0.045 * (1 - bite) + (1 - Math.min(1, at * 4)) * 0.05;
      ticket.localToWorld(tip);
      man.worldToLocal(tip);
      tip.add(PUNCH_TO_WRIST);
      const resting = smooth(4.1, 4.3, u);
      examiner.pose({
        time, walked, walking, punching, bite, resting, punch: tip,
        asking: smooth(1.18, 1.26, u) * (1 - smooth(1.36, 1.42, u)),
        lookX: 0.3 * punching - 0.12 * resting, lookY: 0.16 * punching,
      });

      const p = at >= 5 ? 5 : year + (f > 0.54 ? 1 : 0);
      if (p !== punched) {
        if (p > punched) chads[p - 1].age = 0;
        punched = p;
        T.drawTicket(ticketCanvas.getContext("2d")!, 1080, 580, p);
        ticketTex.needsUpdate = true;
      }
    } else ticket.visible = false;
    chads.forEach((c, i) => {
      c.age += dt;
      c.mesh.visible = ticket.visible && c.age < 0.9;
      if (!c.mesh.visible) return;
      c.mesh.position.copy(holes[i]).multiplyScalar(ticket.scale.x).add(ticket.position);
      c.mesh.position.y -= 1.7 * c.age * c.age - 0.12 * c.age;
      c.mesh.position.z += 0.05;
      c.mesh.rotation.set(c.age * 9, c.age * 6, 0);
    });

    // the alarm chain
    const down = smooth(total + FIRST_STOP - 1.06, total + FIRST_STOP - 0.86, u) * (1 - smooth(total + FIRST_STOP - 0.2, total + FIRST_STOP - 0.04, u));
    alarm.visible = u > 1.08 && (!portrait || down > 0.01);
    if (alarm.visible) {
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.25;
      const right = half * camera.aspect;
      const pull = tug.step(0, dt);
      alarm.position.set(THREE.MathUtils.lerp(right * 0.9, portrait ? 0 : right * 0.42, down), half * (1.72 - 0.5 * down - (portrait ? 0.1 : 0)) - pull * 0.09, -1.25);
      swing.step(Math.sin(time * 1.1) * 0.05 * (1 + 2.4 * down), dt, -push * 0.2 * (1 - down * 0.4) + travel.speed * down * 0.9);
      let [x, y] = [0, 0];
      for (let i = 0; i < LINKS; i++) {
        const a = swing.value * (0.45 + (0.75 * i) / LINKS);
        x += Math.sin(a) * 0.029;
        y -= Math.cos(a) * 0.029;
        links[i].position.set(x, y, 0);
        links[i].rotation.set(0, i % 2 ? Math.PI / 2 : 0, a);
      }
      const a = swing.value * 1.25;
      tag.position.set(x + Math.sin(a) * 0.018, y - Math.cos(a) * 0.018, 0);
      tag.rotation.z = a;
    }

    // outside
    cityMats[0].visible = cityMats[1].visible = riding > 0 && !outside;
    city[0].offset.x -= dt * 0.045;
    city[1].offset.x -= dt * 0.045 * (u > 5 ? 1.6 : 1);
    passing.visible = u > 4.9 && u < FIRST_STOP;
    const by = (u < 5.1 ? -4 + smooth(4.95, 5.1, u) * 3.5 : skillAt(u, data.skills.length) + smooth(5.88, 5.99, u) * 3) * 4.7;
    const bySpeed = passing.visible ? (by - was.passing) / dt : 0;
    was.passing = by;
    passing.position.z = by;
    outdoors.visible = outside;
    if (outside) {
      line.position.z = metres;
      let s = metres / GAP;
      if (s > total - 2) s = total - 2 + clamp((metres - (total - 2) * GAP) / 90);
      holders.forEach((h, k) => (h.visible = Math.abs(along(k) - metres) < 26));
      moveLife(time, Math.round(s));
      const k = Math.max(0, Math.min(total - 1, Math.floor(s)));
      const next = Math.min(total - 1, k + 1);
      const f = smooth(0.35, 0.65, s - k);
      const [A, B] = [stopScenes[k % stopScenes.length], stopScenes[next % stopScenes.length]];
      skyMat.uniforms.a.value.copy(colA.set(A.sky[0]).lerp(colB.set(B.sky[0]), f));
      skyMat.uniforms.b.value.copy(colA.set(A.sky[1]).lerp(colB.set(B.sky[1]), f));
      groundMat.color.set(A.ground).lerp(colB.set(B.ground), f);
      tunnelLamps.forEach((l, i) => {
        l.visible = inTunnel > 0.02;
        l.position.z = SEAT - 8 + ((time * 11 + i * 9) % 27);
      });
      const before = drawn;
      drawn = metres > along(total - 1) - 3 ? Math.min(4, drawn + dt * 1.5) : 0;
      if (drawn !== before) drawPlan();
    }
    drops.material.opacity = 0.7 * (1 - smooth(3.4, 4.2, u - FIRST_STOP)) * (1 - inTunnel);
    drops.visible = u > 4.7 && drops.material.opacity > 0.01;
    renderer.toneMappingExposure = 1 - 0.42 * inTunnel;

    if (composer) {
      blur.amount = THREE.MathUtils.clamp((outside ? speed + (inTunnel > 0.02 ? 11 * inTunnel : 0) : bySpeed) * 0.03, -1.9, 1.9);
      blur.enabled = seated > 0.9 && Math.abs(blur.amount) > 0.004;
      blur.cut = 1.95 - pos.x;
      composer.render();
    } else renderer.render(scene, camera);
    if (!rehearsing) onFrame(u, time);

    // a slow computer gets fewer pixels instead of a jerky ride
    if (time > 3 && document.visibilityState === "visible") {
      slow = dt > 0.034 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 40) {
        slow = 0;
        if (composer) {
          composer = null;
        } else if (renderer.getPixelRatio() > 0.75) renderer.setPixelRatio(Math.max(0.75, renderer.getPixelRatio() - 0.35));
        if (mirror) {
          platform.remove(mirror);
          mirror.dispose();
          mirror = null;
          ground.material.opacity = 1;
        }
        resize();
      }
    }
  }
  // prepared up front, so nothing stutters the first time it comes into view
  // (for the target they are drawn to: the glow draws into its own)
  renderer.setRenderTarget(composer?.renderTarget1 ?? null);
  // (some phones never say that they are done, so after a while it is drawn anyway)
  const prepared = Promise.race([renderer.compileAsync(scene, camera), new Promise((done) => setTimeout(done, 8000))]);
  renderer.setRenderTarget(null);
  // the screenshots go to the graphics card up front too, unless the connection is slow
  const images = Promise.race([Promise.all(pictures.values()), new Promise((done) => setTimeout(done, 2500))]);
  const ready = Promise.all([prepared, images]).then(() => {
    if (gone) return;
    scene.traverse((o) => {
      const map = ((o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined)?.map;
      if (map) renderer.initTexture(map);
    });
    notices.forEach((n) => renderer.initTexture(n.tex));
    // drawn once with everything in view: graphics cards finish their preparation at the first drawing
    const kept: [THREE.Object3D, boolean, boolean][] = [];
    scene.traverse((o) => {
      kept.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    blur.enabled = true;
    camera.position.set(-4.7, 1.55, 9); // where the floor's reflection is seen too
    camera.lookAt(-3.7, 1.85, -10);
    if (composer) composer.render();
    else renderer.render(scene, camera);
    for (const [o, visible, culled] of kept) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
    // then a few real moments of the ride, before anyone sees them
    rehearsing = true;
    const start = target;
    for (const at of [0.28, 0.5, 1.5, 5.3, 6.5]) {
      target = u = travel.value = at;
      draw(performance.now());
      cancelAnimationFrame(raf);
    }
    rehearsing = false;
    target = u = travel.value = start;
    travel.speed = time = walked = walking = turn = lineSpeed = lean.value = lean.speed = swing.value = swing.speed = 0;
    was.line = was.passing = 0;
    was.man = -14;
    slow = 0;
    chads.forEach((c) => (c.age = 9));
    renderer.clear();
    last = performance.now();
    raf = requestAnimationFrame(draw);
  });

  return {
    ready,
    set(next: number, jump = false) {
      target = next;
      if (jump) {
        u = travel.value = next;
        travel.speed = 0;
      }
    },
    /** How much of the screen is free above the words about the ticket, from 0 to 1. */
    room(part: number) {
      const half = Math.tan(THREE.MathUtils.degToRad(29)) * 1.45;
      lift = THREE.MathUtils.clamp(half * (1 - 2 * part) + 0.2 - 0.04, 0, 0.32);
    },
    /** The visitor pulls the alarm chain. */
    tug() {
      tug.speed = 16;
    },
    pause(p: boolean) {
      if (paused && !p) last = performance.now();
      paused = p;
    },
    resize,
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        for (const x of ([] as THREE.Material[]).concat(m.material ?? [])) {
          (x as THREE.MeshBasicMaterial).map?.dispose();
          x.dispose();
        }
      });
      blur.dispose();
      composer?.dispose();
      renderer.dispose();
    },
  };
}
