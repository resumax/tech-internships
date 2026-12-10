// Shared helpers for the ResuMax open-source repo generators. These scripts read the same
// curated data the app ships (projects + roadmaps JSON, and a public jobs.json export) and
// emit ready-to-push markdown for the three public repos. No app build needed: plain Node.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const APP_ROOT = join(HERE, '..', '..'); // resumax-ai/
// Where generated repo content lands. Locally: ~/Code/ResuMax/oss-repos/. In CI, the sync
// Action sets OSS_OUT to a workspace that holds checkouts of the three public repos.
export const OUT_ROOT = process.env.OSS_OUT || join(APP_ROOT, '..', 'oss-repos');

export const SITE = 'https://resumax.ai';
export const ORG = 'resumax';

// One source of truth for the three repos. Slugs are evergreen + keyword-rich for SEO; the
// year(s) live in the title/about, not the slug, so the repo accumulates authority instead
// of being recreated yearly. Rename here and every link/badge/folder follows.
export const REPOS = {
  roadmaps: {
    key: 'roadmaps',
    slug: 'software-engineer-roadmaps',
    eyebrow: 'OPEN SOURCE · CAREER ROADMAPS',
    title: 'Software Engineer Roadmaps',
    ogTitle: 'Software Engineer\nRoadmaps',
    subtitle: '14 role paths, 874 hand-picked resources, mapped to your resume.',
    about: '14 software engineer career roadmaps with 874 curated learning resources, mapped to your own resume. Frontend, backend, DevOps, cloud, mobile, data, ML, security, and more. Updated for 2026.',
    footerLabel: 'Roadmaps',
    footerTail: 'to learn it',
  },
  projects: {
    key: 'projects',
    slug: 'coding-project-ideas',
    eyebrow: 'OPEN SOURCE · CODING PROJECTS',
    title: 'Coding Project Ideas To Get Hired',
    ogTitle: 'Coding Project Ideas',
    subtitle: '50 portfolio-grade builds, with an AI coach to ship them with you.',
    about: '50+ real, portfolio-grade coding project ideas with references and an AI coach to build them with you. A shipped project beats a claimed skill. Updated for 2026.',
    footerLabel: 'Projects',
    footerTail: 'to prove it',
  },
  jobs: {
    key: 'jobs',
    slug: 'new-grad-tech-jobs',
    eyebrow: 'OPEN SOURCE · NEW-GRAD JOBS',
    title: 'New-Grad Tech Jobs',
    ogTitle: 'New-Grad Tech Jobs',
    subtitle: 'New-grad and early-career software, data, and AI roles, updated daily. Tailor your resume to any.',
    about: 'Open new-grad and early-career software engineering, data, AI, ML, security, and hardware jobs for 2026, updated daily. Senior, staff, and lead roles are filtered out. Tailor your resume to any of them in one click.',
    footerLabel: 'Jobs',
    footerTail: 'to land it',
    interns: false, // new-grad / early-career full-time roles (interns + senior filtered out)
  },
  internships: {
    key: 'internships',
    slug: 'tech-internships',
    eyebrow: 'OPEN SOURCE · INTERNSHIPS',
    title: 'Tech Internships (2026 & 2027)',
    ogTitle: 'Tech Internships',
    subtitle: 'Software, data, and AI internships, updated daily. Tailor your resume to any.',
    about: 'Open software engineering, data, AI, ML, security, and hardware internships for Summer 2026 and 2027, updated daily. Tailor your resume to any of them in one click.',
    footerLabel: 'Internships',
    footerTail: 'to break in',
    interns: true, // internships only
  },
};

export const repoUrl = (key) => `https://github.com/${ORG}/${REPOS[key].slug}`;
export const outDir = (key) => join(OUT_ROOT, REPOS[key].slug);

// Brand palette (kept in sync with the app's globals.css), for the SVG asset authoring.
export const BRAND = {
  bg: '#0A0A0E',
  surface: '#12121A',
  ink: '#F5F1EB',
  accent: '#E879A3',
  accentSoft: '#F5A1C0',
  muted: '#8A8A92',
  line: 'rgba(245,241,235,0.10)',
};

// Every outbound link is attributed so repo traffic and signups are measurable. `campaign`
// is the repo key; we send the repo slug as the utm_campaign value.
export function link(path, { campaign, content } = {}) {
  const u = new URL(path.startsWith('http') ? path : `${SITE}${path}`);
  u.searchParams.set('utm_source', 'github');
  u.searchParams.set('utm_medium', 'repo');
  if (campaign) u.searchParams.set('utm_campaign', REPOS[campaign]?.slug ?? campaign);
  if (content) u.searchParams.set('utm_content', content);
  return u.toString();
}

export function readJson(absPath) {
  return JSON.parse(readFileSync(absPath, 'utf8'));
}

// Data sources. Default to the app's local JSON (for generating in this repo). In each
// public repo's GitHub Action, point these at the file the Action curls from the public
// endpoint (PROJECTS_JSON / ROADMAPS_JSON / JOBS_JSON), so the repo stays self-contained.
export const DATA = {
  projects: process.env.PROJECTS_JSON || join(APP_ROOT, 'src/lib/roadmaps/data/curated-projects.json'),
  roadmaps: process.env.ROADMAPS_JSON || join(APP_ROOT, 'src/lib/roadmaps/data/roadmaps.json'),
  jobs: process.env.JOBS_JSON || join(HERE, 'fixtures/jobs.sample.json'),
};

// Mirror of the app's ROLE_META (src/lib/roadmaps/index.ts) so repo links to
// resumax.ai/path?role=<slug> resolve to the same roadmap pages.
export const ROLE_META = {
  'Foundational / New-Grad Software Engineer': { slug: 'new-grad-software-engineer', short: 'New Grad SWE' },
  'Frontend Engineer': { slug: 'frontend-engineer', short: 'Frontend' },
  'Backend Engineer': { slug: 'backend-engineer', short: 'Backend' },
  'Full-Stack Engineer': { slug: 'full-stack-engineer', short: 'Full-Stack' },
  'DevOps / Platform / Site Reliability Engineer': { slug: 'devops-sre', short: 'DevOps / SRE' },
  'Cloud Engineer': { slug: 'cloud-engineer', short: 'Cloud' },
  'Mobile Engineer (iOS, Android & Cross-Platform)': { slug: 'mobile-engineer', short: 'Mobile' },
  'Data Engineer': { slug: 'data-engineer', short: 'Data Engineering' },
  'Machine Learning / AI Engineer': { slug: 'ml-ai-engineer', short: 'ML / AI' },
  'Data Scientist': { slug: 'data-scientist', short: 'Data Science' },
  'Security Engineer': { slug: 'security-engineer', short: 'Security' },
  'QA / SDET (Software Development Engineer in Test)': { slug: 'qa-sdet', short: 'QA / SDET' },
  'Embedded / Systems Engineer': { slug: 'embedded-systems', short: 'Embedded' },
  'Game Developer': { slug: 'game-developer', short: 'Game Dev' },
};

export const roleSlug = (role) => ROLE_META[role]?.slug ?? slugify(role);
export const roleShort = (role) => ROLE_META[role]?.short ?? role;

export function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const DIFFICULTY_ORDER = ['beginner', 'intermediate', 'advanced', 'pro'];
export const DIFF_LABEL = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', pro: 'Pro' };

// Escape a string for use inside a markdown TABLE cell (pipes + newlines break tables).
export function cell(s) {
  return String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

// A short markdown link to a sibling repo, for the inline "loop" lines.
export const repoLink = (key) => `[${REPOS[key].footerLabel.toLowerCase()}](${repoUrl(key)})`;

// The shared footer that turns three repos into one cross-linked system.
export function stackFooter(currentKey) {
  const order = ['roadmaps', 'projects', 'jobs', 'internships'];
  const parts = order.map((k) => {
    const r = REPOS[k];
    return k === currentKey
      ? `**${r.footerLabel}** ${r.footerTail} (you are here)`
      : `[**${r.footerLabel}**](${repoUrl(k)}) ${r.footerTail}`;
  });
  return [
    '',
    '---',
    '',
    '### Part of the open-source ResuMax stack',
    '',
    parts.join(' &nbsp;·&nbsp; '),
    '',
    `Built by **[ResuMax](${link('/', { campaign: currentKey })})**, the AI career platform for software engineers. Learn the path, build the proof, land the role, and tailor your resume with the Atlas coach.`,
    '',
    `<sub>This list is generated automatically from ResuMax's open data and refreshed on a schedule. Found an issue? Open an issue or PR.</sub>`,
    '',
  ].join('\n');
}

export function badges(key) {
  const repoPath = `${ORG}/${REPOS[key].slug}`;
  // Jobs + internships refresh daily from live data; projects + roadmaps are hand-curated and
  // open to contributions, so the third badge reflects which one this is.
  const auto = key === 'jobs' || key === 'internships';
  const third = auto
    ? `![Updated](https://img.shields.io/badge/updated-daily-F5F1EB?labelColor=0A0A0E)`
    : `![Contributions welcome](https://img.shields.io/badge/contributions-welcome-E879A3?labelColor=0A0A0E)`;
  return [
    `[![Stars](https://img.shields.io/github/stars/${repoPath}?style=flat&color=E879A3&labelColor=0A0A0E)](https://github.com/${repoPath})`,
    `[![Powered by ResuMax](https://img.shields.io/badge/powered%20by-resumax.ai-E879A3?labelColor=0A0A0E)](${link('/', { campaign: key })})`,
    third,
  ].join(' ');
}
