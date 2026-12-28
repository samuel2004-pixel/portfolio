import Image from "next/image";
import Link from "next/link";
import certifications from "@/data/certifications.json";
import education from "@/data/education.json";
import experience from "@/data/experience.json";
import personal from "@/data/personal.json";
import projects from "@/data/projects.json";
import skills from "@/data/skills.json";
import social from "@/data/social.json";

const groups: [string, string[]][] = [
  ["AI agents and language models", skills.generativeAI],
  ["Machine learning", skills.machineLearning],
  ["Full-stack", skills.fullStack],
  ["Data", skills.data],
  ["Business systems", skills.integrations],
  ["Servers and releases", skills.deployment],
  ["Voice", skills.voiceAI],
];

/** Everything in full, for people who prefer reading to riding. */
export default function Timetable() {
  return (
    <section id="timetable" className="timetable">
      <div className="inner">
        <header>
          <h2>The full timetable</h2>
          <p lang="ta">முழு அட்டவணை</p>
        </header>

        <div className="projects">
          <h3>All projects</h3>
          <table>
            <thead>
              <tr><th scope="col">Project</th><th scope="col">What it does</th><th scope="col">Built with</th><th scope="col">Link</th></tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.slug}>
                  <th scope="row"><Link href={`/projects/${p.slug}`}>{p.title}</Link><small>{p.category}</small></th>
                  <td>{p.description}</td>
                  <td className="tech">{p.technologies.join(", ")}</td>
                  <td><a href={p.demo || p.github} target="_blank" rel="noopener" aria-label={`${p.title}: ${p.demo ? "live site" : "code"}`}>{p.demo ? "Live site" : "Code"}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="work">
          <h3>Experience</h3>
          {experience.map((e) => (
            <article key={e.company + e.duration}>
              <div><h4>{e.position}</h4><p>{e.company}</p><p>{e.duration}</p><p>{e.location}</p></div>
              <ul>{e.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
            </article>
          ))}
        </div>

        <div className="skills-full">
          <h3>Skills</h3>
          <dl>
            {groups.map(([name, items]) => (
              <div key={name}><dt>{name}</dt><dd>{items.join(", ")}</dd></div>
            ))}
          </dl>
        </div>

        <div className="study">
          <div>
            <h3>Education</h3>
            {education.map((e) => (
              <article key={e.degree}>
                <h4>{e.degree}{e.branch ? `, ${e.branch}` : ""}</h4>
                <p>{e.college}{e.university ? `, ${e.university}` : ""}</p>
                <p>{e.duration}{e.grade ? ` · ${e.grade}` : ""}</p>
              </article>
            ))}
            <h3>Certificates</h3>
            <ul>{certifications.map((c) => <li key={c.title}>{c.title}, {c.issuer}, {c.date}</li>)}</ul>
          </div>
          <Image src="/images/profile.png" alt="Samuel Roshan on a hill road above a town" width={640} height={640} sizes="(max-width: 800px) 90vw, 420px" />
        </div>
      </div>

      <footer>
        <div className="inner">
          <p>{personal.name}, {personal.location}</p>
          <p>
            <a href={`mailto:${personal.email}`}>{personal.email}</a>
            <a href={social.linkedin} target="_blank" rel="noopener">LinkedIn</a>
            <a href={social.github} target="_blank" rel="noopener">GitHub</a>
          </p>
        </div>
      </footer>
    </section>
  );
}
