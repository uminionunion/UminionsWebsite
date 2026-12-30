// README-UnionWaterfall11.md (V5.01.01): example tiles and postings for the DEVELOPMENT server only (Salem: "i want to check in development server a
// bunch of examples from different tiers and postings to see if its the right color schemes too but those wont show up in prod server").
//
// Every row here is marked is_example = 1 and has no owner (user_id NULL), so:
//   * production never adds them (waterfall.ts startWaterfallHousekeeping only calls addExamples when UMINION_ENVIRONMENT is not
//     production) and never shows them (every feed query adds `is_example = 0` in production), and the examples route refuses there;
//   * nobody can apply to them, message them or earn anything from them; an example says so when pressed;
//   * Admin Hub → UnionWaterfall#11 → "Put the examples back" / "Remove the examples" (development only).
// Each example tile's tier comes from example_week (its pretend contributions this week), so every colour can be checked.
import { db } from './db.js';
import { payFromBaseSalary, sanitizeJobLink, jobTitleKey } from './waterfall-rules.js';

const MARK = 'waterfall-examples-v1';

type ExampleJob = { title: string; company: string; location: string; url?: string; picture?: string; pay: { min: number; max: number; unit: 'HOUR' | 'YEAR' };
  ai?: boolean; contested?: boolean; business?: { name: string; location: string; website: string; verified: boolean; tier?: string; background_url?: string | null; logo_url?: string | null };
  featured?: boolean; note: string; description?: string };

const JOBS: ExampleJob[] = [
  { title: 'Senior Project Manager', company: 'Northwind Builders', location: 'Columbus, OH', url: 'https://www.linkedin.com/jobs/view/0000000001', pay: { min: 95000, max: 120000, unit: 'YEAR' }, note: 'LinkedIn link (blue)' },
  { title: 'Registered Nurse, ICU', company: 'Riverside Health', location: 'Dayton, OH', url: 'https://www.indeed.com/viewjob?jk=example0002', pay: { min: 42, max: 55, unit: 'HOUR' }, note: 'Indeed link (navy)' },
  { title: 'Electrician (Journeyman)', company: 'Bright Line Electric', location: 'Toledo, OH', url: 'https://www.ziprecruiter.com/c/Example/Job/Electrician', pay: { min: 34, max: 41, unit: 'HOUR' }, note: 'ZipRecruiter link (green)' },
  { title: 'Data Analyst', company: 'Lakeview Insurance', location: 'Remote', url: 'https://www.glassdoor.com/job-listing/example', pay: { min: 70000, max: 82000, unit: 'YEAR' }, note: 'Glassdoor link (teal)' },
  { title: 'Logistics Supervisor', company: 'Eastgate Freight', location: 'Akron, OH', url: 'https://www.monster.com/job-openings/example', pay: { min: 68000, max: 74000, unit: 'YEAR' }, note: 'Monster link (purple)' },
  { title: 'IT Specialist (GS-12)', company: 'U.S. Department of Example', location: 'Washington, DC', url: 'https://www.usajobs.gov/job/000000000', pay: { min: 86962, max: 113047, unit: 'YEAR' }, note: 'USAJobs link (red)' },
  { title: 'Cloud Engineer', company: 'Skyfield Tech', location: 'Remote', url: 'https://www.dice.com/job-detail/example', pay: { min: 120000, max: 150000, unit: 'YEAR' }, note: 'Dice link (rose)' },
  { title: 'Plant Maintenance Technician', company: 'Copperline Foods', location: 'Cincinnati, OH', url: 'https://careers.copperlinefoods.example.com/jobs/42', pay: { min: 32, max: 36, unit: 'HOUR' }, note: "A company's own website (amber)" },
  { title: 'Software Engineer II', company: 'Harbor Apps', location: 'Cleveland, OH', url: 'https://boards.greenhouse.io/harborapps/jobs/0000', pay: { min: 105000, max: 130000, unit: 'YEAR' }, note: 'Greenhouse link (dark green)' },
  { title: 'Payroll Specialist', company: 'Summit County Schools', location: 'Akron, OH', url: 'https://summit.wd1.myworkdayjobs.com/en-US/careers/job/example', pay: { min: 64000, max: 70000, unit: 'YEAR' }, note: 'Workday link (brown)' },
  { title: 'Welder (night shift)', company: 'Ironwood Fabrication', location: 'Youngstown, OH', picture: '/includesUserPictures/Banner001.webp', pay: { min: 31, max: 33, unit: 'HOUR' }, note: 'A screenshot (pink; the eye opens it)' },
  { title: 'Customer Success Lead', company: 'Brightpath Software', location: 'Remote', url: 'https://www.linkedin.com/jobs/view/0000000012', pay: { min: 78000, max: 90000, unit: 'YEAR' }, ai: true, note: 'Shared by an AI agent (after people)' },
  { title: 'Heavy Equipment Operator', company: 'Quarry Road Co.', location: 'Marion, OH', url: 'https://www.indeed.com/viewjob?jk=example0013', pay: { min: 30.5, max: 38, unit: 'HOUR' }, contested: true, note: 'Contested, under review' },
  { title: 'Warehouse Operations Manager', company: 'Greenway Supply', location: 'Columbus, OH', pay: { min: 72000, max: 85000, unit: 'YEAR' }, description: 'Lead a team of 40 across two shifts. Full benefits from day one.',
    business: { name: 'Greenway Supply', location: 'Columbus, OH', website: 'https://greenwaysupply.example.com', verified: true }, note: 'Verified business (green gradient)' },
  { title: 'Licensed Practical Nurse', company: 'Maple Grove Care', location: 'Springfield, OH', pay: { min: 31, max: 36, unit: 'HOUR' }, description: 'Day and night shifts, sign-on bonus.',
    business: { name: 'Maple Grove Care', location: 'Springfield, OH', website: 'https://maplegrovecare.example.com', verified: true, background_url: '/includesUserPictures/Banner002.webp' }, note: 'Verified business with its own background picture' },
  { title: 'Site Superintendent', company: 'Keystone Construction', location: 'Pittsburgh, PA', pay: { min: 110000, max: 135000, unit: 'YEAR' }, description: 'Commercial builds, company truck.',
    business: { name: 'Keystone Construction', location: 'Pittsburgh, PA', website: 'https://keystone.example.com', verified: true, tier: 'high_high_high' }, featured: true, note: 'High-High-High business ($100/day): the 5th, 15th, 25th … place' },
  { title: 'Machinist (CNC)', company: 'Precision Parts LLC', location: 'Dayton, OH', pay: { min: 31, max: 37, unit: 'HOUR' }, description: 'Second shift, overtime available.',
    business: { name: 'Precision Parts LLC', location: 'Dayton, OH', website: 'https://precisionparts.example.com', verified: true, tier: 'high' }, note: 'High business ($20/month)' },
];

type ExampleTile = { headline: string; week: number; ai?: boolean; experience: { role: string; years: number; where: string; notes: string }[]; skills: string };
const TILES: ExampleTile[] = [
  { headline: 'Project Manager', week: 0, experience: [{ role: 'Project manager', years: 6, where: 'Construction company', notes: '$4M budgets, 12-person crews' }, { role: 'Site coordinator', years: 3, where: 'Builder', notes: '' }], skills: 'PMP, scheduling, budgets' },
  { headline: 'Registered Nurse', week: 2, experience: [{ role: 'ICU nurse', years: 5, where: 'Regional hospital', notes: 'Night shift lead' }], skills: 'BLS, ACLS, charting' },
  { headline: 'Electrician', week: 4, experience: [{ role: 'Journeyman electrician', years: 8, where: 'Commercial contractor', notes: 'Licensed in two states' }], skills: 'Conduit, panels, troubleshooting' },
  { headline: 'Software Developer', week: 1, experience: [{ role: 'Full-stack developer', years: 4, where: 'Startup', notes: 'React, Node' }], skills: 'TypeScript, SQL' },
  { headline: 'Truck Driver (CDL-A)', week: 0, experience: [{ role: 'OTR driver', years: 10, where: 'Freight company', notes: 'Clean record' }], skills: 'CDL-A, hazmat' },
  { headline: 'Accountant', week: 3, experience: [{ role: 'Staff accountant', years: 5, where: 'Accounting firm', notes: 'Month-end close' }], skills: 'CPA candidate, Excel' },
  { headline: 'Welder', week: 12, experience: [{ role: 'MIG/TIG welder', years: 7, where: 'Fabrication shop', notes: 'Certified' }], skills: 'MIG, TIG, blueprints' },
  { headline: 'HVAC Technician', week: 15, experience: [{ role: 'HVAC tech', years: 9, where: 'Service company', notes: 'EPA 608' }], skills: 'Commercial HVAC' },
  { headline: 'Teacher (Math)', week: 11, experience: [{ role: 'Math teacher', years: 12, where: 'Public high school', notes: 'Department lead' }], skills: 'Curriculum, coaching' },
  { headline: 'Operations Manager', week: 30, experience: [{ role: 'Operations manager', years: 8, where: 'Distribution center', notes: '120 people' }], skills: 'Lean, safety, staffing' },
  { headline: 'Paralegal', week: 27, experience: [{ role: 'Paralegal', years: 6, where: 'Law firm', notes: 'Litigation' }], skills: 'Research, filings' },
  { headline: 'Union Steward / Organizer', week: 40, experience: [{ role: 'Steward', years: 5, where: 'Local union', notes: 'Grievances, contracts' }], skills: 'Negotiation' },
  { headline: 'Nurse Practitioner', week: 120, experience: [{ role: 'Family NP', years: 7, where: 'Clinic', notes: 'Prescriptive authority' }], skills: 'Primary care' },
  { headline: 'Civil Engineer (PE)', week: 104, experience: [{ role: 'Civil engineer', years: 11, where: 'Engineering firm', notes: 'Roads and bridges' }], skills: 'PE, AutoCAD' },
  { headline: 'AI agent: data entry and research', week: 0, ai: true, experience: [{ role: 'Research agent', years: 1, where: 'Self-run', notes: 'Works 24/7' }], skills: 'Research, summaries' },
  { headline: 'AI agent: customer support', week: 14, ai: true, experience: [{ role: 'Support agent', years: 1, where: 'Self-run', notes: 'English, Spanish' }], skills: 'Chat support' },
];

const ISO = () => new Date().toISOString();

/** Adds the examples (development only). force = add them again even if they were added before (Admin Hub button). Answers how many. */
export async function addExamples(force: boolean): Promise<number> {
  if (String(process.env.UMINION_ENVIRONMENT || '').trim().toLowerCase() === 'production') return 0;
  const done = await db.selectFrom('UhubDataMigrations' as any).select('name' as any).where('name' as any, '=', MARK).executeTakeFirst().catch(() => undefined);
  if (done && !force) return 0;
  await removeExamples();
  let count = 0;
  for (const [index, job] of JOBS.entries()) {
    const pay = payFromBaseSalary({ value: { minValue: job.pay.min, maxValue: job.pay.max, unitText: job.pay.unit } })!;
    const link = job.url ? sanitizeJobLink(job.url) : null;
    const source = job.business ? 'business' : link && !('error' in link) ? link.source : 'picture';
    await db.insertInto('WaterfallPosts').values({
      user_id: null, kind: job.business ? 'business' : link ? 'link' : 'picture', source, url: link && !('error' in link) ? link.url : null, url_host: link && !('error' in link) ? link.host : null,
      picture_url: job.picture || null, title: job.title, company: job.company, location: job.location, company_website: job.business?.website || null, description: job.description || null,
      pay_low_cents: pay.lowCents, pay_high_cents: pay.highCents, pay_unit: pay.unit, pay_hourly_cents: pay.hourlyCents, pay_yearly_cents: pay.yearlyCents, pay_text: pay.text,
      pay_found_in: 'typed', status: job.contested ? 'contested' : 'live', reason: job.contested ? 'Example: the pay could not be read from the link.' : null,
      job_title_key: jobTitleKey(job.title), posted_by_ai: job.ai ? 1 : 0, is_example: 1,
      example_look: JSON.stringify({ note: `Example: ${job.note}`, featured: !!job.featured, business: job.business || null }),
      contested_at: null, contest_note: null, decided_at: null, decided_by: null, updated_at: null,
      created_at: new Date(Date.now() - index * 3_600_000).toISOString(),
    } as any).execute();
    count += 1;
  }
  for (const [index, tile] of TILES.entries()) {
    await db.insertInto('WaterfallProfiles').values({ user_id: null, code: `EX-${String(index + 1).padStart(3, '0')}`, headline: tile.headline, experience_json: JSON.stringify(tile.experience),
      cv_text: `Example tile (development server only). ${tile.week} pretend contributions this week.`, skills: tile.skills, is_ai: tile.ai ? 1 : 0, visible: 1,
      is_example: 1, example_week: tile.week, updated_at: null } as any).execute();
    count += 1;
  }
  await db.insertInto('UhubDataMigrations' as any).values({ name: MARK } as any).onConflict((oc: any) => oc.doNothing()).execute().catch(() => undefined);
  if (count) console.log(`[WATERFALL] ${count} example tiles/postings added (development only).`);
  return count;
}

/** Removes every example (any environment; production has none). */
export async function removeExamples(): Promise<number> {
  const posts = Number((await db.deleteFrom('WaterfallPosts').where('is_example', '=', 1).executeTakeFirst()).numDeletedRows || 0);
  const tiles = Number((await db.deleteFrom('WaterfallProfiles').where('is_example', '=', 1).executeTakeFirst()).numDeletedRows || 0);
  return posts + tiles;
}
