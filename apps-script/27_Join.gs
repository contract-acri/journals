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
