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

const MARK = 'waterfall-examples-v2'; // v5.01.09: tiles are roles now (v1 = one tile per member)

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
    business: { name: 'Keystone Construction', location: 'Pittsburgh, PA', website: 'https://keystone.example.com', verified: true, tier: 'high_high_high' }, featured: true, note: 'High-High-High business ($200/month): the 5th, 15th, 25th … place' },
  { title: 'Machinist (CNC)', company: 'Precision Parts LLC', location: 'Dayton, OH', pay: { min: 31, max: 37, unit: 'HOUR' }, description: 'Second shift, overtime available.',
    business: { name: 'Precision Parts LLC', location: 'Dayton, OH', website: 'https://precisionparts.example.com', verified: true, tier: 'high' }, note: 'High business ($20/day)' },
];

// v5.01.09: each example member has 1–3 roles (each its own tile) with notes, trades, degrees and languages, so the Min and its lines show.
type ExampleRole = { role: string; years: number; months?: number; notes: string[]; trades?: { name: string; years: number }[]; degrees?: { level: string; field: string }[];
  mainLanguage?: string; languages?: string };
type ExampleTile = { week: number; ai?: boolean; roles: ExampleRole[] };
const TILES: ExampleTile[] = [
  { week: 0, roles: [{ role: 'Project Manager', years: 6, notes: ['Ran $4M builds with 12-person crews', 'Scheduling, budgets, safety walks'], degrees: [{ level: 'bachelors', field: 'Construction Management' }] },
    { role: 'Site Coordinator', years: 3, notes: ['Daily logs and deliveries'] }] },
  { week: 2, roles: [{ role: 'Registered Nurse (ICU)', years: 5, notes: ['Night shift lead', 'BLS, ACLS'], degrees: [{ level: 'bachelors', field: 'Nursing' }], languages: 'Spanish' }] },
  { week: 4, roles: [{ role: 'Electrician', years: 8, months: 4, notes: ['Licensed in two states', 'Panels, conduit, troubleshooting'], trades: [{ name: 'Journeyman Electrician', years: 8 }] }] },
  { week: 1, roles: [{ role: 'Software Developer', years: 4, notes: ['React and Node', 'Shipped 3 apps'], degrees: [{ level: 'associates', field: 'Computer Science' }] }] },
  { week: 0, roles: [{ role: 'Truck Driver (CDL-A)', years: 10, notes: ['Clean record', 'Hazmat'], trades: [{ name: 'CDL-A', years: 10 }] }] },
  { week: 3, roles: [{ role: 'Accountant', years: 5, notes: ['Month-end close', 'CPA candidate'], degrees: [{ level: 'bachelors', field: 'Accounting' }, { level: 'masters', field: 'Taxation' }] }] },
  { week: 12, roles: [{ role: 'Welder', years: 7, notes: ['MIG and TIG, certified', 'Reads blueprints'], trades: [{ name: 'Certified Welder', years: 7 }, { name: 'Pipefitter', years: 2 }] }] },
  { week: 15, roles: [{ role: 'HVAC Technician', years: 9, notes: ['EPA 608', 'Commercial systems'], trades: [{ name: 'HVAC', years: 9 }] }] },
  { week: 11, roles: [{ role: 'Math Teacher', years: 12, notes: ['Department lead', 'Curriculum and coaching'], degrees: [{ level: 'masters', field: 'Education' }] }] },
  { week: 30, roles: [{ role: 'Operations Manager', years: 8, notes: ['120 people across two shifts', 'Lean and safety'], degrees: [{ level: 'bachelors', field: 'Business' }] },
    { role: 'Shift Supervisor', years: 4, notes: ['Staffing and training'] }, { role: 'Forklift Trainer', years: 2, notes: ['OSHA certified trainer'] }] },
  { week: 27, roles: [{ role: 'Paralegal', years: 6, notes: ['Litigation', 'Research and filings'], degrees: [{ level: 'associates', field: 'Paralegal Studies' }] }] },
  { week: 40, roles: [{ role: 'Union Steward / Organizer', years: 5, notes: ['Grievances and contracts'], mainLanguage: 'English', languages: 'Spanish, Portuguese' }] },
  { week: 120, roles: [{ role: 'Nurse Practitioner', years: 7, notes: ['Family practice', 'Prescriptive authority'], degrees: [{ level: 'masters', field: 'Nursing' }, { level: 'phd', field: 'Nursing Practice' }] }] },
  { week: 104, roles: [{ role: 'Civil Engineer (PE)', years: 11, notes: ['Roads and bridges', 'AutoCAD'], degrees: [{ level: 'bachelors', field: 'Civil Engineering' }, { level: 'masters', field: 'Structural Engineering' }] }] },
  { week: 0, ai: true, roles: [{ role: 'AI agent: data entry and research', years: 1, notes: ['Works 24/7', 'Summaries and research'] }] },
  { week: 14, ai: true, roles: [{ role: 'AI agent: customer support', years: 1, notes: ['Chat support'], languages: 'Spanish' }] },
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
    const code = `EX-${String(index + 1).padStart(3, '0')}`;
    const profile = await db.insertInto('WaterfallProfiles').values({ user_id: null, code, headline: tile.roles[0].role, experience_json: null,
      cv_text: null, skills: null, is_ai: tile.ai ? 1 : 0, visible: 1, looking: 1, looking_until: null, roles_migrated: 1,
      is_example: 1, example_week: tile.week, updated_at: null } as any).returning('id').executeTakeFirstOrThrow();
    for (const [position, r] of tile.roles.entries()) {
      await db.insertInto('WaterfallRoles').values({ profile_id: Number(profile.id), user_id: null, position, role: r.role, months: r.years * 12 + (r.months || 0),
        notes_json: JSON.stringify(r.notes), trades_json: JSON.stringify((r.trades || []).map(t => ({ name: t.name, months: t.years * 12 }))),
        degrees_json: JSON.stringify(r.degrees || []), main_language: r.mainLanguage || 'English', multilingual: r.languages ? 1 : 0, languages: r.languages || null,
        resume_path: null, resume_kind: null, resume_at: null, is_example: 1, created_at: ISO(), updated_at: null } as any).execute();
    }
    count += 1;
  }
  await db.insertInto('UhubDataMigrations' as any).values({ name: MARK } as any).onConflict((oc: any) => oc.doNothing()).execute().catch(() => undefined);
  if (count) console.log(`[WATERFALL] ${count} example tiles/postings added (development only).`);
  return count;
}

/** Removes every example (any environment; production has none). */
export async function removeExamples(): Promise<number> {
  const posts = Number((await db.deleteFrom('WaterfallPosts').where('is_example', '=', 1).executeTakeFirst()).numDeletedRows || 0);
  await db.deleteFrom('WaterfallRoles').where(eb => eb.or([eb('is_example', '=', 1), eb('profile_id', 'in', db.selectFrom('WaterfallProfiles').select('id').where('is_example', '=', 1))])).execute();
  const tiles = Number((await db.deleteFrom('WaterfallProfiles').where('is_example', '=', 1).executeTakeFirst()).numDeletedRows || 0);
  return posts + tiles;
}
