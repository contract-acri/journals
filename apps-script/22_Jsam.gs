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
