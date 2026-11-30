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
