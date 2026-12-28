// Policies added in version 1.2 (November 2026). Merged into the list in policies.mjs.
export function extraPolicies(site) {
  const E = site.email, P = site.privacyEmail || E, G = site.grievanceEmail || E;
  const ED = site.editorsEmail || `editor@${site.mailDomain}`, EC = site.ethicsEmail || `ethics@${site.mailDomain}`, JS = site.jsamEmail || `jsam@${site.mailDomain}`;
  const GO = site.grievanceOfficer || 'Grievance Officer, ACRI Journals';
  return [

// ================================================================== Research integrity
{ slug: 'insider-submissions', group: 'Research integrity', title: 'Submissions by Editors, Staff and the Publisher\'s Leadership', summary: 'How we handle manuscripts written by people who work for the journal or the publisher.', html: `
<p>People who run a journal or its publisher may also be researchers. Their manuscripts are welcome, but they must be handled so that nobody could think they received special treatment. This policy applies to manuscripts in which any author is an editor, board member or Editorial Fellow of the journal, a member of the editorial office, the Controller of Journals, the Strategist, a member of the management team, the President of ACRI, a JSAM or Ethics Committee member, or an employee of the publishing institution of a hosted journal ("insiders").</p>
<h2>1. Submission</h2><ul><li>Insiders submit through AES like any other author. Manuscripts are never added to a journal or the website outside AES.</li>
<li>The author declares the insider role in the conflict-of-interest statement.</li></ul>
<h2>2. Handling</h2><ul><li>The manuscript is handled by an editor who does not report to the author, and decided by the Editor-in-Chief. If the author is the Editor-in-Chief, a Senior Editor or an editor from another ACRI journal, named by the Controller of Journals, acts as Editor-in-Chief for that manuscript.</li>
<li>The author has no access to the manuscript's review, reviewer identities or editorial discussion in AES.</li>
<li>At least <b>two</b> independent external reviewers are required, for every article type that is normally peer reviewed. The reviewers must not report to, work with, or have been appointed by the author.</li>
<li>No step may be shortened. In particular, the manuscript cannot be accepted on the day it is received.</li></ul>
<h2>3. On publication</h2><p>The article states the author's role and that the manuscript was handled independently, names the handling arrangement (for example, "handled by a guest Editor-in-Chief"), and shows the real received, revised, accepted and published dates recorded in AES.</p>
<h2>4. Limits</h2><p>Insider articles should be a small share of any issue. If more than one in five research articles in a volume are by insiders, the Editor-in-Chief must explain this to JSAM.</p>
<h2>5. Oversight</h2><p>JSAM may examine the editorial record of any insider article at any time, using the article record in AES. Breaches of this policy are handled under the <a href="/policies/misconduct/">Research Misconduct Policy</a> and the <a href="/policies/jsam/">JSAM Policy</a>.</p>` },

{ slug: 'misconduct', group: 'Research integrity', title: 'Research Misconduct: Investigation and Sanctions', summary: 'How allegations of misconduct are investigated, step by step, and what can follow.', html: `
<p>This policy sets out how ACRI Journals investigates suspected misconduct, following the COPE flowcharts. It applies to authors, reviewers, editors and staff.</p>
<h2>1. What counts as misconduct</h2><ul><li>Fabrication or falsification of data, images or results.</li><li>Plagiarism, including self-plagiarism and duplicate publication.</li><li>Authorship misconduct: ghost, gift or purchased authorship.</li><li>Paper-mill products, and manuscripts generated or altered to deceive.</li><li>Manipulation of peer review: fake reviewer identities, review rings or undisclosed collusion.</li><li>Citation manipulation: coercive citation, citation stacking or citation cartels.</li><li>Undisclosed conflicts of interest, and breaches of research ethics or consent.</li><li>For editors and reviewers: breach of confidentiality, misuse of unpublished material, or decisions influenced by personal interest.</li></ul>
<h2>2. Raising a concern</h2><p>Anyone may raise a concern, by name or anonymously, with <a href="mailto:${E}">${E}</a>, or through the <a href="/policies/whistleblowing/">Whistleblowing Policy</a>. Give the article or manuscript, what you have observed, and any evidence.</p>
<h2>3. Investigation</h2><ol><li><b>Acknowledge</b> the concern within 5 working days.</li><li><b>Assess</b>: the editorial office and the Editor-in-Chief check whether the concern is specific and credible, and gather the record from AES.</li><li><b>Contact the authors</b> (or the person concerned) neutrally, setting out the concern and asking for an explanation and evidence within 30 days.</li><li><b>Decide</b>, if necessary with expert advice. If the explanation is unsatisfactory or there is no reply, we contact the author's institution and ask it to investigate.</li><li><b>Act</b> on the outcome, and tell the person who raised the concern what was decided, as far as confidentiality allows.</li></ol>
<p>If an editor or a member of staff is the subject of the concern, they take no part, and JSAM oversees the investigation. People under investigation are treated fairly and confidentially; an allegation is not a finding.</p>
<h2>4. Possible outcomes</h2><ul><li>No action, or education and advice.</li><li>Rejection of a manuscript under review.</li><li>A correction, expression of concern or retraction under the <a href="/policies/corrections/">corrections policy</a>.</li><li>Notifying the institution, funder or a relevant authority.</li><li>A ban on submitting to, reviewing for or editing any ACRI journal, usually for 1 to 5 years, recorded by the editorial office.</li><li>Ending an editorial appointment.</li></ul>
<h2>5. Appeals</h2><p>Decisions may be appealed within 30 days under the <a href="/policies/appeals/">Appeals and Complaints Policy</a>.</p>` },

{ slug: 'article-types-and-dates', group: 'Research integrity', title: 'Article Types, Dates and the Publication Record', summary: 'Which articles are peer reviewed, and what the dates on every article mean.', html: `
<h2>1. Article types and review</h2><table><thead><tr><th>Type</th><th>Review</th></tr></thead><tbody>
<tr><td>Original Research, Review Article, Case Study, Short Communication</td><td>Double-blind peer review by at least two independent reviewers</td></tr>
<tr><td>Perspective, Commentary</td><td>Editorial review, and peer review where the editor decides</td></tr>
<tr><td>Editorial, Book Review, Correction, Retraction, Erratum</td><td>Editorial review only</td></tr></tbody></table>
<p>Every article page states the review it actually received. An article may not be labelled peer reviewed unless the reviews are recorded in AES.</p>
<h2>2. What the dates mean</h2><ul><li><b>Received:</b> the date the complete manuscript was first submitted in AES.</li><li><b>Revised:</b> the date the last revised version was submitted.</li><li><b>Accepted:</b> the date the Editor-in-Chief accepted it in AES.</li><li><b>Published:</b> the date the version of record was published online.</li></ul>
<p>These dates are taken from AES automatically and are not entered by hand. If a date is wrong, it is corrected under the <a href="/policies/corrections/">corrections policy</a>, with a note.</p>
<h2>3. Articles from before AES</h2><p>Articles published before a journal used AES, or migrated from another platform, must be identified as such in their article information, with the dates from the original record. Their review status may be stated only if it can be documented.</p>
<h2>4. Volume, issue and article number</h2><p>Every article has a unique article number (for example e2026001) and, once assigned, a volume and issue. Online-first articles show "Online first" until they are assigned to an issue.</p>
<h2>5. Version of record</h2><p>The published article is the version of record. Changes after publication are made only by a formal correction or retraction, never silently.</p>` },

{ slug: 'image-integrity', group: 'Research integrity', title: 'Image and Figure Integrity', summary: 'What may and may not be done to images, figures and charts.', html: `
<ul><li>Images must reflect the original data. Adjustments of brightness, contrast or colour are allowed only if applied to the whole image and if they do not hide or create features.</li>
<li>Do not move, remove, add, duplicate or reuse any part of an image, or splice images together without making it clear.</li>
<li>Charts must not mislead: axes must be labelled and scaled honestly, and selective display of data must be explained.</li>
<li>Photographs of identifiable people need their written consent (and a parent's, for under-18s). Faces of children in school research are blurred unless consent to publish them was given.</li>
<li>Images taken from other sources need permission or must be openly licensed, and must be credited.</li>
<li>AI-generated images are not allowed as research data. Illustrative AI images must be labelled as such, following the <a href="/policies/ai/">AI policy</a>.</li>
<li>Editors may ask for the original, unprocessed files. Suspected manipulation is handled under the <a href="/policies/misconduct/">Research Misconduct Policy</a>.</li></ul>` },

{ slug: 'citation-integrity', group: 'Research integrity', title: 'Citation and Metrics Integrity', summary: 'No coercive citation, citation stacking or manipulation of metrics.', html: `
<ul><li><b>Editors and reviewers</b> must not ask authors to cite the journal, other ACRI journals, or their own work, unless the citation is clearly necessary for the science, and they must say why.</li>
<li><b>Authors</b> cite only work they have read and that is relevant. Excessive self-citation, and agreements with others to cite each other's work, are not allowed.</li>
<li><b>Journals</b> do not publish editorials or reviews whose main purpose is to cite the journal's own articles.</li>
<li>The editorial office monitors journal self-citation. A journal whose self-citation is unusually high is reviewed by JSAM.</li>
<li>ACRI Journals does not advertise impact factors or metrics it does not hold, and states clearly which indexes each journal is in, and which it is not.</li>
<li>Breaches are handled under the <a href="/policies/misconduct/">Research Misconduct Policy</a>.</li></ul>` },

{ slug: 'reporting-standards', group: 'Research integrity', title: 'Reporting Standards and Guidelines', summary: 'Which reporting guidelines authors should follow for different kinds of study.', html: `
<p>Clear reporting lets readers judge and repeat research. Authors should follow the reporting guideline that fits their study (see the EQUATOR Network) and may be asked to upload a completed checklist:</p>
<ul><li><b>Surveys:</b> CHERRIES (online surveys) or the guidance for survey research.</li><li><b>Qualitative research:</b> COREQ (interviews and focus groups) or SRQR.</li><li><b>Observational studies:</b> STROBE.</li><li><b>Systematic reviews and meta-analyses:</b> PRISMA.</li><li><b>Experiments and interventions in education:</b> CONSORT, adapted where needed.</li><li><b>Case studies:</b> a clear description of the case, sources and limits.</li></ul>
<p>Methods must be described in enough detail to be repeated, including sampling, instruments, analysis and software. Statistical results should report effect sizes and confidence intervals, not only p-values. Limitations must be stated honestly. ACRI Journals does not publish clinical trials.</p>` },

{ slug: 'sex-gender-reporting', group: 'Research integrity', title: 'Sex, Gender and Inclusive Research Reporting', summary: 'Reporting sex and gender (SAGER) and writing about people with respect.', html: `
<ul><li>Following the SAGER guidelines, authors should report the sex and/or gender of participants where relevant, explain how it was determined, and say whether results were analysed by sex or gender. If they were not, say why.</li>
<li>Use the terms "sex" (biological attributes) and "gender" (social identity and roles) correctly.</li>
<li>Describe people with respect: use person-first or identity-first language as the group prefers, and avoid stereotypes. Report caste, religion, ethnicity or disability only when relevant to the research, and explain how the categories were defined.</li>
<li>Avoid generalising from narrow samples, for example from one city's students to "Indian youth".</li></ul>` },

{ slug: 'communities-and-traditional-knowledge', group: 'Research integrity', title: 'Research with Communities and Traditional Knowledge', summary: 'Respectful research with communities, and the use of traditional and local knowledge.', html: `
<ul><li>Research with communities, including tribal and rural communities, should involve them in planning, obtain consent in a language and form they understand, respect local leadership and customs, and share the results with them.</li>
<li>Traditional knowledge, local practices, oral histories and cultural material must be credited to their source communities, and published only with their consent, in line with the CARE principles (Collective benefit, Authority to control, Responsibility, Ethics).</li>
<li>Sacred or sensitive knowledge must not be published without the community's agreement.</li>
<li>Where research uses biological resources or associated traditional knowledge, authors must follow the Biological Diversity Act, 2002 and declare any approvals.</li>
<li>Community members who made an intellectual contribution may be authors; others should be acknowledged by name if they wish.</li></ul>` },

{ slug: 'dual-use-and-sensitive-research', group: 'Research integrity', title: 'Sensitive and Dual-Use Research', summary: 'Research that could cause harm if misused, and sensitive content.', html: `
<ul><li>Editors may decline, or ask for changes to, research that could cause serious harm if misused: for example, methods for harming people, or detailed information that could put vulnerable groups at risk.</li>
<li>Research on sensitive topics (self-harm, abuse, crime, religion, caste or political conflict) must protect participants' identities, avoid sensational language, and, for self-harm, follow safe-messaging guidance. Articles on such topics may carry a content note.</li>
<li>Personal data of participants must never be identifiable in the article or its data, unless they gave written consent to be named.</li>
<li>Where editors are unsure, they refer the manuscript to the <a href="/ethics-committee/">Ethics Committee</a>.</li></ul>` },

{ slug: 'funding-disclosure', group: 'Research integrity', title: 'Funding Disclosure and Funder Requirements', summary: 'Declaring funding and meeting funders\' open-access conditions.', html: `
<ul><li>Authors must list every source of funding for the research and the article, with grant numbers, and state the role of the funder in the design, analysis, writing and decision to publish. If there was no funding, say so.</li>
<li>Support in kind (materials, access, data, writing help) must be acknowledged.</li>
<li>Funding from a party with an interest in the results (for example, a company whose product is studied) must also be declared as a conflict of interest.</li>
<li>Every article is published open access under CC BY 4.0 with authors keeping copyright, so it meets the open-access conditions of most funders, including Plan S. Authors are responsible for depositing their article where their funder requires.</li></ul>` },

// ================================================================== Publishing
{ slug: 'withdrawal', group: 'Publishing', title: 'Withdrawal of Manuscripts', summary: 'When and how authors can withdraw a manuscript.', html: `
<ul><li><b>Before review starts:</b> authors may withdraw at any time in AES, with no questions asked.</li>
<li><b>During review or revision:</b> authors may withdraw by writing to the editorial office with a reason. Reviewers are told. Repeated withdrawals late in review, especially to submit elsewhere at the same time, may be treated as misconduct.</li>
<li><b>After acceptance:</b> withdrawal is allowed only for serious reasons (for example, a fundamental error), agreed by the Editor-in-Chief. All authors must sign the request.</li>
<li><b>After publication:</b> an article cannot be withdrawn. It can only be corrected or retracted under the <a href="/policies/corrections/">corrections policy</a>.</li>
<li>All authors must agree to a withdrawal. A withdrawn manuscript stays in the AES record and is kept for 7 years, like any unpublished manuscript.</li>
<li>If we delay a manuscript beyond our service standards, authors may withdraw it at any stage without penalty.</li></ul>` },

{ slug: 'prior-publication', group: 'Publishing', title: 'Prior Publication, Theses, Conference Papers and Translations', summary: 'What counts as prior publication, and when earlier versions are allowed.', html: `
<ul><li><b>Allowed:</b> preprints, theses and dissertations, conference abstracts and posters, and reports to funders. Authors must disclose them at submission and cite them in the article.</li>
<li><b>Full conference papers</b> published in proceedings may be considered only if the journal version is substantially extended (usually at least 30% new material) and the earlier paper is cited and disclosed.</li>
<li><b>Not allowed:</b> submitting the same work to two journals at once, publishing the same data twice without cross-reference ("duplicate publication"), or splitting one study into several thin papers ("salami slicing").</li>
<li><b>Translations:</b> an article already published in another language may be published as a translation only with the original publisher's permission, clearly labelled as a translation with a citation of the original.</li></ul>` },

{ slug: 'language-and-editing', group: 'Publishing', title: 'Language, Editing and Translation', summary: 'Publication language, language help, and abstracts in Indian languages.', html: `
<ul><li>Articles are published in English. A journal may also publish abstracts or full articles in an Indian language, if it says so in its author guidelines.</li>
<li>Manuscripts are judged on their science, not on fluent English. Editors and reviewers should help authors improve clarity, and must not reject a sound manuscript only for minor language problems.</li>
<li>Authors are never required to use a paid editing service, and ACRI Journals does not recommend any particular service.</li>
<li>Authors may use AI tools to improve language, and must disclose it under the <a href="/policies/ai/">AI policy</a>.</li>
<li>The editorial office copy-edits accepted articles for consistency and style, and authors approve the final proof.</li></ul>` },

{ slug: 'service-standards', group: 'Publishing', title: 'Editorial Service Standards and Timelines', summary: 'How quickly we aim to act at each stage, and what happens if we are late.', html: `
<table><thead><tr><th>Stage</th><th>Target</th></tr></thead><tbody>
<tr><td>Technical check by the editorial office</td><td>within 5 working days</td></tr>
<tr><td>Desk decision (decline without review, or send to review)</td><td>within 14 days</td></tr>
<tr><td>Reviewer reports</td><td>within 21 days of accepting the invitation</td></tr>
<tr><td>First decision</td><td>6 to 8 weeks from submission</td></tr>
<tr><td>Decision on a revision</td><td>within 4 weeks</td></tr>
<tr><td>Proofs after acceptance</td><td>within 3 weeks</td></tr>
<tr><td>Publication online after proof approval</td><td>within 2 weeks</td></tr>
<tr><td>Reply to a query or complaint</td><td>acknowledged in 2 working days, answered within 15 days</td></tr></tbody></table>
<p>These are targets, not promises. AES reminds editors and reviewers automatically. If a manuscript is late, we tell the authors why and when to expect a decision, and they may withdraw it without penalty. A journal that regularly misses these targets is reviewed by JSAM.</p>
<p>No stage may be skipped to go faster. A manuscript cannot be received, accepted and published on the same day.</p>` },

{ slug: 'media-and-embargoes', group: 'Publishing', title: 'Media, Embargoes and Social Media', summary: 'Talking to the media about articles, and how ACRI Journals uses social media.', html: `
<ul><li>Authors may present their work at conferences and share preprints. Once a manuscript is accepted, authors and their institutions may announce the acceptance, but full press releases should wait until the article is published.</li>
<li>ACRI Journals may set a short embargo for articles of wide public interest, to give journalists time to report accurately. Embargoed material must not be shared before the embargo ends.</li>
<li>Press releases should describe the findings accurately, without overstating them, and link to the article.</li>
<li>ACRI Journals' official social media accounts share published articles, calls for papers and news. They do not comment on manuscripts under review or on individuals. Editors posting in a personal capacity should say so.</li>
<li>Media enquiries: <a href="mailto:${E}">${E}</a>.</li></ul>` },

{ slug: 'journal-cessation', group: 'Publishing', title: 'Journal Cessation, Transfer and Mergers', summary: 'What happens to articles if a journal closes, moves or merges.', html: `
<ul><li>If an ACRI journal stops publishing, it is announced on its website with the reason, manuscripts under review are completed or returned, and the authors are told.</li>
<li>All published articles stay online permanently at their addresses, with their DOIs, and remain archived as set out in the <a href="/policies/archiving/">archiving policy</a>.</li>
<li>If a journal moves to another publisher, or a hosted journal leaves ACRI Journals, the articles remain available here, DOIs are redirected only if the new publisher keeps them openly available, and authors' rights under CC BY 4.0 are unaffected. See <a href="/policies/hosting-suspension-and-exit/">Suspension, Termination and Exit</a>.</li>
<li>If journals merge, the old title is kept as part of the record, and each article keeps its original citation.</li>
<li>The ISSN belongs to the journal title and is not reused for a different journal.</li></ul>` },

{ slug: 'copyright-complaints', group: 'Legal & privacy', title: 'Copyright Complaints and Takedown', summary: 'How to report material that infringes your rights, and what we do.', html: `
<p>If you believe that material on ACRI Journals infringes your copyright or other rights, write to <a href="mailto:${G}">${G}</a> with:</p>
<ul><li>your name and contact details, and whether you act for the rights holder;</li><li>the work you own, and the exact address of the material on our site;</li><li>why you believe it infringes your rights, with evidence; and</li><li>a statement that the information is accurate.</li></ul>
<p>We acknowledge the complaint within 24 hours and decide within 15 days. If the complaint concerns a published article, we treat it as a possible integrity issue: we contact the authors and, if the complaint is upheld, publish a correction, expression of concern or retraction. We do not silently remove published articles; if content must be removed for legal reasons, a notice explaining why stays in its place. Knowingly false complaints may be referred to the authorities.</p>` },

// ================================================================== Legal & privacy
{ slug: 'grievance-redressal', group: 'Legal & privacy', title: 'Grievance Redressal', summary: 'Who our Grievance Officer is, and how quickly complaints are handled.', html: `
<p>ACRI Journals has a Grievance Officer to handle complaints about content on this website, the use of personal data, and the conduct of the platform, in line with the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 and the Digital Personal Data Protection Act, 2023.</p>
<h2>1. Grievance Officer</h2><p><b>${GO}</b><br>Email: <a href="mailto:${G}">${G}</a><br>${site.publisherAddress ? site.publisherAddress : ''}</p>
<h2>2. What to send</h2><p>Your name and contact details, what the complaint is about (with the web address or manuscript ID if any), what happened, and what you would like us to do.</p>
<h2>3. Timelines</h2><ul><li>We <b>acknowledge</b> every complaint within <b>24 hours</b>.</li><li>We <b>resolve</b> it within <b>15 days</b> of receipt, and tell you the outcome and the reasons.</li><li>Requests about your personal data are answered within 30 days, as set out in the <a href="/policies/privacy/">Privacy Policy</a>.</li></ul>
<h2>4. If you are not satisfied</h2><p>You may ask for a review by the President of ACRI, by replying to the outcome. For complaints about personal data, you may approach the Data Protection Board of India. For complaints about content, you may appeal to the Grievance Appellate Committee within 30 days of our decision.</p>
<h2>5. What is handled elsewhere</h2><p>Complaints about editorial decisions go to the <a href="/policies/appeals/">Appeals and Complaints</a> process, and concerns about research integrity to the <a href="/policies/misconduct/">Research Misconduct Policy</a>. The Grievance Officer passes them on if you write to the wrong address.</p>` },

{ slug: 'information-security', group: 'Legal & privacy', title: 'Information Security and Data Breach Response', summary: 'How we protect AES and what we do if personal data is exposed.', html: `
<h2>1. Safeguards</h2><ul><li>Access to AES is by personal account only, with roles that give each person only what their role needs (for example, the Strategist cannot see manuscripts, and JSAM has its own sign-in).</li>
<li>Passwords are stored as salted hashes, sessions expire, and all traffic is encrypted (HTTPS).</li>
<li>Reviewer identities are visible only to the editors of the manuscript. Confidential committee records are visible only to their members.</li>
<li>Every significant action in AES is logged with the user and time.</li>
<li>People with access must keep their passwords private, not share accounts, and report anything suspicious at once to <a href="mailto:${P}">${P}</a>.</li></ul>
<h2>2. If a breach happens</h2><ol><li>Contain it, and find out what data and which people are affected.</li><li>Tell the affected people without delay: what happened, what it means for them, what we are doing, and who to contact.</li><li>Inform the Data Protection Board of India without delay, and send it a detailed report within 72 hours, as the Digital Personal Data Protection Rules, 2025 require.</li><li>Report cyber security incidents to CERT-In within six hours of noticing them, as its 2022 directions require.</li><li>Record the breach and what we learned, and fix the cause.</li></ol>
<h2>3. Hosted journals</h2><p>Publishing institutions must tell ACRI Journals at once about any breach affecting their journal's data, as set out in <a href="/policies/hosting-data-protection/">Data Protection for Hosted Journals</a>.</p>` },

{ slug: 'records-retention', group: 'Legal & privacy', title: 'Records and Retention', summary: 'What records AES keeps, for how long, and who can see them.', html: `
<table><thead><tr><th>Record</th><th>Kept for</th><th>Who can see it</th></tr></thead><tbody>
<tr><td>Published articles and their metadata</td><td>Permanently</td><td>Everyone</td></tr>
<tr><td>Editorial record of published articles (submission, reviews, decisions, dates)</td><td>Permanently</td><td>The editors, the office, and JSAM</td></tr>
<tr><td>Unpublished manuscripts, reviews and correspondence</td><td>7 years after the final decision</td><td>The editors of the manuscript and the office</td></tr>
<tr><td>Ethics Committee case files and decisions</td><td>At least 7 years</td><td>Committee members and the office</td></tr>
<tr><td>JSAM cases and the JSAM log</td><td>Permanently</td><td>The JSAM Administrator and members</td></tr>
<tr><td>Appointments, agreements, letters and certificates</td><td>Permanently</td><td>The person, and the office</td></tr>
<tr><td>Conference registrations, attendance, conference papers and feedback</td><td>28 days after the conference ends (then only totals are kept; see <a href="/policies/conferences/">Conferences and Events</a>)</td><td>The office</td></tr>
<tr><td>Applications to join an editorial team that are not accepted, with CVs</td><td>12 months after the last change</td><td>The journal and the office</td></tr>
<tr><td>Words typed into the website's search box (counts only, no visitor data)</td><td>13 months</td><td>The office and the Strategist</td></tr>
<tr><td>Email logs</td><td>3 years (entries about a conference: 28 days after it ends)</td><td>The office</td></tr>
<tr><td>Security and access logs</td><td>At least 180 days</td><td>The administrators</td></tr>
<tr><td>Accounts</td><td>Until you ask us to close them</td><td>You, and the office</td></tr></tbody></table>
<p>Records needed for a misconduct investigation, a complaint or a legal claim are kept until it is closed. The editorial record cannot be edited after the event: corrections are added as new entries. Records are deleted securely at the end of their period. Your rights over your personal data are in the <a href="/policies/privacy/">Privacy Policy</a>.</p>` },

{ slug: 'official-documents', group: 'Legal & privacy', title: 'Official Documents, Signatures and Verification', summary: 'Who signs ACRI Journals documents, and how to check that one is genuine.', html: `
<h2>1. Who signs what</h2><table><thead><tr><th>Document</th><th>Signed by</th></tr></thead><tbody>
<tr><td>Letters, notices and certificates of publication</td><td>The Controller of Journals, ACRI (or the President of ACRI)</td></tr>
<tr><td>Letters of Appointment</td><td>The Controller of Journals; for Editors-in-Chief and the management team, also the President of ACRI</td></tr>
<tr><td>Ethics Committee decisions</td><td>The Chair or Member Secretary and the Controller of Journals</td></tr>
<tr><td>JSAM decisions</td><td>The Controller of Journals and the President of ACRI</td></tr>
<tr><td>Decision letters on manuscripts</td><td>The Editor-in-Chief, sent from the journal's address</td></tr></tbody></table>
<h2>2. Reference numbers</h2><p>Every official document carries a reference number in the form ACRIJ/YEAR/TYPE/NUMBER (for example ACRIJ/2026/EC/004). Anyone can check it at <a href="/verify/">/verify/</a>, which shows the type, date and subject of the document and whether it is still valid.</p>
<h2>3. Signatures</h2><p>Signatures are applied electronically by AES from images held securely for each signatory. A document is genuine only if its reference number verifies. Signatures must not be copied or reused.</p>
<h2>4. Fake documents</h2><p>If you receive a document that does not verify, or a letter or acceptance from an address that is not on <code>journals.acriindia.org</code> or <code>acriindia.org.in</code>, do not rely on it and tell us at <a href="mailto:${G}">${G}</a>. ACRI Journals never asks for payment to publish.</p>` },

// ================================================================== People and conduct
{ slug: 'editor-code-of-conduct', group: 'People & conduct', title: 'Code of Conduct for Editors and Board Members', summary: 'How everyone with an editorial role is expected to behave.', html: `
<p>This code applies to Editors-in-Chief, Senior Editors, Editors, Editorial Board Members, Editorial Fellows and Journal Admins, alongside the duties in their Letter of Appointment and the signed agreement.</p>
<ul><li><b>Fairness:</b> judge manuscripts only on their merit, never on the authors' identity, institution, nationality, religion, caste, gender or politics.</li>
<li><b>Confidentiality:</b> keep manuscripts, reviews, reviewer identities and editorial discussion confidential, during and after your term. Do not upload them to AI tools.</li>
<li><b>Conflicts:</b> declare any conflict of interest and step aside from the manuscript. Your own manuscripts follow the <a href="/policies/insider-submissions/">insider submissions policy</a>.</li>
<li><b>No pressure:</b> never ask authors to cite you or the journal, to pay anything, or to give anything in return. See <a href="/policies/gifts-and-hospitality/">Gifts and Hospitality</a>.</li>
<li><b>Respect:</b> treat authors, reviewers and colleagues courteously. Harassment, discrimination and bullying are not tolerated.</li>
<li><b>Records:</b> do all editorial work in AES, so that the record is complete. Never publish or accept a manuscript outside AES.</li>
<li><b>Timeliness:</b> meet the <a href="/policies/service-standards/">service standards</a>, or tell the office if you cannot.</li>
<li><b>Public statements:</b> do not speak for the journal unless authorised, and make clear when you speak personally.</li></ul>
<p>Breaches are handled under the <a href="/policies/misconduct/">Research Misconduct Policy</a> and may lead to the end of the appointment.</p>` },

{ slug: 'reviewer-guidelines', group: 'People & conduct', title: 'Reviewer Guidelines and Recognition', summary: 'What we ask of reviewers, and how we thank them.', html: `
<h2>1. Before you accept</h2><ul><li>Accept only if the manuscript is within your expertise and you can report within 21 days.</li><li>Decline if you have a conflict of interest: for example, you know or can identify the authors, work at their institution, or have collaborated with them in the past three years.</li></ul>
<h2>2. Writing the review</h2><ul><li>Summarise the manuscript, then assess its question, methods, results, interpretation and presentation.</li><li>Be specific and constructive: say what should change and why.</li><li>Separate essential changes from suggestions.</li><li>Do not ask authors to cite your own work unless clearly necessary.</li><li>Tick "needs the Ethics Committee" if the ethics of the research is in doubt.</li><li>Put anything for the editor only in the confidential comments.</li></ul>
<h2>3. Confidentiality and AI</h2><p>Keep the manuscript confidential, do not contact the authors, and do not upload it to AI tools or use AI to write your review. You may involve a colleague only with the editor's permission.</p>
<h2>4. Recognition</h2><ul><li>Reviewers may ask the editorial office for a <b>certificate of reviewing</b> for any completed review.</li><li>Reviewers are thanked by name, with their permission, in an annual list on the journal's website (never linked to a particular article).</li><li>Frequent, high-quality reviewers may be invited to join the editorial board.</li></ul>` },

{ slug: 'whistleblowing', group: 'People & conduct', title: 'Whistleblowing and Speaking Up', summary: 'How to report wrongdoing safely, including anonymously.', html: `
<p>Anyone, inside or outside ACRI Journals, can report a concern about wrongdoing: research misconduct, a breach of these policies, manipulation of peer review or records, misuse of personal data, harassment, or financial impropriety.</p>
<h2>How to report</h2><ul><li>Write to <a href="mailto:${E}">${E}</a>, or, if your concern involves the editorial office or the management, to JSAM at <a href="mailto:${JS}">${JS}</a>.</li><li>You may report anonymously. Give enough detail for us to look into it.</li></ul>
<h2>Our promises</h2><ul><li>We keep your identity confidential, and share it only with your consent or where the law requires.</li><li>Nobody who raises a concern in good faith will be penalised, removed from a role or treated less favourably for doing so, even if the concern turns out to be unfounded. Retaliation is itself misconduct.</li><li>We acknowledge your report within 5 working days and tell you, as far as we can, what we did.</li><li>People named in a report are treated fairly and can respond.</li></ul>
<p>Deliberately false or malicious reports may be treated as misconduct.</p>` },

{ slug: 'gifts-and-hospitality', group: 'People & conduct', title: 'Gifts, Hospitality and Anti-Bribery', summary: 'No payments or favours in return for publication, review or decisions.', html: `
<ul><li>Nobody in an editorial, committee or office role may ask for or accept money, gifts, favours or hospitality from authors, reviewers, institutions or companies in connection with a manuscript, a review, an appointment or a decision.</li>
<li>Small courtesies (a modest meal at a conference, a book under ₹1,000 in value) unrelated to any decision are acceptable, but should be declared to the office if they come from someone with a current manuscript.</li>
<li>ACRI Journals charges no publication fees. Anyone offering to "guarantee" or speed up publication in an ACRI journal for payment is not acting for us. Report it to <a href="mailto:${G}">${G}</a>.</li>
<li>Honoraria for editorial roles, if any, are paid only by ACRI or the publishing institution, under a written agreement.</li>
<li>Breaches lead to the end of the appointment and may be reported to the authorities.</li></ul>` },

{ slug: 'author-name-changes', group: 'People & conduct', title: 'Author Name Changes', summary: 'How authors can change their name on published articles.', html: `
<ul><li>Authors may ask for their name to be changed on their published articles, for example after marriage, a gender transition, or a change for religious or personal reasons.</li>
<li>Write to <a href="mailto:${E}">${E}</a> from your registered email, listing the articles. We do not ask for legal documents or a reason.</li>
<li>For a name change related to gender identity, we update the article, its metadata and the PDF quietly, without a correction notice, and update the DOI metadata, unless you ask for a notice. Co-authors are not told unless you wish.</li>
<li>For other changes, we update the article and may add a short note, as you prefer.</li>
<li>Your ORCID record and AES account can be updated at the same time.</li></ul>` },

{ slug: 'authors-under-18', group: 'People & conduct', title: 'Authors and Researchers Under 18', summary: 'Publishing work by school students safely and fairly.', html: `
<ul><li><b>Consent to publish:</b> a manuscript by an author under 18 needs written consent from a parent or guardian, uploaded at submission, and the support of a supervising teacher or mentor, who is named and declared.</li>
<li><b>Supervision:</b> the supervisor confirms that the work is the student's own, that it was done safely, and that any participants gave proper consent. Supervisors who made an intellectual contribution may be co-authors; otherwise they are acknowledged.</li>
<li><b>Names and details:</b> students are published with their name, class or year group and school. We do not publish their email, phone, home address, date of birth or photograph. Correspondence goes through the supervisor's or school's email where the student wishes.</li>
<li><b>Research with other children:</b> studies with participants under 18 need parental consent, the child's assent and the school's permission, and may need the <a href="/ethics-committee/">Ethics Committee</a>'s approval before data collection.</li>
<li><b>Review:</b> work by students is reviewed to the same standard as other work, with feedback written to be encouraging and educational.</li>
<li><b>Contact:</b> editors and reviewers never contact a student author privately; all contact is through AES or the school. See <a href="/policies/child-safeguarding/">Child Safeguarding</a>.</li>
<li>A student may ask for their name to be removed from an article they published as a minor when they turn 18; we handle this like a name change.</li></ul>` },

{ slug: 'roles-and-eligibility', group: 'People & conduct', title: 'Roles and Eligibility', summary: 'Who can hold each role at ACRI Journals, what they must show on the website, and how the editorial board meets the ISSN India requirements.', html: `
<p>This policy sets out the criteria for every role at ACRI Journals: what a person needs to hold it, what is published about them, and what the role may and may not do. It applies to ACRI's own journals and to journals hosted on ACRI Journals. It builds on the requirements of the <b>ISSN National Centre for India</b> (National Science Library, CSIR-NIScPR), and follows the practice of DOAJ and the UGC's parameters for peer-reviewed journals. Where this policy is stricter than those requirements, this policy applies.</p>

<h2>1. What ISSN India requires of an editorial board</h2>
<ul>
<li><b>At least five</b> Editorial Board Members, listed on an Editorial Board page of the journal's website.</li>
<li>For a scholarly journal, members should be <b>senior faculty</b>. Students and research fellows are not accepted as Editorial Board Members.</li>
<li>For each member, the website shows the <b>designation, department, institution, complete institutional postal address and an official institutional email</b>. Personal addresses such as Gmail or Yahoo are not accepted.</li>
<li>A link to each member's <b>profile on their institution's own website</b>.</li>
<li>A journal that calls itself <b>international</b> must have an editorial board that is international in scope, with members from reputed institutions abroad.</li>
<li>The ISSN office may write to members directly to confirm that they serve on the board; members must reply.</li>
</ul>
<p>AES checks these for every member and shows what is missing (Admin → Team, and the ISSN readiness check for hosted journals).</p>

<h2>2. Criteria for everyone who holds a role</h2>
<ul>
<li>A real, identifiable person with a verified AES account in their own name. Roles are never held by an organisation or shared.</li>
<li>Has read and signed the Editorial Agreement for the role and the <a href="/policies/editor-code-of-conduct/">Editor code of conduct</a>.</li>
<li>Declares conflicts of interest under the <a href="/policies/conflicts/">conflicts of interest policy</a>, and updates the declaration when anything changes.</li>
<li>Has no unresolved finding of research or publication misconduct, and does not serve on the editorial board of a journal on a recognised list of questionable journals.</li>
<li>Keeps profile details up to date, and agrees to answer verification enquiries from the ISSN office, indexing services and JSAM.</li>
<li>Terms are fixed (usually two years for editorial roles; one year for Editorial Fellows) and may be renewed. Anyone may step down under the <a href="/policies/resignation/">resignation policy</a>.</li>
</ul>

<h2>3. Each role</h2>
<table class="pol-t"><thead><tr><th>Role</th><th>Who can hold it</th><th>Published on the website</th><th>Can</th><th>Cannot</th></tr></thead><tbody>
<tr><td><b>Editor-in-Chief</b></td><td>A doctorate (or the field's highest degree) and a senior academic position (Associate Professor or above, or equivalent), with a sustained record of peer-reviewed publications in the journal's field and experience as a reviewer or editor. Usually not more than one Editor-in-Chief role across ACRI Journals.</td><td>All ISSN India details (section 1), highest degree</td><td>Final editorial decisions, assign editors, lead the board, appoint editors and board members with the editorial office</td><td>Decide on their own manuscripts or those of people they have a conflict with; act on a journal's business side</td></tr>
<tr><td><b>Senior Editor</b></td><td>A doctorate or equivalent, senior faculty, and a publication record in the field. Experienced as an editor or frequent reviewer.</td><td>All ISSN India details</td><td>Handle manuscripts, recommend decisions, mentor editors, decide where the Editor-in-Chief delegates</td><td>Handle papers with a conflict of interest</td></tr>
<tr><td><b>Editor</b></td><td>A doctorate or equivalent (or a terminal professional qualification in practice-based fields) and a faculty or research position, with publications in the field.</td><td>All ISSN India details</td><td>Handle assigned manuscripts, invite reviewers, recommend decisions</td><td>Make final decisions unless delegated</td></tr>
<tr><td><b>Editorial Board Member</b></td><td>Senior faculty or an established researcher with recognised expertise in the journal's scope. Counts towards the ISSN India minimum of five.</td><td>All ISSN India details</td><td>Advise on scope and policy, review, promote the journal</td><td>See manuscripts they are not assigned to</td></tr>
<tr><td><b>Editorial Fellow</b></td><td>A student or early-career researcher learning editorial work under an editor (see <a href="/policies/student-editors/">Editorial Fellows</a>). Under 18: written consent of a parent or guardian, and the <a href="/policies/child-safeguarding/">child safeguarding policy</a> applies.</td><td>Listed separately as Editorial Fellows, <b>never as Editorial Board Members</b> and never counted towards the board</td><td>Work on anonymised manuscripts assigned to them</td><td>Make or recommend decisions; contact authors or reviewers directly</td></tr>
<tr><td><b>Reviewer</b></td><td>Expertise in the manuscript's subject, usually shown by publications; no conflict of interest with the authors.</td><td>Not named (anonymous review), unless they choose to be named in an annual thank-you list</td><td>Assess and recommend</td><td>Share or use the manuscript; contact the authors</td></tr>
<tr><td><b>Journal Admin</b> (hosted journals)</td><td>A member of staff of the hosting institution, with an official institutional email and the approval of the head of the institution or department.</td><td>Name and role in the journal management section</td><td>Manage the journal's settings and team with the editorial office</td><td>Take editorial decisions or see reviewers' identities</td></tr>
<tr><td><b>Controller of Journals</b></td><td>A senior administrator appointed by ACRI, with experience of academic publishing or administration.</td><td>Management team page</td><td>Run the editorial office across all journals, sign official documents, publish articles</td><td>Take editorial decisions on manuscripts</td></tr>
<tr><td><b>Management team and Strategists</b></td><td>Appointed by ACRI for their role in running or growing ACRI Journals.</td><td>Management team page, with their title</td><td>Their management responsibilities</td><td>Any editorial part: they see no manuscripts or reviews (see <a href="/policies/editorial-independence/">editorial independence</a>)</td></tr>
<tr><td><b>Ethics Committee and JSAM members</b></td><td>Independent of the cases before them; expertise in research ethics (Ethics Committee) or journal standards (JSAM). JSAM members are not published.</td><td>Ethics Committee: names on its page. JSAM: not published</td><td>Review cases, recommend and decide as their policies set out (<a href="/policies/ethics-committee/">Ethics Committee</a>, <a href="/policies/jsam/">JSAM</a>)</td><td>Take part in a case where they have a conflict</td></tr>
</tbody></table>

<h2>4. How the board is made up</h2>
<ul>
<li>At least <b>five Editorial Board Members</b> who meet section 1, not counting Editorial Fellows, the management team or Journal Admins.</li>
<li>For journals whose title says "International", at least <b>two members from institutions outside India</b>.</li>
<li>No more than <b>half of the board from one institution</b>, so that the journal is not run by a single department.</li>
<li>The board reflects the journal's scope, and ACRI aims for a balance of gender, career stage and region.</li>
</ul>

<h2>5. Checks and records</h2>
<p>The editorial office checks each person's details and institutional profile before appointment, and AES shows any missing detail next to their name. Appointments, agreements and changes are recorded, and JSAM monitors each journal's board against this policy. Exceptions, for example a board member from industry without a faculty position, are approved by the Controller of Journals with a written reason, recorded as a policy exemption and reported to JSAM.</p>` },

{ slug: 'resignation', group: 'People & conduct', title: 'Resigning from an Editorial or Management Role', summary: 'How editorial board members, editors, Editors-in-Chief, fellows and the management team step down, and what happens when they do.', html: `
<p>Anyone who holds a position at ACRI Journals may step down at any time. Resigning is a right: it is never refused, and nobody has to give a reason. This policy sets out how it works so that authors, reviewers and the journal are not left without support.</p>
<h2>1. How to resign</h2><p>Resign in AES, the ACRI Editorial System: <b>Dashboard → My documents → Appointments → Resign</b>. Choose your last day and, if you wish, give a reason (seen only by the editorial office). You receive an acknowledgement at once, and the editorial office and the Editor-in-Chief are told.</p>
<h2>2. Notice</h2><ul><li><b>Editorial Board Members, Editors and Editorial Fellows:</b> no notice period; the last day can be today.</li>
<li><b>Editors-in-Chief, Senior Editors, Journal Admins and the management team</b> (including the Controller of Journals and Strategists): at least <b>30 days' notice</b>, so that the journal can arrange a successor. The editorial office may agree an earlier date.</li>
<li>Where continuing would create a conflict of interest or a risk to the integrity of the record, the office ends the appointment at once.</li></ul>
<h2>3. Changing your mind</h2><p>Until your last day you can withdraw your resignation in AES and continue in your role.</p>
<h2>4. Handing over</h2><p>Before the last day, manuscripts you are handling are reassigned by the editorial office; AES lists them for the office. Reviews already submitted, decisions already made and your name on published issues stay as they are, as part of the scholarly record.</p>
<h2>5. On your last day</h2><ul><li>Your access to AES for that role ends and your name is removed from the journal's editorial team page.</li>
<li>You receive a <b>Certificate of Editorial Service</b> for your term and an <b>Acceptance of Resignation</b> letter with an ACRIJ reference number that anyone can check at <a href="/verify/">/verify/</a>. Both are kept in My documents.</li>
<li>Your other roles, at this or other journals, are not affected.</li></ul>
<h2>6. Duties that continue</h2><p>Confidentiality about manuscripts, reviewers' identities and editorial discussions continues after you leave, as do the conflict-of-interest and data-protection rules in the agreement you signed. Personal data and files you hold from the journal must be deleted.</p>
<h2>7. Ending an appointment without a resignation</h2><p>An appointment may also end at the end of its term, or be ended by the office for a breach of ACRI Journals policies under the <a href="/policies/misconduct/">misconduct policy</a>; a removal for breach does not carry a Certificate of Editorial Service.</p>` },

{ slug: 'student-editors', group: 'People & conduct', title: 'Editorial Fellows and Student Reviewers', summary: 'How students learn editorial work at ACRI Journals as Editorial Fellows, and when students may review.', html: `
<p>ACRI Journals wants students to see from the inside how research is checked and published. Every journal, including hosted school and college journals, may appoint students as <b>Editorial Fellows</b>. This policy sets the rules that protect authors, the integrity of peer review and the students themselves.</p>
<h2>1. Who can be an Editorial Fellow</h2><ul><li>School students (normally from Class 9), and undergraduate and postgraduate students.</li>
<li>Fellows are appointed by the Editor-in-Chief or the Controller of Journals, through AES, for <b>up to one year</b>, renewable. Like every member of an editorial team, each fellow signs an agreement listing their duties, and receives a Letter of Appointment and, at the end, a certificate of service.</li>
<li><b>Students under 18</b> are appointed only with the written consent of a parent or guardian <b>and</b> of their school. The person appointing them confirms this in AES and keeps the forms. The <a href="/policies/child-safeguarding/">Child Safeguarding policy</a> applies.</li></ul>
<h2>2. What fellows do</h2><ul><li>Work only on the manuscripts an editor assigns to them, and only in AES.</li>
<li>For each manuscript, complete the editor's checklist (scope, structure, anonymity, references, figures, ethics statement, language, signs of copied text), write a short neutral summary, add notes for the editor, and suggest possible reviewers.</li>
<li>Take part in the training the journal offers on confidentiality, fairness and research ethics.</li></ul>
<h2>3. What fellows cannot do</h2><ul><li>Fellows see an <b>anonymised copy</b> only: never the authors' names, institutions, cover letter, declarations, the identity of reviewers, the reviews or the editors' discussion.</li>
<li>Fellows <b>do not peer review</b> in place of reviewers, do not count as reviewers, and <b>take no part in any decision</b>. The editor alone decides what to do with their notes.</li>
<li>Fellows never contact authors or reviewers about a manuscript.</li>
<li>Fellows are not members of the ACRI Research Ethics Committee or of JSAM.</li></ul>
<h2>4. Confidentiality and conflicts of interest</h2><ul><li>Everything about a manuscript is confidential, during and after the fellowship: it may not be shared, copied, discussed, uploaded to AI tools or used for the fellow's own work.</li>
<li>A fellow who knows or may know the authors, or has any other conflict of interest, steps aside from the task in AES; the editor is told at once. A fellow is never given a manuscript they wrote or co-wrote.</li>
<li>Manuscripts written by a fellow are handled under the policy on <a href="/policies/insider-submissions/">Submissions by Editors, Staff and the Publisher's Leadership</a>.</li></ul>
<h2>5. On the website</h2><p>Fellows are listed on their journal's Editorial Board page under "Editorial Fellows". For fellows under 18, only their name, level of study and school are shown: no photograph, biography, email address or profile page.</p>
<h2>6. When the fellowship ends</h2><p>Access to all tasks ends with the fellowship. A fellow who breaks these rules loses their appointment, and the matter is handled under the <a href="/policies/editor-code-of-conduct/">Code of Conduct for Editors and Board Members</a>.</p>
<h2>7. Student reviewers</h2><ul><li>School and college journals may invite students as reviewers of work by other students, always alongside at least one adult reviewer, after training on confidentiality, fairness and giving feedback.</li>
<li>An adult editor remains responsible for every decision.</li></ul>`},

{ slug: 'editorial-team-applications', group: 'People & conduct', title: 'Applications to Join an Editorial Team', summary: 'How we receive, assess and decide applications to join a journal as a board member, reviewer or Editorial Fellow.', html: `
<p>Every journal on ACRI Journals has a <b>Join the editorial team</b> page where anyone can apply to become an Editorial Board Member, a reviewer or, for students, an Editorial Fellow. Each journal decides which positions are open at any time. There is no fee to apply.</p>
<p>A journal may also show a position only to people who have its <b>private application link</b>, or close it. The editors may also <b>invite</b> someone personally: the invitation, signed by the Editor-in-Chief, the Editorial Office or the President of ACRI, carries a personal link to the same form, valid for a limited time. Invited people may be appointed as soon as they reply, if the editor chose so when inviting.</p>
<h2>1. Who decides</h2><p>Applications go to the journal's Editor-in-Chief, its Senior Editors and, for hosted journals, the Journal Admin; the journal office can also see them. They are judged on expertise, experience, integrity and the needs of the journal, not on the applicant's identity, institution's prestige, nationality, religion, caste or gender. The editors decide at their discretion, and do not have to give reasons.</p>
<h2>2. What happens next</h2><ul><li>Every applicant receives an acknowledgement with an application number.</li>
<li>Applications may be shortlisted, and the editors may ask for more information or a conversation.</li>
<li><b>Board members and Editorial Fellows</b> who are accepted receive the normal appointment: the agreement setting out their duties, which they sign online, and a Letter of Appointment. Their term starts when they sign. Students under 18 are appointed only with the written consent of a parent or guardian and of their school (see <a href="/policies/student-editors/">Editorial Fellows</a>).</li>
<li><b>Reviewers</b> who are accepted join the journal's reviewer pool, and editors invite them to review manuscripts in their field.</li>
<li>Applicants who are not accepted are told by email, and may apply again later.</li></ul>
<h2>3. Your information</h2><p>We use the information in an application only to assess it. It is seen only by the people in section 1. If an application is not accepted, it is <b>deleted, with the CV, 12 months after the last change</b>. Invitations are deleted 12 months after they were sent. If it is accepted, the details needed for the role move to the person's ACRI One account, and the CV is deleted after 12 months.</p>
<h2>4. Honesty</h2><p>Applicants must give accurate information. False or misleading claims, for example about degrees, positions or publications, lead to the application being declined or the appointment being ended.</p>` },

{ slug: 'certificates-and-recognition', group: 'People & conduct', title: 'Certificates and Recognition', summary: 'The certificates ACRI Journals issues, and what they mean.', html: `
<ul><li><b>Certificate of Publication</b>: for each author of a published article. It is issued and emailed automatically as soon as the article's DOI is registered, and every author can download it, with the article's <b>Publishing Licence and Author Agreement</b> (the CC BY 4.0 licence, copyright, the declarations made at submission and the permanence of the version of record), from <b>My documents</b> on their AES dashboard. Members of the editorial team find their signed agreement and Letter of Appointment there too.</li>
<li><b>Certificate of Peer Review</b>: for each completed review. Because peer review is double-blind, it names the journal and the month, not the manuscript.</li>
<li><b>Certificates of Participation and of Presentation</b>: for people who attended a conference hosted by ACRI Journals (as recorded by the organisers), and for the presenting author of each accepted paper.</li>
<li><b>Letter of Appointment</b>: for every editorial and management appointment, setting out the role and its responsibilities.</li>
<li><b>Certificate of service</b>: when an appointment ends.</li></ul>
<h2>How certificates are issued</h2><p>Certificates are printed on the ACRI Journals letterhead and signed by the Controller of Journals (conference certificates also by the President of ACRI). AES, the ACRI Editorial System, prepares each certificate as a draft when the event happens: when a review is submitted, an article is published or a conference ends. The journal office checks the draft, corrects the name if needed, and issues it. Only then does it receive its reference number and is emailed to the recipient as a PDF. Nothing is issued automatically.</p>
<p>Every issued certificate carries a reference number that anyone can check at <a href="/verify/">/verify/</a>. A certificate issued in error is revoked, and /verify/ then shows it as revoked. Certificates are issued only by ACRI Journals, for things that actually happened. ACRI Journals does not sell certificates and does not issue them for acceptance alone. Altered or forged certificates are reported to the holder's institution.</p>` },

{ slug: 'conferences', group: 'Governance & operations', title: 'Conferences and Events', summary: 'How ACRI Journals runs conferences, handles registrations and papers, and deletes participants\' data.', html: `
<p>ACRI Journals hosts conferences and similar events. This policy explains how registration, papers, feedback and personal data are handled. It adds to the <a href="/policies/privacy/">Privacy Policy</a>.</p>
<h2>1. Registration</h2><ul><li>Anyone can register on the conference page without an account. We ask for a name and email address, and optionally a phone number, institution and category.</li>
<li>Places may be limited. When a conference is full, new registrations join a waiting list and move up automatically if someone cancels.</li>
<li>Registrants can view or cancel their registration from the link in their confirmation email until the conference starts.</li></ul>
<h2>2. Papers</h2><ul><li>Papers are submitted through the ACRI Journals portal with an ACRI One account. The organisers decide which papers are presented and tell each author.</li>
<li>Where a conference is linked to an ACRI journal, the organisers may invite accepted papers to that journal. The paper then goes through the journal's normal double-blind peer review and editorial decision. <b>Acceptance at a conference is never acceptance by a journal.</b></li>
<li>Papers submitted to a conference are not published by the conference and remain the authors' work.</li></ul>
<h2>3. Feedback</h2><p>Fourteen days after a conference ends, everyone registered receives one email asking for feedback: a score from 0 to 10 and, optionally, comments. Feedback stays open for fourteen days. Feedback is used only to improve future events. We publish the overall Net Promoter Score, never individual answers.</p>
<h2>4. Deletion of personal data</h2><p><b>Twenty-eight days after a conference ends, all of its personal data is deleted automatically</b>: registrations, contact details, attendance records, conference papers and their files, feedback answers, unissued certificate drafts, and the email log entries about them. Registration links stop working.</p>
<p>What remains is only: the number of people who registered and attended, the number of papers, the Net Promoter Score, and the list of papers that went on to be published in an ACRI journal (these are public articles). Certificates already issued remain in the register of documents, so that their holders can prove them at <a href="/verify/">/verify/</a>.</p>
<h2>5. Certificates</h2><p>Attendees recorded as present receive a Certificate of Participation, and presenting authors a Certificate of Presentation, under the <a href="/policies/certificates-and-recognition/">Certificates and Recognition</a> policy.</p>
<h2>6. Conduct and safeguarding</h2><p>Everyone at an ACRI Journals event is expected to treat others with respect; harassment and discrimination are not tolerated, and organisers may ask anyone who behaves so to leave. Events involving school students follow the <a href="/policies/child-safeguarding/">Child Safeguarding policy</a>. Concerns can be raised with the organisers or at <a href="mailto:${E}">${E}</a>.</p>
<h2>7. Cancellation</h2><p>If a conference is cancelled, everyone registered is told by email. Its data is deleted on the same schedule as above.</p>` },

// ================================================================== Governance & operations
{ slug: 'policy-governance', group: 'Governance & operations', title: 'How These Policies Are Made and Changed', summary: 'Who approves policies, how they are reviewed, and how changes are announced.', html: `
<ul><li>Policies are proposed by the Controller of Journals, the Editors-in-Chief or JSAM, consulted on with the Editors-in-Chief, and approved by the President of ACRI.</li>
<li>All policies are reviewed at least once a year, and whenever the law, COPE guidance or indexing criteria change.</li>
<li>Each change raises the version number. The current version and its effective date are shown on <a href="/policies/">/policies/</a> and in the downloadable PDF of all policies.</li>
<li>Significant changes are announced on the website and to editors at least 14 days before they take effect, unless the law requires otherwise. Manuscripts already submitted are handled under the policies in force when they were submitted, unless the new policy is more favourable to the author.</li>
<li>Hosted journals follow these policies and may add their own, provided they do not conflict.</li>
<li>Questions or suggestions: <a href="mailto:${E}">${E}</a>.</li></ul>` },

  ];
}
