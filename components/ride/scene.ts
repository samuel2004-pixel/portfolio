import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import * as T from "./textures";

export type Stop = { title: string; tamil: string; small: string; image: string; text: string; tags: string[] };
export type Board = { title: string; text: string; tags: string[] };
export type RideData = { stops: Stop[]; boards: Board[]; skills: string[] };

/** Chapters along the scroll: 0 platform, 1 about, 2-4 experience, 5 skills, then one per stop, open source, contact. */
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

/** How far along the stops the train is; rests at each one and moves in between. */
function stopAt(u: number) {
  const v = u - FIRST_STOP;
  const k = Math.floor(v);
  return k + smooth(0.74, 1, v - k);
}

type Key = [number, [number, number, number], [number, number, number]];
const CAMERA: Key[] = [
  [0, [-4.7, 1.55, 9], [-3.7, 1.85, -10]],
  [0.36, [-4.6, 1.55, 7], [-3.7, 1.8, -10]],
  [0.62, [-4.7, 1.45, -6.6], [-1, 1.35, -7]],
  [0.78, [-3, 1.45, -7], [1, 1.35, -7]],
  [0.9, [-1.3, 1.5, -7], [1.3, 1.4, -8.4]],
  [1.02, [-0.2, 1.5, -5.6], [0.1, 1.42, -13]],
  [1.2, [0, 1.5, -4.4], [0, 1.4, -12]],
  [1.84, [0, 1.5, -4.6], [0, 1.4, -12]],
  [2.0, [0, 1.5, -14], [0, 1.45, -24]],
  [2.28, [-0.75, 1.5, -20.2], [1.5, 1.45, -23.2]],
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

export function createRide(el: HTMLCanvasElement, data: RideData, onFrame: (u: number) => void) {
  const lite = window.innerWidth < 820 || matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency || 8) <= 4;
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: lite, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 1.75));
  let gone = false;
  let portrait = false;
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
  scene.add(new THREE.HemisphereLight("#f1efff", "#4a403c", 1.05));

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
  const plane = (p: THREE.Object3D, m: THREE.Material, w: number, h: number, x: number, y: number, z: number, ry = 0) =>
    add(p, new THREE.Mesh(new THREE.PlaneGeometry(w, h), m), x, y, z, ry);
  const sign = (p: THREE.Object3D, lines: Parameters<typeof T.ledBoard>[0], height: number, x: number, y: number, z: number, ry = 0) => {
    const b = T.ledBoard(lines);
    const m = lit(b.tex);
    m.color.multiplyScalar(2.1);
    return plane(p, m, height * b.aspect, height, x, y, z, ry);
  };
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
  const strapMat = std("#cfcfc8", 0.5);

  function coach(i: number, o: { wall: string; seat: string; left: Hole[]; right: Hole[]; seatsLeft: [number, number][]; seatsRight: [number, number][] }) {
    const g = add(train, new THREE.Group(), 0, 0, -COACH * i - 7);
    const wall = std(o.wall, 0.55);
    const outside = std("#cfd3d6", 0.3, 0.55);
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
      add(g, rail, x, 2.1, 0);
      rail.rotation.x = Math.PI / 2;
      for (let z = -6.2; z < 6.4; z += 0.9) {
        const poster = (i === 1 && x > 0) || (i > 1 && x < 0);
        const view = i === 3 && x > 0;
        if (!(poster && z > -3.8 && z < 2.6) && !(view && Math.abs(z) < 1.9)) spots.push(new THREE.Vector3(x, 2.1, z));
      }
    }
    const ring = new THREE.TorusGeometry(0.088, 0.013, 8, 24);
    ring.rotateY(Math.PI / 2);
    ring.translate(0, -0.23, 0);
    const band = new THREE.BoxGeometry(0.008, 0.14, 0.03);
    band.translate(0, -0.07, 0);
    const mesh = new THREE.InstancedMesh(ring, strapMat, spots.length);
    const bands = new THREE.InstancedMesh(band, dark, spots.length);
    mesh.frustumCulled = bands.frustumCulled = false;
    g.add(mesh, bands);
    straps.push({ mesh, bands, spots, group: g });

    // doors
    for (const [x, holes] of [[-1.42, o.left], [1.42, o.right]] as const) {
      if (!(holes as Hole[]).some((h) => h[2] < 0.5)) continue;
      for (const s of [-1, 1]) {
        const leaf = add(g, new THREE.Group(), x, 1.02, s * 0.375);
        box(leaf, steel, 0.05, 2.0, 0.74, 0, 0, 0);
        box(leaf, std("#0c1016", 0.1, 0.4), 0.06, 0.86, 0.48, 0, 0.42, 0);
        if (i === 0 && x < 0) doorLeaves.push(leaf);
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

  sign(c0, [{ text: "NEXT  TRICHY  திருச்சி" }], 0.25, 0, 2.17, -6.93);
  sign(c1, [{ text: "JUDAH CODE" }], 0.25, 0, 2.17, -6.93);
  sign(c2, [{ text: "FREELANCE" }], 0.25, 0, 2.17, -6.93);
  sign(c3, [{ text: "CHENNAI  சென்னை" }], 0.25, 0, 2.17, -6.93);
  sign(c0, [{ text: "ROSHAN EXPRESS" }], 0.34, -1.51, 2.56, 0, RIGHT);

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
    T.fitText(c, "வணக்கம்", 800, 440, W - 420);
    c.fillText("வணக்கம்", W / 2, 440);
    c.fillStyle = T.COLOR.jasmine;
    c.font = T.font(700, 150);
    c.fillText("Welcome aboard", W / 2, 800);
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

  // the robot ticket examiner
  const robot = new THREE.Group();
  train.add(robot);
  const cloth = std(T.COLOR.silkDark, 0.7);
  const shell = std("#f3f1ea", 0.25, 0.1);
  const gold = std(T.COLOR.zari, 0.3, 0.8);
  const part = (p: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => add(p, new THREE.Mesh(geo, mat), x, y, z);
  part(robot, new RoundedBoxGeometry(0.5, 0.62, 0.3, 4, 0.1), cloth, 0, 1.03, 0);
  part(robot, new RoundedBoxGeometry(0.53, 0.2, 0.32, 4, 0.08), cloth, 0, 0.76, 0);
  for (const y of [1.18, 1.05, 0.92]) part(robot, new THREE.SphereGeometry(0.018, 10, 8), gold, 0, y, 0.155);
  box(robot, gold, 0.14, 0.05, 0.01, 0.14, 1.2, 0.155);
  const strapBelt = box(robot, std("#6d4222", 0.8), 0.05, 0.78, 0.01, 0, 1.04, 0.158);
  strapBelt.rotation.z = 0.62;
  part(robot, new RoundedBoxGeometry(0.1, 0.2, 0.26, 3, 0.03), std("#6d4222", 0.8), -0.32, 0.72, 0.02);
  part(robot, new THREE.CylinderGeometry(0.06, 0.07, 0.1, 16), steel, 0, 1.38, 0);
  const head = add(robot, new THREE.Group(), 0, 1.58, 0);
  part(head, new RoundedBoxGeometry(0.38, 0.32, 0.32, 5, 0.12), shell, 0, 0, 0);
  part(head, new RoundedBoxGeometry(0.31, 0.2, 0.03, 4, 0.014), std("#0a0d14", 0.15), 0, -0.01, 0.155);
  const eyes = [-0.07, 0.07].map((x) => part(head, new RoundedBoxGeometry(0.035, 0.07, 0.01, 3, 0.005), glow(T.COLOR.sea, 1.4), x, 0.01, 0.175));
  const smile = part(head, new THREE.TorusGeometry(0.035, 0.007, 8, 16, Math.PI), glow(T.COLOR.sea, 1.4), 0, -0.045, 0.175);
  smile.rotation.z = Math.PI;
  for (const x of [-0.2, 0.2]) part(head, new THREE.CylinderGeometry(0.05, 0.05, 0.04, 20).rotateZ(Math.PI / 2), gold, x, 0, 0);
  part(head, new THREE.CylinderGeometry(0.24, 0.2, 0.09, 32), cloth, 0, 0.2, 0);
  part(head, new THREE.CylinderGeometry(0.202, 0.202, 0.04, 32), gold, 0, 0.145, 0);
  part(head, new THREE.CylinderGeometry(0.2, 0.2, 0.015, 32, 1, false, -1.1, 2.2), dark, 0, 0.13, 0.05);
  const limb = (x: number, y: number, len: number, mat: THREE.Material, tip: THREE.Material, foot = false) => {
    const g = add(robot, new THREE.Group(), x, y, 0);
    part(g, new THREE.CapsuleGeometry(foot ? 0.075 : 0.06, len, 6, 12), mat, 0, -len / 2, 0);
    if (foot) part(g, new RoundedBoxGeometry(0.15, 0.08, 0.26, 3, 0.03), dark, 0, -len - 0.07, 0.04);
    else part(g, new THREE.SphereGeometry(0.066, 16, 12), tip, 0, -len - 0.05, 0);
    return g;
  };
  const arms = [limb(-0.31, 1.26, 0.44, cloth, shell), limb(0.31, 1.26, 0.44, cloth, shell)];
  const legs = [limb(-0.13, 0.7, 0.54, cloth, dark, true), limb(0.13, 0.7, 0.54, cloth, dark, true)];

  // the season ticket, held up to the visitor
  const ticketCanvas = T.canvas(1080, 580, (c, w, h) => T.drawTicket(c, w, h, 0));
  const ticketTex = new THREE.CanvasTexture(ticketCanvas);
  ticketTex.colorSpace = THREE.SRGBColorSpace;
  ticketTex.anisotropy = 8;
  const ticket = new THREE.Mesh(new THREE.PlaneGeometry(0.93, 0.5), new THREE.MeshBasicMaterial({ map: ticketTex, transparent: true, alphaTest: 0.4 }));
  camera.add(ticket);
  let punched = 0;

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
  for (let k = 0; k < 13; k++) {
    box(platform, strip, 0.14, 0.05, 3.4, -5.9, 3.95, 8 - k * 5);
    box(platform, strip, 0.14, 0.05, 3.4, -3.1, 3.95, 8 - k * 5);
    box(platform, std("#262a35", 0.8), 14, 0.22, 0.16, -8, 3.95, 5.6 - k * 5);
  }
  add(scene, new THREE.PointLight("#ffd9a0", 6, 12, 1.5), -5.4, 2.4, 1);
  add(scene, new THREE.PointLight("#cfe6ff", 7, 16, 1.5), -4, 3.2, -9);
  const nameBoard = sign(platform, [{ text: "SAMUEL ROSHAN", rows: 20 }, { text: "AI ENGINEER, CHENNAI", color: "#aebbd4", rows: 15 }], 1.62, -4.45, 2.92, -1.2);
  for (const x of [-6.2, -2.8]) box(platform, dark, 0.04, 0.5, 0.04, x, 3.85, -1.2);

  const stall = (z: number, color: string, tamil: string, english: string, goods: (g: CanvasRenderingContext2D, w: number, h: number) => void, menu: string[]) => {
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
      T.fitText(g, tamil, 800, 96, w - 60);
      g.fillText(tamil, w / 2, 70);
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
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.5, 2.9), [lit(front, "#ffffff"), side, top, top, lit(wall), side]);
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
      T.fitText(g, tamil, 800, 150, w - 70);
      g.fillText(tamil, w / 2, 135);
      T.fitText(g, english, 700, 66, w - 70);
      g.fillText(english, w / 2, 262);
    });
    plane(platform, lit(s), 1.0, 0.81, -6.85, 2.62, z + 1.4);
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
  stall(1.5, "#a3221c", "டீ கடை", "TEA", shelf(["#c3342b", "#e8b64c", "#f7f1df", "#8a4a20"], 8), ["டீ", "காபி", "வடை", "பஜ்ஜி"]);
  stall(-5, "#1d6b45", "பூ", "FLOWERS", shelf(["#ffffff", "#ffb02e", "#e2467a", "#fff3b0"], 22), ["மல்லி", "ரோஜா", "சாமந்தி"]);
  stall(-11.5, "#234b9b", "புத்தகம்", "BOOKS", shelf(["#0f8f95", "#7a1238", "#e8b64c", "#31558f", "#2f7d4e"], 2), ["கதை", "கவிதை", "அறிவியல்"]);
  stall(-18, "#8b4a12", "இட்லி", "TIFFIN", shelf(["#fffdf5", "#e6d3a8", "#c9771b"], 20), ["இட்லி", "தோசை", "பொங்கல்"]);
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
  plane(platform, lit(totem), 0.93, 2.0, -5.95, 1.05, -3.53);
  plane(platform, lit(T.stationBoard("சென்னை", "CHENNAI", "Tamil Nadu")), 2.0, 1.0, -5.4, 2.0, -24);

  // the train rushing in: long streaks of light
  const streak = (seed: number) => {
    const t = T.texture(1024, 256, (g, w, h) => {
      let s = seed;
      const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 130; i++) {
        const y = r() * h;
        const x = r() * w;
        const len = 200 + r() * 800;
        const near = Math.abs(y / h - 0.42);
        const hue = near < 0.2 ? `255,248,232` : r() > 0.5 ? "232,182,76" : r() > 0.5 ? "210,40,96" : "53,208,186";
        for (const off of [0, -w]) {
          const grd = g.createLinearGradient(x + off, 0, x + off + len, 0);
          grd.addColorStop(0, `rgba(${hue},0)`);
          grd.addColorStop(0.5, `rgba(${hue},${near < 0.2 ? 0.55 : 0.8})`);
          grd.addColorStop(1, `rgba(${hue},0)`);
          g.fillStyle = grd;
          g.fillRect(x + off, y, len, near < 0.2 ? 5 + r() * 10 : 1 + r() * 3);
        }
      }
    });
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(1.6, 1);
    return t;
  };
  const streaks = [11, 97].map((s, k) => {
    const m = new THREE.MeshBasicMaterial({ map: streak(s), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    plane(platform, m, 90, 3.1, -1.52 - k * 0.1, 1.2, -30, RIGHT);
    return m;
  });
  const flareTex = T.texture(256, 256, (g) => {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, "rgba(255,250,235,1)");
    r.addColorStop(0.12, "rgba(255,236,200,.75)");
    r.addColorStop(1, "rgba(255,220,160,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
  });
  const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  flare.scale.setScalar(4);
  platform.add(flare);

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
  const GAP = 30;
  const total = data.stops.length + 2;
  const postMat = new THREE.MeshBasicMaterial({ color: "#1b1e26" });
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 4.6, 0.09), postMat, total * 3 + 3);
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.07, 1.5), strip, total * 3 + 3);
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.9, 0.03), postMat, total * GAP * 2);
  const mm = new THREE.Matrix4();
  for (let i = 0; i < posts.count; i++) {
    const z = SEAT + 18 - i * 10;
    posts.setMatrixAt(i, mm.makeTranslation(6.4, 1.3, z - 3));
    lamps.setMatrixAt(i, mm.makeTranslation(6.35, 3.6, z - 3));
  }
  for (let i = 0; i < rails.count; i++) rails.setMatrixAt(i, mm.makeTranslation(7, 0.1, SEAT + 15 - i * 0.5));
  posts.frustumCulled = lamps.frustumCulled = rails.frustumCulled = false;
  line.add(posts, lamps, rails);
  box(line, postMat, 0.05, 0.06, total * GAP, 7, 0.56, SEAT + 15 - (total * GAP) / 2);
  box(line, new THREE.MeshBasicMaterial({ color: "#6d7076" }), 3.4, 0.6, total * GAP + 40, 5.2, -0.6, SEAT + 15 - (total * GAP) / 2);
  box(line, new THREE.MeshBasicMaterial({ color: "#e0a92c" }), 0.3, 0.02, total * GAP + 40, 3.8, -0.29, SEAT + 15 - (total * GAP) / 2);

  const holders: THREE.Group[] = [];
  const wide: THREE.Object3D[][] = [];
  const standing = (g: THREE.Object3D, map: THREE.Texture, w: number, h: number, y: number, z: number, x = 4.6) => {
    const o = add(g, new THREE.Group(), x, y, z);
    box(o, postMat, 0.08, h + 0.12, w + 0.12, 0.06, 0, 0);
    for (const s of [-1, 1]) box(o, postMat, 0.09, 3, 0.09, 0.1, -h / 2 - 1.45, s * w * 0.36);
    plane(o, lit(map), w, h, 0, 0, 0, RIGHT);
    return o;
  };
  const stopScenes = T.STOPS;
  for (let k = 0; k < total; k++) {
    const g = add(line, new THREE.Group(), 0, 0, SEAT - k * GAP);
    holders.push(g);
    const theme = stopScenes[Math.min(k, stopScenes.length - 1)];
    // the landmark rises over the name board, so it sits left of the middle
    const view = T.landmark(theme.scene);
    view.wrapS = THREE.RepeatWrapping;
    view.repeat.x = 1.6;
    view.offset.x = -0.3;
    plane(g, lit(view, "#ffffff", true), 36.8, 7.86, 15 + (k % 2) * 0.5, 3.3, k < data.stops.length ? -5.4 : 0, RIGHT);
    if (k < data.stops.length) {
      const s = data.stops[k];
      const b = standing(g, T.stationBoard(s.tamil, s.title.toUpperCase(), s.small), 2.9, 1.45, 1.52, -1.72);
      const add2 = (img: HTMLImageElement | null) => {
        if (gone) return;
        const v = standing(g, T.billboard(s.title, img, { text: s.text, tags: s.tags, hue: "#0c5a60" }), 3.15, 2.21, 1.98, 1.68, 4.7);
        wide.push([b, v]);
        layout();
      };
      if (s.image) picture(s.image).then(add2);
      else add2(null);
    } else if (k === data.stops.length) {
      const hues = ["#7a1238", "#0c5a60", "#1f4f8f", "#a04a12"];
      const row = data.boards.map((b, i) =>
        standing(g, T.billboard(b.title, null, { text: b.text, tags: b.tags, hue: hues[i % 4] }), 1.72, 1.21, i % 2 ? 2.25 : 1.45, (i - (data.boards.length - 1) / 2) * 1.82));
      wide.push(row);
    } else {
      wide.push([standing(g, T.stationBoard("உங்கள் திட்டம்", "YOUR PROJECT", "Stops here on request"), 3.2, 1.6, 1.6, -1.6)]);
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

  /* ---------- drawing ---------- */
  let composer: EffectComposer | null = null;
  if (!lite) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType }));
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.26, 0.5, 1.02));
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
  let raf = 0;
  let paused = false;
  let last = performance.now();
  let born = last;
  let slow = 0;
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const axis = new THREE.Vector3(1, 0, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const colA = new THREE.Color();
  const colB = new THREE.Color();

  function draw(now: number) {
    raf = requestAnimationFrame(draw);
    if (paused) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const time = (now - born) / 1000;
    u += (target - u) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - u) < 0.0004) u = target;

    // camera along its path
    let i = 0;
    while (CAMERA[i + 1][0] <= u) i++;
    const [ua, pa, la] = CAMERA[i];
    const [ub, pb, lb] = CAMERA[i + 1];
    const t = smooth(ua, ub, u);
    pos.set(...pa).lerp(v3.set(...pb), t);
    look.set(...la).lerp(v3.set(...lb), t);
    const seated = smooth(4.8, 5.02, u);
    const riding = smooth(0.95, 1.1, u);
    if (portrait) {
      // a phone holds the text below, so the view looks a little lower
      look.y -= 0.26 * seated + 1.5 * smooth(1.2, 1.4, u) * (1 - smooth(1.84, 2, u));
    } else if (camera.aspect < 1.7) pos.x -= Math.min(0.7, 1.5 * (1.78 / camera.aspect) ** 0.9 - 1.5) * seated;
    pos.y += Math.sin(time * 5.1) * 0.0035 * riding;
    pos.x += Math.sin(time * 1.7) * 0.006 * riding;
    camera.position.copy(pos);
    camera.lookAt(look);
    camera.rotation.z += Math.sin(time * 1.3) * 0.0022 * riding;

    // arrival, stop, doors
    const passingIn = u < 1.15;
    platform.visible = passingIn;
    nameBoard.visible = pos.z > 2.6;
    if (mirror) mirror.visible = u < 0.8;
    const rush = smooth(0.7, 1.7, time) * (1 - smooth(0.36, 0.56, u));
    streaks.forEach((m, k) => {
      m.opacity = rush * (k ? 0.6 : 0.5);
      m.map!.offset.x -= dt * (k ? 2.1 : 3.2) * (0.25 + rush);
    });
    const come = smooth(0, 1.5, time);
    flare.position.set(-1.7, 1.3, -78 + come * 70);
    flare.material.opacity = (1 - smooth(1.2, 1.8, time)) * 0.9;
    flare.scale.setScalar(3 + come * 5);
    train.visible = u > 0.4;
    train.position.z = (1 - smooth(0.4, 0.6, u)) * 9;
    const open = smooth(0.64, 0.76, u) * (1 - smooth(0.98, 1.1, u));
    doorLeaves.forEach((d) => (d.position.z = d.userData.side * (0.375 + open * 0.72)));

    // hanging straps
    for (const s of straps) {
      if (Math.abs(s.group.position.z - pos.z) > 23) continue;
      s.spots.forEach((p, k) => {
        quat.setFromAxisAngle(axis, Math.sin(time * 1.9 + k * 0.35) * 0.1 * riding);
        mat.compose(p, quat, one);
        s.mesh.setMatrixAt(k, mat);
        s.bands.setMatrixAt(k, mat);
      });
      s.mesh.instanceMatrix.needsUpdate = s.bands.instanceMatrix.needsUpdate = true;
    }

    // the examiner
    robot.visible = u > 0.7 && u < 5.05;
    const come1 = smooth(0.98, 1.34, u);
    const leave = smooth(1.84, 2.02, u);
    const inFront = pos.z - 6.4;
    let rz = -14 + come1 * 6.55;
    if (u > 1.84) rz = THREE.MathUtils.lerp(-7.45, Math.max(inFront, -55.6), leave);
    const facing = u < 1.84 ? 0 : smooth(1.84, 1.93, u) * Math.PI * (1 - smooth(4.02, 4.16, u));
    const step = Math.min(1, Math.abs(rz - robot.position.z) / Math.max(dt, 0.001) / 0.8);
    robot.position.set(u > 4 ? 0.35 : -0.05 + 0.02 * Math.sin(time), Math.abs(Math.sin(rz * 3.4)) * 0.02, rz);
    robot.rotation.y = facing;
    const swing = Math.sin(rz * 3.4) * 0.5 * step;
    legs[0].rotation.x = swing;
    legs[1].rotation.x = -swing;
    const punch = smooth(1.36, 1.44, u) * (1 - smooth(1.8, 1.86, u));
    arms[0].rotation.x = -swing * 0.8;
    arms[1].rotation.x = swing * 0.8 * (1 - punch) - punch * (1.35 + Math.max(0, Math.sin(time * 4)) * 0.12);
    arms[0].rotation.z = -0.1;
    arms[1].rotation.z = 0.1;
    head.rotation.y = Math.sin(time * 0.9) * 0.12;
    head.rotation.x = punch * 0.12;
    const blink = time % 3.6 < 0.12 ? 0.1 : 1;
    eyes.forEach((e) => (e.scale.y = blink));

    // ticket
    const show = smooth(1.3, 1.44, u) * (1 - smooth(1.82, 1.92, u));
    ticket.visible = show > 0.01;
    if (portrait) ticket.position.set(0, 0.08 - (1 - show) * 0.9, -1.55);
    else ticket.position.set(0.555, -0.12 - (1 - show) * 1.1, -1.5);
    ticket.scale.setScalar(portrait ? 0.78 : 0.94);
    ticket.rotation.set(-0.04, portrait ? 0 : -0.16, -0.045 + Math.sin(time * 1.2) * 0.01);
    const p = Math.round(smooth(1.44, 1.68, u) * 5);
    if (p !== punched) {
      punched = p;
      T.drawTicket(ticketCanvas.getContext("2d")!, 1080, 580, p);
      ticketTex.needsUpdate = true;
    }

    // outside
    const outside = u > FIRST_STOP - 0.2;
    cityMats[0].visible = cityMats[1].visible = riding > 0 && !outside;
    city[0].offset.x -= dt * 0.045;
    city[1].offset.x += dt * 0.045 * (u > 5 ? 1.6 : 1) * -1;
    passing.visible = u > 4.9 && u < FIRST_STOP;
    passing.position.z = (u < 5.1 ? -4 + smooth(4.95, 5.1, u) * 3.5 : skillAt(u, data.skills.length) + smooth(5.88, 5.99, u) * 3) * 4.7;
    outdoors.visible = outside;
    if (outside) {
      const s = Math.min(stopAt(u), total - 1);
      line.position.z = s * GAP;
      holders.forEach((h, k) => (h.visible = Math.abs(k - s) < 1.2));
      const k = Math.max(0, Math.min(total - 1, Math.floor(s)));
      const next = Math.min(total - 1, k + 1);
      const f = clamp(s - k);
      const [A, B] = [stopScenes[k % stopScenes.length], stopScenes[next % stopScenes.length]];
      skyMat.uniforms.a.value.copy(colA.set(A.sky[0]).lerp(colB.set(B.sky[0]), f));
      skyMat.uniforms.b.value.copy(colA.set(A.sky[1]).lerp(colB.set(B.sky[1]), f));
      groundMat.color.set(A.ground).lerp(colB.set(B.ground), f);
    }

    if (composer) composer.render();
    else renderer.render(scene, camera);
    onFrame(u);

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
  const prepared = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  const ready = prepared.then(() => {
    if (gone) return;
    scene.traverse((o) => {
      const map = ((o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined)?.map;
      if (map) renderer.initTexture(map);
    });
    born = last = performance.now();
    raf = requestAnimationFrame(draw);
  });

  return {
    ready,
    set(next: number, jump = false) {
      target = next;
      if (jump) u = next;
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
      renderer.dispose();
    },
  };
}
