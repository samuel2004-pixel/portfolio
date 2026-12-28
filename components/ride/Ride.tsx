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
const CONTACT = OPEN_SOURCE + 1;

/** Scroll length of each chapter, in screens. */
const lengths = [2.2, 2.3, 1.7, 1.7, 1.7, 4, ...stops.map(() => 1.5), 1.6, 1.7];

/** When each panel is fully visible, as a part of its chapter. */
const windowOf = (i: number): [number, number] =>
  i === 0 ? [-1, 0.3] : i === 1 ? [0.44, 0.78] : i < 5 ? [0.24, 0.76] : i === 5 ? [0.1, 0.9] : i === CONTACT ? [0.02, 9] : [0.02, 0.76];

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
  const t = i === 0 ? 0 : i === 5 ? 0.13 : i === CONTACT ? 0.05 : (a + Math.min(1, b)) / 2;
  const still = chapter.closest(".still");
  window.scrollTo({ top: chapter.offsetTop + (still ? -80 : chapter.offsetHeight * t), behavior: still ? "auto" : "smooth" });
}

export default function Ride() {
  const root = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<"ride" | "still">("ride");
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = root.current!;
    const chapters = [...el.querySelectorAll<HTMLElement>("[data-chapter]")];
    const panels = chapters.map((c) => c.querySelector<HTMLElement>(".panel")!);
    const words = [...el.querySelectorAll<HTMLElement>("[data-skill]")];
    const links = [...el.querySelectorAll<HTMLElement>("[data-menu]")];
    const dots = [...el.querySelectorAll<HTMLElement>("[data-dot]")];
    const line = el.querySelector<HTMLElement>(".route")!;
    let ride: ReturnType<typeof import("./scene").createRide> | null = null;
    let stopped = false;

    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const probe = document.createElement("canvas");
    if (calm || !(probe.getContext("webgl2") || probe.getContext("webgl"))) {
      // no 3D here: the same content as an ordinary page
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
      ride?.pause(window.scrollY > end.offsetTop + end.offsetHeight);
    };

    let skillAt: typeof import("./scene").skillAt | null = null;
    const show = (u: number) => {
      panels.forEach((p, i) => {
        const [a, b] = windowOf(i);
        const t = u - i;
        const o = Math.min(1, Math.max(0, Math.min((t - a + 0.08) / 0.08, (b + 0.08 - t) / 0.08)));
        p.style.opacity = String(o);
        p.style.setProperty("--shift", `${(1 - o) * (t < a ? 22 : -22)}px`);
        p.toggleAttribute("data-on", o > 0.5);
      });
      if (skillAt && u > 4.9 && u < 6.1) {
        const k = Math.round(skillAt(u, skills.length));
        words.forEach((w, i) => w.toggleAttribute("data-on", i === k));
      }
      const at = u < 1 ? "" : u < 2 ? "about" : u < 5 ? "experience" : u < 6 ? "skills" : u < CONTACT ? "projects" : "contact";
      links.forEach((l) => l.toggleAttribute("data-on", l.dataset.menu === at));
      const v = u - FIRST_STOP;
      const k = Math.floor(v);
      const f = Math.min(1, Math.max(0, (v - k - 0.74) / 0.26));
      const s = Math.max(0, Math.min(lineNames.length - 1, k + f));
      line.style.opacity = String(Math.min(1, Math.max(0, (u - FIRST_STOP + 0.12) / 0.1)));
      line.toggleAttribute("data-on", u > FIRST_STOP - 0.05);
      line.style.setProperty("--at", String(s / (lineNames.length - 1)));
      dots.forEach((d, i) => {
        d.toggleAttribute("data-past", i <= s + 0.01);
        d.toggleAttribute("data-on", i === Math.round(s));
      });
    };
    show(progress());

    const onResize = () => {
      ride?.resize();
      read();
    };
    const onFocus = (e: FocusEvent) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>("[data-chapter]");
      if (c && !c.querySelector(".panel[data-on]")) go(c);
    };
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", onResize);
    el.addEventListener("focusin", onFocus);

    (async () => {
      const name = getComputedStyle(document.documentElement).getPropertyValue("--font-sign").trim() || "sans-serif";
      const [scene, tex] = await Promise.all([
        import("./scene"),
        import("./textures"),
        ...[500, 600, 700, 800].flatMap((w) => [document.fonts.load(`${w} 40px ${name}`, "Ab"), document.fonts.load(`${w} 40px ${name}`, "சென்னை")]),
      ]);
      if (stopped) return;
      tex.setSignFont(name);
      skillAt = scene.skillAt;
      const data: RideData = {
        skills,
        stops: stops.map((s) => ({ title: s.title, tamil: s.tamil!, small: s.technologies.slice(0, 4).join("  ·  "), image: s.image, text: s.description, tags: s.technologies })),
        boards: boards.map((b) => ({ title: b.title, text: b.description, tags: b.technologies })),
      };
      try {
        ride = scene.createRide(canvasRef.current!, data, show);
      } catch (e) {
        console.error("The 3D view could not start", e);
        setMode("still");
        return;
      }
      ride.set(progress(), true);
      read();
      await ride.ready;
      if (!stopped) setReady(true);
    })();

    return () => {
      stopped = true;
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", onResize);
      el.removeEventListener("focusin", onFocus);
      ride?.dispose();
    };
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
    <div ref={root} className={mode === "ride" ? "ride" : "ride still"}>
      <header className="bar">
        <a href="#top" className="name" onClick={(e) => { e.preventDefault(); setOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
          Samuel Roshan
        </a>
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
              <p className="tech">{s.technologies.join(" · ")}</p>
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
                  <span>{b.technologies.join(" · ")}</span>
                </li>
              ))}
            </ul>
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
              <a href={`#stop-${i}`} data-dot onClick={(e) => jump(e, `[data-chapter="${FIRST_STOP + i}"]`)}><span>{name}</span></a>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
