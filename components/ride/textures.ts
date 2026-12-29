import * as THREE from "three";

/** Everything printed on the train and along the line is drawn here on canvases, so no image files are needed. */

export const COLOR = {
  silk: "#7a1238",
  silkDark: "#4d0a24",
  zari: "#e8b64c",
  peacock: "#0f8f95",
  sea: "#35d0ba",
  jasmine: "#fff6e3",
  ink: "#0b0d14",
  led: "#ffb000",
  board: "#ffd21f",
};

let family = "sans-serif";
export function setSignFont(name: string) {
  family = name;
}
export const font = (weight: number, size: number) => `${weight} ${size}px ${family}`;

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

export function canvas(w: number, h: number, draw: Draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d", { willReadFrequently: false })!, w, h);
  return c;
}

/** How finely everything is drawn: phones get half, as the full size takes more memory than some of them allow. */
let detail = 1;
export function setDetail(d: number) {
  detail = d;
}

export function texture(w: number, h: number, draw: Draw) {
  const t = new THREE.CanvasTexture(canvas(w * detail, h * detail, (g) => {
    g.scale(detail, detail);
    draw(g, w, h);
  }));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Text as a dot-matrix board. Returns the texture and its width divided by its height. */
export function ledBoard(lines: { text: string; color?: string; rows?: number }[], pad = 3, dot = 7) {
  const parts = lines.map(({ text, color = COLOR.led, rows = 17 }) => {
    const probe = document.createElement("canvas").getContext("2d")!;
    probe.font = font(600, rows);
    probe.letterSpacing = "1px";
    const w = Math.ceil(probe.measureText(text).width) + 2;
    const h = Math.ceil(rows * 1.18);
    const c = canvas(w, h, (g) => {
      g.font = font(600, rows);
      g.letterSpacing = "1px";
      g.textBaseline = "middle";
      g.fillStyle = "#fff";
      g.fillText(text, 1, h / 2 + 1);
    });
    return { data: c.getContext("2d")!.getImageData(0, 0, w, h).data, w, h, color };
  });
  const cols = Math.max(...parts.map((p) => p.w)) + pad * 2;
  const rows = parts.reduce((n, p) => n + p.h, 0) + pad * 2;
  const tex = texture(cols * dot, rows * dot, (g, W, H) => {
    g.fillStyle = "#090806";
    g.fillRect(0, 0, W, H);
    // all dots of one colour are filled together: one by one takes a phone seconds
    g.fillStyle = "#1c1710";
    g.beginPath();
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) g.rect(x * dot + 2, y * dot + 2, dot - 4, dot - 4);
    g.fill();
    let top = pad;
    for (const p of parts) {
      const left = Math.floor((cols - p.w) / 2);
      g.fillStyle = p.color;
      g.beginPath();
      for (let y = 0; y < p.h; y++)
        for (let x = 0; x < p.w; x++) {
          const a = p.data[(y * p.w + x) * 4 + 3];
          if (a < 105) continue;
          g.moveTo((left + x + 0.96) * dot, (top + y + 0.5) * dot);
          g.arc((left + x + 0.5) * dot, (top + y + 0.5) * dot, dot * 0.46, 0, 7);
        }
      g.fill();
      top += p.h;
    }
    // the light spills over a little
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = 0.55;
    g.filter = `blur(${dot * 1.1 * detail}px)`;
    g.drawImage(g.canvas, 0, 0, W, H);
  });
  return { tex, aspect: cols / rows, cols };
}

/** A line of running text; the texture repeats, so it can scroll for ever. */
export function ticker(text: string) {
  const b = ledBoard([{ text: `${text}      `, rows: 20 }], 0, 5);
  b.tex.wrapS = THREE.RepeatWrapping;
  return b;
}

/** Shrinks the font until the text fits the given width. */
export function fitText(g: CanvasRenderingContext2D, text: string, weight: number, size: number, max: number) {
  let s = size;
  do g.font = font(weight, s);
  while (g.measureText(text).width > max && (s -= 2) > 12);
  return s;
}

export function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, line: number) {
  let row = "";
  for (const word of text.split(" ")) {
    if (row && g.measureText(row + " " + word).width > max) {
      g.fillText(row, x, y);
      row = word;
      y += line;
    } else row = row ? row + " " + word : word;
  }
  g.fillText(row, x, y);
  return y + line;
}

/** The yellow platform name board. */
export function stationBoard(name: string, small: string) {
  return texture(1024, 512, (g, w, h) => {
    g.fillStyle = COLOR.board;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#141109";
    g.lineWidth = 9;
    g.strokeRect(22, 22, w - 44, h - 44);
    g.fillStyle = "#141109";
    g.textAlign = "center";
    g.textBaseline = "middle";
    fitText(g, name, 800, 190, w - 130);
    g.fillText(name, w / 2, 222);
    fitText(g, small, 600, 50, w - 130);
    g.fillText(small, w / 2, 390);
  });
}

export function billboard(title: string, image: CanvasImageSource | null, body?: { text: string; hue: string }) {
  return texture(1024, 720, (g, w, h) => {
    g.fillStyle = COLOR.ink;
    g.fillRect(0, 0, w, h);
    if (image) {
      g.drawImage(image, 14, 14, w - 28, h - 28 - 50);
      g.fillStyle = "rgba(5,7,13,.08)";
      g.fillRect(14, 14, w - 28, h - 78);
    }
    else if (body) {
      g.fillStyle = body.hue;
      g.fillRect(14, 14, w - 28, h - 78);
      g.fillStyle = COLOR.jasmine;
      g.textBaseline = "alphabetic";
      g.font = font(800, 92);
      const y = wrap(g, title, 64, 150, w - 128, 94);
      g.font = font(500, 42);
      wrap(g, body.text, 64, y + 4, w - 128, 54);
    }
    g.fillStyle = COLOR.jasmine;
    g.textAlign = "center";
    g.textBaseline = "middle";
    fitText(g, title, 700, 34, w - 60);
    g.fillText(title, w / 2, h - 32);
  });
}

/** The season ticket. `punched` runs from 0 to the number of years. */
export function drawTicket(g: CanvasRenderingContext2D, w: number, h: number, punched: number) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = COLOR.jasmine;
  g.beginPath();
  g.roundRect(0, 0, w, h, 26);
  g.fill();
  g.fillStyle = COLOR.silk;
  g.beginPath();
  g.roundRect(0, 0, w, 112, [26, 26, 0, 0]);
  g.fill();
  g.fillStyle = COLOR.zari;
  g.fillRect(0, 112, w, 8);
  // temple border, as on a Kanchipuram sari
  for (let x = 0; x < w; x += 32) {
    g.beginPath();
    g.moveTo(x, 120);
    g.lineTo(x + 16, 140);
    g.lineTo(x + 32, 120);
    g.fill();
  }
  g.textBaseline = "middle";
  g.fillStyle = COLOR.jasmine;
  g.font = font(700, 44);
  g.textAlign = "left";
  g.fillText("ROSHAN EXPRESS", 44, 60);
  g.textAlign = "right";
  g.fillText("SEASON TICKET", w - 44, 60);
  g.fillStyle = "#2a1019";
  g.textAlign = "left";
  g.font = font(800, 92);
  g.fillText("Samuel Roshan", 44, 244);
  g.font = font(600, 40);
  g.fillStyle = COLOR.silk;
  g.fillText("B.Tech, AI & Data Science", 44, 366);
  g.textAlign = "right";
  g.fillText("Trichy  to  Chennai", w - 44, 366);
  g.strokeStyle = "#d9c39a";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(44, 410);
  g.lineTo(w - 44, 410);
  g.stroke();
  const years = ["2022", "2023", "2024", "2025", "2026"];
  const step = (w - 88) / years.length;
  g.textAlign = "center";
  years.forEach((y, i) => {
    const x = 44 + step * (i + 0.5);
    g.fillStyle = "#2a1019";
    g.font = font(700, 38);
    g.fillText(y, x, 452);
    if (i < punched) {
      g.save();
      g.globalCompositeOperation = "destination-out";
      star(g, x, 522, 25);
      g.restore();
    } else {
      g.strokeStyle = "#b99a62";
      star(g, x, 522, 25, true);
    }
  });
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, line = false) {
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const q = i % 2 ? r : r * 0.66;
    g[i ? "lineTo" : "moveTo"](x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
  if (line) g.stroke();
  else g.fill();
}

const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** A repeating strip of the city at night, seen from the moving train. */
export function cityStrip(seed: number) {
  const t = texture(2048, 512, (g, w, h) => {
    const r = rand(seed);
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#080d1f");
    sky.addColorStop(1, "#24304f");
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; ) {
      const bw = 70 + r() * 130;
      const bh = 120 + r() * 300;
      g.fillStyle = `hsl(${225 + r() * 25} 28% ${9 + r() * 7}%)`;
      g.fillRect(x, h - bh, Math.min(bw, w - x), bh);
      for (let yy = h - bh + 16; yy < h - 20; yy += 26)
        for (let xx = x + 12; xx < Math.min(x + bw, w) - 18; xx += 24)
          if (r() > 0.55) {
            g.fillStyle = r() > 0.2 ? `rgba(255,205,130,${0.35 + r() * 0.6})` : "rgba(140,225,230,.6)";
            g.fillRect(xx, yy, 12, 14);
          }
      x += bw + r() * 26;
    }
    for (let i = 0; i < 9; i++) palm(g, r() * w, h, 150 + r() * 90, "#050910");
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function palm(g: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = size * 0.05;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + size * 0.06, y - size * 0.5, x + size * 0.12, y - size);
  g.stroke();
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.98 + (i / 8) * 1.04);
    const tx = x + size * 0.12 + Math.cos(a) * size * 0.46;
    const ty = y - size + Math.sin(a) * size * 0.28 + size * 0.14;
    g.beginPath();
    g.moveTo(x + size * 0.12, y - size);
    g.quadraticCurveTo(x + size * 0.12 + Math.cos(a) * size * 0.26, y - size * 1.16 + Math.sin(a) * size * 0.12, tx, ty);
    g.quadraticCurveTo(x + size * 0.12 + Math.cos(a) * size * 0.2, y - size * 1.04, x + size * 0.12, y - size);
    g.fill();
  }
}

/* Landmarks, one per stop. Each is a 2048 x 700 transparent strip standing on the ground line. */
type Scene = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function windows(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, nx: number, ny: number, color: string, arch = false) {
  g.fillStyle = color;
  const cw = w / nx;
  const ch = h / ny;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const ww = cw * 0.44;
      const hh = ch * 0.58;
      g.beginPath();
      g.roundRect(x + cw * (i + 0.28), y + ch * (j + 0.22), ww, hh, arch ? [ww / 2, ww / 2, 0, 0] : 1);
      g.fill();
    }
}

/** Chennai Central: red brick, white bands and the clock tower. */
const central: Scene = (g, w, h) => {
  const red = "#8f2a22";
  const trim = "#f3dfc0";
  const block = (x: number, bw: number, bh: number, nx: number, ny: number) => {
    g.fillStyle = red;
    g.fillRect(x, h - bh, bw, bh);
    g.fillStyle = trim;
    g.fillRect(x - 6, h - bh - 8, bw + 12, 12);
    g.fillRect(x, h - bh / 2, bw, 6);
    windows(g, x, h - bh + 14, bw, bh - 22, nx, ny, "#ffd58a", true);
  };
  block(180, 1700, 190, 34, 2);
  for (const x of [260, 640, 1300, 1700]) {
    block(x, 110, 290, 2, 3);
    g.fillStyle = red;
    g.beginPath();
    g.moveTo(x - 8, h - 296);
    g.lineTo(x + 55, h - 390);
    g.lineTo(x + 118, h - 296);
    g.fill();
  }
  block(950, 150, 470, 2, 5);
  g.fillStyle = trim;
  g.beginPath();
  g.arc(1025, h - 420, 42, 0, 7);
  g.fill();
  g.strokeStyle = "#2b1712";
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(1025, h - 448);
  g.lineTo(1025, h - 420);
  g.lineTo(1045, h - 410);
  g.stroke();
  g.fillStyle = red;
  g.beginPath();
  g.moveTo(938, h - 476);
  g.quadraticCurveTo(1025, h - 560, 1025, h - 660);
  g.quadraticCurveTo(1025, h - 560, 1112, h - 476);
  g.fill();
};

/** The IT corridor: glass towers and the flyover. */
const corridor: Scene = (g, w, h) => {
  const r = rand(77);
  for (let i = 0; i < 17; i++) {
    const bw = 90 + r() * 70;
    const bh = 180 + r() * 360;
    const x = 30 + i * 118;
    const grad = g.createLinearGradient(x, h - bh, x + bw, h);
    grad.addColorStop(0, "#12636e");
    grad.addColorStop(1, "#0a2c3b");
    g.fillStyle = grad;
    g.fillRect(x, h - bh, bw, bh);
    windows(g, x + 4, h - bh + 10, bw - 8, bh - 20, 5, Math.floor(bh / 26), r() > 0.5 ? "rgba(140,240,235,.75)" : "rgba(255,214,140,.7)");
  }
  flyover(g, w, h, "#0c1c27", "#ffcf6b");
};

function flyover(g: CanvasRenderingContext2D, w: number, h: number, deck: string, light: string) {
  g.fillStyle = deck;
  g.fillRect(0, h - 130, w, 34);
  for (let x = 90; x < w; x += 260) g.fillRect(x, h - 100, 40, 100);
  g.fillStyle = light;
  for (let x = 30; x < w; x += 90) {
    g.fillRect(x, h - 174, 4, 44);
    g.beginPath();
    g.arc(x + 2, h - 176, 9, 0, 7);
    g.fill();
  }
}

/** Accounts and paper: a street of shops under a purple evening. */
const bazaar: Scene = (g, w, h) => {
  const r = rand(31);
  const names = ["BILLS", "INVOICE", "ACCOUNTS", "LEDGER", "INCOME", "TALLY", "EXPENSES", "ORDERS"];
  for (let i = 0; i < 9; i++) {
    const x = 20 + i * 226;
    const bh = 240 + r() * 180;
    g.fillStyle = `hsl(${280 + r() * 40} 26% ${20 + r() * 10}%)`;
    g.fillRect(x, h - bh, 212, bh);
    windows(g, x + 8, h - bh + 14, 196, bh - 170, 4, Math.max(2, Math.floor((bh - 170) / 44)), "#ffc879");
    g.fillStyle = ["#0f8f95", "#7a1238", "#c9771b"][i % 3];
    g.fillRect(x, h - 146, 212, 52);
    g.fillStyle = COLOR.jasmine;
    g.textAlign = "center";
    g.textBaseline = "middle";
    fitText(g, names[i % names.length], 700, 36, 190);
    g.fillText(names[i % names.length], x + 106, h - 118);
    g.fillStyle = "#ffe0a3";
    g.fillRect(x + 14, h - 90, 184, 90);
  }
};

/** Rockfort, Trichy. */
const rockfort: Scene = (g, w, h) => {
  g.fillStyle = "#5b3a4b";
  g.beginPath();
  g.moveTo(480, h);
  g.bezierCurveTo(560, h - 300, 700, h - 380, 860, h - 440);
  g.bezierCurveTo(1000, h - 500, 1180, h - 470, 1290, h - 330);
  g.bezierCurveTo(1400, h - 220, 1480, h - 120, 1580, h);
  g.fill();
  g.fillStyle = "#74495b";
  g.beginPath();
  g.moveTo(860, h - 440);
  g.bezierCurveTo(1000, h - 500, 1180, h - 470, 1290, h - 330);
  g.bezierCurveTo(1180, h - 390, 1000, h - 380, 860, h - 440);
  g.fill();
  g.fillStyle = "#f1cf9b";
  g.fillRect(930, h - 540, 210, 74);
  windows(g, 930, h - 536, 210, 66, 9, 1, "#7a3b1d", true);
  g.fillRect(1000, h - 590, 70, 52);
  g.beginPath();
  g.moveTo(996, h - 590);
  g.lineTo(1035, h - 640);
  g.lineTo(1074, h - 590);
  g.fill();
  const r = rand(11);
  for (let i = 0; i < 26; i++) {
    const x = i * 80;
    const bh = 60 + r() * 100;
    g.fillStyle = `hsl(${335 + r() * 30} 22% ${20 + r() * 9}%)`;
    g.fillRect(x, h - bh, 84, bh);
    windows(g, x + 4, h - bh + 8, 74, bh - 12, 3, 2, "#ffcf83");
  }
};

const hills: Scene = (g, w, h) => {
  flyover(g, w, h, "#4a2114", "#ffe2a0");
  const r = rand(5);
  for (let i = 0; i < 14; i++) {
    const bh = 150 + r() * 260;
    const x = i * 150;
    g.fillStyle = `hsl(${14 + r() * 12} 44% ${20 + r() * 9}%)`;
    g.fillRect(x, h - bh, 120, bh);
    windows(g, x + 6, h - bh + 10, 108, bh - 16, 4, Math.floor(bh / 34), "#ffb86b");
  }
};

/** Paddy, palms and the Cauvery bridge. */
const cauvery: Scene = (g, w, h) => {
  g.fillStyle = "#3d6a62";
  g.fillRect(0, h - 90, w, 90);
  g.fillStyle = "#6fa39a";
  for (let i = 0; i < 60; i++) g.fillRect((i * 173) % w, h - 80 + ((i * 37) % 70), 90, 3);
  g.strokeStyle = "#26443f";
  g.lineWidth = 12;
  for (let x = 0; x < w; x += 256) {
    g.beginPath();
    g.arc(x + 128, h - 90, 116, Math.PI, 0);
    g.stroke();
    g.beginPath();
    for (let k = 1; k < 6; k++) {
      const xx = x + 12 + k * 38.6;
      g.moveTo(xx, h - 100);
      g.lineTo(xx, h - 100 - Math.sqrt(Math.max(0, 116 ** 2 - (xx - x - 128) ** 2)));
    }
    g.lineWidth = 5;
    g.stroke();
    g.lineWidth = 12;
  }
  g.fillStyle = "#26443f";
  g.fillRect(0, h - 104, w, 18);
  for (const [x, s] of [[120, 420], [210, 340], [720, 390], [1190, 440], [1300, 350], [1760, 410], [1900, 330]]) palm(g, x, h, s, "#1d3a35");
};

const fields: Scene = (g, w, h) => {
  g.fillStyle = "#5f8f4a";
  g.fillRect(0, h - 70, w, 70);
  g.fillStyle = "#82b05f";
  for (let i = 0; i < 40; i++) g.fillRect(i * 52, h - 66 + (i % 3) * 20, 40, 6);
  for (const [x, s] of [[60, 330], [420, 290], [930, 360], [1010, 300], [1500, 340], [1960, 300]]) palm(g, x, h, s, "#335a35");
};

/** Marina beach in the morning, with the lighthouse. */
const marina: Scene = (g, w, h) => {
  const sea = g.createLinearGradient(0, h - 190, 0, h - 50);
  sea.addColorStop(0, "#5fb4c4");
  sea.addColorStop(1, "#bfe9e2");
  g.fillStyle = sea;
  g.fillRect(0, h - 190, w, 150);
  g.fillStyle = "rgba(255,255,255,.75)";
  for (let i = 0; i < 46; i++) g.fillRect((i * 211) % w, h - 180 + ((i * 53) % 120), 60 + (i % 4) * 30, 3);
  g.fillStyle = "#efd6a4";
  g.fillRect(0, h - 56, w, 56);
  const x = 1890;
  g.beginPath();
  g.moveTo(x - 46, h - 30);
  g.lineTo(x - 34, h - 520);
  g.lineTo(x + 34, h - 520);
  g.lineTo(x + 46, h - 30);
  g.closePath();
  g.save();
  g.clip();
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? "#fff8ec" : "#c3342b";
    g.fillRect(x - 60, h - 520 + i * 62, 120, 62);
  }
  g.restore();
  g.fillStyle = "#c3342b";
  g.fillRect(x - 56, h - 540, 112, 22);
  g.fillStyle = "#ffe9a8";
  g.fillRect(x - 30, h - 590, 60, 50);
  g.fillStyle = "#c3342b";
  g.beginPath();
  g.moveTo(x - 44, h - 588);
  g.lineTo(x, h - 640);
  g.lineTo(x + 44, h - 588);
  g.fill();
  // catamarans pulled up on the sand
  for (const [bx, c] of [[250, "#0f8f95"], [520, "#c3342b"], [1130, "#2f62b5"], [1640, "#e08a1e"]] as const) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(bx - 90, h - 74);
    g.quadraticCurveTo(bx, h - 18, bx + 110, h - 84);
    g.quadraticCurveTo(bx, h - 46, bx - 90, h - 74);
    g.fill();
  }
  palm(g, 60, h - 20, 330, "#4b6b4f");
};

export const STOPS: { scene: Scene; sky: [string, string]; ground: string; light: number }[] = [
  { scene: central, sky: ["#0a1030", "#3c3f7d"], ground: "#141826", light: 0.75 },
  { scene: corridor, sky: ["#04202e", "#15697a"], ground: "#0d1c22", light: 0.75 },
  { scene: bazaar, sky: ["#1f1040", "#8d4a94"], ground: "#1d1428", light: 0.8 },
  { scene: rockfort, sky: ["#4b2452", "#ee8f6a"], ground: "#2c1c26", light: 0.85 },
  { scene: hills, sky: ["#b34a26", "#ffc266"], ground: "#4a2818", light: 0.95 },
  { scene: cauvery, sky: ["#7fb7c4", "#fbe3b6"], ground: "#4c7a4c", light: 1 },
  { scene: fields, sky: ["#6fbbe0", "#e8f6ef"], ground: "#6d9c52", light: 1 },
  { scene: marina, sky: ["#58b3e3", "#fff0cf"], ground: "#e2c794", light: 1 },
];

export const landmark = (s: Scene) => texture(2048, 700, (g, w, h) => s(g, w, h));

function commuter(g: CanvasRenderingContext2D, r: () => number, x: number, top: number, k: number, far: boolean) {
  const pick = <V,>(list: V[]) => list[Math.floor(r() * list.length)];
  const skin = far ? "#8d7462" : pick(["#6f4429", "#835233", "#5a3520", "#94613f"]);
  const hair = far ? "#4b4340" : "#17110e";
  const cloth = far ? pick(["#a9a39a", "#b39c88", "#93a2a1", "#b0a2ae"]) : pick(["#146f74", "#9b2f28", "#c4852a", "#2c4a7c", "#693778", "#2b6a45", "#d9d3c4", "#7a1238"]);
  const kind = Math.floor(r() * 5); // 0,1 short hair, 2 plait with jasmine, 3 bun, 4 moustache or beard
  const side = r() > 0.5 ? 1 : -1;
  const at = (dx: number, dy: number): [number, number] => [x + dx * k, top + dy * k];
  const shape = (color: string, draw: () => void) => {
    g.fillStyle = color;
    g.beginPath();
    draw();
    g.fill();
  };
  g.lineCap = "round";
  if (r() > 0.66) {
    // holding on
    g.strokeStyle = cloth;
    g.lineWidth = 24 * k;
    g.beginPath();
    g.moveTo(...at(side * 40, 92));
    g.quadraticCurveTo(...at(side * 62, 58), ...at(side * 56, 20));
    g.stroke();
    g.strokeStyle = skin;
    g.lineWidth = 14 * k;
    g.beginPath();
    g.moveTo(...at(side * 56, 16));
    g.lineTo(x + side * 50 * k, 178);
    g.stroke();
  }
  shape(cloth, () => {
    g.moveTo(...at(-20, 62));
    g.bezierCurveTo(...at(-52, 68), ...at(-62, 84), ...at(-64, 130));
    g.lineTo(...at(-62, 340));
    g.lineTo(...at(62, 340));
    g.lineTo(...at(64, 130));
    g.bezierCurveTo(...at(62, 84), ...at(52, 68), ...at(20, 62));
  });
  shape(skin, () => g.roundRect(x - 13 * k, top + 34 * k, 26 * k, 38 * k, 11 * k));
  if (kind === 2 || kind === 3) {
    // the fall of a sari over the shoulder
    shape(far ? "#8f8a84" : pick(["#e8b64c", "#d0496a", "#35a08f"]), () => {
      g.moveTo(...at(-side * 22, 62));
      g.lineTo(...at(-side * 52, 74));
      g.lineTo(...at(side * 44, 330));
      g.lineTo(...at(side * 62, 262));
    });
  } else shape(far ? "#c9c3ba" : "rgba(255,255,255,.55)", () => {
    g.moveTo(...at(-15, 60));
    g.lineTo(...at(0, 82));
    g.lineTo(...at(15, 60));
    g.lineTo(...at(0, 70));
  });
  shape(skin, () => g.ellipse(x, top + 16 * k, 25 * k, 31 * k, 0, 0, 7));
  shape(hair, () => {
    g.moveTo(...at(-27, 18));
    g.bezierCurveTo(...at(-34, -28), ...at(34, -28), ...at(27, 18));
    g.bezierCurveTo(...at(22, -2), ...at(side * 12, -4), ...at(-side * 4, -6));
    g.bezierCurveTo(...at(-20, -4), ...at(-24, 4), ...at(-27, 18));
  });
  if (kind === 2) {
    shape(hair, () => g.roundRect(x + side * 24 * k - 8 * k, top + 6 * k, 16 * k, 120 * k, 8 * k));
    if (!far) for (let i = 0; i < 6; i++) shape("#fff8ea", () => g.arc(x + side * (17 + (i % 3) * 7) * k, top + (24 + Math.floor(i / 3) * 8) * k, 4.6 * k, 0, 7));
  } else if (kind === 3) shape(hair, () => g.arc(x + side * 24 * k, top - 10 * k, 13 * k, 0, 7));
  else if (kind === 4 && !far) {
    shape(hair, () => g.ellipse(x, top + 27 * k, 12 * k, 4 * k, 0, 0, 7));
    if (r() > 0.5) shape(hair, () => {
      g.moveTo(...at(-23, 24));
      g.quadraticCurveTo(...at(0, 66), ...at(23, 24));
      g.quadraticCurveTo(...at(0, 42), ...at(-23, 24));
    });
  }
  if (!far && r() > 0.55) {
    // a phone in the hand
    shape(skin, () => g.arc(x - side * 22 * k, top + 142 * k, 11 * k, 0, 7));
    shape("#0d0f14", () => g.roundRect(x - side * 22 * k - 9 * k, top + 112 * k, 18 * k, 32 * k, 3));
    shape("#bfe9f2", () => g.rect(x - side * 22 * k - 6 * k, top + 116 * k, 12 * k, 22 * k));
  }
}

/** Passengers and lit windows of the train passing on the next track. */
export function passingCar(label: string, seed: number) {
  const led = ledBoard([{ text: label.toUpperCase(), rows: 20 }], 2);
  return texture(1024, 512, (g, w, h) => {
    const r = rand(seed * 991 + 7);
    g.fillStyle = "#c9cdd2";
    g.fillRect(0, 0, w, h);
    g.fillStyle = COLOR.silk;
    g.fillRect(0, h - 74, w, 74);
    g.fillStyle = COLOR.zari;
    g.fillRect(0, h - 84, w, 10);
    g.fillStyle = "#0b0d12";
    g.beginPath();
    g.roundRect(56, 26, w - 112, h - 138, 40);
    g.fill();
    g.save();
    g.beginPath();
    g.roundRect(70, 40, w - 140, h - 166, 30);
    g.clip();
    g.fillStyle = "#d9d3bf";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#8f9498";
    g.fillRect(0, 170, w, 9);
    // the ones further in are paler and out of focus
    g.filter = `blur(${5 * detail}px)`;
    for (let i = 0; i < 7; i++) commuter(g, r, 150 + i * 122 + r() * 60, 236 + r() * 34, 0.82, true);
    g.filter = "none";
    for (let i = 0; i < 6; i++) commuter(g, r, 130 + i * 152 + r() * 66, 226 + r() * 46, 1, false);
    // lit from above
    const fall = g.createLinearGradient(0, 160, 0, h - 100);
    fall.addColorStop(0, "rgba(255,248,230,.16)");
    fall.addColorStop(0.35, "rgba(10,12,24,0)");
    fall.addColorStop(1, "rgba(10,12,24,.62)");
    g.fillStyle = fall;
    g.fillRect(0, 160, w, h);
    const lw = Math.min(w - 170, 118 * led.aspect);
    g.fillStyle = "#090806";
    g.fillRect(0, 34, w, 128);
    g.drawImage(led.tex.image as HTMLCanvasElement, w / 2 - lw / 2, 38, lw, 118);
    g.restore();
  });
}

/** The train from outside, one coach long: the same bands and windows as the real coach. */
export function coachSide(led: string) {
  const name = ledBoard([{ text: led, rows: 17 }], 2);
  return texture(2048, 485, (g, w, h) => {
    const m = h / 3.55; // pixels to a metre; the skin runs from -0.75 to 2.8
    const y = (v: number) => (2.8 - v) * m;
    const x = (v: number) => (v + 7.5) * (w / 15);
    const body = g.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, "#6f757c");
    body.addColorStop(0.16, "#c3c8cd");
    body.addColorStop(0.6, "#9da3a9");
    body.addColorStop(1, "#4d5258");
    g.fillStyle = body;
    g.fillRect(0, 0, w, h);
    for (const [v, t, c] of [[0.62, 0.3, COLOR.silk], [0.8, 0.06, COLOR.zari], [2.32, 0.16, COLOR.peacock]] as const) {
      g.fillStyle = c;
      g.fillRect(0, y(v + t / 2), w, t * m);
    }
    for (const c of [-3.9, 3.9]) {
      g.fillStyle = "#24262b";
      g.beginPath();
      g.roundRect(x(c - 1.76), y(2.04), 3.52 * (w / 15), 1.04 * m, 20);
      g.fill();
      const glass = g.createLinearGradient(0, y(1.98), 0, y(1.06));
      glass.addColorStop(0, "#fffaf0");
      glass.addColorStop(0.35, "#e9dfc9");
      glass.addColorStop(1, "#5e6d72");
      g.fillStyle = glass;
      g.beginPath();
      g.roundRect(x(c - 1.68), y(1.98), 3.36 * (w / 15), 0.92 * m, 16);
      g.fill();
    }
    for (const s of [-0.76, 0.01]) {
      g.fillStyle = "#b7bcc1";
      g.fillRect(x(s), y(2.02), 0.75 * (w / 15), 2 * m);
      g.fillStyle = "#efe6d2";
      g.beginPath();
      g.roundRect(x(s + 0.13), y(1.86), 0.49 * (w / 15), 0.86 * m, 8);
      g.fill();
    }
    g.fillStyle = "#1b1d22";
    g.fillRect(x(-7.5), 0, 5, h);
    g.fillRect(x(0) - 2, y(2.02), 4, 2 * m);
    const lw = 0.34 * m * name.aspect;
    g.drawImage(name.tex.image as HTMLCanvasElement, w / 2 - lw / 2, y(2.73), lw, 0.34 * m);
  });
}

/** The face of the train. */
export function trainFront() {
  const name = ledBoard([{ text: "ROSHAN EXPRESS", rows: 17 }], 2);
  return texture(900, 1072, (g, w, h) => {
    const body = g.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, "#5b6067");
    body.addColorStop(0.25, "#8b9198");
    body.addColorStop(1, "#33373d");
    g.fillStyle = body;
    g.beginPath();
    g.roundRect(0, 0, w, h, [110, 110, 34, 34]);
    g.fill();
    g.fillStyle = "#0a0c11";
    g.beginPath();
    g.roundRect(66, 210, w - 132, 390, 54);
    g.fill();
    const sheen = g.createLinearGradient(0, 210, w, 600);
    sheen.addColorStop(0, "rgba(180,210,230,.28)");
    sheen.addColorStop(0.45, "rgba(180,210,230,.02)");
    g.fillStyle = sheen;
    g.beginPath();
    g.roundRect(66, 210, w - 132, 390, 54);
    g.fill();
    g.fillStyle = "#23262c";
    g.fillRect(w / 2 - 7, 210, 14, 390);
    g.fillStyle = COLOR.silk;
    g.fillRect(0, 650, w, 92);
    g.fillStyle = COLOR.zari;
    g.fillRect(0, 634, w, 18);
    g.fillStyle = COLOR.peacock;
    g.fillRect(0, 760, w, 26);
    const lh = (w - 170) / name.aspect;
    g.drawImage(name.tex.image as HTMLCanvasElement, 85, 108, w - 170, lh);
  });
}

/** What the train's side turns into when it goes too fast to see: its own bands, smeared. */
export function rushing(seed: number) {
  const t = texture(2048, 512, (g, w, h) => {
    const r = rand(seed);
    const y = (v: number) => ((2.75 - v) / 3.1) * h;
    const band = (from: number, to: number, color: string, count: number, thin: number, thick: number, a: number) => {
      for (let i = 0; i < count; i++) {
        const v = from + r() * (to - from);
        const x = r() * w;
        const len = 500 + r() * 1500;
        for (const off of [0, -w]) {
          const grd = g.createLinearGradient(x + off, 0, x + off + len, 0);
          grd.addColorStop(0, `rgba(${color},0)`);
          grd.addColorStop(0.5, `rgba(${color},${a * (0.5 + r() * 0.5)})`);
          grd.addColorStop(1, `rgba(${color},0)`);
          g.fillStyle = grd;
          g.fillRect(x + off, y(v), len, thin + r() * (thick - thin));
        }
      }
    };
    const solid = (from: number, to: number, stops: [number, string][]) => {
      const grd = g.createLinearGradient(0, y(to), 0, y(from));
      for (const [k, c] of stops) grd.addColorStop(k, c);
      g.fillStyle = grd;
      g.fillRect(0, y(to), w, y(from) - y(to));
    };
    solid(-0.35, 2.75, [[0, "rgba(120,130,150,.5)"], [0.5, "rgba(110,118,135,.55)"], [1, "rgba(30,34,46,.4)"]]);
    solid(1.0, 2.05, [[0, "rgba(255,244,222,.15)"], [0.25, "rgba(255,247,232,.95)"], [0.75, "rgba(255,240,214,.8)"], [1, "rgba(255,240,214,.1)"]]);
    solid(0.45, 0.78, [[0, "rgba(176,10,66,.96)"], [1, "rgba(112,8,46,.95)"]]);
    solid(0.78, 0.84, [[0, "rgba(255,206,96,1)"], [1, "rgba(255,206,96,1)"]]);
    solid(2.26, 2.4, [[0, "rgba(40,196,190,.85)"], [1, "rgba(24,150,155,.85)"]]);
    solid(0.12, 0.17, [[0, "rgba(255,250,238,.9)"], [1, "rgba(255,250,238,.9)"]]);
    band(0.95, 2.1, "255,252,244", 46, 3, 16, 0.75);
    band(-0.3, 0.45, "200,214,240", 26, 1, 5, 0.5);
    band(2.1, 2.7, "255,232,190", 18, 1, 5, 0.6);
    band(0.4, 0.9, "255,90,130", 8, 1, 4, 0.4);
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Rain on the outside of the glass. */
export const rain = () =>
  texture(1536, 560, (g, w, h) => {
    const r = rand(4242);
    for (let i = 0; i < 1100; i++) {
      const size = 0.5 + r() * r() * 2.4;
      const [x, y] = [r() * w, r() * h];
      g.fillStyle = `rgba(214,232,245,${0.1 + r() * 0.3})`;
      g.beginPath();
      g.ellipse(x, y, size, size * (1 + r() * 0.7), 0, 0, 7);
      g.fill();
      if (size > 2.3) {
        g.fillStyle = "rgba(255,255,255,.5)";
        g.fillRect(x - size * 0.4, y - size * 0.7, 1.4, 1.4);
        g.strokeStyle = "rgba(200,222,238,.07)";
        g.lineWidth = size * 0.8;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 2 - r() * 4, y - 20 - r() * 70);
        g.stroke();
      }
    }
  });

export type Floater = "bubble" | "mail" | "paper" | "kite" | "bird" | "spark" | "car";
/** Small things that move about at the stops. */
export function floater(kind: Floater) {
  return texture(192, 192, (g) => {
    g.lineJoin = g.lineCap = "round";
    if (kind === "bubble") {
      g.fillStyle = "#1fae8f";
      g.beginPath();
      g.roundRect(18, 44, 156, 92, 24);
      g.fill();
      g.beginPath();
      g.moveTo(44, 130);
      g.lineTo(36, 164);
      g.lineTo(82, 132);
      g.fill();
      g.fillStyle = "#e9fff7";
      g.fillRect(42, 70, 104, 9);
      g.fillRect(42, 94, 70, 9);
    } else if (kind === "mail") {
      g.fillStyle = "#fff6e3";
      g.fillRect(26, 50, 140, 94);
      g.strokeStyle = "#a07a3a";
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(28, 54);
      g.lineTo(96, 106);
      g.lineTo(164, 54);
      g.stroke();
    } else if (kind === "paper") {
      g.fillStyle = "#fdf9ef";
      g.fillRect(40, 14, 112, 164);
      g.fillStyle = "#7a1238";
      g.fillRect(40, 14, 112, 24);
      g.fillStyle = "#b9ac9b";
      for (let i = 0; i < 6; i++) g.fillRect(54, 56 + i * 16, i % 2 ? 52 : 78, 6);
      g.fillStyle = "#0f8f95";
      g.fillRect(100, 152, 40, 12);
    } else if (kind === "kite") {
      const half = (c: string, x: number) => {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(96, 10);
        g.lineTo(x, 70);
        g.lineTo(96, 142);
        g.fill();
      };
      half("#c3342b", 38);
      half("#ffc23d", 154);
      g.strokeStyle = "#7a1238";
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(96, 142);
      g.quadraticCurveTo(120, 160, 94, 172);
      g.quadraticCurveTo(82, 180, 100, 190);
      g.stroke();
    } else if (kind === "bird") {
      g.strokeStyle = "#1d2430";
      g.lineWidth = 11;
      g.beginPath();
      g.moveTo(12, 78);
      g.quadraticCurveTo(58, 52, 96, 104);
      g.quadraticCurveTo(134, 52, 180, 78);
      g.stroke();
    } else {
      const warm = kind === "spark";
      const spots = warm ? [[96, 96, 90, "255,190,90"]] : [[60, 96, 54, "255,244,214"], [136, 96, 44, "255,80,70"]];
      for (const [x, y, rad, c] of spots as [number, number, number, string][]) {
        const grd = g.createRadialGradient(x, y, 0, x, y, rad);
        grd.addColorStop(0, `rgba(${c},1)`);
        grd.addColorStop(0.2, `rgba(${c},.6)`);
        grd.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = grd;
        g.fillRect(0, 0, 192, 192);
      }
    }
  });
}

export const chainTag = () =>
  texture(640, 200, (g, w, h) => {
    g.fillStyle = "#cf2a2a";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff6e3";
    g.textAlign = "center";
    g.textBaseline = "middle";
    fitText(g, "PULL", 800, 120, w - 90);
    g.fillText("PULL", w / 2, h / 2 + 8);
  });

/** What moves at each stop, in the order of STOPS. */
export const LIFE: Floater[][] = [["bubble", "mail"], ["car"], ["paper"], ["kite", "bird"], ["spark"], ["bird"], ["kite", "bird"], ["bird", "kite"]];
