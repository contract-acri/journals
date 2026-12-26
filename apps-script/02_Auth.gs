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
