"use client";

import { useEffect, useRef, useState } from "react";
import personal from "@/data/personal.json";
import experience from "@/data/experience.json";
import projects from "@/data/projects.json";
import social from "@/data/social.json";
import type { RideData } from "./scene";

const stops = projects.filter((p) => p.stop);
const boards = projects.filter((p) => p.board);
const jobs = [
  experience.find((e) => e.company.startsWith("Judah"))!,
  experience.find((e) => e.company === "Freelance")!,
  experience.find((e) => e.company === "ModofX")!,
];

/** The words shown on the passing train, in order. */
const skillGroups = [
  { name: "AI", items: ["AI Agents", "RAG", "LLMs", "LangChain"] },
  { name: "Machine learning", items: ["PyTorch", "TensorFlow"] },
  { name: "Full-stack", items: ["Python", "TypeScript", "React", "Next.js", "FastAPI"] },
  { name: "Data and servers", items: ["PostgreSQL", "Redis", "Docker", "CI/CD"] },
];
const skills = skillGroups.flatMap((g) => g.items);

const FIRST_STOP = 6;
const OPEN_SOURCE = FIRST_STOP + stops.length;
const CHAIN = OPEN_SOURCE + 1;
const CONTACT = CHAIN + 1;

/** Scroll length of each chapter, in screens. */
const lengths = [2.4, 2.8, 1.8, 1.8, 1.8, 4.4, ...stops.map(() => 1.6), 1.7, 1.9, 1.7];
/** How long the train takes over each chapter when it rides by itself, in seconds. */
const seconds = [7, 11.5, 6.5, 6.5, 6.5, 19, ...stops.map(() => 5.6), 6, 6.5, 4];

/** When each panel is fully visible, as a part of its chapter. */
const windowOf = (i: number): [number, number] =>
  i === 0 ? [-1, 0.26] : i === 1 ? [0.44, 0.78] : i < 5 ? [0.24, 0.76] : i === 5 ? [0.1, 0.9] : i === CHAIN ? [0.1, 0.72] : i === CONTACT ? [0.08, 9] : [0.03, 0.66];

/** How long the train may take to arrive before the ordinary page opens, in milliseconds; the train then joins when it can. */
const PATIENCE = 12000;
/** The same when this file never starts, as on an old phone browser. Plain, so that any browser can run it. */
const rescue = `setTimeout(function(){var r=document.querySelector(".ride");if(r&&!r.hasAttribute("data-live"))r.className="ride still"},${PATIENCE})`;

/** What the ticket examiner says, and from when to when. */
const lines = [
  { from: 1.17, to: 1.36, en: "Ticket, please." },
  { from: 1.88, to: 2.12, en: "Come, this way." },
];

const ids: Record<number, string> = { 1: "about", 2: "experience", 5: "skills", [FIRST_STOP]: "projects", [CONTACT]: "contact" };
const menu = [
  ["About", "about"],
  ["Experience", "experience"],
  ["Skills", "skills"],
  ["Projects", "projects"],
  ["Timetable", "timetable"],
  ["Contact", "contact"],
];
const lineNames = [...stops.map((s) => s.title), "Open source", "Your project"];

/** Scrolls to the point of a chapter where its text can be read. */
function go(chapter: HTMLElement) {
  const i = Number(chapter.dataset.chapter);
  const [a, b] = windowOf(i);
  const t = i === 0 ? 0 : i === 5 ? 0.13 : i === CONTACT ? 0.2 : (a + Math.min(1, b)) / 2;
  const still = chapter.closest(".still");
  window.scrollTo({ top: chapter.offsetTop + (still ? -80 : chapter.offsetHeight * t), behavior: still ? "auto" : "smooth" });
}

export default function Ride() {
  const root = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<"ride" | "still">("ride");
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [awake, setAwake] = useState(false);
  const [riding, setRiding] = useState(false);
  const [boarding, setBoarding] = useState(false);
  const [note, setNote] = useState("");
  const control = useRef({ play: () => {}, stop: () => {}, tug: () => {}, board: () => {} });

  useEffect(() => {
    const el = root.current!;
    // the ordinary page is open and the train is not: from the start if this script came late
    let plain = el.classList.contains("still");
    if (plain) queueMicrotask(() => setMode("still"));
    el.dataset.live = "";
    // the address with #check says on the page itself how the train got on, for a phone without developer tools
    const report = (what: string) => {
      if (location.hash === "#check") queueMicrotask(() => setNote(`${what}, ${(performance.now() / 1000).toFixed(1)} s`));
    };
    const chapters = [...el.querySelectorAll<HTMLElement>("[data-chapter]")];
    const panels = chapters.map((c) => c.querySelector<HTMLElement>(".panel")!);
    const words = [...el.querySelectorAll<HTMLElement>("[data-skill]")];
    const links = [...el.querySelectorAll<HTMLElement>("[data-menu]")];
    const dots = [...el.querySelectorAll<HTMLElement>("[data-dot]")];
    const line = el.querySelector<HTMLElement>(".route")!;
    const says = [...el.querySelectorAll<HTMLElement>("[data-say]")];
    let ride: ReturnType<typeof import("./scene").createRide> | null = null;
    let stopped = false;
    let arrived = false;

    // someone who already scrolls or presses a key does not want it to move by itself
    let touched = false;
    const noted = () => (touched = true);
    ["wheel", "touchstart", "keydown"].forEach((h) => window.addEventListener(h, noted, { once: true, passive: true }));

    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const probe = document.createElement("canvas");
    if (calm || !(probe.getContext("webgl2") || probe.getContext("webgl"))) {
      // no 3D here: the same content as an ordinary page
      report(calm ? "This phone asks for less motion" : "No 3D on this browser");
      queueMicrotask(() => setMode("still"));
      return;
    }

    const progress = () => {
      const y = window.scrollY;
      let i = chapters.findIndex((c) => y < c.offsetTop + c.offsetHeight);
      if (i < 0) i = chapters.length - 1;
      return i + Math.min(0.999, Math.max(0, (y - chapters[i].offsetTop) / chapters[i].offsetHeight));
    };
    const bar = el.querySelector<HTMLElement>(".bar")!;
    const read = () => {
      const end = chapters[chapters.length - 1];
      bar.toggleAttribute("data-solid", window.scrollY > end.offsetTop + end.offsetHeight - 80);
      ride?.set(progress());
      if (arrived) ride?.pause(plain || window.scrollY > end.offsetTop + end.offsetHeight);
    };

    let lit = false;
    let waiting = false; // to set off by itself once the station is lit
    let skillAt: typeof import("./scene").skillAt | null = null;
    const show = (u: number, time = 0) => {
      if (time > 3.2 && !lit) {
        lit = true;
        setAwake(true);
      }
      if (time > 6.4 && waiting) {
        waiting = false;
        if (!touched && document.visibilityState === "visible" && window.scrollY < 10) play();
      }
      panels.forEach((p, i) => {
        const [a, b] = windowOf(i);
        const t = u - i;
        const o = Math.min(1, Math.max(0, Math.min((t - a + 0.08) / 0.08, (b + 0.08 - t) / 0.08)));
        // painted once, unseen, in the dark at the start, so no panel stutters when it first shows
        p.style.opacity = String(time < 0.6 ? Math.max(o, 0.004) : o);
        p.style.setProperty("--shift", `${(1 - o) * (t < a ? 22 : -22)}px`);
        p.toggleAttribute("data-on", o > 0.5);
      });
      says.forEach((p, i) => {
        const o = Math.min(1, Math.max(0, Math.min((u - lines[i].from) / 0.04, (lines[i].to - u) / 0.04)));
        p.style.opacity = String(o);
        p.style.setProperty("--shift", `${(1 - o) * 18}px`);
      });
      if (skillAt && u > 4.9 && u < 6.1) {
        const k = Math.round(skillAt(u, skills.length));
        words.forEach((w, i) => w.toggleAttribute("data-on", i === k));
      }
      const at = u < 1 ? "" : u < 2 ? "about" : u < 5 ? "experience" : u < 6 ? "skills" : u < CHAIN ? "projects" : "contact";
      links.forEach((l) => l.toggleAttribute("data-on", l.dataset.menu === at));
      const v = u - FIRST_STOP;
      const k = Math.min(stops.length, Math.floor(v));
      const f = Math.min(1, Math.max(0, (v - k - 0.68) / (k < stops.length ? 0.32 : 1.34)));
      const s = Math.max(0, Math.min(lineNames.length - 1, k + f));
      // out of the way while the chain hangs down
      const chain = Math.min(1, Math.max(0, Math.min((u - CHAIN) / 0.08, (CHAIN + 0.86 - u) / 0.08)));
      line.style.opacity = String(Math.min(1, Math.max(0, (u - FIRST_STOP + 0.12) / 0.1)) * (1 - chain));
      line.toggleAttribute("data-on", u > FIRST_STOP - 0.05);
      line.style.setProperty("--at", String(s / (lineNames.length - 1)));
      dots.forEach((d, i) => {
        d.toggleAttribute("data-past", i <= s + 0.01);
        d.toggleAttribute("data-on", i === Math.round(s));
      });
    };
    show(progress());

    // riding by itself: scrolls at the pace of each chapter until the visitor takes over
    let auto = 0;
    let first: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      if (auto) cancelAnimationFrame(auto);
      auto = 0;
      setRiding(false);
    };
    const small = matchMedia("(max-width: 860px), (max-aspect-ratio: 13/20)");
    /** Pixels a second: on a phone, where the words fill half the screen, slow enough to read them. */
    const pace = () => {
      const u = progress();
      const i = Math.min(chapters.length - 1, Math.floor(u));
      const usual = chapters[i].offsetHeight / seconds[i];
      const [a, b] = windowOf(i);
      if (!small.matches || i === 0 || u - i < a || u - i > b) return usual;
      const reading = panels[i].textContent!.split(/\s+/).length / 4 + 1;
      return Math.min(usual, (chapters[i].offsetHeight * (Math.min(1, b) - a)) / reading);
    };
    const play = () => {
      stop();
      const end = chapters[CONTACT].offsetTop + chapters[CONTACT].offsetHeight * 0.3;
      if (window.scrollY >= end - 4) {
        window.scrollTo(0, 0);
        ride?.set(0, true);
      }
      let y = window.scrollY;
      let speed = 0;
      let last = performance.now();
      const step = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        speed += (pace() - speed) * (1 - Math.exp(-dt * 2.2));
        y += speed * dt;
        window.scrollTo(0, y);
        if (y >= end) return stop();
        auto = requestAnimationFrame(step);
      };
      auto = requestAnimationFrame(step);
      setRiding(true);
    };
    const takeOver = (e: Event) => {
      if (!(e.target as HTMLElement).closest?.("[data-ride]")) stop();
    };
    // the train is ready after all, behind the ordinary page
    const board = () => {
      plain = false;
      setBoarding(false);
      setReady(true);
      setMode("ride");
      waiting = true;
      touched = false;
      first = setTimeout(() => setAwake(true), 5000);
      requestAnimationFrame(() => {
        window.scrollTo(0, 0);
        ride?.set(0, true);
        read();
      });
    };
    control.current = { play, stop, tug: () => ride?.tug(), board };
    const hands = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    hands.forEach((h) => window.addEventListener(h, takeOver, { passive: true }));

    const fit = () => ride?.room(panels[1].offsetTop / window.innerHeight);
    const onResize = () => {
      ride?.resize();
      fit();
      read();
    };
    const onFocus = (e: FocusEvent) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>("[data-chapter]");
      if (c && !plain && !c.querySelector(".panel[data-on]")) go(c);
    };
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", onResize);
    el.addEventListener("focusin", onFocus);

    let lost: ReturnType<typeof setTimeout> | undefined;
    const canvas = canvasRef.current!;
    const quit = () => {
      stopped = true;
      [first, late, lost].forEach(clearTimeout);
      stop();
      hands.forEach((h) => window.removeEventListener(h, takeOver));
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", onResize);
      el.removeEventListener("focusin", onFocus);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      ride?.dispose();
      ride = null;
    };
    // the train cannot run: the same content as an ordinary page, never an endless wait
    const giveUp = (why: unknown) => {
      if (stopped) return;
      console.error("The 3D view could not start", why);
      report(`The train could not come: ${why}`);
      quit();
      setBoarding(false);
      setMode("still");
    };
    // phones take the graphics away when memory runs short; later on they often give them back
    const onLost = () => {
      if (!arrived) giveUp("graphics lost");
      else lost = setTimeout(() => giveUp("graphics lost"), 3000);
    };
    const onRestored = () => clearTimeout(lost);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    const late = setTimeout(() => {
      plain = true;
      setMode("still");
    }, Math.max(4000, PATIENCE - performance.now()));

    (async () => {
      const name = getComputedStyle(document.documentElement).getPropertyValue("--font-sign").trim() || "sans-serif";
      // only the typeface itself: the stand-in after it is Arial, which Android does not have, and asking for it fails
      const face = name.split(",")[0];
      const [scene, tex] = await Promise.all([
        import("./scene"),
        import("./textures"),
        ...[500, 600, 700, 800].map((w) => document.fonts.load(`${w} 40px ${face}`, "Ab").catch(() => [])),
      ]);
      if (stopped) return;
      tex.setSignFont(name);
      skillAt = scene.skillAt;
      const data: RideData = {
        skills,
        stops: stops.map((s) => ({ title: s.title, small: s.category, image: s.image, text: s.description })),
        boards: boards.map((b) => ({ title: b.title, text: b.description })),
      };
      ride = scene.createRide(canvas, data, show);
      ride.set(progress(), true);
      fit();
      read();
      await ride.ready;
      if (stopped) return;
      arrived = true;
      read();
      clearTimeout(late);
      report("The train came");
      if (plain) {
        if (touched || window.scrollY > 10) setBoarding(true);
        else board();
        return;
      }
      setReady(true);
      waiting = window.scrollY < 10;
      // a slow computer still shows the headline in time
      if (waiting) first = setTimeout(() => setAwake(true), 5000);
      else setAwake(true);
    })().catch(giveUp);

    return quit;
  }, []);

  function jump(e: React.MouseEvent, selector: string) {
    const target = document.querySelector<HTMLElement>(selector);
    if (!target) return;
    e.preventDefault();
    setOpen(false);
    if (target.dataset.chapter) go(target);
    else window.scrollTo({ top: target.offsetTop, behavior: "smooth" });
  }

  const chapter = (i: number, className: string, body: React.ReactNode) => (
    <section key={i} id={ids[i]} data-chapter={i} className={`chapter ${className}`} style={{ "--len": lengths[i] } as React.CSSProperties}>
      <div className="panel" style={{ opacity: i ? 0 : 1 }}>{body}</div>
    </section>
  );

  return (
    <div ref={root} className={mode === "ride" ? "ride" : "ride still"} data-awake={awake || undefined}>
      <header className="bar">
        <a href="#top" className="name" onClick={(e) => { e.preventDefault(); setOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
          Samuel Roshan
        </a>
        {mode === "ride" && ready && (
          <button type="button" className="play" data-ride onClick={() => (riding ? control.current.stop() : control.current.play())}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              {riding ? <path d="M3 2h3.6v12H3zM9.4 2H13v12H9.4z" /> : <path d="M3 1.6 14 8 3 14.4z" />}
            </svg>
            <span>{riding ? "Pause the ride" : "Play the ride"}</span>
          </button>
        )}
        {mode === "still" && boarding && (
          <button type="button" className="play" aria-label="Take the 3D ride on the train" onClick={() => control.current.board()}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 1.6 14 8 3 14.4z" /></svg>
            <span>3D ride</span>
          </button>
        )}
        <button type="button" className="menu-button" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>
          {open ? "Close" : "Menu"}
        </button>
        <nav id="menu" aria-label="Main" data-open={open || undefined}>
          {menu.map(([label, id]) => (
            <a key={id} href={`#${id}`} data-menu={id} onClick={(e) => jump(e, `#${id}`)}>{label}</a>
          ))}
          <a href="/resume/resume.pdf" className="resume" target="_blank" rel="noopener">Resume</a>
        </nav>
      </header>

      <canvas ref={canvasRef} className="stage" data-ready={ready || undefined} aria-hidden="true" />
      <div className="shade" aria-hidden="true" />
      {mode === "ride" && !ready && <p className="waiting" role="status">Your train is arriving</p>}
      {lines.map((l) => (
        <p key={l.en} className="say" data-say aria-hidden="true" style={{ opacity: 0 }}>{l.en}</p>
      ))}

      {note && <p className="note" role="status">{note}</p>}

      <main id="top">
        {chapter(0, "hero", (
          <>
            <h1><span className="only-still">Samuel Roshan. </span>I build AI that answers from real data.</h1>
            <p>{personal.title}, {personal.location.split(",")[0]}.</p>
            <p className="hint">
              <a href="#projects" onClick={(e) => jump(e, "#projects")}>Go straight to the projects</a>
              <span className="only-ride"> or scroll to get on the train</span>
            </p>
          </>
        ))}

        {chapter(1, "about", (
          <>
            <h2>Trichy to Chennai, one ticket.</h2>
            <p>{personal.summary}</p>
          </>
        ))}

        {jobs.map((job, k) => chapter(2 + k, `job job-${k}`, (
          <>
            <h2>{job.company}</h2>
            <p className="role">{job.position}</p>
            <p className="when">{job.duration}<span>{job.type}</span></p>
            <p>{job.short}</p>
          </>
        )))}

        {chapter(5, "skills low", (
          <>
            <h2>What I build with</h2>
            <div className="groups">
              {skillGroups.map((g) => (
                <div key={g.name}>
                  <h3>{g.name}</h3>
                  <ul>{g.items.map((s) => <li key={s} data-skill>{s}</li>)}</ul>
                </div>
              ))}
            </div>
          </>
        ))}

        {stops.map((s, k) => chapter(FIRST_STOP + k, "stop low", (
          <>
            <div>
              <p className="kind">{s.category}</p>
              <h2>{s.title}</h2>
            </div>
            <div className="about-stop">
              <p>{s.description}</p>
            </div>
            <a className="button" href={s.demo || s.github} target="_blank" rel="noopener">
              {s.demo ? "Open the site" : "See the code"}
              <small>{(s.demo || s.github).replace(/^https:\/\//, "").split("/")[0]}</small>
            </a>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {mode === "still" && s.image && <img src={s.image} alt={`${s.title} home page`} width={1280} height={800} loading="lazy" />}
          </>
        )))}

        {chapter(OPEN_SOURCE, "open low", (
          <>
            <h2>Open source</h2>
            <ul>
              {boards.map((b) => (
                <li key={b.slug}>
                  <a href={b.github} target="_blank" rel="noopener">{b.title}</a>
                  {mode === "still" && <span>{b.description}</span>}
                </li>
              ))}
            </ul>
          </>
        ))}

        {chapter(CHAIN, "chain", (
          <>
            <h2>Your project isn&apos;t on this line yet.</h2>
            <p>Pull the chain and the train stops for it.</p>
            <button type="button" className="button" onClick={() => {
              control.current.tug();
              setTimeout(() => go(document.getElementById(ids[CONTACT])!), 420);
            }}>
              Pull the chain
            </button>
          </>
        ))}

        {chapter(CONTACT, "contact low", (
          <>
            <h2>This stop is yours. What should we build?</h2>
            <div className="ways">
              <a className="button" href={`mailto:${personal.email}`}>{personal.email}</a>
              <a href={`tel:${personal.phone.replace(/\s/g, "")}`}>{personal.phone}</a>
              <a href={social.linkedin} target="_blank" rel="noopener">LinkedIn</a>
              <a href={social.github} target="_blank" rel="noopener">GitHub</a>
              <a href="/resume/resume.pdf" target="_blank" rel="noopener">Resume (PDF)</a>
            </div>
          </>
        ))}
      </main>

      <nav className="route" aria-label="Stops">
        <ol>
          {lineNames.map((name, i) => (
            <li key={name}>
              <a href={`#stop-${i}`} data-dot onClick={(e) => jump(e, `[data-chapter="${i === lineNames.length - 1 ? CONTACT : FIRST_STOP + i}"]`)}><span>{name}</span></a>
            </li>
          ))}
        </ol>
      </nav>
      <script dangerouslySetInnerHTML={{ __html: rescue }} />
    </div>
  );
}
