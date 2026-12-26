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
