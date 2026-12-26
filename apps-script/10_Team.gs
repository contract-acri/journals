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
    return { id: a.id, journal: a.journal, role: a.role, roleLabel: roleLabel_(a), title: a.title, start: String(a.start).slice(0, 10), end: String(a.end).slice(0, 10), status: a.status, resignation: resignView_(a), signedAt: a.signedAt, signedName: a.signedName, showOnSite: String(a.showOnSite) !== 'false', order: a.order,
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
  const exp = a.expires ? Utilities.formatDate(new Date(a.expires), 'Asia/Kolkata', 'd MMMM yyyy, h:mm a') + ' IST' : '';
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
  const pdf = pdfFromHtml_(agreementHtml_(a, x, j) + `<div style="margin-top:26px;border-top:1px solid #ccc;padding-top:12px"><p><b>Signed electronically by:</b> ${esc_(typed)} &lt;${esc_(x.email)}&gt;<br><b>Date and time:</b> ${Utilities.formatDate(new Date(signedAt), 'Asia/Kolkata', 'd MMMM yyyy, HH:mm')} IST<br><b>Agreement version:</b> ${AGREEMENT_VERSION} · <b>Reference:</b> ${a.id}<br><b>Client:</b> ${esc_(meta.ua)}</p></div>`, 'Editorial Agreement - ' + x.family + ' - ' + j.code + ' - ' + a.id + '.pdf');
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
