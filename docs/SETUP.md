# ACRI Journals: Setup and Operations Guide

Allow about 90 minutes for the first setup. Do the steps in order.

---

## 0. Domain, publisher and email addresses

- **Website:** `https://acriindia.org.in`.
- **Publisher (shown on every journal, and required by ISSN India and DOAJ):** Ahmedabad Centre for Research and Innovation. Fill in `config/site.json`:
  - `publisherAddress`: the full postal address in India.
  - `publisherCity`, `publisherState`, `publisherPin`.
  - `publisherPhone`.
  - `issnApplicant`: the person named on the ISSN form.

  The ISSN checklist stays red until these are filled in.
- **Fees:** set `fees.confirmed: true`, with `apc: 0` if the journals are free to publish in. The site and policies then say "no fees of any kind", which DOAJ requires to be stated explicitly.
- **Email** (domain `journals.acriindia.org`; verify it in ZeptoMail **and** Brevo):

| Address | Used for |
|---|---|
| `controller@journals.acriindia.org` | **Journal office for every journal.** Receives new-submission alerts, final files, proof responses, replies to notifications and general enquiries. Shown on every journal page. |
| `editor@journals.acriindia.org` | **The single address for all editors.** Decisions, reviewer invitations and appointment letters are sent from it, and replies come back to it. Your team routes each message to the right editor. |
| `no.reply@journals.acriindia.org` | Account emails (verification, password reset) |
| `<journal>-no-reply@journals.acriindia.org` | Journal notifications (submission received, proofs, published). Replies go to controller@. |
| `privacy@`, `grievance@` | Named in the privacy policy |
| `ethics@journals.acriindia.org` | **ACRI Research Ethics Committee.** Case notices, requests to authors and signed decision letters come from it; replies come back to it. |
| `jsam@journals.acriindia.org` | **JSAM.** Signed admission and monitoring decisions come from it; journals reply to it. |

## 1. GitHub repository

1. Create a repository, for example `acri-india/acri-journals` (private is fine), and push this folder to it.
2. Create a **fine-grained personal access token** (GitHub → Settings → Developer settings):
   - Repository access: only `acri-journals`
   - Permissions: **Contents: Read and write**, **Actions: Read**
   - You will paste it into Apps Script as `GITHUB_TOKEN`.

## 2. Cloudflare Pages

1. Cloudflare dashboard → Workers & Pages → Create → Pages → **Upload assets** (Direct Upload). Name the project **`acri-journals`**.
2. Create an API token with the **Cloudflare Pages: Edit** permission. Note your **Account ID**.
3. In GitHub → repo → Settings → Secrets and variables → Actions, add:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
4. Push any commit. The **Build and deploy ACRI Journals** action should go green.
5. Pages project → Custom domains → add `acriindia.org.in`. Add a redirect rule from `journals.acriindia.org/*` to `https://acriindia.org.in/$1`.

## 3. Editorial Management System (Apps Script)

1. Create a Google Sheet named **ACRI Journals — EMS**, using the account that should own the system (for example president@acriindia.org).
2. Extensions → Apps Script. Create one script file for each file in `apps-script/` (00_Config … 09_Setup) and paste in its contents.
3. Project Settings → tick **Show "appsscript.json"** → replace its contents with `apps-script/appsscript.json`. This enables the Drive API advanced service, which converts .docx files to PDF for reviewers.
4. Run **`setup()`** once and approve the permissions. This creates the tabs, the Drive folder, the two journals and the triggers (daily reviewer reminders, plus a production watcher every 10 minutes).
5. Project Settings → **Script properties**. Add:

| Property | Value |
|---|---|
| `GITHUB_TOKEN` | the token from step 1 |
| `GITHUB_REPO` | `acri-india/acri-journals` |
| `ZEPTO_TOKEN` | ZeptoMail Send Mail token (step 4) |
| `ZENODO_TOKEN` | Zenodo token (step 5) |
| `ZENODO_SANDBOX` | `true` while testing, `false` when live |
| `ZENODO_COMMUNITY` | `acri-journals` (optional) |
| `MAIL_PROVIDER` | `auto` (ZeptoMail, falling back to Gmail when ZeptoMail is not set up or fails), `gmail` (always Gmail), or `zepto` (no fallback) |
| `ADMIN_EMAILS` | `president@acriindia.org` (comma-separated; these become admins when they register) |
| `BREVO_KEY` | Brevo API key, for newsletters and campaigns (step 4b) |
| `CONTROLLER_EMAIL` / `EDITORS_EMAIL` | already defaulted to controller@ / editor@journals.acriindia.org |

   `setup()` already sets defaults for `SITE_URL`, `MAIL_DOMAIN`, `SYSTEM_FROM`, `ZEPTO_HOST` and `GITHUB_BRANCH`.

6. Run **`selfTest()`** and read the log. Every line should be OK.
7. **Deploy → New deployment → Web app.** Execute as: *Me*. Who has access: *Anyone*. Copy the `/exec` URL.
8. Paste that URL into `config/site.json → apiUrl`, then commit. The build injects it into the portal and the newsletter form.

   When you change the Apps Script code later, use **Deploy → Manage deployments → Edit → New version**. This keeps the same URL.

## 4a. ZeptoMail (workflow emails only)

1. Create a Mail Agent named "ACRI Journals" and select the **India** data centre. The API host is `api.zeptomail.in`.
2. Add and verify the domain **journals.acriindia.org** (SPF + DKIM).
3. Copy the **Send Mail token** into `ZEPTO_TOKEN`.
4. Portal → Admin → Overview → **Send me a test email**.

ZeptoMail's terms allow **transactional emails only**. Newsletters, calls for papers and outreach must not go through it, or Zoho will block the account. That is why campaigns use a separate provider.

## 4b. Campaign sending (newsletters, calls for papers, outreach)

Campaigns go through ZeptoMail by default (`CAMPAIGN_PROVIDER` = `zepto`). Optionally create a second ZeptoMail Agent for campaigns and set its token as `ZEPTO_CAMPAIGN_TOKEN`. ZeptoMail's terms bar bulk marketing mail; if the account is warned or blocked, set `CAMPAIGN_PROVIDER` = `brevo` and follow these steps:


1. Create a Brevo account and verify the domain **journals.acriindia.org** (DKIM + DMARC).
2. Settings → SMTP & API → create an API key → set it as `BREVO_KEY`.
3. Admin → Email & campaigns → create a campaign → **Send test to me**.

Every campaign email carries:
- a one-click **unsubscribe** (also as `List-Unsubscribe` headers, which Gmail and Yahoo require);
- a link to the **email preferences** page, where people can resubscribe or leave every list.

Unsubscribed addresses are never emailed again and are not re-added by imports. Only add contacts who have agreed to hear from you: record the consent source when importing. Brevo's free plan has a daily sending cap, so upgrade for large lists.

If you would rather use **Zoho Campaigns**, the sending code is in one function (`campaignSend_` in `11_Mailing.gs`) and can be swapped.

## 5. Zenodo (DOIs)

- When the EIC **accepts** a manuscript, the system creates a Zenodo draft and **reserves a DOI**. The DOI is printed on the article page and the PDF.
- After **publication**, the admin clicks **Register DOI on Zenodo**. The system uploads the final PDF, adds full metadata with a link back to the article page, and publishes the record. The DOI then resolves.
- **Test first on the sandbox.** Create an account and token at sandbox.zenodo.org with the scopes `deposit:write` and `deposit:actions`, and keep `ZENODO_SANDBOX=true`. Sandbox DOIs are not real.
- **For live DOIs,** use an ACRI institutional zenodo.org account, create the token, and set `ZENODO_SANDBOX=false`. Optionally create a Zenodo community called `acri-journals` and set `ZENODO_COMMUNITY`.
- Zenodo DOIs use Zenodo's prefix (`10.5281/zenodo.…`). If ACRI later joins Crossref for its own prefix, the metadata is already in place.

## 6. People, roles and the editorial team

1. Register at `/portal/` with an address listed in `ADMIN_EMAILS`. That account becomes admin. Admin → People only controls the admin flag and disabled accounts.
2. **Editorial roles are appointments.** Go to Admin → **Editorial team**, choose the journal, and appoint people as **Editor-in-Chief** (as many as you need), **Senior Editor**, **Editor** (with an optional title such as "Associate Editor — Finance") or **Editorial Board Member**. Each appointment has a start and end date.
3. The person receives an appointment letter from `editor-<journal>@`. If they have no account yet, it includes a set-password link. They open the **Editorial Agreement** and sign it electronically by typing their name.
   - The agreement covers role, term, duties, confidentiality, conflicts, ethics, AI, data protection, termination and governing law.
   - Their access starts only after they sign. A signed PDF is emailed to them and copied to the editorial office, and they appear on the journal's board page automatically.
   - Unsigned appointments get one reminder after 7 days.
4. **Term end:** reminders go out 30 and 7 days before. On the end date, access closes automatically, a **Certificate of Editorial Service** (PDF) is emailed, and the board page updates.
   - **Renew** sends a new agreement for the next term.
   - **End** closes the term early: either a normal ending with a certificate, or a removal for breach without one.
5. EICs can appoint Senior Editors, Editors and Board members for their own journal. Only admins appoint EICs.
6. Honorary names without portal access go in Admin → Journals → *Extra people on the board page*.

| Role | What they do |
|---|---|
| **Author** | Everyone. Submits, tracks status, revises, uploads final files and approves proofs. |
| **Reviewer** | No account needed: they work from the secure link in their invitation. They view the manuscript in a viewer that does not allow downloads, then score and recommend. |
| **Editorial Board Member** | Listed on the board page. Can be assigned as handling editor and invited to review. |
| **Editor** (handling or associate editor) | Handles assigned manuscripts: invites and chases reviewers, and recommends a decision. |
| **Senior Editor** | Sees the journal's whole queue, assigns handling editors and invites reviewers. |
| **Editor-in-Chief** (one or more) | Everything a Senior Editor can do, plus desk rejections and final decisions. |
| **Admin / Editorial Office** | Runs the technical check, production, publication and DOI registration. Manages journals, issues and roles. |

## 7. The editorial workflow

```
Author submits ─▶ Technical check (office) ─┬─▶ returned to author ─▶ resubmits
                                             └─▶ EIC screening ─┬─▶ desk reject
                                                                └─▶ handling editor ─▶ reviewers (≥2)
  ◀── Decision by EIC: Accept / Minor revision / Major revision / Reject (reviewer comments sent anonymously)
Accept ─▶ DOI reserved ─▶ author uploads final .docx + figures ─▶ office clicks "Send to production"
       ─▶ GitHub Action converts Word → web article + PDF (2–4 min) ─▶ author gets proof links
       ─▶ author approves ─▶ office publishes (volume/issue or New Online) ─▶ "Register DOI"
```

Manuscript IDs follow the existing IJBMRS format: `IJBMRS-2026-020`. IJBMRS numbering for 2026 continues from 020, because 019 was the last number in the old system. Change this in Admin → Journals → *Next manuscript number*.

## 8. The article standard (what authors submit, what readers get)

- **Authors submit:** the anonymised manuscript (.docx from the template), a title page (.docx) and figures as separate files of at least 300 dpi. The templates are at `/downloads/`, and the full guidelines are at `/for-authors/`.
- **The converter reads Word styles:**
  - *Title* and *Heading 1/2/3* for structure.
  - "Key Points", "Abstract" (with bold labels), "Keywords:" and "References" (a numbered list).
  - "Figure N." captions under images and "Table N." captions above tables.
  - Superscript citation numbers, which become links to the references.
  - Word equations, which become MathML.
- **Images:** the separately uploaded high-resolution figure wins over the image embedded in Word. Each figure becomes a 2400 px WebP for print and "View large", plus a 960 px WebP for the page.
- **Web article:** JAMA-style layout with section navigation, Key Points, structured abstract, figure lightbox, "Cite this" in 7 formats with .bib and .ris files, Article Information and linked references.
- **PDF of record:** A4. The first page has the journal header, an article info column and the abstract box. The body is set in two columns of Lora 9.6 pt. Figures span both columns, tables use three rules, and a running footer carries the citation, DOI and page numbers. It is generated from the same source as the web page, so the two always match.
- **Fixing an article after conversion:** Manuscript → Production → **Edit article source**. Edit `article.json` or `body.html` and save. The site rebuilds automatically.

## 9. Back issues (IJBMRS Vol. 1 and Vol. 2, IJELF)

**IJBMRS Volume 1, Issue 1 (December 2025)** is already set up as an issue. Add Volume 2 in Admin → Issues, and tick "Don't send the new-issue email" for back issues.

There are two ways to add the papers, both in Admin → **Back issues**:

1. **One by one:** fill in the form and upload the original PDF, which stays the PDF of record. The form asks for:
   - title, authors and affiliations, abstract and keywords;
   - volume, issue, the **original publication date**, and pages;
   - the old DOI, if any.

   You can also upload the Word file, which gives the article a full-text web page like new articles. You can edit any article later from the same screen.
2. **In bulk:** paste a CSV (template at `/downloads/back-issues-template.csv`, or `legacy/ijbmrs-template.csv`) with one row per paper. The `pdf` column can point at the existing `files.ijbmrs.org` link.

**New DOIs for old papers:** after an article is live, click **Register new DOI**. Zenodo mints a DOI with the **original publication date**. If the paper already had a DOI, it is recorded on the new DOI as the same work (DataCite `IsIdenticalTo`) and shown on the article page as "Original DOI". Before you do this for papers that already have a working DOI, read the note in the summary: two DOIs for one article is discouraged.

**Old websites:** add Cloudflare redirect rules:
- `ijbmrs.org/*` → `https://acriindia.org.in/journals/ijbmrs/`
- `ijelf.acriindia.org/*` → `.../journals/ijelf/`

Keep `files.ijbmrs.org` online until Google Scholar has re-indexed. Then add the site in Google Search Console, submit `/sitemap.xml`, and send the Google Scholar inclusion request.

## 9b. Email automations

Admin → Email & campaigns → **Automations**. Each journal, plus the network, can turn these on or off at any time:
- new-article alerts;
- new-issue alerts;
- a digest every N days;
- a **recurring campaign**, such as a call for papers every 14 days until a deadline;
- reviewer reminders.

## 9c. Partners

Organisations apply at `/portal/#/partner-apply`, which is linked from `/partners/` and the About page. Approve or reject them in Admin → **Partners**: they get an email, and approved partners appear on `/partners/`. You can also add partners directly.

## 9e. Journal logos

Each journal shows its own logo alongside "An ACRI | JOURNALS publication": in the journal header, on the About page, in the menus and cards, on the PDF header and in emails. The IJBMRS and IJELF logos are installed. A **new journal automatically gets a logo** in the same globe-and-laurel style, in its own colour, built from its code and full name. To replace it, upload a transparent PNG or an SVG in Admin → Journals → Logos (full logo, emblem only, and optionally white versions). "Use generated" switches back.

## 9f. ISSN & indexing readiness

Admin → **ISSN & indexing**. Each journal gets live checklists for:
- **ISSN India** (NSL, CSIR-NIScPR rules);
- **DOAJ** (COPE/OASPA/WAME Principles v5);
- **Google Scholar**;
- **Web of Science (ESCI)**;
- **Scopus**.

Items marked "auto" are checked from real data: board size and completeness, institutional (non-Gmail) emails, members abroad for "International" titles, articles in the first issue, publisher address, fees, DOIs, abstracts, skipped issues. You tick the rest yourself.

**ISSN workflow:** Not applied → **Ready to apply** (set automatically each morning when every required item passes; admins are emailed) → Applied → EB verification mails sent → Provisional ISSN → Confirmed.
- **ISSN application pack:** every field of the ISSN India online form, prefilled with copy buttons. It also lists the enclosures to post, and drafts the email to the ISSN office with the board's institutional profile links.
- **Mark as applied:** every board member is emailed to expect a verification email from the ISSN office and to answer it within 3 days.
- **Provisional ISSN:** enter the number and it appears on the website and PDFs. When the next issue is published, admins are emailed the confirmation letter to send.

**Board details ISSN India needs:** designation, department, institution, full postal address, institutional email and a profile link on the institution's website. Collect these in the appointment form or ask editors to complete their profile. They appear on the Editorial Board page. Note that ISSN India does not accept students or research fellows on the board of a scholarly journal. Management roles such as Chairperson are listed separately under "Publisher & journal management".

**IJELF (new, no ISSN):** an online ISSN can only be requested after the first issue is published with at least 5 original articles (10 for an annual journal), and with at least 5 complete board members, some of them abroad because the title is "International". **IJBMRS (has e-ISSN 3139-115X):** inform ISSN India of the new website URL and publisher details from controller@, because the checklist requires it.

## 9d. Policies

There are 28 policies at `/policies/`, in `build/policies.mjs`: privacy (DPDP Act 2023), terms, cookies, email, accessibility, disclaimer, open access, copyright, peer review, fees, archiving, advertising, partnerships, ethics (COPE), plagiarism, AI, authorship, conflicts, research ethics, data, corrections, appeals, and editorial independence. **Have a lawyer review the privacy policy, terms and fees policy before launch.** Bump `policyVersion` and `policyEffective` in `config/site.json` whenever you change them.

## 10. Adding a new journal

Admin → Journals → **Add a new journal**. Fill in the slug (URL), code, name, colour, ISSN, frequency (Monthly, Bi-monthly, Quarterly and so on), scope, subjects and article types, then save. Its `<slug>-no-reply@` and `editor-<slug>@` addresses are created automatically, as are its email list and automations. Appoint its editors in Editorial team. The journal's website appears in about 3 minutes, and it shows up in the submission form straight away.

## Costs

GitHub, Cloudflare Pages, Apps Script and Zenodo are free at this scale. ZeptoMail is pay-as-you-go: it bills per email credit, and journal workflow volumes are small. Brevo's free tier covers small lists, and larger campaigns need a paid plan.

## Contact messages (journal office and Editors-in-Chief)

The website has a contact form at `/contact/` (linked from every journal's About and Editorial Board pages and the footer).
Messages are stored in the **Messages** sheet and handled in the portal under **Admin → Messages**. They are not emailed.
Admins (the journal office) see every message; an Editor-in-Chief sees messages addressed to the EIC of their own journal.
The office can pass a message to the EIC. Replies typed in the portal are emailed to the sender, and the dashboard shows a banner when new messages arrive.
Run `setup()` once after updating the code so the Messages sheet is created.

## Admin → Settings

Every connection key (GitHub, ZeptoMail, Zenodo, Brevo, addresses, admin emails, website address) and the public website details
(publisher, address, phone, home-page text, fees, grievance contacts) can be changed in the portal under **Admin → Settings**.
Keys are write-only: after saving, the portal shows only whether a key is set and its last four characters.
Website details are written to `config/site.json` in GitHub, which rebuilds the site. "Run connection checks" runs `selfTest()`.

## Letters, notices, certificates and email (Admin → Letters & email)

- **Signatories:** add the Chairperson / President with a signature image (PNG). The first active signatory signs certificates.
- **Letterhead letter / notice:** write, preview on the ACRI Journals (or a journal's) letterhead, then save: it gets a reference number (ACRIJ/2026/LTR/001), is stored in Drive (Letters & Certificates) and downloaded as PDF.
- **Write an email:** to anyone, from the journal office, editors or system address, with files and letters from the register attached, signed by a signatory.
- **Certificates of publication:** made automatically for every author when an article is published, attached to the "published" email, downloadable by authors in the portal and by admins for any article (including back issues).
Run `setup()` after updating so the Signatories, Letters, Certificates and SentMail sheets are created.

## Moving an existing editorial board across (Admin → Editorial team)

Paste the members as CSV (header row first) under "Bring across your existing editorial board" and choose how long the links stay valid (24 hours to 14 days).
Each member gets a personal link to confirm their board-page details, set reviewing preferences (days per review, reviews at a time), choose a portal password and sign the agreement.
Expired links show a clear message; use Resend to issue a new link with a fresh validity period.

## Board members (Editor tools)

Board members get "Editor tools": letters on their journal's letterhead ("From the desk of …", signed with their own signature), their letters register, recommendations of authors / reviewers / board members / papers (reviewed by the office in Editorial team → Recommendations), and their signature.
Reviewing preferences are respected when editors invite reviewers (pause dates and maximum reviews at a time), and each reviewer's due date follows the days they chose.

## AES (ACRI Editorial System) 2.0.0

The editorial backend and portal are called AES. The version is in `apps-script/00_Config.gs` (AES.VERSION) and shown in the portal footer.
Errors carry codes (AES-AREA-NUMBER) explained at /aes/errors/ (source: config/aes-errors.json). System faults also get a reference such as E261124-7KQ2A and are listed in Admin → Settings → Error log (the Errors sheet).

## Board onboarding links

Invite with just an email and role (Editorial team → Appoint, or the CSV import). The person fills in their own name, photo, details, reviewing preferences, signature and password from their personal link.
Use "Copy link" or "WhatsApp" on a pending appointment to share the link yourself. Photos are published to the board page (content/people/).

## ACRI One (level 1)

ACRI One is the name of the account people use in AES. The page /one/ explains it and links to sign-in.
For now ACRI One lives at https://acriindia.org.in/one/ (no separate subdomain). A dedicated address such as one.acriindia.org.in can be added later, when real single sign-on is built.

## Explainer pages
/how-it-works/ (the life of a paper), /aes/ (what AES is, what it does for each role, privacy and security, release notes) and /one/ (ACRI One) are built by build/build.mjs and linked from the footer. Add a row to the "Versions" table in aesPage() with each new AES release.


## AES 2.1: Ethics Committee, JSAM, Strategist, Controller of Journals and signatures

### Installing the update
1. Paste the two new files `apps-script/21_Committees.gs` and `apps-script/22_Jsam.gs` into the Apps Script project, and replace every other file (or paste `apps-script-single/Code.gs` into the single `Code.gs`).
2. Run **`setup()`** once. It adds four sheets (CommitteeMembers, EthicsCases, JsamCases, JsamLog), new columns (Sessions → `scope`, Signatories → `office`, `userId`) and the defaults `ETHICS_EMAIL`, `JSAM_EMAIL` and `COMMITTEE_EMAIL_DEFAULT`. It also re-creates the triggers; the daily one now adds newly confirmed board members to both committees.
3. **Deploy → Manage deployments → Edit → New version** (same URL).
4. Push the repository to GitHub. The website gets `/jsam/`, `/verify/`, the Ethics Committee and JSAM policies, and the JSAM notice on journal pages.
5. In Zoho Mail, create the mailboxes (or aliases) **ethics@** and **jsam@** on `journals.acriindia.org`, so replies reach someone. ZeptoMail can send from them already, because the whole domain is verified.
6. After changing any file in `apps-script/`, run `npm run gs:single` to rebuild `apps-script-single/Code.gs`.

### Roles
| Role | Where it is given | What it can do |
|---|---|---|
| **Controller of Journals, ACRI** | Admin → Editorial team → *ACRI Journals: Management team* → role "Controller of Journals" | The administrative office: technical checks, production, publication and DOIs, issues, back issues, editorial teams (not EICs), journal settings, indexing, email, messages, letters and certificates, partners, the Ethics Committee's paperwork. Signs letters and certificates. **Cannot:** change Settings or People, appoint EICs or management, decide on manuscripts, add journals, or take JSAM actions. |
| **Strategist** | Same place, role "Strategist" | Growth: network statistics, ISSN & indexing, the hosting pipeline (view), email campaigns, partners. **No access** to manuscripts, reviews or reviewer identities. |
| **Admin** | ADMIN_EMAILS | Everything, as before. |

Both appear on the public Management page once they accept their appointment.

### Signatures (President of ACRI and Controller of Journals)
Admin → Letters & email → **Signatories**: add the **President of ACRI** and the **Controller of Journals** with the office selected and their ACRI One email. Each can then upload their own signature PNG in **Profile → My signature**; an admin can also upload it for them in Signatories (the person's own upload is used first).
- Letters and certificates of publication are signed by the **Controller of Journals** by default (the President can be chosen instead).
- **Ethics Committee decisions** are signed by the Chair or Member Secretary and the Controller of Journals (by the Controller and the President while no Chair is named).
- **JSAM decisions** are signed by the Controller of Journals and the President of ACRI.
- Every document carries a reference (ACRIJ/2026/EC/001, ACRIJ/2026/JSAM/001…) that anyone can check at **/verify/**.

### ACRI Research Ethics Committee
- **Members:** automatic. Every confirmed (signed, in-term) EIC, Senior Editor, Editor and Board Member of ACRI's own journals. Admin → **Ethics Committee** → *Members*: name a **Chair** and a **Member Secretary**, and switch each member's new-case emails on or off. **Until a Chair or Member Secretary is named, the admin records the committee's decisions.**
- **Cases come from:** a reviewer ticking *"needs an additional go-ahead from the Ethics Committee"* in their report; an editor or the office using *Refer to the Ethics Committee* on the manuscript page; or a researcher applying at **Ethics → Apply for approval of a study** (for minimal-risk studies, before data collection).
- While a manuscript's case is open, it **cannot be accepted, sent to production or published**. Review, revisions and rejection carry on.
- The committee can ask the author for documents (sent from ethics@); the author uploads them and replies in the portal; members comment and recommend; the Chair or Member Secretary issues the decision: Approved, Approved with conditions, Ethics review not required, Changes or documents required, Not approved. The signed PDF goes to the author (and the editors) from ethics@.
- The committee does **not** review clinical trials or biomedical/health research, which need an ethics committee registered under the New Drugs and Clinical Trials Rules, 2019.

### JSAM (Journal Standards, Admissions and Monitoring Committee)
- **Its own portal:** `https://acriindia.org.in/jsam/`, with its **own sign-in**. A JSAM session works only in JSAM, and the normal portal session cannot take JSAM actions. Admins open it from Admin → JSAM.
- **The JSAM Administrator** is the only person who takes JSAM actions. Set the account in Admin → Settings → Committees → `JSAM_ADMIN_EMAIL` (blank = the first address in Admin emails).
- **Members:** automatic, from the confirmed boards of ACRI's own journals; **private** (never shown on the website or to journals). Members do not see cases about a journal they serve on. The JSAM Administrator can switch their new-case emails on or off, or take someone out (JSAM → Members).
- **Admission:** every new journal needs a JSAM admission first. Hosting applications open an admission case automatically; for a new ACRI journal, open an admission case in JSAM. Admin → Hosted journals / Journals then lets you create the journal only against an admitted case.
- **Monitoring actions:** Notice of Concern (private), Under review, Submissions paused, Suspended, Delisted, Reinstate, Close. The journal's EIC and Journal Admin (or the journal office if there are none) get the signed letter from jsam@ and can reply or appeal in the portal (Journal admin → JSAM notices). The journal's pages show a notice for Under review, Paused, Suspended and Delisted; **published articles are never removed**. Every step is kept in the JSAM log.
- The old *Suspend* button in Hosted journals is gone: suspension is a JSAM action now. (The old suspension hid the journal *and its articles* from the website; JSAM suspension keeps the articles online.)

### Letters of Appointment, the Ethics Committee page and the policies PDF
- **Letter of Appointment:** when anyone signs an appointment (EIC, Senior Editor, Editor, Board Member, Journal Admin, Management team, Strategist, Controller of Journals), AES issues a signed Letter of Appointment on letterhead (ACRIJ/2026/APT/…) that lists the role's responsibilities, and attaches it to the welcome email with the agreement. The same responsibilities are listed in the agreement itself. Letters are signed by the Controller of Journals; EIC and management appointments are co-signed by the President of ACRI. For people appointed before this update, use **Issue letter** on their row in Editorial team. The wording of each role's responsibilities is in `ROLE_DUTIES` in `apps-script/10_Team.gs`.
- **Public Ethics Committee page:** `/ethics-committee/` lists the Chair, the Member Secretary and every member by name, designation and institution (no emails), with an *Apply for ethics approval* button. AES writes `content/ethics-committee.json` to GitHub whenever the membership changes (and checks daily), so the page updates itself.
- **All policies in one PDF:** `/downloads/ACRI-Journals-Policies.pdf` (cover, contents and every policy), linked from `/policies/`, each policy page and the footer. The GitHub Action renders it with the article PDFs and only re-renders it when a policy changes.

### Organisation map (/organisation/)
A public, clickable chart of ACRI Journals: ACRI and its President, the Controller of Journals with the editorial office, the Strategist, the management team, the independent Ethics Committee and JSAM, every journal and its editorial team, and reviewers and authors. Clicking a box opens what the role does, who appoints it, who it reports to, its term, and who holds it now (JSAM members are not named). The responsibilities come from `ROLE_DUTIES` in `apps-script/10_Team.gs` (the same text as the agreements and Letters of Appointment); the other boxes are described in `build/org.mjs`. Linked from the footer and the Management page.

## Platform overview and technical handbook

- **/platform/** — "How ACRI Journals works": the public, plain-language overview. It is in the header menu ("How it works") and in the sitemap.
- **/handbook/** — the technical handbook: architecture, services, repository map, every AES module, every sheet and column, every API action, every setting (names only), roles, workflows, email templates, triggers, the deploy pipeline and a step-by-step rebuild-from-zero runbook, plus SEO tools (links to Search Console, Bing, Rich Results, PageSpeed and a page-by-page audit of the built site). The reference parts are generated from the code at every build (`build/handbook.mjs`), so they never go out of date.
  - It is **unlisted**: not in any menu, not in the sitemap, `noindex` meta and `X-Robots-Tag: noindex, nofollow` header. It is deliberately **not** listed in robots.txt, which would advertise it. Anyone with the link can still open it, so never put secrets in it.
  - If this project's history is ever lost, give the content of /handbook/ to a developer or an AI assistant to continue from there.
- Search-engine verification: add `"googleSiteVerification": "<code>"` and/or `"bingSiteVerification": "<code>"` to `config/site.json` to put the meta tag on every page.

## AES 2.2: conferences, certificates and search insights

**Update steps**
1. Replace the Apps Script code with `apps-script-single/Code.gs`.
2. In the Apps Script editor: Project Settings → tick "Show appsscript.json in editor". Open `appsscript.json` and add `"https://www.googleapis.com/auth/webmasters.readonly"` to `oauthScopes` (or paste the file from `apps-script/appsscript.json`).
3. Run `setup()` once and approve the new permission. It adds the sheets Certs, Conferences, ConfRegs, ConfPapers, ConfFeedback and SearchTerms.
4. Deploy → Manage deployments → edit → New version (the URL stays the same).
5. Search Console: add the Google account that owns AES as a user of the property (restricted is enough). If the property is not `sc-domain:<your domain>`, set Admin → Settings → Search.

**Certificates** (Admin → Certificates): drafts are made automatically for peer reviews, publications and conferences. Preview, download a preview PDF, correct the name/email, then Issue: reference number, PDF on the letterhead, /verify/, email with the PDF. Issued certificates can be resent or revoked.

**Conferences** (Admin → Conferences): create, publish (the page appears at /conferences/<slug>/ after the site build), see registrations, mark attendance, export CSV, accept papers and send them to the linked journal as draft submissions. Automatic: certificate drafts the day after; feedback email at +14 days; deletion of all personal data at +28 days (totals, NPS and published papers remain). Authors submit papers at /portal/#/conferences.

**Search insights** (Admin, Controller, Strategist → Search insights): Google searches, clicks, landing pages, opportunities, countries, devices; and what visitors type in the site's search box.

## AES 2.3: Editorial Fellows

Students can be appointed to any journal as **Editorial Fellows** (Admin → Editorial team → role "Editorial Fellow (student)"). Editors-in-Chief, the Controller of Journals and the admin can appoint them.
- Term: up to one year, renewable. For students under 18, tick "under 18" and confirm the written consent of a parent and the school (keep the forms). Under-18 fellows appear on the website with name, level and school only.
- On a manuscript page, editors use the **Editorial Fellows** panel to ask a fellow to assist and to read their notes. The fellow sees only the anonymised manuscript and figures, and returns an 8-point checklist, a summary, notes and reviewer suggestions (portal → My fellowship tasks). Fellows cannot open any other editorial screen, never see authors or reviews, and take no part in decisions or in the committees.
- After pasting the new Code.gs, run `setup()` once (adds the FellowTasks sheet and three columns to Appointments).

## AES 2.4: applications to join an editorial team

- Every journal has a public page **/journals/<slug>/join/** (linked from its Editorial Board page, from /join/ and from the footer) where people apply as **Editorial Board Member**, **Reviewer** or **Editorial Fellow (student)**. Board applicants must give a profile link or ORCID and a CV (PDF); students under 18 must give a parent/guardian and a school contact.
- Applications appear in **Admin → Applications** for the journal's EIC, Senior Editors, the Journal Admin (hosted journals) and the office, with an email to the EIC for each new one. Shortlist, decline (polite email, optional personal message) or accept:
  - board member / fellow → the normal appointment and agreement, prefilled from the application (Senior Editors can shortlist but only the EIC, Controller or admin can appoint);
  - reviewer → added to the journal's **reviewer pool**, shown to editors in the "Invite a reviewer" box.
- At the top of Admin → Applications, each journal chooses which positions are open (saved to journal.json; the Join page updates after the next build).
- Applications that are not accepted are deleted with their CV 12 months after the last change (daily job). Run `setup()` once after pasting the new Code.gs (adds the BoardApps sheet).
- **Invite someone** (Admin → Applications): name, email, position, and who signs the email: the Editor-in-Chief (EIC or office), the Editorial Office, or the President of ACRI (admin and Controller only; set the President up in Letters & email → Signatories). Replies to the invitation go to whoever signed. The person gets a personal link (14–60 days) that opens the Join form filled in; a CV and statement are optional for them. Tick "appoint as soon as they reply" to send the appointment (or add the reviewer to the pool) automatically. Invitations can be resent or cancelled; they are deleted after 12 months.
- **Positions** can each be *On the website*, *Private link only* (hidden; works with the journal's private link, which you copy from the same screen and can replace with "New link") or *Closed*. The private key is kept in Script Properties (JOINKEY_<journal>), never in the repository. Invitations work in every mode.

## AES 2.5: Send securely through ACRI SEF

1. Get an SEF API key for "ACRI Journals" from ACRI SEF (it arrives once, through a confidential SEF message).
2. Admin → Settings → **Secure file sending (SEF)** → paste it into *SEF API key*. Leave *SEF API address* empty unless SEF tells you otherwise.
3. Admin → **Send securely** → *Check the connection*.

Then:
- **Editors** (handling editor, Senior Editor, EIC) see **Send securely** on each manuscript page: pick the manuscript's files and/or add files from the computer, enter recipients (up to 50), choose work file or confidential, expiry, download and identity check, and send. The office can do the same from Admin → Send securely for anything, including registered letters, certificates and decisions by their reference number.
- Encryption happens in the sender's browser (AES-256-GCM, SEF's format); AES and Google only ever relay ciphertext. SEF emails each recipient a personal link from sef@journals.acriindia.org naming ACRI Journals as sender.
- Each message is listed where it was sent from, with **Who has opened it?** and **Withdraw** (the link stops working and SEF deletes the files). Sending and withdrawing are recorded in the manuscript's history (not visible to authors).
- Run `setup()` once after pasting the new Code.gs (adds the SefMessages sheet).

## AES 2.6: Zenodo publishing, admin access, act as someone, My documents

Paste the new Code.gs, **run `setup()` once** (it adds the `resignation` column to the Appointments sheet; nothing else changes), then deploy a new version. Check that Settings → Zenodo → Mode is `false` (real DOIs).

- **DOIs:** after you press Publish, AES registers the DOI by itself within about 15 minutes (PDF uploaded, details added, record published and confirmed). Articles already published whose Zenodo record is still a draft are picked up by the same job. If Zenodo refuses, the manuscript page shows Zenodo's reason and the next try; **Try Zenodo again now** retries at once. After 12 failed tries AES stops and emails the admins.
- **Certificates of Publication** are issued and emailed to every author as soon as the DOI is registered (Settings → Zenodo → Certificates of Publication = `true`). The office can still view, resend or revoke them.
- **My documents** (on everyone's dashboard): certificates; the Publishing Licence and Author Agreement for each published article; signed agreements and letters of appointment.
- **Admins have full access**, including JSAM (Admin → JSAM ↗, no separate sign-in needed) and the Ethics Committee.
- **Act as someone:** Admin → People → *Act as*. Up to 2 hours; a red banner shows who you are acting as, with *Return to admin*. Everything you change is recorded under your name (Admin → People → Act-as log). You cannot act as another admin, sign for anyone, accept letters of appointment, or change their password or email.
- **Send securely** now also appears on each letter and issued certificate, and in the email composer (*Send securely through SEF instead*).
- **Policy exemptions:** if one of our own rules blocks an action (publishing while a manuscript is with the Ethics Committee, while JSAM has suspended the journal, before a hosted journal meets the ISSN India requirements, or inviting a reviewer who asked not to be invited), an admin can still go ahead, but only after typing the reason. The rule, the reason, who and when are kept on the manuscript and in its history, logged in JSAM, emailed to JSAM, and shown in JSAM's article record.
- **JSAM article record** now also shows the policy exemptions, the Ethics Committee's full record (why it was referred, what the authors said, the discussion, recommendations and the decision), what the authors declared at submission, and the authors' own account.
- **The authors' own account:** 3 days after publication (Settings → Committees → JSAM questionnaire to authors: 3, 7, 14 or 0 = off), every author gets six confidential questions from JSAM: was it peer reviewed, how many reports, are the dates right, were they asked to pay, were they asked to cite papers, and how it went. JSAM can also send them at any time with **Ask the authors now** in the article record. Answers go only to JSAM; answers that contradict the record become findings and are emailed to JSAM straight away.
- **Dates:** publishing always fills in the received and accepted dates (from the submission and the acceptance), as calendar days in India. The website and the PDF no longer show "undefined NaN, NaN" for a date stored as a timestamp: IJBMRS-2026-021's accepted date now shows correctly (15 December 2026) after the next website build, and its PDF is remade.
- **Emails to the office** now also go to the person appointed Controller of Journals (Admin → Team → Management), not only the controller@ mailbox. ACRI's own people (admins, the Controller, management, strategists and the AES mailboxes) always get **their own copy**: they are never put in To or Cc next to an author, reviewer or other outside person, so internal addresses are not shown outside. Co-authors still receive their emails together.
- **Signatures** (Admin → Settings → Signatures): upload or replace the signatures of the Controller of Journals and the President of ACRI (an office holder's own upload in Profile → My signature is used first), and choose for each kind of document who signs: Controller, President, both, or none. Certificates now record whose signature they carry. A certificate issued while a signature was missing can be **re-issued** (Settings → Signatures, or *Re-issue* next to any issued certificate): it keeps its reference number, gets a new PDF with the current signatures, and can be emailed again. The Certificate of Editorial Service now carries a signature too.
- **Resigning** (policy: /policies/resignation/): anyone with an appointment can resign from Dashboard → My documents → Appointments → *Resign*. No notice for board members, editors and fellows; 30 days for Editors-in-Chief, Senior Editors, Journal Admins and the management team (the office can agree an earlier date from Admin → Team → *Change date*). They can withdraw until their last day. On the last day AES ends the appointment, removes the name from the website, issues the Certificate of Editorial Service and an Acceptance of Resignation letter (ACRIJ/…/RSG/…), and emails them; the office is told of any manuscripts still to reassign.
- **AES-T (AES Time):** every date and time in AES is now shown in AES-T, which is UTC+05:30 all year (no daylight saving), with the label "AES-T", whoever is looking and wherever they are. Before, the portal showed each person their own computer's time with no label, so the same deadline could look like different days in different countries. Stored times stay in UTC. Deadlines end at 23:59 AES-T. Emails say so in their footer, and the portal footer has a live AES-T clock. The public page **/aes/time/** has the live clock, what AES-T is and why we use it, a converter for any time zone, and the time in major cities.
- **Roles and Eligibility** (/policies/roles-and-eligibility/): the criteria for every role, built on the ISSN India requirements. Admin → Team now shows, next to each Editor-in-Chief, Editor and Editorial Board Member, any ISSN India detail still missing (designation, department, institution, institutional address, official email shown on the website, institutional profile link; highest degree for Editors-in-Chief). The ISSN readiness check for hosted journals now counts only complete members (never Editorial Fellows), and needs two members from outside India when the title says "International".
- **ACRI Integrity: ACRI Plagiarism Report and ACRI AI Check** (public explainer: /tools/integrity/). ACRI's own checks, run inside AES with no outside checking company:
  - **Every new version** of a manuscript is checked automatically within about 10 minutes (Settings → ACRI Integrity). The handling editor sees the similarity %, the sources and the AI signals on the manuscript page, downloads both branded PDF reports, and can **share them with the authors** with a note (email + their dashboard). Manuscripts above 20% overall or 10% from one source, or with strong AI signals, are flagged and the editor is emailed. Flags never decide.
  - **Sources:** all ACRI articles and every manuscript submitted to AES (full text), plus OpenAlex (titles and abstracts of 250M+ works). Add a free **CORE API key** (core.ac.uk/services/api) in Settings to search open-access full texts too.
  - **The ACRI index fills itself:** every published ACRI article (back issues included) is added automatically once a day, and every manuscript already in AES, from before these checks existed, is added a few at a time, without reports or emails. You can browse the whole index in Admin → Settings → ACRI Integrity, and press *Add published articles now* to speed up the first fill.
  - **The ACRI index is permanent:** every version of every manuscript is kept as its own entry, and nothing can be removed or overwritten, including withdrawn and declined manuscripts. Authors are told this on the submit page; it is in the plagiarism policy and on /tools/integrity/.
  - **Reports for what came before** (Admin → Settings → ACRI Integrity → *Reports for what came before*):
    - **Check the manuscripts in progress without reports:** every manuscript from the technical check onwards that came in before ACRI Integrity gets both reports, about 4 every 10 minutes. Editors are emailed only about manuscripts flagged for a look. Any single manuscript can also be checked from its page (*Run the checks now*).
    - **Save reports for all published articles:** AES articles and old issues (back issues not in AES) get both reports saved for the record, without any emails. Download them from the list in the same panel.
    - Papers checked after the fact are compared only with sources that existed **before** they were submitted (for old issues: before publication), so a later paper that copied from them is never listed as their source. The report says so.
  - **Sharing with authors** (Settings → *Reports editors may share with authors*): both, only the Plagiarism Report, only the AI Check, or none. Within that, the editor decides each time whether to share and which.
  - **AI Check** gives signals, never an "AI %": references not found in Crossref/OpenAlex or DOIs that do not exist, chatbot leftovers, tortured phrases, the AI-use declaration, and writing-style context.
  - **Check a document** (portal → Integrity): editors and editorial board members can check any Word, PDF or PowerPoint file. They get a branded receipt (ID, time in AES-T, words, SHA-256 fingerprint) by email at once, then both reports by email. Uploaded files are deleted 30 days after the check.

