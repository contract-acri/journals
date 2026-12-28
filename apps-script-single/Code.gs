/**
 * AES · ACRI Editorial System (Google Apps Script) — version 2.6.0
 * ONE FILE: paste into Code.gs (replace everything). Manifest: appsscript.json. Run setup() once,
 * set the Script Properties, then run syncJournalsFromRepo() and selfTest().
 */

// ===== 00_Config.gs =====
/**
 * ACRI Journals — Editorial Management System (Apps Script backend)
 * ------------------------------------------------------------------
 * Bound to the "ACRI Journals — EMS" Google Sheet. Deployed as a Web App
 * (Execute as: Me, Who has access: Anyone). The static site and portal call it
 * with fetch(POST, text/plain JSON). Secrets live in Script Properties, never in code.
 *
 * Script Properties (Project Settings → Script properties):
 *   GITHUB_TOKEN      fine-grained PAT with Contents: Read & write on the repo
 *   GITHUB_REPO       e.g.  acri-india/acri-journals
 *   GITHUB_BRANCH     main
 *   ZEPTO_TOKEN       ZeptoMail "Send Mail" token (with or without the "Zoho-enczapikey " prefix)
 *   ZEPTO_HOST        api.zeptomail.in   (India data centre; use api.zeptomail.com for US)
 *   ZENODO_TOKEN      Zenodo personal access token (scopes: deposit:write, deposit:actions)
 *   ZENODO_SANDBOX    true while testing (uses sandbox.zenodo.org), false in production
 *   SITE_URL          https://acriindia.org.in
 *   DRIVE_ROOT_ID     ID of the Drive folder that stores manuscript files
 *   MAIL_DOMAIN       journals.acriindia.org   (verified in ZeptoMail AND the campaign provider)
 *   SYSTEM_FROM       no.reply@journals.acriindia.org
 *   CAMPAIGN_PROVIDER zepto | brevo             (zepto: campaigns via ZeptoMail. Note ZeptoMail's terms bar bulk/marketing mail)
 *   ZEPTO_CAMPAIGN_TOKEN  optional Send Mail token of a SEPARATE ZeptoMail agent for campaigns (else ZEPTO_TOKEN)
 *   BREVO_KEY         Brevo API key (v3), only if CAMPAIGN_PROVIDER = brevo
 */

/** AES: the ACRI Editorial System. Bump the version with every code update. */
const AES = { NAME: 'AES', FULL: 'ACRI Editorial System', VERSION: '2.6.0' };

const CFG = {
  APP: 'ACRI Journals',
  PUBLISHER: 'ACRI Journals',
  LEGAL_ENTITY: 'Ahmedabad Centre for Research and Innovation',
  SESSION_HOURS: 12,
  REVIEW_DAYS: 21,
  INVITE_DAYS: 5,
  PROOF_DAYS: 3,
  MAX_UPLOAD_MB: 25,
  PBKDF_ROUNDS: 2000,
};

function prop_(k, d) { const v = PropertiesService.getScriptProperties().getProperty(k); return v === null || v === '' ? (d === undefined ? '' : d) : v; }
function siteUrl_() { return prop_('SITE_URL', 'https://acriindia.org.in').replace(/\/$/, ''); }
function mailDomain_() { return prop_('MAIL_DOMAIN', 'journals.acriindia.org'); }
function editorsEmail_() { return prop_('EDITORS_EMAIL', 'editor@' + mailDomain_()); }
function controllerEmail_() { return prop_('CONTROLLER_EMAIL', 'controller@' + mailDomain_()); }
function systemFrom_() { return prop_('SYSTEM_FROM', 'no.reply@' + mailDomain_()); }
function ethicsEmail_() { return prop_('ETHICS_EMAIL', 'ethics@' + mailDomain_()); }
function jsamEmail_() { return prop_('JSAM_EMAIL', 'jsam@' + mailDomain_()); }
function jsamUrl_(hash) { return siteUrl_() + '/jsam/' + (hash ? '#/' + hash : ''); }
function portalUrl_(hash) { return siteUrl_() + '/portal/' + (hash ? '#/' + hash : ''); }

/** Sheet schema. Columns are created by setup(); add new columns at the END only. */
const SCHEMA = {
  Users: ['id', 'email', 'given', 'family', 'degrees', 'affiliation', 'country', 'orcid', 'phone', 'passHash', 'salt', 'verified', 'verifyToken', 'resetToken', 'resetExpires', 'reviewer', 'subjects', 'roles', 'status', 'created', 'lastLogin', 'designation', 'department', 'instAddress', 'profileUrl', 'instEmail', 'reviewDays', 'reviewMax', 'reviewPauseUntil', 'reviewNote', 'signatureFileId', 'photo', 'bio', 'pageSlug', 'scholarUrl', 'linkedinUrl', 'website', 'showEmail', 'pageOff'],
  Sessions: ['token', 'userId', 'expires', 'created', 'scope'],
  HostApps: ['id', 'created', 'status', 'institution', 'instType', 'city', 'country', 'website', 'address', 'contactName', 'contactRole', 'contactEmail', 'phone', 'journalName', 'acronym', 'scope', 'subjects', 'frequency', 'audience', 'eicName', 'eicEmail', 'adminEmail', 'notes', 'decidedBy', 'decidedAt', 'decisionNote', 'journal'],
  Journals: ['slug', 'code', 'name', 'fromEmail', 'fromName', 'eicEmail', 'active', 'json', 'updated'],
  Submissions: ['id', 'journal', 'year', 'serial', 'status', 'type', 'subject', 'title', 'subtitle', 'abstract', 'keywords', 'authors', 'affiliations', 'declarations', 'coverLetter', 'submitterId', 'editorId', 'version', 'created', 'updated', 'submittedAt', 'decision', 'decisionAt', 'acceptedAt', 'doi', 'zenodoId', 'previewToken', 'volume', 'issue', 'published', 'flags'],
  Files: ['id', 'subId', 'version', 'kind', 'name', 'mime', 'size', 'driveId', 'pdfId', 'uploadedBy', 'created', 'active'],
  Reviews: ['id', 'subId', 'version', 'reviewerId', 'number', 'status', 'invitedBy', 'invitedAt', 'respondedAt', 'due', 'submittedAt', 'scores', 'recommendation', 'toAuthor', 'toEditor', 'reminders', 'token'],
  Activity: ['ts', 'subId', 'userId', 'action', 'detail', 'author'],
  Issues: ['journal', 'volume', 'issue', 'year', 'label', 'title', 'status', 'pdf'],
  Subscribers: ['email', 'status', 'token', 'journals', 'created'],
  EmailLog: ['ts', 'to', 'subject', 'status', 'detail'],
  Appointments: ['id', 'userId', 'journal', 'role', 'title', 'start', 'end', 'status', 'token', 'agreementVersion', 'signedAt', 'signedName', 'signMeta', 'agreementFileId', 'showOnSite', 'order', 'reminded', 'endedAt', 'endReason', 'certificateFileId', 'renewalOf', 'createdBy', 'created', 'expires', 'transfer', 'message', 'letterRef', 'letterFileId', 'level', 'minor', 'consent', 'resignation'],
  Contacts: ['email', 'name', 'list', 'status', 'token', 'source', 'consent', 'tags', 'created', 'updated', 'lastSent', 'sentCount'],
  Campaigns: ['id', 'journal', 'name', 'subject', 'preheader', 'preset', 'content', 'sender', 'audience', 'status', 'scheduledAt', 'createdBy', 'created', 'updated', 'stats', 'sentAt'],
  Queue: ['id', 'campaignId', 'email', 'name', 'token', 'status', 'error', 'ts'],
  Automations: ['id', 'journal', 'type', 'name', 'enabled', 'everyDays', 'campaignId', 'endDate', 'nextRun', 'lastRun', 'config', 'updated'],
  Signatories: ['id', 'name', 'designation', 'org', 'fileId', 'order', 'active', 'created', 'office', 'userId'],
  Letters: ['id', 'ref', 'type', 'journal', 'to', 'subject', 'body', 'signatory', 'date', 'fileId', 'createdBy', 'created'],
  Certificates: ['id', 'articleId', 'journal', 'author', 'name', 'ref', 'fileId', 'created'],
  SentMail: ['id', 'ts', 'by', 'from', 'to', 'cc', 'bcc', 'subject', 'body', 'attachments', 'status', 'detail'],
  Recommendations: ['id', 'journal', 'kind', 'name', 'email', 'affiliation', 'url', 'note', 'by', 'byName', 'status', 'created', 'updated', 'handledBy'],
  Errors: ['ref', 'ts', 'code', 'action', 'message', 'user', 'detail'],
  Messages: ['id', 'journal', 'to', 'name', 'email', 'role', 'msId', 'subject', 'body', 'status', 'created', 'readAt', 'readBy', 'reply', 'repliedAt', 'repliedBy', 'note', 'meta'],
  // Ethics Committee and JSAM. Members are drawn automatically from the confirmed editorial boards of ACRI's own journals.
  CommitteeMembers: ['committee', 'userId', 'emailOn', 'active', 'role', 'added', 'updated'],
  EthicsCases: ['id', 'ref', 'kind', 'subId', 'journal', 'title', 'status', 'raisedBy', 'raisedRole', 'reason', 'applicant', 'details', 'files', 'authorNote', 'votes', 'comments', 'decision', 'conditions', 'validUntil', 'decidedBy', 'decidedAt', 'letterRef', 'letterFileId', 'created', 'updated'],
  JsamCases: ['id', 'ref', 'kind', 'journal', 'appId', 'title', 'status', 'summary', 'openedBy', 'created', 'updated', 'votes', 'comments', 'responses', 'outcome', 'closedAt', 'usedFor'],
  JsamLog: ['ref', 'ts', 'caseId', 'journal', 'action', 'reason', 'by', 'byEmail', 'prevStatus', 'newStatus', 'letterFileId', 'notified'],
  // Certificates made as drafts and issued by the office (review, publication, conference participation and presentation).
  Certs: ['id', 'kind', 'status', 'journal', 'confId', 'subjectId', 'name', 'email', 'title', 'details', 'ref', 'fileId', 'created', 'issuedAt', 'issuedBy', 'sentTo'],
  // Conferences. Registrations, papers and feedback are personal data: deleted 28 days after the conference ends.
  Conferences: ['id', 'slug', 'name', 'short', 'theme', 'description', 'start', 'end', 'venue', 'city', 'mode', 'onlineInfo', 'regOpen', 'regClose', 'capacity', 'fee', 'papers', 'paperDeadline', 'journal', 'contactEmail', 'status', 'details', 'stats', 'created', 'createdBy', 'updated', 'draftsAt', 'feedbackSentAt', 'purgedAt'],
  ConfRegs: ['id', 'confId', 'name', 'email', 'phone', 'institution', 'category', 'status', 'attended', 'token', 'created', 'feedbackAt'],
  ConfPapers: ['id', 'confId', 'userId', 'title', 'abstract', 'authors', 'track', 'fileId', 'fileName', 'status', 'note', 'subId', 'created', 'updated'],
  // Work given to Editorial Fellows on a manuscript: the editor's brief, and the fellow's checklist, summary, notes and reviewer suggestions.
  FellowTasks: ['id', 'subId', 'journal', 'fellowId', 'assignedBy', 'task', 'status', 'checklist', 'summary', 'notes', 'reviewers', 'reason', 'created', 'updated', 'submittedAt'],
  // Applications to join a journal's editorial team (board, reviewer, fellow). Not accepted: deleted 12 months after the last change.
  BoardApps: ['id', 'journal', 'role', 'status', 'name', 'email', 'details', 'cvFileId', 'note', 'created', 'updated', 'handledBy', 'appointmentId', 'userId'],
  // Personal invitations to join an editorial team (the person completes the Join form from their link). Deleted after 12 months.
  BoardInvites: ['id', 'journal', 'role', 'name', 'email', 'token', 'signer', 'signerName', 'signerTitle', 'signerEmail', 'message', 'auto', 'termDays', 'by', 'status', 'created', 'expires', 'answeredAt', 'appId'],
  // Messages sent from AES through SEF (Secure Exchange of Files). Only who/what/when: never keys or file contents.
  SefMessages: ['id', 'subId', 'journal', 'subject', 'recipients', 'files', 'classification', 'expires', 'by', 'status', 'created', 'sentAt', 'delivered'],
  ConfFeedback: ['id', 'confId', 'regId', 'nps', 'rating', 'liked', 'improve', 'created'],
  // What visitors type into the site's search box: one row per term per month, counts only (no visitor data).
  SearchTerms: ['id', 'term', 'month', 'count', 'zero', 'last'],
  Partners: ['id', 'name', 'type', 'url', 'logoUrl', 'country', 'description', 'contactName', 'contactEmail', 'contactPhone', 'journals', 'message', 'status', 'showOnSite', 'order', 'created', 'decidedAt', 'decidedBy', 'note'],
};

/** Submission statuses and who sees what. */
const STATUS = {
  draft: 'Draft',
  submitted: 'Submitted — technical check',
  returned: 'Returned to author for corrections',
  with_editor: 'With Editor-in-Chief',
  under_review: 'Under peer review',
  reviews_complete: 'Reviews complete — awaiting decision',
  revision: 'Revision requested',
  accepted: 'Accepted — awaiting final files',
  production: 'In production',
  proof: 'Proofs ready for author',
  proof_approved: 'Proofs approved — scheduled',
  published: 'Published',
  rejected: 'Rejected',
  desk_rejected: 'Declined without review',
  withdrawn: 'Withdrawn',
};
/** What the AUTHOR sees (hides internal steps). */
const AUTHOR_STATUS = {
  submitted: 'Submitted', with_editor: 'With editor', under_review: 'Under review', reviews_complete: 'Under review',
};

/** Editorial roles, in display order. Permissions: eic > senior > editor > board. */
const ROLES = {
  eic: { label: 'Editor-in-Chief', plural: 'Editors-in-Chief', rank: 1 },
  senior: { label: 'Senior Editor', plural: 'Senior Editors', rank: 2 },
  editor: { label: 'Editor', plural: 'Editors', rank: 3 },
  board: { label: 'Editorial Board Member', plural: 'Editorial Board', rank: 4 },
  // Students who learn editorial work under an editor. Limited access: only the manuscripts assigned to them, anonymised, and no decisions.
  fellow: { label: 'Editorial Fellow', plural: 'Editorial Fellows', rank: 5 },
  mgmt: { label: 'Management Team', plural: 'Management team', rank: 0 },
  strategist: { label: 'Strategist', plural: 'Management team', rank: 0.2 },
  controller: { label: 'Controller of Journals', plural: 'Management team', rank: 0.1 },
  jadmin: { label: 'Journal Admin', plural: 'Journal administration', rank: 0.5 },
};
/** The ACRI Journals management team is kept as appointments to this pseudo-journal. It gives no editorial rights. */
const NETWORK = '_network';
/** Roles held on the network (not on a journal). Strategist: growth, no editorial part. Controller of Journals: administrative office. */
const NET_ROLES = ['mgmt', 'strategist', 'controller'];
const AGREEMENT_VERSION = '1.0';

const FILE_KINDS = {
  manuscript: 'Anonymised manuscript', titlepage: 'Title page', figure: 'Figure', supplementary: 'Supplementary file',
  cover: 'Cover letter', response: 'Response to reviewers', final: 'Final manuscript (non-anonymised)', final_figure: 'Final figure',
  proof_corrections: 'Proof corrections', ethics: 'Ethics documents',
};

// ===== 01_Db.gs =====
/** Minimal table layer over Google Sheets. Rows are plain objects keyed by header. */

function ss_() { return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(prop_('SHEET_ID')); }
function sh_(name) {
  const s = ss_().getSheetByName(name);
  if (!s) throw new Error('Missing sheet "' + name + '". Run setup() once.');
  return s;
}
const JSON_COLS = { authors: 1, affiliations: 1, declarations: 1, roles: 1, scores: 1, json: 1, flags: 1, keywords: 1, subject: 1, subjects: 1, journals: 1, content: 1, audience: 1, stats: 1, config: 1, tags: 1, signMeta: 1, files: 1, votes: 1, comments: 1, responses: 1, details: 1, checklist: 1, reviewers: 1, recipients: 1, resignation: 1 };

function decode_(k, v) {
  if (v === '' || v === null) return JSON_COLS[k] ? null : '';
  if (JSON_COLS[k] && typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return v; } }
  if (v instanceof Date) return v.toISOString();
  return v;
}
function encode_(k, v) {
  if (v === undefined || v === null) return '';
  if (JSON_COLS[k] && typeof v !== 'string') return JSON.stringify(v);
  return v;
}

/** Rows are read from a sheet once per request and then served from memory (a fresh copy each time).
 *  Every write clears that table's copy, so reads after a write always see the new data. */
let DBC_ = {};
function dbDirty_(table) { if (table) delete DBC_[table]; else DBC_ = {}; }
function all_(table) {
  if (!DBC_[table]) DBC_[table] = JSON.stringify(readAll_(table));
  return JSON.parse(DBC_[table]);
}
function readAll_(table) {
  const s = sh_(table), v = s.getDataRange().getValues();
  const h = v.shift();
  return v.filter(r => r.some(c => c !== '')).map((r, i) => {
    const o = { _row: i + 2 };
    h.forEach((k, j) => { o[k] = decode_(k, r[j]); });
    return o;
  });
}
function where_(table, fn) { return all_(table).filter(fn); }
function find_(table, key, val) { return all_(table).find(r => String(r[key]) === String(val)) || null; }

function insert_(table, obj) {
  dbDirty_(table);
  const s = sh_(table), h = SCHEMA[table];
  s.appendRow(h.map(k => encode_(k, obj[k])));
  return obj;
}
function update_(table, key, val, patch) {
  dbDirty_(table);
  const s = sh_(table), h = SCHEMA[table];
  const col = h.indexOf(key) + 1;
  const keys = s.getRange(2, col, Math.max(s.getLastRow() - 1, 1), 1).getValues().map(r => String(r[0]));
  const idx = keys.indexOf(String(val));
  if (idx < 0) throw new Error(table + ' ' + val + ' not found');
  const row = idx + 2;
  const cur = s.getRange(row, 1, 1, h.length).getValues()[0];
  h.forEach((k, j) => { if (patch.hasOwnProperty(k)) cur[j] = encode_(k, patch[k]); });
  s.getRange(row, 1, 1, h.length).setValues([cur]);
  const o = {}; h.forEach((k, j) => o[k] = decode_(k, cur[j])); return o;
}
function remove_(table, key, val) {
  dbDirty_(table);
  const s = sh_(table), h = SCHEMA[table], col = h.indexOf(key) + 1;
  const keys = s.getRange(2, col, Math.max(s.getLastRow() - 1, 1), 1).getValues().map(r => String(r[0]));
  for (let i = keys.length - 1; i >= 0; i--) if (keys[i] === String(val)) s.deleteRow(i + 2);
}

function uid_(prefix) { return (prefix || '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16); }
function token_() { return Utilities.base64EncodeWebSafe(Utilities.getUuid() + Utilities.getUuid()).replace(/=+$/, '').slice(0, 48); }
/** AES-T, AES Time: the one clock of AES. UTC+05:30 all year (India has no daylight saving), so it never shifts.
 *  Times are stored in UTC (ISO 8601, ending in Z); days and times are shown and decided in AES-T. See /aes/time/. */
const AES_TZ = 'Asia/Kolkata';
/** A stored time as people read it: "27 December 2026, 16:30 AES-T (UTC+05:30)". */
function aesT_(iso) { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? String(iso) : Utilities.formatDate(d, AES_TZ, 'd MMMM yyyy, HH:mm') + ' AES-T (UTC+05:30)'; }
function now_() { return new Date().toISOString(); }
function today_() { return Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'); }
function addDays_(n) { const d = new Date(); d.setDate(d.getDate() + n); return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd'); }

function withLock_(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(20000);
  try { return fn(); } finally { l.releaseLock(); }
}

function log_(subId, userId, action, detail, authorVisible) {
  // While an admin acts as someone (29_ActAs.gs), the entry says who really did it.
  if (typeof ACT_ !== 'undefined' && ACT_ && userId === ACT_.as.id) detail = (detail || '') + ' [by ' + nameOf_(ACT_.by) + ', acting as this person]';
  insert_('Activity', { ts: now_(), subId: subId, userId: userId || 'system', action: action, detail: detail || '', author: authorVisible ? 'yes' : '' });
}

// ===== 02_Auth.gs =====
/** Accounts, sessions and roles. One account works across all journals.
 *  roles JSON: { admin: true, eic: ["ijbmrs"], board: ["ijbmrs","ijelf"] }  (author is implicit) */

function hashPw_(pw, salt) {
  let bytes = Utilities.newBlob(salt + '::' + pw).getBytes();
  for (let i = 0; i < 1000; i++) bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes.concat(Utilities.newBlob(salt).getBytes()));
  return Utilities.base64Encode(bytes);
}
function normEmail_(e) { return String(e || '').trim().toLowerCase(); }
function publicUser_(u) {
  if (!u) return null;
  if (u.roles && !Array.isArray(u.roles.senior)) { try { u = Object.assign({}, u, { roles: effectiveRoles_(u) }); } catch (e) { } }
  return { id: u.id, email: u.email, given: u.given, family: u.family, name: (u.given + ' ' + u.family).trim(), degrees: u.degrees, affiliation: u.affiliation, country: u.country, orcid: u.orcid, phone: u.phone, reviewer: String(u.reviewer) === 'true' || u.reviewer === true, subjects: u.subjects || [], designation: u.designation || '', department: u.department || '', instAddress: u.instAddress || '', profileUrl: u.profileUrl || '', instEmail: u.instEmail || '', reviewDays: Number(u.reviewDays) || 21, reviewMax: Number(u.reviewMax) || 2, reviewPauseUntil: u.reviewPauseUntil ? String(u.reviewPauseUntil).slice(0, 10) : '', reviewNote: u.reviewNote || '', hasSignature: !!u.signatureFileId, photo: u.photo || '', bio: u.bio || '', scholarUrl: u.scholarUrl || '', linkedinUrl: u.linkedinUrl || '', website: u.website || '', showEmail: String(u.showEmail) === 'true', pageOff: String(u.pageOff) === 'true', pageSlug: u.pageSlug || '', roles: u.roles || {}, verified: String(u.verified) === 'true' || u.verified === true };
}
function nameOf_(u) { return u ? (u.given + ' ' + u.family).trim() : ''; }

function auth_register(p) {
  const email = normEmail_(p.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Please enter a valid email address.');
  if (!p.password || p.password.length < 8) throw new Error('Password must be at least 8 characters.');
  if (!p.given || !p.family) throw new Error('Please enter your first and last name.');
  return withLock_(() => {
    if (find_('Users', 'email', email)) throw new Error('An account with this email already exists. Sign in or reset your password.');
    const salt = token_().slice(0, 16), vt = token_();
    const admins = prop_('ADMIN_EMAILS', '').split(',').map(normEmail_);
    const u = {
      id: uid_('U'), email: email, given: p.given.trim(), family: p.family.trim(), degrees: p.degrees || '', affiliation: p.affiliation || '', country: p.country || 'India', orcid: (p.orcid || '').replace(/^https?:\/\/orcid.org\//, ''),
      phone: p.phone || '', passHash: hashPw_(p.password, salt), salt: salt, verified: false, verifyToken: vt, reviewer: !!p.reviewer, subjects: p.subjects || [],
      roles: admins.indexOf(email) >= 0 ? { admin: true } : {}, status: 'active', created: now_(),
    };
    insert_('Users', u);
    mailTemplate_('verify', u.email, { name: u.given, link: portalUrl_('verify?token=' + vt) });
    return { ok: true, message: 'Account created. We have sent a verification link to ' + email + '.' };
  });
}

function auth_verify(p) {
  const u = find_('Users', 'verifyToken', p.token);
  if (!u || !p.token) throw new Error('This verification link is invalid or has already been used.');
  update_('Users', 'id', u.id, { verified: true, verifyToken: '' });
  return { ok: true, message: 'Email verified. You can now sign in.' };
}

function auth_login(p) {
  const u = find_('Users', 'email', normEmail_(p.email));
  if (!u || hashPw_(p.password || '', u.salt) !== u.passHash) throw new Error('Incorrect email or password.');
  // JSAM has its own sign-in (on /jsam/). Its sessions work only inside JSAM, and only for the JSAM Administrator and JSAM members.
  const scope = p.scope === 'jsam' ? 'jsam' : '';
  if (scope) { u.roles = effectiveRoles_(u); need_(jsamRoleOf_(u), 'This account is not part of JSAM. Sign in to the ACRI Journals portal instead.'); }
  if (u.status === 'disabled') throw new Error('This account has been disabled. Contact the editorial office.');
  if (!(String(u.verified) === 'true' || u.verified === true)) {
    mailTemplate_('verify', u.email, { name: u.given, link: portalUrl_('verify?token=' + (u.verifyToken || '')) });
    throw new Error('Please verify your email first. We have sent the link again.');
  }
  const t = token_();
  const exp = new Date(Date.now() + CFG.SESSION_HOURS * 3600e3).toISOString();
  insert_('Sessions', { token: t, userId: u.id, expires: exp, created: now_(), scope: scope });
  CacheService.getScriptCache().put('S:' + t, u.id + '|' + scope, 21600);
  update_('Users', 'id', u.id, { lastLogin: now_() });
  const out = publicUser_(u); if (scope) out.jsam = jsamRoleOf_(Object.assign({}, u, { roles: effectiveRoles_(u) }));
  else try { const er = ethicsRoleOf_(Object.assign({}, u, { roles: effectiveRoles_(u) })); out.ethics = er ? er.role : ''; } catch (e) { }
  return { ok: true, token: t, user: out, scope: scope };
}

function auth_logout(p) {
  CacheService.getScriptCache().remove('S:' + p.token);
  try { remove_('Sessions', 'token', p.token); } catch (e) { }
  return { ok: true };
}

function auth_forgot(p) {
  const u = find_('Users', 'email', normEmail_(p.email));
  if (u) {
    const t = token_();
    update_('Users', 'id', u.id, { resetToken: t, resetExpires: new Date(Date.now() + 3600e3).toISOString() });
    mailTemplate_('reset', u.email, { name: u.given, link: portalUrl_('reset?token=' + t) });
  }
  return { ok: true, message: 'If an account exists for that email, a reset link is on its way.' };
}

function auth_reset(p) {
  const u = find_('Users', 'resetToken', p.token);
  if (!u || !p.token || new Date(u.resetExpires) < new Date()) throw new Error('This reset link has expired. Request a new one.');
  if (!p.password || p.password.length < 8) throw new Error('Password must be at least 8 characters.');
  const salt = token_().slice(0, 16);
  update_('Users', 'id', u.id, { passHash: hashPw_(p.password, salt), salt: salt, resetToken: '', resetExpires: '', verified: true });
  return { ok: true, message: 'Password updated. Please sign in.' };
}

/** Resolve the session token → user row, or throw. */
function session_(token) {
  if (!token) throw new Error('AUTH');
  const c = CacheService.getScriptCache();
  let hit = c.get('S:' + token);
  if (!hit) {
    const s = find_('Sessions', 'token', token);
    if (!s || new Date(s.expires) < new Date()) throw new Error('AUTH');
    hit = s.userId + '|' + (s.scope || ''); c.put('S:' + token, hit, 21600);
  }
  const [uid, scope] = String(hit).split('|');
  const u = find_('Users', 'id', uid);
  if (!u || u.status === 'disabled') throw new Error('AUTH');
  u.roles = effectiveRoles_(u);
  // "as:<admin id>": an admin acting as this person (29_ActAs.gs). Otherwise '' (portal) or 'jsam'.
  if (/^as:/.test(scope || '')) { u._actor = scope.slice(3); u._scope = ''; } else u._scope = scope || '';
  return u;
}

/** Editorial roles come ONLY from active, signed, in-term appointments. Admin is a user flag. */
function effectiveRoles_(u) {
  const r = { admin: !!(u.roles && u.roles.admin), eic: [], senior: [], editor: [], board: [], jadmin: [], strategist: [], controller: [], fellow: [] };
  const today = today_();
  all_('Appointments').forEach(a => {
    if (a.userId !== u.id || a.status !== 'active') return;
    if (a.start && String(a.start).slice(0, 10) > today) return;
    if (a.end && String(a.end).slice(0, 10) < today) return;
    if (r[a.role] && r[a.role].indexOf(a.journal) < 0) r[a.role].push(a.journal);
  });
  return r;
}
function isAdmin_(u) { return !!(u.roles && u.roles.admin); }
/** Controller of Journals, ACRI: the administrative office. Runs the editorial office, production, teams (except EICs),
 *  issues, indexing, email, letters and the Ethics Committee's paperwork. Cannot change Settings, People (admin flags),
 *  appoint Editors-in-Chief or management, decide on manuscripts, or take JSAM actions. */
function isController_(u) { return !!(u.roles && (u.roles.controller || []).length); }
/** Strategist: ACRI Journals management, responsible for growth (indexing, partners, outreach, hosted-journal pipeline).
 *  No editorial part: never sees manuscripts, reviews or reviewer identities. */
function isStrategist_(u) { return !!(u.roles && (u.roles.strategist || []).length); }
function isOffice_(u) { return isAdmin_(u) || isController_(u); }
function isGrowth_(u) { return isOffice_(u) || isStrategist_(u); }
function isEic_(u, j) { return isAdmin_(u) || ((u.roles.eic || []).indexOf(j) >= 0); }
/** Journal Admin of a hosted journal, or its EIC: may run the journal's settings, team, issues, ISSN, messages and email. */
function isLead_(u, j) { return isEic_(u, j) || ((u.roles.jadmin || []).indexOf(j) >= 0); }
function isSenior_(u, j) { return isEic_(u, j) || ((u.roles.senior || []).indexOf(j) >= 0); }
function isBoard_(u, j) { return isSenior_(u, j) || ((u.roles.editor || []).indexOf(j) >= 0) || ((u.roles.board || []).indexOf(j) >= 0); }
/** Editorial Fellow of this journal (deliberately NOT part of isBoard_: fellows get no general editorial access). */
function isFellow_(u, j) { return ((u.roles.fellow || []).indexOf(j) >= 0); }
function need_(cond, msg) { if (!cond) throw new Error(msg || 'You do not have permission to do this.'); }

function auth_me(p, u) {
  const out = publicUser_(u);
  // Letters of appointment are signed only by the person: not shown while an admin is acting as them.
  out.pendingAgreements = u._actor ? [] : where_('Appointments', a => a.userId === u.id && a.status === 'pending').map(a => ({ id: a.id, token: a.token, journal: a.journal, role: a.role }));
  if (u._actor) { const by = find_('Users', 'id', u._actor); out.actingAs = { by: nameOf_(by), byEmail: by ? by.email : '' }; }
  try { out.ethics = ethicsRoleOf_(u); out.jsam = jsamRoleOf_(u); out.scope = u._scope || ''; } catch (e) { }
  return { ok: true, user: out };
}

function auth_profile(p, u) {
  const patch = {};
  ['given', 'family', 'degrees', 'affiliation', 'country', 'phone', 'designation', 'department', 'instAddress', 'profileUrl', 'instEmail'].forEach(k => { if (p[k] !== undefined) patch[k] = String(p[k]).trim(); });
  if (patch.instEmail) instEmailOk_(patch.instEmail);
  if (p.bio !== undefined) patch.bio = String(p.bio).trim().slice(0, BIO_MAX);
  Object.assign(patch, pageLinks_(p));
  if (p.orcid !== undefined) patch.orcid = String(p.orcid).replace(/^https?:\/\/orcid.org\//, '').trim();
  if (p.reviewer !== undefined) patch.reviewer = !!p.reviewer;
  Object.assign(patch, reviewPrefs_(p));
  if (p.subjects !== undefined) patch.subjects = p.subjects;
  if (p.newPassword) {
    need_(hashPw_(p.currentPassword || '', u.salt) === u.passHash, 'Your current password is incorrect.');
    need_(p.newPassword.length >= 8, 'Password must be at least 8 characters.');
    patch.salt = token_().slice(0, 16); patch.passHash = hashPw_(p.newPassword, patch.salt);
  }
  const out = update_('Users', 'id', u.id, patch);
  if (['given', 'family', 'degrees', 'designation', 'department', 'affiliation', 'instAddress', 'instEmail', 'profileUrl', 'orcid', 'bio', 'country', 'scholarUrl', 'linkedinUrl', 'website', 'showEmail', 'pageOff'].some(k => patch[k] !== undefined)) { try { myJournals_(Object.assign({}, u, { roles: effectiveRoles_(u) })).forEach(s => syncBoard_(s)); } catch (e) { } }
  return { ok: true, user: publicUser_(out) };
}

// ===== 03_Integrations.gs =====
/** External services: Google Drive (files), GitHub (publishing), Zenodo (DOIs), ZeptoMail (email). */

// ============================== Drive ==============================
function rootFolder_() {
  const id = prop_('DRIVE_ROOT_ID');
  if (id) return DriveApp.getFolderById(id);
  const f = DriveApp.createFolder('ACRI Journals — Manuscript Files');
  PropertiesService.getScriptProperties().setProperty('DRIVE_ROOT_ID', f.getId());
  return f;
}
function subFolder_(parent, name) { const it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function submissionFolder_(sub) { return subFolder_(subFolder_(rootFolder_(), sub.journal.toUpperCase()), sub.id); }

/** Save a base64 upload into the submission folder. */
function saveUpload_(sub, version, kind, name, mime, b64, userId) {
  const bytes = Utilities.base64Decode(b64);
  need_(bytes.length <= CFG.MAX_UPLOAD_MB * 1024 * 1024, 'Files must be smaller than ' + CFG.MAX_UPLOAD_MB + ' MB.');
  const safe = String(name).replace(/[^\w.\- ]+/g, '_').slice(0, 120);
  const folder = subFolder_(submissionFolder_(sub), 'v' + version);
  const file = folder.createFile(Utilities.newBlob(bytes, mime || 'application/octet-stream', safe));
  const rec = { id: uid_('F'), subId: sub.id, version: version, kind: kind, name: safe, mime: mime, size: bytes.length, driveId: file.getId(), pdfId: '', uploadedBy: userId, created: now_(), active: true };
  insert_('Files', rec);
  return rec;
}

/** Convert a .docx to PDF via Google Docs (needs the Drive API advanced service, v3). Removes author metadata. */
function toPdf_(fileRec) {
  if (fileRec.pdfId) return fileRec.pdfId;
  const src = DriveApp.getFileById(fileRec.driveId);
  let pdfBlob;
  if (/pdf$/i.test(fileRec.mime) || /\.pdf$/i.test(fileRec.name)) pdfBlob = src.getBlob();
  else {
    const gdoc = Drive.Files.create({ name: 'tmp-' + fileRec.id, mimeType: MimeType.GOOGLE_DOCS }, src.getBlob(), { supportsAllDrives: true });
    pdfBlob = DriveApp.getFileById(gdoc.id).getAs(MimeType.PDF);
    DriveApp.getFileById(gdoc.id).setTrashed(true);
  }
  pdfBlob.setName(fileRec.name.replace(/\.\w+$/, '') + '.pdf');
  const pdf = src.getParents().next().createFile(pdfBlob);
  update_('Files', 'id', fileRec.id, { pdfId: pdf.getId() });
  return pdf.getId();
}

// ============================== GitHub ==============================
function gh_(method, path, body) {
  const res = UrlFetchApp.fetch('https://api.github.com/repos/' + prop_('GITHUB_REPO') + path, {
    method: method, muteHttpExceptions: true, contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('GITHUB_TOKEN'), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: body ? JSON.stringify(body) : null,
  });
  const code = res.getResponseCode();
  if (code === 404 && method === 'get') return null;
  if (code >= 300) throw new Error('GitHub ' + code + ': ' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText() || '{}');
}
function ghRead_(path) {
  const r = gh_('get', '/contents/' + encodeURI(path) + '?ref=' + prop_('GITHUB_BRANCH', 'main'));
  if (!r) return null;
  return Utilities.newBlob(Utilities.base64Decode(r.content.replace(/\n/g, ''))).getDataAsString('UTF-8');
}
/**
 * Commit several files in ONE commit (so the site builds once).
 * files: [{ path, text } | { path, bytes } | { path, delete: true }]
 */
function ghCommit_(files, message) {
  const br = prop_('GITHUB_BRANCH', 'main');
  const ref = gh_('get', '/git/ref/heads/' + br);
  const baseSha = ref.object.sha;
  const base = gh_('get', '/git/commits/' + baseSha);
  const tree = files.map(f => {
    if (f.delete) return { path: f.path, mode: '100644', type: 'blob', sha: null };
    const content = f.bytes ? Utilities.base64Encode(f.bytes) : Utilities.base64Encode(f.text, Utilities.Charset.UTF_8);
    const blob = gh_('post', '/git/blobs', { content: content, encoding: 'base64' });
    return { path: f.path, mode: '100644', type: 'blob', sha: blob.sha };
  });
  const t = gh_('post', '/git/trees', { base_tree: base.tree.sha, tree: tree });
  const c = gh_('post', '/git/commits', { message: message, tree: t.sha, parents: [baseSha], author: { name: 'ACRI Journals EMS', email: systemFrom_(), date: now_() } });
  gh_('patch', '/git/refs/heads/' + br, { sha: c.sha });
  return c.sha;
}
function ghLatestRun_() {
  const r = gh_('get', '/actions/runs?per_page=1&branch=' + prop_('GITHUB_BRANCH', 'main'));
  const run = r && r.workflow_runs && r.workflow_runs[0];
  return run ? { status: run.status, conclusion: run.conclusion, url: run.html_url, updated: run.updated_at, title: run.display_title } : null;
}

// ============================== Zenodo ==============================
function zenodoBase_() { return String(prop_('ZENODO_SANDBOX', 'true')) === 'true' ? 'https://sandbox.zenodo.org/api' : 'https://zenodo.org/api'; }
function zen_(method, path, body, raw) {
  const opt = { method: method, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + prop_('ZENODO_TOKEN') } };
  if (raw) { opt.payload = raw; opt.contentType = 'application/octet-stream'; }
  else if (body) { opt.payload = JSON.stringify(body); opt.contentType = 'application/json'; }
  const url = /^https?:/.test(path) ? path : zenodoBase_() + path;
  // Zenodo is often briefly busy (429, 5xx). Try three times before giving up.
  let res, code;
  for (let i = 0; i < 3; i++) {
    if (i) Utilities.sleep(1500 * i);
    res = UrlFetchApp.fetch(url, opt); code = res.getResponseCode();
    if (code !== 429 && code < 500) break;
  }
  if (code >= 300) throw new Error('Zenodo ' + code + ': ' + res.getContentText().slice(0, 400));
  const t = res.getContentText();
  try { return t ? JSON.parse(t) : {}; } catch (e) { return {}; }
}
/** Create an unpublished deposition and reserve its DOI (called at acceptance). */
function zenodoReserve_(sub, j) {
  const m = zenodoMeta_(sub, j, true);
  let d;
  try { d = zen_('post', '/deposit/depositions', { metadata: m }); }
  catch (e) { delete m.publisher; d = zen_('post', '/deposit/depositions', { metadata: m }); }
  return { id: String(d.id), doi: d.metadata.prereserve_doi.doi };
}
/** Full Zenodo metadata. Uses the published article (article.json in GitHub) when available, so the
 *  record carries everything the website shows: abstract, keywords, references, journal details, links. */
function zenodoMeta_(sub, j, minimal) {
  let a = null;
  if (!minimal) { try { a = articleJson_(sub.journal, sub.id); } catch (e) { } }
  const src = a || sub, affs = src.affiliations || [];
  const affName = (ids) => (ids || []).map(id => (affs.find(f => String(f.id) === String(id)) || {}).name).filter(String)[0];
  const m = {
    upload_type: 'publication', publication_type: 'article',
    title: String(src.title || '').replace(/<[^>]+>/g, '') + (src.subtitle ? ': ' + src.subtitle : ''),
    creators: (src.authors || []).map(x => { const c = { name: x.family + ', ' + x.given }; const af = affName(x.affiliations); if (af) c.affiliation = af; if (x.orcid) c.orcid = String(x.orcid).replace(/^https?:\/\/orcid.org\//, ''); return c; }),
    description: abstractHtml_({ abstract: src.abstract }) || String(src.title || ''),
    access_right: 'open', license: 'cc-by-4.0', language: 'eng',
    keywords: (src.keywords || []).filter(String),
    publication_date: String(src.published || sub.published || today_()).slice(0, 10),
    journal_title: j.name, journal_volume: String(src.volume || ''), journal_issue: String(src.issue || ''),
    publisher: zenodoPublisher_(),
  };
  if (minimal) { m.prereserve_doi = true; return m; }
  const url = articleUrl_(sub), jurl = siteUrl_() + '/journals/' + j.slug + '/';
  m.journal_pages = src.firstPage ? src.firstPage + (src.lastPage ? '-' + src.lastPage : '') : (src.elocator || ('e' + String(sub.id).split('-').slice(1).join('')));
  m.related_identifiers = [
    { identifier: url, relation: 'isIdenticalTo', resource_type: 'publication-article', scheme: 'url' },
    { identifier: jurl, relation: 'isPartOf', scheme: 'url' },
  ];
  if (j.issnOnline || j.issn) m.related_identifiers.push({ identifier: j.issnOnline || j.issn, relation: 'isPartOf', scheme: 'issn' });
  if (a && a.previousDoi) m.related_identifiers.push({ identifier: a.previousDoi, relation: 'isIdenticalTo', scheme: 'doi' });
  const refs = ((a && a.references) || []).map(r => String(r.text || r).replace(/<[^>]+>/g, '').trim()).filter(String);
  if (refs.length) m.references = refs;
  const info = (a && a.info) || {};
  m.notes = (src.type || 'Article') + ' published in ' + j.name + (j.issnOnline ? ' (e-ISSN ' + j.issnOnline + ')' : '') + ' by ' + (siteConfig_().publisherName || CFG.LEGAL_ENTITY) + '. Version of record: ' + url +
    (info.funding ? ' Funding: ' + info.funding : '') + (info.conflicts ? ' Conflicts of interest: ' + info.conflicts : '');
  // Communities are NOT sent with the record: on Zenodo a community can hold a record for review, which leaves it
  // unpublished as a draft. The record is published first and then offered to the community (zenodoCommunity_).
  return m;
}
/** Publisher shown on Zenodo and sent to DataCite (Zenodo's own default is "Zenodo"). */
function zenodoPublisher_() { try { return siteConfig_().publisherName || CFG.LEGAL_ENTITY || 'ACRI Journals'; } catch (e) { return CFG.LEGAL_ENTITY || 'ACRI Journals'; } }
/** After publishing, ask the ZENODO_COMMUNITY to include the record. Best effort: never blocks the DOI. */
function zenodoCommunity_(recId) {
  const comm = prop_('ZENODO_COMMUNITY', ''); if (!comm || !recId) return '';
  try { zen_('post', '/records/' + recId + '/communities', { communities: [{ id: comm }] }); return 'requested'; }
  catch (e) { return /already|409|exists/i.test(String(e.message)) ? 'included' : 'not requested: ' + String(e.message).slice(0, 120); }
}
/** The article PDF: the live site first, then the copy stored in GitHub (typeset or uploaded). */
function articlePdfBytes_(journal, id) {
  const live = UrlFetchApp.fetch(siteUrl_() + '/journals/' + journal + '/articlepdf/' + String(id).toLowerCase() + '.pdf', { muteHttpExceptions: true });
  if (live.getResponseCode() === 200 && /pdf/i.test(live.getHeaders()['Content-Type'] || live.getHeaders()['content-type'] || 'pdf')) return live.getContent();
  const own = ghBytes_('content/articles/' + journal + '/' + id + '/article.pdf'); if (own) return own;
  const dir = gh_('get', '/contents/content/typeset?ref=' + prop_('GITHUB_BRANCH', 'main')) || [];
  const f = dir.filter(x => x.name.indexOf(id + '-') === 0).pop();
  return f ? ghBytes_('content/typeset/' + f.name) : null;
}
function ghBytes_(path) {
  const r = gh_('get', '/contents/' + encodeURI(path) + '?ref=' + prop_('GITHUB_BRANCH', 'main'));
  if (!r) return null;
  if (r.content) return Utilities.base64Decode(r.content.replace(/\n/g, ''));
  if (r.download_url) return UrlFetchApp.fetch(r.download_url, { headers: { Authorization: 'Bearer ' + prop_('GITHUB_TOKEN') } }).getContent();
  return null;
}
/** Upload the PDF, send the full metadata and publish the deposition (registers the DOI with DataCite).
 *  Zenodo cannot publish a record without a file, so each step is checked before the next:
 *  1 the PDF is in the record, 2 the metadata is saved, 3 publish, 4 Zenodo confirms the record is published. */
function zenodoRegister_(sub, j) {
  need_(prop_('ZENODO_TOKEN'), 'Zenodo is not connected: add the Zenodo token in Settings.');
  need_(sub.zenodoId, 'No Zenodo deposition for this article. Reserve a DOI first.');
  const P = '/deposit/depositions/' + sub.zenodoId;
  let dep = zen_('get', P);
  if (dep.submitted && dep.state === 'done') return { doi: dep.doi, url: zenLink_(dep), already: true, community: zenodoCommunity_(dep.record_id || dep.id) };
  if (dep.submitted) { try { dep = zen_('post', P + '/actions/edit'); } catch (e) { } }
  const pdf = dep.submitted ? null : articlePdfBytes_(sub.journal, sub.id);
  if (!dep.submitted) need_(pdf && pdf.length > 1000, 'The article PDF could not be found (not on the website and not in GitHub). Wait for the website build to finish, then try again.');
  const pub = zenodoPublishDep_(dep, sub.id + '.pdf', pdf, zenodoMeta_(sub, j, false));
  return { doi: pub.doi || (pub.metadata && pub.metadata.doi) || sub.doi, url: zenLink_(pub), community: zenodoCommunity_(pub.record_id || pub.id) };
}
/** The safe publish sequence for any deposition (articles and back issues):
 *  1 the PDF is in the record, 2 the metadata is saved, 3 publish, 4 Zenodo confirms it is published.
 *  pdf is null for a record that was already published once (Zenodo keeps its file). */
function zenodoPublishDep_(dep, name, pdf, meta) {
  const P = '/deposit/depositions/' + dep.id;
  if (pdf) {
    const files = zen_('get', P + '/files'), list = Array.isArray(files) ? files : [];
    if (!list.some(f => f.filename === name && Number(f.filesize) === pdf.length)) {
      list.forEach(f => { try { zen_('delete', P + '/files/' + f.id); } catch (e) { } });
      need_(dep.links && dep.links.bucket, 'Zenodo did not give an upload address for this record. Open it on Zenodo, or reserve a new DOI.');
      zen_('put', dep.links.bucket + '/' + encodeURIComponent(name), null, pdf);
      const now = zen_('get', P + '/files');
      need_(Array.isArray(now) && now.some(f => f.filename === name && Number(f.filesize) > 0), 'Zenodo: the PDF did not arrive in the record. Please try again.');
    }
  }
  delete meta.communities;
  try { zen_('put', P, { metadata: meta }); }
  catch (e) { // Retry with the required fields only, if Zenodo rejects an optional one.
    ['references', 'notes', 'language', 'publisher'].forEach(k => delete meta[k]);
    meta.related_identifiers = (meta.related_identifiers || []).filter(r => r.scheme === 'url');
    zen_('put', P, { metadata: meta });
  }
  let pub = {};
  try { pub = zen_('post', P + '/actions/publish'); }
  catch (e) { const chk = zen_('get', P); if (!(chk.submitted && chk.state === 'done')) throw e; pub = chk; }
  for (let i = 0; i < 3 && !(pub.submitted && pub.state === 'done'); i++) { Utilities.sleep(2000); pub = zen_('get', P); }
  need_(pub.submitted && pub.state === 'done', 'Zenodo: the files and details are saved but Zenodo has not published the record yet (state: ' + (pub.state || 'draft') + '). AES will try again automatically.');
  return pub;
}
function zenLink_(d) { return (d.links && (d.links.record_html || d.links.html)) || ''; }
function abstractHtml_(sub) {
  const a = sub.abstract;
  if (!a) return '';
  if (typeof a === 'string') { try { const o = JSON.parse(a); return abstractHtml_({ abstract: o }); } catch (e) { return '<p>' + a + '</p>'; } }
  return (a.sections || []).map(s => '<p>' + (s.heading ? '<strong>' + s.heading + ':</strong> ' : '') + s.text + '</p>').join('');
}
function articleUrl_(sub) { return siteUrl_() + '/journals/' + sub.journal + '/fullarticle/' + sub.id.toLowerCase() + '/'; }

// ============================== ZeptoMail ==============================
/** Send a transactional email.
 *  MAIL_PROVIDER (script property): auto (default) | zepto | gmail
 *   auto  → ZeptoMail if ZEPTO_TOKEN is set; if it is missing or ZeptoMail fails, falls back to Gmail.
 *   gmail → always send from the Google account that owns the script (MailApp).
 *  Gmail fallback sends FROM the script owner's address (display name and Reply-To are kept), and has a
 *  daily quota (about 100/day on a free Gmail, 1,500/day on Google Workspace). */
/** Send an email. AES 2.6: ACRI's own people never appear on an email to someone else.
 *  Every internal recipient (admins, the Controller of Journals, management, strategists, and AES's own mailboxes)
 *  gets a separate copy, so outsiders never see an internal address and staff never see each other's.
 *  External recipients of the same email (e.g. co-authors) still receive it together. Bcc is left as it is.
 *  opts.together = true sends exactly as given (one email). */
function sendMail_(to, subject, html, opts) {
  opts = opts || {};
  const addr = (x) => normEmail_(typeof x === 'string' ? x : (x && x.email) || '');
  const tos = (Array.isArray(to) ? to : [to]).filter(x => addr(x));
  const ccs = [].concat(opts.cc || []).filter(x => addr(x));
  if (opts.together || tos.length + ccs.length <= 1) return sendMailOne_(tos, subject, html, opts);
  const isIn = internalEmail_, seen = {};
  const inner = tos.concat(ccs).filter(x => isIn(addr(x)) && !seen[addr(x)] && (seen[addr(x)] = 1));
  const outTo = tos.filter(x => !isIn(addr(x))), outCc = ccs.filter(x => !isIn(addr(x)));
  const one = Object.assign({}, opts, { cc: [] });
  if (outTo.length) sendMailOne_(outTo, subject, html, Object.assign({}, opts, { cc: outCc }));
  else if (outCc.length) sendMailOne_(outCc, subject, html, one);
  inner.forEach(x => sendMailOne_([x], subject, html, Object.assign({}, one, { bcc: [] })));
}
let INTERNAL_ = null;
/** ACRI's internal addresses: AES mailboxes on the mail domain, admins, and people with network roles
 *  (Controller of Journals, Strategist, management team). */
function internalEmail_(e) {
  if (!e) return false;
  if (!INTERNAL_) {
    INTERNAL_ = {};
    prop_('ADMIN_EMAILS', '').split(',').map(normEmail_).filter(Boolean).forEach(x => INTERNAL_[x] = 1);
    [controllerEmail_(), editorsEmail_()].forEach(x => { if (x) INTERNAL_[normEmail_(x)] = 1; });
    try { all_('Users').forEach(u => { if (u.roles && u.roles.admin) INTERNAL_[normEmail_(u.email)] = 1; }); } catch (x) { }
    try { networkStaffEmails_().forEach(x => INTERNAL_[x] = 1); } catch (x) { }
  }
  const dom = String(mailDomain_() || '').toLowerCase();
  return !!INTERNAL_[e] || (!!dom && e.slice(-(dom.length + 1)) === '@' + dom);
}
/** Active, in-term people on the management team, as Strategist or as Controller of Journals. */
function networkStaffEmails_(roles) {
  const t = today_(), want = roles || ['controller', 'strategist', 'mgmt'];
  return all_('Appointments').filter(a => a.journal === NETWORK && want.indexOf(a.role) >= 0 && a.status === 'active' && !(a.start && String(a.start).slice(0, 10) > t) && !(a.end && String(a.end).slice(0, 10) < t))
    .map(a => (find_('Users', 'id', a.userId) || {}).email).filter(Boolean).map(normEmail_);
}
function sendMailOne_(to, subject, html, opts) {
  opts = opts || {};
  const list = (Array.isArray(to) ? to : [to]).filter(String).map(e => ({ email_address: typeof e === 'string' ? { address: e } : { address: e.email, name: e.name } }));
  if (!list.length) return;
  const mode = String(prop_('MAIL_PROVIDER', 'auto')).toLowerCase();
  const tok = prop_('ZEPTO_TOKEN');
  let status = 'sent', detail = '', via = '';
  if (mode !== 'gmail' && tok) {
    via = 'zepto';
    const body = { from: { address: opts.from || systemFrom_(), name: opts.fromName || CFG.APP }, to: list, subject: subject, htmlbody: html };
    if (opts.attachments && opts.attachments.length) body.attachments = opts.attachments.map(a => ({ name: a.name, mime_type: a.mime || 'application/pdf', content: a.b64 }));
    if (opts.cc && [].concat(opts.cc).filter(String).length) body.cc = [].concat(opts.cc).filter(String).map(e => ({ email_address: { address: e } }));
    if (opts.bcc && [].concat(opts.bcc).filter(String).length) body.bcc = [].concat(opts.bcc).filter(String).map(e => ({ email_address: { address: e } }));
    if (opts.replyTo) body.reply_to = [{ address: opts.replyTo }];
    try {
      const res = UrlFetchApp.fetch('https://' + prop_('ZEPTO_HOST', 'api.zeptomail.in') + '/v1.1/email', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: /^Zoho-enczapikey/i.test(tok) ? tok : 'Zoho-enczapikey ' + tok, Accept: 'application/json' },
        payload: JSON.stringify(body),
      });
      if (res.getResponseCode() >= 300) { status = 'error'; detail = 'ZeptoMail ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 250); }
    } catch (e) { status = 'error'; detail = 'ZeptoMail: ' + String(e.message || e); }
  } else if (mode === 'zepto') { status = 'error'; detail = 'ZEPTO_TOKEN not set (MAIL_PROVIDER=zepto, so no Gmail fallback)'; }
  // Gmail fallback: when ZeptoMail is not connected, or failed in auto mode.
  if (mode === 'gmail' || (mode === 'auto' && (!tok || status === 'error'))) {
    const prev = detail; via = via ? via + '→gmail' : 'gmail';
    try {
      const o = { htmlBody: html, name: opts.fromName || CFG.APP, replyTo: opts.replyTo || opts.from || controllerEmail_() };
      if (opts.cc) o.cc = [].concat(opts.cc).filter(String).join(',');
      if (opts.bcc) o.bcc = [].concat(opts.bcc).filter(String).join(',');
      if (opts.attachments && opts.attachments.length) o.attachments = opts.attachments.map(a => Utilities.newBlob(Utilities.base64Decode(a.b64), a.mime || 'application/pdf', a.name));
      MailApp.sendEmail(list.map(x => x.email_address.address).join(','), subject, String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), o);
      status = 'sent'; detail = prev ? 'fallback after ' + prev : '';
    } catch (e) { status = 'error'; detail = (prev ? prev + ' | ' : '') + 'Gmail: ' + String(e.message || e); }
  }
  insert_('EmailLog', { ts: now_(), to: list.map(x => x.email_address.address).join(', '), subject: subject, status: status, detail: (via ? '[' + via + '] ' : '') + detail });
}

// ===== 04_Emails.gs =====
/** Branded transactional emails, sent through ZeptoMail. Edit wording here. */

function emailShell_(accent, journalName, inner) {
  accent = accent || '#0B2545';
  return '<!doctype html><html><body style="margin:0;background:#F3F5F8;font-family:Inter,Segoe UI,Arial,sans-serif;color:#15191E">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F5F8;padding:28px 12px"><tr><td align="center">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #E2E5E9">' +
    '<tr><td style="background:#0B2545;padding:18px 28px"><table role="presentation" width="100%"><tr>' +
    '<td style="color:#fff;line-height:1"><span style="font-family:Georgia,\'Times New Roman\',serif;font-weight:700;font-size:21px;letter-spacing:.01em">ACRI</span><span style="display:inline-block;width:1px;height:16px;background:#6FCF97;margin:0 10px;vertical-align:-2px"></span><span style="font-family:Arial,sans-serif;font-weight:700;font-size:10px;letter-spacing:.34em">JOURNALS</span></td>' +
    '<td align="right" style="color:#C9D3E0;font-size:12px">' + (journalName || '') + '</td></tr></table></td></tr>' +
    '<tr><td style="height:4px;background:' + accent + '"></td></tr>' +
    '<tr><td style="padding:30px 28px 10px;font-size:15px;line-height:1.6">' + inner + '</td></tr>' +
    '<tr><td style="padding:18px 28px 26px;font-size:12px;color:#5E6875;border-top:1px solid #EEF0F3">' +
    'ACRI Journals · Part of ACRIVERSE<br><a href="' + siteUrl_() + '" style="color:#5E6875">' + siteUrl_().replace('https://', '') + '</a> · <a href="' + siteUrl_() + '/policies/privacy/" style="color:#5E6875">Privacy</a> · Sent by AES, the ACRI Editorial System.<br>Dates and times are in <a href="' + siteUrl_() + '/aes/time/" style="color:#5E6875">AES-T</a> (AES Time, UTC+05:30).</td></tr>' +
    '</table></td></tr></table></body></html>';
}
function btn_(href, label, accent) { return '<p style="margin:22px 0"><a href="' + href + '" style="background:' + (accent || '#0B2545') + ';color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;display:inline-block">' + label + '</a></p>'; }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function quote_(s) { return '<div style="background:#F6F7F9;border-left:3px solid #C9CED5;padding:12px 16px;margin:14px 0;white-space:pre-wrap;font-size:14px">' + esc_(s) + '</div>'; }

const TEMPLATES = {
  verify: d => ['Verify your ACRI One account', `<p>Dear ${esc_(d.name)},</p><p>Welcome to ACRI One, your account for ACRI Journals. Please confirm your email address to activate your account.</p>${btn_(d.link, 'Verify email')}<p style="color:#5E6875;font-size:13px">If you did not create this account, you can ignore this email.</p>`],
  reset: d => ['Reset your ACRI One password', `<p>Dear ${esc_(d.name)},</p><p>We received a request to reset your password. This link is valid for one hour.</p>${btn_(d.link, 'Choose a new password')}<p style="color:#5E6875;font-size:13px">If you did not ask for this, you can ignore this email.</p>`],
  submitted_author: d => [`Submission received: ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for submitting your manuscript to <b>${esc_(d.journal)}</b>.</p><p><b>Manuscript ID:</b> ${d.id}<br><b>Title:</b> ${esc_(d.title)}</p><p>The editorial office will run a technical check within about five working days. You can follow every stage in the author portal.</p>${btn_(d.link, 'View submission', d.accent)}<p>Please quote the manuscript ID in all correspondence.</p><p>Editorial Office<br>${esc_(d.journal)}</p>`],
  submitted_coauthor: d => [`You are listed as an author on ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>${esc_(d.submitter)} has submitted a manuscript to <b>${esc_(d.journal)}</b> listing you as a co-author.</p><p><b>${esc_(d.title)}</b> (${d.id})</p><p>If you are not aware of this submission or did not agree to be an author, please reply to this email.</p>`],
  submitted_office: d => [`[${d.code}] New submission ${d.id}`, `<p>A new manuscript has been submitted to ${esc_(d.journal)}.</p><p><b>${d.id}</b> · ${esc_(d.type)}<br>${esc_(d.title)}<br>Submitted by ${esc_(d.name)}</p>${btn_(d.link, 'Open technical check', d.accent)}`],
  returned: d => [`Action needed: ${d.id} returned for corrections`, `<p>Dear ${esc_(d.name)},</p><p>The editorial office has checked your submission <b>${d.id}</b> and needs some corrections before it can go to the editor:</p>${quote_(d.note)}<p>Please make the changes and resubmit from the portal.</p>${btn_(d.link, 'Update submission', d.accent)}<p>Editorial Office<br>${esc_(d.journal)}</p>`],
  to_editor: d => [`[${d.code}] ${d.id} ready for editor screening`, `<p>Manuscript <b>${d.id}</b> has passed the technical check and is ready for screening.</p><p>${esc_(d.title)}</p>${btn_(d.link, 'Open manuscript', d.accent)}`],
  editor_assigned: d => [`[${d.code}] You are handling editor for ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>The Editor-in-Chief has assigned you as handling editor for:</p><p><b>${esc_(d.title)}</b> (${d.id})</p><p>Please invite at least two reviewers from the portal.</p>${btn_(d.link, 'Open manuscript', d.accent)}`],
  review_invite: d => [`Invitation to review for ${d.journal}`, `<p>Dear ${esc_(d.name)},</p><p>You are invited to review the following manuscript for <b>${esc_(d.journal)}</b>:</p><p><b>${esc_(d.title)}</b><br><span style="color:#5E6875">${esc_(d.type)} · ${d.id}</span></p><p style="font-size:14px">${d.abstract}</p><p>If you accept, we ask for your report within <b>${d.days || CFG.REVIEW_DAYS} days</b>. The manuscript opens securely in the reviewer portal.</p>${btn_(d.accept, 'Accept invitation', d.accent)}<p><a href="${d.decline}" style="color:#5E6875">Decline invitation</a></p><p style="color:#5E6875;font-size:13px">Please decline if you have a conflict of interest. Manuscripts under review are confidential.</p>`],
  review_reminder: d => [`Reminder: review for ${d.id} is due ${d.due}`, `<p>Dear ${esc_(d.name)},</p><p>This is a friendly reminder that your review of <b>${esc_(d.title)}</b> (${d.id}) is due on <b>${d.due}</b>.</p>${btn_(d.link, 'Open review', d.accent)}<p>If you need more time, please reply to this email.</p>`],
  invite_reminder: d => [`Reminder: invitation to review ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>We have not yet heard whether you can review <b>${esc_(d.title)}</b> for ${esc_(d.journal)}.</p>${btn_(d.accept, 'Accept invitation', d.accent)}<p><a href="${d.decline}" style="color:#5E6875">Decline</a></p>`],
  review_thanks: d => [`Thank you for your review of ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for reviewing <b>${esc_(d.title)}</b> for ${esc_(d.journal)}. We are grateful for your time and expertise. We will let you know the editor's decision.</p>`],
  review_in: d => [`[${d.code}] Review received for ${d.id} (${d.count})`, `<p>A review has been submitted for <b>${d.id}</b>. ${d.count} received.</p><p>Recommendation: <b>${esc_(d.rec)}</b></p>${btn_(d.link, 'Open manuscript', d.accent)}`],
  reviewer_status: d => [`[${d.code}] Reviewer ${d.what} for ${d.id}`, `<p>${esc_(d.reviewer)} has ${d.what} the invitation to review <b>${d.id}</b>.</p>${btn_(d.link, 'Open manuscript', d.accent)}`],
  decision: d => [`Decision on your manuscript ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>The editors of <b>${esc_(d.journal)}</b> have reached a decision on your manuscript:</p><p><b>${esc_(d.title)}</b> (${d.id})</p><p style="font-size:17px"><b>Decision: ${esc_(d.decision)}</b></p>${d.letter ? quote_(d.letter) : ''}${d.reviews || ''}${d.action ? btn_(d.link, d.action, d.accent) : btn_(d.link, 'View in portal', d.accent)}<p>${esc_(d.editor)}<br>${esc_(d.journal)}</p>`],
  decision_reviewer: d => [`Decision on ${d.id}, which you reviewed`, `<p>Dear ${esc_(d.name)},</p><p>Thank you again for reviewing <b>${esc_(d.title)}</b>. The editor's decision was: <b>${esc_(d.decision)}</b>. You can read the other reviewers' anonymised comments in the portal.</p>${btn_(d.link, 'View in portal', d.accent)}`],
  revision_in: d => [`[${d.code}] Revised manuscript received: ${d.id} (v${d.version})`, `<p>The authors have submitted revision ${d.version} of <b>${d.id}</b>.</p>${btn_(d.link, 'Open manuscript', d.accent)}`],
  accepted: d => [`Accepted: ${d.id}. Please upload final files`, `<p>Dear ${esc_(d.name)},</p><p>Congratulations! Your manuscript <b>${esc_(d.title)}</b> has been accepted for publication in <b>${esc_(d.journal)}</b>.</p>${d.doi ? `<p>Your article's DOI has been reserved: <b>${d.doi}</b>. It will become active when the article is published.</p>` : ''}<p>Please upload your final files within 7 days: the non-anonymised manuscript (.docx, using the ACRI Journals template) and each figure as a separate high-resolution file.</p>${btn_(d.link, 'Upload final files', d.accent)}`],
  final_in: d => [`[${d.code}] Final files received: ${d.id}`, `<p>The authors have uploaded final files for <b>${d.id}</b>. It is ready to send to production.</p>${btn_(d.link, 'Open production', d.accent)}`],
  proof: d => [`Proofs ready: ${d.id}. Please check within ${CFG.PROOF_DAYS} days`, `<p>Dear ${esc_(d.name)},</p><p>The proofs of your article <b>${esc_(d.title)}</b> are ready. Please check the web version and the PDF carefully: author names, affiliations, figures, tables and references.</p>${btn_(d.link, 'Review proofs', d.accent)}<p>Approve the proofs, or list your corrections, in the portal within ${CFG.PROOF_DAYS} days. Only corrections of errors can be accepted at this stage.</p>`],
  proof_response: d => [`[${d.code}] Proofs ${d.what}: ${d.id}`, `<p>The author has ${d.what} the proofs for <b>${d.id}</b>.</p>${d.note ? quote_(d.note) : ''}${btn_(d.link, 'Open production', d.accent)}`],
  published: d => [`Published: ${d.title}`, `<p>Dear ${esc_(d.name)},</p><p>Your article is now published in <b>${esc_(d.journal)}</b> and free to read.</p><p><b>${esc_(d.title)}</b><br>${d.doi ? 'DOI: <a href="https://doi.org/' + d.doi + '">' + d.doi + '</a>' : ''}</p>${btn_(d.url, 'Read your article', d.accent)}<p>Please share it widely. The article page has ready-made citations in every major style.</p>${d.certSoon ? '<p>Each author will receive a <b>Certificate of Publication</b> by email once the journal office issues it.</p>' : ''}${d.certs ? '<p>Your <b>Certificate' + (d.certs > 1 ? 's' : '') + ' of Publication</b> ' + (d.certs > 1 ? 'are' : 'is') + ' attached, one for each author. You can download them again at any time from the author portal.</p>' : ''}`],
  role_granted: d => [`You have been added to ${d.journal}`, `<p>Dear ${esc_(d.name)},</p><p>You have been given the <b>${esc_(d.role)}</b> role for ${esc_(d.journal)} on ACRI Journals.</p>${btn_(d.link, 'Open the portal')}`],
  subscribe: d => ['Confirm your ACRI Journals subscription', `<p>Please confirm that you would like to receive new research from ACRI Journals.</p>${btn_(d.link, 'Confirm subscription')}<p style="color:#5E6875;font-size:13px">If you did not sign up, ignore this email.</p>`],
};

/** Which address each email comes from.
 *  system  → no.reply@journals.acriindia.org            (accounts, newsletter confirmations)
 *  journal → <slug>-no-reply@journals.acriindia.org     (notifications; replies go to controller@ — the journal office)
 *  editor  → editor@journals.acriindia.org              (decisions, reviewer correspondence, appointments; routed by the team) */
const SENDER = {
  verify: 'system', reset: 'system', subscribe: 'system', role_granted: 'system',
  returned: 'editor', review_invite: 'editor', review_reminder: 'editor', invite_reminder: 'editor', review_thanks: 'editor',
  decision: 'editor', decision_reviewer: 'editor', accepted: 'editor', editor_assigned: 'editor',
  appoint: 'editor', appoint_signed: 'editor', appoint_letter: 'editor', term_reminder: 'editor', term_ended: 'editor', appoint_declined: 'editor',
  partner_received: 'system', partner_approved: 'system', partner_rejected: 'system',
  ec_new: 'ethics', ec_editors: 'ethics', ec_docs: 'ethics', ec_reply: 'ethics', ec_decision: 'ethics', ec_editors_decision: 'ethics', ec_received: 'ethics',
  jsam_new: 'jsam', jsam_action: 'jsam', jsam_reply: 'jsam',
};
function senderFor_(key, j) {
  // Committee emails always come from the committee's own address, whatever the journal.
  if (SENDER[key] === 'ethics') return { from: ethicsEmail_(), fromName: 'ACRI Research Ethics Committee', replyTo: ethicsEmail_() };
  if (SENDER[key] === 'jsam') return { from: jsamEmail_(), fromName: 'JSAM · ACRI Journals', replyTo: jsamEmail_() };
  const cls = j ? (SENDER[key] || 'journal') : 'system';
  if (cls === 'editor') return { from: j.editorEmail, fromName: j.code + ' Editors', replyTo: j.editorEmail };
  if (cls === 'journal') return { from: j.noReplyEmail, fromName: j.code + ' · ' + j.name.slice(0, 40), replyTo: j.officeEmail };
  return { from: systemFrom_(), fromName: CFG.APP, replyTo: controllerEmail_() };
}
/** Render + send. ctx.journal (slug) picks the journal's sender addresses and accent colour. */
function mailTemplate_(key, to, data, ctx) {
  ctx = ctx || {};
  const j = ctx.journal ? journalRow_(ctx.journal) : null;
  data.accent = data.accent || (j ? j.accent : '#0B2545');
  const [subject, inner] = TEMPLATES[key](data);
  const snd = senderFor_(key, j);
  // Optional per-message overrides: replies go to whoever signed the message; a personal sender name.
  if (ctx.replyTo) snd.replyTo = ctx.replyTo;
  if (ctx.fromName) snd.fromName = ctx.fromName;
  sendMail_(to, subject, emailShell_(data.accent, j ? j.name : '', inner), Object.assign(snd, { cc: ctx.cc, attachments: ctx.attachments }));
}

// ===== 05_Workflow.gs =====
/** Editorial workflow: submission → technical check → editor → peer review → decision → production. */

// ------------------------------------------------------------ journals
function journalRow_(slug) {
  if (slug === NETWORK) return { slug: NETWORK, code: 'ACRI', name: 'ACRI Journals', accent: '#0B2545', network: true, officeEmail: controllerEmail_(), editorEmail: editorsEmail_(), noReplyEmail: 'no.reply@' + mailDomain_() };
  const c = CacheService.getScriptCache(), k = 'J:' + slug, hit = c.get(k);
  if (hit) return JSON.parse(hit);
  const r = find_('Journals', 'slug', slug);
  if (!r) throw new Error('Unknown journal: ' + slug);
  const j = Object.assign({}, r.json || {}, { slug: r.slug, code: r.code, name: r.name, eicEmail: r.eicEmail, active: String(r.active) !== 'false' });
  j.noReplyEmail = (r.json || {}).noReplyEmail || (r.slug + '-no-reply@' + mailDomain_());
  j.editorEmail = (r.json || {}).editorEmail || editorsEmail_();
  j.officeEmail = (r.json || {}).officeEmail || controllerEmail_();
  j.fromName = r.fromName || (r.code + ' Editorial Office');
  c.put(k, JSON.stringify(j), 600);
  return j;
}
function journalStaff_(slug, role) {
  const users = all_('Users');
  if (role === 'admin') return users.filter(u => u.roles && u.roles.admin);
  const ids = activeAppointments_(slug).filter(a => a.role === role).map(a => a.userId);
  return users.filter(u => ids.indexOf(u.id) >= 0);
}
function officeEmails_(slug) {
  const j = journalRow_(slug), out = [];
  out.push(j.officeEmail);
  // The person appointed Controller of Journals gets their own copy too, not only the controller@ mailbox.
  try { networkStaffEmails_(['controller']).forEach(e => out.push(e)); } catch (e) { }
  journalStaff_(slug, 'admin').forEach(u => out.push(u.email));
  return out.filter((e, i, a) => a.indexOf(e) === i);
}
function eicEmails_(slug) {
  const j = journalRow_(slug);
  const l = journalStaff_(slug, 'eic').map(u => u.email);
  if (!l.length && j.eicEmail) l.push(j.eicEmail);
  return l.length ? l : officeEmails_(slug);
}

function public_journals() {
  return { ok: true, journals: all_('Journals').filter(r => String(r.active) !== 'false').map(r => { const j = journalRow_(r.slug); return { slug: j.slug, code: j.code, name: j.name, accent: j.accent, jsamStatus: j.jsamStatus || 'good', closed: ['paused', 'suspended', 'delisted'].indexOf(j.jsamStatus) >= 0, articleTypes: j.articleTypes || [], subjects: j.subjects || [], school: !!(j.schoolJournal || j.slug === 'ijsri'), hosted: !!j.partner, publisher: j.partner && j.publisher ? j.publisher.name : '' }; }) };
}

// ------------------------------------------------------------ helpers
function sub_(id) { const s = find_('Submissions', 'id', id); if (!s) throw new Error('Manuscript not found.'); return s; }
function link_(id) { return portalUrl_('ms/' + id); }
function corresponding_(s) { return (s.authors || []).find(a => a.corresponding) || (s.authors || [])[0] || {}; }
function submitter_(s) { return find_('Users', 'id', s.submitterId); }
function authorEmails_(s) {
  const out = []; const sub = submitter_(s); if (sub) out.push(sub.email);
  const c = corresponding_(s); if (c.email && out.indexOf(c.email.toLowerCase()) < 0) out.push(c.email);
  return out;
}
function roleFor_(s, u) {
  if (isAdmin_(u)) return 'admin';
  if (isController_(u)) return 'office';
  if (isEic_(u, s.journal)) return 'eic';
  if (isSenior_(u, s.journal)) return 'senior';
  if (s.editorId === u.id && isBoard_(u, s.journal)) return 'editor';
  if (s.submitterId === u.id) return 'author';
  if (isBoard_(u, s.journal)) return 'board';
  return null;
}
function nextId_(journal) {
  const j = journalRow_(journal), y = new Date().getFullYear();
  const used = where_('Submissions', r => r.journal === journal && String(r.year) === String(y)).map(r => Number(r.serial) || 0);
  const start = ((j.serialStart || {})[y] || 1) - 1;
  const n = Math.max(start, used.length ? Math.max.apply(null, used) : 0) + 1;
  return { id: j.code + '-' + y + '-' + ('00' + n).slice(-3), year: y, serial: n };
}
const DECISIONS = { accept: 'Accept', minor: 'Minor revision', major: 'Major revision', reject: 'Reject', desk_reject: 'Decline without review' };

// ------------------------------------------------------------ author
function sub_save(p, u) {
  return withLock_(() => {
    const f = p.sub || {};
    let s = p.id ? sub_(p.id) : null;
    if (s) need_(s.submitterId === u.id || isAdmin_(u), 'Not your submission.');
    if (s) need_(['draft', 'returned', 'revision'].indexOf(s.status) >= 0, 'This submission can no longer be edited.');
    const patch = {
      journal: f.journal, type: f.type, subject: f.subject || [], title: (f.title || '').trim(), subtitle: (f.subtitle || '').trim(),
      abstract: typeof f.abstract === 'string' ? f.abstract : JSON.stringify(f.abstract || ''), keywords: f.keywords || [], authors: f.authors || [], affiliations: f.affiliations || [],
      declarations: f.declarations || {}, coverLetter: f.coverLetter || '', updated: now_(),
    };
    if (s && s.status !== 'draft') delete patch.journal;
    if (!s) {
      need_(f.journal && journalRow_(f.journal).active, 'Choose a journal.');
      s = insert_('Submissions', Object.assign(patch, { id: 'DRAFT-' + uid_().slice(0, 10).toUpperCase(), status: 'draft', submitterId: u.id, version: 1, created: now_() }));
    } else s = update_('Submissions', 'id', s.id, patch);
    return { ok: true, id: s.id };
  });
}

function sub_upload(p, u) {
  const s = sub_(p.id), role = roleFor_(s, u);
  need_(role, 'Not allowed.');
  need_(FILE_KINDS[p.kind], 'Unknown file type.');
  if (role === 'author') {
    const allowed = { draft: 1, returned: 1, revision: 1, accepted: 1, proof: 1 };
    need_(allowed[s.status], 'Files cannot be changed at this stage.');
    if (['final', 'final_figure'].indexOf(p.kind) >= 0) need_(s.status === 'accepted', 'Final files are uploaded after acceptance.');
  }
  if (p.kind === 'manuscript' || p.kind === 'titlepage' || p.kind === 'final') need_(/\.docx$/i.test(p.name) || (p.kind === 'manuscript' && /\.pdf$/i.test(p.name) && role !== 'author'), 'Please upload a Word (.docx) file made from the ACRI Journals template.');
  if (p.kind === 'figure' || p.kind === 'final_figure') need_(/\.(png|jpe?g|tiff?|svg|pdf|eps)$/i.test(p.name), 'Figures must be PNG, JPG, TIFF, SVG, EPS or PDF.');
  // Single-file kinds replace the previous file of the same version.
  if (['manuscript', 'titlepage', 'cover', 'response', 'final'].indexOf(p.kind) >= 0)
    where_('Files', f => f.subId === s.id && String(f.version) === String(s.version) && f.kind === p.kind && String(f.active) !== 'false').forEach(f => update_('Files', 'id', f.id, { active: false }));
  const rec = saveUpload_(s, s.version, p.kind, p.name, p.mime, p.data, u.id);
  return { ok: true, file: fileView_(rec) };
}
function sub_removeFile(p, u) {
  const f = find_('Files', 'id', p.fileId); need_(f, 'File not found.');
  const s = sub_(f.subId), role = roleFor_(s, u);
  need_(role && (role !== 'author' || ['draft', 'returned', 'revision', 'accepted'].indexOf(s.status) >= 0), 'Not allowed.');
  update_('Files', 'id', f.id, { active: false });
  return { ok: true };
}
function fileView_(f) { return { id: f.id, kind: f.kind, kindLabel: FILE_KINDS[f.kind], name: f.name, size: f.size, version: f.version, created: f.created }; }

function sub_submit(p, u) {
  return withLock_(() => {
    let s = sub_(p.id);
    need_(s.submitterId === u.id, 'Not your submission.');
    need_(['draft', 'returned', 'revision'].indexOf(s.status) >= 0, 'Already submitted.');
    if (s.status === 'draft') jsamGate_(s.journal, 'submit');
    const files = where_('Files', f => f.subId === s.id && String(f.version) === String(s.version) && String(f.active) !== 'false');
    const has = k => files.some(f => f.kind === k);
    const errs = [];
    if (!s.title) errs.push('title');
    if (!s.abstract || s.abstract === '""') errs.push('abstract');
    if (!(s.authors || []).length) errs.push('at least one author');
    if (!(s.authors || []).some(a => a.corresponding && a.email)) errs.push('a corresponding author with an email address');
    if (!has('manuscript')) errs.push('the anonymised manuscript (.docx)');
    if (s.status === 'draft' && !has('titlepage')) errs.push('the title page (.docx)');
    if (s.status === 'revision' && !has('response')) errs.push('your response to reviewers');
    const d = s.declarations || {};
    if (s.status === 'draft' && !(d.original && d.ethics && d.consent && d.license)) errs.push('all required declarations');
    const jr = journalRow_(s.journal);
    if (s.status === 'draft' && (jr.schoolJournal || jr.slug === 'ijsri') && !(d.guardian && String(d.supervisor || '').trim())) errs.push('parent or guardian consent and the name of the supervising teacher (required for school journals)');
    need_(!errs.length, 'Before submitting, please add: ' + errs.join(', ') + '.');
    const j = journalRow_(s.journal);
    if (s.status === 'draft') {
      const n = nextId_(s.journal);
      const old = s.id;
      where_('Files', f => f.subId === old).forEach(f => update_('Files', 'id', f.id, { subId: n.id }));
      try { const it = subFolder_(rootFolder_(), s.journal.toUpperCase()).getFoldersByName(old); if (it.hasNext()) it.next().setName(n.id); } catch (e) { }
      s = update_('Submissions', 'id', old, { id: n.id, year: n.year, serial: n.serial, status: 'submitted', submittedAt: now_(), updated: now_() });
      log_(s.id, u.id, 'submitted', 'Version 1 submitted', true);
      mailTemplate_('submitted_author', authorEmails_(s), { name: u.given, id: s.id, title: s.title, journal: j.name, link: link_(s.id) }, { journal: s.journal });
      (s.authors || []).filter(a => a.email && authorEmails_(s).indexOf(a.email.toLowerCase()) < 0).forEach(a =>
        mailTemplate_('submitted_coauthor', a.email, { name: a.given, submitter: nameOf_(u), id: s.id, title: s.title, journal: j.name }, { journal: s.journal }));
      mailTemplate_('submitted_office', officeEmails_(s.journal), { id: s.id, code: j.code, type: s.type, title: s.title, name: nameOf_(u), journal: j.name, link: link_(s.id) }, { journal: s.journal });
    } else if (s.status === 'returned') {
      s = update_('Submissions', 'id', s.id, { status: 'submitted', updated: now_() });
      log_(s.id, u.id, 'resubmitted', 'Corrections submitted after technical check', true);
      mailTemplate_('submitted_office', officeEmails_(s.journal), { id: s.id, code: j.code, type: s.type, title: s.title + ' (corrected)', name: nameOf_(u), journal: j.name, link: link_(s.id) }, { journal: s.journal });
    } else {
      s = update_('Submissions', 'id', s.id, { status: s.editorId ? 'under_review' : 'with_editor', updated: now_() });
      log_(s.id, u.id, 'revision_submitted', 'Revision ' + s.version + ' submitted', true);
      const to = s.editorId ? [find_('Users', 'id', s.editorId).email] : eicEmails_(s.journal);
      mailTemplate_('revision_in', to, { id: s.id, code: j.code, version: s.version, link: link_(s.id) }, { journal: s.journal });
    }
    // ACRI Plagiarism Report and ACRI AI Check run on every version (35_Checks.gs).
    try { icQueue_(s.id); } catch (e) { console.error('integrity queue', e); }
    return { ok: true, id: s.id };
  });
}

function sub_withdraw(p, u) {
  const s = sub_(p.id); need_(s.submitterId === u.id, 'Not your submission.');
  need_(['published', 'proof', 'production', 'proof_approved'].indexOf(s.status) < 0, 'Published or in-production articles cannot be withdrawn here. Contact the editorial office.');
  if (s.status === 'draft') { update_('Submissions', 'id', s.id, { status: 'withdrawn' }); return { ok: true }; }
  update_('Submissions', 'id', s.id, { status: 'withdrawn', updated: now_() });
  log_(s.id, u.id, 'withdrawn', p.reason || '', true);
  where_('Reviews', r => r.subId === s.id && ['invited', 'accepted'].indexOf(r.status) >= 0).forEach(r => update_('Reviews', 'id', r.id, { status: 'cancelled' }));
  sendMail_(officeEmails_(s.journal), '[' + s.journal.toUpperCase() + '] ' + s.id + ' withdrawn by author', emailShell_('', '', '<p>' + s.id + ' was withdrawn by the author.</p>' + quote_(p.reason || '')));
  return { ok: true };
}

function sub_finalSubmit(p, u) {
  const s = sub_(p.id); need_(s.submitterId === u.id && s.status === 'accepted', 'Not allowed.');
  const files = where_('Files', f => f.subId === s.id && String(f.active) !== 'false' && f.kind === 'final');
  need_(files.length, 'Please upload the final manuscript (.docx).');
  update_('Submissions', 'id', s.id, { flags: Object.assign({}, s.flags || {}, { finalReady: true }), updated: now_() });
  log_(s.id, u.id, 'final_files', 'Final files submitted', true);
  const j = journalRow_(s.journal);
  mailTemplate_('final_in', officeEmails_(s.journal), { id: s.id, code: j.code, link: link_(s.id) }, { journal: s.journal });
  return { ok: true };
}

function sub_proofRespond(p, u) {
  const s = sub_(p.id); need_(s.submitterId === u.id && s.status === 'proof', 'Not allowed.');
  const j = journalRow_(s.journal);
  if (p.approve) {
    update_('Submissions', 'id', s.id, { status: 'proof_approved', updated: now_() });
    log_(s.id, u.id, 'proof_approved', 'Author approved proofs', true);
  } else {
    need_(p.note && p.note.trim().length > 5, 'Please list your corrections.');
    log_(s.id, u.id, 'proof_corrections', p.note, true);
  }
  mailTemplate_('proof_response', officeEmails_(s.journal), { id: s.id, code: j.code, what: p.approve ? 'approved' : 'sent corrections for', note: p.note || '', link: link_(s.id) }, { journal: s.journal });
  return { ok: true };
}

// ------------------------------------------------------------ views
function sub_list(p, u) {
  return { ok: true, items: where_('Submissions', s => s.submitterId === u.id && s.status !== 'withdrawn' || (s.submitterId === u.id && p.all)).map(s => listItem_(s, 'author')).sort((a, b) => String(b.updated).localeCompare(String(a.updated))) };
}
function listItem_(s, role) {
  const st = role === 'author' ? (AUTHOR_STATUS[s.status] || STATUS[s.status]) : STATUS[s.status];
  return { id: s.id, journal: s.journal, title: s.title || '(untitled draft)', type: s.type, status: s.status, statusLabel: st, version: s.version, submittedAt: s.submittedAt, updated: s.updated, decision: s.decision, editorId: s.editorId, author: (corresponding_(s).family || ''), flags: s.flags || {} };
}

function sub_get(p, u) {
  const s = sub_(p.id), role = roleFor_(s, u);
  need_(role, 'You do not have access to this manuscript.');
  const j = journalRow_(s.journal);
  const files = where_('Files', f => f.subId === s.id && String(f.active) !== 'false').map(fileView_);
  const v = listItem_(s, role === 'author' ? 'author' : 'editor');
  Object.assign(v, {
    role: role, journalName: j.name, journalCode: j.code, accent: j.accent, articleTypes: j.articleTypes || [], subjects: j.subjects || [],
    subtitle: s.subtitle, subject: s.subject || [], abstract: tryJson_(s.abstract), keywords: s.keywords || [], authors: s.authors || [], affiliations: s.affiliations || [],
    declarations: s.declarations || {}, coverLetter: s.coverLetter, files: files, doi: s.doi, zenodoId: s.zenodoId, volume: s.volume, issue: s.issue, published: s.published,
    acceptedAt: s.acceptedAt, decisionAt: s.decisionAt,
  });
  if (['proof', 'proof_approved', 'production', 'published'].indexOf(s.status) >= 0 && s.previewToken) {
    v.proofUrl = siteUrl_() + '/proofs/' + s.previewToken + '/';
    v.proofPdf = siteUrl_() + '/proofs/' + s.previewToken + '/' + s.id.toLowerCase() + '.pdf';
  }
  try { const iv = icView_(s, role); if (iv) v.integrity = iv; } catch (e) { }
  if (s.status === 'published') {
    v.articleUrl = articleUrl_(s);
    if (['admin', 'office', 'eic'].indexOf(role) >= 0) { const f = s.flags || {}; v.doiState = { registered: !!f.doiRegistered, url: f.zenodoUrl || '', pending: !!f.doiPending, tries: Number(f.doiTries) || 0, error: f.doiError || '', next: f.doiNext || '', zenodoId: s.zenodoId || '', connected: !!prop_('ZENODO_TOKEN') }; }
  }
  const reviews = where_('Reviews', r => r.subId === s.id);
  const acts = where_('Activity', a => a.subId === s.id);
  if (role === 'author') {
    try { v.ethics = ethicsAuthorView_(s.id); } catch (e) { }
    v.history = acts.filter(a => a.author === 'yes').map(a => ({ ts: a.ts, action: a.action, detail: a.action === 'decision' ? a.detail : (['returned', 'proof_corrections'].indexOf(a.action) >= 0 ? a.detail : '') }));
    // Reviewer comments become visible once a decision exists for that version.
    v.reviews = reviews.filter(r => r.status === 'submitted' && decidedVersion_(acts, r.version)).map(r => ({ version: r.version, number: r.number, toAuthor: r.toAuthor }));
  } else {
    const users = {}; all_('Users').forEach(x => users[x.id] = x);
    v.submitter = publicUser_(users[s.submitterId]);
    v.editor = s.editorId ? publicUser_(users[s.editorId]) : null;
    v.history = acts.map(a => ({ ts: a.ts, action: a.action, detail: a.detail, by: users[a.userId] ? nameOf_(users[a.userId]) : a.userId }));
    const cleanScores = (sc) => { const o = Object.assign({}, sc || {}); delete o.ethicsFlag; delete o.ethicsReason; return o; };
    v.reviews = reviews.map(r => ({ id: r.id, version: r.version, number: r.number, status: r.status, reviewer: users[r.reviewerId] ? { name: nameOf_(users[r.reviewerId]), email: users[r.reviewerId].email, affiliation: users[r.reviewerId].affiliation } : null, invitedAt: r.invitedAt, respondedAt: r.respondedAt, due: r.due, submittedAt: r.submittedAt, scores: cleanScores(r.scores), ethicsFlag: r.status === 'submitted' && !!(r.scores || {}).ethicsFlag, ethicsReason: r.status === 'submitted' ? (r.scores || {}).ethicsReason || '' : '', recommendation: r.recommendation, toAuthor: r.toAuthor, toEditor: r.toEditor, reminders: r.reminders }));
    try { v.reviewerPool = joinPool_(s.journal, s); } catch (e) { v.reviewerPool = []; }
    v.boardMembers = ['eic', 'senior', 'editor', 'board'].reduce((a, r) => a.concat(journalStaff_(s.journal, r)), []).filter((x, i, a) => a.findIndex(y => y.id === x.id) === i).map(x => ({ id: x.id, name: nameOf_(x), email: x.email, reviewDays: Number(x.reviewDays) || 21, reviewMax: Number(x.reviewMax) || 2, paused: x.reviewPauseUntil && String(x.reviewPauseUntil).slice(0, 10) >= today_() ? String(x.reviewPauseUntil).slice(0, 10) : '' }));
    v.canDecide = role === 'admin' || role === 'eic';
    try { v.ethics = ethicsSummaryFor_(s.id); } catch (e) { }
  }
  return { ok: true, sub: v };
}
function decidedVersion_(acts, version) { return acts.some(a => a.action === 'decision' && String(a.detail).indexOf('[v' + version + ']') === 0); }
function tryJson_(s) { if (typeof s !== 'string') return s; try { return JSON.parse(s); } catch (e) { return s; } }

function file_get(p, u) {
  const f = find_('Files', 'id', p.fileId); need_(f, 'File not found.');
  const s = sub_(f.subId), role = roleFor_(s, u); need_(role, 'Not allowed.');
  const blob = DriveApp.getFileById(p.pdf ? toPdf_(f) : f.driveId).getBlob();
  return { ok: true, name: p.pdf ? f.name.replace(/\.\w+$/, '.pdf') : f.name, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

// ------------------------------------------------------------ dashboard
function dash(p, u) {
  const subs = all_('Submissions').filter(s => s.status !== 'draft' || s.submitterId === u.id);
  const out = { ok: true, user: publicUser_(u), author: subs.filter(s => s.submitterId === u.id && s.status !== 'withdrawn').map(s => listItem_(s, 'author')) };
  out.reviews = where_('Reviews', r => r.reviewerId === u.id && r.status !== 'cancelled').map(r => { const s = subs.find(x => x.id === r.subId) || {}; return { id: r.id, token: r.token, subId: r.subId, title: s.title, journal: s.journal, status: r.status, due: r.due, invitedAt: r.invitedAt, submittedAt: r.submittedAt }; });
  const js = all_('Journals').map(j => j.slug);
  const eicJ = js.filter(j => isSenior_(u, j)), boardJ = js.filter(j => isBoard_(u, j));
  if (boardJ.length) out.editor = subs.filter(s => s.editorId === u.id && ['under_review', 'reviews_complete', 'with_editor', 'revision'].indexOf(s.status) >= 0).map(s => listItem_(s, 'editor'));
  if (eicJ.length) out.eic = subs.filter(s => eicJ.indexOf(s.journal) >= 0 && ['draft', 'withdrawn'].indexOf(s.status) < 0).map(s => listItem_(s, 'editor'));
  if (isOffice_(u)) {
    out.office = subs.filter(s => s.status === 'submitted').map(s => listItem_(s, 'editor'));
    out.production = subs.filter(s => ['accepted', 'production', 'proof', 'proof_approved'].indexOf(s.status) >= 0 || (s.status === 'published' && !(s.flags || {}).doiRegistered)).map(s => listItem_(s, 'editor'));
  }
  out.journals = js.map(journalRow_).map(j => ({ slug: j.slug, code: j.code, name: j.name, accent: j.accent }));
  out.pendingAgreements = where_('Appointments', a => a.userId === u.id && a.status === 'pending').map(a => ({ token: a.token, journal: a.journal, role: roleLabel_(a) }));
  out.newMessages = msg_count_(u);
  try {
    const er = ethicsRoleOf_(u); out.user.ethics = er ? er.role : '';
    if (er && (er.member || er.office)) out.ethicsOpen = all_('EthicsCases').filter(c => ['open', 'awaiting_author'].indexOf(c.status) >= 0 && (er.office || !ecConflicted_(c, u.id))).length;
    const leads = js.filter(j => isLead_(u, j) && !isAdmin_(u));
    if (leads.length) out.jsamNotices = all_('JsamCases').filter(c => c.kind === 'monitoring' && c.status === 'open' && leads.indexOf(c.journal) >= 0 && where_('JsamLog', l => l.caseId === c.id && l.letterFileId).length).length;
  } catch (e) { console.error(e); }
  try { const ft = where_('FellowTasks', t => t.fellowId === u.id && t.status === 'assigned').length; if (ft || (u.roles.fellow || []).length) out.fellowTasks = ft; } catch (e) { }
  return out;
}

// ------------------------------------------------------------ editorial office & editors
function ed_techCheck(p, u) {
  const s = sub_(p.id); need_(isOffice_(u), 'Editorial office only.'); need_(s.status === 'submitted', 'Not awaiting technical check.');
  const j = journalRow_(s.journal);
  if (p.pass) {
    update_('Submissions', 'id', s.id, { status: 'with_editor', updated: now_() });
    log_(s.id, u.id, 'tech_passed', p.note || 'Passed technical check', true);
    mailTemplate_('to_editor', eicEmails_(s.journal), { id: s.id, code: j.code, title: s.title, link: link_(s.id) }, { journal: s.journal });
  } else {
    need_(p.note, 'Tell the author what to correct.');
    update_('Submissions', 'id', s.id, { status: 'returned', updated: now_() });
    log_(s.id, u.id, 'returned', p.note, true);
    mailTemplate_('returned', authorEmails_(s), { name: (submitter_(s) || {}).given, id: s.id, note: p.note, journal: j.name, link: link_(s.id) }, { journal: s.journal });
  }
  return { ok: true };
}

function ed_assign(p, u) {
  const s = sub_(p.id); need_(isSenior_(u, s.journal), 'Only the Editor-in-Chief or a Senior Editor can assign handling editors.');
  const ed = find_('Users', 'id', p.editorId); if (ed) ed.roles = effectiveRoles_(ed); need_(ed && isBoard_(ed, s.journal), 'Choose a member of this journal\'s editorial board.');
  update_('Submissions', 'id', s.id, { editorId: ed.id, status: s.status === 'with_editor' ? 'under_review' : s.status, updated: now_() });
  log_(s.id, u.id, 'editor_assigned', nameOf_(ed));
  const j = journalRow_(s.journal);
  if (ed.id !== u.id) mailTemplate_('editor_assigned', ed.email, { name: ed.given, id: s.id, code: j.code, title: s.title, link: link_(s.id) }, { journal: s.journal });
  return { ok: true };
}

function ed_inviteReviewer(p, u) {
  const s = sub_(p.id), role = roleFor_(s, u);
  need_(['admin', 'eic', 'senior', 'editor'].indexOf(role) >= 0, 'Only the handling editor, a Senior Editor or the Editor-in-Chief can invite reviewers.');
  need_(['with_editor', 'under_review', 'reviews_complete'].indexOf(s.status) >= 0, 'Reviewers can only be invited while the manuscript is with the editor.');
  const email = normEmail_(p.email); need_(/@/.test(email), 'Enter the reviewer\'s email.');
  // Conflict guard: reviewer cannot be an author.
  need_(!(s.authors || []).some(a => normEmail_(a.email) === email) && (submitter_(s) || {}).email !== email, 'This person is an author of the manuscript.');
  return withLock_(() => {
    let r = find_('Users', 'email', email);
    if (!r) {
      need_(p.given && p.family, 'Enter the reviewer\'s name.');
      r = insert_('Users', { id: uid_('U'), email: email, given: p.given, family: p.family, affiliation: p.affiliation || '', passHash: '', salt: token_().slice(0, 16), verified: true, reviewer: true, roles: {}, status: 'invited', created: now_() });
    }
    need_(!where_('Reviews', x => x.subId === s.id && x.reviewerId === r.id && String(x.version) === String(s.version) && x.status !== 'cancelled').length, 'This reviewer is already invited for this version.');
    // The reviewer's own limits (pause, maximum at a time). "Invite anyway" sets them aside: the reason is recorded and shown to JSAM.
    const limits = () => {
      need_(!(r.reviewPauseUntil && String(r.reviewPauseUntil).slice(0, 10) >= today_()), nameOf_(r) + ' is not taking reviews until ' + String(r.reviewPauseUntil).slice(0, 10) + (r.reviewNote ? ' (' + r.reviewNote + ')' : '') + '. Invite someone else, or tick "invite anyway".');
      const busy = where_('Reviews', x => x.reviewerId === r.id && ['invited', 'accepted'].indexOf(x.status) >= 0).length;
      need_(!r.reviewMax || busy < Number(r.reviewMax), nameOf_(r) + ' has asked for at most ' + r.reviewMax + ' review(s) at a time and already has ' + busy + '. Invite someone else, or tick "invite anyway".');
    };
    if (!p.force) limits();
    else { try { limits(); } catch (e) { need_(String(p.forceReason || '').trim().length >= 10, String(e.message) + ' To invite anyway, give the reason (it is recorded).'); recordExemption_(s, u, 'Reviewer\'s own limits: ' + e.message, String(p.forceReason).trim()); } }

    const n = where_('Reviews', x => x.subId === s.id).reduce((m, x) => Math.max(m, Number(x.number) || 0), 0);
    const prev = where_('Reviews', x => x.subId === s.id && x.reviewerId === r.id)[0];
    const rv = insert_('Reviews', { id: uid_('R'), subId: s.id, version: s.version, reviewerId: r.id, number: prev ? prev.number : n + 1, status: 'invited', invitedBy: u.id, invitedAt: now_(), due: '', reminders: 0, token: token_() });
    if (s.status === 'with_editor') update_('Submissions', 'id', s.id, { status: 'under_review', editorId: s.editorId || u.id, updated: now_() });
    log_(s.id, u.id, 'reviewer_invited', nameOf_(r) + ' <' + email + '>');
    const j = journalRow_(s.journal);
    mailTemplate_('review_invite', email, { name: nameOf_(r), id: s.id, title: s.title, type: s.type, journal: j.name, abstract: abstractHtml_(s), accept: portalUrl_('review?token=' + rv.token + '&a=accept'), decline: portalUrl_('review?token=' + rv.token + '&a=decline'), days: Math.min(Math.max(Number(r.reviewDays) || CFG.REVIEW_DAYS, 7), 60) }, { journal: s.journal });
    return { ok: true };
  });
}
function ed_reviewAction(p, u) {
  const r = find_('Reviews', 'id', p.reviewId); need_(r, 'Review not found.');
  const s = sub_(r.subId), role = roleFor_(s, u); need_(['admin', 'eic', 'senior', 'editor'].indexOf(role) >= 0, 'Not allowed.');
  const rv = find_('Users', 'id', r.reviewerId), j = journalRow_(s.journal);
  if (p.op === 'cancel') { update_('Reviews', 'id', r.id, { status: 'cancelled' }); log_(s.id, u.id, 'reviewer_cancelled', nameOf_(rv)); }
  if (p.op === 'remind') {
    if (r.status === 'invited') mailTemplate_('invite_reminder', rv.email, { name: nameOf_(rv), id: s.id, title: s.title, journal: j.name, accept: portalUrl_('review?token=' + r.token + '&a=accept'), decline: portalUrl_('review?token=' + r.token + '&a=decline') }, { journal: s.journal });
    else mailTemplate_('review_reminder', rv.email, { name: nameOf_(rv), id: s.id, title: s.title, due: r.due, link: portalUrl_('review?token=' + r.token) }, { journal: s.journal });
    update_('Reviews', 'id', r.id, { reminders: (Number(r.reminders) || 0) + 1 });
  }
  if (p.op === 'extend') { update_('Reviews', 'id', r.id, { due: p.due }); log_(s.id, u.id, 'review_extended', nameOf_(rv) + ' → ' + p.due); }
  return { ok: true };
}

function ed_note(p, u) {
  const s = sub_(p.id), role = roleFor_(s, u); need_(role && role !== 'author', 'Not allowed.');
  log_(s.id, u.id, p.recommend ? 'recommendation' : 'note', (p.recommend ? 'Recommends: ' + DECISIONS[p.recommend] + '. ' : '') + (p.note || ''));
  if (p.recommend) sendMail_(eicEmails_(s.journal), '[' + s.journal.toUpperCase() + '] Recommendation for ' + s.id + ': ' + DECISIONS[p.recommend], emailShell_('', '', '<p>' + esc_(nameOf_(u)) + ' recommends <b>' + DECISIONS[p.recommend] + '</b> for ' + s.id + '.</p>' + quote_(p.note || '') + btn_(link_(s.id), 'Open manuscript')));
  return { ok: true };
}

function ed_decide(p, u) {
  const s = sub_(p.id); need_(isEic_(u, s.journal), 'Only the Editor-in-Chief can record decisions.');
  need_(DECISIONS[p.decision], 'Choose a decision.');
  need_(['with_editor', 'under_review', 'reviews_complete'].indexOf(s.status) >= 0, 'This manuscript is not awaiting a decision.');
  if (p.decision === 'accept') ethicsGate_(s, 'accepted');
  const j = journalRow_(s.journal);
  const label = DECISIONS[p.decision];
  const rv = where_('Reviews', r => r.subId === s.id && String(r.version) === String(s.version) && r.status === 'submitted');
  const patch = { decision: p.decision, decisionAt: now_(), updated: now_() };
  let action = '';
  if (p.decision === 'accept') {
    patch.status = 'accepted'; patch.acceptedAt = today_(); action = 'Upload final files';
    if (!s.zenodoId && prop_('ZENODO_TOKEN')) { try { const z = zenodoReserve_(Object.assign({}, s, { abstract: tryJson_(s.abstract) }), j); patch.zenodoId = z.id; patch.doi = z.doi; } catch (e) { log_(s.id, 'system', 'doi_error', String(e.message)); } }
  } else if (p.decision === 'minor' || p.decision === 'major') { patch.status = 'revision'; patch.version = Number(s.version) + 1; action = 'Submit your revision'; }
  else patch.status = p.decision === 'desk_reject' ? 'desk_rejected' : 'rejected';
  update_('Submissions', 'id', s.id, patch);
  log_(s.id, u.id, 'decision', '[v' + s.version + '] ' + label + (p.letter ? '\n\n' + p.letter : ''), true);
  const revHtml = p.includeReviews === false ? '' : rv.filter(r => r.toAuthor).map(r => '<p style="margin:18px 0 4px"><b>Reviewer ' + r.number + '</b></p>' + quote_(r.toAuthor)).join('');
  const sm = submitter_(s);
  mailTemplate_(p.decision === 'accept' ? 'accepted' : 'decision', authorEmails_(s), { name: sm ? sm.given : '', id: s.id, title: s.title, journal: j.name, decision: label, letter: p.letter, reviews: revHtml, editor: nameOf_(u) + ', Editor-in-Chief', action: action, link: link_(s.id), doi: patch.doi }, { journal: s.journal });
  rv.forEach(r => { const x = find_('Users', 'id', r.reviewerId); if (x) mailTemplate_('decision_reviewer', x.email, { name: x.given, id: s.id, title: s.title, decision: label, link: portalUrl_('review?token=' + r.token) }, { journal: s.journal }); });
  where_('Reviews', r => r.subId === s.id && String(r.version) === String(s.version) && ['invited', 'accepted'].indexOf(r.status) >= 0).forEach(r => update_('Reviews', 'id', r.id, { status: 'cancelled' }));
  return { ok: true };
}

// ------------------------------------------------------------ reviewer (token-based; no password needed)
function review_(token) { const r = find_('Reviews', 'token', token); need_(r && token, 'This review link is invalid.'); need_(r.status !== 'cancelled', 'This review invitation has been withdrawn. Thank you.'); return r; }
function rev_get(p) {
  const r = review_(p.token), s = sub_(r.subId), j = journalRow_(s.journal);
  const out = { id: r.id, status: r.status, number: r.number, due: r.due, version: r.version, scores: r.scores || {}, ethics: { flag: !!(r.scores || {}).ethicsFlag, reason: (r.scores || {}).ethicsReason || '' }, recommendation: r.recommendation, toAuthor: r.toAuthor, toEditor: r.toEditor, submittedAt: r.submittedAt,
    ms: { id: s.id, title: s.title, subtitle: s.subtitle, type: s.type, abstract: tryJson_(s.abstract), keywords: s.keywords || [], journal: j.name, code: j.code, accent: j.accent } };
  if (r.status === 'accepted' || r.status === 'submitted') {
    out.files = where_('Files', f => f.subId === s.id && String(f.version) === String(r.version) && String(f.active) !== 'false' && ['manuscript', 'response', 'supplementary', 'figure'].indexOf(f.kind) >= 0).map(fileView_);
    if (r.status === 'submitted' && s.decision) out.others = where_('Reviews', x => x.subId === s.id && x.id !== r.id && x.status === 'submitted' && String(x.version) === String(r.version)).map(x => ({ number: x.number, toAuthor: x.toAuthor, recommendation: x.recommendation }));
  }
  return { ok: true, review: out };
}
function rev_respond(p) {
  const r = review_(p.token); need_(r.status === 'invited', 'You have already responded to this invitation.');
  const s = sub_(r.subId), j = journalRow_(s.journal), rv = find_('Users', 'id', r.reviewerId);
  const patch = { status: p.accept ? 'accepted' : 'declined', respondedAt: now_() };
  if (p.accept) { const me = find_('Users', 'id', r.reviewerId) || {}; patch.due = addDays_(Math.min(Math.max(Number(me.reviewDays) || CFG.REVIEW_DAYS, 7), 60)); }
  update_('Reviews', 'id', r.id, patch);
  log_(s.id, r.reviewerId, p.accept ? 'review_accepted' : 'review_declined', (p.reason || '') + (p.suggest ? ' Suggested: ' + p.suggest : ''));
  const ed = s.editorId ? find_('Users', 'id', s.editorId) : null;
  mailTemplate_('reviewer_status', ed ? ed.email : eicEmails_(s.journal), { code: j.code, id: s.id, reviewer: nameOf_(rv), what: p.accept ? 'accepted' : 'declined', link: link_(s.id) }, { journal: s.journal });
  return { ok: true, due: patch.due };
}
function rev_file(p) {
  const r = review_(p.token); need_(['accepted', 'submitted'].indexOf(r.status) >= 0, 'Accept the invitation to open the manuscript.');
  const f = find_('Files', 'id', p.fileId); need_(f && f.subId === r.subId && ['manuscript', 'response', 'supplementary', 'figure'].indexOf(f.kind) >= 0, 'Not allowed.');
  const asPdf = /\.docx?$/i.test(f.name);
  const blob = DriveApp.getFileById(asPdf ? toPdf_(f) : f.driveId).getBlob();
  return { ok: true, name: f.name, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}
function rev_save(p) {
  const r = review_(p.token); need_(r.status === 'accepted', 'This review can no longer be edited.');
  const patch = { scores: p.scores || {}, recommendation: p.recommendation || '', toAuthor: p.toAuthor || '', toEditor: p.toEditor || '' };
  // The reviewer can ask for an additional go-ahead from the Ethics Committee (kept with the scores; the case opens on submit).
  if (p.ethics) patch.scores = Object.assign({}, patch.scores, { ethicsFlag: !!p.ethics.flag, ethicsReason: String(p.ethics.reason || '').slice(0, 4000) });
  if (p.submit && p.ethics && p.ethics.flag) need_(String(p.ethics.reason || '').trim().length >= 20, 'Please explain in a sentence or two why this manuscript needs the Ethics Committee.');
  if (p.submit) {
    need_(patch.recommendation, 'Choose a recommendation.');
    need_(String(patch.toAuthor).trim().length >= 100, 'Please write at least a short paragraph of comments for the authors (100+ characters).');
    patch.status = 'submitted'; patch.submittedAt = now_();
  }
  update_('Reviews', 'id', r.id, patch);
  if (p.submit && p.ethics && p.ethics.flag) { try { ethicsFromReview_(r, p.ethics); } catch (e) { console.error(e); } }
  if (p.submit) {
    const s = sub_(r.subId), j = journalRow_(s.journal), rv = find_('Users', 'id', r.reviewerId);
    log_(s.id, r.reviewerId, 'review_submitted', 'Reviewer ' + r.number + ': ' + DECISIONS[patch.recommendation]);
    const done = where_('Reviews', x => x.subId === s.id && String(x.version) === String(s.version) && x.status === 'submitted').length;
    const open = where_('Reviews', x => x.subId === s.id && String(x.version) === String(s.version) && ['invited', 'accepted'].indexOf(x.status) >= 0).length;
    if (done >= 2 && !open) update_('Submissions', 'id', s.id, { status: 'reviews_complete', updated: now_() });
    const ed = s.editorId ? find_('Users', 'id', s.editorId) : null;
    mailTemplate_('review_in', (ed ? [ed.email] : []).concat(eicEmails_(s.journal)), { code: j.code, id: s.id, count: done + ' of ' + (done + open), rec: DECISIONS[patch.recommendation], link: link_(s.id) }, { journal: s.journal });
    mailTemplate_('review_thanks', rv.email, { name: rv.given, id: s.id, title: s.title, journal: j.name }, { journal: s.journal });
    try { certDraftReview_(r, s); } catch (e) { console.error('review certificate draft', e); }
  }
  return { ok: true };
}

// ------------------------------------------------------------ daily reminders (time-driven trigger)
function dailyReminders() {
  const today = today_();
  where_('Reviews', r => ['invited', 'accepted'].indexOf(r.status) >= 0).forEach(r => {
    try {
      const s = sub_(r.subId), j = journalRow_(s.journal), rv = find_('Users', 'id', r.reviewerId);
      if (!automationOn_(s.journal, 'review_reminders')) return;
      const days = (Date.now() - new Date(r.invitedAt).getTime()) / 864e5;
      const n = Number(r.reminders) || 0;
      if (r.status === 'invited') {
        if (days > CFG.INVITE_DAYS * 2) { update_('Reviews', 'id', r.id, { status: 'expired' }); log_(s.id, 'system', 'invite_expired', nameOf_(rv)); }
        else if (days > CFG.INVITE_DAYS && n < 1) { mailTemplate_('invite_reminder', rv.email, { name: nameOf_(rv), id: s.id, title: s.title, journal: j.name, accept: portalUrl_('review?token=' + r.token + '&a=accept'), decline: portalUrl_('review?token=' + r.token + '&a=decline') }, { journal: s.journal }); update_('Reviews', 'id', r.id, { reminders: n + 1 }); }
      } else if (r.due) {
        const left = (new Date(r.due).getTime() - new Date(today).getTime()) / 864e5;
        if ((left === 3 || (left < 0 && Math.abs(left) % 4 === 0)) && n < 4) { mailTemplate_('review_reminder', rv.email, { name: nameOf_(rv), id: s.id, title: s.title, due: r.due, link: portalUrl_('review?token=' + r.token) }, { journal: s.journal }); update_('Reviews', 'id', r.id, { reminders: n + 1 }); }
      }
    } catch (e) { console.error(e); }
  });
}
function normEmail(e) { return normEmail_(e); }

// ===== 06_Production.gs =====
/** Production: send to GitHub → automatic conversion → proofs → publish → Zenodo DOI registration. */

function artPath_(s) { return 'content/articles/' + s.journal + '/' + s.id; }

/** Build the article metadata the converter needs (everything except the body). */
function articleMeta_(s) {
  const d = s.declarations || {};
  return {
    id: s.id, journal: s.journal, type: s.type, subject: s.subject || [], title: s.title, subtitle: s.subtitle || undefined,
    authors: (s.authors || []).map(a => ({ given: a.given, family: a.family, degrees: a.degrees || '', orcid: a.orcid || '', email: a.corresponding ? a.email : undefined, affiliations: a.affiliations || [], corresponding: !!a.corresponding })),
    affiliations: s.affiliations || [], abstract: tryJson_(s.abstract) || undefined, keywords: s.keywords || [],
    received: dateIst_(s.submittedAt), accepted: s.acceptedAt ? dateIst_(s.acceptedAt) : '', doi: s.doi || '', zenodo: s.zenodoId || '',
    volume: s.volume || '', issue: s.issue || '', license: d.licenseType || 'CC-BY-4.0', previewToken: s.previewToken,
    info: { contributions: d.contributions || '', conflicts: d.conflicts || 'None reported.', funding: d.funding || 'None reported.', ethics: d.ethicsStatement || '', dataSharing: d.dataSharing || '', aiUse: d.aiUse || '', acknowledgments: d.acknowledgments || '' },
  };
}

function prod_send(p, u) {
  need_(isOffice_(u), 'Production is handled by the editorial office.');
  const s = sub_(p.id); need_(['accepted', 'production', 'proof'].indexOf(s.status) >= 0, 'Only accepted manuscripts can go to production.');
  ethicsGate_(s, 'sent to production');
  const files = where_('Files', f => f.subId === s.id && String(f.active) !== 'false');
  const ms = files.filter(f => f.kind === 'final').pop() || files.filter(f => f.kind === 'manuscript').pop();
  need_(ms && /\.docx$/i.test(ms.name), 'No final .docx manuscript found.');
  const figs = files.filter(f => f.kind === 'final_figure');
  const useFigs = figs.length ? figs : files.filter(f => f.kind === 'figure' && String(f.version) === String(s.version));
  const token = s.previewToken || token_().slice(0, 24).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  s.previewToken = token;
  const meta = Object.assign(articleMeta_(s), p.meta || {});
  const base = 'content/incoming/' + s.id + '/';
  const commit = [
    { path: base + 'meta.json', text: JSON.stringify(meta, null, 2) },
    { path: base + 'manuscript.docx', bytes: DriveApp.getFileById(ms.driveId).getBlob().getBytes() },
  ].concat(useFigs.map(f => ({ path: base + 'figures/' + f.name, bytes: DriveApp.getFileById(f.driveId).getBlob().getBytes() })));
  ghCommit_(commit, 'Production: ' + s.id + ' (' + s.title.slice(0, 60) + ')');
  update_('Submissions', 'id', s.id, { status: 'production', previewToken: token, updated: now_() });
  log_(s.id, u.id, 'sent_to_production', ms.name + ', ' + useFigs.length + ' figures', true);
  return { ok: true, message: 'Sent. The site will build the proof in about 2–4 minutes.' };
}

/** Called by the portal (and a 10-minute trigger): when the converted article exists in the repo, notify the author. */
function prod_check(p, u) {
  if (u) need_(isOffice_(u), 'Not allowed.');
  const list = p && p.id ? [sub_(p.id)] : where_('Submissions', s => s.status === 'production');
  const out = [];
  list.forEach(s => {
    if (s.status !== 'production') return;
    const a = ghRead_(artPath_(s) + '/article.json');
    if (!a) { out.push({ id: s.id, ready: false, stage: ghRead_('content/incoming/' + s.id + '/meta.json') ? 'Waiting for GitHub to convert the manuscript (check GitHub → Actions).' : 'The manuscript is not in GitHub. Click "Send to production" again.' }); return; }
    // Make sure the proof page is live before emailing.
    const live = UrlFetchApp.fetch(siteUrl_() + '/proofs/' + s.previewToken + '/', { muteHttpExceptions: true, followRedirects: true }).getResponseCode() === 200;
    if (!live) { out.push({ id: s.id, ready: false, building: true, stage: 'Converted. Waiting for the website to publish the proof page.' }); return; }
    update_('Submissions', 'id', s.id, { status: 'proof', updated: now_() });
    log_(s.id, 'system', 'proof_ready', 'Proofs sent to author', true);
    const sm = submitter_(s);
    mailTemplate_('proof', authorEmails_(s), { name: sm ? sm.given : '', id: s.id, title: s.title, link: link_(s.id) }, { journal: s.journal });
    out.push({ id: s.id, ready: true });
  });
  return { ok: true, items: out, build: u ? ghLatestRun_() : null };
}
function productionTick() { try { prod_check({}, null); } catch (e) { console.error(e); } try { doiTick_(); } catch (e) { console.error('doi', e); } try { integrityTick(); icDocTick_(); } catch (e) { console.error('integrity', e); } try { integrityIndexTick(); } catch (e) { console.error('integrity index', e); } }

/** Read / edit the converted article directly (fix a typo, a caption, an affiliation). */
function prod_source(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id);
  return { ok: true, article: ghRead_(artPath_(s) + '/article.json'), body: ghRead_(artPath_(s) + '/body.html') };
}
function prod_saveSource(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id);
  JSON.parse(p.article); // validate
  ghCommit_([{ path: artPath_(s) + '/article.json', text: p.article }, { path: artPath_(s) + '/body.html', text: p.body }], 'Edit: ' + s.id);
  log_(s.id, u.id, 'source_edited', p.note || 'Article source edited');
  return { ok: true };
}

function prod_publish(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id);
  // Our own rules. An admin may go ahead against one only with a written reason, recorded and shown to JSAM (31_Integrity.gs).
  policyCheck_(u, p, s, 'JSAM standing', () => jsamGate_(s.journal, 'publish'));
  policyCheck_(u, p, s, 'Ethics Committee clearance', () => ethicsGate_(s, 'published'));
  if ((journalRow_(s.journal) || {}).partner) policyCheck_(u, p, s, 'ISSN India requirements for hosted journals', () => { const rd = hostReadiness_(s.journal); need_(rd.ready, 'This hosted journal does not yet meet the ISSN India requirements. Still needed: ' + rd.items.filter(x => x.required && !x.ok).map(x => x.label).join('; ') + '.'); });
  policyCheck_(u, p, s, 'Author approval of the proofs', () => need_(['proof', 'proof_approved'].indexOf(s.status) >= 0, 'Publish after the proofs have been sent to the author.'));
  const raw = ghRead_(artPath_(s) + '/article.json'); need_(raw, 'Converted article not found in the repository.');
  const a = JSON.parse(raw);
  a.status = 'published';
  a.published = dateIst_(p.published) || today_();
  // Every published article carries its received and accepted dates (shown on the page and at the top of the PDF).
  a.received = dateIst_(a.received) || dateIst_(s.submittedAt) || dateIst_(s.created) || a.published;
  a.accepted = dateIst_(a.accepted) || acceptedDate_(s);
  if (a.accepted > a.published) a.accepted = a.published;
  if (a.received > a.accepted) a.received = a.accepted;
  a.volume = String(p.volume || ''); a.issue = String(p.issue || '');
  if (p.elocator) a.elocator = p.elocator;
  if (p.featured !== undefined) a.featured = !!p.featured;
  a.doi = s.doi || a.doi || ''; a.zenodo = s.zenodoId || a.zenodo || '';
  delete a.previewToken;
  ghCommit_([{ path: artPath_(s) + '/article.json', text: JSON.stringify(a, null, 2) }], 'Publish: ' + s.id);
  // The DOI is registered on Zenodo automatically once the article is live (doiTick_, every 10 minutes).
  const fl = Object.assign({}, (find_('Submissions', 'id', s.id) || s).flags || {}); if (!fl.doiRegistered) Object.assign(fl, { doiPending: true, doiTries: 0, doiError: '', doiNext: new Date(Date.now() + 5 * 60e3).toISOString() });
  update_('Submissions', 'id', s.id, { status: 'published', published: a.published, volume: a.volume, issue: a.issue, updated: now_(), flags: fl });
  log_(s.id, u.id, 'published', 'Published ' + a.published + (a.volume ? ' in Vol ' + a.volume + '(' + a.issue + ')' : ' (New Online)'), true);
  const sm = submitter_(s), j = journalRow_(s.journal);
  // Certificates of Publication (AES 2.6): issued and emailed automatically once the DOI is registered on Zenodo
  // (doiRegister_), or now if Zenodo is not connected. The office can still preview, resend or revoke them.
  try { if (prop_('ZENODO_TOKEN')) certDraftsForArticle_(s.journal, s.id); else certAutoIssue_(s); } catch (e) { console.error('certificates', e); }
  mailTemplate_('published', authorEmails_(s), { name: sm ? sm.given : '', title: s.title, journal: j.name, doi: s.doi, url: articleUrl_(s), certSoon: true }, { journal: s.journal });
  try { onArticlePublished_(s); } catch (e) { console.error(e); }
  try { confOnPublished_(s); } catch (e) { console.error(e); }
  return { ok: true, message: prop_('ZENODO_TOKEN') ? 'Published. The article will be live in about 2–4 minutes, and AES registers the DOI on Zenodo automatically within about 15 minutes.' : 'Published. The article will be live in about 2–4 minutes. Zenodo is not connected, so no DOI is registered.' };
}

function prod_registerDoi(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id); need_(s.status === 'published', 'Publish the article first.');
  const r = doiRegister_(s, u.id);
  if (!r.ok) throw new Error('Zenodo did not publish the DOI: ' + r.error);
  return { ok: true, doi: r.doi, url: r.url };
}
/** Register one article's DOI on Zenodo and record the outcome on the submission (flags.doi*).
 *  Used by the "Register DOI" button and by the automatic retry (doiTick_). Never throws. */
function doiRegister_(s, actor) {
  const f = Object.assign({}, s.flags || {});
  try {
    if (!s.zenodoId) {
      // No DOI was reserved at acceptance (e.g. Zenodo was not connected then): reserve one now.
      const z = zenodoReserve_(Object.assign({}, s, { abstract: tryJson_(s.abstract) }), journalRow_(s.journal));
      update_('Submissions', 'id', s.id, { zenodoId: z.id, doi: z.doi }); s = Object.assign({}, s, { zenodoId: z.id, doi: z.doi });
      log_(s.id, actor, 'doi_reserved', z.doi);
    }
    const r = zenodoRegister_(Object.assign({}, s, { abstract: tryJson_(s.abstract) }), journalRow_(s.journal));
    Object.assign(f, { doiRegistered: true, zenodoUrl: r.url, doiPending: false, doiError: '', doiNext: '', doiAt: now_() });
    update_('Submissions', 'id', s.id, { doi: r.doi || s.doi, flags: f });
    try { certAutoIssue_(s); } catch (e) { console.error('certificates', e); }
    log_(s.id, actor, 'doi_registered', (r.doi || s.doi) + ' ' + r.url + (r.community && r.community !== 'included' ? ' (community: ' + r.community + ')' : ''));
    // Make sure the website shows the registered DOI.
    try { const raw = ghRead_(artPath_(s) + '/article.json'); if (raw) { const a = JSON.parse(raw); if (a.doi !== (r.doi || s.doi) || String(a.zenodo || '') !== String(s.zenodoId)) { a.doi = r.doi || s.doi; a.zenodo = s.zenodoId; ghCommit_([{ path: artPath_(s) + '/article.json', text: JSON.stringify(a, null, 2) }], 'DOI registered: ' + s.id); } } } catch (e) { console.error(e); }
    return { ok: true, doi: r.doi || s.doi, url: r.url };
  } catch (e) {
    const msg = String(e.message || e).slice(0, 400), n = (Number(f.doiTries) || 0) + 1;
    // Back off: 10 min, 20, 40, 80 … up to 6 hours between tries; stop after 12 failed tries (about 2 days).
    Object.assign(f, { doiPending: n < 12, doiTries: n, doiError: msg, doiNext: new Date(Date.now() + Math.min(6 * 3600e3, 600e3 * Math.pow(2, n - 1))).toISOString() });
    update_('Submissions', 'id', s.id, { flags: f });
    log_(s.id, actor, 'doi_error', msg);
    if (n === 3 || n === 12) { try { doiAlert_(s, msg, n); } catch (x) { } }
    if (n === 12) { try { certAutoIssue_(s); } catch (x) { } } // the authors are not kept waiting for ever: certificates go out with the reserved DOI
    return { ok: false, error: msg };
  }
}
/** Runs with the production watcher (every 10 minutes): registers DOIs for published articles that are still drafts on Zenodo. */
function doiTick_() {
  if (!prop_('ZENODO_TOKEN')) return;
  const t = Date.now();
  where_('Submissions', s => s.status === 'published' && !(s.flags || {}).doiRegistered && (s.flags || {}).doiPending !== false && (s.zenodoId || (s.flags || {}).doiPending))
    .filter(s => !(s.flags || {}).doiNext || new Date(s.flags.doiNext).getTime() <= t)
    .slice(0, 3) // a few per run keeps each run well inside Apps Script's time limit
    .forEach(s => doiRegister_(s, 'system'));
}
function doiAlert_(s, msg, n) {
  const to = prop_('ADMIN_EMAILS', '').split(',').map(normEmail_).filter(Boolean).concat(networkStaffEmails_(['controller'])).filter((e, i, a) => a.indexOf(e) === i);
  if (!to.length) return;
  sendMail_(to, 'DOI not registered yet: ' + s.id, '<p>AES has tried ' + n + ' times to publish the DOI for <b>' + s.id + '</b> (' + String(s.title || '').replace(/</g, '&lt;') + ') on Zenodo.</p><p><b>Zenodo said:</b> ' + msg.replace(/</g, '&lt;') + '</p>' +
    (n >= 12 ? '<p>Automatic retries have stopped. Fix the cause, then press <b>Register DOI on Zenodo</b> on the manuscript page.</p>' : '<p>AES keeps trying automatically. You can also press <b>Register DOI on Zenodo</b> on the manuscript page.</p>') +
    '<p><a href="' + portalUrl_('ms/' + s.id) + '">Open the manuscript</a></p>');
}
function prod_reserveDoi(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const s = sub_(p.id); need_(!s.zenodoId, 'A DOI is already reserved: ' + s.doi);
  const z = zenodoReserve_(Object.assign({}, s, { abstract: tryJson_(s.abstract) }), journalRow_(s.journal));
  update_('Submissions', 'id', s.id, { zenodoId: z.id, doi: z.doi });
  log_(s.id, u.id, 'doi_reserved', z.doi);
  return { ok: true, doi: z.doi };
}

// ===== 07_Admin.gs =====
/** Administration: journals, editorial boards, roles, issues, subscribers, diagnostics. */

function adm_overview(p, u) {
  need_(isOffice_(u));
  const subs = all_('Submissions').filter(s => s.status !== 'draft');
  const by = {}; subs.forEach(s => { by[s.status] = (by[s.status] || 0) + 1; });
  return { ok: true, counts: by, total: subs.length, users: all_('Users').length, reviewers: all_('Users').filter(x => String(x.reviewer) === 'true').length,
    subscribers: where_('Contacts', x => x.status === 'subscribed').length, build: safe_(ghLatestRun_), mail: all_('EmailLog').slice(-15).reverse(),
    config: { github: !!prop_('GITHUB_TOKEN'), repo: prop_('GITHUB_REPO'), zepto: !!prop_('ZEPTO_TOKEN'), zenodo: !!prop_('ZENODO_TOKEN'), sandbox: prop_('ZENODO_SANDBOX', 'true'), site: siteUrl_() } };
}
function tint_(hex) { const n = parseInt(String(hex).replace('#', ''), 16), m = (c) => Math.round(c + (255 - c) * 0.94); return '#' + [m(n >> 16 & 255), m(n >> 8 & 255), m(n & 255)].map(x => ('0' + x.toString(16)).slice(-2)).join(''); }
function safe_(fn) { try { return fn(); } catch (e) { return { error: String(e.message) }; } }

function adm_allSubs(p, u) {
  need_(isOffice_(u));
  return { ok: true, items: all_('Submissions').filter(s => s.status !== 'draft' && (!p.journal || s.journal === p.journal)).map(s => listItem_(s, 'editor')).sort((a, b) => String(b.updated).localeCompare(String(a.updated))) };
}

function adm_users(p, u) {
  need_(isAdmin_(u));
  const q = String(p.q || '').toLowerCase();
  return { ok: true, items: all_('Users').filter(x => !q || (x.email + ' ' + x.given + ' ' + x.family + ' ' + x.affiliation).toLowerCase().indexOf(q) >= 0).slice(0, 200).map(x => Object.assign(publicUser_(x), { status: x.status, created: x.created, lastLogin: x.lastLogin })) };
}
/** Admin flag and account status only. Editorial roles are given through appointments (Editorial team). */
function adm_setRoles(p, u) {
  need_(isAdmin_(u));
  const x = find_('Users', 'id', p.userId); need_(x, 'User not found.');
  const admin = x.id === u.id ? true : !!(p.roles && p.roles.admin);
  update_('Users', 'id', x.id, { roles: { admin: admin }, status: p.status || x.status });
  return { ok: true };
}

function adm_journals(p, u) {
  const mine = all_('Journals').filter(r => isGrowth_(u) || (isLead_(u, r.slug) && (r.json || {}).partner));
  need_(isGrowth_(u) || mine.length, 'Not allowed.');
  return { ok: true, items: mine.map(r => Object.assign(journalRow_(r.slug), { issues: where_('Issues', i => i.journal === r.slug) })), admitted: isAdmin_(u) ? jsamAdmittedFree_() : [] };
}
/** Save a journal (new or existing): updates the sheet AND commits journal.json so the website updates. */
function adm_saveJournal(p, u) {
  const j = p.journal;
  const existing = find_('Journals', 'slug', j.slug || '');
  need_(!isStrategist_(u) || isOffice_(u), 'The Strategist does not change journal settings.');
  if (!existing) { need_(isAdmin_(u), 'Only an ACRI Journals admin can add a new journal.'); jsamAdmissionCheck_(p, j, u); }
  const lead = !isOffice_(u);
  if (lead) {
    need_(existing && (existing.json || {}).partner && isLead_(u, j.slug), 'Only an ACRI Journals admin can change this journal.');
    // A hosted journal's own team cannot change what ACRI controls.
    const pj = existing.json || {};
    Object.assign(j, { partner: true, active: pj.active !== false, order: pj.order, serialStart: pj.serialStart, partnerStatus: pj.partnerStatus, boardExtra: pj.boardExtra || [], officeEmail: pj.officeEmail, editorEmail: pj.editorEmail, noReplyEmail: pj.noReplyEmail });
  }
  if (j.partner) {
    need_(/^[A-Z][A-Z0-9]{1,11}$/.test(String(j.code || '').toUpperCase()), 'The acronym (code) must be 2–12 capital letters or numbers, e.g. "JSRS".');
    const clash = all_('Journals').find(r => r.slug !== j.slug && String(r.code).toUpperCase() === String(j.code).toUpperCase());
    need_(!clash, 'Another journal already uses the acronym ' + String(j.code).toUpperCase() + '. Choose a different one.');
    need_(j.publisher && String(j.publisher.name || '').trim(), 'Enter the publishing institution (school or university).');
  }
  need_(/^[a-z0-9-]{2,20}$/.test(j.slug || ''), 'Slug must be 2–20 lowercase letters/numbers, e.g. "ijelf".');
  need_(j.code && j.name, 'Code and name are required.');
  const prev = (find_('Journals', 'slug', j.slug) || {}).json || {};
  const json = Object.assign({}, prev, {
    slug: j.slug, code: j.code.toUpperCase(), abbrev: j.abbrev || j.code, name: j.name, short: j.code.toUpperCase(), issn: j.issnOnline || j.issn || prev.issn || '', eissn: j.issnOnline || j.eissn || j.issn || prev.eissn || '',
    accent: j.accent || '#0B2545', accentTint: j.accentTint || tint_(j.accent || '#0B2545'), school: j.school || '', since: Number(j.since) || prev.since || new Date().getFullYear(), frequency: j.frequency || '',
    scope: j.scope || '', subjects: j.subjects || [], articleTypes: j.articleTypes || ['Original Research', 'Review Article', 'Research Letter', 'Case Study', 'Perspective', 'Editorial'],
    legacyUrl: j.legacyUrl || '', noReplyEmail: j.noReplyEmail || (j.slug + '-no-reply@' + mailDomain_()), editorEmail: j.editorEmail || editorsEmail_(), officeEmail: j.officeEmail || controllerEmail_(),
    boardExtra: j.boardExtra || prev.boardExtra || [], active: j.active !== false,
    scopeType: j.scopeType || prev.scopeType || 'international', startYear: Number(j.startYear) || prev.startYear || new Date().getFullYear(),
    languages: j.languages || prev.languages || ['English'], formats: j.formats || prev.formats || ['Online'], subjectArea: j.subjectArea || prev.subjectArea || '',
    issnOnline: j.issnOnline !== undefined ? j.issnOnline : (prev.issnOnline || ''), issnPrint: j.issnPrint !== undefined ? j.issnPrint : (prev.issnPrint || ''),
    issnStatus: Object.assign({ online: (j.issnOnline || prev.issnOnline) ? 'assigned' : 'not_applied', print: 'not_applicable' }, prev.issnStatus || {}, j.issnOnline && !prev.issnOnline ? { online: 'assigned' } : {}),
    logoColor: j.accent || prev.logoColor, order: Number(j.order) || prev.order || 99, serialStart: j.serialStart || prev.serialStart || {},
    partner: !!(j.partner !== undefined ? j.partner : prev.partner), schoolJournal: !!(j.schoolJournal !== undefined ? j.schoolJournal : prev.schoolJournal),
    publisher: j.publisher ? { name: String(j.publisher.name || '').trim(), address: String(j.publisher.address || '').trim(), website: String(j.publisher.website || '').trim(), email: normEmail_(j.publisher.email || ''), phone: String(j.publisher.phone || '').trim(), type: j.publisher.type || '' } : (prev.publisher || null),
    partnerStatus: j.partnerStatus || prev.partnerStatus || (j.partner ? 'setup' : ''),
  });
  json.editorialEmail = json.officeEmail;
  json.board = boardFor_(json.slug, json.boardExtra);
  const row = { slug: json.slug, code: json.code, name: json.name, fromEmail: '', fromName: j.fromName || (json.code + ' Editorial Office'), eicEmail: j.eicEmail || '', active: json.active, json: json, updated: now_() };
  if (find_('Journals', 'slug', json.slug)) update_('Journals', 'slug', json.slug, row); else insert_('Journals', row);
  if (!automationsFor_(json.slug).length) seedAutomations_(json.slug);
  CacheService.getScriptCache().remove('J:' + json.slug);
  if (p.publish === false) return { ok: true, message: 'Saved in the sheet only.' };
  need_(prop_('GITHUB_TOKEN') && prop_('GITHUB_REPO'), 'Saved in the sheet, but NOT on the website: GITHUB_TOKEN / GITHUB_REPO are not set in Script properties, so the site cannot be updated.');
  ghCommit_([{ path: 'content/journals/' + json.slug + '/journal.json', text: JSON.stringify(json, null, 2) }], 'Journal settings: ' + json.code);
  return { ok: true, message: 'Saved and sent to GitHub. The website rebuilds in 2–4 minutes (check GitHub → Actions).' };
}

function adm_saveIssue(p, u) {
  const i = p.issue;
  need_(isOffice_(u) || (i && isLead_(u, i.journal) && (journalRow_(i.journal) || {}).partner), 'Not allowed.'); need_(i.journal && i.volume && i.issue, 'Journal, volume and issue are required.');
  const ex = where_('Issues', x => x.journal === i.journal && String(x.volume) === String(i.volume) && String(x.issue) === String(i.issue))[0];
  const newlyPublished = i.status === 'published' && (!ex || ex.status !== 'published');
  const sh = sh_('Issues');
  if (ex) { sh.getRange(ex._row, 1, 1, SCHEMA.Issues.length).setValues([SCHEMA.Issues.map(k => encode_(k, i[k]))]); dbDirty_('Issues'); } else insert_('Issues', i);
  const list = where_('Issues', x => x.journal === i.journal).map(x => ({ volume: Number(x.volume), issue: Number(x.issue), year: x.year, label: x.label, title: x.title, pdf: x.pdf, published: x.status === 'published' }));
  ghCommit_([{ path: 'content/journals/' + i.journal + '/issues.json', text: JSON.stringify(list, null, 2) }], 'Issues: ' + i.journal + ' ' + i.volume + '(' + i.issue + ')');
  if (newlyPublished && !i.silent) try { onIssuePublished_(i.journal, i.volume, i.issue, i.label); } catch (e) { console.error(e); }
  if (newlyPublished) try { onIssueForIssn_(i.journal, i.volume, i.issue); } catch (e) { console.error(e); }
  return { ok: true };
}

function adm_testEmail(p, u) {
  need_(isOffice_(u));
  mailTemplate_('role_granted', u.email, { name: u.given, role: 'Test recipient', journal: p.journal ? journalRow_(p.journal).name : 'ACRI Journals', link: portalUrl_('') }, p.journal ? { journal: p.journal } : {});
  const last = all_('EmailLog').pop();
  return { ok: true, result: last };
}

/** Rebuild the website without content changes (e.g. after a CSS change). */
function adm_rebuild(p, u) {
  need_(isOffice_(u));
  ghCommit_([{ path: 'content/.rebuild', text: now_() }], 'Rebuild site');
  return { ok: true };
}


// ===== 08_Api.gs =====
/** HTTP entry points. The portal sends POST with Content-Type text/plain (no CORS preflight). */

const PUBLIC = {
  'public.journals': public_journals, 'public.subscribe': public_subscribe,
  'auth.register': auth_register, 'auth.verify': auth_verify, 'auth.login': auth_login, 'auth.forgot': auth_forgot, 'auth.reset': auth_reset,
  // Reviewer actions are authorised by the secret token in their invitation link.
  'rev.get': rev_get, 'rev.respond': rev_respond, 'rev.file': rev_file, 'rev.save': rev_save,
  // Editors sign their agreement from the emailed link; email preference centre; partner applications.
  'agreement.get': agreement_get, 'agreement.sign': agreement_sign, 'agreement.decline': agreement_decline,
  'public.emailPrefs': public_emailPrefs, 'public.partnerApply': public_partnerApply, 'public.hostApply': public_hostApply, 'public.contact': public_contact,
  // Anyone can check that a letter, certificate or committee decision with an ACRIJ reference number is genuine.
  'public.verify': public_verify,
  // Conferences: live status, registration without an account, the registrant's own link (cancel, feedback). Site search terms.
  'conf.info': conf_info, 'conf.register': conf_register, 'conf.reg': conf_reg, 'conf.cancel': conf_cancel, 'conf.feedback': conf_feedback, 'public.searchLog': public_searchLog, 'public.joinApply': public_joinApply, 'public.experience': public_experience, 'public.joinInfo': public_joinInfo,
};
const PRIVATE = {
  'auth.logout': (p, u) => auth_logout(p), 'auth.me': auth_me, 'auth.profile': auth_profile,
  'dash': dash,
  'sub.save': sub_save, 'sub.upload': sub_upload, 'sub.removeFile': sub_removeFile, 'sub.submit': sub_submit, 'sub.withdraw': sub_withdraw,
  'sub.final': sub_finalSubmit, 'sub.proof': sub_proofRespond, 'sub.list': sub_list, 'sub.get': sub_get, 'file.get': file_get,
  'ed.tech': ed_techCheck, 'ed.assign': ed_assign, 'ed.invite': ed_inviteReviewer, 'ed.review': ed_reviewAction, 'ed.note': ed_note, 'ed.decide': ed_decide,
  'prod.send': prod_send, 'prod.check': prod_check, 'prod.source': prod_source, 'prod.saveSource': prod_saveSource, 'prod.publish': prod_publish,
  'prod.doi': prod_registerDoi, 'prod.reserve': prod_reserveDoi,
  'adm.overview': adm_overview, 'adm.subs': adm_allSubs, 'host.list': host_list, 'host.decide': host_decide, 'host.create': host_create, 'host.status': host_status, 'adm.importSub': adm_importSub, 'adm.users': adm_users, 'adm.roles': adm_setRoles, 'adm.journals': adm_journals,
  'adm.saveJournal': adm_saveJournal, 'adm.saveIssue': adm_saveIssue, 'adm.testEmail': adm_testEmail, 'adm.rebuild': adm_rebuild,
  'team.list': team_list, 'team.appoint': team_appoint, 'team.resend': team_resend, 'team.update': team_update, 'team.end': team_end, 'team.renew': team_renew, 'team.file': team_file, 'team.letter': team_letter,
  'mail.lists': mail_lists, 'mail.contacts': mail_contacts, 'mail.import': mail_import, 'mail.setContact': mail_setContact,
  'mail.campaigns': mail_campaigns, 'mail.save': mail_saveCampaign, 'mail.preview': mail_preview, 'mail.test': mail_test, 'mail.audience': mail_audience,
  'mail.send': mail_send, 'mail.stop': mail_stop, 'mail.duplicate': mail_duplicate, 'mail.automations': mail_automations, 'mail.saveAutomation': mail_saveAutomation,
  'msg.list': msg_list, 'msg.update': msg_update, 'err.list': err_list, 'set.get': set_get, 'set.save': set_save, 'set.test': set_test,
  'sig.list': sig_list, 'sig.save': sig_save, 'letter.preview': letter_preview, 'letter.create': letter_create, 'letter.list': letter_list, 'letter.file': letter_file,
  'team.import': team_import, 'rec.submit': rec_submit, 'rec.list': rec_list, 'rec.update': rec_update, 'me.signature': me_signature, 'me.tools': me_tools, 'me.photo': me_photo,
  'cert.get': cert_get, 'cert.reset': cert_reset, 'mail.compose': mail_compose, 'mail.sent': mail_sent,
  'partner.list': partner_list, 'partner.save': partner_save,
  'idx.readiness': idx_readiness, 'idx.tick': idx_tick, 'idx.pack': idx_issnPack, 'idx.stage': idx_issnStage, 'adm.logo': adm_logo,
  'bi.list': bi_list, 'bi.get': bi_get, 'bi.save': bi_save, 'bi.bulk': bi_bulk, 'bi.doi': bi_registerDoi,
  // Ethics Committee (portal session)
  'ec.list': ec_list, 'ec.get': ec_get, 'ec.refer': ec_refer, 'ec.apply': ec_apply, 'ec.upload': ec_upload, 'ec.file': ec_file, 'ec.respond': ec_authorRespond,
  'ec.comment': ec_comment, 'ec.request': ec_requestDocs, 'ec.decide': ec_decide, 'ec.withdraw': ec_withdraw, 'ec.letter': ec_letter, 'ec.forSub': ec_forSub,
  'com.members': com_members, 'com.setMember': com_setMember, 'growth.stats': growth_stats, 'my.docs': my_docs, 'integrity.run': integrity_run, 'integrity.file': integrity_file, 'integrity.share': integrity_share, 'integrity.backfill': integrity_backfill, 'integrity.status': integrity_status, 'integrity.index': integrity_index, 'integrity.bulk': integrity_bulk, 'integrity.archive': integrity_archive, 'integrity.archiveFile': integrity_archiveFile, 'integrity.submitDoc': integrity_submitDoc, 'integrity.myDocs': integrity_myDocs, 'integrity.docFile': integrity_docFile, 'my.resign': my_resign, 'my.resignWithdraw': my_resignWithdraw, 'team.resignation': team_resignation, 'sign.get': sign_get, 'sign.save': sign_save, 'certs.reissue': cert_reissue, 'my.licence': my_licence, 'my.appointmentFile': my_appointmentFile, 'adm.actAs': adm_actAs, 'adm.actAsEnd': adm_actAsEnd, 'adm.actAsLog': adm_actAsLog,
  'office.sig': office_sigs,
  // JSAM (JSAM session only, signed in on /jsam/), plus the journal's reply to a JSAM notice (portal session)
  'jsam.dash': jsam_dash, 'jsam.get': jsam_get, 'jsam.open': jsam_open, 'jsam.comment': jsam_comment, 'jsam.act': jsam_act, 'jsam.file': jsam_file, 'jsam.record': jsam_record, 'jsam.askAuthors': jsam_askAuthors, 'jsam.members': jsam_members, 'jsam.setMember': jsam_setMember,
  'jnotice.list': jsam_notices, 'jnotice.respond': jsam_journalRespond,
  // Certificates (drafts → preview → issue), conferences, search insights
  'certs.list': cert_list, 'certs.preview': cert_preview, 'certs.update': cert_update, 'certs.discard': cert_discard, 'certs.issue': cert_issue, 'certs.resend': cert_resend, 'certs.revoke': cert_revoke, 'certs.file': cert_file, 'certs.make': cert_make, 'certs.mine': cert_mine,
  'conf.list': conf_list, 'conf.get': conf_get, 'conf.save': conf_save, 'conf.attend': conf_attend, 'conf.regCancel': conf_regCancel, 'conf.export': conf_export, 'conf.drafts': conf_drafts,
  'conf.open': conf_open, 'conf.paperSubmit': conf_paperSubmit, 'conf.paperFile': conf_paperFile, 'conf.paperDecide': conf_paperDecide, 'conf.paperForward': conf_paperForward,
  'search.insights': search_insights,
  // Editorial Fellows: editors assign and read; the fellow works only on their own tasks
  'sef.ping': sef_ping, 'sef.create': sef_create, 'sef.file': sef_file, 'sef.part': sef_part, 'sef.complete': sef_complete, 'sef.send': sef_send, 'sef.list': sef_list, 'sef.status': sef_status, 'sef.revoke': sef_revoke, 'sef.doc': sef_doc,
  'join.list': join_list, 'join.get': join_get, 'join.cv': join_cv, 'join.update': join_update, 'join.accept': join_accept, 'join.settings': join_settings, 'join.invite': join_invite, 'join.inviteUpdate': join_inviteUpdate,
  'fellow.forSub': fellow_forSub, 'fellow.assign': fellow_assign, 'fellow.cancel': fellow_cancel, 'fellow.list': fellow_list, 'fellow.get': fellow_get, 'fellow.file': fellow_file, 'fellow.save': fellow_save, 'fellow.decline': fellow_decline,
};

function doPost(e) {
  let p = {};
  // RFC 8058 one-click unsubscribe from mail clients: POST <exec>?lu=<token>
  if (e && e.parameter && e.parameter.lu) { try { oneClickUnsub_(e.parameter.lu); } catch (x) { } return json_({ ok: true }); }
  try {
    ACT_ = null;
    p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const a = p.action;
    if (PUBLIC[a]) return json_(PUBLIC[a](p));
    if (PRIVATE[a]) {
      const u = session_(p.token);
      // A JSAM session (signed in on /jsam/) can only be used for JSAM. The portal session cannot take JSAM actions.
      if (u._scope === 'jsam' && !/^(jsam\.|auth\.(me|logout))/.test(a)) throw new Error('AUTH');
      if (u._actor) actAsGuard_(a, p, u);
      return json_(PRIVATE[a](p, u));
    }
    return json_({ ok: false, error: 'Unknown action.' });
  } catch (err) {
    const m = String(err && err.message || err);
    if (m === 'AUTH') return json_({ ok: false, auth: false, code: 'AES-AUTH-401', error: 'Your session has expired. Please sign in again.' });
    const code = aesCode_(m), ref = 'E' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyMMdd') + '-' + uid_().slice(0, 5).toUpperCase();
    console.error(code, ref, p.action, m, err && err.stack);
    // User mistakes (forms, permissions) are not logged; system faults are, so admins can trace them by reference.
    if (!/^AES-(VAL|AUTH|LINK)-/.test(code)) { try { insert_('Errors', { ref: ref, ts: now_(), code: code, action: p.action || '', message: m.slice(0, 500), user: (p.token ? 'signed-in' : 'public'), detail: String(err && err.stack || '').slice(0, 1500) }); } catch (e) { } }
    return json_({ ok: false, error: m, code: code, ref: ref });
  }
}
/** Map an error message to an AES error code (catalogue: /aes/errors/ on the website). */
function aesCode_(m) {
  const R = [
    [/Incorrect email or password/i, 'AES-AUTH-410'], [/verify your email/i, 'AES-AUTH-412'],
    [/expired on|link (has )?expired|reset link has expired/i, 'AES-LINK-410'], [/link is invalid|invalid or has|already been used|has been replaced/i, 'AES-LINK-404'],
    [/GitHub 401|GitHub 403|Bad credentials/i, 'AES-GH-401'], [/GitHub 404/i, 'AES-GH-404'], [/GitHub (409|422)/i, 'AES-GH-409'], [/GitHub \d{3}/i, 'AES-GH-500'],
    [/SEF is not set up|SEF: Invalid API key|SEF: .*(disabled|scope)/i, 'AES-SEF-401'], [/SEF( could not| sent an unexpected|: (Temporary|request refused))/i, 'AES-SEF-502'], [/^SEF: /i, 'AES-VAL-409'], [/SEF returned an unexpected|encrypted part could not be read|part number is not valid/i, 'AES-SEF-502'],
    [/Search Console: .*(cannot see|permission)/i, 'AES-GSC-403'], [/Search Console/i, 'AES-GSC-500'],
    [/already registered|already sent your feedback|already cancelled|already issued|Only drafts|Only issued|Only accepted|can no longer be changed|is archived|has already started|not open\b|not accepting papers|Registration (is|has) closed|Registration opens|is not published yet|have not been issued yet|already has this manuscript|is not an active Editorial Fellow|is an author of the manuscript|can no longer be changed|withdrawn this task|fellowship with this journal is not active|lasts at most one year|consent of a parent|already applied for this position|already been decided|not taking applications|Too many applications|Attach your CV|at least \d+ characters|Students under 18|Choose the position|invitation link is not valid|already has an open invitation|no longer open|can sign as|can send an invitation signed|has no Editor-in-Chief yet|Set up the President/i, 'AES-VAL-409'],
    [/Zenodo (401|403)/i, 'AES-ZEN-401'], [/Zenodo (400|422)/i, 'AES-ZEN-400'], [/Zenodo 404|PDF could not be found/i, 'AES-ZEN-404'], [/Zenodo/i, 'AES-ZEN-500'],
    [/not live yet|wait for the (website )?build|site build/i, 'AES-SITE-424'],
    [/ZeptoMail 401|BREVO_KEY|ZEPTO_TOKEN|unauthori[sz]ed/i, 'AES-MAIL-401'], [/ZeptoMail 4\d\d|sender|not verified/i, 'AES-MAIL-422'], [/daily (email )?(quota|limit)|Service invoked too many times for one day: email/i, 'AES-MAIL-429'],
    [/Missing sheet/i, 'AES-SHEET-404'], [/No item with the given ID|DriveApp|Access denied: Drive/i, 'AES-DRIVE-404'],
    [/too many times|timed out|Exceeded maximum execution|Lock|Service (Spreadsheets|unavailable)|try again later/i, 'AES-SRV-429'],
    [/This is for editors and editorial board members/i, 'AES-AUTH-403'],
    [/may be shared with authors|switched off in Settings/i, 'AES-VAL-409'],
    [/Not while acting as someone|acting as someone|act as someone|another admin|your own account/i, 'AES-AUTH-403'],
    [/permission|not allowed|admins only|only (an |the )?(admin|editor|editorial)|editorial office only|not your/i, 'AES-AUTH-403'],
    [/No article with the DOI|No article e\d|No journal has the code|needs JSAM admission|with the Ethics Committee|not accepting new submissions|cannot publish new articles|already has this status|case is closed|already decided|already closed|already used for|a JSAM (action|decision)|has not asked you|does not apply to this kind/i, 'AES-VAL-409'],
    [/JSAM Administrator|ACRI Journals admin can take JSAM|not part of JSAM|Sign in on the JSAM page|serve on this journal|conflict of interest|Chair or the Member Secretary|only committee members|only the (chair|editors|Editor-in-Chief|Strategist)|for members of the Ethics Committee|do not have access to this ethics|management team, the Strategist|Strategist does not/i, 'AES-AUTH-403'],
    [/can no longer|already (submitted|signed|invited|responded)|not awaiting|is not (sending|active|open)|only drafts|at this stage|cannot be (edited|withdrawn|changed)/i, 'AES-VAL-409'],
    [/^(please|enter|choose|add|write|upload|set|check|this |the |name|title|journal|slug|code|password|article id|repository|explain|describe|give|list|studies with|files must|file missing|unknown|no |.+ (is|are) (required|not valid|too large))/i, 'AES-VAL-422'],
  ];
  for (const [re, c] of R) if (re.test(m)) return c;
  return 'AES-SYS-500';
}
function err_list(p, u) { need_(isAdmin_(u), 'Admins only.'); return { ok: true, items: all_('Errors').map(x => { delete x._row; return x; }).reverse().slice(0, 100) }; }
function doGet(e) {
  if (e && e.parameter && e.parameter.lu) { oneClickUnsub_(e.parameter.lu); return HtmlService.createHtmlOutput('<p style="font-family:sans-serif">You have been unsubscribed. <a href="' + portalUrl_('email?t=' + encodeURIComponent(e.parameter.lu)) + '" target="_top">Manage email preferences</a></p>'); }
  return json_({ ok: true, service: AES.NAME + ' · ' + AES.FULL, version: AES.VERSION, time: now_() });
}
function json_(o) { o.aes = AES.VERSION; return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// ===== 09_Setup.gs =====
/** One-time setup. Run setup() from the Apps Script editor after pasting all files. */

function setup() {
  const ss = ss_();
  Object.keys(SCHEMA).forEach(name => {
    let s = ss.getSheetByName(name);
    if (!s) s = ss.insertSheet(name);
    const h = SCHEMA[name];
    const cur = s.getLastColumn() ? s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0] : [];
    h.forEach((k, i) => { if (cur[i] !== k) s.getRange(1, i + 1).setValue(k); });
    s.setFrozenRows(1);
    s.getRange(1, 1, 1, h.length).setFontWeight('bold').setBackground('#0B2545').setFontColor('#ffffff');
  });
  const def = ss.getSheetByName('Sheet1'); if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
  const P = PropertiesService.getScriptProperties();
  const defaults = { GITHUB_BRANCH: 'main', ZEPTO_HOST: 'api.zeptomail.in', ZENODO_SANDBOX: 'true', SITE_URL: 'https://acriindia.org.in', MAIL_DOMAIN: 'journals.acriindia.org', SYSTEM_FROM: 'no.reply@journals.acriindia.org', CAMPAIGN_PROVIDER: 'brevo', NEWSLETTER_FROM: 'newsletter@journals.acriindia.org', CONTROLLER_EMAIL: 'controller@journals.acriindia.org', EDITORS_EMAIL: 'editor@journals.acriindia.org', ETHICS_EMAIL: 'ethics@journals.acriindia.org', JSAM_EMAIL: 'jsam@journals.acriindia.org', COMMITTEE_EMAIL_DEFAULT: 'true', ADMIN_EMAILS: 'sfenilshah5283@gmail.com,president@acriindia.org', ZENODO_COMMUNITY: '', MAIL_PROVIDER: 'auto' };
  Object.keys(defaults).forEach(k => { if (!P.getProperty(k)) P.setProperty(k, defaults[k]); });
  rootFolder_();
  seedJournals_();
  // Triggers: daily reviewer reminders, production watcher every 10 minutes.
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyTick').timeBased().everyDays(1).atHour(9).inTimezone('Asia/Kolkata').create();
  ScriptApp.newTrigger('productionTick').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('campaignTick').timeBased().everyMinutes(5).create();
  Logger.log('Setup complete. Now: set the secret Script Properties, then Deploy → New deployment → Web app.');
}

function seedJournals_() {
  const seed = [
    { slug: 'ijbmrs', code: 'IJBMRS', name: 'International Journal of Business and Management Research Studies', fromName: 'IJBMRS Editorial Office',
      json: { abbrev: 'Int J Bus Manag Res Stud', issn: '3139-115X', eissn: '3139-115X', accent: '#164470', accentTint: '#EEF3F8', logoColor: '#164470', issnOnline: '3139-115X', issnStatus: { online: 'assigned', print: 'not_applicable' }, scopeType: 'international', startYear: 2025, languages: ['English'], formats: ['Online'], subjectArea: 'Business, Management and Accounting', school: 'ACRI School of Business Management & Commerce (SBMC)', since: 2025, frequency: 'Bi-monthly',
        subjects: ['Entrepreneurship', 'Finance', 'Marketing', 'Organisational Behaviour', 'Strategy', 'Economics', 'Operations', 'Human Resources'],
        articleTypes: ['Original Research', 'Review Article', 'Research Letter', 'Case Study', 'Perspective', 'Editorial', 'Book Review'], legacyUrl: 'https://ijbmrs.org', serialStart: { '2026': 20 } } },
    { slug: 'ijelf', code: 'IJELF', name: 'International Journal of Education and Learning Futures', fromName: 'IJELF Editorial Office',
      json: { abbrev: 'Int J Educ Learn Futures', issn: '', accent: '#005028', accentTint: '#ECF5EF', logoColor: '#005028', issnOnline: '', issnStatus: { online: 'not_applied', print: 'not_applicable' }, scopeType: 'international', startYear: 2026, languages: ['English'], formats: ['Online'], subjectArea: 'Education', school: 'ACRI School of Education & Human Development (SEHD)', since: 2026, frequency: 'Biannual',
        subjects: ['Assessment', 'Pedagogy', 'Educational Technology', 'Education Policy', 'Higher Education', 'School Leadership', 'Teacher Development', 'Learning Sciences'],
        articleTypes: ['Original Research', 'Review Article', 'Research Letter', 'Case Study', 'Perspective', 'Editorial'], legacyUrl: 'https://ijelf.acriindia.org' } },
  ];
  seed.forEach(j => {
    if (find_('Journals', 'slug', j.slug)) return;
    j.json = Object.assign({ slug: j.slug, code: j.code, name: j.name }, j.json);
    j.json.noReplyEmail = j.slug + '-no-reply@' + mailDomain_(); j.json.editorEmail = editorsEmail_(); j.json.officeEmail = controllerEmail_();
    insert_('Journals', { slug: j.slug, code: j.code, name: j.name, fromEmail: '', fromName: j.fromName, eicEmail: '', active: true, json: j.json, updated: now_() });
    seedAutomations_(j.slug);
  });
}

/** Run once to check every integration and log what is missing. */
function selfTest() {
  const r = { aes: AES.NAME + ' ' + AES.VERSION + ' (' + AES.FULL + ')' };
  r.sheet = !!ss_().getSheetByName('Submissions');
  r.drive = safe_(() => rootFolder_().getName());
  r.github = safe_(() => gh_('get', '').full_name);
  r.zenodo = safe_(() => zen_('get', '/deposit/depositions?size=1') && 'ok (' + zenodoBase_() + ')');
  r.mail = safe_(() => prop_('ZEPTO_TOKEN') && prop_('MAIL_PROVIDER', 'auto') !== 'gmail' ? 'ZeptoMail (Gmail fallback on errors)' : 'Gmail fallback via ' + Session.getEffectiveUser().getEmail() + ' · quota left today: ' + MailApp.getRemainingDailyQuota());
  r.campaigns = safe_(() => campaignProvider_() === 'brevo' ? (prop_('BREVO_KEY') ? 'Brevo key set' : 'MISSING: set BREVO_KEY') : ((prop_('ZEPTO_CAMPAIGN_TOKEN') || prop_('ZEPTO_TOKEN')) ? 'ZeptoMail' + (prop_('ZEPTO_CAMPAIGN_TOKEN') ? ' (separate campaign agent)' : ' (same agent as workflow mail)') : 'MISSING: set ZEPTO_TOKEN'));
  r.driveApi = safe_(() => typeof Drive !== 'undefined' ? 'enabled' : 'MISSING: add the Drive API advanced service (v3)');
  Logger.log(JSON.stringify(r, null, 2));
  return r;
}

/** Runs every morning: reviewer reminders, editorial term reminders/endings, scheduled automations. */
function dailyTick() {
  [dailyReminders, termsTick, automationsTick, issnTick, committeesTick, conferencesTick, searchTermsTick, joinTick, experienceTick].forEach(fn => { try { fn(); } catch (e) { console.error(fn.name, e); } });
}

/** Copy each journal's settings from the website repository (content/journals/<slug>/journal.json) into the sheet.
 *  Run once after setup(), and whenever journal.json was edited directly in GitHub. */
/** Daily: add newly confirmed board members to the Ethics Committee and JSAM. */
function committeesTick() { ['ethics', 'jsam'].forEach(c => committeeSync_(c)); ecPublish_(); }

function syncJournalsFromRepo() {
  all_('Journals').forEach(r => {
    const raw = ghRead_('content/journals/' + r.slug + '/journal.json'); if (!raw) return;
    const json = Object.assign({}, r.json || {}, JSON.parse(raw));
    update_('Journals', 'slug', r.slug, { json: json, code: json.code, name: json.name, updated: now_() });
    CacheService.getScriptCache().remove('J:' + r.slug);
    Logger.log('Synced ' + r.slug);
  });
}

/** Run from the editor: gives admin to every existing account whose email is in the ADMIN_EMAILS script property.
 *  (New accounts with those emails become admin automatically when they register.) */
function makeAdmin() {
  const admins = prop_('ADMIN_EMAILS', '').split(',').map(normEmail_).filter(String);
  if (!admins.length) throw new Error('Set the ADMIN_EMAILS script property first (comma-separated emails).');
  const done = [], missing = [];
  admins.forEach(function (e) {
    const u = find_('Users', 'email', e);
    if (!u) { missing.push(e); return; }
    const r = u.roles || {}; r.admin = true;
    update_('Users', 'id', u.id, { roles: r, status: 'active', verified: true });
    done.push(e);
  });
  Logger.log('Admin given to: ' + (done.join(', ') || 'none') + (missing.length ? '\nNo account yet (register first, or it will auto-apply on registration): ' + missing.join(', ') : ''));
}

/** Run from the editor to set (or reset) a password without email.
 *  1. Add script properties SETPW_EMAIL and SETPW_PASSWORD (8+ characters).  2. Run setPassword.
 *  Creates the account if it doesn't exist, marks it verified, and makes it admin if the email is in ADMIN_EMAILS.
 *  SETPW_PASSWORD is deleted automatically afterwards. */
function setPassword() {
  const P = PropertiesService.getScriptProperties();
  const email = normEmail_(P.getProperty('SETPW_EMAIL') || ''), pw = P.getProperty('SETPW_PASSWORD') || '';
  if (!email) throw new Error('Add the script property SETPW_EMAIL first.');
  if (pw.length < 8) throw new Error('Add the script property SETPW_PASSWORD (at least 8 characters).');
  const isAdm = prop_('ADMIN_EMAILS', '').split(',').map(normEmail_).indexOf(email) >= 0;
  const salt = token_().slice(0, 16);
  let u = find_('Users', 'email', email);
  if (u) {
    const r = u.roles || {}; if (isAdm) r.admin = true;
    update_('Users', 'id', u.id, { passHash: hashPw_(pw, salt), salt: salt, verified: true, verifyToken: '', status: 'active', roles: r });
  } else {
    const nm = email.split('@')[0];
    insert_('Users', { id: uid_('U'), email: email, given: nm, family: '', passHash: hashPw_(pw, salt), salt: salt, verified: true, verifyToken: '',
      roles: isAdm ? { admin: true } : {}, status: 'active', country: 'India', subjects: [], created: now_() });
  }
  P.deleteProperty('SETPW_PASSWORD');
  Logger.log('Password set for ' + email + (u ? '' : ' (new account created — update the name under My profile)') + (isAdm ? '. Admin: yes.' : '. Not admin (email not in ADMIN_EMAILS).'));
}

/** TEMPORARY: one-click admin. Select quickAdmin → Run. Creates (or resets) the admin account below,
 *  marks it verified and admin, and adds it to ADMIN_EMAILS. Change the password in the portal
 *  (My profile) afterwards, then delete this function. */
function quickAdmin() {
  const EMAIL = 'sfenilshah5283@gmail.com', PASSWORD = 'Fenil@312';
  const P = PropertiesService.getScriptProperties();
  if (!ss_().getSheetByName('Users')) setup();
  const list = prop_('ADMIN_EMAILS', '').split(',').map(normEmail_).filter(String);
  if (list.indexOf(EMAIL) < 0) { list.push(EMAIL); P.setProperty('ADMIN_EMAILS', list.join(',')); }
  const salt = token_().slice(0, 16), u = find_('Users', 'email', EMAIL);
  if (u) {
    const r = u.roles || {}; r.admin = true;
    update_('Users', 'id', u.id, { passHash: hashPw_(PASSWORD, salt), salt: salt, verified: true, verifyToken: '', status: 'active', roles: r });
  } else {
    insert_('Users', { id: uid_('U'), email: EMAIL, given: 'Fenil', family: 'Shah', passHash: hashPw_(PASSWORD, salt), salt: salt, verified: true, verifyToken: '',
      roles: { admin: true }, status: 'active', country: 'India', subjects: [], created: now_() });
  }
  Logger.log('Admin ready: ' + EMAIL + ' — sign in at ' + portalUrl_('login'));
}

// ===== 10_Team.gs =====
/** Editorial team: appointments (EIC / Senior Editor / Editor / Board), e-signed agreements,
 *  term reminders, automatic term ending, certificates of service, and the public board page. */

function activeAppointments_(slug) {
  const today = today_();
  return all_('Appointments').filter(a => a.journal === slug && a.status === 'active' && (!a.start || String(a.start).slice(0, 10) <= today) && (!a.end || String(a.end).slice(0, 10) >= today));
}
function roleLabel_(a) { return a.title || (ROLES[a.role] || {}).label || a.role; }
function fmtD_(iso) { return iso ? Utilities.formatDate(new Date(String(iso).slice(0, 10) + 'T12:00:00Z'), 'Asia/Kolkata', 'd MMMM yyyy') : ''; }

/** Public board list for journal.json: active, signed appointments + manual extras. */
function boardFor_(slug, extra) {
  const users = {}; all_('Users').forEach(u => users[u.id] = u);
  const list = activeAppointments_(slug).filter(a => String(a.showOnSite) !== 'false' && a.role !== 'jadmin').sort((a, b) => (ROLES[a.role].rank - ROLES[b.role].rank) || ((Number(a.order) || 99) - (Number(b.order) || 99)))
    .map(a => memberCard_(a, users[a.userId] || {}));
  return list.concat((extra || []).map(x => Object.assign({}, x, { group: 'Publisher & journal management' })));
}
/** What the website shows for one person (board or management). */
function memberCard_(a, u) {
  if (a.role === 'fellow' && String(a.minor) === 'true') return { key: a.role, role: roleLabel_(a), group: ROLES[a.role].plural, photo: '', bio: '', name: (u.given + ' ' + u.family).trim(), plainName: (u.given + ' ' + u.family).trim(), designation: a.level || '', department: '', affiliation: u.affiliation || '', address: '', email: '', profile: '', country: '', orcid: '', since: String(a.start || '').slice(0, 4), slug: '', scholar: '', linkedin: '', website: '', interests: [], message: '' };
  const mail = u.instEmail || (PERSONAL_MAIL.test(u.email || '') ? '' : u.email); const off = String(u.pageOff) === 'true';
      return { key: a.role, role: roleLabel_(a), group: ROLES[a.role].plural, photo: u.photo || '', bio: u.bio || '', name: (u.given + ' ' + u.family).trim() + (u.degrees ? ', ' + u.degrees : ''), plainName: (u.given + ' ' + u.family).trim(), designation: u.designation || '', department: u.department || '', affiliation: u.affiliation || '', address: u.instAddress || '', email: String(u.showEmail) === 'true' ? (mail || '') : '', profile: u.profileUrl || '', country: u.country || '', orcid: u.orcid || '', since: String(a.start || '').slice(0, 4), slug: off ? '' : personSlug_(u), scholar: u.scholarUrl || '', linkedin: u.linkedinUrl || '', website: u.website || '', interests: Array.isArray(u.subjects) ? u.subjects : String(u.subjects || '').split(/[;,]/).map(x => x.trim()).filter(Boolean), message: a.message || '' };
}
/** The ACRI Journals management team, in the order the admin sets. */
function mgmtFor_() {
  const users = {}; all_('Users').forEach(u => users[u.id] = u);
  return activeAppointments_(NETWORK).filter(a => String(a.showOnSite) !== 'false')
    .sort((a, b) => ((Number(a.order) || 99) - (Number(b.order) || 99)) || String(a.start).localeCompare(String(b.start)))
    .map(a => Object.assign(memberCard_(a, users[a.userId] || {}), { group: 'Management team' }));
}
function syncMgmt_() {
  const team = { updated: now_(), members: mgmtFor_() };
  if (prop_('GITHUB_TOKEN')) try { ghCommit_([{ path: 'content/management.json', text: JSON.stringify(team, null, 2) }], 'Management team update'); } catch (e) { console.error(e); }
  return team;
}
function syncBoard_(slug) {
  if (slug === NETWORK) return syncMgmt_();
  const r = find_('Journals', 'slug', slug); if (!r) return;
  const json = Object.assign({}, r.json || {}); json.board = boardFor_(slug, json.boardExtra || []);
  update_('Journals', 'slug', slug, { json: json, updated: now_() });
  CacheService.getScriptCache().remove('J:' + slug);
  if (prop_('GITHUB_TOKEN')) try { ghCommit_([{ path: 'content/journals/' + slug + '/journal.json', text: JSON.stringify(json, null, 2) }], 'Editorial board: ' + json.code); } catch (e) { console.error(e); }
}

// ------------------------------------------------------------ roles and responsibilities (agreements and letters of appointment)
/** What each role does, in plain bullet points. Printed in the agreement and in the Letter of Appointment. */
const ROLE_DUTIES = {
  eic: { summary: 'leads the journal and makes the final decision on every manuscript.', duties: [
    'Set the editorial direction, scope and standards of the journal.',
    'Screen new submissions for scope and quality, and decline unsuitable manuscripts without review where justified.',
    'Appoint a handling editor for each manuscript, and make sure every research article is reviewed by at least two independent reviewers.',
    'Make the final decision (accept, revise or reject) on every manuscript, on scholarly merit alone.',
    'Make sure manuscripts referred to the Ethics Committee are not accepted until the committee gives its go-ahead.',
    'Appoint and guide Senior Editors, Editors and Editorial Board Members, and review the board each year.',
    'Handle appeals, complaints, corrections and retractions with the editorial office, following COPE guidance.',
    'Keep review times reasonable and the publication schedule on track, and represent the journal.'] },
  senior: { summary: 'oversees peer review in a section of the journal.', duties: [
    'Screen new submissions for scope and quality.',
    'Assign handling editors and oversee peer review in your area.',
    'Invite reviewers where needed and follow up late reviews.',
    'Advise the Editor-in-Chief on decisions, appeals and journal development.',
    'Refer manuscripts with ethical concerns to the Ethics Committee.'] },
  editor: { summary: 'handles the manuscripts assigned to you through peer review.', duties: [
    'Handle the manuscripts assigned to you promptly and confidentially.',
    'Invite and manage at least two qualified, independent reviewers for each research article.',
    'Read the reports, judge their quality, and recommend a decision to the Editor-in-Chief within agreed timelines.',
    'Refer manuscripts with ethical concerns to the Ethics Committee.',
    'Declare any conflict of interest and step aside where you have one.'] },
  board: { summary: 'advises the journal and reviews for it.', duties: [
    'Advise on the journal\'s scope, standards and development.',
    'Review manuscripts when invited, within the time you have agreed, and act as handling editor when asked.',
    'Recommend reviewers, authors and topics, and promote the journal in your community.',
    'Serve as a member of the ACRI Research Ethics Committee and of JSAM while your appointment lasts.',
    'Declare any conflict of interest and step aside where you have one.'] },
  fellow: { summary: 'learns editorial work by assisting the editors, under their supervision.', duties: [
    'Work only on the manuscripts an editor assigns to you, and only in AES.',
    'Read each assigned manuscript and complete the editor\'s checklist: scope, structure, anonymity, references, figures, ethics statement and language.',
    'Write a short, neutral summary of the manuscript and notes for the editor, and suggest suitable reviewers where asked.',
    'Keep everything about manuscripts strictly confidential: do not share, copy, discuss or use them, during or after your fellowship.',
    'Never contact authors or reviewers about a manuscript; all communication goes through the editors.',
    'Tell the editor at once, and decline the task, if you know or may know the authors, or have any other conflict of interest.',
    'Understand that you do not review manuscripts in place of peer reviewers and do not take part in any decision.',
    'Follow the Code of Conduct and the policy on Editorial Fellows, and take part in the training the journal offers.'] },
  jadmin: { summary: 'runs the hosted journal\'s administration for the publishing institution.', duties: [
    'Keep the journal\'s details, editorial team and issues up to date in AES.',
    'Make sure the journal has a qualified Editor-in-Chief and an editorial board of at least five members.',
    'Make sure every research article is peer reviewed by at least two independent reviewers.',
    'Keep the publisher details accurate and apply for the journal\'s ISSN in the institution\'s name.',
    'Reply to ACRI Journals and JSAM correspondence on time.',
    'Take no part in decisions on manuscripts unless you also hold an editorial role.'] },
  mgmt: { summary: 'supports the management and development of ACRI Journals.', duties: [
    'Support the governance, operations and development of ACRI Journals in the role named in this letter.',
    'Take no part in decisions on individual manuscripts.',
    'Keep confidential information confidential, and declare any conflict of interest.'] },
  strategist: { summary: 'is responsible for the overall growth of ACRI Journals.', duties: [
    'Plan and lead the growth of ACRI Journals: its reach, readership and reputation.',
    'Track indexing and ISSN readiness for every journal, and plan applications to indexing services.',
    'Build partnerships, and run outreach and email campaigns.',
    'Develop the pipeline of schools, colleges and universities that wish to start a journal.',
    'Report on growth to the management team.',
    'Take no part in editorial work. You have no access to manuscripts, peer review or reviewer identities.'] },
  controller: { summary: 'runs the administrative office of ACRI Journals.', duties: [
    'Run the editorial office: technical checks of new submissions, production, publication and DOIs.',
    'Manage issues and back issues, and keep journal settings up to date.',
    'Manage editorial teams and appointments (other than Editors-in-Chief).',
    'Look after indexing and ISSN work, email, messages, partners, letters and certificates.',
    'Look after the paperwork of the ACRI Research Ethics Committee.',
    'Sign the letters and certificates of ACRI Journals and, with the President of ACRI, the decisions of the Ethics Committee and JSAM.',
    'Take no part in decisions on manuscripts, and take no JSAM actions.'] },
};
function dutiesHtml_(role) {
  const d = ROLE_DUTIES[role]; if (!d) return '';
  return '<ul style="margin:6px 0 10px 18px;padding:0">' + d.duties.map(x => '<li style="margin:3px 0">' + esc_(x) + '</li>').join('') + '</ul>';
}
/** Letter of Appointment on the ACRI Journals (or journal) letterhead, issued when the appointment is signed. */
function appointmentLetter_(a, x, j) {
  const ref = nextRef_('APT'), role = roleLabel_(a), name = nameOf_(x) + (x.degrees ? ', ' + x.degrees : '');
  const where = a.journal === NETWORK ? 'ACRI Journals' : j.name + ' (' + j.code + ')';
  const d = ROLE_DUTIES[a.role] || { summary: '', duties: [] };
  const P = (t) => '<p>' + t + '</p>';
  const body = P('Dear ' + esc_(x.given || name) + ',') +
    P('We are pleased to confirm your appointment as <b>' + esc_(role) + '</b> of <b>' + esc_(where) + '</b>' + (a.journal === NETWORK ? '' : ', ' + (j.partner && j.publisher ? 'published by ' + esc_(j.publisher.name) + ' and hosted on ACRI Journals' : 'an ACRI Journals publication')) + ', for the term from <b>' + fmtD_(a.start) + '</b> to <b>' + fmtD_(a.end) + '</b>. The ' + esc_((ROLES[a.role] || {}).label || role) + ' ' + esc_(d.summary)) +
    '<p style="margin:14px 0 4px"><b>Your role and responsibilities</b></p>' + dutiesHtml_(a.role) +
    '<p style="margin:14px 0 4px"><b>Terms</b></p><ul style="margin:6px 0 10px 18px;padding:0">' +
    ['This appointment is governed by the ' + (a.journal === NETWORK || a.role === 'jadmin' ? 'appointment terms' : 'ACRI Journals Editorial Agreement') + ' you signed electronically on ' + fmtD_(a.signedAt || today_()) + '. It is honorary unless agreed otherwise in writing, and either party may end it with 30 days\' written notice.',
     'You will follow the ACRI Journals policies (' + siteUrl_().replace(/^https?:\/\//, '') + '/policies/), including confidentiality, conflicts of interest, publication ethics and the use of AI.',
     'Your access in AES, the ACRI Editorial System, ends automatically when the term ends. You will then receive a certificate of service.'].map(t => '<li style="margin:3px 0">' + esc_(t) + '</li>').join('') + '</ul>' +
    P('We are grateful for your commitment and look forward to working with you.');
  // Signed by the Controller of Journals; appointments of Editors-in-Chief and of the management team are co-signed by the President of ACRI.
  const sigs = sigsFor_((a.role === 'eic' || a.journal === NETWORK) ? 'appointment_senior' : 'appointment'); // Settings → Signatures
  const compact = '<div style="font-size:11.5px;line-height:1.5">' + body.replace(/margin:3px 0/g, 'margin:1px 0').replace(/margin:6px 0 10px 18px/g, 'margin:4px 0 8px 18px') + '</div>';
  const html = letterheadHtml_({ journal: a.journal === NETWORK ? '' : a.journal, ref: ref, date: today_(), to: name + (x.designation ? '\n' + x.designation : '') + (x.affiliation ? '\n' + x.affiliation : ''), subject: 'Appointment as ' + role + ', ' + where, docTitle: 'Letter of Appointment', bodyHtml: compact, sigs: sigs, sigLead: 'For ACRI Journals' });
  const pdf = htmlToPdf_(html, 'Letter of Appointment - ' + (x.family || x.email) + ' - ' + (a.journal === NETWORK ? 'ACRI' : j.code) + ' - ' + ref.replace(/\//g, '-') + '.pdf', lettersFolder_('Letters of Appointment'));
  registerDoc_({ ref: ref, type: 'letter', journal: a.journal === NETWORK ? '' : a.journal, to: x.email, subject: 'Letter of Appointment: ' + role + ', ' + where, body: 'Appointment ' + fmtD_(a.start) + ' to ' + fmtD_(a.end), fileId: pdf.id, by: 'system' });
  update_('Appointments', 'id', a.id, { letterRef: ref, letterFileId: pdf.id });
  return pdf;
}
/** Admin / office: issue (or re-issue) the Letter of Appointment for an active appointment, e.g. one signed before AES 2.1. */
function team_letter(p, u) {
  const a = find_('Appointments', 'id', p.id); need_(a && canAppoint_(u, a.journal, a.role), 'Not allowed.');
  need_(a.status === 'active', 'A Letter of Appointment is issued once the appointment is signed and active.');
  const x = find_('Users', 'id', a.userId), j = journalRow_(a.journal);
  const pdf = appointmentLetter_(a, x, j);
  if (p.send) mailTemplate_('appoint_letter', x.email, { name: x.given, role: roleLabel_(a), journal: j.name }, { journal: a.journal === NETWORK ? '' : a.journal, attachments: [{ name: pdf.name, b64: pdf.b64 }] });
  return { ok: true, name: pdf.name, data: pdf.b64, message: 'Letter of Appointment issued' + (p.send ? ' and emailed to ' + x.email : '') + '.' };
}

// ------------------------------------------------------------ agreement text (versioned)
function agreementHtml_(a, u, j) {
  if (a.journal === NETWORK) return mgmtAgreementHtml_(a, u);
  if (a.role === 'jadmin') return jadminAgreementHtml_(a, u, j);
  const role = roleLabel_(a), name = (u.given + ' ' + u.family).trim();
  const duties = {
    eic: 'set the editorial direction of the Journal; make final decisions on manuscripts on the basis of scholarly merit; appoint handling editors; ensure the integrity, timeliness and fairness of peer review; and represent the Journal',
    senior: 'screen new submissions for scope and quality; assign handling editors; oversee peer review in your area; and advise the Editor-in-Chief on decisions and journal development',
    editor: 'handle the manuscripts assigned to you; invite and manage at least two qualified reviewers; evaluate reports; and recommend decisions to the Editor-in-Chief within agreed timelines',
    board: 'advise on the Journal\'s scope and standards; review manuscripts when invited; recommend reviewers and authors; and promote the Journal in your community',
  }[a.role];
  return `<h1 style="font-family:Georgia,serif;font-size:22px;margin:0 0 4px">ACRI Journals Editorial Agreement</h1>
<p style="color:#5E6875;margin:0 0 18px">Version ${AGREEMENT_VERSION} · ${esc_(j.name)} (${esc_(j.code)})</p>
<p>This Agreement is between <b>ACRI Journals</b>, operated by ${CFG.LEGAL_ENTITY}, Ahmedabad, India ("ACRI Journals"), and <b>${esc_(name)}</b> ("you"). It sets out the terms of your appointment as <b>${esc_(role)}</b> of <b>${esc_(j.name)}</b> (the "Journal").</p>
<h3>1. Appointment and term</h3><p>You are appointed ${esc_(role)} from <b>${fmtD_(a.start)}</b> to <b>${fmtD_(a.end)}</b>. The appointment takes effect when you sign this Agreement. It may be renewed by mutual agreement, and a renewal requires a new signed agreement. Your editorial access ends automatically when the term ends.</p>
<h3>2. Your role and responsibilities</h3><p>As ${esc_(role)}, you will:</p>${dutiesHtml_(a.role)}<p>You will act in accordance with the ACRI Journals <a href="${siteUrl_()}/policies/">policies</a>, including the Peer Review, Publication Ethics, Conflicts of Interest, AI and Editorial Independence policies, and with the COPE Core Practices.</p>
<h3>3. Confidentiality</h3><p>All manuscripts, reviews, reviewer identities, author identities (under double-blind review), editorial correspondence and decisions are confidential. You will not disclose them, use them for your own research or advantage, or retain copies after your work on them is complete. You will not upload any confidential material to generative AI tools or other third-party services. These obligations continue after your term ends.</p>
<h3>4. Conflicts of interest</h3><p>You will declare any financial or non-financial interest that could affect, or appear to affect, your judgement. You will recuse yourself from any manuscript by recent collaborators, members of your own institution or department, close personal contacts, or competitors, and from any manuscript of your own. Your own submissions to the Journal will be handled entirely by another editor.</p>
<h3>5. Integrity and independence</h3><p>You will judge manuscripts only on their scholarly merit, relevance and integrity, without regard to the authors' race, gender, religion, nationality, institution, seniority or politics. You will not manipulate citations, peer review or decisions, and you will report suspected misconduct to the editorial office.</p>
<h3>6. Data protection</h3><p>You will handle personal data only through the ACRI Journals portal, for editorial purposes, in line with the <a href="${siteUrl_()}/policies/privacy/">Privacy Policy</a> and India's Digital Personal Data Protection Act, 2023. You consent to your name, role, designation, department, institution, institutional postal address, institutional email, institutional profile link and ORCID iD being published on the Journal's editorial board page, and shared with the ISSN National Centre and indexing services (such as DOAJ, Web of Science and Scopus), which may contact you to verify your membership.</p>
<h3>7. Recognition</h3><p>This is an honorary appointment unless otherwise agreed in writing. You will be acknowledged on the Journal's website during your term, and you will receive a certificate of service when it ends. You may describe your role publicly, but you may not speak on behalf of ACRI Journals without authorisation.</p>
<h3>8. Ending the appointment</h3><p>Either party may end the appointment early with 30 days' written notice. ACRI Journals may end it immediately for a serious breach of this Agreement or of its policies, after giving you an opportunity to respond. Sections 3, 4 and 6 continue after the appointment ends.</p>
<h3>9. Governing law</h3><p>This Agreement is governed by the laws of India, with exclusive jurisdiction of the courts at Ahmedabad, Gujarat.</p>
<h3>10. Electronic signature</h3><p>By typing your full name and selecting "I agree and sign", you sign this Agreement electronically, and the signature has the same effect as a handwritten one. The date, time and technical details of your signature are recorded, and a signed copy is emailed to you.</p>`;
}

function pdfFromHtml_(html, name) {
  const blob = HtmlService.createHtmlOutput('<html><body style="font-family:Arial,sans-serif;font-size:11.5px;line-height:1.5;color:#15191E;padding:10px 26px">' + html + '</body></html>').getBlob().getAs('application/pdf');
  blob.setName(name);
  const f = subFolder_(rootFolder_(), 'Agreements & Certificates').createFile(blob);
  return { id: f.getId(), b64: Utilities.base64Encode(blob.getBytes()), name: name };
}
function certificateHtml_(a, u, j) {
  const name = (u.given + ' ' + u.family).trim() + (u.degrees ? ', ' + u.degrees : '');
  return `<div style="border:6px double ${j.accent || '#0B2545'};padding:46px 40px;text-align:center;margin-top:30px">
<div style="font-family:Georgia,serif;font-weight:700;font-size:30px;letter-spacing:.02em;color:#0B2545">ACRI <span style="font-family:Arial;font-size:13px;letter-spacing:.34em;font-weight:700;border-left:2px solid #1F7A4D;padding-left:12px;margin-left:6px">JOURNALS</span></div>
<p style="letter-spacing:.2em;text-transform:uppercase;color:#5E6875;margin:34px 0 6px;font-size:12px">Certificate of Editorial Service</p>
<p style="margin:22px 0 4px">This is to certify that</p>
<p style="font-family:Georgia,serif;font-size:28px;margin:6px 0 10px">${esc_(name)}</p>
<p style="margin:0 0 4px">served as <b>${esc_(roleLabel_(a))}</b> of</p>
<p style="font-family:Georgia,serif;font-size:18px;margin:6px 0">${esc_(j.name)}</p>
<p style="margin:6px 0 30px">from ${fmtD_(a.start)} to ${fmtD_(a.endedAt || a.end)}.</p>
<p>ACRI Journals gratefully acknowledges this contribution to scholarly publishing.</p>
${sigRowHtml_(sigsFor_('cert_service'))}
<p style="color:#5E6875;font-size:11px;margin-top:40px">Issued ${fmtD_(today_())} · Certificate ${a.id}</p></div>`;
}

// ------------------------------------------------------------ admin / EIC actions
function canAppoint_(u, journal, role) {
  if (journal === NETWORK || NET_ROLES.indexOf(role) >= 0) return isAdmin_(u);
  if (isAdmin_(u)) return true;
  // The Controller of Journals runs the editorial teams of every journal, except Editors-in-Chief (admins only).
  if (isController_(u)) return role !== 'eic';
  // A hosted journal's Journal Admin runs its whole team, including the EIC and other Journal Admins.
  if (((u.roles.jadmin || []).indexOf(journal) >= 0) && (journalRow_(journal) || {}).partner) return true;
  if (role === 'jadmin') return false;
  return role !== 'eic' && isEic_(u, journal);
}

function team_list(p, u) {
  need_(isOffice_(u) || (p.journal && isLead_(u, p.journal)), 'Not allowed.');
  const users = {}; all_('Users').forEach(x => users[x.id] = x);
  const items = all_('Appointments').filter(a => !p.journal || a.journal === p.journal).map(a => {
    const x = users[a.userId] || {};
    return { id: a.id, journal: a.journal, role: a.role, roleLabel: roleLabel_(a), title: a.title, start: String(a.start).slice(0, 10), end: String(a.end).slice(0, 10), status: a.status, resignation: resignView_(a), gaps: a.status === 'active' ? criteriaGaps_(a, x) : [], signedAt: a.signedAt, signedName: a.signedName, showOnSite: String(a.showOnSite) !== 'false', order: a.order,
      name: (x.given + ' ' + x.family).trim() || x.email, email: x.email, affiliation: x.affiliation, link: a.status === 'pending' ? portalUrl_('agreement?token=' + a.token) : '', expires: a.expires || '', agreementFileId: a.agreementFileId, certificateFileId: a.certificateFileId, letterFileId: a.letterFileId || '', letterRef: a.letterRef || '', endReason: a.endReason, message: a.message || '' };
  }).sort((a, b) => a.journal.localeCompare(b.journal) || ROLES[a.role].rank - ROLES[b.role].rank || String(b.start).localeCompare(String(a.start)));
  return { ok: true, items: items, roles: ROLES };
}

function team_appoint(p, u) {
  need_(ROLES[p.role], 'Choose a role.');
  need_((p.journal === NETWORK) === (NET_ROLES.indexOf(p.role) >= 0), p.journal === NETWORK ? 'The management team uses the roles Management team, Strategist or Controller of Journals.' : 'Choose an editorial role for a journal.');
  if (p.role === 'mgmt') need_(String(p.title || '').trim(), 'Enter the title shown on the website, e.g. Chairperson, Managing Director or Head of Operations.');
  need_(canAppoint_(u, p.journal, p.role), p.journal === NETWORK ? 'Only an admin can appoint the management team, the Strategist or the Controller of Journals.' : 'Only an admin can appoint an Editor-in-Chief. EICs can appoint other roles in their journal.');
  need_(p.start && p.end && p.end > p.start, 'Enter a valid term (start and end dates).');
  if (p.role === 'fellow') {
    need_(p.end <= addDaysTo_(p.start, 366), 'An Editorial Fellowship lasts at most one year. It can be renewed.');
    if (p.minor) need_(p.consent, 'For a student under 18, confirm that you have the written consent of a parent or guardian and of the school (keep the forms on file).');
  }
  const j = journalRow_(p.journal), email = normEmail_(p.email);
  need_(/@/.test(email), 'Enter an email.');
  return withLock_(() => {
    const days = [1, 3, 7, 14, 30].indexOf(Number(p.days)) >= 0 ? Number(p.days) : 7;
    let x = find_('Users', 'email', email), setPw = '';
    if (!x) {
      const t = token_();
      x = insert_('Users', { id: uid_('U'), email: email, given: p.given || '', family: p.family || '', degrees: p.degrees || '', affiliation: p.affiliation || '', orcid: p.orcid || '', passHash: '', salt: token_().slice(0, 16), verified: true, resetToken: t, resetExpires: new Date(Date.now() + days * 864e5).toISOString(), reviewer: true, roles: {}, status: 'invited', created: now_() });
      setPw = portalUrl_('reset?token=' + t);
    }
    need_(!where_('Appointments', a => a.userId === x.id && a.journal === p.journal && a.role === p.role && ['pending', 'active'].indexOf(a.status) >= 0 && String(a.end) >= p.start).length, 'This person already has this role for an overlapping term.');
    const prof = {}; ['designation', 'department', 'affiliation', 'instAddress', 'instEmail', 'profileUrl', 'country', 'degrees', 'orcid'].forEach(k => { if (p[k]) prof[k] = p[k]; });
    if (prof.instEmail) instEmailOk_(prof.instEmail);
    if (Object.keys(prof).length) update_('Users', 'id', x.id, prof);
    const a = insert_('Appointments', { id: uid_('A'), userId: x.id, journal: p.journal, role: p.role, title: p.title || '', start: p.start, end: p.end, status: 'pending', token: token_(), agreementVersion: AGREEMENT_VERSION, level: p.role === 'fellow' ? String(p.level || '') : '', minor: p.role === 'fellow' && !!p.minor, consent: p.role === 'fellow' && p.minor ? 'Parent/guardian and school consent confirmed by ' + u.email + ' on ' + today_() : '', showOnSite: p.showOnSite !== false, order: p.order || '', reminded: '', renewalOf: p.renewalOf || '', createdBy: u.id, created: now_(), expires: new Date(Date.now() + days * 864e5).toISOString(), transfer: !!p.transfer });
    sendAppointment_(a, x, j, setPw);
    return { ok: true, id: a.id };
  });
}
function sendAppointment_(a, x, j, setPw) {
  const exp = a.expires ? aesT_(a.expires) : '';
  mailTemplate_('appoint', x.email, { name: x.given || 'Colleague', role: roleLabel_(a), journal: j.name, start: fmtD_(a.start), end: fmtD_(a.end), link: portalUrl_('agreement?token=' + a.token), setPw: setPw, renewal: !!a.renewalOf, transfer: String(a.transfer) === 'true' || a.transfer === true, expires: exp, existing: !!x.passHash, mgmt: a.journal === NETWORK }, { journal: a.journal === NETWORK ? '' : a.journal });
}
function team_resend(p, u) {
  const a = find_('Appointments', 'id', p.id); need_(a && canAppoint_(u, a.journal, a.role), 'Not allowed.');
  need_(a.status === 'pending', 'Only unsigned appointments can be resent.');
  const x = find_('Users', 'id', a.userId); let setPw = '';
  const days = [1, 3, 7, 14, 30].indexOf(Number(p.days)) >= 0 ? Number(p.days) : 7;
  const fresh = update_('Appointments', 'id', a.id, { token: token_(), expires: new Date(Date.now() + days * 864e5).toISOString() });
  if (!x.passHash) { const t = token_(); update_('Users', 'id', x.id, { resetToken: t, resetExpires: new Date(Date.now() + days * 864e5).toISOString() }); setPw = portalUrl_('reset?token=' + t); }
  sendAppointment_(fresh, x, journalRow_(a.journal), setPw);
  return { ok: true };
}
function team_update(p, u) {
  const a = find_('Appointments', 'id', p.id); need_(a && canAppoint_(u, a.journal, a.role), 'Not allowed.');
  const patch = {};
  ['title', 'order'].forEach(k => { if (p[k] !== undefined) patch[k] = p[k]; });
  if (p.message !== undefined) { need_(isAdmin_(u), 'Only an admin can edit a message.'); patch.message = String(p.message).trim().slice(0, 6000); }
  if (p.showOnSite !== undefined) patch.showOnSite = !!p.showOnSite;
  if (p.end && a.status === 'pending') patch.end = p.end;
  update_('Appointments', 'id', a.id, patch);
  if (a.status === 'active') syncBoard_(a.journal);
  return { ok: true };
}
function team_end(p, u) {
  const a = find_('Appointments', 'id', p.id); need_(a && canAppoint_(u, a.journal, a.role), 'Not allowed.');
  need_(['active', 'pending'].indexOf(a.status) >= 0, 'This appointment is not active.');
  if (a.status === 'pending') { update_('Appointments', 'id', a.id, { status: 'withdrawn', endedAt: today_(), endReason: p.reason || 'Withdrawn before signing' }); return { ok: true }; }
  endAppointment_(a, p.reason || 'Ended early', !!p.revoke);
  return { ok: true };
}
/** Renewal = a new appointment for the next term that must be signed again. */
function team_renew(p, u) {
  const a = find_('Appointments', 'id', p.id); need_(a && canAppoint_(u, a.journal, a.role), 'Not allowed.');
  const x = find_('Users', 'id', a.userId);
  const start = p.start || addDaysFrom_(String(a.end).slice(0, 10), 1);
  return team_appoint({ journal: a.journal, role: a.role, title: a.title, email: x.email, start: start, end: p.end, showOnSite: String(a.showOnSite) !== 'false', order: a.order, renewalOf: a.id }, u);
}
function addDaysFrom_(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

function team_file(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const b = DriveApp.getFileById(p.fileId).getBlob();
  return { ok: true, name: b.getName(), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
}

function endAppointment_(a, reason, revoked) {
  update_('Appointments', 'id', a.id, { status: revoked ? 'revoked' : 'ended', endedAt: today_(), endReason: reason });
  const x = find_('Users', 'id', a.userId), j = journalRow_(a.journal);
  let att = [];
  if (!revoked) {
    const cert = pdfFromHtml_(certificateHtml_(Object.assign({}, a, { endedAt: today_() < String(a.end).slice(0, 10) ? today_() : a.end }), x, j), 'Certificate of Editorial Service - ' + x.family + ' - ' + j.code + '.pdf');
    update_('Appointments', 'id', a.id, { certificateFileId: cert.id });
    att = [{ name: cert.name, b64: cert.b64 }];
  }
  mailTemplate_('term_ended', x.email, { name: x.given, role: roleLabel_(a), journal: j.name, start: fmtD_(a.start), end: fmtD_(today_()), revoked: revoked, reason: reason }, { journal: a.journal, attachments: att });
  syncBoard_(a.journal);
  if (BOARD_ROLES.indexOf(a.role) >= 0) { try { ecPublish_(); } catch (e) { console.error(e); } } // someone leaves the Ethics Committee page too
}

// ------------------------------------------------------------ agreement (token link, no password needed)
function appt_(token) {
  const a = find_('Appointments', 'token', token); need_(a && token, 'This agreement link is invalid or has been replaced by a newer one. Please use the latest email, or ask the journal office to resend it.');
  if (a.status === 'pending') need_(!a.expires || new Date(a.expires) > new Date(), 'This link expired on ' + Utilities.formatDate(new Date(a.expires), 'Asia/Kolkata', 'd MMMM yyyy') + '. Please write to the journal office (use the contact form on the website) and they will send you a new one.');
  return a;
}
function agreement_get(p) {
  const a = appt_(p.token), x = find_('Users', 'id', a.userId), j = journalRow_(a.journal);
  return { ok: true, agreement: { mgmt: a.journal === NETWORK, jadmin: a.role === 'jadmin', lite: a.journal === NETWORK || a.role === 'jadmin', status: a.status, role: roleLabel_(a), journal: j.name, code: j.code, accent: j.accent, start: fmtD_(a.start), end: fmtD_(a.end), name: (x.given + ' ' + x.family).trim(), email: x.email, signedAt: a.signedAt, signedName: a.signedName, html: agreementHtml_(a, x, j), needsPassword: !x.passHash, transfer: String(a.transfer) === 'true', expires: a.expires || '',
    profile: { given: x.given || '', family: x.family || '', photo: x.photo || '', bio: x.bio || '', degrees: x.degrees || '', designation: x.designation || '', department: x.department || '', affiliation: x.affiliation || '', instAddress: x.instAddress || '', instEmail: x.instEmail || '', profileUrl: x.profileUrl || '', orcid: x.orcid || '', country: x.country || 'India', scholarUrl: x.scholarUrl || '', linkedinUrl: x.linkedinUrl || '', website: x.website || '', showEmail: String(x.showEmail) === 'true', pageOff: String(x.pageOff) === 'true', subjects: Array.isArray(x.subjects) ? x.subjects.join('; ') : (x.subjects || '') },
    prefs: { reviewer: String(x.reviewer) !== 'false', reviewDays: Number(x.reviewDays) || 21, reviewMax: Number(x.reviewMax) || 2 } } };
}
function agreement_sign(p) {
  const a = appt_(p.token); need_(a.status === 'pending', a.status === 'active' ? 'You have already signed this agreement.' : 'This appointment is no longer open for signature.');
  need_(p.agree === true, 'Please confirm that you agree to the terms.');
  const x = find_('Users', 'id', a.userId), j = journalRow_(a.journal);
  const typed = String(p.name || '').trim().replace(/\s+/g, ' ');
  const famName = String((p.profile && p.profile.family) || x.family || '').trim();
  need_(typed.length >= 3 && (!famName || typed.toLowerCase().indexOf(famName.toLowerCase()) >= 0), 'Please type your full name' + (famName ? ', including "' + famName + '",' : '') + ' as your signature.');
  // Confirm the member's public board details (ISSN India / indexers need them), reviewing preferences and password.
  const pr = p.profile || {}, prof = {};
  if (pr.given !== undefined || pr.family !== undefined) {
    need_(String(pr.given || '').trim() && String(pr.family || '').trim(), 'Please enter your first and last name as they should appear on the board page.');
    prof.given = String(pr.given).trim(); prof.family = String(pr.family).trim();
  }
  if (pr.bio !== undefined) prof.bio = String(pr.bio).trim().slice(0, BIO_MAX);
  Object.assign(prof, pageLinks_(pr));
  if (pr.subjects !== undefined) prof.subjects = String(pr.subjects).split(/[;,]/).map(t => t.trim()).filter(Boolean).slice(0, 12);
  if (p.photo && p.photo.data) prof.photo = savePhoto_(x.id, p.photo);
  if (p.signature && p.signature.data) { try { prof.signatureFileId = lettersFolder_('Signatures').createFile(Utilities.newBlob(Utilities.base64Decode(p.signature.data), p.signature.mime || 'image/png', 'signature-' + x.id + '.png')).getId(); } catch (e) { } }
  ['degrees', 'designation', 'department', 'affiliation', 'instAddress', 'instEmail', 'profileUrl', 'orcid', 'country'].forEach(k => { if (pr[k] !== undefined) prof[k] = String(pr[k]).trim(); });
  if (p.profile && (a.journal === NETWORK || a.role === 'jadmin')) need_(prof.designation, 'Please enter your designation.');
  else if (p.profile) {
    need_(prof.designation && prof.affiliation && prof.instAddress, 'Please fill in your designation, institution and full institutional address. They are shown on the editorial board page.');
    if (prof.instEmail) instEmailOk_(prof.instEmail);
    if (prof.profileUrl) need_(/^https?:\/\//.test(prof.profileUrl), 'Profile link must start with https://');
  }
  Object.assign(prof, reviewPrefs_(p.prefs || {}));
  if (p.prefs && p.prefs.reviewer !== undefined) prof.reviewer = !!p.prefs.reviewer;
  if (!x.passHash) { need_(p.password && String(p.password).length >= 8, 'Please choose a password of at least 8 characters for the portal.'); prof.salt = token_().slice(0, 16); prof.passHash = hashPw_(p.password, prof.salt); prof.verified = true; prof.resetToken = ''; }
  if (Object.keys(prof).length) Object.assign(x, update_('Users', 'id', x.id, prof));
  const signedAt = now_();
  const meta = { ua: String(p.ua || '').slice(0, 300), tz: p.tz || '', lang: p.lang || '' };
  const pdf = pdfFromHtml_(agreementHtml_(a, x, j) + `<div style="margin-top:26px;border-top:1px solid #ccc;padding-top:12px"><p><b>Signed electronically by:</b> ${esc_(typed)} &lt;${esc_(x.email)}&gt;<br><b>Date and time:</b> ${aesT_(signedAt)}<br><b>Agreement version:</b> ${AGREEMENT_VERSION} · <b>Reference:</b> ${a.id}<br><b>Client:</b> ${esc_(meta.ua)}</p></div>`, 'Editorial Agreement - ' + x.family + ' - ' + j.code + ' - ' + a.id + '.pdf');
  update_('Appointments', 'id', a.id, { status: 'active', signedAt: signedAt, signedName: typed, signMeta: meta, agreementFileId: pdf.id });
  if (x.status === 'invited') update_('Users', 'id', x.id, { status: 'active' });
  const att = [{ name: pdf.name, b64: pdf.b64 }];
  try { const L = appointmentLetter_(Object.assign({}, a, { signedAt: signedAt }), x, j); att.unshift({ name: L.name, b64: L.b64 }); } catch (e) { console.error('Letter of Appointment', e); }
  mailTemplate_('appoint_signed', x.email, { name: x.given, role: roleLabel_(a), journal: j.name, start: fmtD_(a.start), end: fmtD_(a.end), link: portalUrl_(''), letter: att.length > 1 }, { journal: a.journal, attachments: att, cc: officeEmails_(a.journal) });
  syncBoard_(a.journal);
  // A new confirmed board member of an ACRI journal joins the Ethics Committee and JSAM automatically.
  if (BOARD_ROLES.indexOf(a.role) >= 0) { ['ethics', 'jsam'].forEach(c => { try { committeeSync_(c); } catch (e) { console.error(e); } }); try { ecPublish_(); } catch (e) { console.error(e); } }
  return { ok: true, message: 'Thank you. Your agreement is signed and your appointment is active. A signed copy has been emailed to you.' };
}
function agreement_decline(p) {
  const a = appt_(p.token); need_(a.status === 'pending', 'This appointment is not open.');
  update_('Appointments', 'id', a.id, { status: 'declined', endedAt: today_(), endReason: p.reason || 'Declined' });
  const x = find_('Users', 'id', a.userId), j = journalRow_(a.journal);
  mailTemplate_('appoint_declined', officeEmails_(a.journal), { who: (x.given + ' ' + x.family).trim(), role: roleLabel_(a), journal: j.name, reason: p.reason || '' }, { journal: a.journal });
  return { ok: true, message: 'You have declined the appointment. Thank you for letting us know.' };
}

// ------------------------------------------------------------ daily: reminders and automatic ending
function termsTick() {
  try { resignTick(); } catch (e) { console.error('resignTick', e); }
  const today = today_();
  all_('Appointments').forEach(a => {
    try {
      if (a.status === 'pending') {
        const age = (Date.now() - new Date(a.created).getTime()) / 864e5;
        const rem = String(a.reminded || '');
        if (age > 7 && rem.indexOf('sign7') < 0) { const x = find_('Users', 'id', a.userId); sendAppointment_(a, x, journalRow_(a.journal), ''); update_('Appointments', 'id', a.id, { reminded: rem + ' sign7' }); }
        return;
      }
      if (a.status !== 'active' || !a.end) return;
      const end = String(a.end).slice(0, 10);
      if (end < today) return endAppointment_(a, 'Term completed', false);
      const left = Math.round((new Date(end + 'T12:00:00Z') - new Date(today + 'T12:00:00Z')) / 864e5);
      [30, 7].forEach(n => {
        const tag = 'end' + n, rem = String(find_('Appointments', 'id', a.id).reminded || '');
        if (left <= n && rem.indexOf(tag) < 0) {
          const x = find_('Users', 'id', a.userId), j = journalRow_(a.journal);
          const renewed = where_('Appointments', b => b.renewalOf === a.id && ['pending', 'active'].indexOf(b.status) >= 0).length;
          mailTemplate_('term_reminder', x.email, { name: x.given, role: roleLabel_(a), journal: j.name, end: fmtD_(end), days: left, renewed: renewed }, { journal: a.journal, cc: renewed ? [] : officeEmails_(a.journal) }); // office copies go separately (sendMail_)
          update_('Appointments', 'id', a.id, { reminded: rem + ' ' + tag });
        }
      });
    } catch (e) { console.error('termsTick', a.id, e); }
  });
}

// ------------------------------------------------------------ email templates for the team
Object.assign(TEMPLATES, {
  appoint: d => [d.transfer ? `${d.journal} has moved to ACRI Journals: please confirm your board membership` : `${d.renewal ? 'Renewal of your' : d.existing ? 'Invitation: join' : 'Your'} ${d.existing && !d.renewal ? d.journal + ' as ' + d.role : 'appointment as ' + d.role + ', ' + d.journal}`, `<p>Dear ${esc_(d.name)},</p>${d.transfer ? `<p>Thank you for serving on the editorial board of <b>${esc_(d.journal)}</b>. The journal now runs on <b>ACRI Journals</b>, our new publishing platform, with its own editorial portal for manuscripts, reviews and board work.</p><p>To continue as <b>${esc_(d.role)}</b> for the term <b>${d.start} to ${d.end}</b>, please confirm your details, set your reviewing preferences and sign the Editorial Agreement. It takes about five minutes.</p>` : `<p>On behalf of ACRI Journals, it is a pleasure to ${d.renewal ? 'renew your appointment' : 'invite you to serve'} as <b>${esc_(d.role)}</b> of <b>${esc_(d.journal)}</b>${d.mgmt ? ' (the management team of the ACRI Journals network)' : ''} for the term <b>${d.start} to ${d.end}</b>.</p>${d.existing && !d.renewal ? `<p>You already have an ACRI One account, so your details are filled in for you: just check them and sign in with your usual password. This appointment is in addition to any role you already hold.</p>` : ''}<p>Before your appointment begins, please read and electronically sign the ACRI Journals Editorial Agreement. It covers your responsibilities, confidentiality, conflicts of interest and publication ethics. Your editorial access starts as soon as you sign.</p>`}${btn_(d.link, d.transfer ? 'Confirm and sign' : 'Review and sign the agreement')}${d.expires ? `<p style="color:#B42318;font-size:14px"><b>This link is personal and valid until ${esc_(d.expires)}.</b></p>` : ''}${d.setPw ? `<p>You will choose your portal password on the same page.</p>` : ''}<p>If you would prefer not to accept, you can decline from the same page.</p><p>With thanks,<br>ACRI Journals</p>`],
  appoint_letter: d => [`Your Letter of Appointment: ${d.role}, ${d.journal}`, `<p>Dear ${esc_(d.name)},</p><p>Please find attached your <b>Letter of Appointment</b> as ${esc_(d.role)} of ${esc_(d.journal)}, setting out your role and responsibilities.</p><p>With best wishes,<br>ACRI Journals</p>`],
  appoint_signed: d => [`Welcome: your appointment as ${d.role} is active`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for signing the Editorial Agreement. Your appointment as <b>${esc_(d.role)}</b> of <b>${esc_(d.journal)}</b> is now active, from ${d.start} to ${d.end}.</p><p>${d.letter ? 'Your <b>Letter of Appointment</b>, setting out your role and responsibilities, and a signed copy of the agreement are attached.' : 'A signed copy of the agreement is attached.'} Your editorial tools are available in the portal.</p>${btn_(d.link, 'Open the editorial portal')}<p>Welcome to the team.</p>`],
  appoint_declined: d => [`Appointment declined: ${d.who} (${d.role})`, `<p>${esc_(d.who)} has declined the appointment as ${esc_(d.role)} of ${esc_(d.journal)}.</p>${d.reason ? quote_(d.reason) : ''}`],
  term_reminder: d => [`Your term as ${d.role} ends on ${d.end}`, `<p>Dear ${esc_(d.name)},</p><p>Your term as <b>${esc_(d.role)}</b> of <b>${esc_(d.journal)}</b> ends on <b>${d.end}</b> (${d.days} days from now).</p>${d.renewed ? '<p>A renewal has already been arranged. Please make sure you have signed the new agreement.</p>' : '<p>If you would like to continue, please reply to this email. The editorial office can send you a renewal. Otherwise, please hand over any manuscripts you are handling before your term ends.</p>'}<p>Thank you for your service to the journal.</p>`],
  term_ended: d => [d.revoked ? `Your appointment with ${d.journal} has ended` : `Thank you: your term as ${d.role} has ended`, d.revoked ? `<p>Dear ${esc_(d.name)},</p><p>Your appointment as ${esc_(d.role)} of ${esc_(d.journal)} has ended with effect from ${d.end}.</p>${d.reason ? quote_(d.reason) : ''}<p>Your confidentiality obligations continue.</p>` : `<p>Dear ${esc_(d.name)},</p><p>Your term as <b>${esc_(d.role)}</b> of <b>${esc_(d.journal)}</b> (${d.start} – ${d.end}) has come to an end. On behalf of the authors, reviewers and readers you have served, thank you.</p><p>Your <b>Certificate of Editorial Service</b> is attached. Your editorial access has closed, but your author and reviewer account remains active. Please remember that your confidentiality obligations continue.</p><p>We hope to work with you again.</p>`],
});

// ------------------------------------------------------------ personal board pages
// Each board member gets a permanent page at /journals/<journal>/editorial-board/<pageSlug>/.
// The slug is set once from the name and never changes, so shared links keep working.
const BIO_MAX = 2000;
function personSlug_(u) {
  if (!u || !u.id) return '';
  if (u.pageSlug) return u.pageSlug;
  const base = String((u.given || '') + ' ' + (u.family || '')).toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-') || 'member';
  const taken = {}; all_('Users').forEach(x => { if (x.pageSlug && x.id !== u.id) taken[x.pageSlug] = 1; });
  let slug = base, n = 2; while (taken[slug]) slug = base + '-' + (n++);
  update_('Users', 'id', u.id, { pageSlug: slug }); u.pageSlug = slug;
  return slug;
}
function pageLinks_(p) {
  const out = {};
  [['scholarUrl', 'Google Scholar link'], ['linkedinUrl', 'LinkedIn link'], ['website', 'Website link']].forEach(([k, label]) => {
    if (p[k] === undefined) return; const v = String(p[k]).trim();
    need_(!v || /^https?:\/\/[^\s]+$/.test(v), label + ' must be a full address starting with https://');
    out[k] = v;
  });
  if (p.showEmail !== undefined) out.showEmail = !!p.showEmail;
  if (p.pageOff !== undefined) out.pageOff = !!p.pageOff;
  return out;
}

// ------------------------------------------------------------ management team agreement
function mgmtAgreementHtml_(a, u) {
  const role = roleLabel_(a), name = (u.given + ' ' + u.family).trim();
  return `<h1 style="font-family:Georgia,serif;font-size:22px;margin:0 0 4px">ACRI Journals Management Appointment</h1>
<p style="color:#5E6875;margin:0 0 18px">Version ${AGREEMENT_VERSION} · ACRI Journals management team</p>
<p>This Agreement is between <b>ACRI Journals</b>, operated by ${CFG.LEGAL_ENTITY} ("ACRI Journals"), and <b>${esc_(name)}</b> ("you"). It sets out the terms of your appointment as <b>${esc_(role)}</b> of ACRI Journals.</p>
<h3>1. Appointment and term</h3><p>You are appointed ${esc_(role)} from <b>${fmtD_(a.start)}</b> to <b>${fmtD_(a.end)}</b>. The appointment takes effect when you sign this Agreement and may be renewed by mutual agreement.</p>
<h3>2. Your role and responsibilities</h3><p>As ${esc_(role)}, you will:</p>${dutiesHtml_(a.role)}<p>You will act in line with the ACRI Journals <a href="${siteUrl_()}/policies/">policies</a> and the COPE Core Practices.</p>
<h3>3. Editorial independence</h3><p>The management team does not take part in decisions on individual manuscripts. You will not seek to influence the review or acceptance of any manuscript, and you will refer any concern about a manuscript to the journal's Editor-in-Chief.</p>
<h3>4. Confidentiality</h3><p>You will keep confidential any non-public information about manuscripts, authors, reviewers, editors, finances and operations that you learn in this role. This continues after your term ends.</p>
<h3>5. Conflicts of interest</h3><p>You will declare any interest that could affect, or appear to affect, your judgement, and step aside from any matter in which you have such an interest.</p>
<h3>6. Data protection</h3><p>You will handle personal data only for ACRI Journals purposes, in line with the <a href="${siteUrl_()}/policies/privacy/">Privacy Policy</a> and India's Digital Personal Data Protection Act, 2023. You consent to your name, title, designation, photo, biography and profile links being published on the ACRI Journals management page.</p>
<h3>7. Representation</h3><p>You may describe your role publicly. You will speak on behalf of ACRI Journals only within the authority of your role.</p>
<h3>8. Ending the appointment</h3><p>Either party may end the appointment with 30 days' written notice. ACRI Journals may end it immediately for a serious breach, after giving you an opportunity to respond. Sections 3, 4 and 6 continue after the appointment ends.</p>
<h3>9. Governing law</h3><p>This Agreement is governed by the laws of India, with exclusive jurisdiction of the courts at Ahmedabad, Gujarat.</p>
<h3>10. Electronic signature</h3><p>By typing your full name and selecting "I agree and sign", you sign this Agreement electronically, and the signature has the same effect as a handwritten one.</p>`;
}

// ------------------------------------------------------------ hosted journal: Journal Admin appointment
function jadminAgreementHtml_(a, u, j) {
  const name = (u.given + ' ' + u.family).trim(), P = j.publisher || {};
  return `<h1 style="font-family:Georgia,serif;font-size:22px;margin:0 0 4px">Journal Admin Appointment and Hosting Terms</h1>
<p style="color:#5E6875;margin:0 0 18px">Version ${AGREEMENT_VERSION} · ${esc_(j.name)} · Hosted on ACRI Journals</p>
<p>This Agreement is between <b>ACRI Journals</b>, operated by ${CFG.LEGAL_ENTITY} ("ACRI Journals"), and <b>${esc_(name)}</b> ("you"), acting for <b>${esc_(P.name || 'the publishing institution')}</b> ("the Institution"), publisher of <b>${esc_(j.name)}</b> ("the Journal").</p>
<h3>1. Appointment and term</h3><p>You are appointed Journal Admin of the Journal from <b>${fmtD_(a.start)}</b> to <b>${fmtD_(a.end)}</b>. The appointment takes effect when you sign and may be renewed.</p>
<h3>2. The hosting service</h3><p>ACRI Journals hosts the Journal free of charge on its platform: the journal website, the ACRI Editorial System (AES) for submission and peer review, typeset article pages and PDFs, DOIs through Zenodo, and long-term preservation. The <a href="${siteUrl_()}/policies/journal-hosting/">Journal Hosting Policy</a> and <a href="${siteUrl_()}/policies/partner-journal-terms/">Hosted Journal Terms</a> form part of this Agreement.</p>
<h3>3. Publisher and ISSN</h3><p>The Institution is the publisher of the Journal and is responsible for its content. The Institution applies for and holds the Journal's ISSN in its own name, following the rules of the ISSN National Centre for India, and keeps the publisher details on the Journal's website accurate.</p>
<h3>4. Your responsibilities</h3>${dutiesHtml_('jadmin')}<p>In particular, you will keep the Journal's details, editorial team and issues up to date in AES; make sure the Journal has a qualified Editor-in-Chief and an editorial board; and make sure every research article is peer reviewed by at least two independent reviewers under the ACRI Journals <a href="${siteUrl_()}/policies/">editorial and ethics policies</a> and the COPE Core Practices.</p>
<h3>5. Editorial independence</h3><p>Decisions on manuscripts belong to the Journal's editors. As Journal Admin you will not decide on, or seek to influence, the outcome of any manuscript unless you also hold an editorial role for it.</p>
${j.schoolJournal ? '<h3>6. Students under 18</h3><p>The Journal publishes work by school students. You will make sure the <a href="' + siteUrl_() + '/policies/child-safeguarding/">child safeguarding rules</a> are followed: written consent from a parent or guardian for every author under 18, supervision by a teacher or mentor, and no publication of students\' personal contact details.</p>' : ''}
<h3>${j.schoolJournal ? 7 : 6}. Confidentiality and data protection</h3><p>You will keep manuscripts, reviews and personal data confidential and use them only for the Journal, in line with the <a href="${siteUrl_()}/policies/privacy/">Privacy Policy</a> and India's Digital Personal Data Protection Act, 2023.</p>
<h3>${j.schoolJournal ? 8 : 7}. Branding</h3><p>The Journal is presented as published by the Institution and "Hosted on ACRI Journals". It must not be presented as a journal published by ACRI.</p>
<h3>${j.schoolJournal ? 9 : 8}. Suspension and exit</h3><p>ACRI Journals may pause new publication in, or stop hosting, the Journal if it seriously breaches these terms, after giving the Institution notice and a chance to put things right. If hosting ends, the Institution receives its data, and articles already published remain online with their DOIs.</p>
<h3>${j.schoolJournal ? 10 : 9}. Governing law and signature</h3><p>This Agreement is governed by the laws of India, with exclusive jurisdiction of the courts at Ahmedabad, Gujarat. By typing your full name and selecting "I agree and sign", you sign it electronically.</p>`;
}

// ===== 11_Mailing.gs =====
/** Email lists, campaigns (newsletters, calls for papers, outreach), automations and unsubscribe handling.
 *
 *  Campaigns go through ZeptoMail by default (CAMPAIGN_PROVIDER = zepto) or Brevo (CAMPAIGN_PROVIDER = brevo).
 *  NOTE: ZeptoMail's terms bar bulk/marketing mail (Brevo: set BREVO_KEY and verify journals.acriindia.org
 *  there). Workflow emails (submissions, reviews, decisions, agreements) stay on ZeptoMail. */

const PRESETS = {
  cfp: { label: 'Call for Papers', kicker: 'Call for papers', cta: 'Submit your manuscript' },
  issue: { label: 'New Issue', kicker: 'New issue', cta: 'Read the issue' },
  article: { label: 'New Article Alert', kicker: 'Just published', cta: 'Read the article' },
  digest: { label: 'Research Digest', kicker: 'Latest research', cta: 'See all new articles' },
  announcement: { label: 'Announcement', kicker: 'Announcement', cta: 'Learn more' },
  event: { label: 'Event / Webinar', kicker: 'You are invited', cta: 'Register now' },
  outreach: { label: 'Personal outreach (plain)', kicker: '', cta: '' },
};
const AUTOMATION_TYPES = {
  new_article: 'Email subscribers when an article is published',
  new_issue: 'Email subscribers when an issue is published',
  digest: 'Send a digest of new articles every N days (if any)',
  recurring: 'Re-send a chosen campaign every N days (e.g. call for papers) until the end date',
  review_reminders: 'Automatic reminders to reviewers (invitation and due date)',
};

// ------------------------------------------------------------ lists & contacts
function listName_(list) { if (!list || list === 'network') return 'ACRI Journals (all journals)'; try { return journalRow_(list).name; } catch (e) { return list; } }
function contactRow_(email, list) { return all_('Contacts').find(c => c.email === email && c.list === list) || null; }

function public_subscribe(p) {
  const e = normEmail_(p.email), list = p.list || 'network';
  need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e), 'Please enter a valid email.');
  const ex = contactRow_(e, list);
  if (ex && ex.status === 'subscribed') return { ok: true };
  const t = ex ? ex.token : token_();
  if (ex) updateContact_(ex, { status: 'pending', updated: now_() });
  else insert_('Contacts', { email: e, name: p.name || '', list: list, status: 'pending', token: t, source: 'website ' + (p.source || ''), consent: 'double opt-in requested ' + now_(), tags: [], created: now_(), updated: now_(), sentCount: 0 });
  mailTemplate_('subscribe', e, { link: portalUrl_('email?t=' + t + '&confirm=1'), list: listName_(list) });
  return { ok: true };
}
function updateContact_(c, patch) {
  const s = sh_('Contacts'), h = SCHEMA.Contacts;
  const cur = s.getRange(c._row, 1, 1, h.length).getValues()[0];
  h.forEach((k, i) => { if (patch.hasOwnProperty(k)) cur[i] = encode_(k, patch[k]); });
  s.getRange(c._row, 1, 1, h.length).setValues([cur]);
  dbDirty_('Contacts');
}
/** Preference centre behind every email's unsubscribe link. */
function public_emailPrefs(p) {
  const c = all_('Contacts').find(x => x.token === p.t); need_(c && p.t, 'This link is invalid or has expired.');
  const rows = all_('Contacts').filter(x => x.email === c.email);
  const set = (row, st, note) => updateContact_(row, { status: st, updated: now_(), consent: (row.consent || '') + ' | ' + note + ' ' + now_() });
  if (p.op === 'confirm' && c.status !== 'subscribed') set(c, 'subscribed', 'confirmed');
  if (p.op === 'unsubscribe') set(c, 'unsubscribed', 'unsubscribed via link');
  if (p.op === 'unsubscribe_all') rows.forEach(r => set(r, 'unsubscribed', 'unsubscribed from all'));
  if (p.op === 'resubscribe') { const r = p.list ? (rows.find(x => x.list === p.list) || null) : c; if (r) set(r, 'subscribed', 'resubscribed'); }
  const fresh = all_('Contacts').filter(x => x.email === c.email);
  return { ok: true, email: c.email, current: c.list, lists: fresh.map(x => ({ list: x.list, name: listName_(x.list), status: x.status, token: x.token })) };
}
/** RFC 8058 one-click unsubscribe (mail clients POST to the List-Unsubscribe URL). */
function oneClickUnsub_(token) {
  const c = all_('Contacts').find(x => x.token === token);
  if (c) updateContact_(c, { status: 'unsubscribed', updated: now_(), consent: (c.consent || '') + ' | one-click unsubscribe ' + now_() });
}

function mail_lists(p, u) {
  need_(isGrowth_(u) || anyEic_(u), 'Not allowed.');
  const counts = {};
  all_('Contacts').forEach(c => { const k = c.list; counts[k] = counts[k] || { list: k, name: listName_(k), subscribed: 0, pending: 0, unsubscribed: 0, bounced: 0 }; counts[k][c.status] = (counts[k][c.status] || 0) + 1; });
  ['network'].concat(all_('Journals').map(j => j.slug)).forEach(k => { counts[k] = counts[k] || { list: k, name: listName_(k), subscribed: 0, pending: 0, unsubscribed: 0, bounced: 0 }; });
  return { ok: true, lists: Object.values(counts) };
}
function anyEic_(u) { return (u.roles.eic || []).length > 0 || (u.roles.jadmin || []).length > 0; }
function mailScope_(u, journal) { need_(isGrowth_(u) || (journal && isLead_(u, journal)), 'Only admins, or the EIC for their own journal, can manage email.'); }

function mail_contacts(p, u) {
  mailScope_(u, p.list !== 'network' ? p.list : null);
  const q = String(p.q || '').toLowerCase();
  return { ok: true, items: all_('Contacts').filter(c => (!p.list || c.list === p.list) && (!p.status || c.status === p.status) && (!q || (c.email + ' ' + c.name).toLowerCase().indexOf(q) >= 0)).slice(0, 500).map(c => ({ email: c.email, name: c.name, list: c.list, status: c.status, source: c.source, tags: c.tags || [], created: c.created, lastSent: c.lastSent, sentCount: c.sentCount })) };
}
/** Add contacts: one per line, "email" or "email, Name" or "Name <email>". */
function mail_import(p, u) {
  mailScope_(u, p.list !== 'network' ? p.list : null);
  need_(p.consent, 'Record how these people agreed to receive email (consent), e.g. "Conference attendees ICOY 2027, opted in on registration form".');
  const lines = String(p.text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const existing = {}; all_('Contacts').filter(c => c.list === p.list).forEach(c => existing[c.email] = c);
  const rows = []; let added = 0, skipped = 0, revived = 0;
  lines.forEach(l => {
    const m = l.match(/<([^>]+)>/); let email = m ? m[1] : l.split(/[,;\t]/)[0]; let name = m ? l.replace(m[0], '').replace(/[",]/g, '').trim() : (l.split(/[,;\t]/)[1] || '').trim();
    email = normEmail_(email); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { skipped++; return; }
    const ex = existing[email];
    if (ex) { if (ex.status === 'unsubscribed') { skipped++; return; } if (ex.status !== 'subscribed') { updateContact_(ex, { status: 'subscribed', updated: now_() }); revived++; } else skipped++; return; }
    existing[email] = true;
    rows.push(SCHEMA.Contacts.map(k => encode_(k, { email: email, name: name, list: p.list, status: 'subscribed', token: token_(), source: 'import by ' + u.email, consent: p.consent + ' (' + now_() + ')', tags: (p.tags || '').split(/[;,]/).map(s => s.trim()).filter(Boolean), created: now_(), updated: now_(), sentCount: 0 }[k])));
    added++;
  });
  if (rows.length) { dbDirty_('Contacts'); const s = sh_('Contacts'); s.getRange(s.getLastRow() + 1, 1, rows.length, SCHEMA.Contacts.length).setValues(rows); }
  return { ok: true, added: added, revived: revived, skipped: skipped, note: 'People who unsubscribed earlier were not re-added.' };
}
function mail_setContact(p, u) {
  mailScope_(u, p.list !== 'network' ? p.list : null);
  const c = contactRow_(normEmail_(p.email), p.list); need_(c, 'Contact not found.');
  if (p.remove) { dbDirty_('Contacts'); sh_('Contacts').deleteRow(c._row); return { ok: true }; }
  updateContact_(c, { status: p.status || c.status, name: p.name !== undefined ? p.name : c.name, updated: now_() });
  return { ok: true };
}

// ------------------------------------------------------------ campaigns
function mail_campaigns(p, u) {
  need_(isGrowth_(u) || anyEic_(u), 'Not allowed.');
  return { ok: true, presets: PRESETS, items: all_('Campaigns').filter(c => isGrowth_(u) || isLead_(u, c.journal)).map(c => ({ id: c.id, journal: c.journal, name: c.name, subject: c.subject, preset: c.preset, status: c.status, scheduledAt: c.scheduledAt, sentAt: c.sentAt, stats: c.stats || {}, updated: c.updated, audience: c.audience, sender: c.sender, preheader: c.preheader, content: c.content })).reverse() };
}
function mail_saveCampaign(p, u) {
  const c = p.campaign || {}; mailScope_(u, c.journal || null);
  need_(c.subject, 'Add a subject line.');
  need_(PRESETS[c.preset], 'Choose a design.');
  const row = { journal: c.journal || '', name: c.name || c.subject, subject: c.subject, preheader: c.preheader || '', preset: c.preset, content: c.content || {}, sender: c.sender || 'noreply', audience: c.audience || { lists: [c.journal || 'network'] }, updated: now_() };
  if (c.id) {
    const ex = find_('Campaigns', 'id', c.id); need_(ex, 'Campaign not found.');
    need_(['draft', 'template'].indexOf(ex.status) >= 0, 'Sent or scheduled campaigns cannot be edited. Duplicate it instead.');
    update_('Campaigns', 'id', c.id, row); return { ok: true, id: c.id };
  }
  const id = uid_('C');
  insert_('Campaigns', Object.assign(row, { id: id, status: c.status === 'template' ? 'template' : 'draft', createdBy: u.id, created: now_(), stats: {} }));
  return { ok: true, id: id };
}
function mail_preview(p, u) {
  const c = p.campaign || find_('Campaigns', 'id', p.id); need_(c, 'Campaign not found.');
  return { ok: true, html: renderCampaign_(c, { name: u.given, token: 'preview' }) };
}
function mail_test(p, u) {
  const c = find_('Campaigns', 'id', p.id); need_(c, 'Save the campaign first.'); mailScope_(u, c.journal || null);
  const r = campaignSend_([{ email: u.email, name: u.given, token: 'test' }], c);
  return { ok: r[0].ok, error: r[0].error, message: r[0].ok ? 'Test sent to ' + u.email : r[0].error };
}
function audienceOf_(c) {
  const lists = (c.audience && c.audience.lists) || [c.journal || 'network'];
  const tags = (c.audience && c.audience.tags) || [];
  const seen = {}, out = [];
  all_('Contacts').forEach(x => {
    if (x.status !== 'subscribed' || lists.indexOf(x.list) < 0 || seen[x.email]) return;
    if (tags.length && !(x.tags || []).some(t => tags.indexOf(t) >= 0)) return;
    seen[x.email] = 1; out.push({ email: x.email, name: x.name, token: x.token });
  });
  // People who unsubscribed from ALL lists are never emailed, even if listed elsewhere.
  return out;
}
function mail_audience(p, u) { const c = p.campaign || find_('Campaigns', 'id', p.id); return { ok: true, count: audienceOf_(c).length }; }
function mail_send(p, u) {
  const c = find_('Campaigns', 'id', p.id); need_(c, 'Campaign not found.'); mailScope_(u, c.journal || null);
  need_(c.status === 'draft', 'Only drafts can be sent.');
  need_(campaignProvider_() === 'brevo' ? prop_('BREVO_KEY') : (prop_('ZEPTO_CAMPAIGN_TOKEN') || prop_('ZEPTO_TOKEN')), campaignProvider_() === 'brevo' ? 'Set BREVO_KEY first.' : 'Set ZEPTO_TOKEN (or ZEPTO_CAMPAIGN_TOKEN) first.');
  const n = audienceOf_(c).length; need_(n, 'No subscribed contacts in the selected lists.');
  update_('Campaigns', 'id', c.id, { status: 'scheduled', scheduledAt: p.at || now_(), stats: { total: n, sent: 0, failed: 0 }, updated: now_() });
  return { ok: true, message: (p.at ? 'Scheduled for ' + p.at : 'Sending started') + ' · ' + n + ' recipients. Emails go out in batches every few minutes.' };
}
function mail_stop(p, u) {
  const c = find_('Campaigns', 'id', p.id); need_(c, 'Campaign not found.'); mailScope_(u, c.journal || null);
  need_(['scheduled', 'sending'].indexOf(c.status) >= 0, 'This campaign is not sending.');
  update_('Campaigns', 'id', c.id, { status: 'stopped', updated: now_() });
  return { ok: true };
}
function mail_duplicate(p, u) {
  const c = find_('Campaigns', 'id', p.id); need_(c, 'Campaign not found.'); mailScope_(u, c.journal || null);
  const id = uid_('C');
  insert_('Campaigns', { id: id, journal: c.journal, name: c.name + ' (copy)', subject: c.subject, preheader: c.preheader, preset: c.preset, content: c.content, sender: c.sender, audience: c.audience, status: 'draft', createdBy: u.id, created: now_(), updated: now_(), stats: {} });
  return { ok: true, id: id };
}

/** Every 5 minutes: start due campaigns and send the next batch. */
function campaignTick() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return;
  try {
    const t0 = Date.now();
    all_('Campaigns').forEach(c => {
      if (c.status === 'scheduled' && new Date(c.scheduledAt) <= new Date()) {
        const rec = audienceOf_(c);
        const rows = rec.map(r => SCHEMA.Queue.map(k => encode_(k, { id: uid_('Q'), campaignId: c.id, email: r.email, name: r.name, token: r.token, status: 'queued', ts: now_() }[k])));
        if (rows.length) { dbDirty_('Queue'); const s = sh_('Queue'); s.getRange(s.getLastRow() + 1, 1, rows.length, SCHEMA.Queue.length).setValues(rows); }
        update_('Campaigns', 'id', c.id, { status: 'sending', stats: { total: rows.length, sent: 0, failed: 0 } });
      }
    });
    const sending = all_('Campaigns').filter(c => c.status === 'sending' || c.status === 'stopped');
    if (!sending.length) return;
    const qs = sh_('Queue'), q = all_('Queue');
    sending.forEach(c => {
      const mine = q.filter(x => x.campaignId === c.id && x.status === 'queued');
      dbDirty_('Queue');
      if (c.status === 'stopped') { mine.forEach(x => qs.getRange(x._row, SCHEMA.Queue.indexOf('status') + 1).setValue('cancelled')); return; }
      const stats = c.stats || { total: 0, sent: 0, failed: 0 };
      for (let i = 0; i < mine.length && Date.now() - t0 < 240000; i += 40) {
        const batch = mine.slice(i, i + 40);
        const res = campaignSend_(batch, c);
        res.forEach((r, k) => {
          const x = batch[k];
          qs.getRange(x._row, SCHEMA.Queue.indexOf('status') + 1, 1, 3).setValues([[r.ok ? 'sent' : 'failed', r.error || '', now_()]]);
          r.ok ? stats.sent++ : stats.failed++;
        });
      }
      dbDirty_('Queue');
      const left = all_('Queue').filter(x => x.campaignId === c.id && x.status === 'queued').length;
      update_('Campaigns', 'id', c.id, { stats: stats, status: left ? 'sending' : 'sent', sentAt: left ? '' : now_() });
      if (!left) bumpContacts_(c);
    });
  } finally { lock.releaseLock(); }
}
function bumpContacts_(c) {
  const sent = {}; all_('Queue').filter(x => x.campaignId === c.id && x.status === 'sent').forEach(x => sent[x.email] = 1);
  all_('Contacts').forEach(x => { if (sent[x.email] && (c.audience.lists || []).indexOf(x.list) >= 0) updateContact_(x, { lastSent: now_(), sentCount: (Number(x.sentCount) || 0) + 1 }); });
}

function campaignProvider_() { return String(prop_('CAMPAIGN_PROVIDER', 'brevo')).toLowerCase() === 'zepto' ? 'zepto' : 'brevo'; }
function newsletterFrom_() { return prop_('NEWSLETTER_FROM', 'newsletter@' + mailDomain_()); }
/** Send through the campaign provider (ZeptoMail or Brevo). Returns [{ok, error}] in order. */
function campaignSend_(recipients, c) {
  const prov = campaignProvider_();
  const key = prov === 'brevo' ? prop_('BREVO_KEY') : (prop_('ZEPTO_CAMPAIGN_TOKEN') || prop_('ZEPTO_TOKEN'));
  if (!key) return recipients.map(() => ({ ok: false, error: prov === 'brevo' ? 'BREVO_KEY not set' : 'ZEPTO_TOKEN not set' }));
  const j = c.journal ? journalRow_(c.journal) : null;
  // Every campaign comes from the single newsletter address; only the display name changes per journal.
  const from = { email: newsletterFrom_(), name: j ? j.code + ' · ACRI Journals' : 'ACRI Journals' };
  const replyTo = j ? (c.sender === 'editor' ? j.editorEmail : j.officeEmail) : controllerEmail_();
  const api = ScriptApp.getService().getUrl();
  const reqs = recipients.map(r => {
    const unsub = api + '?lu=' + encodeURIComponent(r.token);
    if (prov === 'zepto') return { url: 'https://' + prop_('ZEPTO_HOST', 'api.zeptomail.in') + '/v1.1/email', method: 'post', muteHttpExceptions: true, contentType: 'application/json',
      headers: { Authorization: /^Zoho-enczapikey/i.test(key) ? key : 'Zoho-enczapikey ' + key, Accept: 'application/json' },
      payload: JSON.stringify({ from: { address: from.email, name: from.name }, to: [{ email_address: { address: r.email, name: r.name || undefined } }], reply_to: [{ address: replyTo }], subject: personalise_(c.subject, r), htmlbody: renderCampaign_(c, r),
        mime_headers: { 'List-Unsubscribe': '<' + unsub + '>, <mailto:' + replyTo + '?subject=unsubscribe>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }) };
    return { url: 'https://api.brevo.com/v3/smtp/email', method: 'post', muteHttpExceptions: true, contentType: 'application/json',
      headers: { 'api-key': key, accept: 'application/json' },
      payload: JSON.stringify({ sender: from, to: [{ email: r.email, name: r.name || undefined }], replyTo: { email: replyTo }, subject: personalise_(c.subject, r), htmlContent: renderCampaign_(c, r),
        headers: { 'List-Unsubscribe': '<' + unsub + '>, <mailto:' + replyTo + '?subject=unsubscribe>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }, tags: ['campaign', c.id] }) };
  });
  const res = UrlFetchApp.fetchAll(reqs);
  return res.map(x => x.getResponseCode() < 300 ? { ok: true } : { ok: false, error: x.getContentText().slice(0, 200) });
}
function personalise_(s, r) { return String(s || '').replace(/\{\{\s*name\s*\}\}/g, (r && r.name) ? r.name.split(' ')[0] : 'Colleague'); }

// ------------------------------------------------------------ campaign design (shared by preview and send)
function md_(t) {
  const e = esc_(t || '');
  return e.split(/\n{2,}/).map(block => {
    if (/^\s*[-•]\s/.test(block)) return '<ul style="margin:0 0 16px;padding-left:20px">' + block.split('\n').map(l => '<li style="margin:4px 0">' + l.replace(/^\s*[-•]\s/, '') + '</li>').join('') + '</ul>';
    return '<p style="margin:0 0 16px">' + block.replace(/\n/g, '<br>') + '</p>';
  }).join('').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" style="color:inherit">$1</a>');
}
function autoItems_(c) {
  const ct = c.content || {};
  if (['issue', 'digest', 'article'].indexOf(c.preset) < 0 || (ct.items && ct.items.length)) return ct.items || [];
  try {
    const idx = JSON.parse(UrlFetchApp.fetch(siteUrl_() + '/search/index.json', { muteHttpExceptions: true }).getContentText() || '[]');
    let list = idx.filter(a => !c.journal || a.j === c.journal);
    if (c.preset === 'issue' && ct.volume) list = list.filter(a => String(a.v) === String(ct.volume) && String(a.i) === String(ct.issue));
    if (c.preset === 'digest' && ct.since) list = list.filter(a => a.d >= ct.since);
    if (c.preset === 'article' && ct.articleUrl) list = list.filter(a => siteUrl_() + a.u === ct.articleUrl);
    return list.slice(0, Number(ct.limit) || 8).map(a => ({ title: a.t, meta: a.a + ' · ' + a.jc + ' · ' + a.ty, text: a.s.slice(0, 220) + (a.s.length > 220 ? '…' : ''), url: siteUrl_() + a.u }));
  } catch (e) { return []; }
}
function renderCampaign_(c, r) {
  const j = c.journal ? journalRow_(c.journal) : null;
  const accent = (j && j.accent) || '#0B2545', ct = c.content || {}, P = PRESETS[c.preset] || PRESETS.announcement;
  const api = ScriptApp.getService().getUrl();
  const prefs = portalUrl_('email?t=' + encodeURIComponent(r.token || ''));
  const unsub = portalUrl_('email?t=' + encodeURIComponent(r.token || '') + '&op=unsubscribe');
  const items = autoItems_(c);
  const cta = ct.ctaUrl || (c.preset === 'cfp' && j ? siteUrl_() + '/portal/#/submit?journal=' + j.slug : (j ? siteUrl_() + '/journals/' + j.slug + '/' : siteUrl_()));
  const font = "font-family:Inter,'Segoe UI',Arial,sans-serif";
  if (c.preset === 'outreach') {
    return '<!doctype html><html><body style="margin:0;background:#fff"><div style="max-width:620px;margin:0 auto;padding:28px 22px;' + font + ';font-size:15px;line-height:1.6;color:#15191E">' +
      (c.preheader ? '<div style="display:none;max-height:0;overflow:hidden">' + esc_(c.preheader) + '</div>' : '') +
      md_(personalise_(ct.body, r)) + (ct.signoff ? md_(ct.signoff) : '') +
      '<p style="margin-top:30px;border-top:1px solid #eee;padding-top:12px;font-size:12px;color:#8A939F">' + (j ? esc_(j.name) + ' · ' : '') + 'ACRI Journals · <a href="' + unsub + '" style="color:#8A939F">Unsubscribe</a></p></div></body></html>';
  }
  const dates = String(ct.dates || '').split('\n').map(l => l.split('|').map(s => s.trim())).filter(x => x[0]);
  return '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;background:#EEF1F5">' +
    (c.preheader ? '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + esc_(c.preheader) + '</div>' : '') +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1F5;padding:26px 10px"><tr><td align="center">' +
    '<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#fff;border-radius:12px;overflow:hidden">' +
    // header
    '<tr><td style="padding:22px 32px;border-bottom:1px solid #EEF0F3"><table role="presentation" width="100%"><tr><td style="color:#0B2545;line-height:1"><span style="font-family:Georgia,serif;font-weight:700;font-size:22px">ACRI</span><span style="display:inline-block;width:1px;height:17px;background:#1F7A4D;margin:0 10px;vertical-align:-2px"></span><span style="' + font + ';font-weight:700;font-size:10px;letter-spacing:.34em">JOURNALS</span></td>' +
    '<td align="right" style="' + font + ';font-size:12px;color:#5E6875">' + (j ? esc_(j.code) : '') + '</td></tr></table></td></tr>' +
    // hero
    '<tr><td style="background:' + accent + ';padding:38px 32px 34px;color:#fff">' +
    (P.kicker ? '<div style="' + font + ';font-size:11.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;opacity:.85;margin-bottom:12px">' + esc_(ct.kicker || P.kicker) + (j ? ' · ' + esc_(j.code) : '') + '</div>' : '') +
    '<div style="font-family:Georgia,serif;font-size:30px;line-height:1.2;font-weight:700">' + esc_(personalise_(ct.heading || c.subject, r)) + '</div>' +
    (ct.subheading ? '<div style="' + font + ';font-size:16px;line-height:1.5;margin-top:12px;opacity:.9">' + esc_(ct.subheading) + '</div>' : '') + '</td></tr>' +
    (ct.image ? '<tr><td><img src="' + esc_(ct.image) + '" width="640" style="display:block;width:100%;height:auto" alt=""></td></tr>' : '') +
    // body
    '<tr><td style="padding:30px 32px 8px;' + font + ';font-size:15.5px;line-height:1.65;color:#15191E">' + (ct.greeting !== false ? '<p style="margin:0 0 16px">Dear ' + esc_(personalise_('{{name}}', r)) + ',</p>' : '') + md_(personalise_(ct.body, r)) + '</td></tr>' +
    (dates.length ? '<tr><td style="padding:0 32px 10px"><table role="presentation" width="100%" style="border:1px solid #E2E5E9;border-radius:10px;' + font + ';font-size:14px">' + dates.map((d, i) => '<tr><td style="padding:11px 16px;color:#5E6875;' + (i ? 'border-top:1px solid #EEF0F3;' : '') + 'width:45%">' + esc_(d[0]) + '</td><td style="padding:11px 16px;font-weight:600;' + (i ? 'border-top:1px solid #EEF0F3;' : '') + '">' + esc_(d[1] || '') + '</td></tr>').join('') + '</table></td></tr>' : '') +
    (items.length ? '<tr><td style="padding:6px 32px 4px">' + items.map(it => '<table role="presentation" width="100%" style="border-top:1px solid #EEF0F3"><tr><td style="padding:16px 0"><a href="' + esc_(it.url) + '" style="font-family:Georgia,serif;font-size:18px;line-height:1.3;color:#15191E;text-decoration:none;font-weight:700">' + esc_(it.title) + '</a><div style="' + font + ';font-size:12.5px;color:#5E6875;margin-top:5px">' + esc_(it.meta || '') + '</div>' + (it.text ? '<div style="' + font + ';font-size:14px;color:#2F3742;margin-top:6px;line-height:1.55">' + esc_(it.text) + '</div>' : '') + '</td></tr></table>').join('') + '</td></tr>' : '') +
    (P.cta || ct.ctaLabel ? '<tr><td style="padding:14px 32px 30px"><a href="' + esc_(cta) + '" style="display:inline-block;background:' + accent + ';color:#fff;text-decoration:none;' + font + ';font-weight:600;font-size:15px;padding:13px 22px;border-radius:7px">' + esc_(ct.ctaLabel || P.cta) + ' →</a></td></tr>' : '') +
    (ct.signoff ? '<tr><td style="padding:0 32px 28px;' + font + ';font-size:15px;line-height:1.6;color:#15191E">' + md_(ct.signoff) + '</td></tr>' : '') +
    // footer
    '<tr><td style="background:#0B2545;padding:22px 32px;' + font + ';font-size:12px;line-height:1.6;color:#AEBACB">' +
    'You are receiving this because you subscribed to ' + esc_(listName_(c.journal || 'network')) + ' updates' + (j ? '' : '') + '.<br>' +
    '<a href="' + unsub + '" style="color:#fff">Unsubscribe</a> · <a href="' + prefs + '" style="color:#fff">Email preferences</a> · <a href="' + siteUrl_() + '/policies/email/" style="color:#fff">Email policy</a><br>' +
    'ACRI Journals · Part of ACRIVERSE · <a href="' + siteUrl_() + '" style="color:#AEBACB">' + siteUrl_().replace('https://', '') + '</a></td></tr>' +
    '</table></td></tr></table></body></html>';
}

// ------------------------------------------------------------ automations (enable / stop from the admin)
function automationsFor_(slug) { return all_('Automations').filter(a => a.journal === slug); }
function automationOn_(slug, type) { const a = all_('Automations').find(x => x.journal === slug && x.type === type); return a ? String(a.enabled) !== 'false' : type === 'review_reminders'; }
function seedAutomations_(slug) {
  [['review_reminders', true, ''], ['new_article', false, ''], ['new_issue', false, ''], ['digest', false, 30], ['recurring', false, 14]].forEach(([t, on, every]) => {
    if (all_('Automations').some(a => a.journal === slug && a.type === t)) return;
    insert_('Automations', { id: uid_('M'), journal: slug, type: t, name: AUTOMATION_TYPES[t], enabled: on, everyDays: every, campaignId: '', endDate: '', nextRun: '', lastRun: '', config: { includeNetwork: true }, updated: now_() });
  });
}
function mail_automations(p, u) {
  need_(isGrowth_(u) || anyEic_(u), 'Not allowed.');
  all_('Journals').forEach(j => seedAutomations_(j.slug)); seedAutomations_('network');
  return { ok: true, types: AUTOMATION_TYPES, items: all_('Automations').filter(a => isGrowth_(u) || isLead_(u, a.journal)).map(a => ({ id: a.id, journal: a.journal, type: a.type, name: a.name, enabled: String(a.enabled) !== 'false', everyDays: a.everyDays, campaignId: a.campaignId, endDate: a.endDate, nextRun: a.nextRun, lastRun: a.lastRun, config: a.config || {} })) };
}
function mail_saveAutomation(p, u) {
  const a = find_('Automations', 'id', p.id); need_(a, 'Automation not found.'); mailScope_(u, a.journal !== 'network' ? a.journal : null);
  const patch = { updated: now_() };
  if (p.enabled !== undefined) patch.enabled = !!p.enabled;
  if (p.everyDays !== undefined) patch.everyDays = Number(p.everyDays) || '';
  if (p.campaignId !== undefined) patch.campaignId = p.campaignId;
  if (p.endDate !== undefined) patch.endDate = p.endDate;
  if (p.config !== undefined) patch.config = p.config;
  if (patch.enabled && !a.nextRun && (a.type === 'digest' || a.type === 'recurring')) patch.nextRun = addDays_(0);
  if (a.type === 'recurring' && patch.enabled) need_(p.campaignId || a.campaignId, 'Choose the campaign to repeat.');
  update_('Automations', 'id', a.id, patch);
  return { ok: true };
}
function queueAuto_(journal, preset, subject, content, lists, delayMin) {
  const id = uid_('C');
  insert_('Campaigns', { id: id, journal: journal === 'network' ? '' : journal, name: '[auto] ' + subject, subject: subject, preheader: '', preset: preset, content: content, sender: 'noreply', audience: { lists: lists }, status: 'scheduled', scheduledAt: new Date(Date.now() + (delayMin || 0) * 60000).toISOString(), createdBy: 'automation', created: now_(), updated: now_(), stats: {} });
  return id;
}
/** Called when an article is published (after the site has had time to build). */
function onArticlePublished_(s) {
  if (!automationOn_(s.journal, 'new_article')) return;
  const a = all_('Automations').find(x => x.journal === s.journal && x.type === 'new_article'), j = journalRow_(s.journal);
  const lists = [s.journal].concat((a.config || {}).includeNetwork ? ['network'] : []);
  queueAuto_(s.journal, 'article', 'New in ' + j.code + ': ' + s.title, { heading: s.title, body: 'A new article has been published in ' + j.name + '.', articleUrl: articleUrl_(s), ctaUrl: articleUrl_(s), limit: 1 }, lists, 15);
}
function onIssuePublished_(journal, volume, issue, label) {
  if (!automationOn_(journal, 'new_issue')) return;
  const j = journalRow_(journal), a = all_('Automations').find(x => x.journal === journal && x.type === 'new_issue');
  queueAuto_(journal, 'issue', j.code + ' Volume ' + volume + ', Issue ' + issue + ' is out', { heading: 'Volume ' + volume + ', Issue ' + issue + (label ? ' · ' + label : ''), body: 'The new issue of ' + j.name + ' is now available, free to read.', volume: volume, issue: issue, ctaUrl: siteUrl_() + '/journals/' + journal + '/issue/' + volume + '/' + issue + '/', limit: 12 }, [journal].concat((a.config || {}).includeNetwork ? ['network'] : []), 15);
}
function automationsTick() {
  const today = today_();
  all_('Automations').forEach(a => {
    try {
      if (String(a.enabled) === 'false' || ['digest', 'recurring'].indexOf(a.type) < 0) return;
      if (a.endDate && String(a.endDate).slice(0, 10) < today) { update_('Automations', 'id', a.id, { enabled: false, updated: now_() }); return; }
      if (a.nextRun && String(a.nextRun).slice(0, 10) > today) return;
      const every = Number(a.everyDays) || 30;
      if (a.type === 'digest') {
        const since = a.lastRun ? String(a.lastRun).slice(0, 10) : addDays_(-every);
        const name = a.journal === 'network' ? 'ACRI Journals' : journalRow_(a.journal).code;
        const c = { journal: a.journal === 'network' ? '' : a.journal, preset: 'digest', content: { since: since, limit: 10 } };
        if (autoItems_(c).length) queueAuto_(a.journal, 'digest', 'New research from ' + name, { heading: 'New research from ' + name, body: 'Here are the articles published since ' + fmtD_(since) + '.', since: since, limit: 10 }, [a.journal], 0);
      }
      if (a.type === 'recurring' && a.campaignId) {
        const src = find_('Campaigns', 'id', a.campaignId);
        if (src) { const id = uid_('C'); insert_('Campaigns', { id: id, journal: src.journal, name: '[repeat] ' + src.name, subject: src.subject, preheader: src.preheader, preset: src.preset, content: src.content, sender: src.sender, audience: src.audience, status: 'scheduled', scheduledAt: now_(), createdBy: 'automation', created: now_(), updated: now_(), stats: {} }); }
      }
      update_('Automations', 'id', a.id, { lastRun: today, nextRun: addDays_(every) });
    } catch (e) { console.error('automation', a.id, e); }
  });
}

Object.assign(TEMPLATES, {
  subscribe: d => ['Please confirm your subscription', `<p>Please confirm that you would like to receive updates from <b>${esc_(d.list || 'ACRI Journals')}</b>: new articles, issues and calls for papers.</p>${btn_(d.link, 'Confirm subscription')}<p style="color:#5E6875;font-size:13px">If you did not sign up, ignore this email. You will not be subscribed.</p>`],
});

// ===== 12_Partners.gs =====
/** Partner registration: public application → admin approval → listed on /partners/. */

const PARTNER_TYPES = ['Academic partner', 'Indexing & archiving partner', 'Institutional partner', 'Industry partner', 'Media partner', 'Professional body'];

function public_partnerApply(p) {
  need_(p.name && p.contactName && /@/.test(p.contactEmail || ''), 'Please fill in the organisation name, contact person and email.');
  need_(p.agree === true, 'Please accept the partnership policy.');
  const rec = insert_('Partners', { id: uid_('P'), name: String(p.name).trim(), type: PARTNER_TYPES.indexOf(p.type) >= 0 ? p.type : PARTNER_TYPES[0], url: p.url || '', logoUrl: p.logoUrl || '', country: p.country || '', description: String(p.description || '').slice(0, 600),
    contactName: p.contactName, contactEmail: normEmail_(p.contactEmail), contactPhone: p.contactPhone || '', journals: p.journals || [], message: String(p.message || '').slice(0, 2000), status: 'pending', showOnSite: true, order: '', created: now_() });
  mailTemplate_('partner_received', rec.contactEmail, { name: p.contactName, org: rec.name });
  sendMail_(journalStaff_('', 'admin').map(x => x.email), 'New partner application: ' + rec.name, emailShell_('', '', '<p><b>' + esc_(rec.name) + '</b> (' + esc_(rec.type) + ') has applied to partner with ACRI Journals.</p>' + quote_(rec.message || rec.description) + btn_(portalUrl_('admin/partners'), 'Review application')));
  return { ok: true, message: 'Thank you. Your application has been received, and we will reply by email.' };
}

function partner_list(p, u) { need_(isGrowth_(u)); return { ok: true, types: PARTNER_TYPES, items: all_('Partners').map(x => { delete x._row; return x; }).reverse() }; }

function partner_save(p, u) {
  need_(isGrowth_(u));
  const x = p.partner || {}; need_(x.name, 'Name is required.');
  let rec = x.id ? find_('Partners', 'id', x.id) : null;
  const patch = {};
  ['name', 'type', 'url', 'logoUrl', 'country', 'description', 'contactName', 'contactEmail', 'contactPhone', 'order', 'note'].forEach(k => { if (x[k] !== undefined) patch[k] = x[k]; });
  if (x.showOnSite !== undefined) patch.showOnSite = !!x.showOnSite;
  if (x.journals !== undefined) patch.journals = x.journals;
  const prevStatus = rec ? rec.status : '';
  if (x.status) { patch.status = x.status; if (x.status !== prevStatus) { patch.decidedAt = now_(); patch.decidedBy = u.email; } }
  if (rec) rec = update_('Partners', 'id', rec.id, patch);
  else rec = insert_('Partners', Object.assign({ id: uid_('P'), status: 'approved', showOnSite: true, created: now_(), decidedAt: now_(), decidedBy: u.email }, patch));
  if (x.status && x.status !== prevStatus && rec.contactEmail && (x.status === 'approved' || x.status === 'rejected') && x.notify !== false)
    mailTemplate_(x.status === 'approved' ? 'partner_approved' : 'partner_rejected', rec.contactEmail, { name: rec.contactName || rec.name, org: rec.name, note: x.note || '' });
  publishPartners_();
  return { ok: true };
}
function publishPartners_() {
  if (!prop_('GITHUB_TOKEN')) return;
  const list = all_('Partners').filter(x => x.status === 'approved' && String(x.showOnSite) !== 'false')
    .sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99))
    .map(x => ({ name: x.name, type: x.type, url: x.url, logoUrl: x.logoUrl, country: x.country, description: x.description, journals: x.journals || [], since: String(x.decidedAt || x.created).slice(0, 4) }));
  ghCommit_([{ path: 'content/partners.json', text: JSON.stringify(list, null, 2) }], 'Partners updated');
}

Object.assign(TEMPLATES, {
  partner_received: d => ['We have received your partnership application', `<p>Dear ${esc_(d.name)},</p><p>Thank you for applying to partner with ACRI Journals on behalf of <b>${esc_(d.org)}</b>. Our team will review the application and reply within 15 working days.</p><p>You can read our <a href="${siteUrl_()}/policies/partners/">partnership policy</a> in the meantime.</p>`],
  partner_approved: d => ['Welcome, ACRI Journals partner', `<p>Dear ${esc_(d.name)},</p><p>We are delighted to confirm <b>${esc_(d.org)}</b> as a partner of ACRI Journals. Your organisation will be listed on our <a href="${siteUrl_()}/partners/">Partners page</a>.</p>${d.note ? quote_(d.note) : ''}<p>We look forward to working together.</p>`],
  partner_rejected: d => ['Your partnership application', `<p>Dear ${esc_(d.name)},</p><p>Thank you for your interest in partnering with ACRI Journals. After careful consideration, we are unable to take forward the application from <b>${esc_(d.org)}</b> at this time.</p>${d.note ? quote_(d.note) : ''}<p>We wish you every success.</p>`],
});

// ===== 13_BackIssues.gs =====
/** Back issues: bring previously published articles (e.g. IJBMRS Vol. 1–2) into ACRI Journals,
 *  edit them, and register new Zenodo DOIs that keep the ORIGINAL publication date and link the
 *  previous DOI (DataCite relation IsIdenticalTo). */

function biPath_(j, id) { return 'content/articles/' + j + '/' + id; }

function bi_list(p, u) {
  need_(isOffice_(u));
  const dir = gh_('get', '/contents/content/articles/' + p.journal + '?ref=' + prop_('GITHUB_BRANCH', 'main')) || [];
  let idx = [];
  try { idx = JSON.parse(UrlFetchApp.fetch(siteUrl_() + '/search/index.json', { muteHttpExceptions: true }).getContentText() || '[]'); } catch (e) { }
  const byId = {}; idx.forEach(a => { byId[(a.u.split('/fullarticle/')[1] || '').replace(/\/$/, '').toUpperCase()] = a; });
  const items = dir.filter(d => d.type === 'dir').map(d => { const a = byId[d.name] || {}; return { id: d.name, title: a.t || '', published: a.d || '', volume: a.v || '', issue: a.i || '', doi: a.doi || '', previousDoi: a.pd || '', live: !!a.t }; });
  items.sort((a, b) => String(b.id).localeCompare(String(a.id)));
  return { ok: true, items: items };
}
function bi_get(p, u) {
  need_(isOffice_(u));
  const raw = ghRead_(biPath_(p.journal, p.id) + '/article.json'); need_(raw, 'Article not found.');
  return { ok: true, article: JSON.parse(raw), body: ghRead_(biPath_(p.journal, p.id) + '/body.html') || '' };
}

/**
 * Save a back-issue article.
 *  - pdf (base64, optional): the original PDF, kept as the PDF of record.
 *  - docx (base64, optional): a Word version, converted to full-text HTML by the site build.
 *  At least one of these must exist for a new article.
 */
function bi_save(p, u) {
  need_(isOffice_(u));
  const a = p.article || {};
  need_(/^[A-Z0-9]+-\d{4}-\d{3,}$/.test(a.id || ''), 'Article ID must look like IJBMRS-2025-001.');
  need_(a.journal && a.title && a.published, 'Journal, title and original publication date are required.');
  need_((a.authors || []).length, 'Add at least one author.');
  const base = biPath_(a.journal, a.id);
  const existing = ghRead_(base + '/article.json');
  const prev = existing ? JSON.parse(existing) : {};
  const art = Object.assign({}, prev, a, { status: 'published', legacy: true, references: a.references || prev.references || [], info: Object.assign({}, prev.info || {}, a.info || {}) });
  if (!art.license) art.license = 'CC-BY-4.0';
  const files = [];
  if (p.docx) {
    // Let the build convert the Word file; keep original PDF as PDF of record if supplied.
    const meta = Object.assign({}, art, { frozenPdf: !!(p.pdf || prev.legacyPdf || prev.frozenPdf), legacyPdf: false });
    files.push({ path: 'content/incoming/' + a.id + '/meta.json', text: JSON.stringify(meta, null, 2) });
    files.push({ path: 'content/incoming/' + a.id + '/manuscript.docx', bytes: Utilities.base64Decode(p.docx) });
    if (p.pdf) files.push({ path: 'content/incoming/' + a.id + '/article.pdf', bytes: Utilities.base64Decode(p.pdf) });
  } else {
    need_(p.pdf || existing, 'Upload the original PDF (or a Word file) for a new article.');
    if (p.pdf) {
      // With converted full text, the original PDF stays the PDF of record (frozen); otherwise it is the only full text.
      if (prev.ingestedAt) { art.frozenPdf = true; art.legacyPdf = false; } else { art.legacyPdf = true; }
      files.push({ path: base + '/article.pdf', bytes: Utilities.base64Decode(p.pdf) });
    }
    files.push({ path: base + '/article.json', text: JSON.stringify(art, null, 2) });
    if (!existing) files.push({ path: base + '/body.html', text: '' });
  }
  ghCommit_(files, (existing ? 'Back issue updated: ' : 'Back issue added: ') + a.id);
  return { ok: true, message: 'Saved. The article will be live in 2–4 minutes.' };
}

/** Bulk add from CSV text (same columns as legacy/ijbmrs-template.csv). PDFs are fetched from their URLs. */
function bi_bulk(p, u) {
  need_(isOffice_(u));
  const rows = parseCsv_(p.csv || ''); need_(rows.length, 'No rows found. Include the header row.');
  const out = []; let batch = [];
  const flush = () => { if (batch.length) { ghCommit_(batch, 'Back issues: bulk import (' + batch.filter(f => /article.json$/.test(f.path)).length + ')'); batch = []; } };
  rows.forEach(r => {
    try {
      const journal = (r.journal || r.id.split('-')[0]).toLowerCase();
      const affMap = {};
      if (/\d=/.test(r.affiliations || '')) r.affiliations.split('|').forEach(s => { const i = s.indexOf('='); affMap[Number(s.slice(0, i).trim())] = s.slice(i + 1).trim(); });
      else if (r.affiliations) affMap[1] = r.affiliations;
      const authors = String(r.authors || '').split(';').map(s => s.trim()).filter(String).map((s, i) => {
        const m = s.match(/\[([\d,\s]+)\]/), affs = m ? m[1].split(',').map(Number) : (Object.keys(affMap).length ? [1] : []);
        const parts = s.replace(/\[.*?\]/, '').split(','), nm = parts[0].trim().split(/\s+/), family = nm.pop();
        return { given: nm.join(' '), family: family, degrees: (parts[1] || '').trim(), affiliations: affs, corresponding: i === 0 };
      });
      const art = { id: r.id, journal: journal, status: 'published', legacy: true, legacyPdf: true, type: r.type || 'Original Research', title: r.title, authors: authors,
        affiliations: Object.keys(affMap).map(k => ({ id: Number(k), name: affMap[k] })), abstract: r.abstract || '', keywords: (r.keywords || '').split(';').map(s => s.trim()).filter(String),
        published: r.published, volume: r.volume || '', issue: r.issue || '', firstPage: r.firstPage || '', lastPage: r.lastPage || '', doi: r.doi || '', license: r.license || 'CC-BY-4.0', references: [], info: {} };
      const base = biPath_(journal, r.id);
      batch.push({ path: base + '/article.json', text: JSON.stringify(art, null, 2) }, { path: base + '/body.html', text: '' });
      if (/^https?:/.test(r.pdf || '')) {
        const res = UrlFetchApp.fetch(r.pdf, { muteHttpExceptions: true, followRedirects: true });
        if (res.getResponseCode() === 200) batch.push({ path: base + '/article.pdf', bytes: res.getContent() });
        else throw new Error('PDF download failed (' + res.getResponseCode() + ')');
      }
      out.push({ id: r.id, ok: true });
      if (batch.length >= 15) flush();
    } catch (e) { out.push({ id: r.id, ok: false, error: String(e.message) }); }
  });
  flush();
  return { ok: true, results: out };
}
function parseCsv_(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const data = rows.filter(r => r.some(x => String(x).trim()));
  const h = (data.shift() || []).map(x => x.trim());
  return data.map(r => { const o = {}; h.forEach((k, i) => o[k] = String(r[i] || '').trim()); return o; });
}

/** Register a NEW DOI for a back-issue article on Zenodo, keeping the original publication date,
 *  and recording any previous DOI as an identical work. */
function bi_registerDoi(p, u) {
  need_(isOffice_(u));
  const base = biPath_(p.journal, p.id);
  const a = JSON.parse(ghRead_(base + '/article.json') || 'null'); need_(a, 'Article not found.');
  const j = journalRow_(p.journal);
  need_(!a.zenodo || p.force, 'This article already has a Zenodo DOI (' + a.doi + ').');
  const url = siteUrl_() + '/journals/' + a.journal + '/fullarticle/' + a.id.toLowerCase() + '/';
  const pdfUrl = siteUrl_() + '/journals/' + a.journal + '/articlepdf/' + a.id.toLowerCase() + '.pdf';
  const pdf = UrlFetchApp.fetch(pdfUrl, { muteHttpExceptions: true });
  need_(pdf.getResponseCode() === 200, 'The article PDF is not live yet (' + pdfUrl + '). Wait for the build and try again.');
  const old = a.previousDoi || a.doi || '';
  const abs = typeof a.abstract === 'string' ? '<p>' + a.abstract + '</p>' : abstractHtml_({ abstract: a.abstract });
  const rel = [{ identifier: url, relation: 'isIdenticalTo', resource_type: 'publication-article', scheme: 'url' }];
  if (old) rel.push({ identifier: old, relation: 'isIdenticalTo', resource_type: 'publication-article', scheme: 'doi' });
  const meta = {
    upload_type: 'publication', publication_type: 'article', title: a.title + (a.subtitle ? ': ' + a.subtitle : ''),
    creators: (a.authors || []).map(x => { const c = { name: x.family + ', ' + x.given }; const af = (x.affiliations || []).map(id => ((a.affiliations || []).find(f => f.id === id) || {}).name).filter(String)[0]; if (af) c.affiliation = af; if (x.orcid) c.orcid = x.orcid; return c; }),
    description: abs || a.title, publication_date: a.published, access_right: 'open', license: String(a.license || 'CC-BY-4.0').toLowerCase(),
    keywords: a.keywords || [], journal_title: j.name, journal_volume: String(a.volume || ''), journal_issue: String(a.issue || ''),
    journal_pages: a.firstPage ? a.firstPage + (a.lastPage ? '-' + a.lastPage : '') : (a.elocator || ''), related_identifiers: rel,
    notes: 'Originally published ' + a.published + ' in ' + j.name + (old ? ' (DOI ' + old + ')' : '') + '. Archived by ACRI Journals.',
  };
  meta.publisher = zenodoPublisher_();
  // An unfinished draft from an earlier attempt is reused, so a failed try does not leave stray drafts on Zenodo.
  let dep = null;
  if (a.zenodoDraft) { try { const d = zen_('get', '/deposit/depositions/' + a.zenodoDraft); if (!d.submitted) dep = d; } catch (e) { } }
  if (!dep) {
    dep = zen_('post', '/deposit/depositions', { metadata: { upload_type: 'publication', publication_type: 'article', title: meta.title, creators: meta.creators, description: meta.description, access_right: 'open', license: meta.license } });
    a.zenodoDraft = String(dep.id);
    try { ghCommit_([{ path: base + '/article.json', text: JSON.stringify(a, null, 2) }], 'Zenodo draft: ' + a.id); } catch (e) { }
  }
  dep = zenodoPublishDep_(dep, a.id + '.pdf', pdf.getContent(), meta);
  delete a.zenodoDraft;
  try { zenodoCommunity_(dep.record_id || dep.id); } catch (e) { }
  if (p.makePrimary !== false) { if (old && old !== dep.doi) a.previousDoi = old; a.doi = dep.doi; }
  else a.additionalDoi = dep.doi;
  a.zenodo = String(dep.id); a.originalPublished = a.originalPublished || a.published;
  ghCommit_([{ path: base + '/article.json', text: JSON.stringify(a, null, 2) }], 'DOI registered: ' + a.id + ' → ' + dep.doi);
  return { ok: true, doi: dep.doi, previousDoi: a.previousDoi || '', url: (dep.links && (dep.links.record_html || dep.links.html)) || '' };
}

// ===== 14_Indexing.gs =====
/** ISSN & indexing readiness.
 *  For every journal the system checks the ISSN India (NSL, CSIR-NIScPR) rules, the DOAJ / COPE-OASPA-WAME
 *  Principles of Transparency (v5), Google Scholar, Web of Science (ESCI) and Scopus expectations.
 *  Automatic checks read live data (board, issues, articles, site config); the rest are manual ticks.
 *  When a journal without an ISSN passes, it becomes "Ready for ISSN application" and admins are emailed. */

const ISSN_STAGES = { not_applied: 'Not applied', ready: 'Ready to apply', applied: 'Applied', verification: 'EB verification mails sent', provisional: 'Provisional ISSN assigned', assigned: 'Assigned (confirmed)', not_applicable: 'Not applicable' };
/** Free / personal email providers. These are not accepted as an institutional email (ISSN India and indexers ask for institutional addresses). */
const PERSONAL_DOMAINS = ['gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in', 'yahoo.co.uk', 'ymail.com', 'rocketmail.com', 'hotmail.com', 'hotmail.co.uk', 'outlook.com', 'outlook.in', 'live.com', 'live.in', 'msn.com', 'rediffmail.com', 'rediff.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me', 'zoho.com', 'zohomail.com', 'zohomail.in', 'yandex.com', 'yandex.ru', 'mail.com', 'gmx.com', 'gmx.net', 'tutanota.com', 'tuta.io', 'fastmail.com', 'inbox.com', 'qq.com', '163.com', '126.com', 'sify.com', 'indiatimes.com', 'hey.com'];
const PERSONAL_MAIL = { test: (e) => PERSONAL_DOMAINS.indexOf(String(e || '').trim().toLowerCase().split('@').pop()) >= 0 };
function instEmailOk_(e) { e = String(e || '').trim(); if (!e) return; need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e), 'Institutional email is not valid.'); need_(!PERSONAL_MAIL.test(e), 'Please give your institutional email (for example name@university.edu). Personal addresses such as ' + e.split('@').pop() + ' cannot be used here; they are not accepted by ISSN India and indexing services.'); }

function siteConfig_() {
  const c = CacheService.getScriptCache(), hit = c.get('SITECFG'); if (hit) return JSON.parse(hit);
  let cfg = {}; try { cfg = JSON.parse(ghRead_('config/site.json') || '{}'); } catch (e) { }
  c.put('SITECFG', JSON.stringify(cfg), 600); return cfg;
}
function liveIndex_() {
  try { return JSON.parse(UrlFetchApp.fetch(siteUrl_() + '/search/index.json', { muteHttpExceptions: true }).getContentText() || '[]'); } catch (e) { return []; }
}
function boardMembers_(slug) {
  const users = {}; all_('Users').forEach(u => users[u.id] = u);
  return activeAppointments_(slug).map(a => Object.assign({ role: a.role }, users[a.userId] || {}));
}
function isAnnual_(freq) { return /annual/i.test(freq || '') && !/bi|semi|tri/i.test(freq || ''); }

/** Build every checklist for a journal. Each item: {key, label, ok, auto, detail, required} */
function readiness_(slug) {
  const j = journalRow_(slug), cfg = siteConfig_(), man = j.readinessManual || {};
  const eb = boardMembers_(slug), idx = liveIndex_().filter(a => a.j === slug);
  let issues = []; try { issues = JSON.parse(ghRead_('content/journals/' + slug + '/issues.json') || '[]'); } catch (e) { }
  const byIssue = {}; idx.forEach(a => { if (a.v) { const k = a.v + '-' + a.i; byIssue[k] = (byIssue[k] || 0) + 1; } });
  const firstIssueN = Object.keys(byIssue).length ? byIssue[Object.keys(byIssue).sort()[0]] : 0;
  const minArticles = isAnnual_(j.frequency) ? 10 : 5;
  const international = (j.scopeType || '') === 'international' || /international/i.test(j.name);
  const foreign = eb.filter(m => m.country && !/^india$/i.test(String(m.country).trim()));
  const complete = eb.filter(m => m.designation && m.affiliation && m.instAddress && (m.instEmail || m.email) && !PERSONAL_MAIL.test(m.instEmail || m.email));
  const withProfile = eb.filter(m => /^https?:\/\//.test(m.profileUrl || ''));
  const hasAddr = !!String(cfg.publisherAddress || '').trim(), hasPhone = !!String(cfg.publisherPhone || '').trim();
  const pct = (n) => idx.length ? Math.round(100 * n / idx.length) : 0;
  const withAbs = idx.filter(a => a.s && a.s.length > 50).length, withKw = idx.filter(a => a.k).length, withDoi = idx.filter(a => a.doi).length;
  const skipped = issues.filter(i => i.published === false);
  const issnAssigned = !!(j.issnOnline || j.issn);
  const A = (key, label, ok, detail, required) => ({ key, label, ok: !!ok, auto: true, detail: detail || '', required: required !== false });
  const M = (key, label, detail, required) => ({ key, label, ok: !!man[key], auto: false, detail: detail || '', required: required !== false });

  const issn = issnAssigned ? [
    A('issn_shown', 'ISSN shown on the journal website and on every article PDF', true),
    M('issn_url_informed', 'ISSN India informed of the new website URL and publisher details (email from the journal\'s official address to issnindia.niscpr@csir.res.in)', 'Required whenever the URL, publisher or editorial board changes'),
    M('issn_confirmed', 'ISSN record confirmed on the international ISSN portal (portal.issn.org)'),
  ] : [
    A('eb5', 'At least 5 Editorial Board members appointed and signed', eb.length >= 5, eb.length + ' active'),
    A('eb_details', 'Every EB member has designation, institution, full postal address and an institutional email (not Gmail/Yahoo etc.)', eb.length >= 5 && complete.length === eb.length, complete.length + ' of ' + eb.length + ' complete'),
    A('eb_profiles', 'Institutional profile links for at least 5 EB members (sent to the ISSN office by email)', withProfile.length >= 5, withProfile.length + ' with links'),
    international ? A('eb_international', 'International journal: some EB members from reputed institutions abroad', foreign.length >= 2, foreign.length + ' outside India') : null,
    M('eb_senior', 'EB members are senior faculty / experts (no students or research fellows)'),
    A('first_issue', 'First issue published with at least ' + minArticles + ' original articles', firstIssueN >= minArticles, firstIssueN + ' in first issue'),
    A('publisher_address', 'Publisher name and complete postal address in India shown on the website', hasAddr, hasAddr ? '' : 'Set publisherAddress in config/site.json'),
    A('contact', 'Journal email and phone shown on the website', hasPhone, hasPhone ? '' : 'Set publisherPhone in config/site.json'),
    A('particulars', 'Journal particulars, aims & scope, author guidelines, review and plagiarism policy on the journal page', true),
    A('archive', 'Archive page with each article separately hyperlinked to its own PDF', true),
    A('biblio', 'Journal name, volume, issue, date and page numbers on each article', true),
    M('institution_link', 'Journal linked from the publisher\'s main website (e.g. "Publications → Journals" on acriindia.org)'),
    M('title_unique', 'Title checked against the ISSN India and international registers (no duplicate)'),
    M('address_proof', 'Self-attested address proof of the applicant/publisher ready (Aadhaar, Voter ID, driving licence or passport)'),
    M('plagiarism', 'All published articles checked for plagiarism per UGC guidelines'),
    M('eb_briefed', 'EB members told to expect, and answer within 3 days, a verification email from the ISSN office'),
  ].filter(Boolean);

  const doaj = [
    A('d_issn', 'Has an ISSN (online)', issnAssigned),
    A('d_https', 'Official website on HTTPS with secondary sites redirecting to it', true),
    A('d_license', 'Open licence (CC) shown on HTML and PDF of every article; copyright holder stated', true),
    A('d_policies', 'Published policies: peer review, ethics, AI, authorship, conflicts, data, corrections, appeals, plagiarism, research ethics, advertising, preservation', true),
    A('d_eb', 'Editorial board with full names and affiliations (at least 5)', eb.length >= 5, eb.length + ' members'),
    A('d_owner', 'Ownership, management and full business address shown', hasAddr),
    A('d_fees', 'Author fees clearly stated (or clearly "no fees")', cfg.fees && cfg.fees.confirmed, cfg.fees && cfg.fees.confirmed ? '' : 'Confirm fees in config/site.json → fees.confirmed'),
    A('d_dates', 'Publication date (and received/accepted where available) on every article', true),
    A('d_preservation', 'Long-term preservation separate from the website (Zenodo)', true),
    M('d_history', 'Publishing history meets DOAJ\'s current minimum (see doaj.org/apply/guide)'),
    M('d_schedule', 'Publishing to the stated schedule' + (skipped.length ? ' (note: ' + skipped.map(i => 'Vol ' + i.volume + ' Issue ' + i.issue).join(', ') + ' skipped; explain on the site)' : ''), '', true),
  ];
  const wos = [
    A('w_issn', 'ISSN', issnAssigned),
    A('w_doi', 'DOIs on articles', withDoi === idx.length && idx.length > 0, pct(withDoi) + '% of articles'),
    A('w_abs', 'English title, abstract and keywords on every article', withAbs === idx.length && withKw === idx.length && idx.length > 0, pct(withAbs) + '% abstracts, ' + pct(withKw) + '% keywords'),
    A('w_board', 'Editorial board with affiliations publicly listed', eb.length >= 5),
    A('w_timely', 'Issues published on time, no skipped issues', !skipped.length, skipped.length ? skipped.length + ' skipped issue(s)' : ''),
    M('w_refs', 'Full reference lists in Roman script on every article (add references to back-issue metadata)'),
    M('w_diversity', 'Author and board diversity beyond one institution or region'),
    M('w_ethics', 'Ethics, peer-review and misconduct processes followed in practice (and documented)'),
    M('w_content', 'Scholarly content consistent with the stated scope'),
  ];
  const scopus = [
    A('s_issn', 'ISSN', issnAssigned),
    A('s_abs', 'English abstracts and titles', withAbs === idx.length && idx.length > 0, pct(withAbs) + '%'),
    M('s_history', 'At least two years of regular publishing'),
    M('s_refs', 'References in Roman script'),
    M('s_ethics', 'Publicly available publication ethics and malpractice statement (done: /policies/ethics/)'),
    M('s_cited', 'Articles are being cited in other Scopus-indexed journals'),
  ];
  const scholar = [
    A('g_meta', 'Highwire/citation meta tags, abstract on each article page, PDF link', true),
    A('g_sitemap', 'Sitemap and browse pages (issues, archive)', true),
    M('g_console', 'Site verified in Google Search Console and sitemap submitted'),
    M('g_request', 'Google Scholar inclusion request sent'),
  ];
  const score = (l) => ({ done: l.filter(x => x.ok).length, total: l.length, ready: l.filter(x => x.required).every(x => x.ok) });
  return { slug: slug, name: j.name, code: j.code, issnStatus: (j.issnStatus || {}).online || (issnAssigned ? 'assigned' : 'not_applied'), issnOnline: j.issnOnline || j.issn || '', issnApp: j.issnApp || {},
    lists: { issn: { title: issnAssigned ? 'ISSN (assigned): keeping it valid' : 'ISSN India: online ISSN application', items: issn, score: score(issn) },
      doaj: { title: 'DOAJ (COPE/OASPA/WAME Principles v5)', items: doaj, score: score(doaj) },
      scholar: { title: 'Google Scholar', items: scholar, score: score(scholar) },
      wos: { title: 'Web of Science: ESCI', items: wos, score: score(wos) },
      scopus: { title: 'Scopus', items: scopus, score: score(scopus) } },
    stats: { articles: idx.length, issues: Object.keys(byIssue).length, eb: eb.length, foreignEb: foreign.length } };
}

function idx_readiness(p, u) { need_(isGrowth_(u) || isLead_(u, p.journal), 'Not allowed.'); return { ok: true, r: readiness_(p.journal), stages: ISSN_STAGES }; }
function idx_tick(p, u) {
  need_(isGrowth_(u) || isLead_(u, p.journal), 'Not allowed.');
  const r = find_('Journals', 'slug', p.journal); const json = Object.assign({}, r.json || {});
  json.readinessManual = Object.assign({}, json.readinessManual || {}, { [p.key]: !!p.ok });
  update_('Journals', 'slug', p.journal, { json: json, updated: now_() }); CacheService.getScriptCache().remove('J:' + p.journal);
  return { ok: true };
}

/** Prefilled values for the ISSN India online form, and the enclosures/email the office needs. */
function idx_issnPack(p, u) {
  need_(isGrowth_(u), 'Not allowed.');
  const j = journalRow_(p.journal), cfg = siteConfig_(), eb = boardMembers_(p.journal);
  const url = siteUrl_() + '/journals/' + j.slug + '/';
  const form = [
    ['Tell us about your publication', 'New title'],
    ['Title', j.name], ['Year (starting year of the online format)', String(j.startYear || j.since || '')],
    ['Frequency', j.frequency || ''], ['Format', 'Online'], ['RNI Number', 'Not applicable (academic journal; exempt under PRP Act 2023)'],
    ['Publication URL', url], ['Username/password required?', 'No: open access'],
    ['Subject', j.subjectArea || (j.subjects || [])[0] || ''], ['Language', (j.languages || ['English']).join(', ')],
    ['Owner name / applicant person', cfg.issnApplicant || ''], ['Publisher name', cfg.publisherName || CFG.LEGAL_ENTITY],
    ['Mobile', cfg.publisherPhone || ''], ['E-mail', j.officeEmail], ['Publisher address', cfg.publisherStreet || cfg.publisherAddress || ''],
    ['Town/City', cfg.publisherCity || ''], ['State', cfg.publisherState || ''], ['Pin code', cfg.publisherPin || ''],
    ['Additional information', j.name + ' is an open-access, double-blind peer-reviewed ' + (j.frequency || '').toLowerCase() + ' journal published by ' + (cfg.publisherName || CFG.LEGAL_ENTITY) + '. Editorial board: ' + url + 'editorial-board/ · Archive: ' + url + 'archive/'],
  ];
  const profiles = eb.map(m => '• ' + (m.given + ' ' + m.family).trim() + ', ' + (m.designation || '') + ', ' + (m.affiliation || '') + ' (' + (m.instEmail || m.email) + '): ' + (m.profileUrl || 'PROFILE LINK MISSING')).join('\n');
  const email = 'To: issnindia.niscpr@csir.res.in\nFrom: ' + j.officeEmail + '\nSubject: Institutional profile links of Editorial Board members: ' + j.name + ' (online ISSN application)\n\nDear Sir/Madam,\n\nWith reference to our online ISSN application for "' + j.name + '" (' + url + '), please find below the institutional profile links of our Editorial Board members:\n\n' + profiles + '\n\nPublisher: ' + (cfg.publisherName || '') + ', ' + (cfg.publisherAddress || '') + '\n\nYours faithfully,\nEditorial Office, ' + j.name;
  const enclosures = ['Printout of the submitted online application form, signed', 'Self-attested address proof of the applicant/publisher (Aadhaar, Voter ID, driving licence or passport)', 'Covering letter on letterhead with the journal URL', 'Post to: The Head, National Science Library, ISSN National Centre India, c/o CSIR-NIScPR, 14 Satsang Vihar Marg, New Delhi 110067'];
  return { ok: true, form: form, email: email, enclosures: enclosures, applyUrl: 'https://nsl.niscpr.res.in/', statusUrl: 'https://nsl.niscpr.res.in/' };
}

/** Move the ISSN workflow forward. stage: applied | verification | provisional | assigned | not_applied */
function idx_issnStage(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const r = find_('Journals', 'slug', p.journal); const json = Object.assign({}, r.json || {});
  json.issnStatus = Object.assign({}, json.issnStatus || {}, { online: p.stage });
  json.issnApp = Object.assign({}, json.issnApp || {}, p.app || {});
  json.issnApp[p.stage + 'On'] = today_();
  if ((p.stage === 'provisional' || p.stage === 'assigned') && p.issn) { need_(/^\d{4}-\d{3}[\dX]$/.test(p.issn), 'ISSN must look like 1234-567X.'); json.issnOnline = p.issn; json.issn = p.issn; json.eissn = p.issn; }
  update_('Journals', 'slug', p.journal, { json: json, updated: now_() }); CacheService.getScriptCache().remove('J:' + p.journal);
  const j = journalRow_(p.journal);
  if (p.stage === 'applied') boardMembers_(p.journal).forEach(m => mailTemplate_('issn_eb_notice', m.instEmail || m.email, { name: m.given, journal: j.name }, { journal: p.journal }));
  if ((p.stage === 'provisional' || p.stage === 'assigned') && prop_('GITHUB_TOKEN')) ghCommit_([{ path: 'content/journals/' + p.journal + '/journal.json', text: JSON.stringify(json, null, 2) }], 'ISSN ' + p.stage + ': ' + json.code + ' ' + (p.issn || ''));
  return { ok: true };
}

/** Daily: flag journals that have become ready, and remind about provisional ISSN confirmation. */
function issnTick() {
  all_('Journals').forEach(r => {
    try {
      const j = journalRow_(r.slug), st = (j.issnStatus || {}).online || (j.issnOnline ? 'assigned' : 'not_applied');
      if (st === 'not_applied') {
        const rd = readiness_(r.slug);
        if (rd.lists.issn.score.ready) {
          const json = Object.assign({}, r.json || {}); json.issnStatus = Object.assign({}, json.issnStatus || {}, { online: 'ready' });
          update_('Journals', 'slug', r.slug, { json: json }); CacheService.getScriptCache().remove('J:' + r.slug);
          sendMail_(journalStaff_('', 'admin').map(x => x.email), j.code + ' is ready for its ISSN application', emailShell_(j.accent, j.name, '<p><b>' + esc_(j.name) + '</b> now meets every ISSN India requirement we can check.</p><p>Open the prefilled ISSN application pack in the portal, submit the online form at nsl.niscpr.res.in, and post the signed printout with the enclosures.</p>' + btn_(portalUrl_('admin/indexing?j=' + r.slug), 'Open ISSN application pack', j.accent)));
        }
      }
    } catch (e) { console.error('issnTick', r.slug, e); }
  });
}
/** Called when an issue is published: provisional ISSNs are confirmed only after the next issue is reported. */
function onIssueForIssn_(journal, volume, issue) {
  const j = journalRow_(journal);
  if (((j.issnStatus || {}).online) !== 'provisional') return;
  const url = siteUrl_() + '/journals/' + journal + '/issue/' + volume + '/' + issue + '/';
  sendMail_(journalStaff_('', 'admin').map(x => x.email), 'Action: send ISSN confirmation letter for ' + j.code, emailShell_(j.accent, j.name, '<p>A new issue of ' + esc_(j.name) + ' (Vol ' + volume + ', Issue ' + issue + ') is published. ISSN India confirms a provisional ISSN only after the next issue is reported.</p><p>Send this from <b>' + esc_(j.officeEmail) + '</b> to issnindia.niscpr@csir.res.in:</p>' + quote_('Subject: Request for confirmation of provisional ISSN ' + (j.issnOnline || '') + ': ' + j.name + '\n\nDear Sir/Madam,\n\nWe are pleased to inform you that the next issue of "' + j.name + '" (e-ISSN ' + (j.issnOnline || '') + '), Volume ' + volume + ', Issue ' + issue + ', has been published at:\n' + url + '\n\nWe request you to kindly confirm the ISSN.\n\nYours faithfully,\nEditorial Office, ' + j.name) + '<p>Then mark the ISSN as confirmed in the portal once the record appears on portal.issn.org.</p>'));
}

/** Logo upload: kind = logo | mark | logo-white | mark-white; png or svg. Empty data removes it (back to generated). */
function adm_logo(p, u) {
  need_(isOffice_(u) || (isLead_(u, p.journal) && (journalRow_(p.journal) || {}).partner), 'Not allowed.');
  need_(['logo', 'mark', 'logo-white', 'mark-white', 'inst'].indexOf(p.kind) >= 0, 'Unknown logo type.');
  const ext = /svg/i.test(p.mime || p.name || '') ? 'svg' : 'png', base = 'content/journals/' + p.journal + '/' + p.kind;
  const files = p.data ? [{ path: base + '.' + ext, bytes: Utilities.base64Decode(p.data) }] : [{ path: base + '.png', delete: true }];
  if (p.data && ext === 'png') files.push({ path: base + '.svg', delete: true });
  ghCommit_(files, (p.data ? 'Logo uploaded: ' : 'Logo removed: ') + p.journal + ' ' + p.kind);
  if (p.kind === 'inst') { const r = find_('Journals', 'slug', p.journal); if (r) { update_('Journals', 'slug', p.journal, { json: Object.assign({}, r.json, { instLogo: !!p.data }) }); CacheService.getScriptCache().remove('J:' + p.journal); } }
  return { ok: true, message: 'Saved. The website updates in a few minutes.' };
}

Object.assign(TEMPLATES, {
  issn_eb_notice: d => [`Please watch for an ISSN verification email: ${d.journal}`, `<p>Dear ${esc_(d.name)},</p><p>We have applied to the ISSN National Centre India (National Science Library, CSIR-NIScPR) for an ISSN for <b>${esc_(d.journal)}</b>, on whose Editorial Board you serve.</p><p>The ISSN office may email some Editorial Board members to verify their membership. <b>If you receive such an email, please reply within 3 days</b>, otherwise the application can be declined. Please also check your spam folder.</p><p>Thank you for your support.</p>`],
});

// ===== 15_Messages.gs =====
/** Contact messages for the journal office (controller) and Editors-in-Chief.
 *  Sent from the website's contact form, stored in the "Messages" sheet and handled in the portal
 *  (Admin → Messages). They are NOT emailed to the office or the EIC. Only the reply to the sender goes by email. */

const MSG_TO = { office: 'Journal office', eic: 'Editor-in-Chief' };

function public_contact(p) {
  if (String(p.website || '').trim()) return { ok: true, ref: 'MSG' }; // spam trap
  const email = normEmail_(p.email), name = String(p.name || '').trim(), subject = String(p.subject || '').trim(), body = String(p.body || '').trim();
  need_(name.length >= 2, 'Please enter your name.');
  need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Please enter a valid email address.');
  need_(subject.length >= 3, 'Please add a subject.');
  need_(body.length >= 10, 'Please write your message.');
  const journal = String(p.journal || '');
  if (journal) need_(find_('Journals', 'slug', journal), 'Unknown journal.');
  const c = CacheService.getScriptCache(), k = 'CT:' + email, n = Number(c.get(k) || 0);
  need_(n < 5, 'You have sent several messages in a short time. Please wait an hour and try again.');
  c.put(k, String(n + 1), 3600);
  const id = 'MSG-' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyMMdd') + '-' + uid_().slice(0, 5).toUpperCase();
  insert_('Messages', { id: id, journal: journal, to: MSG_TO[p.to] ? p.to : 'office', name: name.slice(0, 120), email: email, role: String(p.role || '').slice(0, 40), msId: String(p.msId || '').trim().slice(0, 40),
    subject: subject.slice(0, 200), body: body.slice(0, 5000), status: 'new', created: now_(), meta: String(p.page || '').slice(0, 200) });
  return { ok: true, ref: id };
}

/** Who sees which messages: admins (the journal office / controller) see everything;
 *  an Editor-in-Chief sees messages addressed to the EIC of their own journal(s). */
function canSeeMsg_(u, m) { return isOffice_(u) || (m.to === 'eic' && m.journal && isLead_(u, m.journal)); }
function msgView_(m) { const o = Object.assign({}, m); delete o._row; o.toLabel = MSG_TO[m.to] || m.to; return o; }

function msg_list(p, u) {
  need_(isOffice_(u) || anyEic_(u), 'Not allowed.');
  const items = all_('Messages').filter(m => canSeeMsg_(u, m) && (!p.status || (p.status === 'open' ? m.status !== 'closed' : m.status === p.status)) && (!p.journal || m.journal === p.journal));
  return { ok: true, items: items.map(msgView_).reverse(), unread: items.filter(m => m.status === 'new').length };
}
function msg_count_(u) {
  if (!(isOffice_(u) || anyEic_(u))) return 0;
  try { return all_('Messages').filter(m => m.status === 'new' && canSeeMsg_(u, m)).length; } catch (e) { return 0; }
}

/** op: read | close | reopen | note | reply | forward (office → EIC) */
function msg_update(p, u) {
  const m = find_('Messages', 'id', p.id); need_(m && canSeeMsg_(u, m), 'Message not found.');
  const patch = {};
  if (p.op === 'read' && m.status === 'new') Object.assign(patch, { status: 'read', readAt: now_(), readBy: u.email });
  if (p.op === 'close') patch.status = 'closed';
  if (p.op === 'reopen') patch.status = 'read';
  if (p.op === 'note') patch.note = String(p.note || '').slice(0, 2000);
  if (p.op === 'forward') { need_(isOffice_(u) && m.journal, 'Choose a journal for this message first.'); Object.assign(patch, { to: 'eic', status: 'new', note: ((m.note || '') + '\n[' + today_() + '] Passed to the Editor-in-Chief by ' + u.email).trim() }); }
  if (p.op === 'journal') { need_(isOffice_(u), 'Not allowed.'); patch.journal = p.journal || ''; }
  if (p.op === 'reply') {
    const text = String(p.reply || '').trim(); need_(text.length >= 5, 'Write your reply.');
    const j = m.journal ? journalRow_(m.journal) : null;
    const who = m.to === 'eic' ? 'Editor-in-Chief' + (j ? ', ' + j.name : '') : 'Editorial Office' + (j ? ', ' + j.name : ', ACRI Journals');
    const inner = '<p>Dear ' + esc_(m.name) + ',</p>' + quote_(text).replace('background:#F6F7F9;border-left:3px solid #C9CED5', 'background:#fff;border-left:3px solid ' + ((j && j.accent) || '#0B2545')) +
      '<p>' + esc_(who) + '</p><hr style="border:0;border-top:1px solid #EEF0F3;margin:22px 0"><p style="color:#5E6875;font-size:13px">Your message (' + m.id + ', ' + fmtD_(m.created) + '):<br><b>' + esc_(m.subject) + '</b></p>' + quote_(m.body) +
      '<p style="color:#5E6875;font-size:13px">To write again, please use the <a href="' + siteUrl_() + '/contact/' + (m.journal ? '?journal=' + m.journal : '') + '">contact form</a> and quote ' + m.id + '.</p>';
    const snd = m.to === 'eic' && j ? { from: j.editorEmail, fromName: j.code + ' Editor-in-Chief', replyTo: j.editorEmail } : j ? { from: j.noReplyEmail, fromName: j.code + ' Editorial Office', replyTo: j.officeEmail } : { from: systemFrom_(), fromName: 'ACRI Journals', replyTo: controllerEmail_() };
    sendMail_(m.email, 'Re: ' + m.subject + ' [' + m.id + ']', emailShell_(j ? j.accent : '', j ? j.name : '', inner), snd);
    Object.assign(patch, { reply: ((m.reply ? m.reply + '\n\n---\n' : '') + '[' + now_() + ' ' + u.email + ']\n' + text), repliedAt: now_(), repliedBy: u.email, status: p.close ? 'closed' : 'replied' });
  }
  if (Object.keys(patch).length) update_('Messages', 'id', m.id, patch);
  return { ok: true };
}

// ===== 16_Settings.gs =====
/** Admin → Settings: every integration key (Script properties) and the public website details
 *  (config/site.json in GitHub) managed from the portal. Secrets are write-only: the portal only
 *  ever sees whether they are set and their last 4 characters. */

const SETTINGS = [
  // group, key, label, type (text|secret|select|email|url), help, options
  ['GitHub (website publishing)', 'GITHUB_REPO', 'Repository', 'text', 'owner/name, e.g. contract-acri/journals'],
  ['GitHub (website publishing)', 'GITHUB_BRANCH', 'Branch', 'text', 'Usually main'],
  ['GitHub (website publishing)', 'GITHUB_TOKEN', 'Access token', 'secret', 'Fine-grained token: Contents read & write, Actions read-only'],
  ['Email sending (Zoho ZeptoMail)', 'MAIL_PROVIDER', 'Workflow email', 'select', 'auto = ZeptoMail with Gmail fallback', ['auto', 'zepto', 'gmail']],
  ['Email sending (Zoho ZeptoMail)', 'ZEPTO_TOKEN', 'ZeptoMail Send Mail token', 'secret', 'Agents → SMTP/API → API'],
  ['Email sending (Zoho ZeptoMail)', 'ZEPTO_HOST', 'ZeptoMail API host', 'select', 'api.zeptomail.in for the India data centre', ['api.zeptomail.in', 'api.zeptomail.com', 'api.zeptomail.eu']],
  ['Email sending (Zoho ZeptoMail)', 'CAMPAIGN_PROVIDER', 'Campaign email', 'select', 'brevo (recommended) or zepto', ['brevo', 'zepto']],
  ['Email sending (Zoho ZeptoMail)', 'ZEPTO_CAMPAIGN_TOKEN', 'Separate campaign agent token (optional)', 'secret', 'Leave empty to use the main token'],
  ['Email sending (Zoho ZeptoMail)', 'BREVO_KEY', 'Brevo API key (only if campaigns use Brevo)', 'secret', ''],
  ['Email addresses', 'MAIL_DOMAIN', 'Sending domain', 'text', 'Verified in ZeptoMail, e.g. journals.acriindia.org'],
  ['Email addresses', 'SYSTEM_FROM', 'System sender', 'email', 'e.g. no.reply@journals.acriindia.org'],
  ['Email addresses', 'NEWSLETTER_FROM', 'Campaign / newsletter sender (Brevo)', 'email', 'All campaigns come from this address, e.g. newsletter@journals.acriindia.org'],
  ['Email addresses', 'CONTROLLER_EMAIL', 'Journal office (controller)', 'email', 'Replies to journal emails go here'],
  ['Email addresses', 'EDITORS_EMAIL', 'Editors address', 'email', 'Decisions and reviewer emails come from here'],
  ['Email addresses', 'ETHICS_EMAIL', 'Ethics Committee address', 'email', 'Ethics Committee emails and decision letters come from here, e.g. ethics@journals.acriindia.org'],
  ['Email addresses', 'JSAM_EMAIL', 'JSAM address', 'email', 'JSAM notices and decisions come from here, e.g. jsam@journals.acriindia.org'],
  ['Committees', 'JSAM_ADMIN_EMAIL', 'JSAM Administrator', 'email', 'Receives JSAM emails (new cases, replies). Every admin has full JSAM access and can take JSAM actions. Blank = the first address in Admin emails.'],
  ['Committees', 'COMMITTEE_EMAIL_DEFAULT', 'New-case emails for new members', 'select', 'Whether newly added committee members get new-case emails until you change it', ['true', 'false']],
  ['Secure file sending (SEF)', 'SEF_API_KEY', 'SEF API key', 'secret', 'The key ACRI SEF issued to ACRI Journals (starts with sefk_). Sent once through a confidential SEF message.'],
  ['Secure file sending (SEF)', 'SEF_ENDPOINT', 'SEF API address', 'text', 'Leave empty to use the standard SEF address.'],
  ['Search', 'SEARCH_CONSOLE_SITE', 'Search Console property', 'text', 'sc-domain:acriindia.org.in for a domain property, or https://acriindia.org.in/ for a URL-prefix property. Blank = the domain of the website address.'],
  ['Zenodo (DOIs)', 'ZENODO_TOKEN', 'Zenodo token', 'secret', 'deposit:write and deposit:actions'],
  ['Zenodo (DOIs)', 'ZENODO_SANDBOX', 'Mode', 'select', 'false = real DOIs on zenodo.org', ['false', 'true']],
  ['Zenodo (DOIs)', 'ZENODO_COMMUNITY', 'Community (optional)', 'text', 'Last part of the community address, e.g. acri-journals. The record is published first and then offered to the community, so a community review never holds a DOI back.'],
  ['Committees', 'AUTHOR_SURVEY_DAYS', 'JSAM questionnaire to authors', 'select', 'Days after publication when every author is emailed JSAM\'s six confidential questions about how their article was handled (0 = only when JSAM asks)', ['3', '7', '14', '0']],
  ['ACRI Integrity (plagiarism and AI checks)', 'INTEGRITY_AUTO', 'Run on every submission', 'select', 'true = the ACRI Plagiarism Report and ACRI AI Check run automatically on each new version', ['true', 'false']],
  ['ACRI Integrity (plagiarism and AI checks)', 'INTEGRITY_FLAG_TOTAL', 'Flag at overall similarity (%)', 'text', 'Above this, the manuscript is flagged for the editor (default 20). A flag is a prompt to look, never a decision.'],
  ['ACRI Integrity (plagiarism and AI checks)', 'INTEGRITY_FLAG_SOURCE', 'Flag at similarity with one source (%)', 'text', 'Default 10. The authors\' own earlier manuscripts are not counted for this.'],
  ['ACRI Integrity (plagiarism and AI checks)', 'INTEGRITY_SHARE', 'Reports editors may share with authors', 'select', 'both = editors may share the ACRI Plagiarism Report and the ACRI AI Check; plag or ai = only that one; none = authors never receive them. The editor still decides each time.', ['both', 'plag', 'ai', 'none']],
  ['ACRI Integrity (plagiarism and AI checks)', 'CORE_API_KEY', 'CORE API key (optional)', 'secret', 'Free key from core.ac.uk/services/api: adds open-access full texts to the plagiarism search'],
  ['Zenodo (DOIs)', 'CERT_AUTO_PUBLICATION', 'Certificates of Publication', 'select', 'true = issued and emailed to every author automatically as soon as the DOI is registered (or at publication if Zenodo is not connected)', ['true', 'false']],
  ['System', 'SITE_URL', 'Website address', 'url', 'e.g. https://acriindia.org.in'],
  ['System', 'ADMIN_EMAILS', 'Admin emails', 'text', 'Comma-separated; these accounts become admins when they register'],
  ['System', 'DRIVE_ROOT_ID', 'Drive folder ID for manuscripts', 'text', 'Created automatically by setup()'],
];
/** Website details stored in config/site.json (path → label, type). */
const SITE_FIELDS = [
  ['Publisher', 'publisherName', 'Publisher (legal name)', 'text'],
  ['Publisher', 'publisherStreet', 'Street address', 'text'],
  ['Publisher', 'publisherCity', 'City', 'text'],
  ['Publisher', 'publisherState', 'State', 'text'],
  ['Publisher', 'publisherPin', 'PIN code', 'text'],
  ['Publisher', 'publisherPhone', 'Phone', 'text'],
  ['Publisher', 'publisherWebsite', 'Publisher website', 'url'],
  ['Publisher', 'issnApplicant', 'ISSN applicant (person)', 'text'],
  ['Home page', 'homeHeadline', 'Headline', 'text'],
  ['Home page', 'homeHeadlineAccent', 'Headline (highlighted part)', 'text'],
  ['Home page', 'homeIntro', 'Introduction', 'textarea'],
  ['Home page', 'homeManifesto', 'Statement of purpose (large text under the headline; wrap words in *stars* to highlight them)', 'textarea'],
  ['Home page', 'tagline', 'Tagline', 'text'],
  ['Home page', 'description', 'Site description (search engines)', 'textarea'],
  ['Fees', 'fees.confirmed', 'Fees confirmed and shown on the site', 'bool'],
  ['Fees', 'fees.apc', 'Article processing charge (0 = no fees)', 'number'],
  ['Fees', 'fees.currency', 'Currency', 'text'],
  ['Fees', 'fees.note', 'Fee note (waivers etc.)', 'textarea'],
  ['Legal & policies', 'grievanceOfficer', 'Grievance officer', 'text'],
  ['Legal & policies', 'grievanceEmail', 'Grievance email', 'email'],
  ['Legal & policies', 'privacyEmail', 'Privacy email', 'email'],
  ['Legal & policies', 'policyEffective', 'Policies effective from', 'text'],
];
function getPath_(o, p) { return p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o); }
function setPath_(o, p, v) { const ks = p.split('.'); let x = o; ks.slice(0, -1).forEach(k => { if (typeof x[k] !== 'object' || x[k] === null) x[k] = {}; x = x[k]; }); x[ks[ks.length - 1]] = v; }

function set_get(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  const P = PropertiesService.getScriptProperties();
  const props = SETTINGS.map(([group, key, label, type, help, options]) => {
    const v = P.getProperty(key) || '';
    return type === 'secret' ? { group, key, label, type, help, set: !!v, hint: v ? '…' + v.slice(-4) : '' } : { group, key, label, type, help, options: options || null, value: v };
  });
  let site = null, siteError = '';
  try { site = JSON.parse(ghRead_('config/site.json') || 'null'); } catch (e) { siteError = String(e.message); }
  const fields = SITE_FIELDS.map(([group, path, label, type]) => ({ group, path, label, type, value: site ? getPath_(site, path) : '' }));
  return { ok: true, props, site: fields, siteError: site ? '' : (siteError || 'Could not read config/site.json from GitHub. Set the GitHub settings first.'), webapp: ScriptApp.getService().getUrl() };
}

function set_save(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  const P = PropertiesService.getScriptProperties(), changed = [];
  const spec = {}; SETTINGS.forEach(s => spec[s[1]] = s);
  Object.keys(p.props || {}).forEach(k => {
    const s = spec[k]; if (!s) return;
    let v = String(p.props[k] == null ? '' : p.props[k]).trim();
    if (s[3] === 'secret' && !v) return; // empty = keep the existing secret
    if (s[3] === 'select') need_(s[5].indexOf(v) >= 0, s[2] + ': choose one of ' + s[5].join(', '));
    if (s[3] === 'url' && v) need_(/^https:\/\/[^\s]+$/.test(v), s[2] + ' must start with https://');
    if (s[3] === 'email' && v) need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), s[2] + ' is not a valid email.');
    if (k === 'GITHUB_REPO' && v) need_(/^[\w.-]+\/[\w.-]+$/.test(v), 'Repository must look like owner/name.');
    if (k === 'SITE_URL') v = v.replace(/\/$/, '');
    if ((P.getProperty(k) || '') !== v) { P.setProperty(k, v); changed.push(k); }
  });
  (p.clear || []).forEach(k => { if (spec[k] && spec[k][3] === 'secret') { P.deleteProperty(k); changed.push(k + ' (cleared)'); } });
  let siteMsg = '';
  if (p.site && Object.keys(p.site).length) {
    const cur = JSON.parse(ghRead_('config/site.json') || '{}'), next = JSON.parse(JSON.stringify(cur));
    SITE_FIELDS.forEach(([g, path, label, type]) => {
      if (!(path in p.site)) return;
      let v = p.site[path];
      if (type === 'bool') v = v === true || v === 'true';
      else if (type === 'number') v = Number(v) || 0;
      else v = String(v == null ? '' : v).trim();
      if (type === 'email' && v) need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), label + ' is not a valid email.');
      setPath_(next, path, v);
    });
    next.publisherAddress = [next.publisherStreet, next.publisherCity, [next.publisherState, next.publisherPin].filter(String).join(' '), 'India'].filter(x => String(x || '').trim()).join(', ');
    if (JSON.stringify(next) !== JSON.stringify(cur)) {
      ghCommit_([{ path: 'config/site.json', text: JSON.stringify(next, null, 2) + '\n' }], 'Settings: website details');
      CacheService.getScriptCache().remove('SITECFG');
      siteMsg = ' Website details sent to GitHub; the site rebuilds in 3–5 minutes.';
    }
  }
  return { ok: true, message: (changed.length ? 'Saved: ' + changed.join(', ') + '.' : 'No integration settings changed.') + siteMsg };
}

/** Runs the same checks as selfTest() and returns them to the portal. */
function set_test(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  const r = selfTest();
  r.build = safe_(() => { const b = ghLatestRun_(); return b ? (b.status + (b.conclusion ? ' / ' + b.conclusion : '') + ': ' + b.title) : 'no runs yet'; });
  return { ok: true, checks: r };
}

// ===== 17_Letters.gs =====
/** Letterhead documents, signatories, certificates of publication and admin email.
 *
 *  - Signatories: people who sign letters and certificates (e.g. the Chairperson or the President of ACRI),
 *    each with a signature image stored in Drive.
 *  - Letters & notices: written in the portal, rendered on the ACRI Journals letterhead (optionally a journal's),
 *    saved as PDF in Drive with a reference number, downloadable, and attachable to emails.
 *  - Certificates of publication: one per author of every published article (new and back-issue),
 *    signed by the default signatory, available in the author's portal and attached to the "published" email.
 *  - Compose email: admins write to anyone, from the system / journal office / editors address, with attachments. */

// ------------------------------------------------------------ small helpers
function lettersFolder_(name) { return subFolder_(subFolder_(rootFolder_(), 'Letters & Certificates'), name || 'Letters'); }
function dataUri_(blob) { return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()); }
function imgFromUrl_(url) {
  try { const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true }); return r.getResponseCode() === 200 ? dataUri_(r.getBlob()) : ''; } catch (e) { return ''; }
}
function imgFromFile_(id) { try { return id ? dataUri_(DriveApp.getFileById(id).getBlob()) : ''; } catch (e) { return ''; } }
function nextRef_(code) {
  const y = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy');
  const P = PropertiesService.getScriptProperties(), k = 'SEQ_' + code + '_' + y;
  return withLock_(() => { const n = Number(P.getProperty(k) || 0) + 1; P.setProperty(k, String(n)); return 'ACRIJ/' + y + '/' + code + '/' + ('00' + n).slice(-3); });
}
function pubDetails_() {
  const c = siteConfig_();
  return { name: c.publisherName || CFG.LEGAL_ENTITY, address: c.publisherAddress || '', phone: c.publisherPhone || '', web: siteUrl_().replace(/^https?:\/\//, ''), email: controllerEmail_() };
}
function longDate_(iso) { return fmtD_(iso || today_()); }

// ------------------------------------------------------------ signatories
/** Two offices sign ACRI Journals documents where required: the President of ACRI and the Controller of Journals, ACRI.
 *  Each office holder uploads their own signature (PNG) in the portal (Profile → My signature). An admin can also
 *  upload it for them here; the holder's own upload is used when both exist. Letters and certificates are signed by
 *  the Controller of Journals by default; committee decisions (Ethics Committee, JSAM) carry both signatures. */
const OFFICES = {
  president: { label: 'President of ACRI', designation: 'President', org: 'Ahmedabad Centre for Research and Innovation' },
  controller: { label: 'Controller of Journals, ACRI', designation: 'Controller of Journals, ACRI', org: 'ACRI Journals' },
};
function signatories_() { return all_('Signatories').filter(s => String(s.active) !== 'false').sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99)); }
/** The signature image to use: the person's own upload wins, then the image an admin uploaded for them. */
function withSigImg_(s) {
  if (!s) return null;
  const user = s.userId ? find_('Users', 'id', s.userId) : null;
  return Object.assign({}, s, { fileId: (user && user.signatureFileId) || s.fileId || '' });
}
function officeSignatory_(key) {
  if (!OFFICES[key]) return null;
  const s = signatories_().find(x => x.office === key);
  if (s) return withSigImg_(s);
  // No signatory set up for the Controller office: use whoever holds an active Controller of Journals appointment.
  if (key === 'controller') {
    const a = activeAppointments_(NETWORK).find(x => x.role === 'controller'), user = a ? find_('Users', 'id', a.userId) : null;
    if (user) return { id: 'office:controller', office: 'controller', name: nameOf_(user), designation: OFFICES.controller.designation, org: OFFICES.controller.org, fileId: user.signatureFileId || '', userId: user.id };
  }
  return null;
}
/** id: a signatory id, 'office:president' / 'office:controller', or '' for the default (the Controller of Journals). */
function signatory_(id) {
  if (id && String(id).indexOf('office:') === 0) return officeSignatory_(String(id).slice(7));
  const l = signatories_(), hit = id ? l.find(s => s.id === id) : null;
  if (hit) return withSigImg_(hit);
  return officeSignatory_('controller') || withSigImg_(l[0]) || null;
}
/** Both office signatures (as available), for committee decisions and other documents that need them. */
function officeSigs_() { return ['controller', 'president'].map(officeSignatory_).filter(Boolean); }
function isSignatoryUser_(u) { return isController_(u) || signatories_().some(s => s.userId === u.id); }

function sig_list(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const users = {}; all_('Users').forEach(x => users[x.id] = x);
  return { ok: true, offices: OFFICES, items: all_('Signatories').map(s => { const w = withSigImg_(s), x = users[s.userId] || null; return { id: s.id, name: s.name, designation: s.designation, org: s.org, order: s.order, office: s.office || '', email: x ? x.email : '', ownSignature: !!(x && x.signatureFileId), active: String(s.active) !== 'false', hasImage: !!w.fileId, image: w.fileId ? imgFromFile_(w.fileId) : '' }; }),
    controllerAppointee: (() => { const a = activeAppointments_(NETWORK).find(x => x.role === 'controller'), x = a ? users[a.userId] : null; return x ? { name: nameOf_(x), email: x.email, hasSignature: !!x.signatureFileId } : null; })() };
}
function sig_save(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  const s = p.signatory || {}; need_(s.name && s.designation, 'Name and designation are required.');
  const office = OFFICES[s.office] ? s.office : '';
  let fileId = '', userId = '';
  if (s.email) { const x = find_('Users', 'email', normEmail_(s.email)); need_(x, 'No ACRI One account uses ' + s.email + '. Ask the person to create one first, or leave the email blank.'); userId = x.id; }
  if (s.image) {
    need_(/png|jpe?g/i.test(s.mime || ''), 'Upload the signature as a PNG (transparent background is best) or JPG.');
    fileId = lettersFolder_('Signatures').createFile(Utilities.newBlob(Utilities.base64Decode(s.image), s.mime, 'signature-' + s.name.replace(/\W+/g, '-') + '.' + (/png/i.test(s.mime) ? 'png' : 'jpg'))).getId();
  }
  const row = { name: s.name.trim(), designation: s.designation.trim(), org: (s.org || '').trim(), order: s.order || '', active: s.active !== false, office: office, userId: userId };
  if (fileId) row.fileId = fileId;
  if (s.removeImage) row.fileId = '';
  // One signatory per office: giving an office to this person takes it from anyone else.
  if (office) all_('Signatories').filter(x => x.office === office && x.id !== s.id).forEach(x => update_('Signatories', 'id', x.id, { office: '' }));
  if (s.id && find_('Signatories', 'id', s.id)) update_('Signatories', 'id', s.id, row);
  else insert_('Signatories', Object.assign({ id: uid_('S'), created: now_() }, row));
  return { ok: true };
}
/** The signed-in person's offices (President / Controller), so they can upload their own signature from their profile. */
function office_sigs(p, u) {
  const me = find_('Users', 'id', u.id), offices = [];
  Object.keys(OFFICES).forEach(k => { const s = officeSignatory_(k); if (s && s.userId === u.id) offices.push(OFFICES[k].label); });
  if (isController_(u) && offices.indexOf(OFFICES.controller.label) < 0) offices.push(OFFICES.controller.label);
  if (isStrategist_(u)) offices.push('Strategist, ACRI Journals');
  return { ok: true, offices: offices, canSign: offices.length > 0 || isGrowth_(u) || myJournals_(u).length > 0, hasSignature: !!me.signatureFileId, signature: me.signatureFileId ? imgFromFile_(me.signatureFileId) : '' };
}

// ------------------------------------------------------------ verification and the documents register
/** Every committee decision, letter and certificate gets an ACRIJ reference that anyone can check at /verify/. */
function verifyUrl_(ref) { return siteUrl_() + '/verify/?ref=' + String(ref).replace(/[^A-Za-z0-9\/\-]/g, ''); }
function registerDoc_(d) {
  insert_('Letters', { id: uid_('L'), ref: d.ref, type: d.type, journal: d.journal || '', to: d.to || '', subject: d.subject || '', body: d.body || '', signatory: d.signatory || '', date: d.date || today_(), fileId: d.fileId || '', createdBy: d.by || 'system', created: now_() });
}
const DOC_TYPES = { letter: 'Letter', notice: 'Notice', certificate: 'Certificate', ethics: 'Ethics Committee decision', jsam: 'JSAM decision', cop: 'Certificate of publication' };
function public_verify(p) {
  const ref = String(p.ref || '').trim().toUpperCase().replace(/\s+/g, '');
  need_(/^ACRIJ\/\d{4}\/[A-Z]{2,5}\/\d{3,}$/.test(ref), 'Enter a reference number such as ACRIJ/2026/EC/001.');
  const l = all_('Letters').find(x => String(x.ref).toUpperCase() === ref);
  const c = l ? null : all_('Certificates').find(x => String(x.ref).toUpperCase() === ref);
  if (!l && !c) return { ok: true, found: false, ref: ref };
  const jname = (slug) => { try { return slug ? journalRow_(slug).name : ''; } catch (e) { return ''; } };
  if (c) return { ok: true, found: true, ref: ref, type: DOC_TYPES.cop, date: String(c.created).slice(0, 10), subject: 'Certificate of publication for ' + c.name + ' (' + c.articleId + ')', journal: jname(c.journal), status: 'Valid' };
  let status = 'Valid';
  if (/^cert_|^cop$/.test(l.type)) { const rv = certVerifyStatus_(l.ref); if (rv) status = rv; }
  if (l.type === 'ethics') { const e = all_('EthicsCases').find(x => x.letterRef === l.ref); if (e && e.validUntil && String(e.validUntil).slice(0, 10) < today_()) status = 'Expired on ' + fmtD_(e.validUntil); if (e && e.status === 'withdrawn') status = 'Withdrawn'; }
  return { ok: true, found: true, ref: ref, type: DOC_TYPES[l.type] || 'Document', date: String(l.date || l.created).slice(0, 10), subject: l.subject || '', journal: jname(l.journal), status: status };
}

// ------------------------------------------------------------ the letterhead
/** opt: { journal, ref, date, to, subject, bodyHtml, signatory, kind } → complete HTML for PDF conversion. */
function letterheadHtml_(opt) {
  const j = opt.journal ? journalRow_(opt.journal) : null, accent = (j && j.accent) || '#0B2545';
  // A hosted journal's letterhead carries its own institution as publisher.
  const P = j && j.partner && j.publisher ? { name: j.publisher.name, address: j.publisher.address || '', phone: j.publisher.phone || '', email: j.publisher.email || j.officeEmail, web: (j.publisher.website || siteUrl_() + '/journals/' + j.slug + '/').replace(/^https?:\/\//, '') } : pubDetails_();
  const logo = j ? imgFromUrl_(siteUrl_() + '/assets/journals/' + j.slug + '/logo.png') : '';
  const sg = opt.sigObj || (opt.signatory === 'none' ? null : signatory_(opt.signatory));
  const sgs = (Array.isArray(opt.sigs) ? opt.sigs : (sg ? [sg] : [])).filter(Boolean); // an empty list means: no signature
  const COM = { ethics: { name: 'ACRI RESEARCH ETHICS COMMITTEE', email: ethicsEmail_() }, jsam: { name: 'JSAM · JOURNAL STANDARDS, ADMISSIONS AND MONITORING COMMITTEE', email: jsamEmail_() } }[opt.committee] || null;
  if (COM) P.email = COM.email;
  const brand = '<span style="font-family:Georgia,\'Times New Roman\',serif;font-weight:bold;font-size:25px;color:#0B2545;letter-spacing:.5px">ACRI</span><span style="display:inline-block;width:2px;height:20px;background:#1F7A4D;margin:0 10px;vertical-align:-3px"></span><span style="font-family:Arial,sans-serif;font-weight:bold;font-size:10.5px;letter-spacing:4px;color:#0B2545">JOURNALS</span>';
  const left = j
    ? (logo ? '<img src="' + logo + '" style="height:58px;vertical-align:middle;margin-right:12px">' : '') + '<span style="display:inline-block;vertical-align:middle"><span style="font-family:Georgia,serif;font-weight:bold;font-size:17px;color:' + accent + '">' + esc_(j.name) + '</span><br><span style="font-family:Arial,sans-serif;font-size:10px;color:#5E6875;letter-spacing:1px">' + esc_(j.code) + (j.issnOnline ? ' · e-ISSN ' + esc_(j.issnOnline) : '') + ' · AN ACRI JOURNALS PUBLICATION</span></span>'
    : brand + '<br><span style="font-family:Arial,sans-serif;font-size:' + (COM ? '9px' : '10px') + ';color:' + (COM ? accent : '#5E6875') + ';letter-spacing:' + (COM ? '.5px;font-weight:bold;white-space:nowrap' : '1px') + '">' + (COM ? esc_(COM.name) : 'PUBLISHED BY ' + esc_(P.name.toUpperCase())) + '</span>';
  const right = '<div style="font-family:Arial,sans-serif;font-size:9.5px;line-height:1.55;color:#5E6875;text-align:right">' + esc_(P.name) + '<br>' + (opt.address ? esc_(P.address).replace(/, (?=[^,]*Gujarat)/, ',<br>') + '<br>' + (P.phone ? 'Tel ' + esc_(P.phone) + '<br>' : '') : '') + esc_(P.email) + '<br>' + esc_(P.web) + '</div>';
  const oneSig = (x) => { const im = imgFromFile_(x.fileId); return '<td style="vertical-align:top;padding:0 34px 0 0"><div style="height:60px;position:relative">' + (im ? '<img src="' + im + '" style="height:58px;max-width:210px;position:absolute;left:0;bottom:0">' : '') + '</div>' +
    '<div style="border-top:1px solid #9AA3AE;width:210px;padding-top:6px;font-family:Arial,sans-serif;font-size:11.5px;line-height:1.45"><b>' + esc_(x.name) + '</b><br>' + esc_(x.designation) + (x.org ? '<br>' + esc_(x.org) : '') + '</div></td>'; };
  const sigBlock = sgs.length ? (opt.sigLead ? '<p style="margin:26px 0 0">' + esc_(opt.sigLead) + '</p>' : '') + '<table cellspacing="0" cellpadding="0" style="margin-top:' + (opt.sigLead ? '10px' : '34px') + '"><tr>' + sgs.map(oneSig).join('') + '</tr></table>' : '';
  return '<html><head><style>@page{size:A4;margin:16mm 18mm 16mm 18mm}body{font-family:Georgia,\'Times New Roman\',serif;font-size:12.5px;line-height:1.62;color:#15191E}p{margin:0 0 10px}ul,ol{margin:0 0 10px 18px;padding:0}a{color:' + accent + '}</style></head><body>' +
    '<table width="100%" cellspacing="0" cellpadding="0"><tr><td style="vertical-align:middle">' + left + '</td><td style="vertical-align:top;width:42%">' + right + '</td></tr></table>' +
    '<div style="height:3px;background:' + accent + ';margin:12px 0 0"></div><div style="height:1px;background:#1F7A4D;margin:2px 0 ' + (opt.fromDesk ? '8px' : '18px') + '"></div>' +
    (opt.fromDesk ? '<div style="font-family:Arial,sans-serif;font-size:10.5px;color:' + accent + ';letter-spacing:.5px;margin:0 0 16px">FROM THE DESK OF <b>' + esc_(String(opt.fromDesk.name).toUpperCase()) + '</b> · ' + esc_(opt.fromDesk.designation) + '</div>' : '') +
    '<table width="100%" cellspacing="0" cellpadding="0" style="font-family:Arial,sans-serif;font-size:11px;color:#2F3742"><tr><td>' + (opt.ref || opt.refLabel ? 'Ref. No.: <b>' + esc_(opt.ref || opt.refLabel) + '</b>' : '') + '</td><td style="text-align:right">Date: <b>' + esc_(longDate_(opt.date)) + '</b></td></tr></table>' +
    (opt.kind === 'notice' || opt.docTitle ? '<div style="text-align:center;margin:22px 0 6px;font-family:Arial,sans-serif;font-weight:bold;letter-spacing:' + (opt.docTitle ? '3px' : '5px') + ';font-size:15px;color:' + accent + '">' + esc_(opt.docTitle ? String(opt.docTitle).toUpperCase() : 'NOTICE') + '</div>' + (opt.docTitle ? '<div style="width:80px;height:2px;background:#1F7A4D;margin:6px auto 4px"></div>' : '') : '') +
    (opt.to ? '<div style="margin-top:18px;white-space:pre-line">' + esc_(opt.to) + '</div>' : '') +
    (opt.subject ? '<p style="margin:18px 0 14px' + (opt.kind === 'notice' ? ';text-align:center' : '') + '"><b>' + (opt.kind === 'notice' ? '' : 'Subject: ') + esc_(opt.subject) + '</b></p>' : '<div style="height:12px"></div>') +
    '<div>' + (opt.bodyHtml || '') + '</div>' + sigBlock +
    (opt.fromDesk ? '<p style="margin-top:26px;font-family:Arial,sans-serif;font-size:9.5px;line-height:1.5;color:#5E6875;border-left:2px solid #C9CED5;padding:4px 10px">The views expressed in this letter are those of ' + esc_(opt.fromDesk.name) + ' in their capacity as a member of the editorial board, and do not necessarily represent the views of ' + esc_(j ? j.name : 'the journal') + ', ACRI Journals or ' + esc_(P.name) + '.</p>' : '') +
    '<div style="margin-top:40px;border-top:1px solid #E2E5E9;padding-top:8px;font-family:Arial,sans-serif;font-size:8.5px;color:#8A939F;text-align:center">ACRI Journals is published by ' + esc_(P.name) + ' · ' + esc_(P.web) + (opt.ref ? ' · Verify this document at ' + esc_(verifyUrl_(opt.ref).replace(/^https?:\/\//, '')) : '') + '</div>' +
    '</body></html>';
}
function htmlToPdf_(html, name, folder) {
  const blob = Utilities.newBlob(html, 'text/html', 'doc.html').getAs('application/pdf'); blob.setName(name);
  const f = (folder || lettersFolder_()).createFile(blob);
  return { id: f.getId(), name: name, b64: Utilities.base64Encode(blob.getBytes()) };
}
/** Letter body: plain text with blank lines between paragraphs, "- " bullets, **bold**, *italic*, [links](https://…). */
function letterBody_(t) { return md_(t || '').replace(/margin:0 0 16px/g, 'margin:0 0 10px'); }

// ------------------------------------------------------------ letters & notices
/** Admins write on any letterhead and choose a signatory. Board members write on their own journal's
 *  letterhead, as themselves ("From the desk of …"), signed with their own signature. */
function letterCtx_(p, u) {
  const l = p.letter || {}, admin = isOffice_(u);
  if (!admin) need_(l.journal && isBoard_(u, l.journal), 'Choose one of your journals.');
  const asMe = !admin || l.signatory === 'me';
  if (asMe) need_(l.journal, 'Choose the journal whose letterhead you are writing on.');
  const me = asMe ? selfSignatory_(find_('Users', 'id', u.id), l.journal) : null;
  return { l: l, opt: { journal: l.journal, date: l.date, to: l.to, subject: l.subject, bodyHtml: letterBody_(l.body), signatory: l.signatory, sigObj: me, fromDesk: me, kind: l.kind, address: admin && (l.address === true || l.address === 'true') } };
}
function letter_preview(p, u) {
  const c = letterCtx_(p, u);
  return { ok: true, html: letterheadHtml_(Object.assign(c.opt, { ref: c.l.ref || '(reference number on saving)' })) };
}
function letter_create(p, u) {
  const c = letterCtx_(p, u), l = c.l; need_(l.body && String(l.body).trim().length > 3, 'Write the letter.');
  const kind = l.kind === 'notice' ? 'notice' : (l.kind === 'certificate' ? 'certificate' : 'letter');
  const ref = nextRef_({ letter: 'LTR', notice: 'NOT', certificate: 'CRT' }[kind]);
  const pdf = htmlToPdf_(letterheadHtml_(Object.assign(c.opt, { ref: ref, kind: kind })), ref.replace(/\//g, '-') + ' ' + String(l.subject || kind).replace(/[^\w\- ]+/g, '').slice(0, 60) + '.pdf');
  insert_('Letters', { id: uid_('L'), ref: ref, type: kind, journal: l.journal || '', to: l.to || '', subject: l.subject || '', body: l.body, signatory: c.opt.sigObj ? 'self:' + u.email : (l.signatory || ''), date: l.date || today_(), fileId: pdf.id, createdBy: u.email, created: now_() });
  return { ok: true, ref: ref, fileId: pdf.id, name: pdf.name, data: pdf.b64 };
}
function letter_list(p, u) {
  need_(isOffice_(u) || myJournals_(u).length, 'Not allowed.');
  return { ok: true, items: all_('Letters').filter(x => isOffice_(u) || x.createdBy === u.email).map(x => { delete x._row; return x; }).reverse().slice(0, 300) };
}
function letter_file(p, u) {
  if (!isOffice_(u)) need_(all_('Letters').some(x => x.fileId === p.fileId && x.createdBy === u.email), 'Not allowed.');
  const f = DriveApp.getFileById(p.fileId), b = f.getBlob();
  return { ok: true, name: f.getName(), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
}

// ------------------------------------------------------------ certificates of publication
function articleJson_(journal, id) { const raw = ghRead_('content/articles/' + journal + '/' + id + '/article.json'); return raw ? JSON.parse(raw) : null; }
function pubCertHtml_(a, j, author, ref) {
  const P = pubDetails_(), accent = j.accent || '#0B2545', sg = sigsFor_('cert_publication')[0] || null, sig = sg ? imgFromFile_(sg.fileId) : ''; // Settings → Signatures
  const logo = imgFromUrl_(siteUrl_() + '/assets/journals/' + j.slug + '/logo.png');
  const name = ((author.given || '') + ' ' + (author.family || '')).trim();
  const affs = (author.affiliations || []).map(id => ((a.affiliations || []).find(f => String(f.id) === String(id)) || {}).name).filter(String);
  const d = a.published ? new Date(String(a.published).slice(0, 10) + 'T12:00:00Z') : new Date();
  const when = Utilities.formatDate(d, 'Asia/Kolkata', 'MMMM yyyy');
  const pages = a.firstPage ? 'pp. ' + a.firstPage + (a.lastPage ? '–' + a.lastPage : '') : (a.elocator || '');
  const where = 'Volume ' + (a.volume || '–') + (a.issue ? ', Issue ' + a.issue : '') + ' (' + when + ')' + (pages ? ', ' + pages : '');
  const url = siteUrl_() + '/journals/' + j.slug + '/fullarticle/' + String(a.id).toLowerCase() + '/';
  const role = (a.authors || []).length > 1 ? 'co-authored' : 'authored';
  return '<html><head><style>@page{size:A4 landscape;margin:10mm}body{margin:0;font-family:Georgia,\'Times New Roman\',serif;color:#15191E}</style></head><body>' +
    '<div style="border:7px double ' + accent + ';padding:26px 46px 22px;text-align:center">' +
    '<table width="100%" cellspacing="0" cellpadding="0"><tr><td style="text-align:left;width:33%">' + (logo ? '<img src="' + logo + '" style="height:62px">' : '') + '</td>' +
    '<td style="text-align:center"><span style="font-weight:bold;font-size:27px;color:#0B2545;letter-spacing:.5px">ACRI</span><span style="display:inline-block;width:2px;height:22px;background:#1F7A4D;margin:0 11px;vertical-align:-3px"></span><span style="font-family:Arial,sans-serif;font-weight:bold;font-size:11.5px;letter-spacing:4px;color:#0B2545">JOURNALS</span></td>' +
    '<td style="text-align:right;width:33%;font-family:Arial,sans-serif;font-size:9.5px;color:#5E6875">Certificate No.<br><b style="color:#15191E">' + esc_(ref) + '</b></td></tr></table>' +
    '<div style="font-family:Arial,sans-serif;letter-spacing:6px;font-size:13px;color:' + accent + ';margin:20px 0 4px;font-weight:bold">CERTIFICATE OF PUBLICATION</div>' +
    '<div style="width:90px;height:2px;background:#1F7A4D;margin:8px auto 18px"></div>' +
    '<div style="font-size:14px">This is to certify that</div>' +
    '<div style="font-size:30px;margin:8px 0 4px;color:#0B2545">' + esc_(name) + (author.degrees ? '<span style="font-size:16px">, ' + esc_(author.degrees) + '</span>' : '') + '</div>' +
    (affs.length ? '<div style="font-family:Arial,sans-serif;font-size:11px;color:#5E6875">' + esc_(affs.join('; ')) + '</div>' : '') +
    '<div style="font-size:14px;margin:14px 0 6px">has ' + role + ' the ' + esc_(String(a.type || 'article').toLowerCase()) + '</div>' +
    '<div style="font-size:19px;font-style:italic;line-height:1.35;margin:0 40px 12px">“' + esc_(String(a.title || '').replace(/<[^>]+>/g, '')) + '”</div>' +
    '<div style="font-size:14px;line-height:1.6">published after peer review in<br><b style="color:' + accent + '">' + esc_(j.name) + '</b>' + (j.issnOnline ? ' (e-ISSN ' + esc_(j.issnOnline) + ')' : '') + '<br>' + esc_(where) + '</div>' +
    (a.doi ? '<div style="font-family:Arial,sans-serif;font-size:11px;margin-top:8px">DOI: <b>' + esc_(a.doi) + '</b></div>' : '') +
    '<table width="100%" cellspacing="0" cellpadding="0" style="margin-top:22px"><tr>' +
    '<td style="text-align:left;vertical-align:bottom;width:50%;font-family:Arial,sans-serif;font-size:9.5px;color:#5E6875">Issued ' + esc_(longDate_()) + '<br>Article: ' + esc_(url) + '<br>Verify: ' + esc_(verifyUrl_(ref).replace(/^https?:\/\//, '')) + '<br>' + esc_(P.name) + '</td>' +
    '<td style="text-align:right;vertical-align:bottom">' + (sg ? '<div style="display:inline-block;text-align:center">' + (sig ? '<img src="' + sig + '" style="height:54px;display:block;margin:0 auto 2px">' : '<div style="height:44px"></div>') +
    '<div style="border-top:1px solid #9AA3AE;padding-top:5px;font-family:Arial,sans-serif;font-size:11px;min-width:210px"><b>' + esc_(sg.name) + '</b><br>' + esc_(sg.designation) + (sg.org ? '<br>' + esc_(sg.org) : '') + '</div></div>' : '') + '</td></tr></table>' +
    '</div></body></html>';
}
/** Create (or reuse) the certificates for every author of an article. Returns [{author, name, fileId, b64?}] */
function certificatesFor_(journal, id, withData) {
  const a = articleJson_(journal, id); need_(a && a.status === 'published', 'Article ' + id + ' is not published yet.');
  const j = journalRow_(journal), have = where_('Certificates', c => c.articleId === id), out = [];
  (a.authors || []).forEach((au, n) => {
    const nm = ((au.given || '') + ' ' + (au.family || '')).trim();
    let c = have.find(x => String(x.author) === String(n));
    if (!c) {
      const ref = nextRef_('COP');
      const pdf = htmlToPdf_(pubCertHtml_(a, j, au, ref), 'Certificate of Publication - ' + id + ' - ' + nm.replace(/[^\w\- ]+/g, '') + '.pdf', lettersFolder_('Certificates of Publication'));
      c = insert_('Certificates', { id: uid_('C'), articleId: id, journal: journal, author: n, name: nm, ref: ref, fileId: pdf.id, created: now_() });
      out.push({ author: n, name: nm, ref: ref, fileId: pdf.id, file: pdf.name, b64: pdf.b64 });
    } else {
      const o = { author: n, name: nm, ref: c.ref, fileId: c.fileId };
      if (withData) { const f = DriveApp.getFileById(c.fileId); o.file = f.getName(); o.b64 = Utilities.base64Encode(f.getBlob().getBytes()); }
      out.push(o);
    }
  });
  return out;
}
/** Author (their own published submission) or admin (any article, incl. back issues). Returns one PDF. */
function cert_get(p, u) {
  let journal = p.journal, id = p.articleId;
  if (p.subId) { const s = sub_(p.subId); need_(s.submitterId === u.id || isOffice_(u) || isEic_(u, s.journal), 'Not allowed.'); need_(s.status === 'published', 'Available once the article is published.'); journal = s.journal; id = s.id; }
  else need_(isOffice_(u) || isLead_(u, journal), 'Not allowed.');
  // Certificates issued by the office (AES 2.2) come first.
  const issued = where_('Certs', c => c.kind === 'publication' && c.status === 'issued' && String(c.subjectId).indexOf(id + '#') === 0);
  if (issued.length || !where_('Certificates', c => c.articleId === id).length) {
    need_(issued.length, 'The certificates of publication have not been issued yet. The journal office issues them shortly after publication.');
    if (p.list) return { ok: true, items: issued.map(c => ({ author: (c.details || {}).author, name: c.name, ref: c.ref })) };
    const c = issued.find(x => String((x.details || {}).author) === String(p.author || 0)) || issued[0], f = DriveApp.getFileById(c.fileId);
    return { ok: true, name: f.getName(), mime: 'application/pdf', data: Utilities.base64Encode(f.getBlob().getBytes()) };
  }
  const list = certificatesFor_(journal, id, false);
  if (p.list) return { ok: true, items: list.map(x => ({ author: x.author, name: x.name, ref: x.ref })) };
  const c = list.find(x => String(x.author) === String(p.author || 0)) || list[0]; need_(c, 'No authors on this article.');
  const f = DriveApp.getFileById(c.fileId);
  return { ok: true, name: f.getName(), mime: 'application/pdf', data: Utilities.base64Encode(f.getBlob().getBytes()) };
}
/** Admin: regenerate (e.g. after correcting an author's name or uploading a new signature). */
function cert_reset(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  where_('Certificates', c => c.articleId === p.articleId).forEach(c => { try { DriveApp.getFileById(c.fileId).setTrashed(true); } catch (e) { } remove_('Certificates', 'id', c.id); });
  return { ok: true };
}

// ------------------------------------------------------------ compose email (admins)
function mail_compose(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const split = (s) => String(s || '').split(/[,;\s]+/).map(normEmail_).filter(Boolean);
  const to = split(p.to), cc = split(p.cc), bcc = split(p.bcc);
  need_(to.length, 'Add at least one recipient.');
  [].concat(to, cc, bcc).forEach(e => need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e), 'Not a valid email: ' + e));
  need_(String(p.subject || '').trim(), 'Add a subject.'); need_(String(p.body || '').trim(), 'Write the message.');
  const j = p.journal ? journalRow_(p.journal) : null;
  const snd = p.from === 'editor' ? { from: editorsEmail_(), fromName: (j ? j.code + ' ' : 'ACRI Journals ') + 'Editors', replyTo: editorsEmail_() }
    : p.from === 'office' ? { from: j ? j.noReplyEmail : systemFrom_(), fromName: (j ? j.code + ' ' : 'ACRI Journals ') + 'Editorial Office', replyTo: controllerEmail_() }
      : { from: systemFrom_(), fromName: 'ACRI Journals', replyTo: controllerEmail_() };
  const sg = p.signatory && p.signatory !== 'none' ? signatory_(p.signatory) : null;
  const sign = sg ? '<p style="margin-top:22px">' + esc_(sg.name) + '<br><span style="color:#5E6875">' + esc_(sg.designation) + (sg.org ? '<br>' + esc_(sg.org) : '') + '</span></p>' : (p.signoff ? '<p style="margin-top:22px;white-space:pre-line">' + esc_(p.signoff) + '</p>' : '');
  const att = (p.attachments || []).map(a => ({ name: a.name, mime: a.mime || 'application/octet-stream', b64: a.data }));
  (p.letterIds || []).forEach(id => { const f = DriveApp.getFileById(id); att.push({ name: f.getName(), mime: 'application/pdf', b64: Utilities.base64Encode(f.getBlob().getBytes()) }); });
  const size = att.reduce((n, a) => n + a.b64.length * 0.75, 0); need_(size < 14 * 1024 * 1024, 'Attachments are too large (limit about 14 MB in total).');
  sendMail_(to, p.subject, emailShell_(j ? j.accent : '', j ? j.name : '', letterBody_(p.body) + sign), Object.assign(snd, { cc: cc, bcc: bcc, attachments: att }));
  const last = all_('EmailLog').pop() || {};
  insert_('SentMail', { id: uid_('E'), ts: now_(), by: u.email, from: snd.from, to: to.join(', '), cc: cc.join(', '), bcc: bcc.join(', '), subject: p.subject, body: p.body, attachments: att.map(a => a.name).join(', '), status: last.status || '', detail: last.detail || '' });
  return { ok: last.status !== 'error', error: last.status === 'error' ? last.detail : '', message: last.status === 'error' ? 'Not sent: ' + last.detail : 'Sent to ' + to.join(', ') + (att.length ? ' with ' + att.length + ' attachment' + (att.length > 1 ? 's' : '') : '') + '.' };
}
function mail_sent(p, u) { need_(isOffice_(u), 'Not allowed.'); return { ok: true, items: all_('SentMail').map(x => { delete x._row; return x; }).reverse().slice(0, 200) }; }

// ===== 18_Board.gs =====
/** Editorial board tools: importing an existing board, reviewing preferences, recommendations
 *  and personal letterheads for board members. */

/** Reviewing preferences a person sets for themselves (profile or agreement page). */
function reviewPrefs_(p) {
  const out = {};
  if (p.reviewDays !== undefined && p.reviewDays !== '') out.reviewDays = Math.min(Math.max(Number(p.reviewDays) || 21, 7), 60);
  if (p.reviewMax !== undefined && p.reviewMax !== '') out.reviewMax = Math.min(Math.max(Number(p.reviewMax) || 1, 0), 10);
  if (p.reviewPauseUntil !== undefined) out.reviewPauseUntil = /^\d{4}-\d{2}-\d{2}$/.test(String(p.reviewPauseUntil)) ? p.reviewPauseUntil : '';
  if (p.reviewNote !== undefined) out.reviewNote = String(p.reviewNote).slice(0, 200);
  return out;
}

/** Bring an existing board across: one row per member (CSV with a header row).
 *  Columns: role, title, given, family, email, degrees, designation, department, affiliation, instAddress, instEmail, profileUrl, country, orcid, start, end
 *  role = eic | senior | editor | board. Each person gets a personal link (valid p.days) to confirm details and sign. */
function team_import(p, u) {
  // The header row is optional: "role,email" lines (or just emails) work too.
  let text = String(p.csv || '').trim();
  const first = (text.split(/\r?\n/)[0] || '').toLowerCase();
  if (!/\b(email)\b/.test(first) || /@/.test(first)) text = (/,/.test(first) ? 'role,email\n' : 'email\n') + text;
  const rows = parseCsv_(text).filter(r => String(r.email || '').trim()); need_(rows.length, 'Paste at least one line, for example: board, name@university.edu');
  const out = [];
  rows.forEach((r, i) => {
    try {
      const role = String(r.role || 'board').toLowerCase().trim().replace(/editor-in-chief|chief editor/, 'eic').replace(/senior editor/, 'senior').replace(/^(editorial )?board( member)?$/, 'board');
      const res = team_appoint(Object.assign({}, r, { journal: p.journal, role: role, email: r.email, start: r.start || today_(), end: r.end || addDays_(730), days: p.days, transfer: true, showOnSite: true }), u);
      out.push({ row: i + 2, email: r.email, ok: true, id: res.id });
    } catch (e) { out.push({ row: i + 2, email: r.email || '', ok: false, error: String(e.message || e) }); }
  });
  return { ok: true, results: out, sent: out.filter(x => x.ok).length };
}

// ------------------------------------------------------------ recommendations (board → office)
const REC_KINDS = { author: 'Author to invite to submit', reviewer: 'Reviewer', board: 'Editorial board member', article: 'Paper or topic to publish' };
function myJournals_(u) { return all_('Journals').map(j => j.slug).filter(s => isBoard_(u, s)); }
function rec_submit(p, u) {
  need_(isOffice_(u) || myJournals_(u).length, 'Recommendations are for editorial board members.');
  need_(REC_KINDS[p.kind], 'Choose what you are recommending.');
  need_(p.journal && (isOffice_(u) || isBoard_(u, p.journal)), 'Choose one of your journals.');
  need_(String(p.name || '').trim(), 'Add a name (person or paper title).');
  if (p.email) need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email), 'Email is not valid.');
  insert_('Recommendations', { id: uid_('R'), journal: p.journal, kind: p.kind, name: String(p.name).trim().slice(0, 200), email: normEmail_(p.email || ''), affiliation: String(p.affiliation || '').slice(0, 200), url: String(p.url || '').slice(0, 300), note: String(p.note || '').slice(0, 2000), by: u.id, byName: nameOf_(u), status: 'new', created: now_(), updated: now_() });
  return { ok: true, message: 'Thank you. Your recommendation has been passed to the editorial office.' };
}
function rec_list(p, u) {
  const mine = !(isOffice_(u) || anyEic_(u));
  const items = all_('Recommendations').filter(r => isOffice_(u) || isLead_(u, r.journal) || r.by === u.id).filter(r => !p.mine || r.by === u.id);
  return { ok: true, kinds: REC_KINDS, canManage: !mine, items: items.map(r => { delete r._row; return r; }).reverse() };
}
/** op: status | invite (email the recommended person from the journal office, naming the board member) */
function rec_update(p, u) {
  const r = find_('Recommendations', 'id', p.id); need_(r && (isOffice_(u) || isLead_(u, r.journal)), 'Not allowed.');
  if (p.op === 'invite') {
    need_(r.email, 'There is no email address for this person.');
    const j = journalRow_(r.journal), rec = find_('Users', 'id', r.by) || {};
    const what = r.kind === 'reviewer' ? 'to join our pool of peer reviewers' : r.kind === 'board' ? 'to consider joining our editorial board' : 'to submit your work';
    const body = `<p>Dear ${esc_(r.name)},</p><p>On the recommendation of <b>${esc_(nameOf_(rec))}</b>, a member of the editorial board of <b>${esc_(j.name)}</b>, we would like to invite you ${what}.</p>${p.message ? '<p style="white-space:pre-line">' + esc_(p.message) + '</p>' : ''}<p>${esc_(j.name)} is an open-access, peer-reviewed journal published by ${esc_(siteConfig_().publisherName || CFG.LEGAL_ENTITY)}. You can read about its scope and policies here:</p>` +
      btn_(siteUrl_() + '/journals/' + j.slug + '/about/', 'About the journal', j.accent) + (r.kind === 'author' || r.kind === 'article' ? '<p><a href="' + portalUrl_('submit?journal=' + j.slug) + '">Submit a manuscript</a></p>' : '') + '<p>With best regards,<br>Editorial Office, ' + esc_(j.name) + '</p>';
    sendMail_(r.email, 'Invitation from ' + j.name, emailShell_(j.accent, j.name, body), { from: j.noReplyEmail, fromName: j.code + ' Editorial Office', replyTo: j.officeEmail });
    update_('Recommendations', 'id', r.id, { status: 'contacted', updated: now_(), handledBy: u.email });
    return { ok: true, message: 'Invitation sent to ' + r.email + '.' };
  }
  need_(['new', 'contacted', 'accepted', 'declined', 'done'].indexOf(p.status) >= 0, 'Unknown status.');
  update_('Recommendations', 'id', r.id, { status: p.status, updated: now_(), handledBy: u.email });
  return { ok: true };
}

// ------------------------------------------------------------ personal signature (for named letterheads)
function me_signature(p, u) {
  need_(isGrowth_(u) || myJournals_(u).length || isSignatoryUser_(u), 'Only editorial board members, the management team and ACRI signatories can add a signature.');
  if (!p.image) { update_('Users', 'id', u.id, { signatureFileId: '' }); return { ok: true }; }
  need_(/png|jpe?g/i.test(p.mime || ''), 'Upload a PNG (transparent background is best) or JPG.');
  const id = lettersFolder_('Signatures').createFile(Utilities.newBlob(Utilities.base64Decode(p.image), p.mime, 'signature-' + u.id + '.' + (/png/i.test(p.mime) ? 'png' : 'jpg'))).getId();
  update_('Users', 'id', u.id, { signatureFileId: id });
  return { ok: true };
}
/** The board member as a signatory, with their highest current role on that journal. */
function selfSignatory_(u, journal) {
  const order = { eic: 1, senior: 2, editor: 3, board: 4 };
  const ap = activeAppointments_(journal).filter(a => a.userId === u.id).sort((a, b) => order[a.role] - order[b.role])[0];
  const j = journalRow_(journal);
  return { id: 'me', name: nameOf_(u) + (u.degrees ? ', ' + u.degrees : ''), designation: (ap ? roleLabel_(ap) : 'Editorial Board') + ', ' + j.code, org: [u.designation, u.affiliation].filter(String).join(', '), fileId: u.signatureFileId || '' };
}
function me_tools(p, u) {
  const js = isOffice_(u) ? all_('Journals').map(j => j.slug) : myJournals_(u);
  need_(js.length || isGrowth_(u) || isSignatoryUser_(u), 'Editor tools are for editorial board members.');
  const me = find_('Users', 'id', u.id);
  return { ok: true, journals: js.map(s => { const j = journalRow_(s); return { slug: s, code: j.code, name: j.name }; }), hasSignature: !!me.signatureFileId, signature: me.signatureFileId ? imgFromFile_(me.signatureFileId) : '' };
}

/** Board member photo: a small square JPEG prepared in the browser, published with the website. */
function savePhoto_(userId, ph) {
  need_(/jpe?g|png|webp/i.test(ph.mime || ''), 'The photo must be a JPG or PNG image.');
  const bytes = Utilities.base64Decode(ph.data); need_(bytes.length < 1.5 * 1024 * 1024, 'The photo is too large. Please use a smaller image.');
  const name = String(userId).toLowerCase().replace(/[^a-z0-9]/g, '') + '.jpg';
  if (prop_('GITHUB_TOKEN')) ghCommit_([{ path: 'content/people/' + name, bytes: bytes }], 'Board photo: ' + userId);
  return '/assets/people/' + name + '?v=' + Date.now().toString(36);
}
/** Anyone with an active board role can change their own photo later from their profile. */
function me_photo(p, u) {
  need_(isAdmin_(u) || myJournals_(u).length, 'Photos are for editorial board members.');
  update_('Users', 'id', u.id, { photo: p.data ? savePhoto_(u.id, p) : '' });
  myJournals_(u).forEach(s => { try { syncBoard_(s); } catch (e) { } });
  return { ok: true, message: 'Photo saved. The board page updates in a few minutes.' };
}

// ===== 19_Import.gs =====
/** Import a submission received outside AES (for example through the old Google Form).
 *  The admin enters the details, uploads the manuscript and keeps the original date of receipt.
 *  The submission joins the editorial queue as "submitted" with its own manuscript ID, and the
 *  corresponding author gets an ACRI One account (if new) with a link to set a password. */
function adm_importSub(p, u) {
  need_(isOffice_(u), 'Only the editorial office can import a submission.');
  const f = p.sub || {};
  const j = journalRow_(f.journal); need_(j && !j.network, 'Choose a journal.');
  need_(String(f.title || '').trim(), 'Enter the title.');
  need_(String(f.abstract || '').trim(), 'Enter the abstract.');
  const authors = (f.authors || []).filter(a => String(a.given || a.family || '').trim());
  need_(authors.length, 'Add at least one author.');
  if (!authors.some(a => a.corresponding)) authors[0].corresponding = true;
  const corr = authors.find(a => a.corresponding);
  corr.email = normEmail_(corr.email || '');
  need_(/@/.test(corr.email), 'The corresponding author needs an email address.');
  need_(p.file && p.file.data, 'Upload the manuscript file.');
  const received = String(f.received || '').slice(0, 10);
  need_(/^\d{4}-\d{2}-\d{2}$/.test(received), 'Enter the date the submission was received.');
  const dup = where_('Submissions', s => s.journal === f.journal && String(s.title || '').trim().toLowerCase() === String(f.title).trim().toLowerCase());
  need_(!dup.length || p.force, 'A submission with this title already exists (' + (dup[0] || {}).id + '). Tick "Import anyway" if this is a different paper.');
  return withLock_(() => {
    // Author account
    let x = find_('Users', 'email', corr.email), setPw = '';
    if (!x) {
      const t = token_();
      x = insert_('Users', { id: uid_('U'), email: corr.email, given: corr.given || '', family: corr.family || '', degrees: corr.degrees || '', affiliation: corr.affiliationName || '', designation: corr.designation || '', phone: corr.phone || '', country: corr.country || 'India', passHash: '', salt: token_().slice(0, 16), verified: true, resetToken: t, resetExpires: new Date(Date.now() + 30 * 864e5).toISOString(), reviewer: false, roles: {}, status: 'active', created: now_() });
      setPw = portalUrl_('reset?token=' + t);
    }
    // Affiliations list from the authors' institutions
    const affs = [], affId = (name) => { name = String(name || '').trim(); if (!name) return []; let a = affs.find(z => z.name.toLowerCase() === name.toLowerCase()); if (!a) { a = { id: affs.length + 1, name: name }; affs.push(a); } return [a.id]; };
    const list = authors.map(a => ({ given: String(a.given || '').trim(), family: String(a.family || '').trim(), degrees: a.degrees || '', email: normEmail_(a.email || ''), orcid: a.orcid || '', affiliations: affId(a.affiliationName), corresponding: !!a.corresponding }));
    const n = nextId_(f.journal);
    const recIso = new Date(received + 'T12:00:00+05:30').toISOString();
    const src = String(f.source || 'Google Form').trim();
    const s = insert_('Submissions', {
      id: n.id, journal: f.journal, year: n.year, serial: n.serial, status: 'submitted', type: f.type || 'Research Article',
      subject: f.subject || [], title: String(f.title).trim(), subtitle: '', abstract: JSON.stringify(String(f.abstract).trim()), keywords: f.keywords || [],
      authors: list, affiliations: affs,
      declarations: { original: true, ethics: true, consent: true, license: true, imported: src, importedNote: f.declarationNote || 'Declarations accepted on the original submission form.' },
      coverLetter: f.coverLetter || '', submitterId: x.id, editorId: '', version: 1, created: recIso, updated: now_(), submittedAt: recIso,
      flags: { imported: src, importedBy: u.email, importedAt: now_(), originalLink: f.originalLink || '' } });
    saveUpload_(s, 1, 'manuscript', p.file.name, p.file.mime, p.file.data, u.id);
    if (p.titlepage && p.titlepage.data) saveUpload_(s, 1, 'titlepage', p.titlepage.name, p.titlepage.mime, p.titlepage.data, u.id);
    log_(s.id, u.id, 'imported', 'Received on ' + fmtD_(received) + ' through the ' + src + '; imported into AES by the editorial office.', true);
    if (p.notify !== false) mailTemplate_('imported_author', corr.email, { name: corr.given || 'Author', id: s.id, title: s.title, journal: j.name, received: fmtD_(received), source: src, link: link_(s.id), setPw: setPw }, { journal: s.journal });
    return { ok: true, id: s.id, newAccount: !!setPw, message: 'Imported as ' + s.id + '.' + (p.notify !== false ? ' The author has been emailed.' : '') };
  });
}
Object.assign(TEMPLATES, {
  imported_author: d => [`Your submission is now in the ACRI Journals portal: ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for submitting your manuscript to <b>${esc_(d.journal)}</b> on ${esc_(d.received)} through our ${esc_(d.source)}. We have now moved all submissions to the ACRI Journals editorial portal, and yours has been carried across with its original date of receipt.</p><p><b>Manuscript ID:</b> ${d.id}<br><b>Title:</b> ${esc_(d.title)}</p><p>There is nothing you need to resubmit. You can follow every stage of the review online, and you will receive emails as your manuscript moves forward.</p>${d.setPw ? `<p>We have created an ACRI One account for you with this email address. Please choose a password to sign in:</p>${btn_(d.setPw, 'Set your password')}<p style="font-size:14px;color:#5E6875">This link is valid for 30 days. After that, use "Forgot password" on the sign-in page.</p>` : `${btn_(d.link, 'View your submission')}`}<p>With thanks,<br>The Editorial Office<br>${esc_(d.journal)}</p>`],
});

// ===== 20_Hosting.gs =====
/** Journal hosting: schools, colleges and universities run their own journal on ACRI Journals, free of charge.
 *  The institution is the publisher (and applies for its own ISSN); ACRI provides the platform, AES and DOIs.
 *  Two ways in: the institution applies on /start-a-journal/, or an ACRI admin adds the journal directly.
 *  Either way AES creates the journal, then invites its Journal Admin and Editor-in-Chief by email. */

const INST_TYPES = ['School', 'College', 'University', 'Research institute', 'Other'];

function public_hostApply(p) {
  if (p.website2) return { ok: true, message: 'Thank you.' }; // honeypot
  const t = (k, n) => String(p[k] || '').trim().slice(0, n || 300);
  need_(t('institution').length >= 3, 'Please enter the name of your institution.');
  need_(t('contactName').length >= 2, 'Please enter your name.');
  const email = normEmail_(p.contactEmail);
  need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Please enter a valid email address.');
  instEmailOk_(email); // throws for Gmail, Yahoo, Outlook and other personal addresses
  need_(t('journalName').length >= 5, 'Please enter the proposed name of the journal.');
  need_(t('scope', 3000).length >= 40, 'Please describe the aims and scope of the journal in a few sentences.');
  need_(p.agree === true, 'Please accept the Journal Hosting Policy.');
  const recent = where_('HostApps', a => a.contactEmail === email && (Date.now() - new Date(a.created).getTime()) < 864e5).length;
  need_(recent < 3, 'You have already sent an application today. We will reply by email.');
  const rec = insert_('HostApps', { id: uid_('H'), created: now_(), status: 'new', institution: t('institution'), instType: INST_TYPES.indexOf(p.instType) >= 0 ? p.instType : 'Other',
    city: t('city', 80), country: t('country', 60) || 'India', website: t('website'), address: t('address', 400), contactName: t('contactName', 120), contactRole: t('contactRole', 120), contactEmail: email, phone: t('phone', 30),
    journalName: t('journalName'), acronym: t('acronym', 12).toUpperCase(), scope: t('scope', 3000), subjects: t('subjects', 600), frequency: t('frequency', 40), audience: t('audience', 200),
    eicName: t('eicName', 120), eicEmail: normEmail_(p.eicEmail || ''), adminEmail: normEmail_(p.adminEmail || email), notes: t('notes', 2000) });
  mailTemplate_('host_received', email, { name: rec.contactName, journal: rec.journalName, institution: rec.institution });
  // Every new journal needs JSAM admission: the application opens an admission case automatically.
  try { jsamOpenAdmission_(rec); } catch (e) { console.error(e); }
  return { ok: true, message: 'Thank you. Your application has been received. We will review it and reply by email, usually within two weeks.' };
}

function host_list(p, u) {
  need_(isGrowth_(u), 'Not allowed.');
  const apps = all_('HostApps').map(a => { delete a._row; return a; }).reverse();
  const journals = all_('Journals').filter(r => (r.json || {}).partner).map(r => { const j = journalRow_(r.slug); return { slug: r.slug, code: r.code, name: r.name, publisher: (j.publisher || {}).name || '', status: j.partnerStatus || 'setup', active: j.active, school: !!j.schoolJournal, ready: hostReadiness_(r.slug) }; });
  const cases = {}; all_('JsamCases').filter(c => c.appId).forEach(c => cases[c.appId] = { ref: c.ref, status: c.status, usedFor: c.usedFor });
  apps.forEach(a => a.jsam = cases[a.id] || null);
  journals.forEach(j => { const jj = journalRow_(j.slug); j.jsamStatus = jj.jsamStatus || 'good'; });
  return { ok: true, apps: apps, journals: journals, types: INST_TYPES, admitted: jsamAdmittedFree_() };
}

function host_decide(p, u) {
  need_(isAdmin_(u), 'Not allowed.');
  const a = find_('HostApps', 'id', p.id); need_(a, 'Application not found.');
  // Admission (approve or decline) is decided in JSAM. Here the office can only mark an application as being reviewed.
  need_(['new', 'reviewing'].indexOf(p.status) >= 0, 'Approving or declining a journal is a JSAM decision. Open the admission case in JSAM.');
  update_('HostApps', 'id', a.id, { status: p.status, decidedBy: u.email, decidedAt: now_(), decisionNote: String(p.note || '').slice(0, 2000) });
  if (p.status === 'declined' && p.notify !== false) mailTemplate_('host_declined', a.contactEmail, { name: a.contactName, journal: a.journalName, note: p.note || '' });
  return { ok: true };
}

/** Create a hosted journal (from an application or directly) and invite its Journal Admin and Editor-in-Chief. */
function host_create(p, u) {
  need_(isAdmin_(u), 'Only an ACRI Journals admin can add a hosted journal.');
  const j = p.journal || {};
  j.slug = String(j.slug || '').toLowerCase().trim();
  need_(!find_('Journals', 'slug', j.slug), 'A journal with the web address /journals/' + j.slug + '/ already exists.');
  const adminEmail = normEmail_(p.adminEmail), eicEmail = normEmail_(p.eicEmail || '');
  need_(/@/.test(adminEmail), 'Enter the email of the Journal Admin at the institution.');
  Object.assign(j, { partner: true, partnerStatus: 'setup', active: true, scopeType: j.scopeType || 'national' });
  const res = adm_saveJournal({ journal: j, publish: p.publish, appId: p.appId, jsamCase: p.jsamCase }, u);
  const start = today_(), end = Utilities.formatDate(new Date(Date.now() + 3 * 365 * 864e5), 'Asia/Kolkata', 'yyyy-MM-dd');
  const out = [];
  team_appoint({ journal: j.slug, role: 'jadmin', email: adminEmail, given: p.adminGiven || '', family: p.adminFamily || '', title: 'Journal Admin', start: start, end: end, showOnSite: false, days: 14 }, u); out.push('Journal Admin invited (' + adminEmail + ')');
  if (eicEmail) { team_appoint({ journal: j.slug, role: 'eic', email: eicEmail, given: p.eicGiven || '', family: p.eicFamily || '', start: start, end: end, showOnSite: true, days: 14 }, u); out.push('Editor-in-Chief invited (' + eicEmail + ')'); }
  if (p.appId) { const a = find_('HostApps', 'id', p.appId); if (a) update_('HostApps', 'id', a.id, { status: 'approved', journal: j.slug, decidedBy: u.email, decidedAt: now_() }); }
  return { ok: true, slug: j.slug, message: 'Journal created. ' + out.join('; ') + '. ' + (res.message || '') };
}

/** Change a hosted journal's status: setup → live, or suspended. Only ACRI admins. */
function host_status(p, u) {
  need_(isAdmin_(u), 'Not allowed.');
  const r = find_('Journals', 'slug', p.journal); need_(r && (r.json || {}).partner, 'Not a hosted journal.');
  // Pausing, suspending and delisting are JSAM actions (published articles always stay online). Here: set-up → live only.
  need_(['setup', 'live'].indexOf(p.status) >= 0, 'Suspending a journal is a JSAM action. Open the journal in JSAM.');
  if (p.status === 'live') { const rd = hostReadiness_(p.journal); need_(rd.ready, 'Before going live, complete: ' + rd.items.filter(x => x.required && !x.ok).map(x => x.label).join('; ') + '.'); }
  const json = Object.assign({}, r.json, { partnerStatus: p.status, active: p.status !== 'suspended' });
  update_('Journals', 'slug', p.journal, { json: json, active: json.active, updated: now_() });
  CacheService.getScriptCache().remove('J:' + p.journal);
  if (prop_('GITHUB_TOKEN')) ghCommit_([{ path: 'content/journals/' + p.journal + '/journal.json', text: JSON.stringify(Object.assign(json, { board: boardFor_(p.journal, json.boardExtra) }), null, 2) }], 'Hosted journal ' + r.code + ': ' + p.status);
  return { ok: true, message: 'Status changed to ' + p.status + '.' };
}

/** ISSN India checklist for a hosted journal. Articles cannot be published until every required item is met. */
function hostReadiness_(slug) {
  const j = journalRow_(slug), P = j.publisher || {};
  const board = boardFor_(slug, []);
  const active = activeAppointments_(slug);
  const eic = active.filter(a => a.role === 'eic'), members = board.filter(b => b.group !== 'Publisher & journal management');
  const complete = members.filter(b => b.designation && b.affiliation && b.address), bc = boardCriteria_(slug);
  const items = [
    { k: 'title', label: 'Full journal title', ok: !!j.name, required: true },
    { k: 'acronym', label: 'Acronym and ISO 4 abbreviation', ok: !!(j.code && j.abbrev), required: true },
    { k: 'scope', label: 'Aims and scope', ok: String(j.scope || '').length >= 80, required: true },
    { k: 'frequency', label: 'Publication frequency', ok: !!j.frequency, required: true },
    { k: 'publisher', label: 'Publisher (institution) name', ok: !!P.name, required: true },
    { k: 'address', label: 'Publisher postal address', ok: String(P.address || '').length >= 15, required: true },
    { k: 'contact', label: 'Publisher email or website', ok: !!(P.email || P.website), required: true },
    { k: 'jadmin', label: 'Journal Admin has accepted', ok: active.some(a => a.role === 'jadmin'), required: true },
    { k: 'eic', label: 'Editor-in-Chief has accepted', ok: eic.length > 0, required: true },
    // ISSN India: at least five board members (senior faculty, not students or fellows), each shown with designation,
    // department, institution, full institutional address, official email and institutional profile link (34_RoleCriteria.gs).
    { k: 'board', label: 'Editorial board of at least 5 members (not students or fellows), each with designation, department, institution, institutional address, official email shown and institutional profile link', ok: bc.complete >= 5, required: true, note: bc.complete + ' of 5 complete' + (bc.incomplete.length ? '; missing: ' + bc.incomplete.slice(0, 4).map(x => x.name + ' (' + x.gaps.join(', ') + ')').join('; ') : '') },
    { k: 'intl', label: 'International board: members from institutions outside India (journal title says "International")', ok: !bc.intl || bc.abroad >= 2, required: bc.intl, note: bc.intl ? bc.abroad + ' of 2' : 'not needed' },
    { k: 'spread', label: 'No more than half of the board from one institution', ok: bc.complete < 2 || bc.topInstitution * 2 <= bc.complete, required: false },
    { k: 'logo', label: 'Institution logo uploaded', ok: !!j.instLogo, required: false },
    { k: 'issn', label: 'ISSN assigned and shown on the website', ok: !!(j.issnOnline || j.issnPrint), required: false },
  ];
  return { ready: items.every(x => !x.required || x.ok), items: items };
}

Object.assign(TEMPLATES, {
  host_received: d => [`Application received: ${d.journal}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for applying to host <b>${esc_(d.journal)}</b> of ${esc_(d.institution)} on ACRI Journals. Hosting is free of charge.</p><p>We will review the proposal against the <a href="${siteUrl_()}/policies/journal-hosting/">Journal Hosting Policy</a> and reply by email, usually within two weeks. The proposal is considered by JSAM, the ACRI Journals Journal Standards, Admissions and Monitoring Committee. If it is admitted, your Journal Admin and Editor-in-Chief will each receive a personal link to set up the journal.</p><p>With best wishes,<br>ACRI Journals</p>`],
  host_declined: d => [`Your journal hosting application: ${d.journal}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for your interest in hosting <b>${esc_(d.journal)}</b> on ACRI Journals. After careful review, we are not able to host the journal at this time.</p>${d.note ? `<p>${esc_(d.note)}</p>` : ''}<p>You are welcome to apply again in future. With best wishes,<br>ACRI Journals</p>`],
});

// ===== 21_Committees.gs =====
/** Committees: the ACRI Research Ethics Committee (EC) and JSAM.
 *
 *  Membership is automatic: every confirmed (signed, active, in-term) Editor-in-Chief, Senior Editor, Editor and
 *  Editorial Board Member of ACRI's own journals is a member of both committees. Admins can switch each member's
 *  new-case emails on or off, take someone out of a committee, and name an EC Chair and Member Secretary.
 *  JSAM membership is private and is managed only inside JSAM (22_Jsam.gs).
 *
 *  Ethics Committee
 *  - A reviewer can tick "needs an additional go-ahead from the Ethics Committee" in their report; editors and the
 *    office can refer a manuscript; researchers can apply for prospective approval of a study (a "proposal").
 *  - While a manuscript's ethics case is open, it cannot be accepted or sent to production.
 *  - The committee can ask the author for documents (approval letters, consent forms), members comment and vote,
 *    and the Chair or Member Secretary records the decision. Until a Chair or Member Secretary is named, the
 *    ACRI Journals admin records decisions for the committee.
 *  - Every decision is issued as a PDF on the Ethics Committee letterhead with a reference (ACRIJ/2026/EC/001),
 *    emailed from ethics@ and verifiable at /verify/. */

const BOARD_ROLES = ['eic', 'senior', 'editor', 'board'];
const COMMITTEES = {
  ethics: { name: 'ACRI Research Ethics Committee', short: 'Ethics Committee' },
  jsam: { name: 'Journal Standards, Admissions and Monitoring Committee (JSAM)', short: 'JSAM' },
};

// ------------------------------------------------------------ membership
/** userId → [{journal, role}] for everyone on the confirmed board of an ACRI (non-hosted) journal. */
function eligibleMembers_() {
  const own = {}; all_('Journals').forEach(r => { if (!(r.json || {}).partner && String(r.active) !== 'false') own[r.slug] = r.code; });
  const today = today_(), by = {};
  all_('Appointments').forEach(a => {
    if (!own[a.journal] || BOARD_ROLES.indexOf(a.role) < 0 || a.status !== 'active') return;
    if (a.start && String(a.start).slice(0, 10) > today) return;
    if (a.end && String(a.end).slice(0, 10) < today) return;
    (by[a.userId] = by[a.userId] || []).push({ journal: a.journal, code: own[a.journal], role: a.role });
  });
  return by;
}
/** Adds every newly eligible person to the committee (emails on by default). Runs daily and whenever the list is opened. */
function committeeSync_(c) {
  const elig = eligibleMembers_(), have = {};
  where_('CommitteeMembers', m => m.committee === c).forEach(m => have[m.userId] = 1);
  const on = String(prop_('COMMITTEE_EMAIL_DEFAULT', 'true')) !== 'false';
  Object.keys(elig).forEach(uid => { if (!have[uid]) insert_('CommitteeMembers', { committee: c, userId: uid, emailOn: on, active: true, role: 'member', added: now_(), updated: now_() }); });
}
/** Full list with eligibility. A member counts only while eligible (board appointment active) and not taken out. */
function committeeList_(c, doSync) {
  if (doSync) committeeSync_(c);
  const elig = eligibleMembers_(), users = {}; all_('Users').forEach(u => users[u.id] = u);
  return where_('CommitteeMembers', m => m.committee === c).map(m => {
    const x = users[m.userId] || {};
    return { userId: m.userId, name: nameOf_(x) || x.email || '', email: x.email || '', affiliation: x.affiliation || '', emailOn: String(m.emailOn) !== 'false', active: String(m.active) !== 'false', role: m.role || 'member', eligible: !!elig[m.userId], boards: (elig[m.userId] || []).map(b => b.code + ' ' + ((ROLES[b.role] || {}).label || b.role)) };
  }).sort((a, b) => (a.role === 'member') - (b.role === 'member') || String(a.name).localeCompare(String(b.name)));
}
function committeeMembers_(c) { return committeeList_(c).filter(m => m.eligible && m.active); }
function committeeRow_(c, userId) { return where_('CommitteeMembers', m => m.committee === c && m.userId === userId)[0] || null; }
function setCommitteeMember_(c, p) {
  const m = committeeRow_(c, p.userId); need_(m, 'Member not found.');
  const patch = { updated: now_() };
  if (p.emailOn !== undefined) patch.emailOn = !!p.emailOn;
  if (p.active !== undefined) patch.active = !!p.active;
  if (p.role !== undefined) {
    need_(['member', 'chair', 'secretary'].indexOf(p.role) >= 0, 'Unknown committee role.');
    // One Chair and one Member Secretary at a time.
    if (p.role !== 'member') where_('CommitteeMembers', x => x.committee === c && x.role === p.role && x.userId !== p.userId).forEach(x => updateMember_(c, x.userId, { role: 'member' }));
    patch.role = p.role;
  }
  updateMember_(c, p.userId, patch);
  return { ok: true };
}
/** CommitteeMembers has no single key column, so update by row. */
function updateMember_(c, userId, patch) {
  const m = committeeRow_(c, userId); if (!m) return;
  const sh = sh_('CommitteeMembers'), h = SCHEMA.CommitteeMembers, cur = sh.getRange(m._row, 1, 1, h.length).getValues()[0];
  h.forEach((k, i) => { if (patch.hasOwnProperty(k)) cur[i] = encode_(k, patch[k]); });
  sh.getRange(m._row, 1, 1, h.length).setValues([cur]); dbDirty_('CommitteeMembers');
}

/** The public list of the Ethics Committee (content/ethics-committee.json → /ethics-committee/ on the website).
 *  Names, designation, institution, committee role and the boards they serve on; never emails.
 *  Committed to GitHub only when the list has changed. JSAM membership is never published. */
function ecPublic_() {
  const users = {}; all_('Users').forEach(u => users[u.id] = u);
  const order = { chair: 0, secretary: 1, member: 2 };
  const members = committeeMembers_('ethics').sort((a, b) => order[a.role] - order[b.role] || String(a.name).localeCompare(String(b.name))).map(m => {
    const u = users[m.userId] || {}, boards = eligibleMembers_()[m.userId] || [];
    return { role: m.role === 'chair' ? 'Chair' : m.role === 'secretary' ? 'Member Secretary' : 'Member', name: nameOf_(u) + (u.degrees ? ', ' + u.degrees : ''), plainName: nameOf_(u), designation: u.designation || '', department: u.department || '', affiliation: u.affiliation || '', country: u.country || '', photo: u.photo || '', orcid: u.orcid || '',
      boards: boards.map(b => ({ journal: b.journal, code: b.code, role: (ROLES[b.role] || {}).label || b.role })) };
  });
  return { members: members, adminDecides: !members.some(m => m.role !== 'Member'), email: ethicsEmail_() };
}
function ecPublish_() {
  const data = ecPublic_(), text = JSON.stringify(data);
  const P = PropertiesService.getScriptProperties(), h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text));
  if (P.getProperty('EC_PUBLIC_HASH') === h || !prop_('GITHUB_TOKEN')) return false;
  ghCommit_([{ path: 'content/ethics-committee.json', text: JSON.stringify(Object.assign({ updated: now_() }, data), null, 2) }], 'Ethics Committee membership');
  P.setProperty('EC_PUBLIC_HASH', h);
  return true;
}

/** Ethics Committee admin view of members (admins and the Controller of Journals). */
function com_members(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  return { ok: true, committee: 'ethics', items: committeeList_('ethics', true), deciders: ethicsDeciders_().map(m => m.name) };
}
function com_setMember(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const r = setCommitteeMember_('ethics', p);
  if (p.role !== undefined || p.active !== undefined) { try { ecPublish_(); } catch (e) { console.error(e); } }
  return r;
}

// ------------------------------------------------------------ who does what in the Ethics Committee
/** The Chair and the Member Secretary record decisions. Until either is named, the admin does. */
function ethicsDeciders_() { return committeeMembers_('ethics').filter(m => m.role === 'chair' || m.role === 'secretary'); }
function ethicsRoleOf_(u) {
  const mem = committeeMembers_('ethics'), me = mem.find(m => m.userId === u.id), dec = mem.filter(m => m.role === 'chair' || m.role === 'secretary');
  // AES 2.6: admins have full access: they can comment, recommend and record decisions like the Chair (conflicts of interest still apply).
  const adminActs = isAdmin_(u);
  if (!me && !isOffice_(u)) return null;
  return { member: !!me || adminActs, role: me ? me.role : (adminActs ? 'admin' : 'office'), decide: (me && (me.role === 'chair' || me.role === 'secretary')) || adminActs, office: isOffice_(u), noCommittee: !mem.length };
}
function needEthics_(u) { const r = ethicsRoleOf_(u); need_(r, 'This is for members of the Ethics Committee.'); return r; }

// ------------------------------------------------------------ cases
const EC_STATUS = { open: 'With the committee', awaiting_author: 'Waiting for the author', approved: 'Approved', approved_conditions: 'Approved with conditions', not_required: 'Ethics review not required', not_approved: 'Not approved', withdrawn: 'Withdrawn' };
const EC_DECISIONS = { approved: 'Approve', approved_conditions: 'Approve with conditions', not_required: 'Ethics review not required', changes: 'Changes or documents required', not_approved: 'Not approved' };
const EC_CLEAR = { approved: 1, approved_conditions: 1, not_required: 1, withdrawn: 1 };
/** How a decision reads in letters and emails. */
const EC_DECIDED = { approved: 'Approved', approved_conditions: 'Approved with conditions', not_required: 'Ethics review not required', changes: 'Changes or documents required', not_approved: 'Not approved' };

function ecCase_(id) { const c = find_('EthicsCases', 'id', id); need_(c, 'Ethics case not found.'); return c; }
function ecLatest_(subId) { const l = where_('EthicsCases', c => c.subId === subId); return l.length ? l[l.length - 1] : null; }
/** Throws if a manuscript is waiting for the Ethics Committee (used before acceptance and production). */
function ethicsGate_(s, what) {
  const c = ecLatest_(s.id);
  if (c && !EC_CLEAR[c.status]) throw new Error('This manuscript is with the Ethics Committee (' + c.ref + ', ' + (EC_STATUS[c.status] || c.status) + '). It can be ' + what + ' only after the committee\'s go-ahead.');
}
/** Is this committee member conflicted on this case (author, handling editor, or the applicant)? */
function ecConflicted_(c, uid) {
  if (c.kind === 'proposal') return c.applicant === uid;
  try {
    const s = sub_(c.subId), x = find_('Users', 'id', uid) || {};
    return s.submitterId === uid || s.editorId === uid || (s.authors || []).some(a => normEmail_(a.email) === normEmail_(x.email));
  } catch (e) { return false; }
}
function ecRecipients_(c) {
  const out = committeeMembers_('ethics').filter(m => m.emailOn && !ecConflicted_(c, m.userId)).map(m => m.email);
  out.push(ethicsEmail_());
  return out.filter((e, i, a) => e && a.indexOf(e) === i);
}

/** Opens a case (or adds the concern to the open one). */
function openEthicsCase_(o) {
  {
    if (o.sub) {
      const open = where_('EthicsCases', c => c.subId === o.sub.id && !EC_CLEAR[c.status] && c.status !== 'not_approved')[0];
      if (open) { ecAddComment_(open, { by: o.raisedBy || 'system', name: o.raisedName || 'System', text: 'Further concern raised (' + o.raisedRole + '): ' + o.reason }); return open; }
    }
    const c = insert_('EthicsCases', { id: uid_('EC'), ref: nextRef_('ECC'), kind: o.sub ? 'manuscript' : 'proposal', subId: o.sub ? o.sub.id : '', journal: o.sub ? o.sub.journal : (o.journal || ''),
      title: o.sub ? o.sub.title : o.title, status: 'open', raisedBy: o.raisedBy || '', raisedRole: o.raisedRole || '', reason: String(o.reason || '').slice(0, 4000), applicant: o.applicant || '', details: o.details || {}, files: o.files || [],
      authorNote: '', votes: {}, comments: [], decision: '', conditions: '', validUntil: '', decidedBy: '', decidedAt: '', letterRef: '', letterFileId: '', created: now_(), updated: now_() });
    const label = o.sub ? o.sub.id + ': ' + o.sub.title : o.title;
    mailTemplate_('ec_new', ecRecipients_(c), { ref: c.ref, what: label, kind: c.kind, raised: { reviewer: 'a peer reviewer', editor: 'the handling editor', eic: 'the Editor-in-Chief', office: 'the editorial office', applicant: 'the researcher' }[o.raisedRole] || 'the editorial office', reason: c.reason, link: portalUrl_('ethics/' + c.id) });
    if (o.sub) {
      log_(o.sub.id, o.raisedBy || 'system', 'ethics_referred', c.ref + ' · referred to the Ethics Committee by ' + o.raisedRole + '. Acceptance is on hold until the committee gives its go-ahead.');
      const ed = o.sub.editorId ? find_('Users', 'id', o.sub.editorId) : null;
      try { mailTemplate_('ec_editors', (ed ? [ed.email] : []).concat(eicEmails_(o.sub.journal)), { ref: c.ref, id: o.sub.id, title: o.sub.title, link: link_(o.sub.id) }, { journal: o.sub.journal }); } catch (e) { console.error(e); }
    }
    return c;
  }
}
function ecAddComment_(c, cm) {
  const list = (Array.isArray(c.comments) ? c.comments : []).concat([Object.assign({ ts: now_() }, cm)]);
  update_('EthicsCases', 'id', c.id, { comments: list, updated: now_() });
  c.comments = list;
}

/** Reviewer flag, from the report form (rev.save with ethics: { flag, reason }). Called from rev_save. */
function ethicsFromReview_(r, ethics) {
  if (!ethics || !ethics.flag) return;
  need_(String(ethics.reason || '').trim().length >= 20, 'Please explain in a sentence or two why this manuscript needs the Ethics Committee.');
  const s = sub_(r.subId), x = find_('Users', 'id', r.reviewerId) || {};
  const open = where_('EthicsCases', c => c.subId === s.id && c.raisedBy === r.reviewerId && !EC_CLEAR[c.status])[0];
  if (open) return;
  openEthicsCase_({ sub: s, reason: ethics.reason, raisedBy: r.reviewerId, raisedName: 'Reviewer ' + r.number, raisedRole: 'reviewer' });
}

/** Editors and the office refer a manuscript from its page. */
function ec_refer(p, u) {
  const s = sub_(p.id), role = roleFor_(s, u);
  need_(['admin', 'office', 'eic', 'senior', 'editor'].indexOf(role) >= 0, 'Only the editors or the editorial office can refer a manuscript to the Ethics Committee.');
  need_(String(p.reason || '').trim().length >= 20, 'Explain in a sentence or two why the manuscript needs the Ethics Committee.');
  const c = openEthicsCase_({ sub: s, reason: p.reason, raisedBy: u.id, raisedName: nameOf_(u), raisedRole: role === 'admin' || role === 'office' ? 'office' : (role === 'editor' ? 'editor' : 'eic') });
  return { ok: true, ref: c.ref, message: 'Referred to the Ethics Committee (' + c.ref + '). The manuscript cannot be accepted until the committee gives its go-ahead.' };
}

/** Prospective approval of a study, for researchers without an ethics committee of their own (for example school students). */
function ec_apply(p, u) {
  const t = (k, n) => String((p.details || {})[k] || '').trim().slice(0, n || 4000);
  need_(String(p.title || '').trim().length >= 10, 'Enter the title of the study.');
  const d = { summary: t('summary'), participants: t('participants', 1500), minors: !!(p.details || {}).minors, consent: t('consent', 3000), risks: t('risks', 3000), data: t('data', 2000), institution: t('institution', 300), supervisor: t('supervisor', 300), start: t('start', 20), journal: t('journal', 30) };
  need_(d.summary.length >= 80, 'Describe the study: its question, methods and what participants will do (a short paragraph).');
  need_(d.participants && d.consent && d.risks, 'Describe the participants, how consent will be obtained, and the risks and how you will reduce them.');
  if (d.minors) need_(d.supervisor, 'Studies with participants under 18 need a supervising teacher or mentor. Enter their name and email.');
  const files = (p.files || []).slice(0, 6).map(f => ecStoreFile_(f, u.id));
  const c = openEthicsCase_({ title: String(p.title).trim().slice(0, 300), journal: d.journal, reason: 'Application for ethics approval of a study.', raisedBy: u.id, raisedName: nameOf_(u), raisedRole: 'applicant', applicant: u.id, details: d, files: files });
  mailTemplate_('ec_received', u.email, { name: u.given, ref: c.ref, title: c.title, link: portalUrl_('ethics/' + c.id) });
  return { ok: true, id: c.id, ref: c.ref, message: 'Application received (' + c.ref + '). The Ethics Committee will reply by email from ' + ethicsEmail_() + '.' };
}
function ecFolder_() { return subFolder_(rootFolder_(), 'Ethics Committee'); }
function ecStoreFile_(f, by) {
  need_(f && f.data && f.name, 'File missing.');
  const bytes = Utilities.base64Decode(f.data); need_(bytes.length <= CFG.MAX_UPLOAD_MB * 1048576, 'Files must be smaller than ' + CFG.MAX_UPLOAD_MB + ' MB.');
  const name = String(f.name).replace(/[^\w.\- ]+/g, '_').slice(0, 120);
  const file = ecFolder_().createFile(Utilities.newBlob(bytes, f.mime || 'application/octet-stream', name));
  return { id: uid_('F'), driveId: file.getId(), name: name, size: bytes.length, by: by, ts: now_() };
}
function ecFiles_(c) {
  const out = (Array.isArray(c.files) ? c.files : []).map(f => ({ id: f.id, name: f.name, kind: 'Ethics document', ts: f.ts }));
  if (c.subId) where_('Files', f => f.subId === c.subId && f.kind === 'ethics' && String(f.active) !== 'false').forEach(f => out.push({ id: f.id, name: f.name, kind: 'Ethics document (v' + f.version + ')', ts: f.created }));
  return out;
}

/** Who may see a case: committee members (unless conflicted), the office, the author/applicant (limited view). */
function ecAccess_(c, u) {
  const r = ethicsRoleOf_(u);
  if (r && (r.office || (r.member && !ecConflicted_(c, u.id)))) return 'committee';
  if (c.kind === 'proposal' && c.applicant === u.id) return 'author';
  if (c.subId) { const s = sub_(c.subId); if (s.submitterId === u.id) return 'author'; if (['eic', 'senior', 'editor'].indexOf(roleFor_(s, u)) >= 0) return 'editor'; }
  return null;
}
function ecView_(c, access, u) {
  const v = { id: c.id, ref: c.ref, kind: c.kind, subId: c.subId, journal: c.journal, title: c.title, status: c.status, statusLabel: EC_STATUS[c.status] || c.status, created: c.created, updated: c.updated,
    decision: c.decision, decisionLabel: EC_DECIDED[c.decision] || '', conditions: c.conditions, validUntil: c.validUntil, decidedAt: c.decidedAt, letterRef: c.letterRef, hasLetter: !!c.letterFileId, access: access, files: ecFiles_(c) };
  const comments = Array.isArray(c.comments) ? c.comments : [];
  v.requests = comments.filter(x => x.toAuthor).map(x => ({ ts: x.ts, text: x.text }));
  v.authorNote = c.authorNote || '';
  if (c.kind === 'proposal') v.details = c.details || {};
  if (access === 'committee' || access === 'editor') {
    v.reason = c.reason; v.raisedRole = c.raisedRole;
    if (c.subId) { const s = sub_(c.subId), j = journalRow_(s.journal); v.ms = { id: s.id, type: s.type, journal: j.name, code: j.code, status: STATUS[s.status], abstract: tryJson_(s.abstract), keywords: s.keywords || [], ethicsStatement: (s.declarations || {}).ethicsStatement || '', manuscript: where_('Files', f => f.subId === s.id && String(f.version) === String(s.version) && f.kind === 'manuscript' && String(f.active) !== 'false').map(fileView_)[0] || null }; }
  }
  if (access === 'committee') {
    const r = ethicsRoleOf_(u);
    v.comments = comments; v.votes = c.votes || {}; v.myVote = (c.votes || {})[u.id] || null; v.canDecide = !!(r && r.decide) && !ecConflicted_(c, u.id); v.canAdmin = !!(r && (r.office || r.decide)); v.role = r ? r.role : '';
    if (c.kind === 'proposal') { const a = find_('Users', 'id', c.applicant) || {}; v.applicant = { name: nameOf_(a), email: a.email, affiliation: a.affiliation }; }
  }
  return v;
}

function ec_list(p, u) {
  const r = ethicsRoleOf_(u);
  const mine = where_('EthicsCases', c => c.applicant === u.id && c.kind === 'proposal').map(c => ecView_(c, 'author', u));
  if (!r) return { ok: true, role: null, items: [], mine: mine };
  const items = all_('EthicsCases').filter(c => r.office || !ecConflicted_(c, u.id)).map(c => { const j = c.journal ? safe_(() => journalRow_(c.journal)) : {}; return { id: c.id, ref: c.ref, kind: c.kind, subId: c.subId, code: j && j.code || '', title: c.title, status: c.status, statusLabel: EC_STATUS[c.status], created: c.created, updated: c.updated, votes: Object.keys(c.votes || {}).length, myVote: !!(c.votes || {})[u.id] }; }).reverse();
  return { ok: true, role: r, items: items, mine: mine, statuses: EC_STATUS, decisions: EC_DECISIONS, email: ethicsEmail_() };
}
function ec_get(p, u) { const c = ecCase_(p.id), a = ecAccess_(c, u); need_(a, 'You do not have access to this ethics case.'); return { ok: true, c: ecView_(c, a, u), decisions: EC_DECISIONS }; }
function ec_forSub(p, u) { const s = sub_(p.id); need_(roleFor_(s, u), 'Not allowed.'); return { ok: true, items: where_('EthicsCases', c => c.subId === s.id).map(c => ecView_(c, ecAccess_(c, u) || 'editor', u)) }; }

/** Summary for the manuscript page (editors and office). */
function ethicsSummaryFor_(subId) {
  const c = ecLatest_(subId); if (!c) return null;
  return { id: c.id, ref: c.ref, status: c.status, statusLabel: EC_STATUS[c.status], created: c.created, reason: c.reason, raisedRole: c.raisedRole, decision: EC_DECIDED[c.decision] || '', letterRef: c.letterRef, hasLetter: !!c.letterFileId, blocking: !EC_CLEAR[c.status] };
}
/** What the author sees: only that the Ethics Committee is looking at the study, what it asks for, and its decision letter. */
function ethicsAuthorView_(subId) {
  const c = ecLatest_(subId); if (!c || c.status === 'withdrawn') return null;
  const req = (Array.isArray(c.comments) ? c.comments : []).filter(x => x.toAuthor).map(x => ({ ts: x.ts, text: x.text }));
  return { id: c.id, ref: c.ref, status: c.status, statusLabel: EC_STATUS[c.status], requests: req, authorNote: c.authorNote || '', hasLetter: !!c.letterFileId, letterRef: c.letterRef, files: ecFiles_(c).map(f => ({ id: f.id, name: f.name })) };
}

function ec_comment(p, u) {
  const c = ecCase_(p.id); need_(ecAccess_(c, u) === 'committee', 'Only committee members can comment.');
  const r = ethicsRoleOf_(u); need_(r.member || r.decide, 'Only committee members can comment or vote.');
  need_(String(p.text || '').trim() || p.vote, 'Write a comment or choose a recommendation.');
  if (p.vote) { need_(EC_DECISIONS[p.vote], 'Unknown recommendation.'); const v = Object.assign({}, c.votes || {}); v[u.id] = { rec: p.vote, name: nameOf_(u), ts: now_() }; update_('EthicsCases', 'id', c.id, { votes: v, updated: now_() }); c.votes = v; }
  if (String(p.text || '').trim()) ecAddComment_(c, { by: u.id, name: nameOf_(u), text: String(p.text).trim().slice(0, 6000), vote: p.vote || '' });
  return { ok: true };
}
/** Ask the author (or applicant) for documents or changes. */
function ec_requestDocs(p, u) {
  const c = ecCase_(p.id), r = ethicsRoleOf_(u); need_(r && (r.decide || r.office), 'Only the Chair, the Member Secretary or the office can write to the author.');
  need_(String(p.text || '').trim().length >= 20, 'Write what the author needs to send or change.');
  ecAddComment_(c, { by: u.id, name: nameOf_(u), text: String(p.text).trim().slice(0, 6000), toAuthor: true });
  update_('EthicsCases', 'id', c.id, { status: 'awaiting_author', updated: now_() });
  ecMailAuthor_(c, 'ec_docs', { text: String(p.text).trim() });
  if (c.subId) log_(c.subId, u.id, 'ethics_documents_requested', c.ref + ': ' + String(p.text).trim(), true);
  return { ok: true, message: 'Sent to the author from ' + ethicsEmail_() + '.' };
}
function ecAuthorOf_(c) {
  if (c.kind === 'proposal') { const a = find_('Users', 'id', c.applicant); return { to: a ? [a.email] : [], name: a ? a.given : '', link: portalUrl_('ethics/' + c.id) }; }
  const s = sub_(c.subId), sm = submitter_(s); return { to: authorEmails_(s), name: sm ? sm.given : '', link: link_(s.id), sub: s };
}
function ecMailAuthor_(c, tpl, data, att) {
  const a = ecAuthorOf_(c), j = c.journal ? safe_(() => journalRow_(c.journal)) : null;
  mailTemplate_(tpl, a.to, Object.assign({ name: a.name, ref: c.ref, title: c.title, id: c.subId, link: a.link }, data), { journal: j && !j.error ? c.journal : '', attachments: att });
}
function ec_upload(p, u) {
  const c = ecCase_(p.id), a = ecAccess_(c, u); need_(a === 'author' || (a === 'committee' && ethicsRoleOf_(u).office), 'Not allowed.');
  need_(['approved', 'approved_conditions', 'not_required', 'not_approved', 'withdrawn'].indexOf(c.status) < 0, 'This case is closed.');
  if (c.subId) { const s = sub_(c.subId); saveUpload_(s, s.version, 'ethics', p.name, p.mime, p.data, u.id); }
  else update_('EthicsCases', 'id', c.id, { files: (Array.isArray(c.files) ? c.files : []).concat([ecStoreFile_({ name: p.name, mime: p.mime, data: p.data }, u.id)]), updated: now_() });
  return { ok: true };
}
function ec_authorRespond(p, u) {
  const c = ecCase_(p.id); need_(ecAccess_(c, u) === 'author', 'Not allowed.');
  need_(c.status === 'awaiting_author', 'The committee has not asked you for anything at the moment.');
  need_(String(p.note || '').trim().length >= 5, 'Write a short reply to the committee.');
  update_('EthicsCases', 'id', c.id, { status: 'open', authorNote: String(p.note).trim().slice(0, 6000), updated: now_() });
  ecAddComment_(c, { by: u.id, name: 'Author', text: 'Author replied: ' + String(p.note).trim().slice(0, 6000), fromAuthor: true });
  mailTemplate_('ec_reply', ecRecipients_(c), { ref: c.ref, what: c.subId ? c.subId + ': ' + c.title : c.title, link: portalUrl_('ethics/' + c.id) });
  if (c.subId) log_(c.subId, u.id, 'ethics_author_replied', c.ref, true);
  return { ok: true, message: 'Sent to the Ethics Committee.' };
}
function ec_file(p, u) {
  const c = ecCase_(p.id), a = ecAccess_(c, u); need_(a, 'Not allowed.');
  const own = (Array.isArray(c.files) ? c.files : []).find(f => f.id === p.fileId);
  let driveId = own ? own.driveId : '';
  if (!driveId && c.subId) {
    const f = find_('Files', 'id', p.fileId); need_(f && f.subId === c.subId, 'File not found.');
    need_(f.kind === 'ethics' || (f.kind === 'manuscript' && (a === 'committee' || a === 'editor')), 'Not allowed.');
    driveId = f.kind === 'manuscript' && /\.docx?$/i.test(f.name) ? toPdf_(f) : f.driveId;
  }
  need_(driveId, 'File not found.');
  const file = DriveApp.getFileById(driveId), b = file.getBlob();
  return { ok: true, name: file.getName(), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
}
function ec_letter(p, u) {
  const c = ecCase_(p.id); need_(ecAccess_(c, u), 'Not allowed.'); need_(c.letterFileId, 'No decision letter yet.');
  const f = DriveApp.getFileById(c.letterFileId);
  return { ok: true, name: f.getName(), mime: 'application/pdf', data: Utilities.base64Encode(f.getBlob().getBytes()) };
}
function ec_withdraw(p, u) {
  const c = ecCase_(p.id), r = ethicsRoleOf_(u); need_(r && (r.decide || isAdmin_(u)), 'Only the Chair, the Member Secretary or an admin can withdraw a case.');
  need_(!EC_CLEAR[c.status] && c.status !== 'not_approved', 'This case is already closed.');
  need_(String(p.reason || '').trim().length >= 10, 'Give the reason (for the record).');
  update_('EthicsCases', 'id', c.id, { status: 'withdrawn', updated: now_() });
  ecAddComment_(c, { by: u.id, name: nameOf_(u), text: 'Case withdrawn: ' + String(p.reason).trim() });
  if (c.subId) log_(c.subId, u.id, 'ethics_withdrawn', c.ref + ': ' + String(p.reason).trim());
  return { ok: true };
}

/** The decision: recorded by the Chair / Member Secretary (or the admin while neither is named), issued on letterhead. */
function ec_decide(p, u) {
  const c = ecCase_(p.id), r = ethicsRoleOf_(u);
  need_(r && r.decide, 'Decisions are recorded by the Chair or the Member Secretary of the Ethics Committee' + (ethicsDeciders_().length ? '.' : ' (or by the admin until they are named).'));
  need_(!ecConflicted_(c, u.id), 'You have a conflict of interest on this case. Another decider must record the decision.');
  need_(EC_DECISIONS[p.decision], 'Choose a decision.');
  need_(['open', 'awaiting_author'].indexOf(c.status) >= 0, 'This case is already decided.');
  need_(String(p.note || '').trim().length >= 20, 'Write the committee\'s reasons (they are printed in the letter).');
  if (p.decision === 'approved_conditions') need_(String(p.conditions || '').trim(), 'List the conditions.');
  const proposal = c.kind === 'proposal';
  let valid = '';
  if (proposal && (p.decision === 'approved' || p.decision === 'approved_conditions')) { valid = String(p.validUntil || '').slice(0, 10) || addDays_(365); need_(valid > today_(), 'The approval must be valid until a future date.'); }
  const status = p.decision === 'changes' ? 'awaiting_author' : p.decision;
  const ref = nextRef_('EC');
  const me = committeeMembers_('ethics').find(m => m.userId === u.id);
  const decidedAs = me && me.role === 'chair' ? 'Chair' : me && me.role === 'secretary' ? 'Member Secretary' : 'Admin';
  const html = ecLetterHtml_(c, { decision: p.decision, note: String(p.note).trim(), conditions: String(p.conditions || '').trim(), valid: valid, ref: ref, decider: u, decidedAs: decidedAs });
  const subjectWord = proposal ? (status === 'approved' || status === 'approved_conditions' ? 'Ethics approval' : 'Ethics Committee decision') : (EC_CLEAR[status] ? 'Ethics clearance for publication' : 'Ethics Committee decision');
  const pdf = htmlToPdf_(html, ref.replace(/\//g, '-') + ' ' + subjectWord + ' ' + (c.subId || '').replace(/[^\w-]/g, '') + '.pdf', subFolder_(ecFolder_(), 'Decision letters'));
  registerDoc_({ ref: ref, type: 'ethics', journal: c.journal, to: (ecAuthorOf_(c).to || []).join(', '), subject: subjectWord + (c.subId ? ': ' + c.subId : ': ' + c.title) + ' (' + c.ref + ')', body: EC_DECIDED[p.decision], fileId: pdf.id, by: u.email });
  update_('EthicsCases', 'id', c.id, { status: status, decision: p.decision, conditions: String(p.conditions || '').trim(), validUntil: valid, decidedBy: u.id, decidedAt: now_(), letterRef: ref, letterFileId: pdf.id, updated: now_() });
  ecAddComment_(c, { by: u.id, name: nameOf_(u) + ' (' + decidedAs + ')', text: 'Decision: ' + EC_DECIDED[p.decision] + ' (' + ref + ').\n' + String(p.note).trim() });
  const att = [{ name: pdf.name, b64: pdf.b64 }];
  ecMailAuthor_(c, 'ec_decision', { decision: EC_DECIDED[p.decision], clear: !!EC_CLEAR[status], changes: status === 'awaiting_author', letterRef: ref, verify: verifyUrl_(ref) }, att);
  if (c.subId) {
    const s = sub_(c.subId), ed = s.editorId ? find_('Users', 'id', s.editorId) : null;
    log_(s.id, u.id, 'ethics_decision', ref + ' · Ethics Committee: ' + EC_DECIDED[p.decision] + (EC_CLEAR[status] ? '. The editors may proceed.' : ''), true);
    try { mailTemplate_('ec_editors_decision', (ed ? [ed.email] : []).concat(eicEmails_(s.journal)), { ref: ref, id: s.id, title: s.title, decision: EC_DECIDED[p.decision], clear: !!EC_CLEAR[status], link: link_(s.id) }, { journal: s.journal, attachments: att }); } catch (e) { console.error(e); }
  }
  return { ok: true, ref: ref, name: pdf.name, data: pdf.b64, message: 'Decision issued (' + ref + ') and emailed from ' + ethicsEmail_() + '.' };
}
function ecLetterHtml_(c, d) {
  const proposal = c.kind === 'proposal', a = ecAuthorOf_(c), s = a.sub;
  const clear = !!EC_CLEAR[d.decision === 'changes' ? 'awaiting_author' : d.decision];
  const title = proposal ? (clear ? 'Ethics Approval' : 'Ethics Committee Decision') : (clear ? 'Ethics Clearance for Publication' : 'Ethics Committee Decision');
  const who = proposal ? (() => { const x = find_('Users', 'id', c.applicant) || {}; return nameOf_(x) + (x.affiliation ? '\n' + x.affiliation : ''); })()
    : (() => { const ca = corresponding_(s); return ((ca.given || '') + ' ' + (ca.family || '')).trim() + '\nCorresponding author, ' + s.id + '\n' + journalRow_(s.journal).name; })();
  const row = (k, v) => v ? '<tr><td style="padding:5px 12px 5px 0;color:#5E6875;vertical-align:top;width:34%;font-family:Arial,sans-serif;font-size:11px">' + esc_(k) + '</td><td style="padding:5px 0;vertical-align:top">' + v + '</td></tr>' : '';
  const facts = '<table cellspacing="0" cellpadding="0" style="width:100%;border-top:1px solid #E2E5E9;border-bottom:1px solid #E2E5E9;margin:6px 0 16px;font-size:12px">' +
    row('Committee case', esc_(c.ref)) + row(proposal ? 'Study' : 'Manuscript', esc_(c.title) + (s ? ' (' + esc_(s.id) + ')' : '')) +
    row('Decision', '<b>' + esc_(EC_DECIDED[d.decision]) + '</b>') + row('Date of decision', esc_(longDate_())) + (d.valid ? row('Valid until', '<b>' + esc_(longDate_(d.valid)) + '</b>') : '') +
    row('Recorded by', esc_(nameOf_(d.decider)) + ', ' + esc_(d.decidedAs === 'Admin' ? 'for the Ethics Committee' : d.decidedAs + ', ACRI Research Ethics Committee')) + '</table>';
  const intro = proposal
    ? '<p>The ACRI Research Ethics Committee has considered your application for ethics review of the study named below.</p>'
    : '<p>During peer review, the manuscript named below was referred to the ACRI Research Ethics Committee for an additional go-ahead on the ethics of the research. The Committee has considered the manuscript, its ethics statement and the documents provided.</p>';
  const meaning = {
    approved: proposal ? '<p>The Committee <b>approves</b> the study as described in the application. Any change to the participants, procedures, consent process or risks must be submitted to the Committee for approval before it is made. Report any adverse event or complaint to the Committee without delay.</p>' : '<p>The Committee is satisfied with the ethics of the research and gives its <b>go-ahead</b>. The editors may now complete their decision on the manuscript.</p>',
    approved_conditions: '<p>The Committee <b>approves</b> ' + (proposal ? 'the study' : 'the manuscript for publication') + ', subject to the conditions below. ' + (proposal ? 'The approval applies only while these conditions are met.' : 'The editors will check that the conditions are met before publication.') + '</p>',
    not_required: '<p>The Committee has determined that <b>ethics committee review is not required</b> for this ' + (proposal ? 'study' : 'research') + ', for the reasons below.</p>',
    changes: '<p>Before the Committee can decide, it needs the <b>changes or documents</b> set out below. Please send them through the ACRI Journals portal. The ' + (proposal ? 'application' : 'manuscript') + ' remains with the Committee in the meantime.</p>',
    not_approved: proposal ? '<p>The Committee is <b>not able to approve</b> the study, for the reasons below. The study must not begin on the basis of this application. You may submit a revised application.</p>' : '<p>The Committee is <b>not able to give its go-ahead</b>, for the reasons below. The editors have been informed.</p>',
  }[d.decision];
  const body = intro + facts + meaning + '<p style="margin:14px 0 4px"><b>Reasons of the Committee</b></p>' + letterBody_(d.note) +
    (d.conditions ? '<p style="margin:14px 0 4px"><b>Conditions</b></p>' + letterBody_(d.conditions) : '') +
    '<p style="margin-top:14px;font-size:11.5px;color:#2F3742">This decision concerns research ethics only. ' + (proposal ? 'It is not a decision to publish. ' : 'Decisions on publication remain with the editors. ') +
    'The Committee reviews minimal-risk research in the social sciences, management and education. It does not review clinical trials or biomedical and health research involving human participants, which in India need an ethics committee registered under the New Drugs and Clinical Trials Rules, 2019. See the Ethics Committee Policy at ' + esc_(siteUrl_().replace(/^https?:\/\//, '')) + '/policies/ethics-committee/.</p>';
  // Signatures: the Chair or Member Secretary who recorded it (with their own signature), and the Controller of Journals.
  // When the admin records it (no Chair named yet), the Controller of Journals and the President of ACRI sign.
  const me = d.decidedAs !== 'Admin' ? (() => { const x = find_('Users', 'id', d.decider.id) || {}; return { name: nameOf_(x) + (x.degrees ? ', ' + x.degrees : ''), designation: d.decidedAs + ', ACRI Research Ethics Committee', org: x.affiliation || '', fileId: x.signatureFileId || '' }; })() : null;
  const sigs = me ? [me, officeSignatory_('controller')] : officeSigs_();
  return letterheadHtml_({ committee: 'ethics', ref: d.ref, date: today_(), to: who, subject: (proposal ? 'Study: ' : 'Manuscript: ') + c.title, docTitle: title, bodyHtml: body, sigs: sigs.filter(Boolean), sigLead: 'For the ACRI Research Ethics Committee' });
}

// ------------------------------------------------------------ growth dashboard (Strategist and office)
function growth_stats(p, u) {
  need_(isGrowth_(u), 'Not allowed.');
  const subs = all_('Submissions').filter(s => s.status !== 'draft'), months = [];
  for (let i = 11; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM')); }
  const journals = all_('Journals').filter(r => String(r.active) !== 'false').map(r => {
    const js = subs.filter(s => s.journal === r.slug), dec = js.filter(s => s.decision);
    const acc = dec.filter(s => s.decision === 'accept').length;
    const days = js.filter(s => s.submittedAt && s.decisionAt).map(s => (new Date(s.decisionAt) - new Date(s.submittedAt)) / 864e5).sort((a, b) => a - b);
    const j = r.json || {};
    return { slug: r.slug, code: r.code, name: r.name, hosted: !!j.partner, jsamStatus: j.jsamStatus || 'good', submissions: js.length, published: js.filter(s => s.status === 'published').length, decided: dec.length, acceptRate: dec.length ? Math.round(100 * acc / dec.length) : null,
      medianDays: days.length ? Math.round(days[Math.floor(days.length / 2)]) : null, board: activeAppointments_(r.slug).filter(a => BOARD_ROLES.indexOf(a.role) >= 0).length, issn: j.issnOnline || '',
      perMonth: months.map(m => js.filter(s => String(s.submittedAt || s.created).slice(0, 7) === m).length) };
  });
  const contacts = all_('Contacts');
  return { ok: true, months: months, journals: journals, totals: { submissions: subs.length, published: subs.filter(s => s.status === 'published').length, authors: Object.keys(subs.reduce((m, s) => (m[s.submitterId] = 1, m), {})).length, reviewers: all_('Users').filter(x => String(x.reviewer) === 'true').length,
    subscribers: contacts.filter(c => c.status === 'subscribed').length, partners: all_('Partners').filter(x => x.status === 'approved').length, hostApps: all_('HostApps').length, hostAppsOpen: all_('HostApps').filter(a => ['new', 'reviewing'].indexOf(a.status) >= 0).length } };
}

// ------------------------------------------------------------ Ethics Committee emails (from ethics@)
Object.assign(TEMPLATES, {
  ec_new: d => [`[Ethics Committee] New case ${d.ref}`, `<p>A new case is with the ACRI Research Ethics Committee.</p><p><b>${esc_(d.what)}</b><br><span style="color:#5E6875">${d.kind === 'proposal' ? 'Application for approval of a study' : 'Manuscript referred by ' + esc_(d.raised)}</span></p>${quote_(d.reason)}<p>Please read the case and give your comments and recommendation in the portal. If you have a conflict of interest (you know the authors, or you are involved in the work), do not take part and tell the committee.</p>${btn_(d.link, 'Open the case')}<p style="color:#5E6875;font-size:13px">You receive this because you are a member of the Ethics Committee, as a confirmed member of the editorial board of an ACRI journal. The admin can switch these emails off for you.</p>`],
  ec_editors: d => [`[${d.ref}] ${d.id} referred to the Ethics Committee`, `<p>Manuscript <b>${d.id}</b> (${esc_(d.title)}) has been referred to the ACRI Research Ethics Committee for an additional go-ahead.</p><p>Peer review can continue, and you can still ask for revisions or reject. The manuscript <b>cannot be accepted</b> until the committee gives its go-ahead. You will be told when it decides.</p>${btn_(d.link, 'Open manuscript', d.accent)}`],
  ec_docs: d => [`Ethics Committee: information needed for ${d.id || d.title}`, `<p>Dear ${esc_(d.name || 'Author')},</p><p>The ACRI Research Ethics Committee is reviewing the ethics of ${d.id ? 'the research in your manuscript <b>' + esc_(d.title) + '</b> (' + d.id + ')' : 'your study <b>' + esc_(d.title) + '</b>'}. It needs the following from you:</p>${quote_(d.text)}<p>Please upload the documents and reply in the portal. Peer review of your manuscript continues in the meantime.</p>${btn_(d.link, 'Open in the portal', d.accent)}<p style="color:#5E6875;font-size:13px">Committee case ${esc_(d.ref)}. Reply to this email if you have a question.</p>`],
  ec_reply: d => [`[Ethics Committee] Author replied: ${d.ref}`, `<p>The author has replied in case <b>${esc_(d.ref)}</b> (${esc_(d.what)}).</p>${btn_(d.link, 'Open the case')}`],
  ec_received: d => [`Ethics Committee application received: ${d.ref}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you. The ACRI Research Ethics Committee has received your application for <b>${esc_(d.title)}</b> (reference ${esc_(d.ref)}). Please do not begin the study until you have the committee's written approval.</p>${btn_(d.link, 'Follow your application')}`],
  ec_decision: d => [`Ethics Committee decision: ${d.id || d.title}`, `<p>Dear ${esc_(d.name || 'Author')},</p><p>The ACRI Research Ethics Committee has decided on ${d.id ? 'the manuscript <b>' + esc_(d.title) + '</b> (' + d.id + ')' : 'your study <b>' + esc_(d.title) + '</b>'}:</p><p style="font-size:17px"><b>${esc_(d.decision)}</b></p><p>The signed decision letter is attached (reference <b>${esc_(d.letterRef)}</b>). Anyone can check that it is genuine at <a href="${d.verify}">${esc_(d.verify.replace(/^https?:\/\//, ''))}</a>.</p>${d.changes ? '<p>Please send what the committee asks for through the portal.</p>' : ''}${btn_(d.link, 'Open in the portal', d.accent)}`],
  ec_editors_decision: d => [`[${d.ref}] Ethics Committee decision on ${d.id}`, `<p>The ACRI Research Ethics Committee has decided on <b>${d.id}</b> (${esc_(d.title)}): <b>${esc_(d.decision)}</b>.</p><p>${d.clear ? 'You may now proceed with your editorial decision.' : 'The manuscript still cannot be accepted.'} The letter is attached.</p>${btn_(d.link, 'Open manuscript', d.accent)}`],
});

// ===== 22_Jsam.gs =====
/** JSAM · Journal Standards, Admissions and Monitoring Committee.
 *
 *  - Its own portal at /jsam/ with its own sign-in. A JSAM session works only inside JSAM, and the normal portal
 *    session cannot take JSAM actions. The admin opens JSAM from Admin → JSAM, which asks them to sign in again.
 *  - Members are drawn automatically from the confirmed editorial boards of ACRI's own journals. They are private:
 *    never shown on the website or to journals. They see cases (except cases about a journal they serve on),
 *    comment and give recommendations. The JSAM Administrator chooses who gets new-case emails.
 *  - (AES 2.6: every admin now has full JSAM access and can take JSAM actions; the text below is the earlier rule.)
 *  - Only ONE person takes JSAM actions: the JSAM Administrator (the main ACRI Journals admin, set in
 *    Settings → Committees → JSAM_ADMIN_EMAIL; by default the first address in ADMIN_EMAILS).
 *  - Admission: every new journal (hosted or ACRI's own) needs a JSAM admission decision before it can be created.
 *  - Monitoring: Notice of Concern → Under review → Submissions paused → Suspended → Delisted, and Reinstated.
 *    Published articles are never removed by any JSAM action.
 *  - Every action gets a reference (ACRIJ/2026/JSAM/001), a PDF on the JSAM letterhead signed by the Controller of
 *    Journals and the President of ACRI, an email from jsam@ to the journal, and a line in the JSAM log, which
 *    AES never edits or deletes. */

const JSAM_LEVELS = {
  good: { label: 'In good standing', public: false },
  notice: { label: 'Notice of concern issued', public: false },
  under_review: { label: 'Under review by JSAM', public: true, banner: 'is under review by JSAM, the ACRI Journals standards committee. It continues to publish while the review takes place.' },
  paused: { label: 'New submissions paused', public: true, banner: 'is not accepting new submissions at present, following a decision of JSAM, the ACRI Journals standards committee. Articles already published remain available.' },
  suspended: { label: 'Suspended', public: true, banner: 'is suspended by JSAM, the ACRI Journals standards committee. It is not accepting submissions or publishing new articles. Articles already published remain available.' },
  delisted: { label: 'Delisted', public: true, banner: 'is no longer part of ACRI Journals, following a decision of JSAM, the ACRI Journals standards committee. Articles already published remain available at their addresses, with their DOIs.' },
};
/** action → [label, letter title, new journal status (or null), case kinds it applies to] */
const JSAM_ACTIONS = {
  admit: ['Admit the journal', 'Admission Decision', null, 'admission'],
  admit_conditions: ['Admit with conditions', 'Admission Decision', null, 'admission'],
  decline: ['Decline admission', 'Admission Decision', null, 'admission'],
  notice: ['Issue a Notice of Concern', 'Notice of Concern', 'notice', 'monitoring'],
  under_review: ['Place under review', 'Notice of Review', 'under_review', 'monitoring'],
  paused: ['Pause new submissions', 'Order to Pause Submissions', 'paused', 'monitoring'],
  suspended: ['Suspend the journal', 'Suspension Order', 'suspended', 'monitoring'],
  reinstate: ['Reinstate (good standing)', 'Reinstatement', 'good', 'monitoring'],
  delisted: ['Delist from ACRI Journals', 'Delisting Decision', 'delisted', 'monitoring'],
  close: ['Close the case, no further action', 'Closure of Case', null, 'any'],
};
const JSAM_REC = { no_action: 'No action', notice: 'Notice of concern', under_review: 'Review', paused: 'Pause submissions', suspended: 'Suspend', delisted: 'Delist', reinstate: 'Reinstate', admit: 'Admit', admit_conditions: 'Admit with conditions', decline: 'Decline' };

function jsamAdminEmail_() {
  const set = normEmail_(prop_('JSAM_ADMIN_EMAIL', ''));
  if (set) return set;
  return prop_('ADMIN_EMAILS', '').split(',').map(normEmail_).filter(Boolean)[0] || '';
}
/** Every ACRI Journals admin has full JSAM access (AES 2.6). JSAM_ADMIN_EMAIL is now only the address that receives JSAM mail. */
function isJsamAdmin_(u) { return isAdmin_(u); }
/** 'admin' (the JSAM Administrator), 'member', or null. */
function jsamRoleOf_(u) {
  if (isJsamAdmin_(u)) return 'admin';
  return committeeMembers_('jsam').some(m => m.userId === u.id) ? 'member' : null;
}
function needJsam_(u, admin) {
  // Admins use JSAM from their normal portal session too; members sign in on the JSAM page.
  need_(u._scope === 'jsam' || isAdmin_(u), 'Sign in on the JSAM page (' + siteUrl_().replace(/^https?:\/\//, '') + '/jsam/) to use JSAM.');
  const r = jsamRoleOf_(u); need_(r, 'You are not part of JSAM.');
  if (admin) need_(r === 'admin', 'Only an ACRI Journals admin can take JSAM actions.');
  return r;
}
function jsCase_(id) { const c = find_('JsamCases', 'id', id); need_(c, 'JSAM case not found.'); return c; }
/** Members who serve on the journal concerned do not see that journal's case. */
function jsamConflicted_(c, uid) { return !!(c.journal && activeAppointments_(c.journal).some(a => a.userId === uid)); }
function jsamRecipients_(c) {
  const out = committeeMembers_('jsam').filter(m => m.emailOn && !jsamConflicted_(c, m.userId)).map(m => m.email);
  out.push(jsamEmail_(), jsamAdminEmail_());
  return out.filter((e, i, a) => e && a.indexOf(e) === i);
}
function jsamStatusOf_(slug) { try { return journalRow_(slug).jsamStatus || 'good'; } catch (e) { return 'good'; } }
/** Used by the workflow: is this journal taking new submissions / allowed to publish? */
function jsamGate_(slug, what) {
  const st = jsamStatusOf_(slug), j = journalRow_(slug);
  if (what === 'submit' && ['paused', 'suspended', 'delisted'].indexOf(st) >= 0) throw new Error(j.name + ' is not accepting new submissions at present (JSAM: ' + JSAM_LEVELS[st].label + ').');
  if (what === 'publish' && ['suspended', 'delisted'].indexOf(st) >= 0) throw new Error(j.name + ' cannot publish new articles while it is ' + JSAM_LEVELS[st].label.toLowerCase() + ' by JSAM.');
}

// ------------------------------------------------------------ opening cases
function jsamNewCase_(o) {
  const c = insert_('JsamCases', { id: uid_('JC'), ref: nextRef_('JSC'), kind: o.kind, journal: o.journal || '', appId: o.appId || '', title: String(o.title || '').slice(0, 300), status: 'open', summary: String(o.summary || '').slice(0, 6000), openedBy: o.by || 'system', created: now_(), updated: now_(), votes: {}, comments: [], responses: [], outcome: '', closedAt: '', usedFor: '' });
  try { mailTemplate_('jsam_new', jsamRecipients_(c), { ref: c.ref, kind: c.kind === 'admission' ? 'Admission' : 'Monitoring', title: c.title, link: jsamUrl_('case/' + c.id) }); } catch (e) { console.error(e); }
  return c;
}
/** Called when an institution applies on /start-a-journal/. */
function jsamOpenAdmission_(app) {
  if (where_('JsamCases', c => c.appId === app.id).length) return;
  jsamNewCase_({ kind: 'admission', appId: app.id, title: app.journalName + (app.acronym ? ' (' + app.acronym + ')' : '') + ' · ' + app.institution, summary: 'Application to host a journal on ACRI Journals.\n\nInstitution: ' + app.institution + ' (' + app.instType + ')\nProposed journal: ' + app.journalName + '\nFrequency: ' + (app.frequency || '–') + '\n\nAims and scope:\n' + app.scope, by: 'system' });
}
function jsam_open(p, u) {
  needJsam_(u, true);
  need_(['admission', 'monitoring'].indexOf(p.kind) >= 0, 'Choose the kind of case.');
  need_(String(p.title || '').trim().length >= 5, 'Give the case a title.');
  need_(String(p.summary || '').trim().length >= 20, 'Describe the case (what is proposed, or what the concern is).');
  if (p.kind === 'monitoring') { need_(p.journal && find_('Journals', 'slug', p.journal), 'Choose the journal.'); }
  if (p.appId) need_(find_('HostApps', 'id', p.appId), 'Application not found.');
  const c = jsamNewCase_({ kind: p.kind, journal: p.kind === 'monitoring' ? p.journal : '', appId: p.appId || '', title: String(p.title).trim(), summary: String(p.summary).trim(), by: u.email });
  jsamLog_(c, 'opened', 'Case opened: ' + c.title, u, '', '');
  return { ok: true, id: c.id, ref: c.ref };
}

// ------------------------------------------------------------ the log (append-only)
function jsamLog_(c, action, reason, u, prev, next, fileId, notified) {
  const ref = c.ref;
  insert_('JsamLog', { ref: ref, ts: now_(), caseId: c.id, journal: c.journal || '', action: action, reason: String(reason || '').slice(0, 6000), by: u ? u.id : 'system', byEmail: u ? u.email : 'system', prevStatus: prev || '', newStatus: next || '', letterFileId: fileId || '', notified: notified || '' });
  return ref;
}

// ------------------------------------------------------------ reading
function jsamCaseView_(c, role, u) {
  const users = {}; all_('Users').forEach(x => users[x.id] = x);
  const j = c.journal ? safe_(() => journalRow_(c.journal)) : null, app = c.appId ? find_('HostApps', 'id', c.appId) : null;
  if (app) delete app._row;
  return { id: c.id, ref: c.ref, kind: c.kind, journal: c.journal, journalName: j && !j.error ? j.name : '', journalCode: j && !j.error ? j.code : '', journalStatus: c.journal ? jsamStatusOf_(c.journal) : '', title: c.title, status: c.status, summary: c.summary, created: c.created, updated: c.updated, outcome: c.outcome, closedAt: c.closedAt, usedFor: c.usedFor,
    comments: (Array.isArray(c.comments) ? c.comments : []), votes: c.votes || {}, myVote: (c.votes || {})[u.id] || null, responses: (Array.isArray(c.responses) ? c.responses : []), app: app,
    log: where_('JsamLog', l => l.caseId === c.id).map(l => ({ ref: l.ref, ts: l.ts, action: l.action, reason: l.reason, by: users[l.by] ? nameOf_(users[l.by]) : l.byEmail, prev: l.prevStatus, next: l.newStatus, hasLetter: !!l.letterFileId })),
    canAct: role === 'admin', actions: Object.keys(JSAM_ACTIONS).filter(k => JSAM_ACTIONS[k][3] === 'any' || JSAM_ACTIONS[k][3] === c.kind).map(k => ({ k: k, label: JSAM_ACTIONS[k][0] })) };
}
function jsam_dash(p, u) {
  const role = needJsam_(u);
  const cases = all_('JsamCases').filter(c => role === 'admin' || !jsamConflicted_(c, u.id)).map(c => { const j = c.journal ? safe_(() => journalRow_(c.journal)) : null; return { id: c.id, ref: c.ref, kind: c.kind, journal: c.journal, code: j && !j.error ? j.code : '', title: c.title, status: c.status, created: c.created, updated: c.updated, votes: Object.keys(c.votes || {}).length, myVote: !!(c.votes || {})[u.id] }; }).reverse();
  const journals = all_('Journals').map(r => { const j = r.json || {}; return { slug: r.slug, code: r.code, name: r.name, hosted: !!j.partner, active: String(r.active) !== 'false', status: j.jsamStatus || 'good', since: j.jsamSince || '', partnerStatus: j.partnerStatus || '' }; });
  const out = { ok: true, role: role, me: { name: nameOf_(u), email: u.email }, cases: cases, journals: role === 'admin' ? journals : journals.filter(j => !activeAppointments_(j.slug).some(a => a.userId === u.id)), levels: JSAM_LEVELS, actions: JSAM_ACTIONS, recs: JSAM_REC, admin: jsamAdminEmail_(), email: jsamEmail_() };
  if (role === 'admin') out.apps = all_('HostApps').filter(a => !where_('JsamCases', c => c.appId === a.id).length && ['new', 'reviewing'].indexOf(a.status) >= 0).map(a => ({ id: a.id, journalName: a.journalName, institution: a.institution, created: a.created }));
  return out;
}
function jsam_get(p, u) {
  const role = needJsam_(u), c = jsCase_(p.id);
  need_(role === 'admin' || !jsamConflicted_(c, u.id), 'You serve on this journal, so this case is not shown to you.');
  return { ok: true, c: jsamCaseView_(c, role, u), recs: JSAM_REC, levels: JSAM_LEVELS };
}
function jsam_comment(p, u) {
  const role = needJsam_(u), c = jsCase_(p.id);
  need_(role === 'admin' || !jsamConflicted_(c, u.id), 'Not allowed.');
  need_(c.status === 'open', 'This case is closed.');
  need_(String(p.text || '').trim() || p.vote, 'Write a comment or choose a recommendation.');
  if (p.vote) { need_(JSAM_REC[p.vote], 'Unknown recommendation.'); const v = Object.assign({}, c.votes || {}); v[u.id] = { rec: p.vote, name: nameOf_(u), ts: now_() }; update_('JsamCases', 'id', c.id, { votes: v, updated: now_() }); }
  if (String(p.text || '').trim()) update_('JsamCases', 'id', c.id, { comments: (Array.isArray(c.comments) ? c.comments : []).concat([{ ts: now_(), by: u.id, name: nameOf_(u), text: String(p.text).trim().slice(0, 6000), vote: p.vote || '' }]), updated: now_() });
  return { ok: true };
}
function jsam_file(p, u) {
  const role = needJsam_(u), l = all_('JsamLog').find(x => x.ref === p.ref); need_(l && l.letterFileId, 'No letter for this entry.');
  need_(role === 'admin' || !(l.journal && activeAppointments_(l.journal).some(a => a.userId === u.id)), 'Not allowed.');
  const f = DriveApp.getFileById(l.letterFileId);
  return { ok: true, name: f.getName(), mime: 'application/pdf', data: Utilities.base64Encode(f.getBlob().getBytes()) };
}
function jsam_members(p, u) { needJsam_(u, true); return { ok: true, items: committeeList_('jsam', true) }; }
function jsam_setMember(p, u) { needJsam_(u, true); if (p.role) p.role = 'member'; return setCommitteeMember_('jsam', p); }

// ------------------------------------------------------------ actions (JSAM Administrator only)
function jsam_act(p, u) {
  needJsam_(u, true);
  const c = jsCase_(p.id), A = JSAM_ACTIONS[p.decision];
  need_(A, 'Choose an action.'); need_(A[3] === 'any' || A[3] === c.kind, 'This action does not apply to this kind of case.');
  need_(c.status === 'open', 'This case is closed. Open a new case to take further action.');
  const reason = String(p.reason || '').trim(); need_(reason.length >= 20, 'Write the reasons for this decision. They are printed in the letter to the journal.');
  if (p.decision === 'admit_conditions') need_(String(p.conditions || '').trim(), 'List the conditions of admission.');
  const days = Math.min(Math.max(Number(p.days) || 30, 7), 90);
  const prev = c.journal ? jsamStatusOf_(c.journal) : '';
  // A Notice of Concern never lowers a stricter status (for example, a suspended journal stays suspended).
  const next = p.decision === 'notice' ? (prev === 'good' ? 'notice' : null) : A[2];
  if (next && c.journal && p.decision !== 'notice') need_(next !== prev, 'The journal already has this status.');
  // Recipients and letter
  const to = jsamAddressees_(c);
  const ref = nextRef_('JSAM');
  const html = jsamLetterHtml_(c, p.decision, { reason: reason, conditions: String(p.conditions || '').trim(), days: days, ref: ref, to: to.letterTo, prev: prev });
  const pdf = htmlToPdf_(html, ref.replace(/\//g, '-') + ' ' + A[1] + ' ' + (c.journal || c.ref.replace(/\//g, '-')) + '.pdf', subFolder_(subFolder_(rootFolder_(), 'JSAM'), 'Decisions'));
  registerDoc_({ ref: ref, type: 'jsam', journal: c.journal, to: to.emails.join(', '), subject: A[1] + ': ' + (to.journalName || c.title), body: A[0], fileId: pdf.id, by: u.email });
  // Effects
  if (next && c.journal) jsamSetStatus_(c.journal, next, ref);
  const closes = ['admit', 'admit_conditions', 'decline', 'reinstate', 'delisted', 'close'].indexOf(p.decision) >= 0;
  const patch = { updated: now_() };
  if (p.decision === 'admit' || p.decision === 'admit_conditions') { patch.status = 'admitted'; patch.outcome = A[0] + (p.conditions ? ': ' + String(p.conditions).trim() : ''); patch.closedAt = now_(); }
  else if (p.decision === 'decline') { patch.status = 'declined'; patch.outcome = A[0]; patch.closedAt = now_(); }
  else if (closes) { patch.status = 'closed'; patch.outcome = A[0]; patch.closedAt = now_(); }
  else patch.outcome = A[0];
  update_('JsamCases', 'id', c.id, patch);
  if (c.appId && (p.decision === 'admit' || p.decision === 'admit_conditions')) update_('HostApps', 'id', c.appId, { status: 'reviewing', decidedBy: u.email, decidedAt: now_(), decisionNote: 'Admitted by JSAM (' + ref + ')' });
  if (c.appId && p.decision === 'decline') update_('HostApps', 'id', c.appId, { status: 'declined', decidedBy: u.email, decidedAt: now_(), decisionNote: 'Declined by JSAM (' + ref + ')' });
  jsamLog_Insert_(ref, c, p.decision, reason, u, prev, next || '', pdf.id, to.emails.join(', '));
  // Email from jsam@ with the letter attached.
  if (to.emails.length && p.notify !== false) mailTemplate_('jsam_action', to.emails, { name: to.name, ref: ref, title: A[1], journal: to.journalName || c.title, action: A[0], respond: !closes || p.decision === 'decline', link: c.journal ? portalUrl_('jsam-notice') : '', verify: verifyUrl_(ref), days: days, kind: c.kind }, { attachments: [{ name: pdf.name, b64: pdf.b64 }], cc: c.journal ? officeEmails_(c.journal) : [] });
  return { ok: true, ref: ref, name: pdf.name, data: pdf.b64, message: A[0] + ' recorded (' + ref + ')' + (to.emails.length ? ' and sent to ' + to.emails.join(', ') : '') + '.' };
}
function jsamLog_Insert_(ref, c, action, reason, u, prev, next, fileId, notified) {
  insert_('JsamLog', { ref: ref, ts: now_(), caseId: c.id, journal: c.journal || '', action: action, reason: String(reason || '').slice(0, 6000), by: u.id, byEmail: u.email, prevStatus: prev || '', newStatus: next || '', letterFileId: fileId || '', notified: notified || '' });
}
/** Who receives JSAM decisions: for an admission, the applicant; for a journal, its EICs and Journal Admins. */
function jsamAddressees_(c) {
  if (c.kind === 'admission') {
    const a = c.appId ? find_('HostApps', 'id', c.appId) : null;
    if (!a) return { emails: [], name: '', journalName: c.title, letterTo: 'The proposers\n' + c.title };
    return { emails: [a.contactEmail, a.eicEmail, a.adminEmail].filter(Boolean).filter((e, i, l) => l.indexOf(e) === i), name: a.contactName, journalName: a.journalName, letterTo: a.contactName + (a.contactRole ? ', ' + a.contactRole : '') + '\n' + a.institution + (a.city ? ', ' + a.city : '') };
  }
  const j = journalRow_(c.journal), leads = activeAppointments_(c.journal).filter(a => a.role === 'eic' || a.role === 'jadmin'), users = {}; all_('Users').forEach(x => users[x.id] = x);
  const emails = leads.map(a => (users[a.userId] || {}).email).filter(Boolean);
  if (!emails.length && j.eicEmail) emails.push(j.eicEmail);
  if (!emails.length) officeEmails_(c.journal).forEach(e => emails.push(e)); // no EIC or Journal Admin yet: the journal office
  const names = leads.filter(a => a.role === 'eic').map(a => nameOf_(users[a.userId] || {})).filter(String);
  return { emails: emails.filter((e, i, l) => l.indexOf(e) === i), name: names[0] || 'Editor', journalName: j.name, letterTo: (names.length ? names.join(', ') + '\nEditor' + (names.length > 1 ? 's' : '') + '-in-Chief' : 'The Editor-in-Chief') + '\n' + j.name + (j.partner && j.publisher ? '\n' + j.publisher.name : '') };
}
/** Write the journal's JSAM status into the sheet and journal.json, so the website shows the notice. */
function jsamSetStatus_(slug, status, ref) {
  const r = find_('Journals', 'slug', slug); need_(r, 'Journal not found.');
  const json = Object.assign({}, r.json || {}, { jsamStatus: status, jsamSince: today_(), jsamRef: ref });
  if (status === 'good') { delete json.jsamSince; delete json.jsamRef; }
  update_('Journals', 'slug', slug, { json: json, updated: now_() });
  CacheService.getScriptCache().remove('J:' + slug);
  if (prop_('GITHUB_TOKEN')) ghCommit_([{ path: 'content/journals/' + slug + '/journal.json', text: JSON.stringify(Object.assign(json, { board: boardFor_(slug, json.boardExtra) }), null, 2) }], 'JSAM ' + ref + ': ' + r.code + ' → ' + status);
}
/** A new journal can be created only with an admitted JSAM admission case (by application, or by case id). */
function jsamAdmissionCheck_(p, j, u) {
  const c = p.jsamCase ? find_('JsamCases', 'id', p.jsamCase) : p.appId ? where_('JsamCases', x => x.appId === p.appId && x.kind === 'admission').pop() : null;
  need_(c && c.kind === 'admission' && c.status === 'admitted', 'A new journal needs JSAM admission first. Ask the JSAM Administrator to open an admission case in JSAM (/jsam/) and admit the journal, then choose that case here.');
  need_(!c.usedFor || c.usedFor === j.slug, 'This JSAM admission (' + c.ref + ') was already used for /journals/' + c.usedFor + '/.');
  update_('JsamCases', 'id', c.id, { usedFor: j.slug, updated: now_() });
}
/** Admitted cases not yet used, for the "Add a new journal" forms (office). */
function jsamAdmittedFree_() { return where_('JsamCases', c => c.kind === 'admission' && c.status === 'admitted' && !c.usedFor).map(c => ({ id: c.id, ref: c.ref, title: c.title, appId: c.appId })); }

function jsamLetterHtml_(c, action, d) {
  const A = JSAM_ACTIONS[action], j = c.journal ? journalRow_(c.journal) : null, name = j ? j.name : c.title;
  const P = (t) => '<p>' + t + '</p>';
  const intro = c.kind === 'admission'
    ? P('JSAM, the Journal Standards, Admissions and Monitoring Committee of ACRI Journals, has considered the proposal named below to start a journal on ACRI Journals.')
    : P('JSAM, the Journal Standards, Admissions and Monitoring Committee of ACRI Journals, keeps every journal in the network under review against the ACRI Journals policies, the COPE Core Practices and the Principles of Transparency and Best Practice in Scholarly Publishing. This letter records a decision about <b>' + esc_(name) + '</b>.');
  const what = {
    admit: P('JSAM <b>admits</b> the journal to ACRI Journals. The ACRI Journals office will now create the journal and invite its Journal Admin and Editor-in-Chief to set it up. The journal must meet the Journal Hosting Policy at all times.'),
    admit_conditions: P('JSAM <b>admits</b> the journal to ACRI Journals, subject to the conditions below. The journal will be created now; it may go live only when the conditions are met.'),
    decline: P('JSAM is <b>not able to admit</b> the journal at this time, for the reasons below. You are welcome to apply again once these points are addressed.'),
    notice: P('JSAM issues this <b>Notice of Concern</b>. It is not public. Please reply within <b>' + d.days + ' days</b> through the ACRI Journals portal (Journal admin → JSAM notices), explaining how the concerns below will be addressed. If they are not addressed, JSAM may take further action.'),
    under_review: P('JSAM has placed the journal <b>under review</b>. A notice to this effect is shown on the journal\'s website. The journal continues to accept submissions and publish while the review takes place. Please reply within <b>' + d.days + ' days</b> through the portal.'),
    paused: P('JSAM has <b>paused new submissions</b> to the journal, with effect from today. Manuscripts already under review may continue. A notice is shown on the journal\'s website. The pause will be lifted when JSAM is satisfied that the concerns below are resolved.'),
    suspended: P('JSAM has <b>suspended</b> the journal, with effect from today. While it is suspended, the journal accepts no submissions and publishes no new articles. A notice is shown on the journal\'s website. <b>Articles already published remain online at their addresses, with their DOIs.</b> You may reply or appeal through the portal.'),
    reinstate: P('JSAM <b>reinstates</b> the journal to good standing, with effect from today' + (d.prev && d.prev !== 'good' ? ' (previous status: ' + esc_(JSAM_LEVELS[d.prev].label.toLowerCase()) + ')' : '') + '. Any notice on the journal\'s website is removed.'),
    delisted: P('JSAM has decided to <b>delist</b> the journal from ACRI Journals. It no longer appears in the network\'s listings and accepts no submissions. <b>Articles already published remain online permanently at their addresses, with their DOIs</b>, as part of the scholarly record. Under the Hosted Journal Terms, the publishing institution keeps its journal title and ISSN and will receive an export of its records.'),
    close: P('JSAM has <b>closed</b> this case with no further action.'),
  }[action];
  const facts = '<table cellspacing="0" cellpadding="0" style="width:100%;border-top:1px solid #E2E5E9;border-bottom:1px solid #E2E5E9;margin:6px 0 16px;font-size:12px">' +
    [['JSAM case', c.ref], ['Journal', name + (j ? ' (' + j.code + ')' : '')], ['Decision', A[0]], ['Effective', longDate_()]].map(([k, v]) => '<tr><td style="padding:5px 12px 5px 0;color:#5E6875;width:30%;font-family:Arial,sans-serif;font-size:11px">' + esc_(k) + '</td><td style="padding:5px 0"><b>' + esc_(v) + '</b></td></tr>').join('') + '</table>';
  const body = intro + facts + what + '<p style="margin:14px 0 4px"><b>Reasons</b></p>' + letterBody_(d.reason) + (d.conditions ? '<p style="margin:14px 0 4px"><b>Conditions</b></p>' + letterBody_(d.conditions) : '') +
    '<p style="margin-top:14px;font-size:11.5px;color:#2F3742">This decision is made under the JSAM Policy (' + esc_(siteUrl_().replace(/^https?:\/\//, '')) + '/policies/jsam/). ' + (action === 'close' || action === 'admit' ? '' : 'You may reply to it, or appeal it, within 30 days by writing to ' + esc_(jsamEmail_()) + ' or through the ACRI Journals portal. ') + 'Decisions of JSAM never affect editorial decisions on individual manuscripts.</p>';
  return letterheadHtml_({ committee: 'jsam', ref: d.ref, date: today_(), to: d.to, subject: A[1] + ': ' + name, docTitle: A[1], bodyHtml: body, sigs: sigsFor_('jsam'), sigLead: 'For JSAM, ACRI Journals' });
}

// ------------------------------------------------------------ the journal's side (portal session)
/** The EIC or Journal Admin sees the JSAM notices about their journal and can reply or appeal. */
function jsam_notices(p, u) {
  const mine = all_('Journals').map(r => r.slug).filter(s => isLead_(u, s));
  need_(mine.length, 'Not allowed.');
  const items = all_('JsamCases').filter(c => c.kind === 'monitoring' && mine.indexOf(c.journal) >= 0).map(c => {
    const entries = where_('JsamLog', l => l.caseId === c.id && l.letterFileId).map(l => ({ ref: l.ref, ts: l.ts, action: (JSAM_ACTIONS[l.action] || [l.action])[1] || l.action }));
    return { id: c.id, ref: c.ref, journal: c.journal, code: journalRow_(c.journal).code, status: c.status, journalStatus: (JSAM_LEVELS[jsamStatusOf_(c.journal)] || {}).label, letters: entries, responses: (Array.isArray(c.responses) ? c.responses : []).filter(r => r.by === u.id || isLead_(u, c.journal)) };
  }).filter(x => x.letters.length);
  return { ok: true, items: items, email: jsamEmail_() };
}
function jsam_journalRespond(p, u) {
  const c = jsCase_(p.id); need_(c.kind === 'monitoring' && isLead_(u, c.journal), 'Only the Editor-in-Chief or Journal Admin of this journal can reply.');
  need_(String(p.text || '').trim().length >= 20, 'Write your reply to JSAM.');
  const kind = p.appeal ? 'appeal' : 'reply';
  const list = (Array.isArray(c.responses) ? c.responses : []).concat([{ ts: now_(), by: u.id, name: nameOf_(u), kind: kind, text: String(p.text).trim().slice(0, 8000) }]);
  update_('JsamCases', 'id', c.id, { responses: list, status: c.status === 'closed' && kind === 'appeal' ? 'open' : c.status, updated: now_() });
  insert_('JsamLog', { ref: c.ref, ts: now_(), caseId: c.id, journal: c.journal, action: kind === 'appeal' ? 'appeal_received' : 'reply_received', reason: String(p.text).trim().slice(0, 6000), by: u.id, byEmail: u.email, prevStatus: '', newStatus: '', letterFileId: '', notified: '' });
  mailTemplate_('jsam_reply', [jsamEmail_(), jsamAdminEmail_()].filter(Boolean), { ref: c.ref, kind: kind, journal: journalRow_(c.journal).name, who: nameOf_(u), text: String(p.text).trim(), link: jsamUrl_('case/' + c.id) });
  return { ok: true, message: (kind === 'appeal' ? 'Appeal' : 'Reply') + ' sent to JSAM.' };
}

// ------------------------------------------------------------ JSAM emails (from jsam@)
Object.assign(TEMPLATES, {
  jsam_new: d => [`[JSAM] New ${d.kind.toLowerCase()} case ${d.ref}`, `<p>A new ${d.kind.toLowerCase()} case is open in JSAM:</p><p><b>${esc_(d.title)}</b></p><p>Please read it and give your comments and recommendation in JSAM. JSAM membership and discussions are confidential.</p>${btn_(d.link, 'Open in JSAM')}<p style="color:#5E6875;font-size:13px">You receive this as a member of JSAM. The JSAM Administrator can switch these emails off for you.</p>`],
  jsam_action: d => [`JSAM: ${d.title} · ${d.journal}`, `<p>Dear ${esc_(d.name || 'Colleague')},</p><p>JSAM, the Journal Standards, Admissions and Monitoring Committee of ACRI Journals, has made a decision about <b>${esc_(d.journal)}</b>:</p><p style="font-size:17px"><b>${esc_(d.action)}</b></p><p>The signed letter is attached (reference <b>${esc_(d.ref)}</b>; check it at <a href="${d.verify}">${esc_(d.verify.replace(/^https?:\/\//, ''))}</a>).</p>${d.respond && d.link ? `<p>You can reply, or appeal, in the portal under <b>Journal admin → JSAM notices</b>, or by replying to this email.</p>${btn_(d.link, 'Reply to JSAM')}` : d.respond ? '<p>You can reply to this email.</p>' : ''}`],
  jsam_reply: d => [`[JSAM] ${d.kind === 'appeal' ? 'Appeal' : 'Reply'} received: ${d.ref}`, `<p>${esc_(d.who)} has sent ${d.kind === 'appeal' ? 'an <b>appeal</b>' : 'a reply'} for <b>${esc_(d.journal)}</b> (case ${esc_(d.ref)}).</p>${quote_(d.text)}${btn_(d.link, 'Open in JSAM')}`],
});

// ------------------------------------------------------------ article record (evidence from AES, without asking the journal)
/** JSAM can look up any article by its ID (IJSRI-2026-001), article number (e2026001) or DOI and see everything AES and
 *  the publishing repository hold about it: the dates printed on the article page, the AES submission record, every
 *  activity, review, file and email with its timestamp, and the repository commits. AES then flags what does not add up
 *  (for example, same-day receipt, acceptance and publication, or a stated peer review with no review in AES).
 *  JSAM members see reviewers as "Reviewer 1, 2…"; only the JSAM Administrator sees their names. Every lookup is logged. */
const EDITOR_ONLY_TYPES = ['Editorial', 'Book Review', 'Correction', 'Retraction', 'Erratum'];
function jsamResolveArticle_(q, journal) {
  const s = String(q || '').trim(); need_(s, 'Enter an article ID, article number or DOI.');
  const codes = {}; all_('Journals').forEach(r => codes[r.slug] = r.code);
  const subs = all_('Submissions');
  let doi = s.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
  if (/^10\.\d{4,}\//.test(doi)) {
    const hit = subs.filter(x => String(x.doi).toLowerCase() === doi.toLowerCase());
    if (hit.length) return hit.map(x => ({ id: x.id, journal: x.journal }));
    const z = doi.match(/zenodo\.(\d+)$/i); // published articles keep their Zenodo id; find them in the repository
    const out = [];
    Object.keys(codes).forEach(j => { (gh_('get', '/contents/content/articles/' + j + '?ref=' + prop_('GITHUB_BRANCH', 'main')) || []).forEach(d => { if (d.type !== 'dir') return; const a = ghJson_('content/articles/' + j + '/' + d.name + '/article.json'); if (a && (String(a.doi).toLowerCase() === doi.toLowerCase() || (z && String(a.zenodo) === z[1]))) out.push({ id: d.name, journal: j }); }); });
    need_(out.length, 'No article with the DOI ' + doi + ' was found in ACRI Journals.');
    return out;
  }
  const m = s.toUpperCase().match(/^([A-Z]{2,10})-(\d{4})-(\d{1,4})$/);
  if (m) { const j = Object.keys(codes).find(k => codes[k] === m[1]); need_(j, 'No journal has the code ' + m[1] + '.'); return [{ id: m[1] + '-' + m[2] + '-' + ('000' + m[3]).slice(-3), journal: j }]; }
  const e = s.toLowerCase().match(/^e?(\d{4})(\d{3,4})$/);
  need_(e, 'Enter an article ID (IJSRI-2026-001), an article number (e2026001) or a DOI (10.5281/zenodo.…).');
  const js = journal ? [journal] : Object.keys(codes);
  const out = js.map(j => ({ id: codes[j] + '-' + e[1] + '-' + e[2].slice(-3), journal: j })).filter(c => subs.some(x => x.id === c.id) || ghJson_('content/articles/' + c.journal + '/' + c.id + '/article.json'));
  need_(out.length, 'No article e' + e[1] + e[2] + ' was found' + (journal ? ' in ' + codes[journal] : '') + '.');
  return out;
}
function ghJson_(path) { try { const t = ghRead_(path); return t ? JSON.parse(t) : null; } catch (e) { return null; } }

function jsam_record(p, u) {
  const role = needJsam_(u);
  const cands = jsamResolveArticle_(p.q, p.journal);
  if (cands.length > 1 && !p.pick) return { ok: true, choose: cands.map(c => ({ id: c.id, journal: c.journal, code: journalRow_(c.journal).code })) };
  const c = p.pick ? cands.find(x => x.id === p.pick) || cands[0] : cands[0];
  need_(role === 'admin' || !activeAppointments_(c.journal).some(a => a.userId === u.id), 'You serve on this journal, so you cannot examine its records.');
  const j = journalRow_(c.journal), users = {}; all_('Users').forEach(x => users[x.id] = x);
  const who = (id) => id === 'system' ? 'AES (automatic)' : users[id] ? nameOf_(users[id]) : (id || '—');
  const pub = ghJson_('content/articles/' + c.journal + '/' + c.id + '/article.json');
  const s = all_('Submissions').find(x => x.id === c.id) || null;
  const out = { ok: true, id: c.id, journal: c.journal, journalName: j.name, code: j.code, role: role, checkedAt: now_() };
  // What the published article page says
  if (pub) out.published = { title: pub.title + (pub.subtitle ? ': ' + pub.subtitle : ''), type: pub.type, received: dateIst_(pub.received), accepted: dateIst_(pub.accepted), published: dateIst_(pub.published), volume: pub.volume || '', issue: pub.issue || '', doi: pub.doi || '', articleNumber: pub.elocator || ('e' + c.id.split('-').slice(1).join('')),
    peerReview: pub.peerReview || (EDITOR_ONLY_TYPES.indexOf(pub.type) >= 0 ? 'Not externally peer reviewed (editorial review only)' : 'Double-blind peer review'), authors: (pub.authors || []).map(a => ((a.given || '') + ' ' + (a.family || '')).trim()), conflicts: (pub.info || {}).conflicts || '', addedToSite: pub.ingestedAt || '', url: siteUrl_() + '/journals/' + c.journal + '/fullarticle/' + c.id.toLowerCase() + '/' };
  // The AES record
  const reviews = s ? where_('Reviews', r => r.subId === s.id) : [], acts = s ? where_('Activity', a => a.subId === s.id) : [], files = s ? where_('Files', f => f.subId === s.id) : [];
  if (s) {
    const authorEmails = (s.authors || []).map(a => normEmail_(a.email));
    out.ms = { status: STATUS[s.status] || s.status, created: s.created, submittedAt: s.submittedAt, decision: s.decision, decisionAt: s.decisionAt, acceptedAt: s.acceptedAt, published: s.published, version: s.version, doi: s.doi,
      submitter: who(s.submitterId), handlingEditor: s.editorId ? who(s.editorId) : '', editorIsAuthor: !!(s.editorId && users[s.editorId] && authorEmails.indexOf(normEmail_(users[s.editorId].email)) >= 0) };
    out.reviews = reviews.map(r => ({ number: r.number, version: r.version, reviewer: role === 'admin' ? who(r.reviewerId) + (users[r.reviewerId] && users[r.reviewerId].affiliation ? ' (' + users[r.reviewerId].affiliation + ')' : '') : 'Reviewer ' + r.number, isAuthor: !!(users[r.reviewerId] && authorEmails.indexOf(normEmail_(users[r.reviewerId].email)) >= 0), status: r.status, invitedBy: who(r.invitedBy), invitedAt: r.invitedAt, respondedAt: r.respondedAt, submittedAt: r.submittedAt, recommendation: r.recommendation, due: r.due }));
    out.files = files.map(f => ({ kind: FILE_KINDS[f.kind] || f.kind, version: f.version, name: f.name, created: f.created, by: who(f.uploadedBy), active: String(f.active) !== 'false' }));
    out.ethics = where_('EthicsCases', e => e.subId === s.id).map(e => ({ ref: e.ref, status: EC_STATUS[e.status] || e.status, created: e.created, decidedAt: e.decidedAt }));
  }
  // Timeline: every timestamp AES and the repository hold for this article
  const T = [];
  acts.forEach(a => T.push({ ts: a.ts, src: 'AES activity', what: String(a.action).replace(/_/g, ' '), detail: a.detail || '', by: who(a.userId) }));
  reviews.forEach(r => { const n = role === 'admin' ? who(r.reviewerId) : 'Reviewer ' + r.number; if (r.invitedAt) T.push({ ts: r.invitedAt, src: 'Review', what: 'reviewer invited', detail: n + ' (v' + r.version + ')', by: who(r.invitedBy) }); if (r.respondedAt) T.push({ ts: r.respondedAt, src: 'Review', what: 'reviewer ' + (r.status === 'declined' ? 'declined' : 'responded'), detail: n, by: n }); if (r.submittedAt) T.push({ ts: r.submittedAt, src: 'Review', what: 'review report submitted', detail: n + (r.recommendation ? ' · recommends ' + r.recommendation : ''), by: n }); });
  files.forEach(f => T.push({ ts: f.created, src: 'File', what: 'file uploaded', detail: (FILE_KINDS[f.kind] || f.kind) + ' v' + f.version + ': ' + f.name, by: who(f.uploadedBy) }));
  all_('EmailLog').filter(m => String(m.subject).indexOf(c.id) >= 0).forEach(m => T.push({ ts: m.ts, src: 'Email', what: 'email ' + (m.status || 'sent'), detail: m.subject + (role === 'admin' ? ' → ' + m.to : ''), by: 'AES' }));
  let commits = [];
  try { commits = (gh_('get', '/commits?path=' + encodeURIComponent('content/articles/' + c.journal + '/' + c.id) + '&per_page=50&sha=' + prop_('GITHUB_BRANCH', 'main')) || []).map(k => ({ ts: k.commit.author.date, message: String(k.commit.message).split('\n')[0], by: k.commit.author.name, sha: String(k.sha).slice(0, 7) })); } catch (e) { }
  commits.forEach(k => T.push({ ts: k.ts, src: 'Repository', what: 'commit ' + k.sha, detail: k.message, by: k.by }));
  if (out.published && out.published.addedToSite) T.push({ ts: out.published.addedToSite, src: 'Repository', what: 'article files added to the website', detail: 'ingested', by: '' });
  out.timeline = T.filter(x => x.ts).sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  out.commits = commits;
  out.findings = jsamFindings_(out, s, reviews);
  try { jsamRecordExtra_(out, s, role); } catch (e) { console.error('record extra', e); }
  // Log the examination (in the case, if one is chosen)
  const cs = p.caseId ? find_('JsamCases', 'id', p.caseId) : null;
  insert_('JsamLog', { ref: cs ? cs.ref : 'RECORD', ts: now_(), caseId: cs ? cs.id : '', journal: c.journal, action: 'record_examined', reason: 'Editorial record of ' + c.id + ' examined. Findings: ' + out.findings.filter(f => f.level !== 'ok').map(f => f.text).join(' | ').slice(0, 4000), by: u.id, byEmail: u.email, prevStatus: '', newStatus: '', letterFileId: '', notified: '' });
  if (cs && p.addToCase && role === 'admin') {
    const txt = 'Editorial record of ' + c.id + ' (checked in AES, ' + fmtD_(today_()) + '):\n' + out.findings.map(f => (f.level === 'red' ? '✗ ' : f.level === 'amber' ? '! ' : '✓ ') + f.text).join('\n');
    update_('JsamCases', 'id', cs.id, { comments: (Array.isArray(cs.comments) ? cs.comments : []).concat([{ ts: now_(), by: u.id, name: nameOf_(u) + ' (article record)', text: txt }]), updated: now_() });
    out.addedToCase = cs.ref;
  }
  return out;
}
/** Automatic checks. red = contradicts the published record; amber = needs explaining; ok = consistent. */
function jsamFindings_(o, s, reviews) {
  const F = [], P = o.published, d10 = (x) => dateIst_(x);
  const add = (level, text) => F.push({ level: level, text: text });
  const reviewed = P ? !/not externally peer reviewed/i.test(P.peerReview) : true;
  if (!s) add('red', 'There is no submission record in AES for ' + o.id + '. The article did not go through the AES submission and peer review workflow; it was added to the website directly' + (P && P.addedToSite ? ' on ' + fmtD_(P.addedToSite) : '') + (o.commits.length ? ' (repository commit by ' + o.commits[o.commits.length - 1].by + ')' : '') + '. AES therefore holds no reviewer invitations, reports or editorial decision for it.');
  if (P) {
    if (P.received && P.received === P.accepted && P.accepted === P.published) add('red', 'The article page gives the same date (' + fmtD_(P.received) + ') for receipt, acceptance and publication.');
    else if (P.received && P.accepted && P.received === P.accepted) add('amber', 'The article page gives the same date for receipt and acceptance (' + fmtD_(P.received) + ').');
    if (!P.volume) add('amber', 'The article has no volume or issue in its published metadata.');
  }
  const done = reviews.filter(r => r.status === 'submitted');
  if (reviewed && P) {
    if (s && !done.length) add('red', 'The article page says "' + P.peerReview + '", but AES has no submitted review report for this manuscript.');
    else if (s && done.length < 2 && !/review/i.test(P.type || '') ) add('amber', 'Only ' + done.length + ' review report' + (done.length === 1 ? '' : 's') + ' in AES; the policy asks for at least two for research articles.');
    else if (s && done.length < 2) add('amber', 'Only ' + done.length + ' review report' + (done.length === 1 ? '' : 's') + ' in AES.');
    else if (!s) add('red', 'The article page says "' + P.peerReview + '", but there is no AES record of any review.');
  }
  if (s) {
    const acc = s.acceptedAt || (s.decision === 'accept' ? s.decisionAt : '');
    if (acc && done.some(r => String(r.submittedAt) > String(acc))) add('red', 'A review report was submitted after the manuscript was accepted.');
    if (acc && s.submittedAt && (new Date(acc) - new Date(s.submittedAt)) < 7 * 864e5 && reviewed) add('amber', 'Accepted ' + Math.max(0, Math.round((new Date(acc) - new Date(s.submittedAt)) / 864e5)) + ' day(s) after submission.');
    if (P && P.received && s.submittedAt && P.received !== d10(s.submittedAt)) add('amber', 'The received date on the article page (' + fmtD_(P.received) + ') differs from the AES submission date (' + fmtD_(s.submittedAt) + ').');
    if (P && P.accepted && acc && P.accepted !== d10(acc)) add('amber', 'The accepted date on the article page (' + fmtD_(P.accepted) + ') differs from the AES acceptance date (' + fmtD_(acc) + ').');
    if (o.ms.editorIsAuthor) add('red', 'The handling editor is one of the authors.');
    if ((o.reviews || []).some(r => r.isAuthor)) add('red', 'An author of the manuscript was invited as a reviewer.');
    if (!s.editorId && reviewed) add('amber', 'No handling editor was assigned in AES.');
    if (done.length >= 2 && !F.some(f => f.level === 'red')) add('ok', done.length + ' review reports are on record in AES, before acceptance.');
  }
  if (!F.length) add('ok', 'No inconsistencies found between the article page and the AES record.');
  return F;
}

// ===== 23_Certificates.gs =====
/** Certificates on the ACRI Journals letterhead, made as DRAFTS and issued by the journal office.
 *
 *  Drafts are made automatically:
 *   - Certificate of Peer Review: when a reviewer submits their report (one per review).
 *   - Certificate of Publication: when an article is published (one per author). Also for any older article, on request.
 *   - Certificate of Participation / Presentation: after a conference ends (attendees marked as present / accepted papers).
 *  Nothing is sent automatically. The office opens Admin → Letters & email → Certificates, previews a draft (on screen or
 *  as a PDF marked PREVIEW), corrects the name or email if needed, and clicks Issue: the certificate gets its ACRIJ
 *  reference number, is saved as a PDF, registered for /verify/ and emailed to the recipient as an attachment. */

const CERT_KINDS = {
  review: { label: 'Certificate of Peer Review', code: 'RVC', doc: 'cert_review' },
  publication: { label: 'Certificate of Publication', code: 'COP', doc: 'cop' },
  participation: { label: 'Certificate of Participation', code: 'CPC', doc: 'cert_conf' },
  presentation: { label: 'Certificate of Presentation', code: 'CPP', doc: 'cert_conf' },
};
Object.assign(DOC_TYPES, { cert_review: 'Certificate of peer review', cert_conf: 'Conference certificate' });

/** Make a draft unless one already exists for the same thing and person. Returns the row. */
function certDraft_(o) {
  const key = (x) => [x.kind, x.subjectId, normEmail_(x.email) || String(x.name || '').toLowerCase()].join('|');
  const k = key(o), have = where_('Certs', c => c.status !== 'void' && key(c) === k)[0];
  if (have) return have;
  return insert_('Certs', { id: uid_('CT'), kind: o.kind, status: 'draft', journal: o.journal || '', confId: o.confId || '', subjectId: o.subjectId || '', name: String(o.name || '').trim(), email: normEmail_(o.email), title: o.title || '', details: o.details || {}, created: now_() });
}

// ------------------------------------------------------------ automatic drafts
/** Reviewer submitted a report. */
function certDraftReview_(r, s) {
  const rv = find_('Users', 'id', r.reviewerId); if (!rv) return null;
  return certDraft_({ kind: 'review', journal: s.journal, subjectId: r.id, name: nameOf_(rv) + (rv.degrees ? ', ' + rv.degrees : ''), email: rv.email, details: { subId: s.id, affiliation: rv.affiliation || '', reviewedOn: today_() } });
}
/** An article is published: one draft per author (emails come from the submission, when there is one). */
function certDraftsForArticle_(journal, id) {
  const a = articleJson_(journal, id); need_(a && a.status === 'published', 'Article ' + id + ' is not published yet.');
  const s = find_('Submissions', 'id', id), subAuthors = (s && s.authors) || [];
  return (a.authors || []).map((au, n) => {
    const nm = ((au.given || '') + ' ' + (au.family || '')).trim() + (au.degrees ? ', ' + au.degrees : '');
    const affs = (au.affiliations || []).map(x => ((a.affiliations || []).find(f => String(f.id) === String(x)) || {}).name).filter(String);
    const em = au.email || (subAuthors[n] && subAuthors[n].email) || '';
    return certDraft_({ kind: 'publication', journal: journal, subjectId: id + '#' + n, name: nm, email: em, title: String(a.title || '').replace(/<[^>]+>/g, ''),
      details: { articleId: id, author: n, authors: (a.authors || []).length, affiliation: affs.join('; '), type: a.type || 'article', volume: a.volume || '', issue: a.issue || '', published: a.published || '', firstPage: a.firstPage || '', lastPage: a.lastPage || '', elocator: a.elocator || '', doi: a.doi || '' } });
  });
}

// ------------------------------------------------------------ the certificate (on the letterhead)
function certBody_(c) {
  const d = c.details || {}, j = c.journal ? journalRow_(c.journal) : null, cf = c.confId ? find_('Conferences', 'id', c.confId) : null;
  const big = (t) => '<div style="font-size:27px;line-height:1.25;color:#0B2545;margin:10px 0 4px">' + esc_(t) + '</div>';
  const small = (t) => t ? '<div style="font-family:Arial,sans-serif;font-size:11px;color:#5E6875">' + esc_(t) + '</div>' : '';
  const em = (t) => '<div style="font-size:18px;font-style:italic;line-height:1.4;margin:6px 24px 10px">“' + esc_(t) + '”</div>';
  const month = (iso) => iso ? Utilities.formatDate(new Date(String(iso).slice(0, 10) + 'T12:00:00Z'), 'Asia/Kolkata', 'MMMM yyyy') : '';
  let html = '<div style="text-align:center;font-size:14.5px;line-height:1.65;margin:26px 0 8px"><div>This is to certify that</div>' + big(c.name) + small(d.affiliation || d.institution);
  if (c.kind === 'review') {
    html += '<div style="margin-top:16px">has served as a peer reviewer for</div><div style="font-size:18px;color:' + ((j && j.accent) || '#0B2545') + ';margin:4px 0"><b>' + esc_(j ? j.name : '') + '</b></div>' +
      '<div>and completed the review of a manuscript in ' + esc_(month(d.reviewedOn || c.created)) + '.</div>' +
      '<div style="font-family:Arial,sans-serif;font-size:10.5px;color:#5E6875;margin-top:12px">Peer review at ' + esc_(j ? j.code : 'the journal') + ' is double-blind, so the manuscript is not named on this certificate.</div>' +
      '<div style="margin-top:16px">We thank them for the time, expertise and care they have given to the research community.</div>';
  } else if (c.kind === 'publication') {
    const pages = d.firstPage ? 'pp. ' + d.firstPage + (d.lastPage ? '–' + d.lastPage : '') : (d.elocator || '');
    const where = (d.volume ? 'Volume ' + d.volume + (d.issue ? ', Issue ' + d.issue : '') + ' (' + month(d.published) + ')' : 'published online ' + fmtD_(d.published)) + (pages ? ', ' + pages : '');
    html += '<div style="margin-top:14px">has ' + (Number(d.authors) > 1 ? 'co-authored' : 'authored') + ' the ' + esc_(String(d.type || 'article').toLowerCase()) + '</div>' + em(c.title) +
      '<div>published after peer review in</div><div style="font-size:18px;color:' + ((j && j.accent) || '#0B2545') + ';margin:4px 0"><b>' + esc_(j ? j.name : '') + '</b>' + (j && j.issnOnline ? '<span style="font-size:13px;color:#5E6875"> (e-ISSN ' + esc_(j.issnOnline) + ')</span>' : '') + '</div>' +
      '<div>' + esc_(where) + '</div>' + (d.doi ? '<div style="font-family:Arial,sans-serif;font-size:11.5px;margin-top:6px">DOI: <b>' + esc_(d.doi) + '</b></div>' : '');
  } else {
    const when = cf ? confDates_(cf) : '', place = cf ? (cf.mode === 'online' ? 'online' : 'at ' + [cf.venue, cf.city].filter(String).join(', ')) : '';
    html += '<div style="margin-top:14px">' + (c.kind === 'presentation' ? 'presented the paper' : 'participated in') + '</div>' +
      (c.kind === 'presentation' ? em(c.title) + '<div>at</div>' : '') +
      '<div style="font-size:19px;color:#0B2545;margin:4px 0"><b>' + esc_(cf ? cf.name : c.title) + '</b></div>' +
      (cf && cf.theme ? '<div style="font-style:italic;color:#2F3742">' + esc_(cf.theme) + '</div>' : '') +
      '<div>held ' + esc_(place) + (when ? ' on ' + esc_(when) : '') + '.</div>';
  }
  return html + '</div>';
}
function certHtml_(c, preview) {
  const K = CERT_KINDS[c.kind], conf = c.kind === 'participation' || c.kind === 'presentation';
  let html = letterheadHtml_({ journal: conf ? '' : c.journal, ref: c.ref || '', refLabel: preview ? 'given when issued' : '', date: c.issuedAt || today_(), docTitle: K.label, bodyHtml: certBody_(c), sigs: certSigs_(c) }); // who signs: Settings → Signatures
  if (preview) html = html.replace('<body>', '<body><div style="background:#FDECEA;color:#B42318;border:1px solid #F4B5AE;font-family:Arial,sans-serif;font-size:11px;font-weight:bold;letter-spacing:2px;text-align:center;padding:6px;margin-bottom:10px">PREVIEW · NOT A VALID CERTIFICATE UNTIL ISSUED</div>');
  return html;
}
function pdfBlob_(html, name) { const b = Utilities.newBlob(html, 'text/html', 'doc.html').getAs('application/pdf'); b.setName(name); return b; }
function certFileName_(c) { return CERT_KINDS[c.kind].label + ' - ' + String(c.name).replace(/[^\w\- ]+/g, '').slice(0, 60) + (c.ref ? ' - ' + c.ref.replace(/\//g, '-') : '') + '.pdf'; }

// ------------------------------------------------------------ the office: list, preview, correct, issue
function certView_(c) {
  const d = c.details || {}, cf = c.confId ? find_('Conferences', 'id', c.confId) : null;
  let about = '';
  if (c.kind === 'review') about = 'Review of ' + (d.subId || '');
  if (c.kind === 'publication') about = d.articleId + (c.title ? ' · ' + c.title : '');
  if (cf) about = (cf.short || cf.name) + (c.kind === 'presentation' ? ' · ' + c.title : '');
  return { id: c.id, kind: c.kind, label: CERT_KINDS[c.kind].label, status: c.status, journal: c.journal, conf: cf ? (cf.short || cf.name) : '', name: c.name, email: c.email, title: c.title, about: about, ref: c.ref || '', created: c.created, issuedAt: c.issuedAt || '', sentTo: c.sentTo || '' };
}
function cert_list(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const items = all_('Certs').filter(c => (!p.kind || c.kind === p.kind) && (!p.status || c.status === p.status) && c.status !== 'void').map(certView_).reverse();
  const n = {}; all_('Certs').forEach(c => { if (c.status === 'draft') n[c.kind] = (n[c.kind] || 0) + 1; });
  return { ok: true, items: items.slice(0, 500), drafts: n, kinds: Object.keys(CERT_KINDS).map(k => ({ key: k, label: CERT_KINDS[k].label })) };
}
function certRow_(id) { const c = find_('Certs', 'id', id); need_(c && c.status !== 'void', 'Certificate not found.'); return c; }
function cert_preview(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id);
  if (p.pdf) { const b = pdfBlob_(certHtml_(c, c.status === 'draft'), (c.status === 'draft' ? 'PREVIEW ' : '') + certFileName_(c)); return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) }; }
  return { ok: true, html: certHtml_(c, c.status === 'draft') };
}
function cert_update(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id); need_(c.status === 'draft', 'Only drafts can be changed. Revoke the issued certificate and make a new draft instead.');
  const patch = {};
  if (p.name !== undefined) { need_(String(p.name).trim().length > 1, 'Enter the name as it should appear.'); patch.name = String(p.name).trim(); }
  if (p.email !== undefined) patch.email = normEmail_(p.email);
  if (p.title !== undefined && c.kind !== 'review') patch.title = String(p.title).trim();
  if (p.affiliation !== undefined) patch.details = Object.assign({}, c.details || {}, { affiliation: String(p.affiliation).trim() });
  update_('Certs', 'id', c.id, patch);
  return { ok: true };
}
function cert_discard(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id); need_(c.status === 'draft', 'Only drafts can be discarded.');
  update_('Certs', 'id', c.id, { status: 'void' });
  return { ok: true };
}
/** Issue one or more drafts: reference number, PDF, register (for /verify/) and email with the PDF attached. */
function cert_issue(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const ids = [].concat(p.ids || p.id || []).slice(0, 15);
  need_(ids.length, 'Choose at least one certificate.');
  return certIssueIds_(ids, u.email);
}
/** Issue drafts: reference number, PDF on the letterhead, register, email. by = the issuer's email or 'system'. */
function certIssueIds_(ids, by) {
  const out = [], u = { email: by };
  ids.forEach(id => {
    try {
      const c = certRow_(id); if (c.status !== 'draft') { out.push({ id: id, ok: false, error: 'Already issued.' }); return; }
      const K = CERT_KINDS[c.kind], ref = nextRef_(K.code), when = today_();
      const x = Object.assign({}, c, { ref: ref, issuedAt: when });
      const pdf = htmlToPdf_(certHtml_(x, false), certFileName_(x), lettersFolder_('Certificates'));
      const sum = sigSummary_(certSigs_(c)), det = Object.assign({}, c.details || {}, { signedBy: sum.signedBy, unsigned: sum.unsigned });
      update_('Certs', 'id', c.id, { status: 'issued', ref: ref, fileId: pdf.id, issuedAt: when, issuedBy: u.email, sentTo: c.email || '', details: det });
      const cf = c.confId ? find_('Conferences', 'id', c.confId) : null;
      registerDoc_({ ref: ref, type: K.doc, journal: c.journal, to: c.name, subject: K.label + ' issued to ' + c.name + (cf ? ' · ' + cf.name : c.journal ? ' · ' + journalRow_(c.journal).code : ''), fileId: pdf.id, by: u.email });
      if (c.email) certMail_(x, pdf);
      out.push({ id: id, ok: true, ref: ref, emailed: !!c.email });
    } catch (e) { out.push({ id: id, ok: false, error: String(e.message || e) }); }
  });
  const done = out.filter(x => x.ok).length;
  return { ok: true, results: out, message: done + ' certificate' + (done === 1 ? '' : 's') + ' issued' + (out.some(x => x.ok && !x.emailed) ? ' (those without an email address were not sent: download them instead)' : '') + '.' };
}
function certMail_(c, pdf) {
  const cf = c.confId ? find_('Conferences', 'id', c.confId) : null, j = c.journal && !cf ? journalRow_(c.journal) : null;
  mailTemplate_('cert_issued', c.email, { name: String(c.name).replace(/,.*$/, ''), label: CERT_KINDS[c.kind].label, what: cf ? cf.name : j ? j.name : 'ACRI Journals', ref: c.ref, verify: verifyUrl_(c.ref) }, { journal: j ? c.journal : '', attachments: [{ name: pdf.name, b64: pdf.b64 }] });
}
function cert_resend(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id); need_(c.status === 'issued', 'Issue the certificate first.');
  if (p.email) { update_('Certs', 'id', c.id, { email: normEmail_(p.email), sentTo: normEmail_(p.email) }); c.email = normEmail_(p.email); }
  need_(c.email, 'Add an email address.');
  const f = DriveApp.getFileById(c.fileId), b = f.getBlob();
  certMail_(c, { name: f.getName(), b64: Utilities.base64Encode(b.getBytes()) });
  return { ok: true, message: 'Sent to ' + c.email + '.' };
}
function cert_revoke(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = certRow_(p.id); need_(c.status === 'issued', 'Only issued certificates can be revoked.');
  update_('Certs', 'id', c.id, { status: 'revoked' });
  return { ok: true, message: 'Revoked. /verify/ now shows ' + c.ref + ' as revoked.' };
}
function cert_file(p, u) {
  const c = certRow_(p.id);
  need_(isOffice_(u) || (c.email && c.email === normEmail_(u.email)), 'Not allowed.');
  need_(c.status === 'issued' || c.status === 'revoked', 'This certificate has not been issued yet.');
  const f = DriveApp.getFileById(c.fileId);
  return { ok: true, name: f.getName(), mime: 'application/pdf', data: Utilities.base64Encode(f.getBlob().getBytes()) };
}
/** Make publication drafts for any published article (for example back issues). */
function cert_make(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  need_(p.journal && p.articleId, 'Choose the journal and enter the article ID.');
  const made = certDraftsForArticle_(p.journal, String(p.articleId).trim().toUpperCase());
  return { ok: true, message: made.length + ' draft' + (made.length === 1 ? '' : 's') + ' ready (one per author).' };
}
/** Anyone signed in: the certificates issued to their email address. */
function cert_mine(p, u) {
  const e = normEmail_(u.email);
  return { ok: true, items: where_('Certs', c => c.email === e && c.status === 'issued').map(certView_).reverse() };
}
/** /verify/: an issued certificate that was later revoked shows as revoked. */
function certVerifyStatus_(ref) { const c = all_('Certs').find(x => x.ref === ref); return c && c.status === 'revoked' ? 'Revoked' : ''; }

Object.assign(TEMPLATES, {
  cert_issued: d => [`Your ${d.label}`, `<p>Dear ${esc_(d.name)},</p><p>Please find attached your <b>${esc_(d.label)}</b> from <b>${esc_(d.what)}</b>.</p><p>Reference number: <b>${esc_(d.ref)}</b>. Anyone can check that it is genuine at <a href="${d.verify}">${esc_(d.verify.replace(/^https?:\/\//, ''))}</a>.</p><p>With our thanks,<br>ACRI Journals</p>`],
});

// ===== 24_Conferences.gs =====
/** Conferences hosted by ACRI Journals.
 *
 *  The office creates a conference (dates, venue, registration window, capacity, call for papers, linked journal) and
 *  publishes it: AES commits content/conferences/<slug>.json and the website builds /conferences/<slug>/, with the
 *  registration form. People register without an account; papers are submitted from the portal (ACRI One account).
 *  Accepted papers can be forwarded to the linked journal, where they go through the journal's normal peer review.
 *
 *  After the conference (all automatic, from the daily tick):
 *   - day after the end:   certificate drafts (participation for attendees marked present, presentation for accepted papers)
 *   - end + 14 days:       feedback request (NPS) to everyone registered, through ZeptoMail; open for 14 days
 *   - end + 28 days:       ALL personal data is deleted: registrations, attendance, papers and their files, feedback
 *                          answers, unissued certificate drafts and the email log entries. What remains: number of people
 *                          registered and present, number of papers, the NPS score, and which forwarded papers were
 *                          published (public articles). Issued certificates stay in the register so /verify/ works. */

const CONF_FEEDBACK_AFTER = 14, CONF_DELETE_AFTER = 28;
const CONF_MODES = { 'in-person': 'In person', online: 'Online', hybrid: 'In person and online' };
const CONF_CATEGORIES = ['Participant', 'Student', 'Faculty / researcher', 'Presenter', 'Guest'];

function addDaysTo_(iso, n) { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function confDates_(c) { const a = String(c.start || '').slice(0, 10), b = String(c.end || c.start || '').slice(0, 10); return a === b || !b ? fmtD_(a) : fmtD_(a) + ' to ' + fmtD_(b); }
function confRow_(idOrSlug) { const c = all_('Conferences').find(x => x.id === idOrSlug || x.slug === idOrSlug); need_(c, 'Conference not found.'); return c; }
function confEnd_(c) { return String(c.end || c.start).slice(0, 10); }
function confPhase_(c) {
  const t = today_(), end = confEnd_(c);
  if (c.purgedAt) return 'archived';
  if (c.status !== 'published') return c.status || 'draft';
  if (t < String(c.start).slice(0, 10)) return 'upcoming';
  if (t <= end) return 'live';
  if (t < addDaysTo_(end, CONF_FEEDBACK_AFTER)) return 'ended';
  if (t < addDaysTo_(end, CONF_DELETE_AFTER)) return 'feedback';
  return 'closing';
}
function confRegs_(c) { return where_('ConfRegs', r => r.confId === c.id); }
function confActive_(c) { return confRegs_(c).filter(r => r.status === 'registered'); }
function npsOf_(rows) {
  const n = rows.filter(r => r.nps !== '' && r.nps != null).map(r => Number(r.nps));
  if (!n.length) return { nps: null, responses: 0 };
  const pro = n.filter(x => x >= 9).length, det = n.filter(x => x <= 6).length;
  return { nps: Math.round((pro - det) / n.length * 100), responses: n.length, promoters: pro, passives: n.length - pro - det, detractors: det };
}
function confRegOpen_(c) {
  const t = today_();
  if (c.status !== 'published' || c.purgedAt) return { open: false, reason: 'Registration is closed.' };
  if (c.regOpen && t < String(c.regOpen).slice(0, 10)) return { open: false, reason: 'Registration opens on ' + fmtD_(c.regOpen) + '.' };
  if (t > String(c.regClose || c.end || c.start).slice(0, 10)) return { open: false, reason: 'Registration has closed.' };
  return { open: true };
}

// ------------------------------------------------------------ the public website file
function confPublic_(c) {
  const d = c.details || {};
  const o = { id: c.id, slug: c.slug, name: c.name, short: c.short, theme: c.theme, description: c.description, start: c.start, end: c.end, venue: c.venue, city: c.city, mode: c.mode,
    regOpen: c.regOpen, regClose: c.regClose, capacity: Number(c.capacity) || 0, fee: c.fee, papers: String(c.papers) === 'true', paperDeadline: c.paperDeadline, journal: c.journal, contactEmail: c.contactEmail,
    tracks: d.tracks || [], schedule: d.schedule || '', speakers: d.speakers || [], categories: d.categories && d.categories.length ? d.categories : CONF_CATEGORIES, status: c.status, updated: now_() };
  if (c.stats && c.purgedAt) o.stats = c.stats;
  return o;
}
function confCommit_(c) {
  try { ghCommit_([{ path: 'content/conferences/' + c.slug + '.json', text: JSON.stringify(confPublic_(c), null, 2) }], 'Conference: ' + (c.short || c.name)); return ''; }
  catch (e) { console.error('conference commit', e); return String(e.message || e); }
}

// ------------------------------------------------------------ the office
function conf_list(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  return { ok: true, items: all_('Conferences').map(c => { const r = confRegs_(c); return { id: c.id, slug: c.slug, name: c.name, short: c.short, start: c.start, end: c.end, city: c.city, status: c.status, phase: confPhase_(c), registered: c.purgedAt ? (c.stats || {}).registered : r.filter(x => x.status === 'registered').length, papers: c.purgedAt ? (c.stats || {}).papers : where_('ConfPapers', x => x.confId === c.id).length, nps: c.purgedAt ? (c.stats || {}).nps : npsOf_(where_('ConfFeedback', f => f.confId === c.id)).nps }; }).reverse(), journals: all_('Journals').filter(j => j.active && !j.partner).map(j => ({ slug: j.slug, code: j.code })) };
}
function conf_get(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = confRow_(p.id); delete c._row;
  const regs = confRegs_(c).map(r => ({ id: r.id, name: r.name, email: r.email, phone: r.phone, institution: r.institution, category: r.category, status: r.status, attended: String(r.attended) === 'true', created: r.created, feedbackSent: !!r.feedbackAt }));
  const papers = where_('ConfPapers', x => x.confId === c.id).map(x => { const s = x.subId ? find_('Submissions', 'id', x.subId) : null; return { id: x.id, title: x.title, abstract: x.abstract, authors: x.authors || [], track: x.track, status: x.status, note: x.note, subId: x.subId, subStatus: s ? s.status : '', created: x.created, hasFile: !!x.fileId }; });
  const fb = where_('ConfFeedback', f => f.confId === c.id);
  const end = confEnd_(c);
  return { ok: true, conf: c, phase: confPhase_(c), regs: regs, papers: papers, feedback: Object.assign(npsOf_(fb), { comments: fb.map(f => ({ nps: f.nps, rating: f.rating, liked: f.liked, improve: f.improve })) }),
    timeline: { feedback: addDaysTo_(end, CONF_FEEDBACK_AFTER), deletion: addDaysTo_(end, CONF_DELETE_AFTER) }, published: confPublished_(c), certDrafts: where_('Certs', x => x.confId === c.id && x.status === 'draft').length };
}
function conf_save(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const f = p.conf || {}, old = f.id ? confRow_(f.id) : null;
  if (old) need_(!old.purgedAt, 'This conference is archived and can no longer be changed.');
  need_(String(f.name || '').trim().length > 3, 'Enter the name of the conference.');
  need_(/^\d{4}-\d{2}-\d{2}$/.test(f.start || ''), 'Choose the start date.');
  const end = f.end || f.start; need_(end >= f.start, 'The end date cannot be before the start date.');
  need_(CONF_MODES[f.mode || 'in-person'], 'Choose how the conference is held.');
  if ((f.mode || 'in-person') !== 'online') need_(String(f.venue || '').trim(), 'Enter the venue.');
  if (f.regClose) need_(f.regClose <= end, 'Registration must close by the last day of the conference.');
  if (f.journal) need_(all_('Journals').some(j => j.slug === f.journal), 'Choose a journal for the papers.');
  const slug = old ? old.slug : String(f.slug || f.short || f.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  need_(slug, 'Give the conference a short name.');
  if (!old) need_(!all_('Conferences').some(x => x.slug === slug), 'Another conference already uses the web address /conferences/' + slug + '/. Change the short name.');
  const patch = { name: String(f.name).trim(), short: String(f.short || '').trim(), theme: f.theme || '', description: f.description || '', start: f.start, end: end, venue: f.venue || '', city: f.city || '', mode: f.mode || 'in-person', onlineInfo: f.onlineInfo || '',
    regOpen: f.regOpen || '', regClose: f.regClose || end, capacity: Math.max(0, Number(f.capacity) || 0), fee: f.fee || 'Free', papers: !!f.papers, paperDeadline: f.paperDeadline || '', journal: f.journal || '', contactEmail: normEmail_(f.contactEmail) || controllerEmail_(),
    status: ['draft', 'published', 'cancelled'].indexOf(f.status) >= 0 ? f.status : 'draft', details: { tracks: [].concat(f.tracks || []).map(String).filter(Boolean), schedule: f.schedule || '', speakers: [].concat(f.speakers || []).filter(s => s && s.name), categories: [].concat(f.categories || []).map(String).filter(Boolean) }, updated: now_() };
  const c = old ? update_('Conferences', 'id', old.id, patch) : insert_('Conferences', Object.assign(patch, { id: uid_('CF'), slug: slug, created: now_(), createdBy: u.email }));
  // The website shows published (and cancelled) conferences; drafts stay private.
  let warn = '';
  if (c.status !== 'draft' || (old && old.status !== 'draft')) warn = confCommit_(c);
  if (old && old.status === 'published' && c.status === 'cancelled') confActive_(c).forEach(r => { try { mailTemplate_('conf_cancelled', r.email, { name: r.name, conf: c.name, contact: c.contactEmail }, {}); } catch (e) { } });
  return { ok: true, id: c.id, slug: c.slug, message: warn ? 'Saved, but the website could not be updated: ' + warn : c.status === 'published' ? 'Saved. The conference page will be live at /conferences/' + c.slug + '/ in a few minutes.' : 'Saved.' };
}
function conf_attend(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = confRow_(p.id); need_(!c.purgedAt, 'This conference is archived.');
  const ids = [].concat(p.regIds || []); need_(ids.length, 'Choose who attended.');
  ids.forEach(id => { const r = find_('ConfRegs', 'id', id); if (r && r.confId === c.id) update_('ConfRegs', 'id', id, { attended: !!p.attended }); });
  return { ok: true };
}
function conf_regCancel(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const r = find_('ConfRegs', 'id', p.regId); need_(r, 'Registration not found.');
  update_('ConfRegs', 'id', r.id, { status: 'cancelled' }); confPromote_(confRow_(r.confId));
  return { ok: true };
}
function conf_export(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = confRow_(p.id), q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const rows = [['Registration', 'Name', 'Email', 'Phone', 'Institution', 'Category', 'Status', 'Attended', 'Registered on']].concat(confRegs_(c).map(r => [r.id, r.name, r.email, r.phone, r.institution, r.category, r.status, String(r.attended) === 'true' ? 'yes' : '', String(r.created).slice(0, 10)]));
  return { ok: true, name: (c.short || c.slug) + ' registrations.csv', mime: 'text/csv', data: Utilities.base64Encode(rows.map(r => r.map(q).join(',')).join('\n'), Utilities.Charset.UTF_8) };
}

// ------------------------------------------------------------ registration (public, no account)
function conf_info(p) {
  const c = confRow_(p.slug); need_(c.status !== 'draft', 'Conference not found.');
  const o = confRegOpen_(c), n = confActive_(c).length, cap = Number(c.capacity) || 0;
  return { ok: true, phase: confPhase_(c), open: o.open, reason: o.reason || '', seatsLeft: cap ? Math.max(0, cap - n) : null, waitlist: !!(cap && n >= cap), papersOpen: String(c.papers) === 'true' && (!c.paperDeadline || today_() <= String(c.paperDeadline).slice(0, 10)) && !c.purgedAt };
}
function conf_register(p) {
  return withLock_(() => {
    const c = confRow_(p.slug), o = confRegOpen_(c); need_(o.open, o.reason);
    const name = String(p.name || '').trim(), email = normEmail_(p.email);
    need_(name.length > 1, 'Enter your full name.');
    need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email address.');
    need_(p.consent, 'Please agree to how your registration details are used.');
    const have = confRegs_(c).find(r => r.email === email && r.status !== 'cancelled');
    if (have) { confConfirmMail_(c, have); return { ok: true, already: true, message: 'You are already registered. We have sent your confirmation to ' + email + ' again.' }; }
    const cap = Number(c.capacity) || 0, full = cap && confActive_(c).length >= cap;
    const r = insert_('ConfRegs', { id: 'REG-' + uid_().slice(0, 8).toUpperCase(), confId: c.id, name: name.slice(0, 120), email: email, phone: String(p.phone || '').slice(0, 30), institution: String(p.institution || '').slice(0, 160), category: String(p.category || 'Participant').slice(0, 60), status: full ? 'waitlist' : 'registered', attended: false, token: token_(), created: now_() });
    confConfirmMail_(c, r);
    return { ok: true, id: r.id, waitlist: !!full, message: full ? 'The conference is full, so you are on the waiting list. We will email you if a place opens.' : 'You are registered. A confirmation has been sent to ' + email + '.' };
  });
}
function confRegLink_(r) { return siteUrl_() + '/conferences/my/?t=' + encodeURIComponent(r.token); }
function confConfirmMail_(c, r) {
  mailTemplate_(r.status === 'waitlist' ? 'conf_waitlist' : 'conf_registered', r.email, { name: r.name, conf: c.name, id: r.id, when: confDates_(c), where: c.mode === 'online' ? 'Online' : [c.venue, c.city].filter(String).join(', '), mode: CONF_MODES[c.mode], online: c.mode !== 'in-person' ? c.onlineInfo : '', link: confRegLink_(r), page: siteUrl_() + '/conferences/' + c.slug + '/', deleteOn: fmtD_(addDaysTo_(confEnd_(c), CONF_DELETE_AFTER)) }, {});
}
function confPromote_(c) {
  const cap = Number(c.capacity) || 0; if (!cap) return;
  let free = cap - confActive_(c).length;
  confRegs_(c).filter(r => r.status === 'waitlist').sort((a, b) => String(a.created).localeCompare(String(b.created))).forEach(r => {
    if (free <= 0) return; update_('ConfRegs', 'id', r.id, { status: 'registered' }); r.status = 'registered'; free--; try { confConfirmMail_(c, r); } catch (e) { }
  });
}
function confRegByToken_(t) { const r = find_('ConfRegs', 'token', String(t || '')); need_(r, 'This link is invalid or has expired. Registrations are deleted 28 days after a conference ends.'); return r; }
function conf_reg(p) {
  const r = confRegByToken_(p.t), c = confRow_(r.confId), ph = confPhase_(c);
  const done = where_('ConfFeedback', f => f.regId === r.id).length > 0;
  return { ok: true, conf: { name: c.name, slug: c.slug, when: confDates_(c), where: c.mode === 'online' ? 'Online' : [c.venue, c.city].filter(String).join(', ') }, name: r.name, id: r.id, status: r.status,
    canCancel: (r.status === 'registered' || r.status === 'waitlist') && today_() < String(c.start).slice(0, 10), feedback: { open: !!r.feedbackAt && ph === 'feedback' && r.status !== 'cancelled', done: done, closes: fmtD_(addDaysTo_(confEnd_(c), CONF_DELETE_AFTER - 1)) } };
}
function conf_cancel(p) {
  const r = confRegByToken_(p.t), c = confRow_(r.confId);
  need_(today_() < String(c.start).slice(0, 10), 'The conference has already started.');
  need_(r.status !== 'cancelled', 'This registration is already cancelled.');
  update_('ConfRegs', 'id', r.id, { status: 'cancelled' }); confPromote_(c);
  return { ok: true, message: 'Your registration is cancelled.' };
}
function conf_feedback(p) {
  const r = confRegByToken_(p.t), c = confRow_(r.confId);
  need_(r.feedbackAt && confPhase_(c) === 'feedback', 'Feedback for this conference is not open.');
  need_(!where_('ConfFeedback', f => f.regId === r.id).length, 'You have already sent your feedback. Thank you!');
  const n = Number(p.nps); need_(p.nps !== '' && p.nps != null && n >= 0 && n <= 10 && Math.round(n) === n, 'Choose a score from 0 to 10.');
  insert_('ConfFeedback', { id: uid_('FB'), confId: c.id, regId: r.id, nps: n, rating: p.rating ? Math.min(5, Math.max(1, Number(p.rating))) : '', liked: String(p.liked || '').slice(0, 2000), improve: String(p.improve || '').slice(0, 2000), created: now_() });
  return { ok: true, message: 'Thank you for your feedback.' };
}

// ------------------------------------------------------------ papers (portal, signed in)
function conf_open(p, u) {
  const t = today_();
  const items = all_('Conferences').filter(c => c.status === 'published' && !c.purgedAt && String(c.papers) === 'true' && (!c.paperDeadline || t <= String(c.paperDeadline).slice(0, 10))).map(c => ({ id: c.id, slug: c.slug, name: c.name, short: c.short, when: confDates_(c), deadline: c.paperDeadline ? fmtD_(c.paperDeadline) : '', tracks: (c.details || {}).tracks || [], journal: c.journal ? journalRow_(c.journal).name : '' }));
  const mine = where_('ConfPapers', x => x.userId === u.id).map(x => { const c = find_('Conferences', 'id', x.confId); return { id: x.id, title: x.title, conf: c ? c.name : '', status: x.status, note: x.note, subId: x.subId, created: x.created }; }).reverse();
  return { ok: true, items: items, mine: mine };
}
function conf_paperSubmit(p, u) {
  const c = confRow_(p.slug || p.id); const o = conf_open({}, u).items.find(x => x.id === c.id);
  need_(o, 'This conference is not accepting papers.');
  need_(String(p.title || '').trim().length > 5, 'Enter the title of your paper.');
  need_(String(p.abstract || '').trim().length >= 100, 'Write an abstract of at least 100 characters.');
  const authors = [].concat(p.authors || []).filter(a => a && String(a.name || '').trim()).map(a => ({ name: String(a.name).trim(), email: normEmail_(a.email), institution: String(a.institution || '').trim() }));
  need_(authors.length, 'Add at least one author.');
  need_(p.file && p.file.data, 'Upload your paper (Word or PDF).');
  need_(/\.(docx|pdf)$/i.test(p.file.name || ''), 'Upload your paper as a Word (.docx) or PDF file.');
  const bytes = Utilities.base64Decode(p.file.data); need_(bytes.length <= CFG.MAX_UPLOAD_MB * 1024 * 1024, 'Files must be smaller than ' + CFG.MAX_UPLOAD_MB + ' MB.');
  const folder = subFolder_(subFolder_(rootFolder_(), 'Conferences'), c.slug);
  const f = folder.createFile(Utilities.newBlob(bytes, p.file.mime || 'application/octet-stream', String(p.file.name).replace(/[^\w.\- ]+/g, '_').slice(0, 120)));
  const x = insert_('ConfPapers', { id: 'CP-' + uid_().slice(0, 8).toUpperCase(), confId: c.id, userId: u.id, title: String(p.title).trim(), abstract: String(p.abstract).trim(), authors: authors, track: p.track || '', fileId: f.getId(), fileName: f.getName(), status: 'submitted', created: now_(), updated: now_() });
  mailTemplate_('conf_paper_in', u.email, { name: u.given, conf: c.name, id: x.id, title: x.title }, {});
  return { ok: true, id: x.id, message: 'Your paper has been submitted to ' + c.name + '.' };
}
function conf_paperFile(p, u) {
  const x = find_('ConfPapers', 'id', p.paperId); need_(x, 'Paper not found.');
  need_(isOffice_(u) || x.userId === u.id, 'Not allowed.');
  const f = DriveApp.getFileById(x.fileId), b = f.getBlob();
  return { ok: true, name: f.getName(), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
}
function conf_paperDecide(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const x = find_('ConfPapers', 'id', p.paperId); need_(x, 'Paper not found.');
  need_(['accepted', 'rejected'].indexOf(p.status) >= 0, 'Choose accept or decline.');
  need_(['submitted', 'accepted', 'rejected'].indexOf(x.status) >= 0, 'This paper can no longer be changed.');
  const c = confRow_(x.confId); update_('ConfPapers', 'id', x.id, { status: p.status, note: String(p.note || ''), updated: now_() });
  const au = find_('Users', 'id', x.userId);
  if (au) mailTemplate_(p.status === 'accepted' ? 'conf_paper_accepted' : 'conf_paper_declined', au.email, { name: au.given, conf: c.name, title: x.title, note: p.note || '', journal: c.journal ? journalRow_(c.journal).name : '' }, {});
  return { ok: true };
}
/** An accepted paper becomes a DRAFT submission in the linked journal, prefilled, for the author to complete and submit.
 *  It then goes through the journal's normal double-blind peer review: acceptance at the conference is not acceptance by the journal. */
function conf_paperForward(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const x = find_('ConfPapers', 'id', p.paperId); need_(x, 'Paper not found.');
  need_(x.status === 'accepted', 'Only accepted papers can be sent to the journal.');
  const c = confRow_(x.confId), slug = p.journal || c.journal; need_(slug, 'Choose the journal for this conference first.');
  const j = journalRow_(slug), au = find_('Users', 'id', x.userId); need_(au, 'The author account no longer exists.');
  const insts = []; (x.authors || []).forEach(a => { if (a.institution && insts.indexOf(a.institution) < 0) insts.push(a.institution); });
  const authors = (x.authors || []).map((a, i) => { const nm = String(a.name).trim().split(/\s+/); return { given: nm.slice(0, -1).join(' ') || nm[0], family: nm.length > 1 ? nm[nm.length - 1] : '', email: a.email || (i === 0 ? au.email : ''), affiliations: a.institution ? [insts.indexOf(a.institution) + 1] : [], corresponding: i === 0 }; });
  const s = insert_('Submissions', { id: 'DRAFT-' + uid_().slice(0, 10).toUpperCase(), journal: slug, status: 'draft', type: '', subject: [], title: x.title, subtitle: '', abstract: JSON.stringify(x.abstract), keywords: [], authors: authors, affiliations: insts.map((n, i) => ({ id: i + 1, name: n })), declarations: {}, coverLetter: 'This paper was presented at ' + c.name + ' (' + confDates_(c) + ').', submitterId: x.userId, version: 1, created: now_(), updated: now_(), flags: { conference: c.id, confName: c.name, confPaper: x.id } });
  try { if (/\.docx$/i.test(x.fileName || '')) { const b = DriveApp.getFileById(x.fileId).getBlob(); saveUpload_(s, 1, 'manuscript', x.fileName, b.getContentType(), Utilities.base64Encode(b.getBytes()), x.userId); } } catch (e) { console.error('conference file copy', e); }
  update_('ConfPapers', 'id', x.id, { status: 'forwarded', subId: s.id, updated: now_() });
  mailTemplate_('conf_paper_forwarded', au.email, { name: au.given, conf: c.name, title: x.title, journal: j.name, link: portalUrl_('submit?id=' + s.id) }, { journal: slug });
  return { ok: true, message: 'Sent to ' + j.code + ' as a draft. The author has been asked to complete and submit it.' };
}
/** Forwarded papers that the journal has published (public articles only). */
function confPublished_(c) {
  const ids = c.purgedAt ? ((c.stats || {}).forwarded || []) : where_('ConfPapers', x => x.confId === c.id && x.subId).map(x => x.subId);
  return all_('Submissions').filter(s => ids.indexOf(s.id) >= 0 || (s.flags && s.flags.conference === c.id && s.status === 'published')).filter(s => s.status === 'published')
    .map(s => ({ id: s.id, title: s.title, journal: s.journal, doi: s.doi || '', url: articleUrl_(s) }));
}
/** Called when an article is published: keep an archived conference's list of published papers up to date. */
function confOnPublished_(s) {
  const cid = s.flags && s.flags.conference; if (!cid) return;
  const c = find_('Conferences', 'id', cid); if (!c || !c.purgedAt) return;
  const st = Object.assign({}, c.stats || {}, { published: confPublished_(c) });
  confCommit_(update_('Conferences', 'id', c.id, { stats: st }));
}

// ------------------------------------------------------------ after the conference (daily)
function confDrafts_(c) {
  let n = 0;
  confRegs_(c).filter(r => String(r.attended) === 'true' && r.status === 'registered').forEach(r => { certDraft_({ kind: 'participation', confId: c.id, subjectId: c.id, name: r.name, email: r.email, title: c.name, details: { institution: r.institution } }); n++; });
  where_('ConfPapers', x => x.confId === c.id && (x.status === 'accepted' || x.status === 'forwarded')).forEach(x => {
    const au = find_('Users', 'id', x.userId), first = (x.authors || [])[0] || {};
    certDraft_({ kind: 'presentation', confId: c.id, subjectId: x.id, name: first.name || nameOf_(au), email: first.email || (au ? au.email : ''), title: x.title, details: { institution: first.institution || '' } }); n++;
  });
  update_('Conferences', 'id', c.id, { draftsAt: now_() });
  return n;
}
function conf_drafts(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const c = confRow_(p.id); need_(!c.purgedAt, 'This conference is archived.');
  need_(today_() >= String(c.start).slice(0, 10), 'Certificates can be made once the conference has started.');
  const n = confDrafts_(c);
  return { ok: true, message: n ? n + ' certificate drafts are ready in Letters & email → Certificates.' : 'Nothing to make yet: mark who attended, or accept papers, first.' };
}
function confSendFeedback_(c) {
  const t0 = Date.now(), link = (r) => confRegLink_(r);
  const closes = fmtD_(addDaysTo_(confEnd_(c), CONF_DELETE_AFTER - 1));
  const todo = confRegs_(c).filter(r => r.status === 'registered' && !r.feedbackAt);
  for (const r of todo) {
    if (Date.now() - t0 > 240000) return false; // continue tomorrow (Apps Script time limit)
    try { mailTemplate_('conf_feedback', r.email, { name: r.name, conf: c.name, link: link(r), closes: closes }, {}); } catch (e) { console.error('feedback mail', e); }
    update_('ConfRegs', 'id', r.id, { feedbackAt: now_() });
  }
  return true;
}
/** Delete every piece of personal data of the conference and keep only the totals. */
function confPurge_(c) {
  const regs = confRegs_(c), papers = where_('ConfPapers', x => x.confId === c.id), fb = where_('ConfFeedback', f => f.confId === c.id);
  const st = Object.assign({ registered: regs.filter(r => r.status === 'registered').length, attended: regs.filter(r => String(r.attended) === 'true').length, papers: papers.length, accepted: papers.filter(x => x.status === 'accepted' || x.status === 'forwarded').length, forwarded: papers.filter(x => x.subId).map(x => x.subId) }, npsOf_(fb), { purgedAt: today_() });
  const emails = {}; regs.forEach(r => emails[r.email] = 1); papers.forEach(x => { const au = find_('Users', 'id', x.userId); if (au) emails[normEmail_(au.email)] = 1; (x.authors || []).forEach(a => { if (a.email) emails[a.email] = 1; }); });
  papers.forEach(x => { try { DriveApp.getFileById(x.fileId).setTrashed(true); } catch (e) { } });
  purgeRows_('ConfRegs', r => r.confId === c.id);
  purgeRows_('ConfFeedback', f => f.confId === c.id);
  purgeRows_('ConfPapers', x => x.confId === c.id);
  purgeRows_('Certs', x => x.confId === c.id && x.status === 'draft');
  purgeRows_('EmailLog', e => String(e.subject || '').indexOf(c.name) >= 0 && String(e.to || '').split(/[,;]\s*/).some(x => emails[normEmail_(x)]));
  const done = update_('Conferences', 'id', c.id, { stats: st, purgedAt: now_(), onlineInfo: '' });
  st.published = confPublished_(done); update_('Conferences', 'id', c.id, { stats: st });
  confCommit_(Object.assign(done, { stats: st }));
  return st;
}
/** Delete the rows of a table that match (bottom-up, in one pass). */
function purgeRows_(table, pred) {
  const rows = all_(table).filter(pred).map(r => r._row).filter(Boolean).sort((a, b) => b - a);
  if (!rows.length) return 0;
  const s = sh_(table); rows.forEach(n => s.deleteRow(n)); dbDirty_(table);
  return rows.length;
}
function conferencesTick() {
  const t = today_();
  all_('Conferences').filter(c => c.status === 'published' && !c.purgedAt).forEach(c => {
    try {
      const end = confEnd_(c);
      if (t > end && !c.draftsAt) {
        const anyone = confRegs_(c).some(r => String(r.attended) === 'true') || where_('ConfPapers', x => x.confId === c.id && /accepted|forwarded/.test(x.status)).length;
        if (anyone) confDrafts_(c);
        else if (!(c.details || {}).attendanceAsked) { mailTemplate_('conf_mark_attendance', officeEmails_(NETWORK), { conf: c.name, link: portalUrl_('admin/conferences?id=' + c.id) }, {}); update_('Conferences', 'id', c.id, { details: Object.assign({}, c.details || {}, { attendanceAsked: true }) }); }
      }
      if (t >= addDaysTo_(end, CONF_FEEDBACK_AFTER) && !c.feedbackSentAt && t < addDaysTo_(end, CONF_DELETE_AFTER)) { if (confSendFeedback_(c)) update_('Conferences', 'id', c.id, { feedbackSentAt: now_() }); }
      if (t >= addDaysTo_(end, CONF_DELETE_AFTER)) confPurge_(c);
    } catch (e) { console.error('conference', c.id, e); }
  });
}

Object.assign(TEMPLATES, {
  conf_registered: d => [`Registered: ${d.conf}`, `<p>Dear ${esc_(d.name)},</p><p>You are registered for <b>${esc_(d.conf)}</b>.</p><p><b>When:</b> ${esc_(d.when)}<br><b>Where:</b> ${esc_(d.where)} (${esc_(d.mode)})<br><b>Registration number:</b> ${esc_(d.id)}</p>${d.online ? '<p><b>Joining online:</b><br>' + esc_(d.online).replace(/\n/g, '<br>') + '</p>' : ''}${btn_(d.link, 'View or cancel my registration', d.accent)}<p style="font-size:13px;color:#5E6875">We use your details only to run this conference. Two weeks after it ends we will ask for your feedback. All registration details, attendance and feedback are deleted on ${esc_(d.deleteOn)}.</p>`],
  conf_waitlist: d => [`Waiting list: ${d.conf}`, `<p>Dear ${esc_(d.name)},</p><p><b>${esc_(d.conf)}</b> (${esc_(d.when)}) is full, so you are on the <b>waiting list</b> (number ${esc_(d.id)}). If a place opens, you will be registered automatically and we will email you.</p>${btn_(d.link, 'View or cancel', d.accent)}<p style="font-size:13px;color:#5E6875">Your details are deleted on ${esc_(d.deleteOn)}.</p>`],
  conf_cancelled: d => [`Cancelled: ${d.conf}`, `<p>Dear ${esc_(d.name)},</p><p>We are sorry to tell you that <b>${esc_(d.conf)}</b> has been cancelled. Your registration has been withdrawn. For questions, write to ${esc_(d.contact)}.</p>`],
  conf_feedback: d => [`Your feedback on ${d.conf}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for registering for <b>${esc_(d.conf)}</b>. Would you tell us how it went? It takes one minute: one score from 0 to 10 and, if you like, a few words.</p>${btn_(d.link, 'Give feedback', d.accent)}<p style="font-size:13px;color:#5E6875">Feedback is open until ${esc_(d.closes)}. After that, all registration details, attendance and feedback answers are deleted; we keep only the totals.</p>`],
  conf_paper_in: d => [`Paper received: ${d.conf}`, `<p>Dear ${esc_(d.name)},</p><p>We have received your paper <b>${esc_(d.title)}</b> (${esc_(d.id)}) for <b>${esc_(d.conf)}</b>. The organisers will let you know their decision.</p>`],
  conf_paper_accepted: d => [`Accepted for ${d.conf}`, `<p>Dear ${esc_(d.name)},</p><p>Your paper <b>${esc_(d.title)}</b> has been accepted for presentation at <b>${esc_(d.conf)}</b>.</p>${d.note ? quote_(d.note) : ''}${d.journal ? '<p>After the conference, the organisers may invite you to submit the full paper to <b>' + esc_(d.journal) + '</b>, where it will go through the journal\'s peer review.</p>' : ''}`],
  conf_paper_declined: d => [`Your paper for ${d.conf}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for submitting <b>${esc_(d.title)}</b> to <b>${esc_(d.conf)}</b>. We are not able to include it in the programme.</p>${d.note ? quote_(d.note) : ''}`],
  conf_paper_forwarded: d => [`Submit your conference paper to ${d.journal}`, `<p>Dear ${esc_(d.name)},</p><p>Your paper <b>${esc_(d.title)}</b>, presented at ${esc_(d.conf)}, can now be submitted to <b>${esc_(d.journal)}</b>. We have started the submission for you with your title, abstract, authors and file.</p>${btn_(d.link, 'Complete and submit', d.accent)}<p>Please check every step, upload the anonymised manuscript made from the journal's template, and submit. The paper will go through the journal's normal double-blind peer review.</p>`],
  conf_mark_attendance: d => [`Mark attendance: ${d.conf}`, `<p>${esc_(d.conf)} has ended. Mark who attended in AES so that certificates of participation can be prepared as drafts for you to issue.</p>${btn_(d.link, 'Open the conference', d.accent)}`],
});

// ===== 25_Search.gs =====
/** Search insights for the growth team (Admin, Controller of Journals, Strategist).
 *
 *  1. Google Search Console: what people typed into Google before landing on the website, which pages they landed on,
 *     from which countries and devices. AES reads it with the Google account that owns the script (it must be an owner
 *     or user of the property in Search Console) and the webmasters.readonly permission in appsscript.json.
 *  2. The website's own search box: what visitors searched for on the site, counted per term per month. No visitor data
 *     is stored (no IP address, no cookie, no time of day), and terms that look like an email address or phone number
 *     are dropped. Terms are kept for 13 months. */

function gscSite_() { return prop_('SEARCH_CONSOLE_SITE', '') || 'sc-domain:' + siteUrl_().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); }
function gscQuery_(site, body) {
  const r = UrlFetchApp.fetch('https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(site) + '/searchAnalytics/query', { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  const code = r.getResponseCode(), t = r.getContentText();
  if (code === 200) return (JSON.parse(t).rows || []);
  if (code === 403 && /insufficient|scope/i.test(t)) throw new Error('Search Console: AES does not have the Search Console permission yet. Add "https://www.googleapis.com/auth/webmasters.readonly" to oauthScopes in appsscript.json, save, and run setup() once to approve it.');
  if (code === 403 || code === 404) throw new Error('Search Console: the Google account that runs AES cannot see the property "' + site + '". In Search Console, open the property → Settings → Users and permissions, and add that account (restricted access is enough). Or set the property name in Admin → Settings → Search.');
  throw new Error('Search Console ' + code + ': ' + t.slice(0, 200));
}
function search_insights(p, u) {
  need_(isGrowth_(u), 'Not allowed.');
  const out = { ok: true, site: gscSite_(), siteSearch: siteSearchSummary_() };
  const days = [7, 28, 90].indexOf(Number(p.days)) >= 0 ? Number(p.days) : 28;
  const end = addDaysTo_(today_(), -2), start = addDaysTo_(end, -(days - 1)), pStart = addDaysTo_(start, -days), pEnd = addDaysTo_(start, -1);
  out.range = { start: start, end: end, days: days };
  const key = 'gsc:' + out.site + ':' + start + ':' + days, cache = CacheService.getScriptCache(), hit = !p.fresh && cache.get(key);
  if (hit) { out.google = JSON.parse(hit); return out; }
  try {
    const q = (dims, n, s, e) => gscQuery_(out.site, { startDate: s || start, endDate: e || end, dimensions: dims, rowLimit: n || 25 });
    const row = (r) => ({ keys: r.keys, clicks: r.clicks, impressions: r.impressions, ctr: Math.round(r.ctr * 1000) / 10, position: Math.round(r.position * 10) / 10 });
    const tot = (rows) => rows.reduce((a, r) => ({ clicks: a.clicks + r.clicks, impressions: a.impressions + r.impressions }), { clicks: 0, impressions: 0 });
    const daily = q(['date'], 500), prev = q(['date'], 500, pStart, pEnd);
    const g = { totals: tot(daily), previous: tot(prev), daily: daily.map(r => ({ date: r.keys[0], clicks: r.clicks, impressions: r.impressions })),
      queries: q(['query'], 50).map(row), pages: q(['page'], 30).map(row), landing: q(['query', 'page'], 50).map(row), countries: q(['country'], 12).map(row), devices: q(['device'], 5).map(row) };
    const pos = daily.reduce((a, r) => a + r.position * r.impressions, 0); g.totals.position = g.totals.impressions ? Math.round(pos / g.totals.impressions * 10) / 10 : null;
    g.totals.ctr = g.totals.impressions ? Math.round(g.totals.clicks / g.totals.impressions * 1000) / 10 : 0;
    // Opportunities: queries seen often in Google but rarely clicked, or sitting just off the first page.
    g.opportunities = g.queries.filter(r => r.impressions >= 20 && (r.ctr < 2 || (r.position > 8 && r.position <= 20))).slice(0, 15);
    try { cache.put(key, JSON.stringify(g), 21600); } catch (e) { }
    out.google = g;
  } catch (e) { out.googleError = String(e.message || e); }
  return out;
}

// ------------------------------------------------------------ the website's own search box
function public_searchLog(p) {
  let t = String(p.q || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
  if (t.length < 2 || /@|\d{6,}|https?:/.test(t)) return { ok: true };
  const m = today_().slice(0, 7), zero = Number(p.n) === 0;
  withLock_(() => {
    const id = m + '|' + t, r = find_('SearchTerms', 'id', id);
    if (r) update_('SearchTerms', 'id', id, { count: Number(r.count || 0) + 1, zero: Number(r.zero || 0) + (zero ? 1 : 0), last: today_() });
    else if (all_('SearchTerms').length < 20000) insert_('SearchTerms', { id: id, term: t, month: m, count: 1, zero: zero ? 1 : 0, last: today_() });
  });
  return { ok: true };
}
function siteSearchSummary_() {
  const m = today_().slice(0, 7), pm = addDaysTo_(m + '-01', -1).slice(0, 7), rows = all_('SearchTerms');
  const top = (mon) => rows.filter(r => r.month === mon).sort((a, b) => b.count - a.count).slice(0, 30).map(r => ({ term: r.term, count: Number(r.count), zero: Number(r.zero || 0) }));
  return { month: m, thisMonth: top(m), lastMonth: top(pm), lastMonthName: pm, noResults: rows.filter(r => r.month >= pm && Number(r.zero) > 0).sort((a, b) => b.zero - a.zero).slice(0, 20).map(r => ({ term: r.term, count: Number(r.zero) })) };
}
/** Daily: keep 13 months of search terms. */
function searchTermsTick() { const cut = addDaysTo_(today_(), -396).slice(0, 7); purgeRows_('SearchTerms', r => String(r.month) < cut); }

// ===== 26_Fellows.gs =====
/** Editorial Fellows: students who learn editorial work by assisting the editors of a journal.
 *
 *  A fellow is appointed like any member of the editorial team (agreement, Letter of Appointment, a term of at most
 *  one year, consent of a parent and the school for students under 18) and is listed on the board page as an
 *  "Editorial Fellow" (for under-18s: name, level and school only).
 *
 *  Access is deliberately narrow. A fellow is not a board member (isBoard_ is false), so none of the editorial screens
 *  or actions work for them. They see ONLY the manuscripts an editor assigns to them, anonymised: no authors,
 *  affiliations, cover letter, declarations, reviewer names, reviews or editorial notes. For each task they return the
 *  editor's checklist, a short summary, notes and reviewer suggestions. They never contact authors or reviewers and
 *  never take part in a decision. Fellows are not members of the Ethics Committee or JSAM. */

const FELLOW_CHECKS = [
  ['scope', 'Fits the journal\'s aims and scope'],
  ['structure', 'Has all the parts expected for its article type (abstract, introduction, methods, results, discussion, references)'],
  ['anonymised', 'Is properly anonymised (no author names, institutions or other identifying details)'],
  ['references', 'References are complete and follow the journal\'s style'],
  ['figures', 'Figures and tables are clear, numbered and referred to in the text'],
  ['ethics', 'Includes an ethics and consent statement where people took part in the research'],
  ['language', 'The language is clear enough for peer review'],
  ['similarity', 'I did not notice copied or recycled text'],
];
const FELLOW_FILE_KINDS = ['manuscript', 'figure', 'supplementary'];
const FELLOW_EDITORIAL = ['admin', 'office', 'eic', 'senior', 'editor'];

function fellowEditor_(s, u) { const r = roleFor_(s, u); need_(FELLOW_EDITORIAL.indexOf(r) >= 0, 'Not allowed.'); return r; }
function fellowTask_(id, u) {
  const t = find_('FellowTasks', 'id', id); need_(t && t.fellowId === u.id, 'Task not found.');
  need_(t.status !== 'cancelled', 'The editor has withdrawn this task.');
  need_(isFellow_(u, t.journal), 'Your fellowship with this journal is not active.');
  return t;
}
function fellowAuthorsOf_(s) { const e = {}; (s.authors || []).forEach(a => { if (a.email) e[normEmail_(a.email)] = 1; }); const sm = find_('Users', 'id', s.submitterId); if (sm) e[normEmail_(sm.email)] = 1; return e; }
function fellowView_(t) {
  const f = find_('Users', 'id', t.fellowId) || {}, by = find_('Users', 'id', t.assignedBy) || {};
  return { id: t.id, subId: t.subId, journal: t.journal, fellow: nameOf_(f), fellowEmail: f.email || '', assignedBy: nameOf_(by), task: t.task, status: t.status, checklist: t.checklist || {}, summary: t.summary || '', notes: t.notes || '', reviewers: t.reviewers || [], reason: t.reason || '', created: t.created, submittedAt: t.submittedAt || '' };
}

// ------------------------------------------------------------ editors
/** For the manuscript page: the fellows' work on it, and which fellows can be asked. */
function fellow_forSub(p, u) {
  const s = sub_(p.id); fellowEditor_(s, u);
  const authors = fellowAuthorsOf_(s), today = today_(), users = {}; all_('Users').forEach(x => users[x.id] = x);
  const busy = {}; where_('FellowTasks', t => t.subId === s.id && ['assigned', 'submitted', 'declined'].indexOf(t.status) >= 0).forEach(t => busy[t.fellowId] = 1);
  const eligible = all_('Appointments').filter(a => a.journal === s.journal && a.role === 'fellow' && a.status === 'active' && (!a.start || String(a.start).slice(0, 10) <= today) && (!a.end || String(a.end).slice(0, 10) >= today))
    .map(a => users[a.userId]).filter(x => x && !authors[normEmail_(x.email)] && !busy[x.id]).map(x => ({ id: x.id, name: nameOf_(x), affiliation: x.affiliation || '' }));
  return { ok: true, tasks: where_('FellowTasks', t => t.subId === s.id && t.status !== 'cancelled').map(fellowView_), eligible: eligible, checks: FELLOW_CHECKS };
}
function fellow_assign(p, u) {
  const s = sub_(p.id); fellowEditor_(s, u);
  need_(['draft', 'withdrawn', 'published', 'rejected'].indexOf(s.status) < 0, 'Fellows can be given manuscripts that are still in the editorial process.');
  const f = find_('Users', 'id', p.fellowId); need_(f, 'Choose a fellow.');
  need_(effectiveRoles_(f).fellow.indexOf(s.journal) >= 0, 'This person is not an active Editorial Fellow of the journal.');
  need_(!fellowAuthorsOf_(s)[normEmail_(f.email)], 'This fellow is an author of the manuscript.');
  need_(!where_('FellowTasks', t => t.subId === s.id && t.fellowId === f.id && ['assigned', 'submitted'].indexOf(t.status) >= 0).length, 'This fellow already has this manuscript.');
  const t = insert_('FellowTasks', { id: uid_('FT'), subId: s.id, journal: s.journal, fellowId: f.id, assignedBy: u.id, task: String(p.task || '').trim() || 'Please complete the checklist, write a short summary and suggest up to three reviewers.', status: 'assigned', checklist: {}, reviewers: [], created: now_(), updated: now_() });
  log_(s.id, u.id, 'fellow', 'Editorial Fellow asked to assist: ' + nameOf_(f));
  mailTemplate_('fellow_task', f.email, { name: f.given, id: s.id, journal: journalRow_(s.journal).name, by: nameOf_(u), task: t.task, link: portalUrl_('fellow/' + t.id) }, { journal: s.journal });
  return { ok: true, message: nameOf_(f) + ' has been asked to assist.' };
}
function fellow_cancel(p, u) {
  const t = find_('FellowTasks', 'id', p.taskId); need_(t, 'Task not found.');
  fellowEditor_(sub_(t.subId), u);
  update_('FellowTasks', 'id', t.id, { status: 'cancelled', updated: now_() });
  return { ok: true };
}

// ------------------------------------------------------------ the fellow
function fellow_list(p, u) {
  return { ok: true, items: where_('FellowTasks', t => t.fellowId === u.id && t.status !== 'cancelled').map(t => { const s = find_('Submissions', 'id', t.subId) || {}; return { id: t.id, subId: t.subId, journal: t.journal, title: s.title || '', status: t.status, created: t.created, submittedAt: t.submittedAt || '' }; }).reverse() };
}
/** The anonymised manuscript: what any reviewer would see, minus everything that could identify the authors. */
function fellow_get(p, u) {
  const t = fellowTask_(p.taskId, u), s = sub_(t.subId), j = journalRow_(s.journal);
  const files = where_('Files', f => f.subId === s.id && String(f.version) === String(s.version) && String(f.active) !== 'false' && FELLOW_FILE_KINDS.indexOf(f.kind) >= 0).map(fileView_);
  const done = ['accepted', 'proof', 'published', 'rejected'].indexOf(s.status) >= 0;
  return { ok: true, task: fellowView_(t), checks: FELLOW_CHECKS,
    ms: { id: s.id, journal: j.name, code: j.code, type: s.type, subject: s.subject || [], title: s.title, abstract: tryJson_(s.abstract), keywords: s.keywords || [], version: s.version, stage: done ? ({ accepted: 'Accepted', proof: 'Accepted', published: 'Published', rejected: 'Not accepted' })[s.status] : 'In the editorial process', files: files } };
}
function fellow_file(p, u) {
  const t = fellowTask_(p.taskId, u), f = find_('Files', 'id', p.fileId);
  need_(f && f.subId === t.subId && FELLOW_FILE_KINDS.indexOf(f.kind) >= 0 && String(f.active) !== 'false', 'Not allowed.');
  const blob = DriveApp.getFileById(p.pdf ? toPdf_(f) : f.driveId).getBlob();
  return { ok: true, name: p.pdf ? f.name.replace(/\.\w+$/, '.pdf') : f.name, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}
function fellow_save(p, u) {
  const t = fellowTask_(p.taskId, u); need_(t.status === 'assigned', 'This task has been sent to the editor and can no longer be changed.');
  const ck = {}; FELLOW_CHECKS.forEach(([k]) => { const v = (p.checklist || {})[k]; if (['yes', 'no', 'unsure'].indexOf(v) >= 0) ck[k] = v; });
  const revs = [].concat(p.reviewers || []).filter(r => r && String(r.name || '').trim()).slice(0, 5).map(r => ({ name: String(r.name).trim().slice(0, 120), email: normEmail_(r.email), expertise: String(r.expertise || '').trim().slice(0, 200) }));
  const patch = { checklist: ck, summary: String(p.summary || '').slice(0, 3000), notes: String(p.notes || '').slice(0, 6000), reviewers: revs, updated: now_() };
  if (p.submit) {
    need_(FELLOW_CHECKS.every(([k]) => ck[k]), 'Answer every item of the checklist (yes, no or not sure).');
    need_(patch.summary.trim().length >= 80, 'Write a summary of the manuscript (at least a few sentences).');
    Object.assign(patch, { status: 'submitted', submittedAt: now_() });
  }
  update_('FellowTasks', 'id', t.id, patch);
  if (p.submit) {
    const s = sub_(t.subId), by = find_('Users', 'id', t.assignedBy);
    log_(s.id, u.id, 'fellow', 'Editorial Fellow sent their notes');
    if (by) mailTemplate_('fellow_done', by.email, { name: by.given, fellow: nameOf_(u), id: s.id, link: portalUrl_('ms/' + s.id) }, { journal: s.journal });
  }
  return { ok: true, message: p.submit ? 'Sent to the editor. Thank you!' : 'Saved.' };
}
function fellow_decline(p, u) {
  const t = fellowTask_(p.taskId, u); need_(t.status === 'assigned', 'This task is already finished.');
  need_(String(p.reason || '').trim().length > 3, 'Tell the editor why (for example: I may know the authors).');
  update_('FellowTasks', 'id', t.id, { status: 'declined', reason: String(p.reason).slice(0, 1000), updated: now_() });
  const s = sub_(t.subId), by = find_('Users', 'id', t.assignedBy);
  log_(s.id, u.id, 'fellow', 'Editorial Fellow stepped aside');
  if (by) mailTemplate_('fellow_declined', by.email, { name: by.given, fellow: nameOf_(u), id: s.id, reason: p.reason, link: portalUrl_('ms/' + s.id) }, { journal: s.journal });
  return { ok: true, message: 'The editor has been told. Thank you for being careful.' };
}

Object.assign(TEMPLATES, {
  fellow_task: d => [`Editorial Fellow task: ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>${esc_(d.by)} has asked you to assist with manuscript <b>${esc_(d.id)}</b> for <b>${esc_(d.journal)}</b>.</p>${quote_(d.task)}${btn_(d.link, 'Open the task', d.accent)}<p style="font-size:13px;color:#5E6875">The manuscript is confidential. If you know or might know the authors, or have any other conflict of interest, step aside from the task page.</p>`],
  fellow_done: d => [`Fellow's notes ready: ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>${esc_(d.fellow)}, Editorial Fellow, has sent their checklist, summary and notes on <b>${esc_(d.id)}</b>.</p>${btn_(d.link, 'Open the manuscript', d.accent)}`],
  fellow_declined: d => [`Fellow stepped aside: ${d.id}`, `<p>Dear ${esc_(d.name)},</p><p>${esc_(d.fellow)} has stepped aside from <b>${esc_(d.id)}</b>:</p>${quote_(d.reason)}${btn_(d.link, 'Open the manuscript', d.accent)}`],
});

// ===== 27_Join.gs =====
/** Join the editorial team: public applications to every journal, handled in AES.
 *
 *  Each journal has a public page /journals/<slug>/join/ with one form for three positions: Editorial Board Member,
 *  Reviewer and Editorial Fellow (student). The journal decides which are open (journal.json → join; all open by
 *  default). Applications land in Admin → Applications for the Editor-in-Chief, Senior Editors, the Journal Admin of
 *  a hosted journal and the office. They are shortlisted, declined (with a polite email) or accepted:
 *   - Board Member / Editorial Fellow: accepting sends the normal appointment and agreement (team.appoint), prefilled.
 *   - Reviewer: the person joins the journal's reviewer pool (shown to editors when they invite reviewers).
 *  Applications that are not accepted are deleted, with their CV, 12 months after the last change. */

const JOIN_ROLES = { board: 'Editorial Board Member', reviewer: 'Reviewer', fellow: 'Editorial Fellow (student)' };
const JOIN_STATUS = { new: 'New', shortlisted: 'Shortlisted', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' };

/** Each position is 'public' (on the website), 'link' (hidden; works only with the journal's private link) or 'closed'.
 *  Invitations work in every mode. Older settings stored true/false. */
const JOIN_MODES = { public: 'On the website', link: 'Private link only', closed: 'Closed' };
function joinModes_(j) { const o = (j.json || j).join || {}; const r = {}; Object.keys(JOIN_ROLES).forEach(k => { const v = o[k]; r[k] = v === false ? 'closed' : v === true || v == null ? 'public' : JOIN_MODES[v] ? v : 'public'; }); return r; }
function joinOpen_(j) { const m = joinModes_(j), r = {}; Object.keys(m).forEach(k => r[k] = m[k] === 'public'); return r; }
/** The journal's private application link key. Kept in Script Properties, never in the repository or on the website. */
function joinKey_(slug, regen) { const k = 'JOINKEY_' + slug; let v = prop_(k, ''); if (!v || regen) { v = token_().slice(0, 20); PropertiesService.getScriptProperties().setProperty(k, v); } return v; }
function joinLink_(slug) { return siteUrl_() + '/journals/' + slug + '/join/?k=' + joinKey_(slug); }
function joinInviteRow_(t) { const v = find_('BoardInvites', 'token', String(t || '')); return v && v.status === 'sent' && String(v.expires) >= now_() ? v : null; }
/** What a visitor with a private link or an invitation may apply for (the page calls this when the URL has ?k= or ?i=). */
function public_joinInfo(p) {
  const row = find_('Journals', 'slug', p.journal); need_(row, 'Journal not found.');
  const m = joinModes_(row), roles = Object.keys(m).filter(k => m[k] === 'public');
  if (p.k && p.k === prop_('JOINKEY_' + row.slug, '')) Object.keys(m).forEach(k => { if (m[k] === 'link' && roles.indexOf(k) < 0) roles.push(k); });
  let invite = null;
  if (p.i) { const v = joinInviteRow_(p.i); need_(v && v.journal === row.slug, 'This invitation link is not valid or has expired. Please write to the journal office.'); invite = { name: v.name, email: v.email, role: v.role, roleLabel: JOIN_ROLES[v.role], by: v.signerName, byTitle: v.signerTitle }; if (roles.indexOf(v.role) < 0) roles.push(v.role); }
  return { ok: true, roles: roles, invite: invite };
}
function canJoin_(u, slug) { return isOffice_(u) || isSenior_(u, slug) || ((u.roles.jadmin || []).indexOf(slug) >= 0); }
function joinRow_(id, u) { const a = find_('BoardApps', 'id', id); need_(a && canJoin_(u, a.journal), 'Application not found.'); return a; }

// ------------------------------------------------------------ public
function public_joinApply(p) {
  if (p.website2) return { ok: true, message: 'Thank you.' }; // honeypot
  const row = find_('Journals', 'slug', p.journal); need_(row && String(row.active) !== 'false' && (row.json || {}).jsamStatus !== 'delisted', 'Choose a journal.');
  const role = p.role; need_(JOIN_ROLES[role], 'Choose the position you are applying for.');
  const inv = p.invite ? joinInviteRow_(p.invite) : null;
  if (p.invite) need_(inv && inv.journal === row.slug && inv.role === role, 'This invitation link is not valid or has expired. Please write to the journal office.');
  const mode = joinModes_(row)[role];
  need_(inv || mode === 'public' || (mode === 'link' && p.key && p.key === prop_('JOINKEY_' + row.slug, '')), 'This journal is not taking applications for this position at the moment.');
  const d = p.details || {}, t = (k, n) => String(d[k] == null ? '' : d[k]).trim().slice(0, n || 300);
  const given = t('given', 80), family = t('family', 80), email = normEmail_(d.email);
  need_(given && family, 'Enter your first and last name.');
  need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email address.');
  need_(t('institution'), role === 'fellow' ? 'Enter your school, college or university.' : 'Enter your institution or organisation.');
  need_(t('expertise', 600).length > 3, role === 'fellow' ? 'Tell us the subjects that interest you.' : 'Enter your areas of expertise.');
  const minS = inv ? 0 : role === 'board' ? 150 : 80; need_(t('statement', 4000).length >= minS, 'Tell us in a few sentences why you want to join (at least ' + minS + ' characters).');
  if (role === 'board') {
    need_(t('designation') && t('degree'), 'Enter your current position and highest degree.');
    need_(t('profileUrl') || t('orcid'), 'Add a link to your institutional profile or your ORCID iD, so the editors can see your work.');
    if (!inv) need_(p.cv && p.cv.data, 'Attach your CV (PDF).');
  }
  if (role === 'fellow') {
    need_(t('level'), 'Enter your class or year of study.');
    if (d.minor) {
      need_(t('guardianName') && /@/.test(t('guardianEmail')), 'Students under 18: enter the name and email of a parent or guardian.');
      need_(t('schoolContact') && /@/.test(t('schoolContactEmail')), 'Students under 18: enter the name and email of a teacher or coordinator at your school.');
      need_(d.guardianAgrees, 'Students under 18: confirm that your parent or guardian agrees to this application.');
    }
  }
  need_(d.declare, 'Please confirm the declaration at the end of the form.');
  if (p.cv && p.cv.data) { need_(/\.pdf$/i.test(p.cv.name || ''), 'Attach your CV as a PDF.'); need_(p.cv.data.length < 7.2e6, 'Your CV must be smaller than 5 MB.'); }
  const cache = CacheService.getScriptCache(), ck = 'join:' + email, n = Number(cache.get(ck) || 0); need_(n < 5, 'Too many applications from this email today. Please try again tomorrow.');
  return withLock_(() => {
    need_(!where_('BoardApps', a => a.email === email && a.journal === row.slug && a.role === role && (a.status === 'new' || a.status === 'shortlisted')).length, 'You have already applied for this position. The editors will be in touch.');
    let cvId = '';
    if (p.cv && p.cv.data) cvId = subFolder_(subFolder_(rootFolder_(), 'Board applications'), row.slug).createFile(Utilities.newBlob(Utilities.base64Decode(p.cv.data), 'application/pdf', ('CV ' + given + ' ' + family).replace(/[^\w\- ]+/g, '') + '.pdf')).getId();
    const keep = ['given', 'family', 'email', 'phone', 'designation', 'department', 'institution', 'instAddress', 'instEmail', 'country', 'degree', 'orcid', 'profileUrl', 'expertise', 'experience', 'publications', 'statement', 'level', 'minor', 'guardianName', 'guardianEmail', 'schoolContact', 'schoolContactEmail', 'guardianAgrees', 'heard'];
    const det = {}; keep.forEach(k => { if (d[k] !== undefined && d[k] !== '') det[k] = typeof d[k] === 'boolean' ? d[k] : String(d[k]).trim().slice(0, k === 'statement' ? 4000 : 600); });
    if (inv) { det.invitedBy = inv.signerName + (inv.signerTitle ? ', ' + inv.signerTitle : ''); det.inviteId = inv.id; }
    const a = insert_('BoardApps', { id: 'APP-' + uid_().slice(0, 8).toUpperCase(), journal: row.slug, role: role, status: 'new', name: given + ' ' + family, email: email, details: det, cvFileId: cvId, created: now_(), updated: now_() });
    cache.put(ck, String(n + 1), 86400);
    const j = journalRow_(row.slug);
    if (inv) {
      update_('BoardInvites', 'id', inv.id, { status: 'applied', appId: a.id, answeredAt: now_() });
      // "Appoint as soon as they reply": the inviter's own permission is checked, as if they clicked Accept.
      if (String(inv.auto) === 'true' && role !== 'reviewer') {
        try {
          const by = find_('Users', 'id', inv.by); by.roles = effectiveRoles_(by);
          const res = join_accept({ id: a.id, start: today_(), end: addDaysTo_(today_(), Number(inv.termDays) || (role === 'fellow' ? 364 : 729)), consent: false }, by);
          return { ok: true, id: a.id, appointed: true, message: 'Thank you, ' + given + '. Your appointment and agreement have been emailed to ' + email + '. Please read and sign it to complete your appointment.' };
        } catch (e) { console.error('auto-appoint', e); }
      } else if (String(inv.auto) === 'true' && role === 'reviewer') {
        try { const by = find_('Users', 'id', inv.by); by.roles = effectiveRoles_(by); join_accept({ id: a.id }, by); return { ok: true, id: a.id, appointed: true, message: 'Thank you, ' + given + '. You are now in the reviewer pool of ' + j.name + '. Please check your email.' }; } catch (e) { console.error('auto-reviewer', e); }
      }
      try { const by = find_('Users', 'id', inv.by); if (by) mailTemplate_('join_invite_answered', [by.email].concat(eicEmails_(row.slug)).filter((x, i, l) => l.indexOf(x) === i), { name: a.name, role: JOIN_ROLES[role], journal: j.code, link: portalUrl_('admin/applications?id=' + a.id) }, { journal: row.slug }); } catch (e) { console.error(e); }
      mailTemplate_('join_received', email, { name: given, role: JOIN_ROLES[role], journal: j.name, id: a.id }, { journal: row.slug });
      return { ok: true, id: a.id, message: 'Thank you, ' + given + '. We have your details (' + a.id + ') and the editors will complete your appointment shortly.' };
    }
    mailTemplate_('join_received', email, { name: given, role: JOIN_ROLES[role], journal: j.name, id: a.id }, { journal: row.slug });
    try { mailTemplate_('join_new', eicEmails_(row.slug), { name: a.name, role: JOIN_ROLES[role], journal: j.code, institution: det.institution || '', link: portalUrl_('admin/applications?id=' + a.id) }, { journal: row.slug }); } catch (e) { console.error(e); }
    return { ok: true, id: a.id, message: 'Thank you, ' + given + '. Your application (' + a.id + ') has been received. The editors will review it and write to you at ' + email + '.' };
  });
}

// ------------------------------------------------------------ editors and office
function join_list(p, u) {
  const mine = all_('Journals').map(j => j.slug).filter(s => canJoin_(u, s));
  need_(mine.length, 'Not allowed.');
  const items = all_('BoardApps').filter(a => mine.indexOf(a.journal) >= 0 && (!p.journal || a.journal === p.journal) && (!p.role || a.role === p.role) && (p.status ? a.status === p.status : ['new', 'shortlisted'].indexOf(a.status) >= 0))
    .map(a => ({ id: a.id, journal: a.journal, role: a.role, roleLabel: JOIN_ROLES[a.role], status: a.status, name: a.name, email: a.email, institution: (a.details || {}).institution || '', minor: !!(a.details || {}).minor, created: a.created })).reverse();
  const settings = mine.map(s => { const r = find_('Journals', 'slug', s); return { slug: s, code: r.code, modes: joinModes_(r), link: joinLink_(s), counts: all_('BoardApps').filter(a => a.journal === s && a.status === 'new').length }; });
  const invites = all_('BoardInvites').filter(v => mine.indexOf(v.journal) >= 0 && (!p.journal || v.journal === p.journal)).map(v => ({ id: v.id, journal: v.journal, role: v.role, roleLabel: JOIN_ROLES[v.role], name: v.name, email: v.email, signer: v.signerName, status: v.status === 'sent' && String(v.expires) < now_() ? 'expired' : v.status, auto: String(v.auto) === 'true', created: v.created, expires: v.expires, appId: v.appId || '' })).reverse().slice(0, 200);
  const me = (u.roles.eic || []).filter(s => mine.indexOf(s) >= 0);
  return { ok: true, items: items, settings: settings, invites: invites, roles: JOIN_ROLES, statuses: JOIN_STATUS, modes: JOIN_MODES, signers: { president: isOffice_(u), eic: isOffice_(u) || me.length > 0, office: true } };
}
function join_get(p, u) {
  const a = joinRow_(p.id, u);
  const usr = find_('Users', 'email', a.email);
  return { ok: true, app: { id: a.id, journal: a.journal, role: a.role, roleLabel: JOIN_ROLES[a.role], status: a.status, name: a.name, email: a.email, details: a.details || {}, hasCv: !!a.cvFileId, note: a.note || '', created: a.created, updated: a.updated, handledBy: a.handledBy || '' },
    existing: usr ? { name: nameOf_(usr), roles: Object.keys(effectiveRoles_(usr)).filter(k => Array.isArray(effectiveRoles_(usr)[k]) && effectiveRoles_(usr)[k].length).map(k => (ROLES[k] || {}).label || k), reviewer: String(usr.reviewer) === 'true' } : null,
    canAppoint: a.role === 'reviewer' || canAppoint_(u, a.journal, a.role) };
}
function join_cv(p, u) {
  const a = joinRow_(p.id, u); need_(a.cvFileId, 'No CV was attached.');
  const f = DriveApp.getFileById(a.cvFileId);
  return { ok: true, name: f.getName(), mime: 'application/pdf', data: Utilities.base64Encode(f.getBlob().getBytes()) };
}
function join_update(p, u) {
  const a = joinRow_(p.id, u); need_(['new', 'shortlisted'].indexOf(a.status) >= 0, 'This application has already been decided.');
  need_(['shortlisted', 'declined'].indexOf(p.status) >= 0, 'Choose shortlist or decline.');
  update_('BoardApps', 'id', a.id, { status: p.status, note: String(p.note || '').slice(0, 2000), updated: now_(), handledBy: u.email });
  if (p.status === 'declined' && p.notify !== false) mailTemplate_('join_declined', a.email, { name: (a.details || {}).given || a.name, role: JOIN_ROLES[a.role], journal: journalRow_(a.journal).name, message: p.message || '' }, { journal: a.journal });
  return { ok: true, message: p.status === 'declined' ? 'Declined' + (p.notify !== false ? ' and the applicant was emailed.' : '.') : 'Shortlisted.' };
}
/** Accept: board and fellows get the normal appointment and agreement; reviewers join the journal's reviewer pool. */
function join_accept(p, u) {
  const a = joinRow_(p.id, u), d = a.details || {}; need_(['new', 'shortlisted'].indexOf(a.status) >= 0, 'This application has already been decided.');
  const j = journalRow_(a.journal);
  if (a.role === 'reviewer') {
    let x = find_('Users', 'email', a.email), setPw = '';
    const subj = String(d.expertise || '').split(/[;,]/).map(s => s.trim()).filter(Boolean);
    if (!x) {
      const t = token_();
      x = insert_('Users', { id: uid_('U'), email: a.email, given: d.given || '', family: d.family || '', degrees: d.degree || '', affiliation: d.institution || '', country: d.country || '', orcid: d.orcid || '', designation: d.designation || '', department: d.department || '', profileUrl: d.profileUrl || '', passHash: '', salt: token_().slice(0, 16), verified: true, resetToken: t, resetExpires: new Date(Date.now() + 14 * 864e5).toISOString(), reviewer: true, subjects: subj, roles: {}, status: 'invited', created: now_() });
      setPw = portalUrl_('reset?token=' + t);
    } else {
      const have = Array.isArray(x.subjects) ? x.subjects : String(x.subjects || '').split(/[;,]/).map(s => s.trim()).filter(Boolean);
      update_('Users', 'id', x.id, { reviewer: true, subjects: have.concat(subj.filter(s => have.indexOf(s) < 0)) });
    }
    update_('BoardApps', 'id', a.id, { status: 'accepted', updated: now_(), handledBy: u.email, userId: x.id });
    mailTemplate_('join_reviewer', a.email, { name: d.given || a.name, journal: j.name, setPw: setPw, guide: siteUrl_() + '/for-reviewers/' }, { journal: a.journal });
    return { ok: true, message: a.name + ' is now in the ' + j.code + ' reviewer pool and has been emailed.' };
  }
  need_(p.start && p.end, 'Choose the term.');
  if (a.role === 'fellow' && d.minor) need_(p.consent, 'Confirm that you have the written consent of the parent or guardian and of the school (the applicant gave their contacts in the application).');
  const res = team_appoint({ journal: a.journal, role: a.role, email: a.email, given: d.given, family: d.family, degrees: d.degree, designation: d.designation, department: d.department, affiliation: d.institution, instAddress: d.instAddress, instEmail: d.instEmail && !PERSONAL_MAIL.test(d.instEmail) ? d.instEmail : '', profileUrl: d.profileUrl, country: d.country, orcid: d.orcid, start: p.start, end: p.end, days: 14, showOnSite: true, level: d.level || '', minor: !!d.minor, consent: !!p.consent, title: '' }, u);
  update_('BoardApps', 'id', a.id, { status: 'accepted', updated: now_(), handledBy: u.email, appointmentId: res.id });
  return { ok: true, message: 'Accepted. ' + a.name + ' has been sent the appointment and agreement to sign.' };
}
function join_settings(p, u) {
  need_(canJoin_(u, p.journal), 'Not allowed.');
  const r = find_('Journals', 'slug', p.journal); need_(r, 'Journal not found.');
  const json = Object.assign({}, r.json || {}), modes = {}; Object.keys(JOIN_ROLES).forEach(k => { const v = (p.modes || {})[k]; modes[k] = JOIN_MODES[v] ? v : 'closed'; });
  json.join = modes;
  if (p.regenerate) joinKey_(p.journal, true);
  update_('Journals', 'slug', p.journal, { json: json, updated: now_() }); CacheService.getScriptCache().remove('J:' + p.journal);
  let warn = '';
  if (prop_('GITHUB_TOKEN')) try { ghCommit_([{ path: 'content/journals/' + p.journal + '/journal.json', text: JSON.stringify(json, null, 2) }], 'Applications: ' + json.code); } catch (e) { warn = String(e.message || e); }
  return { ok: true, link: joinLink_(p.journal), message: (p.regenerate ? 'A new private link was made; the old one no longer works. ' : '') + (warn ? 'Saved, but the website could not be updated: ' + warn : 'Saved. The journal\'s Join page will update in a few minutes.') };
}
// ------------------------------------------------------------ invitations
/** Who signs the invitation email: the President of ACRI (office only), the journal's Editor-in-Chief (the EIC or the office), or the Editorial Office. */
function joinSigner_(key, slug, u) {
  const j = journalRow_(slug);
  if (key === 'president') {
    need_(isOffice_(u), 'Only the admin or the Controller of Journals can send an invitation signed by the President of ACRI.');
    const s = officeSignatory_('president'); need_(s, 'Set up the President of ACRI first (Admin → Letters & email → Signatories).');
    const pu = s.userId ? find_('Users', 'id', s.userId) : null;
    return { name: s.name, title: 'President, Ahmedabad Centre for Research and Innovation', email: pu ? pu.email : '' };
  }
  if (key === 'eic') {
    need_(isOffice_(u) || isEic_(u, slug), 'Only the Editor-in-Chief or the journal office can sign as Editor-in-Chief.');
    const e = journalStaff_(slug, 'eic')[0]; need_(e, j.code + ' has no Editor-in-Chief yet. Choose another signature.');
    return { name: nameOf_(e) + (e.degrees ? ', ' + e.degrees : ''), title: 'Editor-in-Chief, ' + j.name, email: e.email };
  }
  return { name: 'Editorial Office', title: j.name, email: j.officeEmail || '' };
}
function join_invite(p, u) {
  need_(canJoin_(u, p.journal), 'Not allowed.');
  need_(JOIN_ROLES[p.role], 'Choose the position.');
  const name = String(p.name || '').trim(), email = normEmail_(p.email);
  need_(name.length > 1, 'Enter their name.'); need_(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email address.');
  if (p.auto && p.role !== 'reviewer') need_(canAppoint_(u, p.journal, p.role), 'Only the Editor-in-Chief, the Controller of Journals or the admin can appoint automatically. Untick "appoint as soon as they reply".');
  const sg = joinSigner_(p.signer || 'office', p.journal, u), j = journalRow_(p.journal);
  need_(!where_('BoardInvites', v => v.email === email && v.journal === p.journal && v.role === p.role && v.status === 'sent' && String(v.expires) >= now_()).length, 'This person already has an open invitation for this position. Resend it from the list instead.');
  const days = [7, 14, 30, 60].indexOf(Number(p.days)) >= 0 ? Number(p.days) : 30;
  const v = insert_('BoardInvites', { id: 'INV-' + uid_().slice(0, 8).toUpperCase(), journal: p.journal, role: p.role, name: name.slice(0, 120), email: email, token: token_(), signer: p.signer || 'office', signerName: sg.name, signerTitle: sg.title, signerEmail: sg.email, message: String(p.message || '').slice(0, 3000), auto: !!p.auto, termDays: p.role === 'fellow' ? 364 : 729, by: u.id, status: 'sent', created: now_(), expires: new Date(Date.now() + days * 864e5).toISOString() });
  joinInviteMail_(v, j);
  return { ok: true, message: 'Invitation sent to ' + name + ' (' + email + '), signed by ' + sg.name + '.' };
}
function joinInviteMail_(v, j) {
  const D = ROLE_DUTIES[v.role] || null;
  mailTemplate_('join_invite', v.email, { name: v.name, role: JOIN_ROLES[v.role], journal: j.name, code: j.code, about: siteUrl_() + '/journals/' + j.slug + '/about/', board: siteUrl_() + '/journals/' + j.slug + '/editorial-board/', summary: D ? D.summary : 'gives an independent expert opinion on manuscripts in their field.', message: v.message, link: siteUrl_() + '/journals/' + j.slug + '/join/?i=' + encodeURIComponent(v.token), until: fmtD_(String(v.expires).slice(0, 10)), signerName: v.signerName, signerTitle: v.signerTitle }, { journal: j.slug, replyTo: v.signerEmail || undefined, fromName: v.signer === 'president' ? v.signerName + ' · ' + j.code : undefined });
}
function join_inviteUpdate(p, u) {
  const v = find_('BoardInvites', 'id', p.id); need_(v && canJoin_(u, v.journal), 'Invitation not found.');
  if (p.op === 'cancel') { need_(v.status === 'sent', 'This invitation is no longer open.'); update_('BoardInvites', 'id', v.id, { status: 'cancelled' }); return { ok: true, message: 'Cancelled. The link no longer works.' }; }
  need_(p.op === 'resend' && (v.status === 'sent'), 'Only open invitations can be resent.');
  const nv = update_('BoardInvites', 'id', v.id, { expires: new Date(Date.now() + 30 * 864e5).toISOString() });
  joinInviteMail_(nv, journalRow_(v.journal));
  return { ok: true, message: 'Sent again to ' + v.email + '. The link now works for 30 more days.' };
}

/** For the "Invite a reviewer" box: the journal's reviewer pool (accepted reviewer applications). */
function joinPool_(slug, s) {
  const ex = {}; (s.authors || []).forEach(x => { if (x.email) ex[normEmail_(x.email)] = 1; });
  return where_('BoardApps', a => a.journal === slug && a.role === 'reviewer' && a.status === 'accepted' && !ex[a.email]).map(a => ({ name: a.name, email: a.email, expertise: (a.details || {}).expertise || '' }));
}
/** Daily: applications that were not accepted are deleted, with their CV, 12 months after the last change. Accepted CVs too. */
function joinTick() {
  const cut = new Date(Date.now() - 365 * 864e5).toISOString();
  purgeRows_('BoardInvites', v => String(v.created) < cut);
  all_('BoardApps').filter(a => String(a.updated || a.created) < cut).forEach(a => { if (a.cvFileId) try { DriveApp.getFileById(a.cvFileId).setTrashed(true); } catch (e) { } });
  purgeRows_('BoardApps', a => String(a.updated || a.created) < cut && a.status !== 'accepted');
  all_('BoardApps').filter(a => a.status === 'accepted' && a.cvFileId && String(a.updated) < cut).forEach(a => update_('BoardApps', 'id', a.id, { cvFileId: '', details: { given: (a.details || {}).given, family: (a.details || {}).family } }));
}

Object.assign(TEMPLATES, {
  join_received: d => [`Application received: ${d.role}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for applying to join <b>${esc_(d.journal)}</b> as <b>${esc_(d.role)}</b>. Your application number is <b>${esc_(d.id)}</b>.</p><p>The editors read every application and will write to you once they have considered it. This usually takes a few weeks.</p><p style="font-size:13px;color:#5E6875">If your application is not accepted, it is deleted with your CV 12 months after our last contact.</p>`],
  join_new: d => [`New application: ${d.role}, ${d.journal}`, `<p>${esc_(d.name)}${d.institution ? ' (' + esc_(d.institution) + ')' : ''} has applied to join <b>${esc_(d.journal)}</b> as <b>${esc_(d.role)}</b>.</p>${btn_(d.link, 'Open the application', d.accent)}`],
  join_declined: d => [`Your application to ${d.journal}`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for your interest in joining <b>${esc_(d.journal)}</b> as ${esc_(d.role)}. After careful consideration, we are not able to offer you a position at this time.</p>${d.message ? quote_(d.message) : ''}<p>We are grateful for the time you took to apply, and you are welcome to apply again in the future.</p>`],
  join_invite: d => [`Invitation to join ${d.journal} as ${d.role}`, `<p>Dear ${esc_(d.name)},</p><p>On behalf of <b>${esc_(d.journal)}</b>, it is my pleasure to invite you to join the journal as <b>${esc_(d.role)}</b>. In this role you ${esc_(d.summary)}</p>${d.message ? '<p style="white-space:pre-line">' + esc_(d.message) + '</p>' : ''}<p>If you would like to accept, please confirm your details using your personal link below. It takes a few minutes.</p>${btn_(d.link, 'Accept the invitation', d.accent)}<p style="font-size:13px;color:#5E6875">This link is personal to you and works until ${esc_(d.until)}. You can read <a href="${d.about}">about the journal</a> and see its <a href="${d.board}">editorial board</a>.</p><p>With warm regards,</p><p style="margin:0"><b>${esc_(d.signerName)}</b><br>${esc_(d.signerTitle)}</p>`],
  join_invite_answered: d => [`Invitation accepted: ${d.name}, ${d.role}`, `<p><b>${esc_(d.name)}</b> has accepted the invitation to join <b>${esc_(d.journal)}</b> as ${esc_(d.role)} and sent their details.</p>${btn_(d.link, 'Complete the appointment', d.accent)}`],
  join_reviewer: d => [`Welcome to the ${d.journal} reviewer pool`, `<p>Dear ${esc_(d.name)},</p><p>Thank you for offering to review for <b>${esc_(d.journal)}</b>. You are now in the journal's pool of reviewers, and the editors will invite you to review manuscripts in your areas of expertise.</p>${d.setPw ? btn_(d.setPw, 'Set your password', d.accent) + '<p style="font-size:13px;color:#5E6875">With your ACRI One account you can set how often you are willing to review, and pause invitations at any time (Profile → Reviewing).</p>' : ''}<p>Please read the <a href="${d.guide}">guidance for reviewers</a>.</p>`],
});

// ===== 28_Sef.gs =====
/** SEF · Secure Exchange of Files (sef.acriindia.org.in), through its partner API v1.
 *
 *  "Send securely" in AES: the office (any file or registered document) and the editors of a manuscript (its files)
 *  send files to anyone as an SEF Secure Private Message. The SENDER'S BROWSER encrypts every file and the message
 *  text with AES-256-GCM (WebCrypto, in SEF's format), so AES only relays ciphertext. AES holds the SEF API key
 *  (setting SEF_API_KEY) and calls SEF on the sender's behalf; SEF stores the ciphertext and emails each recipient a
 *  personal link from its own address, naming ACRI Journals as the sender. The message key passes through AES once,
 *  when SEF is asked to send, and is never stored or logged here.
 *
 *  This is a narrow relay, not a general proxy: each call maps to one SEF endpoint, and only the person who created a
 *  message can upload to it, send it, check it or withdraw it (the office can check and withdraw any). */

const SEF_DEFAULT_ENDPOINT = 'https://script.google.com/macros/s/AKfycbzVn9bI7b4zXV3FiY2___C-vT-_yMFiLi0tRBaAqfguel6vFrmETnM3M9Bduwf1L0X9WQ/exec';
const SEF_CHUNK = 4194304;
const SEF_EDITORIAL = ['admin', 'office', 'eic', 'senior', 'editor'];
// SEF's message and file IDs are random base64url (letters, digits, '_' and '-'), 16 to 40 characters: the same rule as SEF's own router.
const SEF_ID = /^[A-Za-z0-9_-]{16,40}$/;
function sefId_(v, what) { const x = String(v || ''); need_(SEF_ID.test(x), 'SEF returned an unexpected ' + what + ' identifier. Please try again.'); return x; }

function sefCall_(method, path, json, bin) {
  const key = prop_('SEF_API_KEY', ''); need_(key, 'SEF is not set up yet: add the SEF API key in Admin → Settings → Secure file sending (SEF).');
  const body = { apiKey: key, method: method, path: path }; if (json) body.json = json; if (bin) body.bin = bin;
  let r, t;
  for (let i = 0; i < 3; i++) {
    try { r = UrlFetchApp.fetch(prop_('SEF_ENDPOINT', '') || SEF_DEFAULT_ENDPOINT, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(body), followRedirects: true, muteHttpExceptions: true }); t = r.getContentText(); }
    catch (e) { if (i === 2) throw new Error('SEF could not be reached. Please try again.'); Utilities.sleep(800 * (i + 1)); continue; }
    let o = null; try { o = JSON.parse(t); } catch (e) { }
    const st = o ? Number(o.status || 200) : r.getResponseCode();
    if ((st === 429 || st >= 500) && i < 2) { Utilities.sleep(1500 * (i + 1)); continue; }
    need_(o, 'SEF sent an unexpected reply (' + r.getResponseCode() + ').');
    if (st >= 400) throw new Error('SEF: ' + (o.error || 'request refused (' + st + ').'));
    return o;
  }
}
function sefRow_(id, u, mine) {
  const m = find_('SefMessages', 'id', id); need_(m, 'Message not found.');
  need_(m.by === u.id || (!mine && isOffice_(u)), 'Not allowed.');
  return m;
}
function sefCanSub_(u, subId) { const s = sub_(subId); need_(SEF_EDITORIAL.indexOf(roleFor_(s, u)) >= 0, 'Not allowed.'); return s; }

/** Admin: check the key and what SEF allows (organisation, scopes, limits). */
function sef_ping(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const o = sefCall_('GET', '/api/v1/ping');
  return { ok: true, sef: o };
}
/** 1. Create the draft. The text arrives already encrypted (bodyEnc). */
function sef_create(p, u) {
  let s = null;
  if (p.subId) s = sefCanSub_(u, p.subId); else need_(isOffice_(u), 'Only the journal office can send without a manuscript.');
  const recips = [].concat(p.recipients || []).map(r => ({ name: String(r.name || '').replace(/[\r\n<>]/g, ' ').trim().slice(0, 100), email: normEmail_(r.email) })).filter(r => r.email);
  need_(recips.length, 'Add at least one recipient.');
  need_(recips.length <= 50, 'At most 50 recipients per message.');
  need_(recips.every(r => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)), 'One of the email addresses is not valid.');
  const subject = String(p.subject || '').trim().slice(0, 200); need_(subject, 'Add a subject.');
  need_(/^[A-Za-z0-9_-]*$/.test(String(p.bodyEnc || '')), 'The message was not encrypted correctly. Reload the page and try again.');
  const secret = p.classification === 'secret';
  const days = Math.min(Math.max(Math.round(Number(p.expiresDays) || 14), 1), secret ? 7 : 30);
  const o = sefCall_('POST', '/api/messages', { subject: subject, bodyEnc: String(p.bodyEnc || ''), recipients: recips, mode: 'personal', classification: secret ? 'secret' : 'work', expiresDays: days, allowDownload: p.allowDownload !== false, requireVerify: p.requireVerify !== false });
  sefId_(o.id, 'message');
  insert_('SefMessages', { id: o.id, subId: s ? s.id : '', journal: s ? s.journal : '', subject: subject, recipients: recips, files: [].concat(p.fileNames || []).map(String).slice(0, 50), classification: secret ? 'secret' : 'work', expires: new Date(Date.now() + days * 864e5).toISOString(), by: u.id, status: 'draft', created: now_() });
  return { ok: true, id: o.id };
}
/** 2. Register a file (name and type arrive encrypted). */
function sef_file(p, u) {
  const m = sefRow_(p.id, u, true); need_(m.status === 'draft', 'This message has already been sent.');
  const o = sefCall_('POST', '/api/messages/' + sefId_(m.id, 'message') + '/files', { nameEnc: p.nameEnc, typeEnc: p.typeEnc, size: Number(p.size), chunkSize: SEF_CHUNK, ivBase: p.ivBase, settings: p.settings || undefined });
  return { ok: true, fileId: sefId_(o.fileId, 'file'), chunks: o.chunks };
}
/** 3. Upload one encrypted 4 MB part (base64url). */
function sef_part(p, u) {
  const m = sefRow_(p.id, u, true); need_(m.status === 'draft', 'This message has already been sent.');
  need_(/^[A-Za-z0-9_-]+$/.test(String(p.bin || '')), 'The encrypted part could not be read. Please try again.');
  const n = Number(p.n); need_(n >= 1 && n <= 99999 && Math.round(n) === n, 'The part number is not valid. Please try again.');
  sefCall_('PUT', '/api/messages/' + sefId_(m.id, 'message') + '/files/' + sefId_(p.fileId, 'file') + '/parts/' + n, null, p.bin);
  return { ok: true };
}
function sef_complete(p, u) {
  const m = sefRow_(p.id, u, true);
  sefCall_('POST', '/api/messages/' + sefId_(m.id, 'message') + '/files/' + sefId_(p.fileId, 'file') + '/complete', {});
  return { ok: true };
}
/** 4. Send: SEF emails each recipient their personal link. The key is passed through, never kept. */
function sef_send(p, u) {
  const m = sefRow_(p.id, u, true); need_(m.status === 'draft', 'This message has already been sent.');
  need_(/^[A-Za-z0-9_-]{43}$/.test(String(p.linkKey || '')), 'Missing key.');
  const o = sefCall_('POST', '/api/messages/' + sefId_(m.id, 'message') + '/send', { linkKey: p.linkKey });
  update_('SefMessages', 'id', m.id, { status: 'sent', sentAt: now_(), delivered: Number(o.delivered || 0) });
  if (m.subId) log_(m.subId, u.id, 'sef', 'Sent securely through SEF to ' + (m.recipients || []).map(r => r.name || r.email).join(', ') + ' (' + (m.files || []).length + ' file' + ((m.files || []).length === 1 ? '' : 's') + ')');
  return { ok: true, delivered: o.delivered, failed: o.failed || [], message: 'Sent. SEF has emailed ' + (o.delivered || 0) + ' recipient' + (o.delivered === 1 ? '' : 's') + ' a personal secure link.' + ((o.failed || []).length ? ' Not delivered to: ' + o.failed.join(', ') + '.' : '') };
}
/** Messages sent from AES: for a manuscript (its editors and the office) or all (office). */
function sef_list(p, u) {
  let rows;
  if (p.subId) { sefCanSub_(u, p.subId); rows = where_('SefMessages', m => m.subId === p.subId); }
  else { need_(isOffice_(u), 'Not allowed.'); rows = all_('SefMessages'); }
  const users = {}; all_('Users').forEach(x => users[x.id] = x);
  return { ok: true, configured: !!prop_('SEF_API_KEY', ''), items: rows.filter(m => m.status !== 'draft' || m.by === u.id).map(m => ({ id: m.id, subId: m.subId, subject: m.subject, recipients: m.recipients || [], files: m.files || [], classification: m.classification, status: m.status === 'sent' && String(m.expires) < now_() ? 'expired' : m.status, by: users[m.by] ? nameOf_(users[m.by]) : '', created: m.created, sentAt: m.sentAt || '', expires: m.expires })).reverse().slice(0, 200) };
}
function sef_status(p, u) {
  const m = sefRow_(p.id, u, false);
  if (m.subId && m.by !== u.id) sefCanSub_(u, m.subId);
  const o = sefCall_('GET', '/api/messages/' + sefId_(m.id, 'message') + '/status');
  if (o.state && o.state !== m.status && ['expired', 'revoked'].indexOf(o.state) >= 0) update_('SefMessages', 'id', m.id, { status: o.state });
  return { ok: true, state: o.state, recipients: (o.recipients || []).map(r => ({ name: r.name, email: r.email, joinedAt: r.joinedAt || '', openedAt: r.openedAt || '', checks: (r.identityChecks || r.checks || []).length || 0 })), files: o.files || [] };
}
function sef_revoke(p, u) {
  const m = sefRow_(p.id, u, false); need_(m.status === 'sent' || m.status === 'draft', 'This message is no longer active.');
  sefCall_('POST', '/api/messages/' + sefId_(m.id, 'message') + '/revoke', {});
  update_('SefMessages', 'id', m.id, { status: 'revoked' });
  if (m.subId) log_(m.subId, u.id, 'sef', 'Withdrew the SEF message "' + m.subject + '"');
  return { ok: true, message: 'Withdrawn. The links no longer work and SEF has removed the files.' };
}
/** The office can attach any registered document (letter, certificate, decision) by its reference number. */
function sef_doc(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const ref = String(p.ref || '').trim().toUpperCase();
  need_(ref, 'Enter the reference number.');
  // Registered letters and decisions (Letters), or issued certificates (Certs).
  const l = all_('Letters').find(x => String(x.ref).toUpperCase() === ref);
  const c = l ? null : all_('Certs').find(x => String(x.ref || '').toUpperCase() === ref && x.status === 'issued');
  const fileId = (l && l.fileId) || (c && c.fileId);
  need_(fileId, 'No document with reference ' + ref + '.');
  const f = DriveApp.getFileById(fileId), b = f.getBlob();
  return { ok: true, name: f.getName(), mime: b.getContentType() || 'application/pdf', data: Utilities.base64Encode(b.getBytes()), subject: l ? (l.subject || '') : (c.title || ref), email: c ? c.email || '' : '' };
}

// ===== 29_ActAs.gs =====
/** AES 2.6 — Act as someone (admins only).
 *
 *  An admin can open the portal as another person (an author, a reviewer, an editor, a JSAM or Ethics Committee
 *  member) to see exactly what they see, or to do a task for them when asked, e.g. upload a file they emailed in.
 *
 *  Rules
 *  - Only admins. Not as another admin, not as yourself, not as a disabled account, and not one act-as inside another.
 *  - The act-as session is a separate session that ends after 2 hours, or when the admin presses "Return to admin".
 *  - It never signs for the person: no signatures, no letters of appointment, no password or email changes.
 *  - It is recorded: the start, the end and every change made are written to the Activity log with the admin's name,
 *    and each manuscript history entry made while acting reads "… [by <admin>, acting as this person]".
 *  The session row stores scope "as:<admin id>", so no new sheet or column is needed.
 */
const ACT_HOURS = 2;
/** While a request runs under act-as: { by: <admin row>, as: <user row> }. Read by log_ (01_Db). */
let ACT_ = null;
/** Actions that would sign, authorise or change someone's sign-in. Never done on another person's behalf. */
const ACT_BLOCKED = { 'me.signature': 1, 'sig.save': 1, 'office.sig': 1, 'adm.actAs': 1, 'set.save': 1, 'adm.roles': 1 };
/** Reads are not logged one by one (the start of the session is); everything else is. */
const ACT_QUIET = /^(auth\.(me|logout)|dash|adm\.actAsEnd)$|\.(list|get|dash|stats|overview|preview|lists|contacts|campaigns|audience|readiness|sent|members|info|file|forSub|source|tools)$/;

function adm_actAs(p, u) {
  need_(isAdmin_(u), 'Only an admin can act as someone.');
  need_(!u._actor, 'You are already acting as someone. Return to admin first.');
  const t = p.userId ? find_('Users', 'id', p.userId) : find_('Users', 'email', normEmail_(p.email));
  need_(t, 'Person not found.');
  need_(t.id !== u.id, 'This is your own account.');
  t.roles = effectiveRoles_(t);
  need_(!isAdmin_(t), 'You cannot act as another admin.');
  need_(t.status !== 'disabled', 'This account is disabled.');
  const reason = String(p.reason || '').trim().slice(0, 300);
  const tok = token_(), exp = new Date(Date.now() + ACT_HOURS * 3600e3).toISOString(), scope = 'as:' + u.id;
  insert_('Sessions', { token: tok, userId: t.id, expires: exp, created: now_(), scope: scope });
  CacheService.getScriptCache().put('S:' + tok, t.id + '|' + scope, ACT_HOURS * 3600);
  insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'act_as_start', detail: nameOf_(u) + ' started acting as ' + nameOf_(t) + ' <' + t.email + '>' + (reason ? '. Reason: ' + reason : ''), author: '' });
  const out = publicUser_(t);
  out.actingAs = { by: nameOf_(u), byEmail: u.email, until: exp };
  try { const er = ethicsRoleOf_(t); out.ethics = er ? er.role : ''; out.jsam = jsamRoleOf_(t); } catch (e) { }
  return { ok: true, token: tok, user: out, message: 'You are now acting as ' + nameOf_(t) + '. Everything you change is recorded under your name.' };
}
function adm_actAsEnd(p, u) {
  need_(u._actor, 'You are not acting as anyone.');
  const by = find_('Users', 'id', u._actor);
  insert_('Activity', { ts: now_(), subId: '', userId: u._actor, action: 'act_as_end', detail: nameOf_(by) + ' stopped acting as ' + nameOf_(u) + ' <' + u.email + '>', author: '' });
  auth_logout(p);
  return { ok: true };
}
/** Recent act-as sessions (for Admin → People). */
function adm_actAsLog(p, u) {
  need_(isAdmin_(u), 'Not allowed.');
  const items = where_('Activity', a => /^act_as/.test(a.action)).slice(-200).reverse().map(a => ({ ts: a.ts, action: a.action, detail: a.detail, subId: a.subId }));
  return { ok: true, items: items };
}
/** Called from doPost for every request made in an act-as session. */
function actAsGuard_(action, p, u) {
  const by = find_('Users', 'id', u._actor);
  if (!by) throw new Error('AUTH');
  by.roles = effectiveRoles_(by);
  if (!isAdmin_(by) || by.status === 'disabled') throw new Error('AUTH'); // the admin lost admin rights: the session ends
  need_(!ACT_BLOCKED[action], 'Not while acting as someone: signatures, letters of appointment, settings and sign-in details are only changed by the person themselves.');
  if (action === 'auth.profile') need_(!p.newPassword && p.email === undefined, 'Not while acting as someone: only the person can change their password or email.');
  ACT_ = { by: by, as: u };
  if (!ACT_QUIET.test(action)) insert_('Activity', { ts: now_(), subId: String(p.id || p.subId || ''), userId: by.id, action: 'act_as', detail: nameOf_(by) + ' as ' + nameOf_(u) + ': ' + action, author: '' });
}

// ===== 30_MyDocuments.gs =====
/** AES 2.6 — My documents.
 *
 *  Everyone keeps a copy of what they agreed to and what they received, on their dashboard:
 *  - Authors: the Certificate of Publication (issued automatically once the DOI is registered on Zenodo, or at
 *    publication when Zenodo is not connected) and the Publishing Licence and Author Agreement for each article:
 *    the CC BY 4.0 licence, copyright, the rights given to ACRI Journals, the declarations made at submission, and
 *    the permanence of the version of record (a published article with a registered DOI is not unpublished).
 *  - Reviewers: their Certificates of Peer Review once issued.
 *  - Editorial team (board, editors, EICs, fellows, management): their signed agreement and Letter of Appointment.
 *  Licence copies are made on request from the AES record (nothing extra is stored); signed agreements and
 *  certificates are the stored originals.
 */

// ------------------------------------------------------------ automatic certificates of publication
/** Issue the article's Certificates of Publication now (one per author) and email them. Idempotent. */
function certAutoIssue_(s) {
  if (String(prop_('CERT_AUTO_PUBLICATION', 'true')) !== 'true') return { ok: true, skipped: true };
  let drafts = [];
  try { drafts = certDraftsForArticle_(s.journal, s.id) || []; } catch (e) { console.error('cert drafts', e); return { ok: false, error: String(e.message || e) }; }
  const ids = drafts.filter(c => c && c.status === 'draft').map(c => c.id);
  if (!ids.length) return { ok: true, issued: 0 };
  const r = certIssueIds_(ids, 'system');
  try { log_(s.id, 'system', 'certificates_issued', r.results.filter(x => x.ok).length + ' Certificate(s) of Publication issued and emailed to the authors', true); } catch (e) { }
  return { ok: true, issued: r.results.filter(x => x.ok).length };
}

// ------------------------------------------------------------ the dashboard list
function my_docs(p, u) {
  const e = normEmail_(u.email), out = { ok: true, certificates: [], licences: [], appointments: [] };
  out.certificates = where_('Certs', c => c.email === e && c.status === 'issued').map(certView_).reverse();
  out.licences = myArticles_(u).map(s => ({ id: s.id, journal: s.journal, title: String(s.title || '').replace(/<[^>]+>/g, ''), published: s.published || '', doi: s.doi || '', registered: !!(s.flags || {}).doiRegistered }));
  out.appointments = where_('Appointments', a => a.userId === u.id && (a.status === 'active' || (['ended', 'expired'].indexOf(a.status) >= 0 && (a.agreementFileId || a.letterFileId || a.certificateFileId)))).map(a => ({
    id: a.id, journal: a.journal, journalName: a.journal === NETWORK ? 'ACRI Journals' : ((journalRow_(a.journal) || {}).name || a.journal), role: (ROLES[a.role] || {}).label || a.role, title: a.title || '',
    start: a.start, end: a.end, status: a.status, signedAt: a.signedAt || '', agreement: !!a.agreementFileId, letter: !!a.letterFileId, letterRef: a.letterRef || '',
    service: !!a.certificateFileId, resignLetter: !!((a.resignation || {}).letterFileId), resignation: resignView_(a), notice: RESIGN_NOTICE[a.role] || 0, endReason: a.endReason || '' })).reverse();
  return out;
}
/** Published articles this person wrote: the submitter, or an author with the same email. */
function myArticles_(u) {
  const e = normEmail_(u.email);
  return where_('Submissions', s => s.status === 'published' && (s.submitterId === u.id || (s.authors || []).some(a => normEmail_(a.email) === e)));
}
function my_appointmentFile(p, u) {
  const a = find_('Appointments', 'id', p.id); need_(a && (a.userId === u.id || isOffice_(u)), 'Not allowed.');
  const fid = p.kind === 'letter' ? a.letterFileId : p.kind === 'service' ? a.certificateFileId : p.kind === 'resignation' ? (a.resignation || {}).letterFileId : a.agreementFileId; need_(fid, 'This document is not available.');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) };
}

// ------------------------------------------------------------ Publishing Licence and Author Agreement
const LIC_DECL = [
  ['original', 'The manuscript is original, has not been published before and is not under consideration elsewhere.'],
  ['ethics', 'The research complies with the ACRI Journals ethics policy, including ethics approval and informed consent where applicable.'],
  ['consent', 'All authors have approved the manuscript and agreed to its submission.'],
  ['guardian', 'A parent or guardian of every author under 18 has given written consent to the submission and to publication of the author\'s name, school and class.'],
  ['license', 'If accepted, the article will be published open access under the Creative Commons Attribution 4.0 International licence (CC BY 4.0), and the authors keep copyright.'],
];
function my_licence(p, u) {
  const s = sub_(p.id);
  need_(s.status === 'published', 'The licence copy is available once the article is published.');
  need_(isOffice_(u) || myArticles_(u).some(x => x.id === s.id), 'Not allowed.');
  const html = licenceHtml_(s, u);
  const blob = Utilities.newBlob(html, 'text/html', 'licence.html').getAs('application/pdf');
  const name = 'Publishing Licence - ' + s.id + '.pdf';
  return { ok: true, name: name, mime: 'application/pdf', data: Utilities.base64Encode(blob.getBytes()) };
}
function licenceHtml_(s, u) {
  const j = journalRow_(s.journal) || {}, a = (function () { try { return articleJson_(s.journal, s.id); } catch (e) { return null; } })() || {};
  const title = String(a.title || s.title || '').replace(/<[^>]+>/g, ''), year = String(a.published || s.published || today_()).slice(0, 4);
  const authors = (a.authors || s.authors || []).map(x => ((x.given || '') + ' ' + (x.family || '')).trim()).filter(String);
  const d = s.declarations || {}, sm = find_('Users', 'id', s.submitterId), doi = s.doi || a.doi || '';
  const reg = !!(s.flags || {}).doiRegistered, site = siteUrl_(), pub = (function () { try { return siteConfig_().publisherName || CFG.LEGAL_ENTITY; } catch (e) { return CFG.LEGAL_ENTITY; } })();
  const row = (k, v) => v ? '<tr><td style="padding:4px 12px 4px 0;color:#5E6875;white-space:nowrap;vertical-align:top;font-family:Arial,sans-serif;font-size:11px">' + k + '</td><td style="padding:4px 0">' + v + '</td></tr>' : '';
  const H = (t) => '<h3 style="font-family:Arial,sans-serif;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:' + (j.accent || '#0B2545') + ';margin:20px 0 6px">' + t + '</h3>';
  const declared = LIC_DECL.filter(x => d[x[0]]).map(x => '<li>' + esc_(x[1]) + '</li>').join('');
  const body =
    '<p>This document records the terms on which the article below is published in <i>' + esc_(j.name || s.journal) + '</i>. It is a copy for the authors\' records, made from the AES record of the article.</p>' +
    H('The article') + '<table cellspacing="0" cellpadding="0" style="font-size:12px;line-height:1.5">' +
      row('Title', '<b>' + esc_(title) + '</b>') + row('Authors', esc_(authors.join(', '))) + row('Journal', esc_(j.name || '') + (j.issnOnline || j.issn ? ' · e-ISSN ' + esc_(j.issnOnline || j.issn) : '')) +
      row('Article ID', esc_(s.id)) + row('Volume and issue', s.volume || a.volume ? 'Vol ' + esc_(a.volume || s.volume) + (a.issue || s.issue ? ', Issue ' + esc_(a.issue || s.issue) : '') : 'Published online ahead of an issue') +
      row('Published', esc_(a.published || s.published || '')) + row('DOI', doi ? '<a href="https://doi.org/' + esc_(doi) + '">https://doi.org/' + esc_(doi) + '</a>' + (reg ? ' (registered with DataCite through Zenodo)' : ' (reserved; registration in progress)') : '') +
      row('Version of record', '<a href="' + esc_(articleUrl_(s)) + '">' + esc_(articleUrl_(s)) + '</a>') + '</table>' +
    H('1. Licence') + '<p>The article is published open access under the <b>Creative Commons Attribution 4.0 International licence (CC BY 4.0)</b>, <a href="https://creativecommons.org/licenses/by/4.0/legalcode">creativecommons.org/licenses/by/4.0/legalcode</a>. Anyone may read, download, copy, share and adapt the article, for any purpose including commercial use, provided they give appropriate credit (authors, title, journal and DOI), link to the licence and indicate if changes were made. The licence cannot be withdrawn once given.</p>' +
    H('2. Copyright') + '<p><b>Copyright © ' + esc_(year) + ' The Authors.</b> The authors keep the copyright in the article. Material by others (for example a reproduced figure) remains under the terms stated with it.</p>' +
    H('3. What the authors gave ACRI Journals') + '<p>A non-exclusive right to publish the article as the version of record; to distribute, archive and preserve it (including on Zenodo and in long-term archives); to register and maintain its DOI and metadata; to send its metadata and full text to indexes and databases; and to make formats such as HTML, PDF and XML. ' + esc_(pub) + ' publishes ACRI Journals. No fee for this licence is paid in either direction.</p>' +
    H('4. Declarations made at submission') + (declared ? '<p>' + (sm ? esc_(nameOf_(sm)) : 'The submitting author') + ' made these declarations for all authors' + (s.submittedAt ? ' on ' + esc_(String(s.submittedAt).slice(0, 10)) : '') + ':</p><ul>' + declared + '</ul>' : '<p>No declarations are recorded for this article (for example, an article imported from an earlier system).</p>') +
    H('5. Permanence of the version of record') + '<p>Once published with a registered DOI, the article is part of the permanent scholarly record. <b>It is not unpublished or removed</b>, and the published text and PDF are not changed. Errors are handled openly by a correction, an expression of concern or a retraction, each linked to the article and its DOI, under the ACRI Journals policies on <a href="' + site + '/policies/corrections/">corrections</a>, <a href="' + site + '/policies/post-publication/">post-publication changes</a> and <a href="' + site + '/policies/withdrawal/">withdrawal</a>. In rare legal cases the full text may be hidden, but the DOI, the metadata and a notice remain.</p>' +
    H('6. Authors\' responsibilities') + '<p>The authors remain responsible for the accuracy, originality and integrity of the work and the declarations above, and agree to cooperate with the journal if questions are raised after publication.</p>' +
    '<p style="margin-top:18px;font-family:Arial,sans-serif;font-size:10.5px;color:#5E6875">Copy made for ' + esc_(nameOf_(u)) + ' on ' + esc_(today_()) + ' from the AES record. The terms of the open-access licence are those at <a href="' + site + '/policies/open-access/">' + site.replace(/^https?:\/\//, '') + '/policies/open-access/</a> and <a href="' + site + '/policies/copyright/">/policies/copyright/</a>.</p>';
  return letterheadHtml_({ journal: s.journal, docTitle: 'PUBLISHING LICENCE AND AUTHOR AGREEMENT', refLabel: s.id, bodyHtml: body, signatory: 'none', address: true });
}

// ===== 31_Integrity.gs =====
/** AES 2.6 — Integrity: policy exemptions, the authors' own account of publication, and correct article dates.
 *
 *  Policy exemptions. When an admin goes ahead against one of ACRI Journals' own rules (publishing while a manuscript
 *  is with the Ethics Committee, while a journal is suspended by JSAM, before a hosted journal meets the ISSN India
 *  requirements, or inviting a reviewer who asked not to be invited), AES asks for the reason. The rule that was set
 *  aside, the reason, who and when are kept on the manuscript (flags.exemptions), in its history, in the JSAM log,
 *  emailed to JSAM, and shown in JSAM's article record.
 *
 *  Authors' account. After publication (setting AUTHOR_SURVEY_DAYS, default 3 days; 0 = off), and whenever JSAM
 *  asks from the article record, each author is emailed a short confidential questionnaire: was the paper peer
 *  reviewed, how many reports, are the dates right, were they charged, were they asked to cite anything, how was it.
 *  Answers go only to JSAM (flags.feedback) and are checked against the record.
 */

// ------------------------------------------------------------ dates
/** Any date or timestamp → the calendar date in India (YYYY-MM-DD). '2026-12-14T18:30:00.000Z' → '2026-12-15'. */
function dateIst_(v) {
  const x = String(v || '').trim(); if (!x) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return x;
  const d = new Date(x); if (isNaN(d)) return x.slice(0, 10);
  return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd');
}
/** The acceptance date: the stored one, else the accept decision, else the 'accepted' history entry, else today. */
function acceptedDate_(s) {
  if (s.acceptedAt) return dateIst_(s.acceptedAt);
  if (s.decision === 'accept' && s.decisionAt) return dateIst_(s.decisionAt);
  const a = where_('Activity', x => x.subId === s.id && /^(accepted|decision)$/.test(x.action) && /accept/i.test(x.action + ' ' + x.detail)).pop();
  return a ? dateIst_(a.ts) : today_();
}

// ------------------------------------------------------------ policy exemptions
const EXEMPT_MIN = 20;
/** Run a policy check. If it fails, an admin may still go ahead with a written reason (p.exemption), which is recorded. */
function policyCheck_(u, p, s, rule, fn) {
  try { fn(); return null; }
  catch (e) {
    const msg = String(e.message || e), reason = String(p.exemption || '').trim();
    if (!isAdmin_(u)) throw e;
    if (reason.length < EXEMPT_MIN) throw new Error(msg + ' POLICY EXEMPTION: an admin can go ahead only by giving the reason (at least ' + EXEMPT_MIN + ' characters). It is recorded and shown to JSAM.');
    return recordExemption_(s, u, rule + ': ' + msg, reason);
  }
}
function recordExemption_(s, u, rule, reason) {
  const x = { ts: now_(), rule: String(rule).slice(0, 500), reason: String(reason).slice(0, 1500), by: u.id, byName: nameOf_(u) + (u._actor ? ' (acting)' : '') };
  if (s && s.id) {
    const cur = find_('Submissions', 'id', s.id) || s, f = Object.assign({}, cur.flags || {});
    f.exemptions = (Array.isArray(f.exemptions) ? f.exemptions : []).concat([x]);
    update_('Submissions', 'id', s.id, { flags: f });
    log_(s.id, u.id, 'policy_exemption', 'Rule set aside: ' + x.rule + ' · Reason: ' + x.reason);
  }
  try { insert_('JsamLog', { ref: 'EXEMPTION', ts: x.ts, caseId: '', journal: s ? s.journal : '', action: 'policy_exemption', reason: (s ? s.id + ': ' : '') + x.rule + ' · Reason: ' + x.reason, by: x.byName, byEmail: u.email, prevStatus: '', newStatus: '', letterFileId: '', notified: '' }); } catch (e) { }
  try { sendMail_(jsamEmail_(), '[JSAM] Policy exemption' + (s ? ': ' + s.id : ''), emailShell_('', 'JSAM', '<p><b>' + esc_(x.byName) + '</b> went ahead against an ACRI Journals rule' + (s ? ' on <b>' + esc_(s.id) + '</b>' : '') + '.</p><p><b>Rule:</b> ' + esc_(x.rule) + '</p><p><b>Reason given:</b> ' + esc_(x.reason) + '</p>' + (s ? '<p><a href="' + jsamUrl_('record?q=' + encodeURIComponent(s.id)) + '">Open the article record in JSAM</a></p>' : '')), { together: true }); } catch (e) { }
  return x;
}

// ------------------------------------------------------------ the authors' account (questionnaire)
const EXP_Q = {
  reviewed: { q: 'Was your manuscript sent out for peer review?', a: { yes: 'Yes', no: 'No', unsure: 'I am not sure' } },
  reports: { q: 'How many reviewer reports did you receive?', a: { '0': 'None', '1': 'One', '2': 'Two', '3': 'Three or more', unsure: 'I am not sure' } },
  dates: { q: 'Are the received, accepted and published dates on your article correct?', a: { yes: 'Yes', no: 'No', unsure: 'I am not sure' } },
  paid: { q: 'Were you asked to pay anything (a fee, a "processing charge" or a donation)?', a: { no: 'No', yes: 'Yes' } },
  cite: { q: 'Were you asked to cite particular papers that you did not think were needed?', a: { no: 'No', yes: 'Yes' } },
  rating: { q: 'Overall, how was your experience with the journal?', a: { '5': 'Excellent', '4': 'Good', '3': 'Fair', '2': 'Poor', '1': 'Very poor' } },
};
/** Email each author of a published article a personal questionnaire link. Returns how many were sent. */
function expSend_(s, byName) {
  const j = journalRow_(s.journal), f = Object.assign({}, s.flags || {}), tokens = Object.assign({}, f.expTokens || {});
  const emails = {}; (s.authors || []).forEach(a => { const e = normEmail_(a.email); if (e) emails[e] = ((a.given || '') + ' ' + (a.family || '')).trim(); });
  const sm = find_('Users', 'id', s.submitterId); if (sm) emails[normEmail_(sm.email)] = emails[normEmail_(sm.email)] || nameOf_(sm);
  let n = 0;
  Object.keys(emails).forEach(e => {
    let t = Object.keys(tokens).find(k => tokens[k].email === e && !tokens[k].done);
    if (!t) { t = token_(); tokens[t] = { email: e, name: emails[e], sent: now_() }; } else tokens[t].sent = now_();
    sendMail_(e, 'Your article in ' + j.name + ': a short confidential question from JSAM', emailShell_(j.accent, j.name,
      '<p>Dear ' + esc_(emails[e] || 'author') + ',</p><p>Your article <b>' + esc_(String(s.title || '').replace(/<[^>]+>/g, '')) + '</b> (' + esc_(s.id) + ') was published in ' + esc_(j.name) + '.</p>' +
      '<p>JSAM, the committee that keeps the standards of every ACRI journal, asks each author six short questions about how the article was handled (peer review, dates, fees). It takes about a minute. <b>Your answers go only to JSAM, not to the editors of the journal.</b></p>' +
      '<p><a href="' + portalUrl_('experience?t=' + t) + '" style="display:inline-block;background:#0B2545;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Answer the questions</a></p>' +
      '<p style="color:#5E6875;font-size:13px">Thank you. If anything did not go as our policies describe, please tell us: it helps keep every ACRI journal trustworthy.</p>'),
      { from: systemFrom_(), fromName: 'JSAM · ACRI Journals', replyTo: jsamEmail_() });
    n++;
  });
  f.expTokens = tokens; f.expAskedAt = now_(); f.expAskedBy = byName || 'AES (automatic)';
  update_('Submissions', 'id', s.id, { flags: f });
  log_(s.id, 'system', 'jsam_author_questionnaire', 'Questionnaire emailed to ' + n + ' author(s)' + (byName ? ' at the request of ' + byName : ''));
  return n;
}
/** Daily: ask the authors of articles published AUTHOR_SURVEY_DAYS ago (once). */
function experienceTick() {
  const days = Number(prop_('AUTHOR_SURVEY_DAYS', '3'));
  if (!(days > 0)) return;
  const cut = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10), since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  where_('Submissions', s => s.status === 'published' && !(s.flags || {}).expAskedAt && dateIst_(s.published) <= cut && dateIst_(s.published) >= since)
    .slice(0, 20).forEach(s => { try { expSend_(s, ''); } catch (e) { console.error('experience', s.id, e); } });
}
function expFind_(t) {
  need_(t && /^[A-Za-z0-9_-]{10,}$/.test(String(t)), 'This link is not valid.');
  const s = all_('Submissions').find(x => x.flags && x.flags.expTokens && x.flags.expTokens[t]);
  need_(s, 'This link is not valid or has been replaced by a newer one.');
  return { s: s, me: s.flags.expTokens[t] };
}
function public_experience(p) {
  const r = expFind_(p.t), s = r.s, j = journalRow_(s.journal);
  if (p.op !== 'submit') return { ok: true, id: s.id, title: String(s.title || '').replace(/<[^>]+>/g, ''), journal: j.name, name: r.me.name, done: !!r.me.done, questions: EXP_Q };
  need_(!r.me.done, 'You have already answered. Thank you.');
  const ans = {}; Object.keys(EXP_Q).forEach(k => { const v = String((p.answers || {})[k] || ''); need_(EXP_Q[k].a[v], 'Please answer: ' + EXP_Q[k].q); ans[k] = v; });
  const fb = { ts: now_(), email: r.me.email, name: r.me.name, answers: ans, comment: String(p.comment || '').trim().slice(0, 3000) };
  const cur = find_('Submissions', 'id', s.id), f = Object.assign({}, cur.flags || {});
  f.feedback = (Array.isArray(f.feedback) ? f.feedback : []).concat([fb]);
  f.expTokens = Object.assign({}, f.expTokens); f.expTokens[p.t] = Object.assign({}, f.expTokens[p.t], { done: fb.ts });
  update_('Submissions', 'id', s.id, { flags: f });
  const worry = expConcerns_(fb, cur);
  if (worry.length) { try { sendMail_(jsamEmail_(), '[JSAM] An author raised a concern: ' + s.id, emailShell_('', 'JSAM', '<p>' + esc_(fb.name || 'An author') + ' answered the JSAM questionnaire for <b>' + esc_(s.id) + '</b>:</p><ul>' + worry.map(w => '<li>' + esc_(w) + '</li>').join('') + '</ul>' + (fb.comment ? '<p><b>Comment:</b> ' + esc_(fb.comment) + '</p>' : '') + '<p><a href="' + jsamUrl_('record?q=' + encodeURIComponent(s.id)) + '">Open the article record in JSAM</a></p>'), { together: true }); } catch (e) { } }
  return { ok: true, message: 'Thank you. Your answers have been sent to JSAM.' };
}
/** What in an author's answers contradicts the record or the policies. */
function expConcerns_(fb, s) {
  const a = fb.answers || {}, out = [], reviewed = where_('Reviews', r => r.subId === s.id && r.status === 'submitted').length;
  if (a.reviewed === 'no') out.push('Says the manuscript was not sent for peer review' + (reviewed ? ' (AES has ' + reviewed + ' submitted report(s))' : '') + '.');
  if (a.reports && a.reports !== 'unsure' && Number(a.reports) !== Math.min(3, reviewed) && !(a.reports === '3' && reviewed >= 3)) out.push('Says they received ' + EXP_Q.reports.a[a.reports].toLowerCase() + ' reviewer report(s); AES has ' + reviewed + '.');
  if (a.dates === 'no') out.push('Says the dates on the article are not correct.');
  if (a.paid === 'yes') out.push('Says they were asked to pay (ACRI Journals charges no fees).');
  if (a.cite === 'yes') out.push('Says they were asked to cite particular papers.');
  if (Number(a.rating) <= 2) out.push('Rates the experience ' + EXP_Q.rating.a[a.rating].toLowerCase() + '.');
  return out;
}
/** JSAM: email the authors of this article the questionnaire now. */
function jsam_askAuthors(p, u) {
  const role = needJsam_(u, true);
  const s = sub_(p.id); need_(s.status === 'published', 'Only published articles.');
  const n = expSend_(s, nameOf_(u));
  insert_('JsamLog', { ref: 'RECORD', ts: now_(), caseId: p.caseId || '', journal: s.journal, action: 'authors_asked', reason: 'Authors of ' + s.id + ' asked about the handling of their article (' + n + ' email(s)).', by: nameOf_(u), byEmail: u.email, prevStatus: '', newStatus: '', letterFileId: '', notified: '' });
  return { ok: true, sent: n, message: 'Questionnaire emailed to ' + n + ' author(s). Their answers will appear in this record.' };
}

// ------------------------------------------------------------ extra detail for JSAM's article record
function jsamRecordExtra_(out, s, role) {
  if (!s) return;
  const f = s.flags || {}, users = {}; all_('Users').forEach(x => users[x.id] = x);
  out.exemptions = (f.exemptions || []).map(x => ({ ts: x.ts, rule: x.rule, reason: x.reason, by: x.byName }));
  const d = s.declarations || {};
  out.authorShared = {
    declarations: (typeof LIC_DECL !== 'undefined' ? LIC_DECL : []).filter(x => x[0] !== 'guardian' || d.guardian !== undefined).map(x => ({ text: x[1], given: !!d[x[0]] })),
    statements: ['contributions', 'conflicts', 'funding', 'dataSharing', 'ethicsStatement', 'aiUse', 'acknowledgments', 'preprint', 'supervisor'].filter(k => d[k]).map(k => ({ k: k, text: String(d[k]).slice(0, 2000) })),
    ethicsFlag: d.ethics && typeof d.ethics === 'object' ? d.ethics : null,
    proof: where_('Activity', a => a.subId === s.id && /proof_(approved|corrections)|proof_response/.test(a.action)).map(a => ({ ts: a.ts, text: a.detail })),
  };
  out.ethicsDetail = where_('EthicsCases', e => e.subId === s.id).map(e => ({
    ref: e.ref, status: EC_STATUS[e.status] || e.status, raised: e.created, raisedRole: e.raisedRole || '', reason: e.reason || '',
    decision: EC_DECIDED[e.decision] || e.decision || '', conditions: e.conditions || '', decidedBy: e.decidedBy ? (users[e.decidedBy] ? nameOf_(users[e.decidedBy]) : e.decidedBy) : '', decidedAt: e.decidedAt || '', letterRef: e.letterRef || '',
    authorNote: e.authorNote || '',
    comments: (Array.isArray(e.comments) ? e.comments : []).map(c => ({ ts: c.ts, name: c.name || (users[c.by] ? nameOf_(users[c.by]) : ''), text: String(c.text || '').slice(0, 2000), toAuthor: !!c.toAuthor })),
    votes: Object.keys(e.votes || {}).map(k => ({ name: e.votes[k].name, rec: EC_DECISIONS[e.votes[k].rec] || e.votes[k].rec, ts: e.votes[k].ts })),
  }));
  out.feedback = (f.feedback || []).map(x => ({ ts: x.ts, name: x.name, email: role === 'admin' ? x.email : '', answers: Object.keys(x.answers || {}).map(k => ({ q: EXP_Q[k] ? EXP_Q[k].q : k, a: EXP_Q[k] && EXP_Q[k].a[x.answers[k]] || x.answers[k] })), comment: x.comment, concerns: expConcerns_(x, s) }));
  out.askedAt = f.expAskedAt || ''; out.askedBy = f.expAskedBy || '';
  out.canAsk = s.status === 'published' && role === 'admin';
  // Findings from these
  out.exemptions.forEach(x => out.findings.push({ level: 'amber', text: 'Policy exemption on ' + fmtD_(dateIst_(x.ts)) + ' by ' + x.by + ': ' + x.rule + ' Reason: ' + x.reason }));
  out.feedback.forEach(x => x.concerns.forEach(c => out.findings.push({ level: /pay|not sent for peer review|cite/.test(c) ? 'red' : 'amber', text: (x.name || 'An author') + ': ' + c })));
  if (out.feedback.length && !out.feedback.some(x => x.concerns.length)) out.findings.push({ level: 'ok', text: out.feedback.length + ' author answer(s) to the JSAM questionnaire agree with the record.' });
  if (!out.feedback.length && out.askedAt) out.findings.push({ level: 'amber', text: 'Authors were asked on ' + fmtD_(dateIst_(out.askedAt)) + '; no answers yet.' });
  if (out.ethicsDetail.some(e => !EC_CLEAR[Object.keys(EC_STATUS).find(k => EC_STATUS[k] === e.status)]) && s.status === 'published') out.findings.push({ level: 'red', text: 'Published while an Ethics Committee case was not cleared.' });
  const tops = { red: 0, amber: 1, ok: 2 };
  // "No inconsistencies" is no longer true if something was added above.
  if (out.findings.some(x => x.level !== 'ok')) out.findings = out.findings.filter(x => !/^No inconsistencies found/.test(x.text));
  out.findings.sort((a, b) => tops[a.level] - tops[b.level]);
}

// ===== 32_Signatures.gs =====
/** AES 2.6 — Signatures: who signs which document, set by the admin in Settings.
 *
 *  The two office signatures, the President of ACRI and the Controller of Journals, ACRI, are uploaded in
 *  Admin → Settings → Signatures (or by the office holder in Profile → My signature; their own upload wins).
 *  For each kind of document the admin chooses: Controller, President, both, or no signature (rule stored in the
 *  script property SIGN_RULES). Certificates record who signed them; one issued while a signature was missing can be
 *  re-issued, keeping its reference number, so /verify/ still finds it.
 */
const SIGN_DOCS = {
  cert_publication: { label: 'Certificate of Publication', def: 'controller' },
  cert_review: { label: 'Certificate of Peer Review', def: 'controller' },
  cert_conf: { label: 'Conference certificates (participation, presentation)', def: 'both' },
  cert_service: { label: 'Certificate of Editorial Service', def: 'controller' },
  appointment: { label: 'Letter of Appointment (editorial board, editors, fellows)', def: 'controller' },
  appointment_senior: { label: 'Letter of Appointment (Editors-in-Chief and management team)', def: 'both' },
  resignation: { label: 'Acceptance of resignation', def: 'controller' },
  jsam: { label: 'JSAM decisions and notices', def: 'both' },
};
const SIGN_CHOICES = { controller: 'Controller of Journals', president: 'President of ACRI', both: 'Both', none: 'No signature' };

function signRules_() {
  let r = {}; try { r = JSON.parse(prop_('SIGN_RULES', '{}') || '{}'); } catch (e) { r = {}; }
  const out = {}; Object.keys(SIGN_DOCS).forEach(k => out[k] = SIGN_CHOICES[r[k]] ? r[k] : SIGN_DOCS[k].def);
  return out;
}
/** The signatories for a kind of document, in order (Controller first, then President). */
function sigsFor_(doc) {
  const rule = signRules_()[doc] || 'controller';
  if (rule === 'none') return [];
  return (rule === 'both' ? ['controller', 'president'] : [rule]).map(officeSignatory_).filter(Boolean);
}
/** For a certificate: which signatures it carries, and whether any image was missing. */
function sigSummary_(sigs) { return { signedBy: sigs.map(s => s.name + ' (' + (s.office ? OFFICES[s.office].label : s.designation) + ')' + (s.fileId ? '' : ' [no image]')), unsigned: !sigs.length ? false : sigs.some(s => !s.fileId) }; }
/** A row of signatures for documents that are not on the letterhead (the certificate of service). */
function sigRowHtml_(sigs) {
  if (!sigs.length) return '';
  return '<table cellspacing="0" cellpadding="0" style="margin:30px auto 0"><tr>' + sigs.map(x => { const im = imgFromFile_(x.fileId); return '<td style="vertical-align:bottom;padding:0 26px;text-align:center"><div style="height:58px">' + (im ? '<img src="' + im + '" style="height:56px;max-width:200px">' : '') + '</div><div style="border-top:1px solid #9AA3AE;width:200px;padding-top:6px;font-family:Arial,sans-serif;font-size:11px;line-height:1.45"><b>' + esc_(x.name) + '</b><br>' + esc_(x.designation) + (x.org ? '<br>' + esc_(x.org) : '') + '</div></td>'; }).join('') + '</tr></table>';
}

// ------------------------------------------------------------ Settings → Signatures
function sign_get(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  const off = {};
  Object.keys(OFFICES).forEach(k => {
    const s = officeSignatory_(k), row = signatories_().find(x => x.office === k) || null;
    const holder = s && s.userId ? find_('Users', 'id', s.userId) : null;
    off[k] = { label: OFFICES[k].label, name: s ? s.name : '', designation: s ? s.designation : OFFICES[k].designation, org: s ? s.org : OFFICES[k].org, hasImage: !!(s && s.fileId), image: s && s.fileId ? imgFromFile_(s.fileId) : '', rowId: row ? row.id : '', email: holder ? holder.email : '', ownUpload: !!(holder && holder.signatureFileId), fromAppointment: !!(s && !row) };
  });
  const counts = { unsigned: 0, unknown: 0 };
  all_('Certs').forEach(c => { if (c.status !== 'issued') return; const d = c.details || {}; if (d.unsigned) counts.unsigned++; else if (!d.signedBy) counts.unknown++; });
  return { ok: true, offices: off, docs: Object.keys(SIGN_DOCS).map(k => ({ key: k, label: SIGN_DOCS[k].label, def: SIGN_DOCS[k].def })), rules: signRules_(), choices: SIGN_CHOICES, certs: counts };
}
function sign_save(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  if (p.rules) {
    const r = {}; Object.keys(SIGN_DOCS).forEach(k => { if (SIGN_CHOICES[p.rules[k]]) r[k] = p.rules[k]; });
    PropertiesService.getScriptProperties().setProperty('SIGN_RULES', JSON.stringify(r));
  }
  if (p.office) {
    need_(OFFICES[p.office], 'Unknown office.');
    const cur = signatories_().find(x => x.office === p.office), s = officeSignatory_(p.office) || {};
    const name = String(p.name || (cur && cur.name) || s.name || '').trim();
    need_(name, 'Enter the name of the ' + OFFICES[p.office].label + '.');
    const sig = { id: cur ? cur.id : '', office: p.office, name: name, designation: String(p.designation || (cur && cur.designation) || OFFICES[p.office].designation).trim(), org: String(p.org || (cur && cur.org) || OFFICES[p.office].org).trim(), email: p.email !== undefined ? p.email : (s.userId ? (find_('Users', 'id', s.userId) || {}).email || '' : ''), order: p.office === 'controller' ? 1 : 2, active: true };
    if (p.image) { sig.image = p.image; sig.mime = p.mime; }
    if (p.removeImage) sig.removeImage = true;
    sig_save({ signatory: sig }, u);
    try { insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'signature_set', detail: OFFICES[p.office].label + ': ' + (p.image ? 'signature uploaded' : p.removeImage ? 'signature removed' : 'details updated') + ' by ' + nameOf_(u), author: '' }); } catch (e) { }
  }
  return Object.assign(sign_get(p, u), { message: 'Saved. New documents use these signatures.' });
}
/** Re-issue issued certificates with the current signatures: same reference number, new PDF, optionally emailed again.
 *  which: 'unsigned' (issued while a signature image was missing), 'unknown' (issued before AES recorded signatures), or ids. */
function cert_reissue(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  let list;
  if (p.ids) list = [].concat(p.ids).map(id => find_('Certs', 'id', id)).filter(c => c && c.status === 'issued');
  else list = all_('Certs').filter(c => c.status === 'issued' && ((p.which === 'unsigned' && (c.details || {}).unsigned) || (p.which === 'unknown' && !(c.details || {}).signedBy) || (p.which === 'both' && ((c.details || {}).unsigned || !(c.details || {}).signedBy))));
  const out = [], start = Date.now();
  for (const c of list) {
    if (Date.now() - start > 240e3) { out.push({ id: c.id, ok: false, error: 'Time limit: run again for the rest.' }); break; }
    try {
      const x = Object.assign({}, c), sigs = certSigs_(c), sum = sigSummary_(sigs);
      const pdf = htmlToPdf_(certHtml_(x, false), certFileName_(x), lettersFolder_('Certificates'));
      const det = Object.assign({}, c.details || {}, { signedBy: sum.signedBy, unsigned: sum.unsigned, reissuedAt: now_(), reissuedBy: u.email, previousFileId: c.fileId });
      update_('Certs', 'id', c.id, { fileId: pdf.id, details: det });
      const L = all_('Letters').find(l => l.ref === c.ref); if (L) update_('Letters', 'id', L.id, { fileId: pdf.id });
      if (p.email && c.email) certMail_(Object.assign({}, x, { details: det }), pdf);
      out.push({ id: c.id, ok: true, ref: c.ref, unsigned: sum.unsigned });
    } catch (e) { out.push({ id: c.id, ok: false, error: String(e.message || e) }); }
  }
  const done = out.filter(x => x.ok).length;
  return { ok: true, results: out, message: done + ' certificate' + (done === 1 ? '' : 's') + ' re-issued with the current signatures (same reference numbers)' + (p.email ? ' and emailed again' : '') + '.' + (out.some(x => x.ok && x.unsigned) ? ' Some signatures are still missing: upload them in Settings → Signatures.' : '') };
}
function certSigs_(c) { return sigsFor_(c.kind === 'publication' ? 'cert_publication' : c.kind === 'review' ? 'cert_review' : 'cert_conf'); }

// ===== 33_Resignation.gs =====
/** AES 2.6 — Resigning from a position (policy: /policies/resignation/).
 *
 *  Anyone holding an appointment (editorial board, editors, Editors-in-Chief, fellows, Journal Admins, the
 *  management team) can resign from My documents on their dashboard. A resignation is a right: it cannot be
 *  refused. The person chooses the last day, respecting the notice period (none for board members, reviewers'
 *  roles and fellows; 30 days for Editors-in-Chief, Senior Editors, Journal Admins and the management team, which the
 *  office may shorten). Until that day they can withdraw it. On the last day AES ends the appointment, removes the
 *  name from the website, issues the Certificate of Editorial Service and an Acceptance of Resignation letter
 *  (signed as set in Settings → Signatures), and emails both. Manuscripts they handle are listed for the office to
 *  hand over; confidentiality continues after they leave.
 */
const RESIGN_NOTICE = { eic: 30, senior: 30, jadmin: 30, mgmt: 30, controller: 30, strategist: 30 };

function resignView_(a) { const r = a.resignation || {}; return r.status ? { status: r.status, lastDay: r.lastDay, reason: r.reason || '', requested: r.requested, withdrawnAt: r.withdrawnAt || '', letterRef: r.letterRef || '' } : null; }
function handling_(a) { return a.journal === NETWORK ? [] : where_('Submissions', s => s.journal === a.journal && s.editorId === a.userId && ['with_editor', 'under_review', 'reviews_complete', 'revision', 'submitted'].indexOf(s.status) >= 0).map(s => s.id); }

/** The person: resign (or change the date). */
function my_resign(p, u) {
  need_(!u._actor, 'Not while acting as someone: only the person can resign.');
  const a = find_('Appointments', 'id', p.id); need_(a && a.userId === u.id, 'Not allowed.');
  need_(a.status === 'active', 'Only an active appointment can be resigned from.');
  const notice = RESIGN_NOTICE[a.role] || 0, today = today_(), earliest = addDaysFrom_(today, notice);
  const lastDay = dateIst_(p.lastDay) || earliest;
  need_(/^\d{4}-\d{2}-\d{2}$/.test(lastDay), 'Choose your last day.');
  need_(lastDay >= earliest, notice ? 'As ' + roleLabel_(a) + ', please give at least ' + notice + ' days\' notice: your last day can be ' + fmtD_(earliest) + ' or later. The office can agree an earlier date.' : 'Your last day cannot be in the past.');
  need_(lastDay <= String(a.end).slice(0, 10), 'Your term already ends on ' + fmtD_(a.end) + '. You do not need to resign; it will end then.');
  need_(p.confirm === true, 'Please confirm that you understand the conditions.');
  const r = { status: 'pending', lastDay: lastDay, reason: String(p.reason || '').trim().slice(0, 2000), requested: now_(), notice: notice, handling: handling_(a) };
  update_('Appointments', 'id', a.id, { resignation: r });
  const j = journalRow_(a.journal), where = a.journal === NETWORK ? 'ACRI Journals' : j.name;
  try { insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'resignation', detail: nameOf_(u) + ' resigned as ' + roleLabel_(a) + ', ' + where + '; last day ' + lastDay + (r.reason ? '. Reason: ' + r.reason : ''), author: '' }); } catch (e) { }
  const html = (inner) => emailShell_(j && j.accent, where, inner);
  sendMail_(u.email, 'Your resignation: ' + roleLabel_(a) + ', ' + where, html('<p>Dear ' + esc_(u.given || nameOf_(u)) + ',</p><p>We have received your resignation as <b>' + esc_(roleLabel_(a)) + '</b> of <b>' + esc_(where) + '</b>. Your last day is <b>' + fmtD_(lastDay) + '</b>.</p><p>On that day your access ends, your name is removed from the website, and you receive your Certificate of Editorial Service and a letter accepting your resignation. Until then you can change your mind in AES (My documents).</p><p>Thank you for everything you have done for the journal.</p>'), { from: j ? j.noReplyEmail : systemFrom_(), fromName: (a.journal === NETWORK ? 'ACRI Journals' : j.code) + ' Editorial Office', replyTo: j ? j.officeEmail : controllerEmail_() });
  const to = officeEmails_(a.journal === NETWORK ? NETWORK : a.journal).concat(a.journal !== NETWORK && a.role !== 'eic' ? journalStaff_(a.journal, 'eic').map(x => x.email) : []);
  sendMail_(to, 'Resignation: ' + nameOf_(u) + ', ' + roleLabel_(a) + ', ' + (a.journal === NETWORK ? 'ACRI Journals' : j.code), html('<p><b>' + esc_(nameOf_(u)) + '</b> has resigned as ' + esc_(roleLabel_(a)) + ' of ' + esc_(where) + '. Last day: <b>' + fmtD_(lastDay) + '</b>.</p>' + (r.reason ? '<p><b>Reason given:</b> ' + esc_(r.reason) + '</p>' : '') + (r.handling.length ? '<p><b>Manuscripts to hand over before then:</b> ' + r.handling.map(esc_).join(', ') + '</p>' : '') + '<p><a href="' + portalUrl_('admin/team') + '">Open the editorial team in AES</a></p>'));
  return { ok: true, resignation: resignView_(Object.assign({}, a, { resignation: r })), message: 'Your resignation is recorded. Your last day is ' + fmtD_(lastDay) + '. You can withdraw it until then.' };
}
function my_resignWithdraw(p, u) {
  need_(!u._actor, 'Not while acting as someone.');
  const a = find_('Appointments', 'id', p.id); need_(a && a.userId === u.id, 'Not allowed.');
  const r = a.resignation || {}; need_(r.status === 'pending' && a.status === 'active', 'There is no resignation to withdraw.');
  update_('Appointments', 'id', a.id, { resignation: Object.assign({}, r, { status: 'withdrawn', withdrawnAt: now_() }) });
  try { insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'resignation_withdrawn', detail: nameOf_(u) + ' withdrew their resignation as ' + roleLabel_(a), author: '' }); } catch (e) { }
  sendMail_(officeEmails_(a.journal === NETWORK ? NETWORK : a.journal), 'Resignation withdrawn: ' + nameOf_(u) + ', ' + roleLabel_(a), emailShell_('', '', '<p>' + esc_(nameOf_(u)) + ' has withdrawn their resignation and continues as ' + esc_(roleLabel_(a)) + '.</p>'));
  return { ok: true, message: 'Your resignation is withdrawn. You continue in your role.' };
}
/** The office (whoever can appoint to this role): agree an earlier last day, or end it today. */
function team_resignation(p, u) {
  const a = find_('Appointments', 'id', p.id); need_(a && canAppoint_(u, a.journal, a.role), 'Not allowed.');
  const r = a.resignation || {}; need_(r.status === 'pending', 'No resignation is pending.');
  const day = dateIst_(p.lastDay); need_(/^\d{4}-\d{2}-\d{2}$/.test(day) && day >= today_(), 'Choose a date from today.');
  update_('Appointments', 'id', a.id, { resignation: Object.assign({}, r, { lastDay: day, agreedBy: u.email, agreedAt: now_() }) });
  if (day === today_()) { resignEnd_(find_('Appointments', 'id', a.id)); return { ok: true, message: 'The resignation has taken effect today.' }; }
  return { ok: true, message: 'Last day set to ' + fmtD_(day) + '.' };
}
/** Daily (termsTick): resignations whose last day has come. */
function resignTick() {
  const t = today_();
  all_('Appointments').filter(a => a.status === 'active' && a.resignation && a.resignation.status === 'pending' && a.resignation.lastDay <= t).forEach(a => { try { resignEnd_(a); } catch (e) { console.error('resign', a.id, e); } });
}
function resignEnd_(a) {
  const r = Object.assign({}, a.resignation), x = find_('Users', 'id', a.userId), j = journalRow_(a.journal);
  const letter = resignLetter_(a, x, j, r);
  update_('Appointments', 'id', a.id, { resignation: Object.assign(r, { status: 'done', doneAt: now_(), letterRef: letter.ref, letterFileId: letter.id }) });
  // Ends the appointment, removes the name from the website, issues the Certificate of Editorial Service and emails it.
  endAppointment_(Object.assign({}, a, { end: r.lastDay }), 'Resigned' + (r.reason ? ': ' + r.reason : ''), false);
  sendMail_(x.email, 'Acceptance of your resignation', emailShell_(j && j.accent, a.journal === NETWORK ? 'ACRI Journals' : j.name, '<p>Dear ' + esc_(x.given || nameOf_(x)) + ',</p><p>Your resignation as ' + esc_(roleLabel_(a)) + ' has taken effect. The letter accepting it is attached; it is also in My documents in AES, with your Certificate of Editorial Service.</p><p>Thank you.</p>'), { attachments: [{ name: letter.name, b64: letter.b64 }] });
  const left = handling_(a);
  if (left.length) sendMail_(officeEmails_(a.journal), 'Manuscripts to reassign: ' + nameOf_(x) + ' has left', emailShell_('', '', '<p>' + esc_(nameOf_(x)) + '\'s resignation has taken effect. They were still handling: <b>' + left.map(esc_).join(', ') + '</b>. Please assign another editor.</p>'));
}
function resignLetter_(a, x, j, r) {
  const ref = nextRef_('RSG'), where = a.journal === NETWORK ? 'ACRI Journals' : j.name + ' (' + j.code + ')', name = nameOf_(x) + (x.degrees ? ', ' + x.degrees : '');
  const P = (t) => '<p>' + t + '</p>';
  const body = P('Dear ' + esc_(x.given || name) + ',') +
    P('We acknowledge and accept your resignation as <b>' + esc_(roleLabel_(a)) + '</b> of <b>' + esc_(where) + '</b>, received on ' + fmtD_(dateIst_(r.requested)) + '. Your appointment, which began on ' + fmtD_(a.start) + ', ends on <b>' + fmtD_(r.lastDay) + '</b>.') +
    P('From that date your access to AES ends and your name is removed from the journal\'s editorial team page. Your name remains, as it should, on the records of the issues and articles you worked on.') +
    P('As set out in the Editorial Agreement and the <a href="' + siteUrl_() + '/policies/resignation/">resignation policy</a>, your duty of confidentiality about manuscripts, reviewers and editorial discussions continues after you leave, and any manuscripts still in your hands are handed over to the editorial office.') +
    P('Your Certificate of Editorial Service is issued with this letter. On behalf of ACRI Journals, thank you for your service and your contribution to the journal.');
  const html = letterheadHtml_({ journal: a.journal === NETWORK ? '' : a.journal, ref: ref, date: today_(), to: name + (x.affiliation ? '\n' + x.affiliation : ''), subject: 'Acceptance of resignation: ' + roleLabel_(a), bodyHtml: body, sigs: sigsFor_('resignation') });
  const pdf = htmlToPdf_(html, 'Acceptance of Resignation - ' + (x.family || x.email) + ' - ' + ref.replace(/\//g, '-') + '.pdf', lettersFolder_('Letters of Appointment'));
  registerDoc_({ ref: ref, type: 'letter', journal: a.journal === NETWORK ? '' : a.journal, to: x.email, subject: 'Acceptance of resignation: ' + roleLabel_(a) + ', ' + where, body: 'Last day ' + fmtD_(r.lastDay), fileId: pdf.id, by: 'system' });
  return { ref: ref, id: pdf.id, name: pdf.name, b64: pdf.b64 };
}

// ===== 34_RoleCriteria.gs =====
/** AES 2.6 — Role criteria (policy: /policies/roles-and-eligibility/).
 *
 *  What each listed member of an editorial team must show on the website, following the ISSN National Centre
 *  for India: designation, department, institution, complete institutional postal address, an official
 *  institutional email (not Gmail, Yahoo and the like) shown publicly, and a link to their profile on the
 *  institution's own website. Editorial Fellows are students: ISSN India does not accept students or research
 *  fellows as editorial board members, so fellows are listed separately and never counted towards the board.
 */
/** Roles that make up the editorial board in the ISSN India sense. */
const BOARD_SENSE = ['eic', 'senior', 'editor', 'board'];

/** The ISSN India essentials a listed editorial member is missing (empty = complete). */
function criteriaGaps_(a, u) {
  if (!a || BOARD_SENSE.indexOf(a.role) < 0 || !u) return [];
  const g = [], mail = u.instEmail || (PERSONAL_MAIL.test(u.email || '') ? '' : u.email);
  if (!String(u.designation || '').trim()) g.push('designation');
  if (!String(u.department || '').trim()) g.push('department');
  if (!String(u.affiliation || '').trim()) g.push('institution');
  if (String(u.instAddress || '').trim().length < 15) g.push('institutional postal address');
  if (!mail) g.push('institutional email');
  else if (String(u.showEmail) !== 'true') g.push('institutional email shown on the website');
  if (!/^https?:\/\//i.test(String(u.profileUrl || ''))) g.push('institutional profile link');
  if (a.role === 'eic' && !String(u.degrees || '').trim()) g.push('highest degree');
  return g;
}
/** Board check for a journal: complete members, international spread, no single institution dominating. */
function boardCriteria_(slug) {
  const j = journalRow_(slug) || {}, users = {}; all_('Users').forEach(x => users[x.id] = x);
  const act = activeAppointments_(slug).filter(a => BOARD_SENSE.indexOf(a.role) >= 0);
  const rows = act.map(a => ({ a: a, u: users[a.userId] || {}, gaps: criteriaGaps_(a, users[a.userId]) }));
  const complete = rows.filter(r => !r.gaps.length);
  const intl = /international/i.test(j.name || ''), abroad = complete.filter(r => r.u.country && !/^(india|in)$/i.test(String(r.u.country).trim())).length;
  const inst = {}; complete.forEach(r => { const k = String(r.u.affiliation || '').trim().toLowerCase(); if (k) inst[k] = (inst[k] || 0) + 1; });
  const top = Math.max(0, ...Object.values(inst));
  return { members: rows.length, complete: complete.length, intl: intl, abroad: abroad, topInstitution: top,
    incomplete: rows.filter(r => r.gaps.length).map(r => ({ name: ((r.u.given || '') + ' ' + (r.u.family || '')).trim() || r.u.email, role: roleLabel_(r.a), gaps: r.gaps })) };
}

// ===== 35_Checks.gs =====
/** AES 2.6 — ACRI Plagiarism Report and ACRI AI Check (our own, run inside AES; page: /tools/integrity/).
 *
 *  ACRI Plagiarism Report
 *  1. Text: the anonymised manuscript is converted to plain text (Google Docs conversion; OCR for PDFs). The reference
 *     list, text in quotation marks and short common phrases are left out of the score.
 *  2. Fingerprints: the text is cut into overlapping 8-word sequences (shingles), each hashed. A match is a run of at
 *     least 12 words that appears in a source.
 *  3. Sources: (a) every article ACRI Journals has published, (b) every manuscript ever submitted to AES (duplicate and
 *     re-submissions; earlier versions of the same manuscript are ignored), (c) open scholarly databases: the most
 *     distinctive sentences are searched in OpenAlex (titles and abstracts of 250M+ works) and, if a CORE key is set,
 *     in CORE (full texts of open-access papers). Candidates are compared word for word.
 *  4. Score: the share of the manuscript's words (outside quotations and references) that match a source. Each matched
 *     word is counted once, for the source that matches the most.
 *  ACRI AI Check (signals for the editor, never a verdict or an "AI %": detectors that give one are unreliable and
 *  flag non-native English writers far more often):
 *  - references that cannot be found in Crossref or OpenAlex, or DOIs that do not exist;
 *  - text left by chatbots ("as an AI language model", "regenerate response", …);
 *  - "tortured phrases" left by paraphrasing tools ("counterfeit consciousness" for "artificial intelligence");
 *  - consistency with the authors' declaration on AI use;
 *  - writing-style measures, shown as context only.
 *  Runs automatically after each submission (in productionTick, one manuscript per run) and on request. Results are
 *  kept in flags.integrity; the reports are PDFs in Drive. Editors see them; the office can share them with authors.
 */
const IC = { K: 8, MIN_RUN: 12, VERSION: '1.0', SKETCH: 200, CANDIDATES: 25, QUERIES: 12 };

// ------------------------------------------------------------ text
function icText_(fileRec) { return icTextOf_(DriveApp.getFileById(fileRec.driveId).getBlob(), fileRec.name, fileRec.mime); }
/** Plain text of a Word, PDF, PowerPoint, OpenDocument, RTF or text file (Google conversion; OCR for scanned PDFs). */
function icTextOf_(blob, name, mime) {
  name = String(name || ''); mime = String(mime || blob.getContentType() || '');
  if (/^text\/plain/.test(mime) || /\.txt$/i.test(name)) return blob.getDataAsString('UTF-8');
  const slides = /presentation|powerpoint/i.test(mime) || /\.(pptx?|odp)$/i.test(name), pdf = /pdf/i.test(mime) || /\.pdf$/i.test(name);
  const g = Drive.Files.create({ name: 'ic-' + Utilities.getUuid(), mimeType: slides ? MimeType.GOOGLE_SLIDES : MimeType.GOOGLE_DOCS }, blob, Object.assign({ supportsAllDrives: true }, pdf ? { ocrLanguage: 'en' } : {}));
  try {
    const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + g.id + '/export?mimeType=text%2Fplain', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (r.getResponseCode() === 200) return r.getContentText('UTF-8');
    throw new Error('The file could not be converted to text (Drive export ' + r.getResponseCode() + ').');
  } finally { try { DriveApp.getFileById(g.id).setTrashed(true); } catch (e) { } }
}
function icHtmlText_(html) { return String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|h\d|li|tr|br)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&[a-z]+;/g, ' '); }
/** Split into body and references; tokenise; mark words inside quotation marks. */
function icPrepare_(raw) {
  let t = String(raw || '').replace(/\r/g, '');
  const m = t.match(/\n\s*(references|reference list|bibliography|works cited|literature cited|sources)\s*:?\s*\n/i);
  let body = t, refs = '';
  if (m) { const i = t.lastIndexOf(m[0]); if (i > t.length * 0.3) { body = t.slice(0, i); refs = t.slice(i + m[0].length); } }
  const words = [], quoted = [];
  let inQ = false;
  const re = /[“”"]|[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu; let x;
  while ((x = re.exec(body))) {
    if (/^[“”"]$/.test(x[0])) { inQ = x[0] === '“' ? true : x[0] === '”' ? false : !inQ; continue; }
    words.push({ w: x[0].toLowerCase().replace(/[’']/g, "'"), s: x.index, e: x.index + x[0].length }); quoted.push(inQ);
  }
  return { raw: t, body: body, refs: refs, words: words, quoted: quoted };
}
function icHash_(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
function icShingles_(words) { const out = []; for (let i = 0; i + IC.K <= words.length; i++) out.push(icHash_(words.slice(i, i + IC.K).map(w => w.w || w).join(' '))); return out; }
function icSketch_(sh) { const u = Array.from(new Set(sh)).sort(); return u.slice(0, IC.SKETCH); }
function icWordsOf_(text) { return (String(text || '').toLowerCase().replace(/[’']/g, "'").match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) || []); }

// ------------------------------------------------------------ index (Drive): one text file per document + a JSON index of sketches
function icFolder_() { return subFolder_(rootFolder_(), 'AES Integrity Index'); }
function icIndex_() {
  const it = icFolder_().getFilesByName('integrity-index.json');
  if (!it.hasNext()) return { file: null, docs: {} };
  const f = it.next(); let d = {}; try { d = JSON.parse(f.getBlob().getDataAsString('UTF-8')) || {}; } catch (e) { d = {}; }
  return { file: f, docs: d };
}
function icIndexSave_(ix) { const s = JSON.stringify(ix.docs); if (ix.file) ix.file.setContent(s); else ix.file = icFolder_().createFile('integrity-index.json', s, 'application/json'); }
/** Add a document to the ACRI index. The index is permanent: an entry, once added, is never changed or removed
 *  (there is no delete). Each manuscript version is its own entry ("<id>#v<n>"). Returns false if already there. */
function icAdd_(ix, key, meta, text) {
  if (ix.docs[key]) return false;
  const folder = icFolder_(), name = key.replace(/[^\w.-]/g, '_') + '.txt';
  const it = folder.getFilesByName(name); if (it.hasNext()) it.next().setContent(text); else folder.createFile(name, text, 'text/plain');
  const sh = icShingles_(icWordsOf_(text));
  ix.docs[key] = Object.assign({}, meta, { file: name, sketch: icSketch_(sh), words: icWordsOf_(text).length, at: now_(), permanent: true });
  return true;
}
function icLoadText_(doc) { const it = icFolder_().getFilesByName(doc.file); return it.hasNext() ? it.next().getBlob().getDataAsString('UTF-8') : ''; }

// ------------------------------------------------------------ matching
/** Words of the manuscript (indices) matched by a source text, as runs of at least MIN_RUN words. */
function icMatch_(P, srcText) {
  const sw = icWordsOf_(srcText); if (sw.length < IC.K) return { idx: [], runs: [] };
  const set = {}; icShingles_(sw).forEach(h => set[h] = 1);
  const W = P.words, hit = new Uint8Array(W.length);
  for (let i = 0; i + IC.K <= W.length; i++) if (set[icHash_(W.slice(i, i + IC.K).map(w => w.w).join(' '))]) for (let k = i; k < i + IC.K; k++) hit[k] = 1;
  const runs = []; let a = -1;
  for (let i = 0; i <= W.length; i++) { if (i < W.length && hit[i]) { if (a < 0) a = i; } else if (a >= 0) { if (i - a >= IC.MIN_RUN) runs.push([a, i]); a = -1; } }
  const idx = []; runs.forEach(r => { for (let k = r[0]; k < r[1]; k++) if (!P.quoted[k]) idx.push(k); });
  return { idx: idx, runs: runs };
}
/** Distinctive sentences to search in the open databases. */
function icProbes_(P) {
  const S = P.body.split(/(?<=[.!?])\s+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s.length > 90 && s.length < 400 && !/\(\s*\d{4}|\[\d+\]|et al\.|https?:/i.test(s) && !/[“”"]/.test(s));
  const score = s => { const w = icWordsOf_(s); return w.filter(x => x.length > 7).length / Math.max(1, w.length) + Math.min(w.length, 30) / 60; };
  const picked = S.map((s, i) => ({ s, i, v: score(s) })).sort((a, b) => b.v - a.v).slice(0, IC.QUERIES * 2);
  // spread across the paper
  picked.sort((a, b) => a.i - b.i);
  const step = Math.max(1, Math.floor(picked.length / IC.QUERIES)); const out = [];
  for (let i = 0; i < picked.length && out.length < IC.QUERIES; i += step) out.push(icWordsOf_(picked[i].s).slice(0, 18).join(' '));
  return out;
}
function icMailto_() { return encodeURIComponent(controllerEmail_() || prop_('ADMIN_EMAILS', '').split(',')[0] || 'journals@acriindia.org.in'); }
function icFetchAll_(reqs) {
  if (!reqs.length) return [];
  try { return UrlFetchApp.fetchAll(reqs.map(r => Object.assign({ muteHttpExceptions: true }, r))).map(x => { try { return x.getResponseCode() === 200 ? JSON.parse(x.getContentText()) : null; } catch (e) { return null; } }); }
  catch (e) { return reqs.map(() => null); }
}
function icAbstract_(inv) { if (!inv) return ''; const a = []; Object.keys(inv).forEach(w => inv[w].forEach(p => a[p] = w)); return a.join(' '); }
/** Open sources: OpenAlex (titles + abstracts) and, with a key, CORE (open-access full texts). */
function icOpen_(P) {
  const probes = icProbes_(P), seen = {}, cands = [];
  const oa = icFetchAll_(probes.map(q => ({ url: 'https://api.openalex.org/works?search=' + encodeURIComponent('"' + q.split(' ').slice(0, 12).join(' ') + '"') + '&per-page=3&select=id,doi,title,publication_year,abstract_inverted_index,primary_location&mailto=' + icMailto_() })));
  oa.forEach(r => ((r && r.results) || []).forEach(w => { if (seen[w.id]) return; seen[w.id] = 1; cands.push({ kind: 'openalex', title: w.title || 'Untitled', year: w.publication_year || '', url: w.doi || w.id, text: (w.title || '') + '. ' + icAbstract_(w.abstract_inverted_index), coverage: 'title and abstract' }); }));
  const key = prop_('CORE_API_KEY', '');
  if (key) {
    const co = icFetchAll_(probes.slice(0, 8).map(q => ({ url: 'https://api.core.ac.uk/v3/search/works?limit=2&q=' + encodeURIComponent('"' + q.split(' ').slice(0, 12).join(' ') + '"'), headers: { Authorization: 'Bearer ' + key } })));
    co.forEach(r => ((r && r.results) || []).forEach(w => { const k = 'core' + w.id; if (seen[k]) return; seen[k] = 1; cands.push({ kind: 'core', title: w.title || 'Untitled', year: w.yearPublished || '', url: w.doi ? 'https://doi.org/' + w.doi : (w.downloadUrl || ('https://core.ac.uk/works/' + w.id)), text: String(w.fullText || w.abstract || '').slice(0, 300000), coverage: w.fullText ? 'full text' : 'abstract' }); }));
  }
  return { probes: probes.length, candidates: cands };
}

// ------------------------------------------------------------ the plagiarism check
/** opt.before (YYYY-MM-DD): count only sources that existed before this date. Used for papers checked after the fact
 *  (published articles, old issues), so later papers that copied FROM them are not reported as their sources. */
function icPlagiarism_(s, P, ix, opt) {
  opt = opt || {}; const before = opt.before ? String(opt.before).slice(0, 10) : '', beforeY = before ? Number(before.slice(0, 4)) : 0;
  const W = P.words, counted = W.map((w, i) => !P.quoted[i]), denom = counted.filter(Boolean).length || 1;
  const mine = {}; icShingles_(W).forEach(h => mine[h] = 1);
  // (a)+(b) ACRI articles and AES submissions, through the sketches
  const published = {}; Object.keys(ix.docs).forEach(k => { if (ix.docs[k].kind === 'article') published[ix.docs[k].subId || k] = 1; });
  const best = {};
  Object.keys(ix.docs).filter(k => k !== s.id && ix.docs[k].subId !== s.id).forEach(k => {
    const d = ix.docs[k]; if (d.kind === 'submission' && published[d.subId]) return; // the published article stands for its manuscripts
    if (before && (!d.date || String(d.date).slice(0, 10) >= before)) return; // only what existed before this paper
    const hits = (d.sketch || []).filter(h => mine[h]).length; if (!hits) return;
    const g = d.subId || k; if (!best[g] || hits > best[g].hits) best[g] = { k: k, d: d, hits: hits }; // one entry per paper (its closest version)
  });
  const internal = Object.values(best).sort((a, b) => b.hits - a.hits).slice(0, IC.CANDIDATES);
  const sources = [];
  internal.forEach(x => { const m = icMatch_(P, icLoadText_(x.d)); if (m.idx.length) sources.push({ kind: x.d.kind, key: x.k, title: x.d.title || x.k, year: String(x.d.date || '').slice(0, 4), url: x.d.url || '', journal: x.d.journal || '', sameAuthor: !!(x.d.submitterId && x.d.submitterId === s.submitterId), m: m, coverage: 'full text' }); });
  // (c) open databases
  let open = { probes: 0, candidates: [] }, openErr = '';
  try { open = icOpen_(P); } catch (e) { openErr = String(e.message || e); }
  open.candidates.forEach(c => { if (beforeY && (!c.year || Number(c.year) > beforeY)) return; const m = icMatch_(P, c.text); if (m.idx.length) sources.push(Object.assign({}, c, { text: undefined, m: m })); });
  // Each word counted once, for the source matching the most.
  sources.sort((a, b) => b.m.idx.length - a.m.idx.length);
  const owner = new Int16Array(W.length).fill(-1);
  sources.forEach((src, si) => src.m.idx.forEach(i => { if (owner[i] < 0) owner[i] = si; }));
  sources.forEach((src, si) => { src.words = 0; for (let i = 0; i < W.length; i++) if (owner[i] === si) src.words++; src.pct = Math.round(1000 * src.words / denom) / 10; });
  const matched = Array.from(owner).filter(o => o >= 0).length, score = Math.round(1000 * matched / denom) / 10;
  const list = sources.filter(x => x.words > 0);
  const quotedWords = P.quoted.filter(Boolean).length;
  return { before: before, score: score, sources: list, owner: owner, denom: denom, quotedWords: quotedWords, refsExcluded: !!P.refs, openProbes: open.probes, openErr: openErr, core: !!prop_('CORE_API_KEY', ''), indexSize: Object.keys(ix.docs).length };
}

// ------------------------------------------------------------ the AI check
const IC_LEFTOVERS = ['as an ai language model', 'as a large language model', 'i am an ai', "i'm an ai", 'regenerate response', 'as of my knowledge cutoff', 'as of my last knowledge update', 'certainly, here is', 'certainly! here is', 'here is a revised version', "i hope this helps", 'i cannot fulfill', 'i apologize for the confusion', 'insert citation', '[citation needed]', 'add relevant references', 'your name here', 'chatgpt', 'openai', 'gpt-4', 'gpt-3'];
const IC_TORTURED = { 'counterfeit consciousness': 'artificial intelligence', 'man-made consciousness': 'artificial intelligence', 'profound learning': 'deep learning', 'profound neural organization': 'deep neural network', 'counterfeit neural organization': 'artificial neural network', 'fake neural organization': 'artificial neural network', 'irregular woodland': 'random forest', 'arbitrary woodland': 'random forest', 'haphazard backwoods': 'random forest', 'choice tree': 'decision tree', 'colossal information': 'big data', 'huge information': 'big data', 'enormous information': 'big data', 'bosom peril': 'breast cancer', 'bosom malignancy': 'breast cancer', 'flag to commotion': 'signal to noise', 'mean square blunder': 'mean squared error', 'subterranean insect state': 'ant colony', 'cloud figuring': 'cloud computing', 'web of things': 'internet of things', 'irregular access memory': 'random access memory', 'straight relapse': 'linear regression', 'calculated relapse': 'logistic regression', 'backing vector machine': 'support vector machine', 'bolster vector machine': 'support vector machine', 'information mining': 'data mining', 'picture handling': 'image processing', 'common language preparing': 'natural language processing', 'characteristic language handling': 'natural language processing', 'gullible bayes': 'naive bayes', 'k-closest neighbor': 'k-nearest neighbour', 'remote sensor organize': 'wireless sensor network', 'remote sensor organization': 'wireless sensor network', 'portable organization': 'mobile network', 'store network the board': 'supply chain management', 'production network the executives': 'supply chain management', 'client relationship the executives': 'customer relationship management', 'monetary development': 'economic growth', 'gross homegrown item': 'gross domestic product', 'securities exchange': 'stock market', 'unfamiliar direct venture': 'foreign direct investment', 'corporate social obligation': 'corporate social responsibility', 'human asset the executives': 'human resource management', 'surveys': 'questionnaires', 'factual investigation': 'statistical analysis', 'relapse examination': 'regression analysis', 'speculation testing': 'hypothesis testing', 'invalid speculation': 'null hypothesis', 'standard deviation of the mean square': 'root mean square' };
const IC_FAVOURED = ['delve', 'delves', 'delving', 'tapestry', 'intricate', 'multifaceted', 'pivotal', 'underscore', 'underscores', 'realm', 'showcase', 'showcasing', 'meticulous', 'meticulously', 'commendable', 'testament', 'navigating', 'navigate', 'holistic', 'seamless', 'seamlessly', 'nuanced', 'paramount', 'leverage', 'leveraging', 'foster', 'fostering', 'bolster', 'endeavor', 'endeavour', 'groundbreaking', 'transformative', 'unwavering', 'landscape', 'notably'];

function icRefs_(refsText) {
  let lines = String(refsText || '').split(/\n+/).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length > 25);
  if (lines.length < 3) lines = String(refsText || '').split(/(?=\[\d+\]|\b\d{1,3}\.\s+[A-Z])/).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length > 25);
  return lines.slice(0, 80);
}
function icTitleSim_(a, b) { const A = icWordsOf_(a).filter(w => w.length > 3), B = {}; icWordsOf_(b).forEach(w => B[w] = 1); if (!A.length) return 0; return A.filter(w => B[w]).length / A.length; }
function icCheckRefs_(refs) {
  const out = refs.map(r => ({ ref: r.slice(0, 400), doi: ((r.match(/10\.\d{4,9}\/[^\s"<>]+/) || [])[0] || '').replace(/[.,;)\]]+$/, ''), web: /https?:\/\//i.test(r) && !/doi\.org/i.test(r), status: '' }));
  const cr = icFetchAll_(out.map(o => o.doi ? { url: 'https://api.crossref.org/works/' + encodeURIComponent(o.doi) + '?mailto=' + icMailto_() } : { url: 'https://api.crossref.org/works?rows=1&select=DOI,title,score&query.bibliographic=' + encodeURIComponent(o.ref.slice(0, 300)) + '&mailto=' + icMailto_() }));
  const retry = [];
  out.forEach((o, i) => {
    const r = cr[i];
    if (o.doi) {
      if (r && r.message) { const t = (r.message.title || [''])[0]; o.status = icTitleSim_(t, o.ref) >= 0.5 || !t ? 'found' : 'doi_mismatch'; o.found = t; }
      else o.status = 'doi_missing';
      return;
    }
    const it = r && r.message && r.message.items && r.message.items[0];
    if (it && icTitleSim_((it.title || [''])[0], o.ref) >= 0.6) { o.status = 'found'; o.found = (it.title || [''])[0]; o.doi = it.DOI; }
    else retry.push(i);
  });
  const oa = icFetchAll_(retry.map(i => ({ url: 'https://api.openalex.org/works?per-page=1&select=title,doi&search=' + encodeURIComponent(out[i].ref.replace(/\b(19|20)\d{2}\b|\d+/g, ' ').slice(0, 200)) + '&mailto=' + icMailto_() })));
  retry.forEach((i, k) => { const it = oa[k] && oa[k].results && oa[k].results[0]; if (it && icTitleSim_(it.title || '', out[i].ref) >= 0.6) { out[i].status = 'found'; out[i].found = it.title; } else out[i].status = out[i].web ? 'web' : 'not_found'; });
  return out;
}
function icAi_(s, P) {
  const text = P.body.toLowerCase(), words = P.words.map(w => w.w), n = words.length || 1, sig = [];
  const left = IC_LEFTOVERS.filter(p => text.indexOf(p) >= 0);
  if (left.length) sig.push({ level: 'red', k: 'leftovers', text: 'Text typical of chatbot output: ' + left.map(x => '"' + x + '"').join(', ') + '.' });
  const tort = Object.keys(IC_TORTURED).filter(p => p.split(' ').length > 1 && new RegExp('\\b' + p.replace(/[-]/g, '\\-') + '\\b').test(text));
  if (tort.length) sig.push({ level: tort.length > 1 ? 'red' : 'amber', k: 'tortured', text: '"Tortured phrases" left by paraphrasing tools: ' + tort.map(p => '"' + p + '" (for "' + IC_TORTURED[p] + '")').join(', ') + '.' });
  const refs = icCheckRefs_(icRefs_(P.refs));
  const bad = refs.filter(r => r.status === 'not_found' || r.status === 'doi_missing' || r.status === 'doi_mismatch');
  if (refs.length) {
    const share = bad.length / refs.length;
    if (bad.length) sig.push({ level: share >= 0.2 || refs.filter(r => r.status === 'doi_missing').length >= 2 ? 'red' : 'amber', k: 'refs', text: bad.length + ' of ' + refs.length + ' references could not be found in Crossref or OpenAlex' + (refs.filter(r => r.status === 'doi_missing').length ? ', including ' + refs.filter(r => r.status === 'doi_missing').length + ' DOI(s) that do not exist' : '') + '. Invented references are the clearest sign of careless AI use; books, reports and local sources are often simply not in these databases, so the editor should look at the list.' });
  } else sig.push({ level: 'info', k: 'refs', text: 'No reference list was found, so references could not be checked.' });
  // style, context only
  const sents = P.body.split(/(?<=[.!?])\s+/).map(x => icWordsOf_(x).length).filter(x => x > 2);
  const mean = sents.reduce((a, b) => a + b, 0) / Math.max(1, sents.length), sd = Math.sqrt(sents.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, sents.length));
  let ttr = 0, win = 0; for (let i = 0; i + 100 <= n; i += 50) { ttr += new Set(words.slice(i, i + 100)).size / 100; win++; }
  const fav = {}; words.forEach(w => { if (IC_FAVOURED.indexOf(w) >= 0) fav[w] = (fav[w] || 0) + 1; });
  const favN = Object.values(fav).reduce((a, b) => a + b, 0), favRate = Math.round(10000 * favN / n) / 10;
  const style = { sentences: sents.length, meanLen: Math.round(mean * 10) / 10, variation: Math.round(100 * sd / Math.max(1, mean)) / 100, diversity: win ? Math.round(100 * ttr / win) / 100 : 0, favouredPer1000: favRate, favoured: Object.keys(fav).sort((a, b) => fav[b] - fav[a]).slice(0, 8).map(w => w + ' ×' + fav[w]) };
  if (favRate >= 3 && style.variation < 0.45) sig.push({ level: 'info', k: 'style', text: 'Writing style: very even sentence lengths and frequent words that AI tools favour (' + style.favoured.join(', ') + '). This is common in edited and in non-native writing too, so it is context only, never evidence.' });
  // declaration
  const d = s.declarations || {}, decl = String(d.aiUse || '').trim();
  const saysNone = !decl || /^(no|none|nil|not used|n\/a|na|we did not|the authors did not)/i.test(decl);
  if (saysNone && sig.some(x => x.level === 'red')) sig.push({ level: 'red', k: 'declaration', text: 'The authors declared ' + (decl ? '"' + decl.slice(0, 120) + '"' : 'no use of AI') + ', but the signals above suggest AI tools were used. The editor may ask the authors to explain.' });
  else if (decl && !saysNone) sig.push({ level: 'info', k: 'declaration', text: 'The authors declared use of AI: "' + decl.slice(0, 200) + '".' });
  const level = sig.some(x => x.level === 'red') ? 'red' : sig.some(x => x.level === 'amber') ? 'amber' : 'none';
  return { level: level, signals: sig, refs: refs, style: style };
}

// ------------------------------------------------------------ running
function icManuscript_(s) {
  const files = where_('Files', f => f.subId === s.id && String(f.version) === String(s.version) && String(f.active) !== 'false');
  return files.filter(f => f.kind === 'manuscript').pop() || files.filter(f => f.kind === 'full' || f.kind === 'main').pop() || null;
}
function icQueue_(id) {
  const s = find_('Submissions', 'id', id); if (!s) return;
  const f = Object.assign({}, s.flags || {}); f.integrity = Object.assign({}, f.integrity || {}, { status: 'queued', queuedAt: now_(), version: s.version });
  update_('Submissions', 'id', id, { flags: f });
}
/** productionTick: one queued manuscript per run. */
function integrityTick() {
  if (String(prop_('INTEGRITY_AUTO', 'true')) !== 'true') return;
  const start = Date.now();
  // Several per run (new versions first, then checks started from Settings), within the time limit.
  for (let n = 0; n < 4 && Date.now() - start < 150e3; n++) {
    const q = where_('Submissions', s => s.flags && s.flags.integrity && s.flags.integrity.status === 'queued').sort((a, b) => (a.flags.integrity.bulk ? 1 : 0) - (b.flags.integrity.bulk ? 1 : 0) || String(a.flags.integrity.queuedAt).localeCompare(String(b.flags.integrity.queuedAt)))[0];
    if (!q) break;
    icRun_(q, 'system');
  }
  if (Date.now() - start < 150e3) icArchiveTick_(start);
}
function icRun_(s, by) {
  const f0 = Object.assign({}, s.flags || {}), quiet = !!(f0.integrity && f0.integrity.quiet), after = s.status === 'published' || !!(f0.integrity && f0.integrity.bulk);
  f0.integrity = Object.assign({}, f0.integrity || {}, { status: 'running', startedAt: now_() });
  update_('Submissions', 'id', s.id, { flags: f0 });
  try {
    const fr = icManuscript_(s); need_(fr, 'No manuscript file in version ' + s.version + '.');
    const raw = icText_(fr); need_(icWordsOf_(raw).length > 200, 'The manuscript text could not be read (fewer than 200 words). If it is a scanned PDF, ask for a Word file.');
    const P = icPrepare_(raw), ix = icIndex_();
    // Papers checked after the fact are compared only with what existed when they were submitted.
    const plag = icPlagiarism_(s, P, ix, after ? { before: dateIst_(s.submittedAt || s.created) } : {}), ai = icAi_(s, P);
    const n = (Number((f0.integrity || {}).runs) || 0) + 1, rid = 'APR-' + s.id + '-V' + s.version + (n > 1 ? '-' + n : ''), aid = rid.replace(/^APR/, 'AAC');
    const j = journalRow_(s.journal), folder = subFolder_(icFolder_(), 'Reports');
    const pr = htmlToPdf_(icPlagHtml_(s, j, P, plag, rid), 'ACRI Plagiarism Report - ' + s.id + ' v' + s.version + '.pdf', folder);
    const ar = htmlToPdf_(icAiHtml_(s, j, ai, aid), 'ACRI AI Check - ' + s.id + ' v' + s.version + '.pdf', folder);
    const tTot = Number(prop_('INTEGRITY_FLAG_TOTAL', '20')), tOne = Number(prop_('INTEGRITY_FLAG_SOURCE', '10'));
    const flagged = plag.score >= tTot || plag.sources.some(x => x.pct >= tOne && !x.sameAuthor) || ai.level === 'red';
    // Add this manuscript to the index, so later submissions are compared with it.
    icAdd_(ix, s.id + '#v' + s.version, { kind: 'submission', subId: s.id, version: s.version, title: s.title, journal: s.journal, submitterId: s.submitterId, date: s.submittedAt || s.created, url: '' }, P.raw);
    icIndexSave_(ix);
    const cur = find_('Submissions', 'id', s.id), f = Object.assign({}, cur.flags || {});
    f.integrity = { status: 'done', ranAt: now_(), by: by, runs: n, version: s.version, engine: IC.VERSION, reportId: rid, aiId: aid, plagFileId: pr.id, aiFileId: ar.id, score: plag.score, flagged: flagged,
      sources: plag.sources.slice(0, 10).map(x => ({ kind: x.kind, title: x.title, year: x.year, url: x.url, journal: x.journal || '', pct: x.pct, sameAuthor: !!x.sameAuthor, key: x.key || '' })),
      ai: { level: ai.level, signals: ai.signals.map(x => ({ level: x.level, text: x.text })), refs: ai.refs.length, refsNotFound: ai.refs.filter(r => /not_found|doi_/.test(r.status)).length },
      words: plag.denom, shared: (f0.integrity || {}).shared || [], before: plag.before || '', afterTheFact: after };
    update_('Submissions', 'id', s.id, { flags: f });
    log_(s.id, by === 'system' ? 'system' : by, 'integrity_checked', 'ACRI Plagiarism Report ' + plag.score + '% · ACRI AI Check: ' + (ai.level === 'none' ? 'no signals' : ai.signals.filter(x => x.level !== 'info').length + ' signal(s)') + (flagged ? ' · flagged for the editor' : ''));
    if (flagged && !quiet && s.status !== 'published') { try { const to = s.editorId ? [(find_('Users', 'id', s.editorId) || {}).email] : officeEmails_(s.journal); sendMail_(to.filter(Boolean), '[' + j.code + '] Integrity check needs a look: ' + s.id, emailShell_(j.accent, j.name, '<p>The ACRI integrity checks on <b>' + esc_(s.id) + '</b> (version ' + s.version + ') need an editor to look:</p><ul>' + (plag.score >= tTot || plag.sources.some(x => x.pct >= tOne && !x.sameAuthor) ? '<li>ACRI Plagiarism Report: <b>' + plag.score + '%</b> similarity' + (plag.sources[0] ? ' (largest source ' + plag.sources[0].pct + '%: ' + esc_(plag.sources[0].title) + ')' : '') + '</li>' : '') + (ai.level === 'red' ? '<li>ACRI AI Check: ' + ai.signals.filter(x => x.level === 'red').map(x => esc_(x.text)).join('<br>') + '</li>' : '') + '</ul><p>These are signals, not decisions. ' + btn_(link_(s.id), 'Open the manuscript', j.accent) + '</p>')); } catch (e) { } }
    return f.integrity;
  } catch (e) {
    const cur = find_('Submissions', 'id', s.id), f = Object.assign({}, cur.flags || {});
    f.integrity = Object.assign({}, f.integrity || {}, { status: 'error', error: String(e.message || e).slice(0, 300), ranAt: now_() });
    update_('Submissions', 'id', s.id, { flags: f });
    log_(s.id, 'system', 'integrity_error', String(e.message || e).slice(0, 300));
    return f.integrity;
  }
}

// ------------------------------------------------------------ checking what came before ACRI Integrity
const IC_ACTIVE = ['submitted', 'returned', 'with_editor', 'under_review', 'reviews_complete', 'revision', 'accepted', 'production', 'proof', 'proof_approved'];
/** Office: queue the checks for manuscripts that have no report for their current version.
 *  scope 'active' = every manuscript still in progress (technical check onwards); 'published' = AES articles already
 *  published (reports saved for the record, no emails). Old issues not in AES get archive reports (icArchiveTick_). */
function integrity_bulk(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const scope = p.scope === 'published' ? 'published' : 'active', t = now_();
  const list = where_('Submissions', s => (scope === 'published' ? s.status === 'published' : IC_ACTIVE.indexOf(s.status) >= 0) && s.version && !((s.flags || {}).integrity && (s.flags.integrity.status === 'done' && String(s.flags.integrity.version) === String(s.version) || /queued|running/.test(s.flags.integrity.status))));
  list.forEach(s => { const f = Object.assign({}, s.flags || {}); f.integrity = Object.assign({}, f.integrity || {}, { status: 'queued', queuedAt: t, version: s.version, bulk: true, quiet: scope === 'published' }); update_('Submissions', 'id', s.id, { flags: f }); });
  let archive = 0;
  if (scope === 'published') { PropertiesService.getScriptProperties().setProperty('INTEGRITY_ARCHIVE_ON', 'true'); archive = icArchivePending_().length; }
  try { insert_('Activity', { ts: t, subId: '', userId: u.id, action: 'integrity_bulk', detail: nameOf_(u) + ' started ACRI Integrity checks for ' + list.length + (scope === 'published' ? ' published AES article(s) and ' + archive + ' older published article(s)' : ' manuscript(s) in progress'), author: '' }); } catch (e) { }
  const total = list.length + archive, hours = Math.ceil(total / 24 * 10) / 10;
  return { ok: true, queued: list.length, archive: archive, message: total ? total + ' paper(s) queued. AES checks about 4 every 10 minutes, so this takes about ' + (hours < 1 ? Math.max(10, Math.round(hours * 60)) + ' minutes' : hours + ' hours') + '.' + (scope === 'active' ? ' Editors are emailed only about manuscripts flagged for a look.' : ' Reports are saved for the record; nobody is emailed.') : 'Every paper already has its reports.' };
}
function icArchive_() {
  const it = icFolder_().getFilesByName('archive.json');
  if (!it.hasNext()) return { file: null, list: [] };
  const f = it.next(); let l = []; try { l = JSON.parse(f.getBlob().getDataAsString('UTF-8')) || []; } catch (e) { l = []; }
  return { file: f, list: l };
}
function icArchiveSave_(a) { const s = JSON.stringify(a.list); if (a.file) a.file.setContent(s); else a.file = icFolder_().createFile('archive.json', s, 'application/json'); }
/** Published articles in the index (old issues) that are not in AES and have no archive report yet. */
function icArchivePending_() {
  const ix = icIndex_(), done = {}; icArchive_().list.forEach(x => done[x.key] = 1);
  return Object.keys(ix.docs).filter(k => ix.docs[k].kind === 'article' && !done[k] && !find_('Submissions', 'id', ix.docs[k].subId || k)).map(k => Object.assign({ key: k }, ix.docs[k]));
}
/** Archive reports for old issues: same reports, saved for the record, comparing only with what came before. */
function icArchiveTick_(start) {
  if (String(prop_('INTEGRITY_ARCHIVE_ON', '')) !== 'true') return;
  const todo = icArchivePending_(); if (!todo.length) return;
  const ix = icIndex_(), folder = subFolder_(icFolder_(), 'Archive reports');
  for (const d of todo.slice(0, 3)) {
    if (Date.now() - start > 200e3) break;
    const a = icArchive_(), rec = { key: d.key, title: d.title, journal: d.journal, published: d.date || '', url: d.url || '', ranAt: now_() };
    try {
      const P = icPrepare_(icLoadText_(d)), s = { id: d.key, title: d.title, version: '', journal: d.journal, submitterId: d.submitterId || '', declarations: {}, submittedAt: d.date };
      const plag = icPlagiarism_(s, P, ix, { before: dateIst_(d.date) || today_() }), ai = icAi_(s, P), j = journalRow_(d.journal) || journalRow_(NETWORK);
      const pr = htmlToPdf_(icPlagHtml_(s, j, P, plag, 'APR-' + d.key + '-A'), 'ACRI Plagiarism Report - ' + d.key + ' (archive).pdf', folder);
      const ar = htmlToPdf_(icAiHtml_(s, j, ai, 'AAC-' + d.key + '-A'), 'ACRI AI Check - ' + d.key + ' (archive).pdf', folder);
      Object.assign(rec, { status: 'done', score: plag.score, sources: plag.sources.slice(0, 5).map(x => ({ title: x.title, pct: x.pct, kind: x.kind, url: x.url || '' })), aiLevel: ai.level, refs: ai.refs.length, refsNotFound: ai.refs.filter(r => /not_found|doi_/.test(r.status)).length, plagFileId: pr.id, aiFileId: ar.id });
    } catch (e) { Object.assign(rec, { status: 'error', error: String(e.message || e).slice(0, 200) }); }
    a.list.push(rec); icArchiveSave_(a);
  }
}
function integrity_archive(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const a = icArchive_().list, aes = where_('Submissions', s => s.status === 'published').map(s => { const it = (s.flags || {}).integrity || {}; return { key: s.id, title: String(s.title || '').replace(/<[^>]+>/g, ''), journal: s.journal, published: s.published || '', status: it.status || 'none', score: it.score, aiLevel: (it.ai || {}).level || '', inAes: true, ranAt: it.ranAt || '', plag: !!it.plagFileId, ai: !!it.aiFileId }; });
  const old = a.map(x => ({ key: x.key, title: x.title, journal: x.journal, published: x.published, status: x.status, score: x.score, aiLevel: x.aiLevel || '', error: x.error || '', inAes: false, ranAt: x.ranAt, plag: !!x.plagFileId, ai: !!x.aiFileId }));
  const pend = icArchivePending_().length, active = where_('Submissions', s => IC_ACTIVE.indexOf(s.status) >= 0), activeDone = active.filter(s => (s.flags || {}).integrity && s.flags.integrity.status === 'done' && String(s.flags.integrity.version) === String(s.version)).length;
  return { ok: true, items: aes.concat(old).sort((x, y) => String(y.published).localeCompare(String(x.published))), pending: pend, queued: where_('Submissions', s => s.flags && s.flags.integrity && s.flags.integrity.status === 'queued').length, active: active.length, activeDone: activeDone, archiveOn: String(prop_('INTEGRITY_ARCHIVE_ON', '')) === 'true' };
}
function integrity_archiveFile(p, u) {
  need_(isOffice_(u) || (u.roles && u.roles.admin), 'Not allowed.');
  const r = icArchive_().list.find(x => x.key === p.key); need_(r, 'No archive report for ' + p.key + '.');
  const fid = p.kind === 'ai' ? r.aiFileId : r.plagFileId; need_(fid, 'Not ready.');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) };
}

// ------------------------------------------------------------ API
function icCanSee_(u, s) { return isOffice_(u) || isEic_(u, s.journal) || isSenior_(u, s.journal) || s.editorId === u.id; }
function integrity_run(p, u) {
  const s = sub_(p.id); need_(icCanSee_(u, s), 'Not allowed.');
  return { ok: true, integrity: icRun_(s, u.id) };
}
function integrity_file(p, u) {
  const s = sub_(p.id), it = (s.flags || {}).integrity || {};
  const shared = (it.shared || []).indexOf(p.kind) >= 0 && (s.submitterId === u.id || (s.authors || []).some(a => normEmail_(a.email) === normEmail_(u.email)));
  need_(icCanSee_(u, s) || shared, 'Not allowed.');
  const fid = p.kind === 'ai' ? it.aiFileId : it.plagFileId; need_(fid, 'The report is not ready yet.');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) };
}
/** Share a report with the authors (dashboard + email). */
/** Which reports editors may share with authors (Settings → ACRI Integrity): both, plag, ai or none. */
function icShareAllowed_() { const v = String(prop_('INTEGRITY_SHARE', 'both')); return v === 'none' ? [] : v === 'plag' ? ['plag'] : v === 'ai' ? ['ai'] : ['plag', 'ai']; }
function integrity_share(p, u) {
  const s = sub_(p.id); need_(isOffice_(u) || isEic_(u, s.journal) || s.editorId === u.id, 'Not allowed.');
  const it = (s.flags || {}).integrity || {}; need_(it.status === 'done', 'Run the checks first.');
  const allowed = icShareAllowed_(); need_(allowed.length, 'Sharing integrity reports with authors is switched off in Settings.');
  const kinds = [].concat(p.kinds || ['plag']).filter(k => k === 'plag' || k === 'ai'); need_(kinds.length, 'Choose a report.');
  need_(kinds.every(k => allowed.indexOf(k) >= 0), 'Only the ' + allowed.map(k => k === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report').join(' and ') + ' may be shared with authors (Settings).');
  const f = Object.assign({}, s.flags || {}); f.integrity = Object.assign({}, it, { shared: Array.from(new Set((it.shared || []).concat(kinds))), sharedAt: now_() });
  update_('Submissions', 'id', s.id, { flags: f });
  const j = journalRow_(s.journal), atts = kinds.map(k => { const b = DriveApp.getFileById(k === 'ai' ? it.aiFileId : it.plagFileId).getBlob(); return { name: b.getName(), b64: Utilities.base64Encode(b.getBytes()) }; });
  sendMail_(authorEmails_(s), '[' + j.code + '] ' + (kinds.length > 1 ? 'Integrity reports' : kinds[0] === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report') + ' for ' + s.id, emailShell_(j.accent, j.name, '<p>Dear author,</p><p>The editor has shared the ' + kinds.map(k => k === 'ai' ? '<b>ACRI AI Check</b>' : '<b>ACRI Plagiarism Report</b>').join(' and ') + ' for your manuscript <b>' + esc_(s.id) + '</b>' + (p.note ? ', with this note:</p><blockquote style="border-left:3px solid #C9CED5;margin:0 0 12px;padding:4px 12px;color:#3A4350">' + esc_(p.note) + '</blockquote>' : '.</p>') + '<p>The report' + (kinds.length > 1 ? 's are' : ' is') + ' attached and in your dashboard. <a href="' + siteUrl_() + '/tools/integrity/">How these checks work</a>.</p>'), { from: j.noReplyEmail, fromName: j.code + ' Editorial Office', replyTo: j.officeEmail, attachments: atts });
  log_(s.id, u.id, 'integrity_shared', 'Shared with the authors: ' + kinds.map(k => k === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report').join(', ') + (p.note ? ' · ' + p.note : ''), true);
  return { ok: true, message: 'Shared with the authors.' };
}
/** Admin: add ACRI's published articles (back issues included) to the index now, instead of waiting for the automatic job. */
function integrity_backfill(p, u) {
  need_(isAdmin_(u), 'Admins only.');
  return icBackfillArticles_(240e3);
}
/** Automatic (productionTick): keep the ACRI index complete without anyone pressing a button.
 *  1. Every published ACRI article, back issues included (from the website's source in GitHub), once a day.
 *  2. Every manuscript version already in AES that is not yet in the index (older manuscripts, from before these
 *     checks existed), a few per run, added to the index only: no report, no email. */
function integrityIndexTick() {
  const start = Date.now();
  if (String(prop_('INTEGRITY_ARTICLES_DAY', '')) !== today_()) {
    const r = icBackfillArticles_(90e3);
    if (!r.more) PropertiesService.getScriptProperties().setProperty('INTEGRITY_ARTICLES_DAY', today_());
  }
  if (Date.now() - start > 120e3) return;
  const ix = icIndex_(); let n = 0;
  const todo = where_('Submissions', s => s.status !== 'draft' && s.version && !ix.docs[s.id + '#v' + s.version] && !((s.flags || {}).integrity && /queued|running/.test(s.flags.integrity.status)) && !((s.flags || {}).integrityIndexError));
  for (const s of todo) {
    if (n >= 3 || Date.now() - start > 150e3) break;
    try {
      const fr = icManuscript_(s); if (!fr) continue;
      const raw = icText_(fr); if (icWordsOf_(raw).length < 200) throw new Error('fewer than 200 words could be read');
      icAdd_(ix, s.id + '#v' + s.version, { kind: 'submission', subId: s.id, version: s.version, title: s.title, journal: s.journal, submitterId: s.submitterId, date: s.submittedAt || s.created, url: '', backfilled: true }, raw);
      n++;
    } catch (e) { const f = Object.assign({}, s.flags || {}); f.integrityIndexError = String(e.message || e).slice(0, 200); update_('Submissions', 'id', s.id, { flags: f }); }
  }
  if (n) icIndexSave_(ix);
}
function icBackfillArticles_(budget) {
  const ix = icIndex_(), done = [], start = Date.now(), skipped = [];
  const journals = all_('Journals').map(j => j.slug).filter(Boolean);
  for (const js of journals) {
    const dirs = gh_('get', '/contents/content/articles/' + js + '?ref=' + prop_('GITHUB_BRANCH', 'main')) || [];
    for (const d of (Array.isArray(dirs) ? dirs : [])) {
      if (Date.now() - start > budget) { if (done.length) icIndexSave_(ix); return { ok: true, added: done.length, more: true, message: done.length + ' articles added. Press again for the rest (AES also continues on its own).' }; }
      if (d.type !== 'dir' || ix.docs[d.name]) continue;
      try {
        const body = ghRead_('content/articles/' + js + '/' + d.name + '/body.html'), a = JSON.parse(ghRead_('content/articles/' + js + '/' + d.name + '/article.json') || '{}');
        if (!body) { skipped.push(d.name); continue; }
        const absTxt = typeof a.abstract === 'object' ? Object.values(a.abstract || {}).join(' ') : String(a.abstract || '');
        const sub = find_('Submissions', 'id', d.name);
        icAdd_(ix, d.name, { kind: 'article', subId: d.name, title: String(a.title || '').replace(/<[^>]+>/g, ''), journal: js, submitterId: sub ? sub.submitterId : '', date: a.published || '', url: siteUrl_() + '/journals/' + js + '/fullarticle/' + d.name.toLowerCase() + '/' }, icHtmlText_(String(a.title || '') + '\n' + absTxt + '\n' + body));
        done.push(d.name);
      } catch (e) { skipped.push(d.name); }
    }
  }
  icIndexSave_(ix);
  return { ok: true, added: done.length, skipped: skipped, more: false, total: Object.keys(ix.docs).length, message: done.length + ' articles added to the index (' + Object.keys(ix.docs).length + ' documents in all).' };
}
/** The ACRI index, listed (office): every document in it, newest first. Entries cannot be removed. */
function integrity_index(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const ix = icIndex_(), q = String(p.q || '').toLowerCase().trim(), kind = p.kind || '';
  let list = Object.keys(ix.docs).map(k => Object.assign({ key: k }, ix.docs[k]));
  if (kind) list = list.filter(d => d.kind === kind);
  if (q) list = list.filter(d => (d.key + ' ' + (d.title || '') + ' ' + (d.journal || '')).toLowerCase().indexOf(q) >= 0);
  list.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const page = Math.max(0, Number(p.page) || 0), per = 50;
  return { ok: true, total: list.length, page: page, pages: Math.ceil(list.length / per), items: list.slice(page * per, page * per + per).map(d => ({ key: d.key, kind: d.kind, title: String(d.title || '').replace(/<[^>]+>/g, ''), journal: d.journal || '', version: d.version || '', words: d.words, date: d.date || '', added: d.at, url: d.url || '', backfilled: !!d.backfilled })) };
}
function integrity_status(p, u) {
  need_(isOffice_(u), 'Not allowed.');
  const ix = icIndex_(), k = Object.values(ix.docs);
  return { ok: true, documents: k.length, articles: k.filter(d => d.kind === 'article').length, submissions: k.filter(d => d.kind === 'submission').length, queued: where_('Submissions', s => s.flags && s.flags.integrity && s.flags.integrity.status === 'queued').length, core: !!prop_('CORE_API_KEY', ''), auto: String(prop_('INTEGRITY_AUTO', 'true')) === 'true' };
}
/** The view for the manuscript page (editors) and for authors (only what was shared). */
function icView_(s, role) {
  const it = (s.flags || {}).integrity; if (!it) return null;
  if (['admin', 'office', 'eic', 'editor', 'senior'].indexOf(role) >= 0) return Object.assign({}, it, { shareAllowed: icShareAllowed_() });
  const sh = it.shared || []; if (!sh.length) return null;
  return { shared: sh, status: it.status, sharedAt: it.sharedAt, score: sh.indexOf('plag') >= 0 ? it.score : undefined };
}

// ===== 36_CheckReports.gs =====
/** AES 2.6 — The branded documents of ACRI Integrity: ACRI Plagiarism Report, ACRI AI Check and the submission
 *  receipt. And "Check a document": editors and editorial board members can submit any Word, PDF or PowerPoint file
 *  (a draft, a chapter, slides for a talk) and receive a receipt at once and both reports by email when ready.
 *  The HTML here is turned into PDF by Google (tables and plain CSS only).
 */
const ICB = { navy: '#0B2545', plag: '#0F766E', ai: '#6D28D9', rec: '#15803D', ink: '#15191E', mute: '#5E6875', line: '#E2E5E9' };
const IC_SRC_COL = ['#FDE68A', '#BFDBFE', '#FBCFE8', '#BBF7D0', '#DDD6FE', '#FED7AA', '#A5F3FC', '#FECACA', '#E9D5FF', '#D9F99D'];

function icShell_(accent, product, docTitle, body, footer) {
  return '<html><head><meta charset="utf-8"><style>body{font-family:Arial,Helvetica,sans-serif;color:' + ICB.ink + ';font-size:10.5pt;margin:0}' +
    'body{-webkit-print-color-adjust:exact;print-color-adjust:exact}h2{font-family:Georgia,serif;font-size:14pt;margin:18px 0 6px;color:' + ICB.navy + '}table{border-collapse:collapse}td,th{vertical-align:top}.m{color:' + ICB.mute + '}.chip{display:inline-block;padding:1px 7px;border-radius:9px;font-size:8.5pt;font-weight:bold}</style></head><body>' +
    '<table width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:' + ICB.navy + ';padding:16px 22px;color:#fff">' +
    '<table width="100%"><tr><td style="color:#fff"><span style="font-family:Georgia,serif;font-size:17pt;font-weight:bold">ACRI</span><span style="color:#6FCF97;font-size:15pt"> | </span><span style="font-size:9pt;letter-spacing:3px">INTEGRITY</span><br>' +
    '<span style="font-family:Georgia,serif;font-size:20pt;font-weight:bold">' + esc_(product) + '</span></td>' +
    '<td align="right" style="color:#C9D3E0;font-size:9pt;line-height:1.5">' + docTitle + '</td></tr></table></td></tr>' +
    '<tr><td style="height:5px;background:' + accent + '"></td></tr></table>' +
    '<div style="padding:6px 22px 0">' + body + '</div>' +
    '<div style="margin:22px 22px 0;padding-top:8px;border-top:1px solid ' + ICB.line + ';font-size:8pt;color:' + ICB.mute + '">' + footer + '</div></body></html>';
}
function icBox_(rows) { return '<table width="100%" cellpadding="5" style="margin:12px 0;border:1px solid ' + ICB.line + ';background:#F7F9FB">' + rows.filter(r => r[1] !== '' && r[1] !== undefined && r[1] !== null).map(r => '<tr><td width="130" class="m" style="font-size:9pt">' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') + '</table>'; }
function icKindLabel_(k) { return { article: 'ACRI Journals article', submission: 'Manuscript submitted to AES', openalex: 'OpenAlex (title and abstract)', core: 'CORE (open-access full text)', check: 'Document checked in AES' }[k] || k; }
function icScoreCol_(v) { return v >= 25 ? '#B42318' : v >= 15 ? '#B7791F' : v >= 8 ? '#CA8A04' : '#15803D'; }

/** ACRI Plagiarism Report. */
function icPlagHtml_(s, j, P, plag, rid) {
  const W = P.words, bySrc = { article: 0, submission: 0, open: 0 };
  plag.sources.forEach(x => { if (x.kind === 'article') bySrc.article += x.pct; else if (x.kind === 'submission' || x.kind === 'check') bySrc.submission += x.pct; else bySrc.open += x.pct; });
  const r1 = (v) => Math.round(v * 10) / 10, col = icScoreCol_(plag.score);
  let body = icBox_([['Document', '<b>' + esc_(String(s.title || '').replace(/<[^>]+>/g, '')) + '</b>'], [s.version ? 'Manuscript' : 'Check', esc_(s.id) + (s.version ? ' · version ' + s.version : '')], ['Journal', j && !j.network ? esc_(j.name) : ''], ['Words checked', plag.denom.toLocaleString('en-IN') + (plag.quotedWords ? ' (plus ' + plag.quotedWords.toLocaleString('en-IN') + ' in quotation marks, not counted)' : '')], ['Checked on', aesT_(now_())]]);
  body += '<table width="100%" cellpadding="0" style="margin:6px 0 4px"><tr>' +
    '<td width="190" style="border:2px solid ' + col + ';padding:14px;text-align:center"><div style="font-size:30pt;font-weight:bold;color:' + col + '">' + plag.score + '%</div><div class="m" style="font-size:9pt">SIMILARITY INDEX</div></td><td width="16"></td>' +
    '<td><table width="100%" cellpadding="6" style="border:1px solid ' + ICB.line + '">' +
    '<tr><td>ACRI Journals articles</td><td align="right"><b>' + r1(bySrc.article) + '%</b></td></tr>' +
    '<tr><td>Manuscripts submitted to AES</td><td align="right"><b>' + r1(bySrc.submission) + '%</b></td></tr>' +
    '<tr><td>Open scholarly sources (OpenAlex' + (plag.core ? ', CORE' : '') + ')</td><td align="right"><b>' + r1(bySrc.open) + '%</b></td></tr>' +
    '<tr><td class="m" colspan="2" style="font-size:8.5pt">Each matched word counts once, for the source that matches most. References, quotations and matches of fewer than ' + IC.MIN_RUN + ' words are left out.</td></tr></table></td></tr></table>';
  body += '<h2>Sources</h2>' + (plag.sources.length ? '<table width="100%" cellpadding="6" style="border:1px solid ' + ICB.line + '">' + '<tr style="background:#F1F3F5"><th align="left" width="22">#</th><th align="left">Source</th><th align="left" width="150">Where</th><th align="right" width="55">Share</th></tr>' +
    plag.sources.slice(0, 20).map((x, i) => '<tr style="border-top:1px solid ' + ICB.line + '"><td><span style="background:' + IC_SRC_COL[i % 10] + ';padding:1px 6px;font-weight:bold">' + (i + 1) + '</span></td><td><b>' + esc_(x.title) + '</b>' + (x.year ? ' (' + esc_(String(x.year)) + ')' : '') + (x.sameAuthor ? ' <span class="chip" style="background:#E0E7FF;color:#3730A3">same submitting author</span>' : '') + (x.url ? '<br><a href="' + esc_(x.url) + '" style="color:' + ICB.plag + ';font-size:9pt">' + esc_(String(x.url).slice(0, 90)) + '</a>' : (x.key ? '<br><span class="m" style="font-size:9pt">' + esc_(x.key) + ' (confidential, editors only)</span>' : '')) + '</td><td class="m" style="font-size:9pt">' + icKindLabel_(x.kind) + '</td><td align="right"><b>' + x.pct + '%</b></td></tr>').join('') + '</table>' : '<p>No matching text was found in the sources searched.</p>');
  // Matched passages
  const owner = plag.owner, passages = [];
  plag.sources.slice(0, 10).forEach((x, si) => { let n = 0; (x.m.runs || []).forEach(r => { if (n >= 3) return; let a = r[0], b = r[1]; while (a < b && owner[a] !== si) a++; while (b > a && owner[b - 1] !== si) b--; if (b - a < IC.MIN_RUN) return; n++; passages.push({ si: si, a: a, b: b }); }); });
  if (passages.length) {
    body += '<h2>Matched passages</h2><p class="m" style="font-size:9pt;margin-top:0">Text from this document that matches a source, highlighted in the source\'s colour. Up to three passages per source.</p>';
    passages.forEach(p => { const st = W[p.a].s, en = W[p.b - 1].e, ctxA = Math.max(0, st - 80), ctxB = Math.min(P.body.length, en + 80); let mid = P.body.slice(st, en); if (mid.length > 700) mid = mid.slice(0, 700) + ' …';
      body += '<table width="100%" cellpadding="8" style="margin:6px 0;border-left:4px solid ' + IC_SRC_COL[p.si % 10].replace('#', '#') + ';background:#FAFAFA"><tr><td style="font-size:9.5pt;line-height:1.55"><span class="m">' + (ctxA > 0 ? '… ' : '') + esc_(P.body.slice(ctxA, st)) + '</span><span style="background:' + IC_SRC_COL[p.si % 10] + '">' + esc_(mid) + '</span><span class="m">' + esc_(P.body.slice(en, ctxB)) + ' …</span><br><span style="font-size:8.5pt;font-weight:bold">Source ' + (p.si + 1) + ': ' + esc_(plag.sources[p.si].title).slice(0, 120) + ' · ' + (p.b - p.a) + ' words</span></td></tr></table>'; });
  }
  body += '<h2>What was searched</h2>' + (plag.before ? '<p style="font-size:9.5pt;background:#F1F5F9;padding:8px 10px"><b>Checked after the fact.</b> This document was checked after it was submitted or published, so only sources that existed before ' + fmtD_(plag.before) + ' are counted. Later papers that may have copied from it are not listed as its sources.</p>' : '') + '<table width="100%" cellpadding="5" style="font-size:9.5pt">' +
    '<tr><td width="18">•</td><td>All articles published by ACRI Journals, and every manuscript submitted to AES (' + plag.indexSize.toLocaleString('en-IN') + ' documents), compared word for word. Earlier versions of this manuscript are not counted.</td></tr>' +
    '<tr><td>•</td><td>OpenAlex, the open catalogue of more than 250 million scholarly works: titles and abstracts of works found by searching ' + plag.openProbes + ' of this document\'s most distinctive sentences.' + (plag.openErr ? ' <b>OpenAlex could not be reached this time</b> (' + esc_(plag.openErr.slice(0, 80)) + ').' : '') + '</td></tr>' +
    (plag.core ? '<tr><td>•</td><td>CORE, the aggregator of open-access full texts, searched with the same sentences.</td></tr>' : '') +
    '<tr><td>•</td><td><b>Not covered:</b> subscription-only content, most books, websites and content not indexed by these sources. A low score is not proof of originality, and a high score is not proof of plagiarism: matches can be properly cited, quoted, or the authors\' own earlier work.</td></tr></table>';
  body += '<h2>How editors use this report</h2><p style="font-size:9.5pt">There is no "acceptable" percentage. The editor reads the matched passages and decides, under the ACRI Journals <a href="' + siteUrl_() + '/policies/plagiarism/">plagiarism policy</a>, whether anything needs the authors\' attention. AES only flags documents for a closer look (at ' + prop_('INTEGRITY_FLAG_TOTAL', '20') + '% overall or ' + prop_('INTEGRITY_FLAG_SOURCE', '10') + '% from one source).</p>';
  return icShell_(ICB.plag, 'ACRI Plagiarism Report', 'Report ' + esc_(rid) + '<br>' + aesT_(now_()), body, 'ACRI Plagiarism Report · engine ' + IC.VERSION + ' · ' + esc_(rid) + ' · Confidential: prepared for the editorial assessment of this document. · How it works: ' + siteUrl_().replace(/^https?:\/\//, '') + '/tools/integrity/');
}

/** ACRI AI Check. */
function icAiHtml_(s, j, ai, aid) {
  const C = { red: ['#FEE2E2', '#991B1B', 'Look at this'], amber: ['#FEF3C7', '#92400E', 'Worth a look'], info: ['#E0F2FE', '#075985', 'For context'] };
  const st = { found: ['Found', '#15803D'], not_found: ['Not found', '#B42318'], doi_missing: ['DOI does not exist', '#B42318'], doi_mismatch: ['DOI is a different work', '#B7791F'], web: ['Web source (not checked)', ICB.mute] };
  const reds = ai.signals.filter(x => x.level === 'red').length, ambers = ai.signals.filter(x => x.level === 'amber').length;
  let body = icBox_([['Document', '<b>' + esc_(String(s.title || '').replace(/<[^>]+>/g, '')) + '</b>'], [s.version ? 'Manuscript' : 'Check', esc_(s.id) + (s.version ? ' · version ' + s.version : '')], ['Journal', j && !j.network ? esc_(j.name) : ''], ['Checked on', aesT_(now_())]]);
  body += '<table width="100%" cellpadding="12" style="margin:4px 0;border:2px solid ' + (reds ? '#B42318' : ambers ? '#B7791F' : '#15803D') + '"><tr><td><div style="font-size:15pt;font-weight:bold;color:' + (reds ? '#B42318' : ambers ? '#B7791F' : '#15803D') + '">' + (reds ? reds + ' signal' + (reds > 1 ? 's' : '') + ' to look at' : ambers ? 'Something worth a look' : 'No signals of AI misuse found') + '</div>' +
    '<div class="m" style="font-size:9pt;margin-top:4px">ACRI AI Check gives signals for the editor, not a verdict. It does not give an "AI score": tools that claim to tell AI writing from human writing are unreliable, and they flag non-native English writers far more often than others.</div></td></tr></table>';
  body += '<h2>Signals</h2>' + (ai.signals.length ? ai.signals.map(x => '<table width="100%" cellpadding="7" style="margin:5px 0;background:' + C[x.level][0] + '"><tr><td width="95"><span class="chip" style="background:#fff;color:' + C[x.level][1] + '">' + C[x.level][2] + '</span></td><td style="font-size:9.5pt;color:' + C[x.level][1] + '">' + esc_(x.text) + '</td></tr></table>').join('') : '<p>None.</p>');
  if (ai.refs.length) {
    const nf = ai.refs.filter(r => r.status !== 'found' && r.status !== 'web').length;
    body += '<h2>References checked</h2><p class="m" style="font-size:9pt;margin-top:0">' + ai.refs.length + ' references checked against Crossref and OpenAlex · ' + (ai.refs.length - nf) + ' found or web sources · ' + nf + ' to check by hand.</p><table width="100%" cellpadding="5" style="font-size:8.5pt;border:1px solid ' + ICB.line + '">' +
      ai.refs.map((r, i) => '<tr style="border-top:1px solid ' + ICB.line + '"><td width="20" class="m">' + (i + 1) + '</td><td>' + esc_(r.ref.slice(0, 260)) + (r.found && r.status !== 'found' ? '<br><span class="m">Found instead: ' + esc_(String(r.found).slice(0, 140)) + '</span>' : '') + '</td><td width="120" style="color:' + st[r.status][1] + ';font-weight:bold">' + st[r.status][0] + '</td></tr>').join('') + '</table>';
  }
  const y = ai.style;
  body += '<h2>Writing style (context only)</h2><table width="100%" cellpadding="5" style="font-size:9.5pt;border:1px solid ' + ICB.line + '">' +
    '<tr><td>Sentences</td><td align="right">' + y.sentences + '</td><td class="m">Average ' + y.meanLen + ' words</td></tr>' +
    '<tr><td>Variation in sentence length</td><td align="right">' + y.variation + '</td><td class="m">Human writing usually varies more (often above 0.5)</td></tr>' +
    '<tr><td>Word variety</td><td align="right">' + y.diversity + '</td><td class="m">Different words per 100</td></tr>' +
    '<tr><td>Words AI tools favour, per 1,000</td><td align="right">' + y.favouredPer1000 + '</td><td class="m">' + esc_(y.favoured.join(', ') || 'none') + '</td></tr></table>' +
    '<p class="m" style="font-size:8.5pt">These measures describe the writing; they cannot show who or what wrote it. Careful editing, translation and non-native English produce the same patterns.</p>';
  body += '<h2>What this check does not do</h2><p style="font-size:9.5pt">It does not decide whether AI was used, and AI use declared under the <a href="' + siteUrl_() + '/policies/ai/">ACRI Journals AI policy</a> is allowed. The editor weighs these signals, may ask the authors, and decides.</p>';
  return icShell_(ICB.ai, 'ACRI AI Check', 'Report ' + esc_(aid) + '<br>' + aesT_(now_()), body, 'ACRI AI Check · engine ' + IC.VERSION + ' · ' + esc_(aid) + ' · Confidential: prepared for the editorial assessment of this document. · How it works: ' + siteUrl_().replace(/^https?:\/\//, '') + '/tools/integrity/');
}

// ------------------------------------------------------------ Check a document (editors and board members)
function icMayRequest_(u) {
  if (isOffice_(u)) return true;
  const r = u.roles || {}; return ['eic', 'senior', 'editor', 'board'].some(k => (r[k] || []).length);
}
function icChecks_() {
  const it = icFolder_().getFilesByName('checks.json');
  if (!it.hasNext()) return { file: null, list: [] };
  const f = it.next(); let l = []; try { l = JSON.parse(f.getBlob().getDataAsString('UTF-8')) || []; } catch (e) { l = []; }
  return { file: f, list: l };
}
function icChecksSave_(c) { const s = JSON.stringify(c.list); if (c.file) c.file.setContent(s); else c.file = icFolder_().createFile('checks.json', s, 'application/json'); }
const IC_TYPES = /\.(docx?|odt|rtf|txt|pdf|pptx?|odp)$/i;
function integrity_submitDoc(p, u) {
  need_(icMayRequest_(u), 'This is for editors and editorial board members.');
  need_(!u._actor, 'Not while acting as someone.');
  const name = String(p.name || '').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 140); need_(IC_TYPES.test(name), 'Upload a Word (.docx, .doc), PDF, PowerPoint (.pptx, .ppt), OpenDocument, RTF or text file.');
  const bytes = Utilities.base64Decode(String(p.data || '')); need_(bytes.length > 100, 'The file is empty.'); need_(bytes.length <= 20 * 1024 * 1024, 'Files up to 20 MB.');
  const kinds = [].concat(p.checks || ['plag', 'ai']).filter(k => k === 'plag' || k === 'ai'); need_(kinds.length, 'Choose at least one check.');
  const title = String(p.title || name.replace(/\.\w+$/, '')).trim().slice(0, 300);
  const blob = Utilities.newBlob(bytes, p.mime || 'application/octet-stream', name);
  const text = icTextOf_(blob, name, p.mime), wc = icWordsOf_(text).length;
  need_(wc >= 100, 'Only ' + wc + ' words could be read from this file. If it is a scanned document, upload a clearer copy or a Word file.');
  const sha = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  const c = icChecks_(), n = c.list.filter(x => String(x.submittedAt).slice(0, 4) === today_().slice(0, 4)).length + 1;
  const id = 'ACK-' + today_().replace(/-/g, '') + '-' + String(n).padStart(4, '0');
  const folder = subFolder_(icFolder_(), 'Document checks');
  const src = folder.createFile(blob.setName(id + ' - ' + name)), txt = folder.createFile(id + '.txt', text, 'text/plain');
  const rec = { id: id, by: u.id, email: u.email, name: nameOf_(u), title: title, file: name, size: bytes.length, sha256: sha, words: wc, checks: kinds, purpose: String(p.purpose || '').slice(0, 300), index: p.addToIndex === true, srcId: src.getId(), txtId: txt.getId(), submittedAt: now_(), status: 'queued' };
  const rc = htmlToPdf_(icReceiptHtml_(rec), 'ACRI Integrity Receipt - ' + id + '.pdf', folder);
  rec.receiptId = rc.id;
  c.list.push(rec); icChecksSave_(c);
  sendMail_(u.email, 'Your ACRI Integrity receipt: ' + id, emailShell_(ICB.navy, 'ACRI Integrity', '<p>Dear ' + esc_(u.given || nameOf_(u)) + ',</p><p>We have received your document for checking. Your receipt is attached.</p>' + icMailBox_(rec) + '<p>Your ' + kinds.map(k => k === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report').join(' and ') + ' will be emailed to you when ready, usually within 20 minutes. You can also find ' + (kinds.length > 1 ? 'them' : 'it') + ' in AES under Integrity.</p>'), { fromName: 'ACRI Integrity', attachments: [{ name: rc.name, b64: rc.b64 }] });
  try { insert_('Activity', { ts: now_(), subId: '', userId: u.id, action: 'integrity_doc', detail: 'Document check ' + id + ': ' + title + ' (' + name + ')', author: '' }); } catch (e) { }
  return { ok: true, id: id, words: wc, receipt: { name: rc.name, mime: 'application/pdf', data: rc.b64 }, message: 'Received. Receipt ' + id + ' is in your email; the reports follow when ready.' };
}
function icMailBox_(r) { return '<table cellpadding="6" style="border:1px solid #E2E5E9;background:#F7F9FB;font-size:14px;margin:10px 0"><tr><td style="color:#5E6875">Receipt</td><td><b>' + esc_(r.id) + '</b></td></tr><tr><td style="color:#5E6875">Document</td><td>' + esc_(r.title) + '</td></tr><tr><td style="color:#5E6875">File</td><td>' + esc_(r.file) + '</td></tr><tr><td style="color:#5E6875">Submitted</td><td>' + aesT_(r.submittedAt) + '</td></tr></table>'; }
function icReceiptHtml_(r) {
  const body = '<p style="font-size:11pt;margin:14px 0 6px">This receipt confirms that the document below was received by ACRI Integrity for checking.</p>' +
    icBox_([['Receipt ID', '<b style="font-size:13pt">' + esc_(r.id) + '</b>'], ['Submitted by', esc_(r.name) + ' &lt;' + esc_(r.email) + '&gt;'], ['Submitted on', aesT_(r.submittedAt)], ['Document title', '<b>' + esc_(r.title) + '</b>'], ['File name', esc_(r.file)], ['File size', (r.size / 1024 < 1024 ? Math.round(r.size / 1024) + ' KB' : (Math.round(r.size / 1048576 * 10) / 10) + ' MB')], ['Words read', r.words.toLocaleString('en-IN')], ['Checks requested', r.checks.map(k => k === 'ai' ? 'ACRI AI Check' : 'ACRI Plagiarism Report').join(' · ')], ['Purpose', esc_(r.purpose)], ['Kept in the ACRI index', r.index ? '<b>Yes, permanently.</b> Later documents are compared with this one. Once added, a document cannot be removed from the ACRI index.' : 'No: used only for this check']]) +
    '<table width="100%" cellpadding="8" style="margin:8px 0;border:1px dashed #9AA3AE"><tr><td><div class="m" style="font-size:8.5pt;letter-spacing:1px">FILE FINGERPRINT (SHA-256)</div><div style="font-family:Courier New,monospace;font-size:9pt;word-break:break-all">' + r.sha256 + '</div><div class="m" style="font-size:8.5pt;margin-top:4px">Any change to the file, however small, gives a different fingerprint. It shows exactly which file was checked.</div></td></tr></table>' +
    '<h2>What happens next</h2><p style="font-size:10pt">The reports are emailed to you when ready, usually within 20 minutes, and are in AES under <b>Integrity</b>. The uploaded file is deleted 30 days after the check; the reports and this receipt are kept.</p>';
  return icShell_(ICB.rec, 'Submission receipt', 'Receipt ' + esc_(r.id) + '<br>' + aesT_(r.submittedAt), body, 'ACRI Integrity · Submission receipt ' + esc_(r.id) + ' · ACRI Plagiarism Report and ACRI AI Check are ACRI\'s own services for its editors and editorial boards. · ' + siteUrl_().replace(/^https?:\/\//, '') + '/tools/integrity/');
}
/** Run one queued document check (integrityTick). */
function icDocTick_() {
  const c = icChecks_(), rec = c.list.filter(x => x.status === 'queued').sort((a, b) => String(a.submittedAt).localeCompare(String(b.submittedAt)))[0];
  // housekeeping: delete uploaded files 30 days after their check
  const cut = new Date(Date.now() - 30 * 864e5).toISOString(); let changed = false;
  c.list.forEach(x => { if (x.srcId && x.doneAt && x.doneAt < cut) { try { DriveApp.getFileById(x.srcId).setTrashed(true); } catch (e) { } x.srcId = ''; x.srcDeleted = now_(); changed = true; } });
  if (!rec) { if (changed) icChecksSave_(c); return false; }
  rec.status = 'running'; icChecksSave_(c);
  try {
    const text = DriveApp.getFileById(rec.txtId).getBlob().getDataAsString('UTF-8'), P = icPrepare_(text), ix = icIndex_();
    const s = { id: rec.id, title: rec.title, version: '', journal: NETWORK, submitterId: rec.by, declarations: {} }, j = journalRow_(NETWORK), folder = subFolder_(icFolder_(), 'Document checks');
    const out = [];
    let plag = null, ai = null;
    if (rec.checks.indexOf('plag') >= 0) { plag = icPlagiarism_(s, P, ix); out.push(htmlToPdf_(icPlagHtml_(s, j, P, plag, 'APR-' + rec.id), 'ACRI Plagiarism Report - ' + rec.id + '.pdf', folder)); rec.score = plag.score; rec.plagFileId = out[out.length - 1].id; }
    if (rec.checks.indexOf('ai') >= 0) { ai = icAi_(s, P); out.push(htmlToPdf_(icAiHtml_(s, j, ai, 'AAC-' + rec.id), 'ACRI AI Check - ' + rec.id + '.pdf', folder)); rec.aiLevel = ai.level; rec.aiFileId = out[out.length - 1].id; }
    if (rec.index) { icAdd_(ix, rec.id, { kind: 'check', subId: rec.id, title: rec.title, journal: '', submitterId: rec.by, date: rec.submittedAt, url: '' }, text); icIndexSave_(ix); }
    const cur = icChecks_(), r2 = cur.list.find(x => x.id === rec.id); Object.assign(r2, rec, { status: 'done', doneAt: now_() }); icChecksSave_(cur);
    sendMail_(rec.email, 'Your ACRI Integrity reports: ' + rec.id, emailShell_(ICB.navy, 'ACRI Integrity', '<p>Your reports for <b>' + esc_(rec.title) + '</b> are ready and attached.</p>' + icMailBox_(rec) + '<table cellpadding="6" style="font-size:14px">' + (plag ? '<tr><td>ACRI Plagiarism Report</td><td><b>' + plag.score + '%</b> similarity' + (plag.sources[0] ? ' · largest source ' + plag.sources[0].pct + '%' : '') + '</td></tr>' : '') + (ai ? '<tr><td>ACRI AI Check</td><td><b>' + (ai.level === 'red' ? 'signals to look at' : ai.level === 'amber' ? 'something worth a look' : 'no signals found') + '</b></td></tr>' : '') + '</table><p style="color:#5E6875;font-size:13px">The reports are signals for your judgement, not verdicts. <a href="' + siteUrl_() + '/tools/integrity/">How the checks work</a>.</p>'), { fromName: 'ACRI Integrity', attachments: out.map(o => ({ name: o.name, b64: o.b64 })) });
    return true;
  } catch (e) {
    const cur = icChecks_(), r2 = cur.list.find(x => x.id === rec.id); Object.assign(r2, { status: 'error', error: String(e.message || e).slice(0, 300), doneAt: now_() }); icChecksSave_(cur);
    try { sendMail_(rec.email, 'Your ACRI Integrity check could not be completed: ' + rec.id, emailShell_(ICB.navy, 'ACRI Integrity', '<p>We could not complete the check of <b>' + esc_(rec.title) + '</b> (' + esc_(rec.id) + '): ' + esc_(String(e.message || e).slice(0, 200)) + '</p><p>Please try again in AES, or reply to this email.</p>'), { fromName: 'ACRI Integrity' }); } catch (x) { }
    return true;
  }
}
function integrity_myDocs(p, u) {
  need_(icMayRequest_(u), 'This is for editors and editorial board members.');
  const all = icChecks_().list, mine = isOffice_(u) && p.all ? all : all.filter(x => x.by === u.id);
  return { ok: true, items: mine.slice(-100).reverse().map(x => ({ id: x.id, title: x.title, file: x.file, words: x.words, checks: x.checks, status: x.status, error: x.error || '', submittedAt: x.submittedAt, doneAt: x.doneAt || '', score: x.score, aiLevel: x.aiLevel || '', name: x.by === u.id ? '' : x.name, plag: !!x.plagFileId, ai: !!x.aiFileId })) };
}
function integrity_docFile(p, u) {
  const r = icChecks_().list.find(x => x.id === p.id); need_(r && (r.by === u.id || isOffice_(u)), 'Not allowed.');
  const fid = p.kind === 'receipt' ? r.receiptId : p.kind === 'ai' ? r.aiFileId : r.plagFileId; need_(fid, 'Not ready yet.');
  const b = DriveApp.getFileById(fid).getBlob();
  return { ok: true, name: b.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) };
}

