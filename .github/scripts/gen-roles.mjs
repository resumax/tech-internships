// Generates TWO Simplify-style repos from the public jobs export: the full-time jobs repo
// (new-grad + experienced) and the internships repo (interns only). Source: JOBS_URL (the
// Action sets it to resumax.ai/api/oss/jobs) or the local fixture. Run: node scripts/oss/gen-roles.mjs

import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, link, slugify, badges, cell, REPOS, outDir } from './lib.mjs';

// Max rows rendered per category section; the overflow funnels to ResuMax. Kept low enough that
// every category fits within the shared byte budget (so the last section is never starved) while
// the whole file stays under GitHub's render limit.
const PER_CATEGORY_CAP = Number(process.env.ROLES_CAP || 150);

// Full-time roles older than this are dropped as a proxy for "still open" (we don't re-crawl each
// posting yet, and a stale board kills trust, the way Simplify prunes closed roles). The README
// says "last 30 days" so the freshness is explicit. Internships keep their full window: they post
// months ahead of the start date.
const RECENCY_DAYS = Number(process.env.RECENCY_DAYS || 30);

async function loadJobs() {
  if (process.env.JOBS_URL) {
    const res = await fetch(process.env.JOBS_URL);
    const json = await res.json();
    return json.jobs ?? json;
  }
  const json = JSON.parse(readFileSync(DATA.jobs, 'utf8'));
  return json.jobs ?? json;
}

const FAANG = new Set([
  'google', 'meta', 'facebook', 'amazon', 'apple', 'microsoft', 'netflix', 'nvidia', 'openai',
  'anthropic', 'tesla', 'stripe', 'databricks', 'snowflake', 'uber', 'airbnb',
]);

const CATEGORIES = [
  { key: 'swe', label: 'Software Engineering', test: () => true },
  { key: 'data-ai', label: 'Data, AI & ML', test: (t) => /(data scien|machine learning|\bml\b|\bai\b|deep learning|\bnlp\b|computer vision|data engineer|analytics|research scientist|applied scien)/i.test(t) },
  { key: 'security', label: 'Security', test: (t) => /(security|appsec|infosec|cryptograph|pentest|red team)/i.test(t) },
  { key: 'devops', label: 'DevOps, Infra & Cloud', test: (t) => /(devops|\bsre\b|site reliability|platform engineer|infrastructure|cloud engineer)/i.test(t) },
  { key: 'mobile', label: 'Mobile', test: (t) => /(\bios\b|android|mobile|react native|flutter|swift|kotlin)/i.test(t) },
  { key: 'hardware', label: 'Hardware & Embedded', test: (t) => /(hardware|fpga|asic|embedded|firmware|silicon|electrical eng)/i.test(t) },
];

function categorize(title) {
  for (const c of CATEGORIES) if (c.key !== 'swe' && c.test(title)) return c.key;
  return 'swe';
}

// Internships go by many names, especially in the EU: co-op, working student, Werkstudent,
// Praktikum/Praktikant, summer analyst/associate. Catch them all (so they fill the internship repo
// and stay OUT of the new-grad jobs repo), but never match "internal".
const isIntern = (title) =>
  /intern(ship)?\b|co-?op\b|working student|werkstudent|praktik(um|ant)|summer (analyst|associate|intern)/i.test(title) &&
  !/internal/i.test(title);

// Exclude senior+ roles from the new-grad repo: explicit seniority words, levels III/IV/V, or
// 5+ years required. Junior, I/II, and unlabeled roles stay (early-career-appropriate).
const isSenior = (title) =>
  /\b(senior|sr\.?|staff|principal|lead|director|distinguished|fellow|architect|vp|head\s+of|manager|mgr)\b/i.test(title) ||
  /\b(iii|iv|v)\b/i.test(title) ||
  /\b([5-9]|1[0-9])\+?\s*years?\b/i.test(title);

const isNewGrad = (title) =>
  /\b(new ?grad|graduate|entry[- ]level|junior|jr\.?|university grad|campus|early career)\b/i.test(title);

function ageOf(postedAt) {
  if (!postedAt) return '';
  const days = Math.floor((Date.now() - new Date(postedAt).getTime()) / 86400000);
  if (Number.isNaN(days)) return '';
  if (days <= 0) return '0d';
  return `${days}d`;
}

const withinDays = (postedAt, n) => {
  if (!postedAt) return false;
  const days = Math.floor((Date.now() - new Date(postedAt).getTime()) / 86400000);
  return !Number.isNaN(days) && days <= n;
};

// Functional row markers only (not Simplify's 🔥/🎓/🛂 set): remote + freshly posted.
function flags(job) {
  const f = [];
  if (job.remote) f.push('🌐');
  if (job.postedAt && Date.now() - new Date(job.postedAt).getTime() < 7 * 86400000) f.push('🆕');
  return f.join(' ');
}

// No utm_content: it only duplicated the job id / company slug already in the path, and with
// thousands of rows those bytes blow past GitHub's markdown render limit. Attribution keeps
// utm_source/medium/campaign; per-job and per-company breakdowns survive via the path itself.
const tailorUrl = (job, repoKey) => link(job.tailorPath || job.rolePath || '/career-market', { campaign: repoKey });

// The company name links to its ResuMax page (resumax.ai/companies/<slug>), Simplify-style:
// that company's open roles, each funneling into the tailor flow. Slug matches the route's.
const companyUrl = (company, repoKey) => link(`/companies/${slugify(company)}`, { campaign: repoKey });

// Date sorting alone still reads as "grouped by company": a company bulk-posts a dozen roles
// at one timestamp, so they land as one block. Keep the newest-day-first order, but within each
// day round-robin across companies so the feed mixes instead of running 12 of one company. The
// age column is day-granular, so reordering within a day is invisible except that it de-clusters.
function spreadByCompany(jobs) {
  const dayKey = (j) => (j.postedAt ? new Date(j.postedAt).toISOString().slice(0, 10) : 'undated');
  const days = [];
  const dayIndex = new Map();
  for (const j of jobs) {
    const k = dayKey(j);
    if (!dayIndex.has(k)) { dayIndex.set(k, days.length); days.push(new Map()); }
    const byCompany = days[dayIndex.get(k)];
    if (!byCompany.has(j.company)) byCompany.set(j.company, []);
    byCompany.get(j.company).push(j);
  }
  const out = [];
  for (const byCompany of days) {
    const queues = [...byCompany.values()];
    let remaining = queues.reduce((n, q) => n + q.length, 0);
    while (remaining > 0) {
      for (const q of queues) if (q.length) { out.push(q.shift()); remaining--; }
    }
  }
  return out;
}

// Trim very long titles (some sources cram salary/translations/locations into the title) at a word
// boundary, so the Role column stays narrow, rows don't wrap to 3 lines, and there's room for a
// dedicated Tailor column. The full title is one click away on the Apply/Tailor pages.
function trimTitle(s, n = 64) {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const sp = cut.lastIndexOf(' ');
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut).trimEnd() + '…';
}

function rowMarkdown(j, repoKey) {
  const company = `**[${cell(j.company)}](${companyUrl(j.company, repoKey)})** ${flags(j)}`.trim();
  const role = cell(trimTitle(j.title));
  const loc = cell(j.remote && !j.location ? 'Remote' : j.location || '—');
  const apply = j.url ? `[Apply](${j.url})` : '—';
  // Tailor keeps its own labeled column (the brand action), distinct from the external Apply link.
  const tailor = `<a href="${tailorUrl(j, repoKey)}"><img src="./assets/tailor-with-resumax.svg" height="44" alt="Tailor with ResuMax"></a>`;
  return `| ${company} | ${role} | ${loc} | ${apply} | ${tailor} | ${ageOf(j.postedAt)} |`;
}

function table(jobs, repoKey) {
  const head = ['| Company | Role | Location | Apply | Tailor | Age |', '|---|---|---|:--:|:--:|--:|'];
  return [...head, ...jobs.map((j) => rowMarkdown(j, repoKey))].join('\n');
}

// GitHub truncates a rendered markdown file past 512 KiB (524288 bytes). The category sections
// share this byte budget, so the whole file always renders no matter how the roles distribute.
const MAX_TABLE_BYTES = 470000;

// The closing sell. No learning-stack mentions: this is a job board that funnels into the
// ResuMax copilot (tailor + interviews), front and center.
function productFooter(repoKey) {
  return [
    '',
    '---',
    '',
    '<div align="center">',
    '',
    `### Turn a live role into a complete opportunity.`,
    '',
    `**[ResuMax](${link('/', { campaign: repoKey, content: 'footer' })})** connects live tech roles with reviewable resume tailoring, role-specific interview preparation, and application tracking in one career workspace.`,
    '',
    `**[Get started free &rarr;](${link('/', { campaign: repoKey, content: 'footer-cta' })})**`,
    '',
    '</div>',
    '',
    `<sub>Generated automatically from open postings and refreshed daily. Spot something off? Open an issue or PR.</sub>`,
    '',
  ].join('\n');
}

function generate(allJobs, repoKey) {
  const R = REPOS[repoKey];
  const wantIntern = R.interns === true;
  let jobs = allJobs
    .filter((j) => j && j.company && j.title)
    .filter((j) => (wantIntern ? isIntern(j.title) : !isIntern(j.title) && !isSenior(j.title)));
  // Cross-source + multi-city dedup already happened in the export (curateJobs), so the rows here
  // are one per role. Full-time roles are pruned to the last RECENCY_DAYS to keep the board fresh;
  // internships keep their full window since they post months ahead.
  if (!wantIntern) jobs = jobs.filter((j) => withinDays(j.postedAt, RECENCY_DAYS));
  jobs.sort((a, b) => new Date(b.postedAt || 0) - new Date(a.postedAt || 0));

  const buckets = new Map(CATEGORIES.map((c) => [c.key, []]));
  for (const j of jobs) buckets.get(categorize(j.title)).push(j);
  const total = jobs.length;
  const noun = wantIntern ? 'internships' : 'new-grad roles';

  const out = [];
  out.push('<div align="center">');
  out.push(`  <a href="${link('/', { campaign: repoKey, content: 'banner' })}"><img src="./assets/banner.png" alt="ResuMax ${R.title}" width="100%"></a>`);
  out.push('</div>');
  out.push('');
  out.push(`# ${R.title}`);
  out.push('');
  out.push(
    wantIntern
      ? `Open software, data, AI/ML, security, and hardware **internships, co-ops, and working-student roles** for 2026 and 2027, refreshed daily and deduped across job boards. Every listing links into [ResuMax](${link('/', { campaign: repoKey, content: 'intro' })}), where **Atlas**, our AI career copilot, tailors your resume to it and preps you to ace the interview.`
      : `Open **new-grad** software, data, AI/ML, security, and hardware roles **posted in the last ${RECENCY_DAYS} days**, refreshed daily. We filter out senior, staff, and lead postings, dedupe across job boards, and drop anything older than ${RECENCY_DAYS} days, so the list stays fresh and actually open. Every role links into [ResuMax](${link('/', { campaign: repoKey, content: 'intro' })}), where **Atlas**, our AI career copilot, tailors your resume to it and preps you to ace the interview.`
  );
  out.push('');
  out.push(badges(repoKey));
  out.push('');

  // The product sell: one strong CTA banner, no learning-stack mentions.
  out.push('<div align="center">');
  out.push('');
  out.push(`### Prepare a truthful, role-specific application.`);
  out.push('');
  out.push(`<a href="${link('/', { campaign: repoKey, content: 'cta' })}"><img src="./assets/cta.png" width="100%" alt="Tailor your resume and ace the interview with Atlas, the ResuMax copilot"></a>`);
  out.push('');
  out.push(`**[Tailor your resume to any role above &rarr;](${link('/', { campaign: repoKey, content: 'cta-link' })})**`);
  out.push('');
  out.push(`Atlas compares the posting with your confirmed experience, prepares reviewable resume suggestions, and builds a focused coding, system-design, and behavioral interview plan. It never invents experience or submits an application for you.`);
  out.push('');
  out.push('</div>');
  out.push('');
  out.push(`**Found a role we're missing or a dead link?** [Open an issue](../../issues/new) and we'll fold it in.`);
  out.push('');

  const sponsorUrl = wantIntern
    ? 'https://app.zapply.jobs/onboarding/?ref=github-cta-resumax'
    : 'https://app.zapply.jobs/onboarding/?ref=github-cta-resumax-2';
  out.push('## **Website & Autofill Extension**');
  out.push('');
  out.push(`[![Apply to jobs in seconds with Zapply.](apply-faster-banner.png)](${sponsorUrl})`);
  out.push('');
  out.push('Explore Zapply’s website and check out:');
  out.push('');
  out.push('- Our Chrome extension, which autofills job applications in seconds.');
  out.push('- A dedicated job board featuring the latest openings across various roles.');
  out.push('- User accounts with multiple profiles for different resume types and roles.');
  out.push('- Job application tracking with streaks and commitment awards.');
  out.push('');
  out.push('Experience an advanced career journey with us! 🚀');
  out.push('');
  out.push('<p align="center">');
  out.push(`  <a href="${sponsorUrl}">`);
  out.push('    <img src="get-started-button.png" alt="Visit Zapply" width="700">');
  out.push('  </a>');
  out.push('</p>');
  out.push('');
  out.push('<p align="right"><sub>Sponsored by Zapply</sub></p>');
  out.push('');

  // Browse by category: a quick nav, then one section per role family. Within a section, newest
  // first and de-clustered (round-robin companies per day). Sections are capped and share a global
  // byte budget so the whole file always renders; the overflow funnels to ResuMax.
  const browseAll = link('/career-market', { campaign: repoKey });
  const windowNote = wantIntern ? '' : ` from the last ${RECENCY_DAYS} days`;

  out.push(`## Open ${noun}${windowNote}`);
  out.push('');
  if (!total) {
    out.push('_No open roles match right now. This refreshes daily, check back soon._');
    out.push('');
  } else if (wantIntern) {
    // Internships: one flat list, newest first (the set is small and seasonal, so categories add
    // little). De-clustered and bounded by the shared byte budget; overflow funnels to ResuMax.
    out.push(`**${total}** open, newest first.`);
    out.push('');
    out.push(`🌐 Remote &nbsp;·&nbsp; 🆕 Posted this week`);
    out.push('');
    const ordered = spreadByCompany(jobs);
    const shown = [];
    let bytesLeft = MAX_TABLE_BYTES;
    for (const j of ordered) {
      const b = rowMarkdown(j, repoKey).length + 1;
      if (bytesLeft - b < 0) break;
      bytesLeft -= b;
      shown.push(j);
    }
    out.push(table(shown, repoKey));
    out.push('');
    if (total > shown.length) {
      out.push(`<sub>Showing ${shown.length} of ${total} &middot; <a href="${browseAll}">see them all on ResuMax &rarr;</a></sub>`);
      out.push('');
    }
  } else {
    out.push(`**${total}** open roles${windowNote}, newest first. Jump to a category:`);
    out.push('');
    for (const c of CATEGORIES) {
      const n = buckets.get(c.key).length;
      if (n) out.push(`**[${c.label}](#${slugify(c.label)})** &nbsp;·&nbsp; ${n} open  `);
    }
    out.push('');
    out.push(`🌐 Remote &nbsp;·&nbsp; 🆕 Posted this week`);
    out.push('');

    let bytesLeft = MAX_TABLE_BYTES;
    for (const c of CATEGORIES) {
      const list = buckets.get(c.key);
      if (!list.length) continue;
      const ordered = spreadByCompany(list);
      const shown = [];
      for (const j of ordered) {
        if (shown.length >= PER_CATEGORY_CAP) break;
        const b = rowMarkdown(j, repoKey).length + 1;
        if (bytesLeft - b < 0) break;
        bytesLeft -= b;
        shown.push(j);
      }
      out.push(`## ${c.label}`);
      out.push(`<a name="${slugify(c.label)}"></a>`);
      out.push('');
      out.push(table(shown, repoKey));
      out.push('');
      if (list.length > shown.length) {
        out.push(`<sub>Showing ${shown.length} of ${list.length} ${c.label} roles &middot; <a href="${browseAll}">see them all on ResuMax &rarr;</a></sub>`);
        out.push('');
      }
    }
  }

  out.push(productFooter(repoKey));

  const dir = outDir(repoKey);
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'README.md'), out.join('\n'));
  console.log(`${repoKey}: wrote ${total} ${noun} -> ${join(dir, 'README.md')}`);
}

const allJobs = await loadJobs();
generate(allJobs, 'jobs');
generate(allJobs, 'internships');
