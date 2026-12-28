// /handbook/ — the complete technical handbook of ACRI Journals and AES, plus SEO tools.
// Public by URL but unlisted: not in any menu, not in the sitemap, and marked noindex.
// Everything in the "Reference" parts is read from the source code at every build, so it cannot go out of date.
// NEVER put secrets here: the page is publicly reachable. Settings are listed by name only, never by value.
import fs from 'node:fs';
import path from 'node:path';

const rd = (ROOT, f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return ''; } };
const evalBlock = (src, name) => {
  const m = src.match(new RegExp('const ' + name + ' = ([\\[{][^\\n]*[\\]}]);')) || src.match(new RegExp('const ' + name + ' = ([\\[{][\\s\\S]*?\\n[\\]}]);'));
  if (!m) return null; try { return Function('"use strict";return ' + m[1])(); } catch (e) { return null; }
};

/** Facts extracted from the code. */
function fromCode(ROOT) {
  const dir = path.join(ROOT, 'apps-script');
  const gs = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort() : [];
  const all = gs.map(f => rd(ROOT, 'apps-script/' + f)).join('\n');
  const cfg = rd(ROOT, 'apps-script/00_Config.gs'), api = rd(ROOT, 'apps-script/08_Api.gs'), set = rd(ROOT, 'apps-script/16_Settings.gs'), setup = rd(ROOT, 'apps-script/09_Setup.gs'), mails = rd(ROOT, 'apps-script/04_Emails.gs');
  const modules = gs.map(f => {
    const s = rd(ROOT, 'apps-script/' + f), doc = (s.match(/^\/\*\*([\s\S]*?)\*\//) || [])[1] || (s.match(/^\/\/ ?(.*)/) || [])[1] || '';
    return { file: f, lines: s.split('\n').length, doc: doc.replace(/^\s*\* ?/gm, '').trim(), fns: [...s.matchAll(/^function ([A-Za-z0-9_]+)\(/gm)].map(m => m[1]) };
  });
  const mapOf = (name) => { const m = api.match(new RegExp('const ' + name + ' = \\{([\\s\\S]*?)\\n\\};')); return m ? [...m[1].matchAll(/'([a-zA-Z.]+)':\s*([A-Za-z0-9_]+)/g)].map(x => ({ action: x[1], fn: x[2] })) : []; };
  const settings = [...set.matchAll(/\[\s*'([^']+)',\s*'([A-Z0-9_]+)',\s*'([^']+)',\s*'([a-z]+)',\s*'((?:[^'\\]|\\.)*)'/g)].map(m => ({ group: m[1], key: m[2], label: m[3], type: m[4], help: m[5].replace(/\\'/g, "'") }));
  const senders = (() => { const m = mails.match(/const SENDER = \{([\s\S]*?)\n\};/); const o = {}; if (m) [...m[1].matchAll(/([a-z_]+):\s*'([a-z]+)'/g)].forEach(x => o[x[1]] = x[2]); return o; })();
  const templates = [...new Set([...all.matchAll(/^\s{2}([a-z][a-z0-9_]*): d => \[/gm)].map(m => m[1]))].sort();
  const refs = [...new Set([...all.matchAll(/nextRef_\('([A-Z]+)'\)/g)].map(m => m[1]))].sort();
  const daily = ((setup.match(/\[(dailyReminders[^\]]*)\]\.forEach/) || [])[1] || '').split(',').map(s => s.trim()).filter(Boolean);
  return {
    version: (cfg.match(/VERSION: '([^']+)'/) || [])[1] || '',
    modules, schema: evalBlock(cfg, 'SCHEMA') || {}, roles: evalBlock(cfg, 'ROLES') || {}, fileKinds: evalBlock(cfg, 'FILE_KINDS') || {},
    status: evalBlock(rd(ROOT, 'apps-script/05_Workflow.gs'), 'STATUS') || evalBlock(cfg, 'STATUS') || {},
    decisions: evalBlock(rd(ROOT, 'apps-script/05_Workflow.gs'), 'DECISIONS') || evalBlock(cfg, 'DECISIONS') || {},
    publicApi: mapOf('PUBLIC'), privateApi: mapOf('PRIVATE'), settings, senders, templates, refs, daily,
    duties: evalBlock(rd(ROOT, 'apps-script/10_Team.gs'), 'ROLE_DUTIES') || {},
    jsamLevels: evalBlock(rd(ROOT, 'apps-script/22_Jsam.gs'), 'JSAM_LEVELS') || {},
    ecStatus: evalBlock(rd(ROOT, 'apps-script/21_Committees.gs'), 'EC_STATUS') || {},
  };
}

/** SEO audit of every built page in dist/. */
export function seoAudit(DIST, BASE, sitemapUrls) {
  const inMap = new Set(sitemapUrls.map(u => u.replace(BASE, '')));
  const out = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!['assets', '_print', 'portal', 'jsam', 'proofs', 'search', 'downloads'].includes(e.name)) walk(p); }
    else if (e.name === 'index.html') out.push(p);
  });
  walk(DIST);
  return out.map(f => {
    const h = fs.readFileSync(f, 'utf8'), url = '/' + path.relative(DIST, path.dirname(f)).split(path.sep).join('/') + '/';
    const u = url === '//' ? '/' : url;
    const dec = (t) => t.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const pick = (re) => dec(((h.match(re) || [])[1] || '').trim());
    const title = pick(/<title>([^<]*)<\/title>/), desc = pick(/<meta name="description" content="([^"]*)"/);
    const redirect = /http-equiv="refresh"/.test(h);
    const noindex = redirect || /<meta name="robots" content="[^"]*noindex/.test(h);
    const imgs = (h.match(/<img\b[^>]*>/g) || []), noAlt = imgs.filter(i => !/\balt=/.test(i)).length; // alt="" is correct for decorative images
    const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => { try { const o = JSON.parse(m[1]); return o['@type'] || (o['@graph'] ? 'Graph' : '?'); } catch (e) { return 'invalid'; } });
    const text = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const r = { url: u, redirect, title, tl: title.length, desc, dl: desc.length, canonical: !!pick(/<link rel="canonical" href="([^"]*)"/), noindex, h1: (h.match(/<h1\b/g) || []).length, og: /property="og:image"/.test(h), ld: ld.join(', '), scholar: /name="citation_title"/.test(h), sitemap: inMap.has(u), words: text.split(' ').length, noAlt };
    const issues = [];
    if (!noindex) {
      if (!title) issues.push('no title'); else if (title.length > 65) issues.push('title over 65 characters'); else if (title.length < 15) issues.push('title very short');
      if (!desc) issues.push('no meta description'); else if (desc.length > 165) issues.push('description over 165 characters'); else if (desc.length < 50) issues.push('description under 50 characters');
      if (!r.canonical) issues.push('no canonical link');
      if (r.h1 !== 1) issues.push(r.h1 + ' h1 headings');
      if (!r.sitemap && u !== '/404.html/') issues.push('not in sitemap');
      if (noAlt) issues.push(noAlt + ' image(s) without alt text');
      if (r.words < 120) issues.push('thin content (' + r.words + ' words)');
      if (/\/fullarticle\//.test(u) && !r.scholar) issues.push('article without Google Scholar tags');
    }
    r.issues = issues;
    return r;
  }).sort((a, b) => b.issues.length - a.issues.length || a.url.localeCompare(b.url));
}

export function handbookPage({ ROOT, DIST, BASE, site, layout, esc, urls, journals }) {
  const C = fromCode(ROOT), seo = seoAudit(DIST, BASE, urls);
  const indexable = seo.filter(r => !r.noindex), withIssues = indexable.filter(r => r.issues.length);
  const T = (rows, head) => `<div class="hb-t"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const code = (s) => `<code>${esc(s)}</code>`;
  const toc = [];
  const H2 = (id, t) => { toc.push([id, t]); return `<h2 id="${id}">${t}</h2>`; };
  const tree = (rel, depth = 0, max = 2) => { const d = path.join(ROOT, rel); if (!fs.existsSync(d) || depth > max) return ''; return fs.readdirSync(d, { withFileTypes: true }).filter(e => !e.name.startsWith('.') && e.name !== 'node_modules' && !(rel === 'content/articles' && depth > 0)).sort((a, b) => (b.isDirectory() - a.isDirectory()) || a.name.localeCompare(b.name)).slice(0, 60).map(e => '  '.repeat(depth) + (e.isDirectory() ? e.name + '/' : e.name) + '\n' + (e.isDirectory() && depth < max ? tree(rel + '/' + e.name, depth + 1, max) : '')).join(''); };
  const siteKeys = Object.entries(site).map(([k, v]) => `<tr><td>${code(k)}</td><td>${esc(typeof v === 'object' ? JSON.stringify(v) : String(v)).slice(0, 160)}</td></tr>`);
  const deploy = rd(ROOT, '.github/workflows/deploy.yml') || rd(ROOT, '.github/workflows/' + (fs.existsSync(path.join(ROOT, '.github/workflows')) ? fs.readdirSync(path.join(ROOT, '.github/workflows'))[0] || '' : ''));
  const wrangler = rd(ROOT, 'wrangler.jsonc');
  const ver = (C.version || '').replace(/^(\d+\.\d+).*/, '$1');

  const body = `
${H2('purpose', '0. What this handbook is')}
<p>This is the complete technical description of ACRI Journals: the website, the editorial system (AES), the committees, and how every part is connected. It is written so that someone who has never seen the project, or an AI assistant given this page, can understand, maintain or <b>rebuild the whole platform from nothing</b>. The reference sections (database, API, settings, roles, emails, statuses, triggers, reference numbers) are generated from the source code each time the site is built, so they always match the running version: <b>AES ${esc(C.version)}</b>, built ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC.</p>
<p class="hb-warn">This page is reachable by anyone who has the link, but it is not linked from the site, not in the sitemap and not indexed by search engines. It must never contain passwords, tokens or keys. Settings are listed by name only.</p>

${H2('architecture', '1. Architecture at a glance')}
<div class="hb-arch">
<div><b>Readers, authors, editors</b><span>Browser</span></div><i>↓</i>
<div class="w"><b>Website</b><span>${esc(BASE)}</span><small>Static HTML built from the GitHub repository and served by Cloudflare (Worker with static assets). Includes the portal app at /portal/, JSAM at /jsam/, /verify/.</small></div><i>↓ HTTPS POST (JSON)</i>
<div class="w"><b>AES · ACRI Editorial System</b><span>Google Apps Script web app</span><small>All logic and permissions. One endpoint (${code('doPost')}) dispatches every action. Data in a Google Sheet; files in Google Drive.</small></div>
<div class="hb-side"><div><b>Google Sheet</b><small>the database, one tab per table</small></div><div><b>Google Drive</b><small>manuscripts, letters, PDFs</small></div><div><b>GitHub</b><small>AES commits journal.json, board data, committees and articles for production</small></div><div><b>ZeptoMail / Zoho Mail</b><small>sending email from journal, editors@, ethics@, jsam@; mailboxes for replies</small></div><div><b>Zenodo (CERN)</b><small>DOIs and archiving</small></div></div>
<i>↓ git push → GitHub Action</i>
<div class="w"><b>Build pipeline</b><span>GitHub Actions on every push to main</span><small>ingest manuscripts (pandoc) → build site (build/build.mjs) → typeset PDFs (Playwright + Chrome) → deploy to Cloudflare (wrangler).</small></div>
</div>
<p><b>The golden rule:</b> the Google Sheet is the source of truth for people, manuscripts, reviews, decisions, committees and logs. The GitHub repository is the source of truth for what is published (journal settings, boards, articles, policies, site code). AES writes to GitHub whenever something public changes, and every push rebuilds the site.</p>

${H2('services', '2. Accounts and services needed')}
${T([
  ['Google account (Workspace or Gmail)', 'Owns the EMS Google Sheet, the bound Apps Script project (AES) and the Drive folder "ACRI Journals — Manuscript Files". The web app is deployed as "Execute as: me, Anyone can access".'],
  ['GitHub repository', 'All site code, content and this handbook. Actions secrets: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID. A fine-grained token with contents read/write is stored in AES as GITHUB_TOKEN so AES can commit.'],
  ['Cloudflare', 'Domain DNS and the Worker that serves dist/ (settings in wrangler.jsonc). Headers from dist/_headers.'],
  ['ZeptoMail (Zoho)', 'Transactional email API. The sending domain must be verified (SPF, DKIM). Token in AES settings. Without it AES falls back to Gmail (MailApp), with low daily limits.'],
  ['Zoho Mail', 'Real mailboxes or aliases for the addresses people reply to: the journal addresses, editor@, ethics@, jsam@, privacy@, grievance@.'],
  ['Zenodo', 'Account and API token (in AES settings) for reserving and registering DOIs and archiving published PDFs.'],
].map(([a, b]) => `<tr><td><b>${a}</b></td><td>${b}</td></tr>`), ['Service', 'What it is used for'])}

${H2('repo', '3. The repository')}
<pre class="hb-pre">${esc(tree('.', 0, 1))}</pre>
${T([
  ['apps-script/', 'AES backend, one file per module (see section 4). apps-script-single/Code.gs is the same code concatenated into one file, rebuilt with npm run gs:single.'],
  ['portal/', 'The single-page portal app (portal.js, portal.css, index.html). Served at /portal/ and, in JSAM mode, at /jsam/ (window.AES_MODE = "jsam").'],
  ['build/build.mjs', 'Builds every page of the website into dist/ from config/ and content/.'],
  ['build/ingest.mjs', 'Converts manuscripts sent to production (content/incoming/&lt;ID&gt;/, Word files) into articles (content/articles/&lt;journal&gt;/&lt;ID&gt;/article.json + figures) with pandoc.'],
  ['build/pdf.mjs', 'Typesets article PDFs and the all-policies PDF with Playwright/Chrome; caches results in content/typeset/ by content hash.'],
  ['build/policies.mjs, policies-extra.mjs', 'The text of every policy (/policies/&lt;slug&gt;/ and the merged PDF).'],
  ['build/org.mjs', 'The organisation map (/organisation/); role duties are read from ROLE_DUTIES in apps-script/10_Team.gs.'],
  ['build/handbook.mjs', 'This handbook and the SEO audit.'],
  ['config/site.json', 'Site-wide settings (section 9).'],
  ['config/aes-errors.json', 'Error codes shown to users and on /aes/errors/.'],
  ['content/journals/&lt;slug&gt;/journal.json', 'Each journal: name, code, ISSN, scope, accent colour, board (written by AES), JSAM status, hosting details.'],
  ['content/articles/', 'Published articles, one folder each.'],
  ['content/management.json, ethics-committee.json', 'Written by AES: the management team and the Ethics Committee members, for the public pages.'],
  ['content/typeset/', 'Cached PDFs, named by content hash.'],
  ['site/assets/', 'CSS, JS, fonts and images of the website.'],
  ['templates/', 'The Word manuscript templates offered to authors.'],
  ['.github/workflows/', 'The build-and-deploy Action (section 10).'],
].map(([a, b]) => `<tr><td>${code(a.replace(/&lt;/g, '<').replace(/&gt;/g, '>'))}</td><td>${b}</td></tr>`), ['Path', 'Purpose'])}

${H2('modules', '4. AES backend modules (reference)')}
<p>Apps Script loads the files in order. Shared helpers: ${code('all_')}, ${code('where_')}, ${code('find_')}, ${code('insert_')}, ${code('update_')} (01_Db, with a per-request cache), ${code('need_')} (throws a user-facing error), ${code('session_')} (02_Auth), ${code('mailTemplate_')} (04_Emails), ${code('ghCommit_')} (03_Integrations), ${code('letterheadHtml_')} and ${code('htmlToPdf_')} (17_Letters).</p>
${C.modules.map(m => `<details class="hb-d"><summary>${code(m.file)} <span>${m.lines} lines · ${m.fns.length} functions</span></summary>${m.doc ? `<p style="white-space:pre-wrap">${esc(m.doc)}</p>` : ''}<p class="hb-fns">${m.fns.map(f => code(f)).join(' ')}</p></details>`).join('')}

${H2('database', '5. Database: the Google Sheet (reference)')}
<p>Each table is a tab whose first row holds the column names below. ${code('setup()')} creates missing tabs and appends missing columns (it never deletes or reorders). Columns holding JSON are encoded as text. New columns are always added at the end.</p>
${Object.entries(C.schema).map(([t, cols]) => `<details class="hb-d"><summary>${code(t)} <span>${cols.length} columns</span></summary><p class="hb-fns">${cols.map(c => code(c)).join(' ')}</p></details>`).join('')}

${H2('api', '6. API actions (reference)')}
<p>The website and portal call AES with ${code('POST {apiUrl}')}, body ${code('{"action": "...", "token": "...", ...}')} as text/plain (to avoid a CORS preflight). Responses are ${code('{ok: true, ...}')} or ${code('{ok: false, error, code}')}. <b>Public</b> actions need no sign-in. <b>Private</b> actions need a session token from ${code('auth.login')}; each function checks the user's role itself. A JSAM session (signed in with ${code('scope: "jsam"')} on /jsam/) can only call ${code('jsam.*')} actions, and the normal session cannot take JSAM actions.</p>
${T(C.publicApi.map(a => `<tr><td>${code(a.action)}</td><td>${code(a.fn)}</td><td>public</td></tr>`).concat(C.privateApi.map(a => `<tr><td>${code(a.action)}</td><td>${code(a.fn)}</td><td>${/^jsam\./.test(a.action) ? 'JSAM session' : 'signed in'}</td></tr>`)), ['Action', 'Function', 'Access'])}

${H2('settings', '7. Settings (Script Properties, reference)')}
<p>Stored as Apps Script Script Properties and edited in the portal at Admin → Settings. <b>Values are never shown here.</b></p>
${T(C.settings.map(s => `<tr><td>${esc(s.group)}</td><td>${code(s.key)}</td><td>${esc(s.label)}</td><td>${esc(s.help)}</td></tr>`), ['Group', 'Key', 'Label', 'Meaning'])}
<p>Also used: ${code('GITHUB_REPO')}, ${code('GITHUB_BRANCH')}, ${code('ADMIN_EMAILS')} and the internal hashes ${code('EC_PAGE_HASH')} / sequence counters, all set by ${code('setup()')} or the Settings screen.</p>

${H2('roles', '8. Roles and permissions')}
${T([
  ['Author', 'Any signed-in account', 'Submit, revise, approve proofs, reply to the Ethics Committee, see own manuscripts.'],
  ['Reviewer', 'Invitation link (token)', 'Read the anonymised manuscript, submit a report, flag "needs the Ethics Committee".'],
  ['Editor / Senior Editor', 'Appointment (signed)', 'Handle assigned manuscripts, invite reviewers, recommend, refer to the Ethics Committee.'],
  ['Editor-in-Chief', 'Appointment (admin only)', 'Decide on manuscripts, appoint the team of the journal (except EICs), journal admin screens.'],
  ['Journal Admin', 'Appointment (hosted journals)', 'Journal settings, issues, team, JSAM notices of their journal. No decisions.'],
  ['Editorial Fellow (student)', 'Appointment (signed), up to one year; under 18 only with parent and school consent', 'Only the manuscripts an editor assigns, as an anonymised copy (manuscript and figures): checklist, summary, notes, reviewer suggestions (fellow.*). Not a board member: no editorial screens, no decisions, no committees.'],
  ['Board member', 'Appointment (signed)', 'Review, recommend; automatically a member of the Ethics Committee and JSAM.'],
  ['Controller of Journals', 'Management appointment (admin)', 'The office: technical check, production, publication, issues, teams (not EICs), indexing, email, letters, Ethics Committee admin. No Settings, People, decisions or JSAM actions. Default signatory.'],
  ['Strategist', 'Management appointment (admin)', 'Growth: statistics, indexing, partners, campaigns, hosting pipeline. No manuscripts.'],
  ['Admin', 'ADMIN_EMAILS or People → admin flag', 'Everything. One admin is the JSAM Administrator (JSAM_ADMIN_EMAIL).'],
  ['Ethics Committee', 'Automatic from confirmed boards; Chair and Member Secretary named by admin', 'Comment and vote; Chair/Secretary (or admin while none) issue decisions.'],
  ['JSAM member / Administrator', 'Automatic from boards (private) / JSAM_ADMIN_EMAIL', 'Members comment and recommend; only the Administrator acts. Separate sign-in at /jsam/.'],
].map(r => `<tr>${r.map((c, i) => `<td>${i ? esc(c) : '<b>' + esc(c) + '</b>'}</td>`).join('')}</tr>`), ['Role', 'How someone gets it', 'What they can do'])}
<p>Appointments live in the ${code('Appointments')} sheet (journal = slug, or ${code('_network')} for management roles). A role is effective only while the appointment is <i>active</i> (agreement signed) and in term; ${code('effectiveRoles_')} computes this on every request. Role keys: ${Object.entries(C.roles).map(([k, v]) => code(k) + ' ' + esc(v.label)).join(' · ')}.</p>
${Object.keys(C.duties).length ? `<details class="hb-d"><summary>Responsibilities printed in agreements and Letters of Appointment (ROLE_DUTIES)</summary>${Object.entries(C.duties).map(([k, d]) => `<p><b>${esc(k)}</b> ${esc(d.summary)}</p><ul>${d.duties.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</details>` : ''}

${H2('workflows', '9. How the main workflows run')}
<h3>Manuscript life cycle</h3>
<p>Statuses: ${Object.entries(C.status).map(([k, v]) => code(k) + ' ' + esc(v)).join(' → ')}.</p>
<ol><li><b>Submit</b> (${code('sub.save')} / ${code('sub.submit')}): six-step form; files to Drive; co-authors emailed. Blocked if JSAM has paused or suspended the journal.</li>
<li><b>Technical check</b> (${code('ed.tech')}, office): pass to the editors or return to the author.</li>
<li><b>Editor</b>: EIC or Senior Editor assigns a handling editor (${code('ed.assign')}) or desk-rejects.</li>
<li><b>Review</b>: the handling editor invites reviewers (${code('ed.invite')}); each reviewer gets a token link, accepts, reads the anonymised PDF and submits (${code('rev.save')}). AES sends reminders daily. A reviewer may tick "needs the Ethics Committee", which opens an ethics case.</li>
<li><b>Decision</b> (${code('ed.decide')}, EIC): ${Object.entries(C.decisions).map(([k, v]) => esc(typeof v === 'string' ? v : k)).join(', ')}. Accept is blocked while an ethics case is open.</li>
<li><b>Production</b> (${code('prod.*')}, office): DOI reserved on Zenodo; final files are committed to ${code('content/incoming/<ID>/')}; the GitHub Action converts them to an article; proofs go to the authors; on approval the office publishes, the DOI is registered, the PDF archived and certificates issued.</li></ol>
<h3>Ethics Committee</h3>
<p>Case statuses: ${Object.entries(C.ecStatus).map(([k, v]) => code(k) + ' ' + esc(v)).join(' · ')}. Sources: reviewer flag, editor/office referral (${code('ec.refer')}), or a researcher's study application (${code('ec.apply')}). Members comment and vote (${code('ec.comment')}); the Chair/Secretary (or admin while none) records the decision (${code('ec.decide')}), which produces a PDF on the committee letterhead (reference ${code('ACRIJ/YYYY/EC/NNN')}) emailed from ethics@. Members: confirmed board members of ACRI's own journals, synced daily (${code('committeeSync_')}); public list written to ${code('content/ethics-committee.json')}.</p>
<h3>JSAM</h3>
<p>Standing levels: ${Object.entries(C.jsamLevels).map(([k, v]) => code(k) + ' ' + esc(v.label)).join(' · ')}. Separate sign-in on /jsam/ (sessions with scope "jsam"). Admission cases open automatically from /start-a-journal/ applications; a new journal can be created only against an admitted case. The JSAM Administrator takes actions (${code('jsam.act')}): a letter (${code('ACRIJ/YYYY/JSAM/NNN')}) signed by the Controller and President is emailed from jsam@, the journal's ${code('jsamStatus')} is committed to journal.json (website banner; submissions closed when paused/suspended/delisted), and the step is appended to ${code('JsamLog')}. The Article record tool (${code('jsam.record')}) compares an article page with its AES record and repository history.</p>
<h3>Appointments</h3>
<p>Admin/EIC/Controller appoints by email (${code('team.appoint')}); the person signs the versioned agreement online (${code('agreement.sign')}); AES then issues a Letter of Appointment (${code('ACRIJ/YYYY/APT/NNN')}), updates the board in journal.json (or management.json) and adds board members to the committees. Terms end automatically, with a certificate of service.</p>
<h3>Certificates (AES 2.2)</h3>
<p>Certificates live in the ${code('Certs')} sheet as drafts, made automatically: peer review on ${code('rev.save')} (submit), publication for each author on ${code('prod.publish')} (or ${code('certs.make')} for older articles), participation and presentation after a conference. The office previews (${code('certs.preview')}, on screen or as a PDF marked PREVIEW), corrects (${code('certs.update')}) and issues (${code('certs.issue')}): a reference (${code('RVC')}, ${code('COP')}, ${code('CPC')}, ${code('CPP')}), a PDF on the letterhead, an entry in ${code('Letters')} for /verify/, and an email with the PDF from the journal or the system address. Issued certificates can be resent or revoked (/verify/ then shows Revoked). Review certificates never name the manuscript (double-blind).</p>
<h3>Conferences (AES 2.2)</h3>
<p>Sheets ${code('Conferences')}, ${code('ConfRegs')}, ${code('ConfPapers')}, ${code('ConfFeedback')}. Publishing a conference commits ${code('content/conferences/<slug>.json')}; the build makes /conferences/, /conferences/&lt;slug&gt;/ (registration form calling ${code('conf.info')} and ${code('conf.register')}, Event structured data) and /conferences/my/ (the registrant's link: ${code('conf.reg')}, ${code('conf.cancel')}, ${code('conf.feedback')}). Papers: ${code('conf.paperSubmit')} from /portal/#/conferences; the office accepts and can forward a paper (${code('conf.paperForward')}) as a prefilled draft submission in the linked journal. ${code('conferencesTick')} runs daily: the day after the end, certificate drafts; at end + ${14} days, the feedback email to everyone registered; at end + 28 days, ${code('confPurge_')} deletes registrations, attendance, papers and files, feedback, unissued drafts and the related email-log rows, keeping only totals, the NPS and the forwarded submission IDs (to list published papers).</p>
<h3>Search insights (AES 2.2)</h3>
<p>${code('search.insights')} (Admin, Controller, Strategist) reads Google Search Console with the script owner's account (scope ${code('webmasters.readonly')} in appsscript.json; property in setting ${code('SEARCH_CONSOLE_SITE')}), cached 6 hours, and the ${code('SearchTerms')} sheet, filled by ${code('public.searchLog')} from the site's search box (term and monthly counts only; emails and long numbers dropped; kept 13 months).</p>
<h3>DOIs on Zenodo, act as someone, My documents (AES 2.6)</h3>
<p><b>DOIs.</b> A DOI is reserved at acceptance (an unpublished Zenodo draft, ${code('zenodoReserve_')}). After ${code('prod.publish')}, ${code('productionTick')} (every 10 minutes) runs ${code('doiTick_')}: for each published article not yet registered it uploads the PDF to the draft's bucket, checks that the file arrived, saves the full metadata (abstract, keywords, volume, issue, ISSN, publisher), publishes, and confirms with Zenodo that the record is published (${code('zenodoPublishDep_')}). Zenodo cannot publish a record without its file, which is why drafts showed "0 files". Busy answers (429/5xx) are retried; a failure is kept on the submission (${code('flags.doiError')}, ${code('doiTries')}, ${code('doiNext')}) and shown on the manuscript page, and tries back off from 10 minutes to 6 hours, stopping after 12 (admins are emailed at the 3rd and the 12th). ${code('ZENODO_COMMUNITY')} is no longer sent with the record (a community review can hold it as a draft); the published record is offered to the community afterwards. Back issues use the same sequence.</p>
<p><b>Certificates of Publication</b> are issued and emailed automatically (${code('certAutoIssue_')}) when the DOI is registered, or at publication if Zenodo is not connected (setting ${code('CERT_AUTO_PUBLICATION')}).</p>
<p><b>Admin access.</b> Every admin has full access: JSAM (from the normal portal session, Admin → JSAM, or the /jsam/ sign-in), and the Ethics Committee (comment, recommend and record decisions; conflicts of interest still apply). ${code('JSAM_ADMIN_EMAIL')} now only receives JSAM mail.</p>
<p><b>Act as someone.</b> Admin → People → <i>Act as</i> (${code('adm.actAs')}) opens the portal as a non-admin person for up to 2 hours, with a red banner and <i>Return to admin</i>. The session row stores scope ${code('as:<admin id>')}. Blocked while acting: signatures, letters of appointment, settings, roles and the person's password or email. Recorded in Activity: ${code('act_as_start')}, ${code('act_as')} (each change, not reads) and ${code('act_as_end')}; manuscript history entries made while acting end "[by &lt;admin&gt;, acting as this person]". The log is in Admin → People → Act-as log. If the admin loses admin rights, their act-as sessions stop at once.</p>
<p><b>Policy exemptions</b> (${code('31_Integrity.gs')}). ${code('policyCheck_')} wraps the publish rules (JSAM standing, Ethics Committee clearance, ISSN India readiness of hosted journals, proofs sent) and ${code('recordExemption_')} the reviewer's own limits on "invite anyway". Admins only, reason of at least 20 characters (${code('p.exemption')}; ${code('p.forceReason')} for reviewers). Kept in ${code('flags.exemptions')}, Activity ${code('policy_exemption')}, JsamLog ref ${code('EXEMPTION')}, and emailed to JSAM.</p>
<p><b>Authors' account.</b> ${code('experienceTick')} (daily; setting ${code('AUTHOR_SURVEY_DAYS')}) and ${code('jsam.askAuthors')} email each author a personal link (${code('#/experience?t=')}, ${code('public.experience')}). Tokens and answers live in ${code('flags.expTokens')} and ${code('flags.feedback')}; ${code('expConcerns_')} compares the answers with the record. ${code('jsamRecordExtra_')} adds exemptions, the Ethics Committee record, the authors' declarations and the answers to ${code('jsam.record')}.</p>
<p><b>Dates.</b> ${code('dateIst_')} (AES) and ${code('isoDay')} (build/lib.mjs) turn any stored date or timestamp into the calendar day in India. ${code('prod.publish')} always sets ${code('received')} and ${code('accepted')} (${code('acceptedDate_')}).</p>
<p><b>Signatures</b> (${code('32_Signatures.gs')}). ${code('sigsFor_(doc)')} returns the office signatories for a document kind from the script property ${code('SIGN_RULES')} (Settings → Signatures; defaults in ${code('SIGN_DOCS')}). An empty list passed to ${code('letterheadHtml_')} now means no signature. Issued certificates store ${code('details.signedBy')} and ${code('details.unsigned')}; ${code('certs.reissue')} remakes the PDF with the same reference and updates the Letters register.</p>
<p><b>Resignation</b> (${code('33_Resignation.gs')}). ${code('my.resign')} stores ${code('Appointments.resignation')} (status pending, last day, reason, manuscripts held); ${code('resignTick')} (in ${code('termsTick')}) ends it on the last day through ${code('endAppointment_')} and issues ${code('resignLetter_')} (ref RSG). ${code('team.resignation')} lets the office set an earlier date. Notice periods: ${code('RESIGN_NOTICE')}.</p>
<p><b>AES-T.</b> AES Time is UTC+05:30 (${code('AES_TZ')} = Asia/Kolkata, no daylight saving). Times are stored as UTC ISO strings (${code('now_')}); ${code('aesT_')} (server) and ${code('fmt')} / ${code('fmtT')} / ${code('aesDay')} (portal) show them in AES-T. Calendar days (${code('today_')}, deadlines, article dates) are AES-T days. Public page: /aes/time/ (${code('build/aestime.mjs')}).</p>
<p><b>Role criteria</b> (${code('34_RoleCriteria.gs')}). ${code('criteriaGaps_')} lists the ISSN India details a listed editorial member lacks; ${code('boardCriteria_')} counts complete members of eic/senior/editor/board (never fellows), members abroad and the largest single institution, for ${code('hostReadiness_')} and Admin → Team.</p>
<p><b>ACRI Integrity</b> (${code('35_Checks.gs')}, ${code('36_CheckReports.gs')}). Text via Drive conversion and the Drive export endpoint (${code('icTextOf_')}); 8-word shingles, FNV hashes, runs of 12+ words (${code('IC')}). Index: Drive folder "AES Integrity Index" (${code('integrity-index.json')} with a 200-hash bottom-k sketch per document + one text file each). Open sources: OpenAlex search with 12 probe sentences, CORE with ${code('CORE_API_KEY')}. References: Crossref by DOI or bibliographic query, then OpenAlex. Results in ${code('flags.integrity')}; queue run by ${code('integrityTick')} and ${code('icDocTick_')} inside ${code('productionTick')}. Document checks live in ${code('checks.json')} (receipt IDs ACK-YYYYMMDD-NNNN). The index is append-only: ${code('icAdd_')} never overwrites, keys are ${code('<id>#v<n>')} per manuscript version, there is no delete. ${code('integrityIndexTick')} adds published articles daily and older manuscripts a few per run. ${code('INTEGRITY_SHARE')} limits what editors may share. ${code('integrity.bulk')} queues earlier manuscripts (scope active or published; ${code('flags.integrity.bulk/quiet')}); old issues get archive reports in ${code('archive.json')} (${code('icArchiveTick_')}). After-the-fact checks pass ${code('before')} to ${code('icPlagiarism_')}: only index entries dated before, and open works from no later year.</p>
<p><b>Email privacy.</b> ${code('sendMail_')} sends each internal recipient (${code('internalEmail_')}: ADMIN_EMAILS, admins, active Controller/Strategist/management appointments, and addresses on ${code('MAIL_DOMAIN')}) a separate copy; external To/Cc recipients get one email together without any internal address on it. ${code('officeEmails_')} includes the appointed Controller of Journals. ${code('opts.together')} sends exactly as given.</p>
<p><b>My documents</b> (dashboard, ${code('my.docs')}): issued certificates; for authors, the Publishing Licence and Author Agreement of each published article (${code('my.licence')}, made on request from the AES record); for the editorial team, the signed agreement and Letter of Appointment (${code('my.appointmentFile')}).</p>
<h3>Send securely through SEF (AES 2.5)</h3>
<p>ACRI SEF (sef.acriindia.org.in, its own repository and Apps Script) is reached through its partner API v1 with the key in setting ${code('SEF_API_KEY')} (endpoint ${code('SEF_ENDPOINT')}). The sender's browser encrypts the message text and each file with AES-256-GCM exactly as SEF's ${code('js/crypto.js')} (random 32-byte message key; text: 12-byte IV, AAD ${code('sef:text')}; files: 4 MiB chunks, IV = 8-byte ivBase + chunk index, AAD ${code('sef:<i>:<1 if last else 0>')}). AES relays only ciphertext: ${code('sef.create')} → ${code('sef.file')} → ${code('sef.part')} (one call per chunk) → ${code('sef.complete')} → ${code('sef.send')} (the key is passed to SEF to build the recipients' links and is never stored). Only the creator of a message can upload to or send it. ${code('SefMessages')} records who, what and when; ${code('sef.status')} and ${code('sef.revoke')} query and withdraw. Editors send from a manuscript page (its files); the office also from Admin → Send securely, with registered documents by reference (${code('sef.doc')}).</p>
<h3>Letters, signatures and verification</h3>
<p>Signatories (Admin → Letters → Signatories) map the offices "president" and "controller" to people; a person's own uploaded signature (Profile → My signature) is used first. Every letter, certificate and decision is registered in the ${code('Letters')} sheet; ${code('public.verify')} powers /verify/. Reference codes in use: ${C.refs.map(code).join(' ')}.</p>
<h3>Email</h3>
<p>All email goes through ${code('mailTemplate_(key, to, data, opts)')}; the sender class decides the From address: <i>journal</i> (the journal's address), <i>editor</i> (editor@), <i>system</i>, <i>ethics</i> (ethics@), <i>jsam</i> (jsam@). Every message is logged in ${code('EmailLog')}.</p>
<details class="hb-d"><summary>All ${C.templates.length} email templates and their sender</summary><p class="hb-fns">${C.templates.map(t => code(t) + (C.senders[t] ? ' <small>(' + esc(C.senders[t]) + ')</small>' : '')).join(' ')}</p></details>
<h3>Scheduled jobs</h3>
<p>One daily trigger (${code('dailyTick')}) runs: ${C.daily.map(code).join(', ')}. ${code('setup()')} re-creates the triggers.</p>

${H2('site', '10. The website build and deployment')}
<p><b>Every push to main</b> runs the Action below: ingest new manuscripts and commit the converted articles back, build the site into ${code('dist/')}, typeset PDFs (cached by hash in ${code('content/typeset/')}), and deploy to Cloudflare. A full run takes a few minutes. Locally: ${code('npm install')}, then ${code('npm run all')} and ${code('npm run serve')}.</p>
<details class="hb-d"><summary>${code('.github/workflows/deploy.yml')}</summary><pre class="hb-pre">${esc(deploy)}</pre></details>
${wrangler ? `<details class="hb-d"><summary>${code('wrangler.jsonc')}</summary><pre class="hb-pre">${esc(wrangler)}</pre></details>` : ''}
<h3>Site settings: config/site.json</h3>${T(siteKeys, ['Key', 'Value'])}
<h3>Pages built</h3><p>Home, journals and their pages (about, board, issues, author guidelines, submit/sign-in), articles (/journals/&lt;slug&gt;/fullarticle/&lt;id&gt;/ and articlepdf), Just Published, search (client-side, /search/index.json), RSS, management and people, organisation map, Ethics Committee, policies and the merged PDF, verify, start a journal, partners, AES and error codes, contact, how it works, platform, this handbook, sitemap.xml, robots.txt and _headers.</p>

${H2('rebuild', '11. Rebuilding everything from zero')}
<ol class="hb-steps">
<li><b>Repository.</b> Restore the GitHub repository (or a copy). Everything public, including all articles and this handbook, is in it.</li>
<li><b>Cloudflare.</b> Point the domain to Cloudflare, create an API token with Workers permissions, and add ${code('CLOUDFLARE_API_TOKEN')} and ${code('CLOUDFLARE_ACCOUNT_ID')} as GitHub Actions secrets. Push once: the site deploys.</li>
<li><b>Google Sheet and AES.</b> Create a Google Sheet, open Extensions → Apps Script, paste ${code('apps-script-single/Code.gs')} into Code.gs and ${code('appsscript.json')} into the manifest. Run ${code('setup()')} and authorise. It creates every tab, column, folder and trigger.</li>
<li><b>Deploy AES</b> as a web app (Execute as: me; Who has access: Anyone). Put its URL in ${code('config/site.json')} → ${code('apiUrl')} and push.</li>
<li><b>Settings.</b> Set ${code('ADMIN_EMAILS')}, then sign up at /portal/ with that email and fill Admin → Settings: GitHub token and repo, ZeptoMail token, Zenodo token, the email addresses, JSAM Administrator.</li>
<li><b>Journals.</b> Run ${code('syncJournalsFromRepo()')} to load the journals from the repository into the sheet. Run ${code('selfTest()')}.</li>
<li><b>Email.</b> Verify the sending domain in ZeptoMail (SPF/DKIM), create the reply mailboxes in Zoho, and send a test from Admin → Settings.</li>
<li><b>People.</b> If the old sheet is lost, people re-register and are re-appointed; published articles, boards (journal.json), the management team and the committee lists are all still in the repository. If the old sheet survives, simply re-bind it to the new script.</li>
<li><b>Check.</b> Submit a test manuscript, review it, accept it, publish it; check /verify/ with its certificate; open /jsam/ and the Ethics Committee.</li></ol>
<p><b>Backups:</b> make a copy of the Google Sheet and the Drive folder regularly (File → Make a copy; Google Takeout). The repository is its own backup on GitHub.</p>

${H2('testing', '12. Testing changes safely')}
<ul><li>Syntax: ${code('node --check')} on every changed file; rebuild ${code('apps-script-single/Code.gs')} with ${code('npm run gs:single')}.</li>
<li>Backend: AES can be run in Node with an in-memory stand-in for SpreadsheetApp, DriveApp, MailApp, UrlFetchApp and the other Apps Script services, and driven through ${code('doPost')} with scripted scenarios (sign in, submit, review, decide, committees, JSAM). This is how AES 2.1 was tested.</li>
<li>Site: ${code('npm run build')} then serve ${code('dist/')} and check pages in a browser; check this handbook's SEO report below.</li>
<li>Deploy Apps Script changes as a <b>new version</b> of the same deployment, so the URL does not change.</li></ul>

${H2('history', '13. Version history')}
<p>See <a href="/aes/">/aes/</a> for the release notes of AES. Policies are versioned in ${code('config/site.json')} (now ${esc(site.policyVersion || '')}, effective ${esc(site.policyEffective || '')}).</p>

${H2('seo', '14. SEO tools')}
<div class="hb-cards"><div><b>${seo.length}</b><span>pages built</span></div><div><b>${indexable.length}</b><span>indexable</span></div><div><b>${urls.length}</b><span>URLs in sitemap</span></div><div><b>${withIssues.length}</b><span>pages with issues</span></div><div><b>${seo.filter(r => r.scholar).length}</b><span>articles with Scholar tags</span></div></div>
<h3>Quick links</h3>
<ul class="hb-links">
<li><a href="https://search.google.com/search-console" target="_blank" rel="noopener">Google Search Console</a>: verify the domain, submit ${code(BASE + '/sitemap.xml')}, watch coverage and queries.</li>
<li><a href="https://www.bing.com/webmasters" target="_blank" rel="noopener">Bing Webmaster Tools</a>: submit the same sitemap (also feeds DuckDuckGo and others).</li>
<li><a href="https://search.google.com/test/rich-results?url=${encodeURIComponent(BASE + '/')}" target="_blank" rel="noopener">Rich Results Test</a> and <a href="https://validator.schema.org/#url=${encodeURIComponent(BASE + '/')}" target="_blank" rel="noopener">Schema validator</a> for the structured data.</li>
<li><a href="https://pagespeed.web.dev/analysis?url=${encodeURIComponent(BASE + '/')}" target="_blank" rel="noopener">PageSpeed Insights</a> for speed and Core Web Vitals.</li>
<li><a href="https://scholar.google.com/intl/en/scholar/inclusion.html" target="_blank" rel="noopener">Google Scholar inclusion guidelines</a>: article pages already carry the ${code('citation_*')} tags and PDF links Scholar needs.</li>
<li><a href="https://www.opengraph.xyz/url/${encodeURIComponent(BASE + '/')}" target="_blank" rel="noopener">Social preview check</a> for WhatsApp, LinkedIn and X cards.</li>
<li>Files: <a href="/sitemap.xml">sitemap.xml</a> · <a href="/robots.txt">robots.txt</a> · <a href="/rss.xml">rss.xml</a></li></ul>
<p>To verify ownership with Google or Bing by meta tag, put the code in ${code('config/site.json')} as ${code('googleSiteVerification')} or ${code('bingSiteVerification')} and push; the tag is added to every page.</p>
<h3>Page audit</h3><p>Checked at build time: title (15–65 characters), meta description (50–165), canonical link, exactly one h1, in the sitemap, image alt text, content length, and Google Scholar tags on articles. Pages marked noindex (proofs, sign-in pages, this handbook) are shown but not judged.</p>
<input id="hbq" class="hb-q" placeholder="Filter pages, e.g. ijbmrs or description">
<label class="hb-only"><input type="checkbox" id="hbi"> Only pages with issues</label>
<div class="hb-t"><table id="hbseo"><thead><tr><th>Page</th><th>Title</th><th>Description</th><th>Checks</th><th>Issues</th></tr></thead><tbody>${seo.map(r => `<tr data-i="${r.issues.length}"><td><a href="${esc(r.url)}">${esc(r.url)}</a>${r.redirect ? ' <small class="hb-ni">redirect</small>' : r.noindex ? ' <small class="hb-ni">noindex</small>' : ''}</td><td>${esc(r.title)}<small>${r.tl} chars</small></td><td>${esc(r.desc.slice(0, 120))}${r.desc.length > 120 ? '…' : ''}<small>${r.dl} chars</small></td><td><small>${[r.canonical ? 'canonical' : '', r.sitemap ? 'sitemap' : '', r.og ? 'og:image' : '', r.ld ? 'ld: ' + esc(r.ld) : '', r.scholar ? 'scholar' : '', r.words + ' words'].filter(Boolean).join(' · ')}</small></td><td>${r.issues.length ? r.issues.map(x => `<span class="hb-iss">${esc(x)}</span>`).join('') : (r.noindex ? '' : '<span class="hb-ok">✓</span>')}</td></tr>`).join('')}</tbody></table></div>
<script>(()=>{const q=document.getElementById('hbq'),o=document.getElementById('hbi'),rows=[...document.querySelectorAll('#hbseo tbody tr')];const f=()=>{const v=q.value.toLowerCase();rows.forEach(r=>{r.hidden=(v&&!r.textContent.toLowerCase().includes(v))||(o.checked&&r.dataset.i==='0')})};q.oninput=f;o.onchange=f;})();</script>
`;
  const nav = `<nav class="hb-toc"><b>Contents</b>${toc.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join('')}<a href="/platform/" style="margin-top:12px">Public overview →</a></nav>`;
  return layout({ title: 'Technical handbook', canonical: BASE + '/handbook/', desc: 'The technical handbook of ACRI Journals and AES.', noindex: true, body: `<div class="wrap page hb"><div class="page-h"><span class="kicker">ACRI Journals · unlisted</span><h1>Technical handbook</h1><p>How every part of ACRI Journals and AES ${esc(ver)} works, and how to rebuild it from zero.</p></div><div class="hb-grid">${nav}<div class="hb-main">${body}</div></div></div>` });
}
