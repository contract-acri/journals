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
