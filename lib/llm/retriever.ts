import certifications from "@/data/certifications.json";
import education from "@/data/education.json";
import experience from "@/data/experience.json";
import personal from "@/data/personal.json";
import projects from "@/data/projects.json";
import skills from "@/data/skills.json";
import social from "@/data/social.json";

/** The whole portfolio is only a few pages of text, so every question gets all of it. */
export function retrievePortfolioContext() {
  return { personal, social, experience, projects, skills, education, certifications };
}
