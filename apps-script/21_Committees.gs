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
