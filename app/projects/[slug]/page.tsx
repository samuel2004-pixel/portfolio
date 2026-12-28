import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import projects from "@/data/projects.json";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return projects.map((project) => ({ slug: project.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const project = projects.find((p) => p.slug === slug);
  return project ? { title: project.title, description: project.description } : {};
}

export default async function ProjectPage({ params }: Props) {
  const { slug } = await params;
  const project = projects.find((p) => p.slug === slug);
  if (!project) notFound();

  return (
    <main className="project">
      <div className="inner">
        <p className="kind">{project.category}</p>
        <h1>{project.title}</h1>
        <p className="text">{project.description}</p>
        <p className="tech">{project.technologies.join(" · ")}</p>
        <div className="links">
          {project.demo && <a className="button" href={project.demo} target="_blank" rel="noopener">Open the site</a>}
          {project.github && <a className={project.demo ? undefined : "button"} href={project.github} target="_blank" rel="noopener">See the code</a>}
          <Link href="/">Back to the train</Link>
        </div>
        {project.image && <Image src={project.image} alt={`${project.title} home page`} width={1280} height={800} sizes="(max-width: 1240px) 95vw, 1160px" priority />}
      </div>
    </main>
  );
}
