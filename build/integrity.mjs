// /tools/integrity/ — ACRI Integrity: the ACRI Plagiarism Report and the ACRI AI Check, explained. (AES 2.6)
// These are ACRI's own checks for its editors and editorial boards; they are not offered as a public service.
export function integrityPage({ layout, BASE }) {
  const body = `
<style>
.ig-hero{background:radial-gradient(circle at 85% 20%,rgba(109,40,217,.55),transparent 45%),radial-gradient(circle at 10% 90%,rgba(15,118,110,.65),transparent 50%),#0B2545;color:#fff;padding:64px 0 58px;overflow:hidden}
.ig-mark{display:inline-flex;align-items:center;gap:10px;font:700 18px Georgia,serif}.ig-mark i{width:1px;height:18px;background:#6FCF97}.ig-mark span{font:600 11px Inter,Arial,sans-serif;letter-spacing:.32em;color:#6FCF97}
.ig-hero h1{font:600 clamp(34px,5.4vw,58px)/1.08 'Lora',Georgia,serif;margin:18px 0 14px;max-width:860px;color:#fff}
.ig-hero p{font-size:18px;line-height:1.6;color:#DCE6F2;max-width:760px;margin:0}
.ig-note{display:inline-block;margin-top:22px;padding:8px 14px;border:1px solid rgba(255,255,255,.25);border-radius:999px;font-size:13.5px;color:#E5ECF4}
.ig-two{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin:-34px 0 10px;position:relative}
@media(max-width:820px){.ig-two{grid-template-columns:1fr}}
.ig-card{background:#fff;border-radius:18px;padding:26px 26px 22px;box-shadow:0 18px 40px -18px rgba(11,37,69,.35);border:1px solid #E2E5E9}
.ig-card .tag{font:600 11px Inter,Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase}
.ig-card h2{font:600 26px 'Lora',Georgia,serif;margin:8px 0 10px}
.ig-card ul{margin:10px 0 0 18px;padding:0;line-height:1.6;font-size:15.5px}
.ig-card.p{border-top:6px solid #0F766E}.ig-card.p .tag{color:#0F766E}.ig-card.a{border-top:6px solid #6D28D9}.ig-card.a .tag{color:#6D28D9}
.ig-sec{padding:44px 0 6px}.ig-sec h2{font:600 30px 'Lora',Georgia,serif;margin:0 0 14px}
.ig-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;counter-reset:s}
.ig-step{border:1px solid #E2E5E9;border-radius:14px;padding:18px;background:#fff;position:relative}.ig-step:before{counter-increment:s;content:counter(s);position:absolute;top:-12px;left:16px;width:26px;height:26px;border-radius:50%;background:#0F766E;color:#fff;font:700 13px/26px Inter,Arial,sans-serif;text-align:center}
.ig-step b{display:block;margin:6px 0 4px;font-size:16px}.ig-step p{margin:0;font-size:14.5px;line-height:1.55;color:#3A4350}
.ig-mock{display:grid;grid-template-columns:200px 1fr;gap:18px;border:1px solid #E2E5E9;border-radius:16px;padding:20px;background:linear-gradient(#fff,#F7FAFA)}
@media(max-width:640px){.ig-mock{grid-template-columns:1fr}}
.ig-score{border:3px solid #B7791F;border-radius:14px;text-align:center;padding:18px 10px}.ig-score b{display:block;font:700 44px Inter,Arial,sans-serif;color:#B7791F}.ig-score span{font:600 11px Inter,Arial,sans-serif;letter-spacing:.12em;color:#5E6875}
.ig-src{list-style:none;margin:0;padding:0}.ig-src li{display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid #EEF0F3;font-size:14.5px}.ig-src li:first-child{border-top:0}.ig-src i{width:14px;height:14px;border-radius:4px;flex-shrink:0}.ig-src em{margin-left:auto;font-style:normal;font-weight:700}
.ig-hl{margin-top:12px;font-size:14.5px;line-height:1.7;color:#3A4350}.ig-hl mark{background:#FDE68A;padding:1px 0}.ig-hl mark.b{background:#BFDBFE}
.ig-sig{display:flex;gap:12px;align-items:flex-start;border-radius:12px;padding:12px 14px;margin:8px 0;font-size:14.5px;line-height:1.5}.ig-sig b{flex-shrink:0;font:700 11px Inter,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;padding:3px 8px;border-radius:999px;background:#fff}
.ig-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}
.ig-box{border:1px solid #E2E5E9;border-radius:14px;padding:18px 20px;background:#fff}.ig-box h3{font:600 18px 'Lora',Georgia,serif;margin:0 0 6px}.ig-box p{margin:0;font-size:15px;line-height:1.6;color:#3A4350}
.ig-why{border-left:5px solid #6D28D9;background:#F5F3FF;border-radius:0 14px 14px 0;padding:18px 22px;font-size:16px;line-height:1.65}
.ig-wide{grid-column:span 2}@media(max-width:640px){.ig-wide{grid-column:auto}}
.ig-rec{display:grid;grid-template-columns:1fr 1fr;gap:0;border:1px dashed #9AA3AE;border-radius:14px;overflow:hidden;font-size:14px}.ig-rec div{padding:9px 14px;border-top:1px solid #EEF0F3}.ig-rec div:nth-child(odd){color:#5E6875}.ig-rec div:nth-child(-n+2){border-top:0}
</style>
<section class="ig-hero"><div class="wrap">
  <span class="ig-mark"><b>ACRI</b><i></i><span>INTEGRITY</span></span>
  <h1>Our own checks for original, honest research.</h1>
  <p>Every manuscript submitted to ACRI Journals is checked by two tools that ACRI built for its editors: the <b>ACRI Plagiarism Report</b> and the <b>ACRI AI Check</b>. This page explains what they look at, what they cannot see, and how editors use them.</p>
  <span class="ig-note">Built and run by ACRI inside AES, the ACRI Editorial System · for ACRI's editors and editorial boards · not offered as a public service</span>
</div></section>
<div class="wrap" style="max-width:1040px">
<div class="ig-two">
  <div class="ig-card p"><span class="tag">ACRI Plagiarism Report</span><h2>Is any of this text from somewhere else?</h2>
    <ul><li>Compared word for word with <b>every article ACRI Journals has published</b> and <b>every manuscript ever submitted to AES</b>, which catches duplicate submissions too.</li>
    <li>The paper's most distinctive sentences are searched in <b>OpenAlex</b>, the open catalogue of more than 250 million scholarly works, and in <b>CORE</b>'s open-access full texts.</li>
    <li>A similarity index, every source with its share, and each matched passage highlighted.</li></ul></div>
  <div class="ig-card a"><span class="tag">ACRI AI Check</span><h2>Were AI tools used carelessly?</h2>
    <ul><li><b>Every reference is looked up</b> in Crossref and OpenAlex. Invented references and DOIs that do not exist are the clearest sign of careless AI use.</li>
    <li>Text that chatbots leave behind, and the "tortured phrases" of paraphrasing tools.</li>
    <li>Whether the paper matches the authors' declaration on AI use, plus writing-style measures for context.</li></ul></div>
</div>

<section class="ig-sec"><h2>How a check runs</h2><div class="ig-steps">
  <div class="ig-step"><b>Text</b><p>AES reads the anonymised manuscript (Word, PDF or slides) and sets aside the reference list and anything in quotation marks.</p></div>
  <div class="ig-step"><b>Fingerprints</b><p>The text is cut into overlapping eight-word sequences. A match is a run of at least twelve words found in a source.</p></div>
  <div class="ig-step"><b>Sources</b><p>ACRI's own archive and AES manuscripts are compared in full; open databases are searched with the paper's most distinctive sentences.</p></div>
  <div class="ig-step"><b>Report</b><p>Each matched word counts once, for the source that matches most. Both reports go to the handling editor within about ten minutes.</p></div>
</div></section>

<section class="ig-sec"><h2>Inside the ACRI Plagiarism Report</h2>
<div class="ig-mock"><div class="ig-score"><b>18%</b><span>SIMILARITY INDEX</span></div>
<div><ul class="ig-src"><li><i style="background:#FDE68A"></i>An earlier manuscript submitted to AES <span class="meta">· AES manuscript</span><em>11%</em></li><li><i style="background:#BFDBFE"></i>Urban informal markets after the pandemic (2021) <span class="meta">· OpenAlex</span><em>5%</em></li><li><i style="background:#FBCFE8"></i>An ACRI Journals article (2025) <span class="meta">· ACRI article</span><em>2%</em></li></ul>
<div class="ig-hl">… vendors reported that <mark>the sudden rise in fuel prices forced most wholesale suppliers to raise their margins within a week, and smaller traders absorbed the</mark> cost … and <mark class="b">informal credit networks became the main source of working capital for households</mark> …</div></div></div>
<p class="meta" style="margin-top:8px">An illustration, not a real report. Real reports also list exactly what was searched and what was not.</p>
<div class="ig-grid" style="margin-top:16px">
  <div class="ig-box"><h3>No magic number</h3><p>There is no "acceptable" percentage. A properly cited quotation, a standard method description or the authors' own earlier work can all match. The editor reads the passages and decides.</p></div>
  <div class="ig-box"><h3>Flags, not decisions</h3><p>AES flags a manuscript for a closer look at 20% overall or 10% from a single source. A flag never rejects a paper on its own.</p></div>
  <div class="ig-box"><h3>Honest about coverage</h3><p>We cannot see subscription-only content, most books or the whole web. A low score is not proof of originality; the report says what was covered every time.</p></div>
</div></section>

<section class="ig-sec"><h2>Inside the ACRI AI Check</h2>
<div class="ig-why"><b>Why there is no "AI score".</b> Tools that claim to tell AI writing from human writing get it wrong often, and studies have found that they wrongly flag writers whose first language is not English far more than others. Many of our authors write in a second language. A score like that would wrong honest authors, so ACRI AI Check gives the editor <b>signals with evidence</b> instead.</div>
<div style="margin-top:14px">
  <div class="ig-sig" style="background:#FEE2E2;color:#991B1B"><b>Look at this</b><span>3 of 28 references could not be found in Crossref or OpenAlex, including 1 DOI that does not exist.</span></div>
  <div class="ig-sig" style="background:#FEF3C7;color:#92400E"><b>Worth a look</b><span>"Tortured phrases" left by paraphrasing tools: "counterfeit consciousness" (for "artificial intelligence").</span></div>
  <div class="ig-sig" style="background:#E0F2FE;color:#075985"><b>Context</b><span>The authors declared use of AI: "ChatGPT was used to improve the language of the discussion."</span></div>
</div>
<p style="font-size:16px;line-height:1.65;margin-top:14px">Using AI tools is allowed when it is declared, under the <a href="/policies/ai/">ACRI Journals AI policy</a>. What we look for is careless or undeclared use, especially invented references, which mislead readers.</p></section>

<section class="ig-sec"><h2>For editors and editorial boards: check a document</h2>
<div class="ig-grid"><div class="ig-box ig-wide"><p style="font-size:16px">Editors and editorial board members can check any Word, PDF or PowerPoint file, such as a book chapter they are reviewing or slides for a talk, from <b>AES → Integrity</b>. They receive a <b>submission receipt</b> at once, and both reports by email when the check is done. The file is deleted 30 days later, unless they choose to keep it in the ACRI index; then it stays there permanently and cannot be removed.</p></div>
<div class="ig-rec"><div>Receipt</div><div><b>ACK-20261228-0014</b></div><div>Submitted</div><div>28 Dec 2026, 11:40 AES-T</div><div>Words read</div><div>6,412</div><div>Fingerprint</div><div style="font-family:monospace;font-size:12px">9f2c…e41a (SHA-256)</div></div></div></section>

<section class="ig-sec" style="padding-bottom:50px"><h2>For authors</h2><div class="ig-grid">
  <div class="ig-box"><h3>Every manuscript is checked</h3><p>Every version you submit is checked. The reports go to the editor handling your paper, not to reviewers.</p></div>
  <div class="ig-box"><h3>You see what matters</h3><p>If a report leads the editor to ask for changes or to decline the paper, the editor may share it with you, so you can see exactly which passages and references are concerned. The editor decides whether to share and which report, within what ACRI Journals allows.</p></div>
  <div class="ig-box"><h3>Your text stays with us</h3><p>Your manuscript is added to ACRI's own index so that later submissions are compared with it. It is never sent to an outside checking company. Open databases receive only short search phrases.</p></div>
  <div class="ig-box" style="border:2px solid #0B2545"><h3>The ACRI index is permanent</h3><p>Every version of every manuscript submitted to AES, and every article ACRI Journals has published, back issues included, is kept in the ACRI index. <b>Once a document is in the ACRI index it cannot be removed</b>, even if the manuscript is withdrawn or declined. This is what lets us catch duplicate submissions and text reused from earlier work.</p></div>
</div><p class="meta" style="margin-top:18px">See also the policies on <a href="/policies/plagiarism/">plagiarism</a>, <a href="/policies/ai/">AI</a> and <a href="/policies/citation-integrity/">citation integrity</a>.</p></section>
</div>`;
  return layout({ title: 'ACRI Integrity: ACRI Plagiarism Report and ACRI AI Check', canonical: BASE + '/tools/integrity/', desc: 'How ACRI Journals checks every manuscript with its own tools: the ACRI Plagiarism Report and the ACRI AI Check. What they look at, what they cannot see, and how editors use them.', body: body });
}
