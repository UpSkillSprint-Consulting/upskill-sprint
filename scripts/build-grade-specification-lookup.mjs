import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, '..');
const sourceDirectory = join(repositoryRoot, 'source-assets', 'grade-specification-lookup');
const temporaryOutput = process.env.GRADE_SPEC_OUTPUT_DIRECTORY && resolve(process.env.GRADE_SPEC_OUTPUT_DIRECTORY);
if (temporaryOutput && !temporaryOutput.startsWith(`${resolve(tmpdir())}${sep}`)) {
  throw new Error('GRADE_SPEC_OUTPUT_DIRECTORY is restricted to a child of the system temporary directory.');
}
const outputDirectory = temporaryOutput || join(repositoryRoot, 'engineering-tools', 'grade-specification-lookup');
const guideDirectory = join(outputDirectory, 'how-to-use');

const sources = {
  application: {
    file: 'grade_spec_lookup.html.br.b64.part-01',
    compression: 'brotli',
    sha256: '93184e755a496d5d973bf5b2c164c72be8a4c97fecd66b213234d0de96a1e6eb'
  },
  guide: {
    file: 'grade_spec_lookup_user_guide.html.gz.b64',
    compression: 'gzip',
    sha256: '9b9246bfe5bf96ed4b2335b60b4efeff21de973900b9d506b57fdbdf4cad992f'
  }
};

const siteHeader = `
<a class="uss-skip-link" href="#app">Skip to Material Specification Lookup</a>
<input type="checkbox" id="mnav-check" class="mnav-check" aria-hidden="true">
<header class="site grade-sitebar tool-site-header">
  <a class="brand" href="/" aria-label="UpSkill Sprint Consulting home"><img class="logo-wordmark" src="/assets/logo-wordmark.png" data-logo-light="/assets/logo-wordmark.png" data-logo-dark="/assets/logo-wordmark-on-dark.png" alt="UpSkill Sprint Consulting"></a>
  <nav data-nav-root="desktop" class="desktop-nav" aria-label="Main"><div class="nav-item" data-nav-item="start"><a class="nav-tab-link" data-nav-tab="start" href="/start-here">Start Here</a><button type="button" class="nav-chevron" aria-expanded="false" aria-controls="nav-d-start" aria-label="Show Start Here menu"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></button><div class="nav-panel" id="nav-d-start" hidden><div class="nav-panel-head"><span>Learning paths</span></div><div class="nav-rows"><a class="nav-row" href="/start-here#quality-improvement-basics"><span class="nav-name">Quality Improvement Basics</span></a><a class="nav-row" href="/start-here#data-analysis-basics"><span class="nav-name">Data Analysis Basics</span></a><a class="nav-row" href="/start-here#lean-six-sigma-tools"><span class="nav-name">Lean Six Sigma Tools</span></a><a class="nav-row" href="/start-here#excel-and-power-bi-skills"><span class="nav-name">Excel and Power BI Skills</span></a><a class="nav-row" href="/start-here#statistics-for-decision-making"><span class="nav-name">Statistics for Decision-Making</span></a></div><div class="nav-foot"><a class="nav-foot-primary" href="/start-here">See all learning paths →</a></div></div></div><div class="nav-item" data-nav-item="lessons"><a class="nav-tab-link" data-nav-tab="lessons" href="/lessons">Lessons</a><button type="button" class="nav-chevron" aria-expanded="false" aria-controls="nav-d-lessons" aria-label="Show Lessons menu"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></button><div class="nav-panel" id="nav-d-lessons" hidden><div class="nav-panel-head"><span>Lesson library</span><span data-nav-total hidden></span></div><div class="nav-rows"><a class="nav-row" href="/lessons#data-analytics"><span class="nav-name">Data Analytics</span><span class="nav-count" data-nav-count="data-analytics" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#quality-engineering"><span class="nav-name">Quality Engineering</span><span class="nav-count" data-nav-count="quality-engineering" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#lean-six-sigma"><span class="nav-name">Lean Six Sigma</span><span class="nav-count" data-nav-count="lean-six-sigma" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#statistics"><span class="nav-name">Statistics</span><span class="nav-count" data-nav-count="statistics" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#power-bi-excel-sql"><span class="nav-name">Power BI, Excel &amp; SQL</span><span class="nav-count" data-nav-count="power-bi-excel-sql" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#project-management"><span class="nav-name">Project Management</span><span class="nav-count" data-nav-count="project-management" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#business-decision-making"><span class="nav-name">Business Decision-Making</span><span class="nav-count" data-nav-count="business-decision-making" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#ai-for-work"><span class="nav-name">AI for Work</span><span class="nav-count" data-nav-count="ai-for-work" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a></div><div class="nav-foot"><a class="nav-foot-primary" href="/lessons" data-nav-total-link>View all lessons →</a><a class="nav-foot-secondary" href="/request-topic">Request a topic</a></div></div></div><div class="nav-item nav-item-wide" data-nav-item="exam"><a class="nav-tab-link" data-nav-tab="exam" href="/exam-practice">Certification Exam Practice</a><button type="button" class="nav-chevron" aria-expanded="false" aria-controls="nav-d-exam" aria-label="Show Certification Exam Practice menu"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></button><div class="nav-panel" id="nav-d-exam" hidden><div class="nav-panel-head"><span>Certifications</span></div><div class="nav-rows"><a class="nav-row nav-exam" href="/exam-practice#exam-cssbb"><span class="nav-acronym">CSSBB</span><span class="nav-name">Six Sigma Black Belt</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cqe"><span class="nav-acronym">CQE</span><span class="nav-name">Quality Engineer</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-mbb"><span class="nav-acronym">CMBB</span><span class="nav-name">Six Sigma Master Black Belt</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cssgb"><span class="nav-acronym">CSSGB</span><span class="nav-name">Six Sigma Green Belt</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cmq"><span class="nav-acronym">CMQ/OE</span><span class="nav-name">Manager of Quality / Org. Excellence</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cre"><span class="nav-acronym">CRE</span><span class="nav-name">Reliability Engineer</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-pmp"><span class="nav-acronym">PMP</span><span class="nav-name">Project Management Professional</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-nppe"><span class="nav-acronym">NPPE</span><span class="nav-name">National Professional Practice Exam</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cqa"><span class="nav-acronym">CQA</span><span class="nav-name">Quality Auditor</span></a></div><div class="nav-foot"><a class="nav-foot-primary" href="/exam-practice">All exams →</a><a class="nav-foot-secondary" href="/exam-practice#my-exams">My exams</a></div></div></div><div class="nav-item" data-nav-item="tools"><a class="nav-tab-link" data-nav-tab="tools" href="/engineering-tools">Engineering Tools</a><button type="button" class="nav-chevron" aria-expanded="false" aria-controls="nav-d-tools" aria-label="Show Engineering Tools menu"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></button><div class="nav-panel" id="nav-d-tools" hidden><div class="nav-panel-head"><span>Tools</span></div><div class="nav-rows"><a class="nav-row" href="/tools/engineering-statistics-calculator"><span class="nav-name">Engineering &amp; Statistics Calculator</span></a><a class="nav-row" href="/tools/unit-converter"><span class="nav-name">Unit Converter</span></a><a class="nav-row" href="/engineering-tools/grade-specification-lookup/"><span class="nav-name">Material Specification Lookup</span></a><a class="nav-row" href="/tools/material-specification-compliance-checker"><span class="nav-name">Material Specification Compliance Checker</span></a><a class="nav-row" href="/tools/steel-phase-explorer"><span class="nav-name">Steel Phase &amp; Transformation Explorer</span></a></div><div class="nav-foot"><a class="nav-foot-primary" href="/engineering-tools">All tools →</a><a class="nav-foot-secondary" href="/engineering-tools#suggest-a-tool">Suggest a tool</a></div></div></div><div class="nav-item nav-item-wide" data-nav-item="services"><a class="nav-tab-link" data-nav-tab="services" href="/services">Services</a><button type="button" class="nav-chevron" aria-expanded="false" aria-controls="nav-d-services" aria-label="Show Services menu"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></button><div class="nav-panel" id="nav-d-services" hidden><div class="nav-panel-head"><span>Services</span></div><div class="nav-rows"><a class="nav-row nav-rich" href="/services#corporate-training"><span class="nav-name">Corporate Training</span><span class="nav-desc">Team workshops on Lean Six Sigma and quality tools</span></a><a class="nav-row nav-rich" href="/services#one-on-one-coaching"><span class="nav-name">One-on-One Coaching</span><span class="nav-desc">Excel, Power BI, Minitab, statistics</span></a><a class="nav-row nav-rich" href="/services#consulting-support"><span class="nav-name">Consulting Support</span><span class="nav-desc">Root cause analysis, KPIs, quality investigations</span></a><a class="nav-row nav-rich" href="/services#custom-lessons"><span class="nav-name">Custom Lessons</span><span class="nav-desc">Training built around your team's needs</span></a><a class="nav-row nav-rich" href="/services#data-dashboard-support"><span class="nav-name">Data &amp; Dashboard Support</span><span class="nav-desc">Excel, Power BI and SQL help</span></a></div><div class="nav-foot nav-foot-solo"><a class="nav-book" href="/contact">Book a consultation</a></div></div></div><div class="nav-item" data-nav-item="about"><a class="nav-tab-link" data-nav-tab="about" href="/about">About</a><button type="button" class="nav-chevron" aria-expanded="false" aria-controls="nav-d-about" aria-label="Show About menu"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></button><div class="nav-panel" id="nav-d-about" hidden><div class="nav-panel-head"><span>About</span></div><div class="nav-rows"><a class="nav-row nav-rich" href="/about"><span class="nav-name">About UpSkill Sprint</span><span class="nav-desc">Who builds the lessons and why</span></a><a class="nav-row nav-rich" href="/faq"><span class="nav-name">FAQ</span><span class="nav-desc">Free lessons, accounts, exams</span></a><a class="nav-row nav-rich" href="/request-topic"><span class="nav-name">Request a Topic</span><span class="nav-desc">Tell us the lesson you need</span></a><a class="nav-row nav-rich" href="/contact"><span class="nav-name">Contact</span><span class="nav-desc">Questions and partnerships</span></a></div><div class="nav-foot"><a class="nav-foot-primary" href="mailto:hello@upskillsprint.com">hello@upskillsprint.com</a></div></div></div></nav>
  <div class="header-actions">
    <div class="theme-control" aria-label="Colour theme"><svg class="theme-icon theme-icon-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"></path></svg><button type="button" class="theme-toggle" data-theme-toggle="true" role="switch" aria-checked="false" aria-label="Switch to dark mode"><span class="sr-only">Toggle dark and light mode</span></button><svg class="theme-icon theme-icon-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg></div>
    <label for="mnav-check" class="mobile-menu-btn" aria-label="Open menu"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"></path></svg></label>
    <a href="/lessons" class="btn btn-teal header-cta">Start a 15-min lesson</a>
  </div>
</header>
<nav data-nav-root="mobile" class="mobile-nav" aria-label="Main"><div class="nav-acc" data-nav-acc="start"><div class="nav-acc-head"><span class="nav-badge" data-badge="start" aria-hidden="true"><svg width="22" height="22" focusable="false"><use href="/assets/nav-icons.svg#nav-i-start"></use></svg></span><button type="button" class="nav-acc-btn" data-nav-tab="start" aria-expanded="false" aria-controls="nav-m-start" aria-describedby="nav-s-start">Start Here</button><span class="nav-acc-sub" id="nav-s-start">Pick a learning path</span><span class="nav-acc-meta">5 paths</span><span class="nav-acc-chev" aria-hidden="true"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></span></div><div class="nav-acc-panel" id="nav-m-start" data-layout="steps" hidden><a class="nav-row" href="/start-here#quality-improvement-basics"><span class="nav-name">Quality Improvement Basics</span></a><a class="nav-row" href="/start-here#data-analysis-basics"><span class="nav-name">Data Analysis Basics</span></a><a class="nav-row" href="/start-here#lean-six-sigma-tools"><span class="nav-name">Lean Six Sigma Tools</span></a><a class="nav-row" href="/start-here#excel-and-power-bi-skills"><span class="nav-name">Excel and Power BI Skills</span></a><a class="nav-row" href="/start-here#statistics-for-decision-making"><span class="nav-name">Statistics for Decision-Making</span></a><div class="nav-acc-foot"><a class="nav-foot-primary nav-acc-all" href="/start-here">See all learning paths →</a></div></div></div><div class="nav-acc" data-nav-acc="lessons"><div class="nav-acc-head"><span class="nav-badge" data-badge="lessons" aria-hidden="true"><svg width="22" height="22" focusable="false"><use href="/assets/nav-icons.svg#nav-i-lessons"></use></svg></span><button type="button" class="nav-acc-btn" data-nav-tab="lessons" aria-expanded="false" aria-controls="nav-m-lessons" aria-describedby="nav-s-lessons">Lessons</button><span class="nav-acc-sub" id="nav-s-lessons">Free and practical</span><span class="nav-acc-meta" data-nav-total-meta>8 topics</span><span class="nav-acc-chev" aria-hidden="true"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></span></div><div class="nav-acc-panel" id="nav-m-lessons" data-layout="tiles" hidden><a class="nav-row" href="/lessons#data-analytics"><span class="nav-name">Data Analytics</span><span class="nav-count" data-nav-count="data-analytics" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#quality-engineering"><span class="nav-name">Quality Engineering</span><span class="nav-count" data-nav-count="quality-engineering" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#lean-six-sigma"><span class="nav-name">Lean Six Sigma</span><span class="nav-count" data-nav-count="lean-six-sigma" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#statistics"><span class="nav-name">Statistics</span><span class="nav-count" data-nav-count="statistics" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#power-bi-excel-sql"><span class="nav-name">Power BI, Excel &amp; SQL</span><span class="nav-count" data-nav-count="power-bi-excel-sql" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#project-management"><span class="nav-name">Project Management</span><span class="nav-count" data-nav-count="project-management" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#business-decision-making"><span class="nav-name">Business Decision-Making</span><span class="nav-count" data-nav-count="business-decision-making" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><a class="nav-row" href="/lessons#ai-for-work"><span class="nav-name">AI for Work</span><span class="nav-count" data-nav-count="ai-for-work" hidden></span><span class="nav-soon" data-nav-soon hidden>Soon</span></a><div class="nav-acc-foot"><a class="nav-foot-primary nav-acc-all" href="/lessons" data-nav-total-link>View all lessons →</a><a class="nav-foot-secondary" href="/request-topic">Request a topic</a></div></div></div><div class="nav-acc" data-nav-acc="exam"><div class="nav-acc-head"><span class="nav-badge" data-badge="exam" aria-hidden="true"><svg width="22" height="22" focusable="false"><use href="/assets/nav-icons.svg#nav-i-exam"></use></svg></span><button type="button" class="nav-acc-btn" data-nav-tab="exam" aria-expanded="false" aria-controls="nav-m-exam" aria-describedby="nav-s-exam">Certification Exam Practice</button><span class="nav-acc-sub" id="nav-s-exam">CSSBB, CQE and more</span><span class="nav-acc-meta">9 exams</span><span class="nav-acc-chev" aria-hidden="true"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></span></div><div class="nav-acc-panel" id="nav-m-exam" data-layout="tiles" hidden><a class="nav-row nav-exam" href="/exam-practice#exam-cssbb"><span class="nav-acronym">CSSBB</span><span class="nav-name">Six Sigma Black Belt</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cqe"><span class="nav-acronym">CQE</span><span class="nav-name">Quality Engineer</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-mbb"><span class="nav-acronym">CMBB</span><span class="nav-name">Six Sigma Master Black Belt</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cssgb"><span class="nav-acronym">CSSGB</span><span class="nav-name">Six Sigma Green Belt</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cmq"><span class="nav-acronym">CMQ/OE</span><span class="nav-name">Manager of Quality / Org. Excellence</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cre"><span class="nav-acronym">CRE</span><span class="nav-name">Reliability Engineer</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-pmp"><span class="nav-acronym">PMP</span><span class="nav-name">Project Management Professional</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-nppe"><span class="nav-acronym">NPPE</span><span class="nav-name">National Professional Practice Exam</span></a><a class="nav-row nav-exam" href="/exam-practice#exam-cqa"><span class="nav-acronym">CQA</span><span class="nav-name">Quality Auditor</span></a><div class="nav-acc-foot"><a class="nav-foot-primary nav-acc-all" href="/exam-practice">All exams →</a><a class="nav-foot-secondary" href="/exam-practice#my-exams">My exams</a></div></div></div><div class="nav-acc" data-nav-acc="tools"><div class="nav-acc-head"><span class="nav-badge" data-badge="tools" aria-hidden="true"><svg width="22" height="22" focusable="false"><use href="/assets/nav-icons.svg#nav-i-tools"></use></svg></span><button type="button" class="nav-acc-btn" data-nav-tab="tools" aria-expanded="false" aria-controls="nav-m-tools" aria-describedby="nav-s-tools">Engineering Tools</button><span class="nav-acc-sub" id="nav-s-tools">Calculators and lookups</span><span class="nav-acc-meta">5 tools</span><span class="nav-acc-chev" aria-hidden="true"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></span></div><div class="nav-acc-panel" id="nav-m-tools" data-layout="list" hidden><a class="nav-row" href="/tools/engineering-statistics-calculator"><span class="nav-name">Engineering &amp; Statistics Calculator</span></a><a class="nav-row" href="/tools/unit-converter"><span class="nav-name">Unit Converter</span></a><a class="nav-row" href="/engineering-tools/grade-specification-lookup/"><span class="nav-name">Material Specification Lookup</span></a><a class="nav-row" href="/tools/material-specification-compliance-checker"><span class="nav-name">Material Specification Compliance Checker</span></a><a class="nav-row" href="/tools/steel-phase-explorer"><span class="nav-name">Steel Phase &amp; Transformation Explorer</span></a><div class="nav-acc-foot"><a class="nav-foot-primary nav-acc-all" href="/engineering-tools">All tools →</a><a class="nav-foot-secondary" href="/engineering-tools#suggest-a-tool">Suggest a tool</a></div></div></div><div class="nav-acc" data-nav-acc="services"><div class="nav-acc-head"><span class="nav-badge" data-badge="services" aria-hidden="true"><svg width="22" height="22" focusable="false"><use href="/assets/nav-icons.svg#nav-i-services"></use></svg></span><button type="button" class="nav-acc-btn" data-nav-tab="services" aria-expanded="false" aria-controls="nav-m-services" aria-describedby="nav-s-services">Services</button><span class="nav-acc-sub" id="nav-s-services">Training, coaching, consulting</span><span class="nav-acc-chev" aria-hidden="true"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></span></div><div class="nav-acc-panel" id="nav-m-services" data-layout="list" hidden><a class="nav-row nav-rich" href="/services#corporate-training"><span class="nav-name">Corporate Training</span><span class="nav-desc">Team workshops on Lean Six Sigma and quality tools</span></a><a class="nav-row nav-rich" href="/services#one-on-one-coaching"><span class="nav-name">One-on-One Coaching</span><span class="nav-desc">Excel, Power BI, Minitab, statistics</span></a><a class="nav-row nav-rich" href="/services#consulting-support"><span class="nav-name">Consulting Support</span><span class="nav-desc">Root cause analysis, KPIs, quality investigations</span></a><a class="nav-row nav-rich" href="/services#custom-lessons"><span class="nav-name">Custom Lessons</span><span class="nav-desc">Training built around your team's needs</span></a><a class="nav-row nav-rich" href="/services#data-dashboard-support"><span class="nav-name">Data &amp; Dashboard Support</span><span class="nav-desc">Excel, Power BI and SQL help</span></a><div class="nav-acc-foot"><a class="nav-book nav-acc-all" href="/contact">Book a consultation</a></div></div></div><div class="nav-acc" data-nav-acc="about"><div class="nav-acc-head"><span class="nav-badge" data-badge="about" aria-hidden="true"><svg width="22" height="22" focusable="false"><use href="/assets/nav-icons.svg#nav-i-about"></use></svg></span><button type="button" class="nav-acc-btn" data-nav-tab="about" aria-expanded="false" aria-controls="nav-m-about" aria-describedby="nav-s-about">About</button><span class="nav-acc-sub" id="nav-s-about">FAQ, contact, request a topic</span><span class="nav-acc-chev" aria-hidden="true"><svg class="nav-chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></span></div><div class="nav-acc-panel" id="nav-m-about" data-layout="list" hidden><a class="nav-row nav-rich" href="/about"><span class="nav-name">About UpSkill Sprint</span><span class="nav-desc">Who builds the lessons and why</span></a><a class="nav-row nav-rich" href="/faq"><span class="nav-name">FAQ</span><span class="nav-desc">Free lessons, accounts, exams</span></a><a class="nav-row nav-rich" href="/request-topic"><span class="nav-name">Request a Topic</span><span class="nav-desc">Tell us the lesson you need</span></a><a class="nav-row nav-rich" href="/contact"><span class="nav-name">Contact</span><span class="nav-desc">Questions and partnerships</span></a><div class="nav-acc-foot"><a class="nav-foot-primary nav-acc-all" href="mailto:hello@upskillsprint.com">hello@upskillsprint.com</a></div></div></div><div class="nav-poster" data-nav-poster data-contrast-ignore><p class="nav-poster-kicker">New here?</p><p class="nav-poster-title">Learn one skill in 10 minutes</p><ol class="nav-poster-steps"><li>Pick a topic</li><li>Read &amp; try</li><li>Quiz</li></ol><a class="nav-poster-cta" href="/lessons">Start a free lesson</a></div></nav>`;

const integrationHead = `
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,600;8..60,700&family=Work+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css">
<script src="/theme.js"></script>
<style id="upskill-grade-tool-integration">
.uss-skip-link{position:absolute;left:-9999px;top:0;z-index:1000;padding:10px 14px;border-radius:0 0 8px 0;background:#0b2545;color:#fff;font-family:'Work Sans',Arial,sans-serif;font-weight:700;text-decoration:none}.uss-skip-link:focus{left:0}
header.site.grade-sitebar{position:sticky;top:0;z-index:120;padding:12px 22px;font-family:'Work Sans',Arial,sans-serif}.grade-sitebar .brand{display:flex;align-items:center;gap:10px;color:var(--ink);text-decoration:none}.grade-sitebar .brand img.logo-wordmark{width:auto;height:46px;max-width:min(220px,52vw);object-fit:contain}.grade-sitebar .brand span{font-family:'Source Serif 4',Georgia,serif;font-size:17px;font-weight:700;letter-spacing:0;text-transform:none}.grade-sitebar .desktop-nav a,.mobile-nav a{font-family:'Work Sans',Arial,sans-serif}.grade-sitebar .header-actions{display:flex;align-items:center;gap:10px}.grade-spec-tool-page .top-shell{top:68px;z-index:110}.grade-spec-guide-page .topbar{top:68px;z-index:110}
.uss-tool-back{max-width:1500px;margin:12px auto 0;padding:0 22px 34px}.uss-tool-back a{display:inline-flex;align-items:center;min-height:42px;padding:10px 15px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--text);font-family:'Work Sans',Arial,sans-serif;font-weight:700;text-decoration:none}.uss-tool-back a:hover{border-color:var(--teal);color:var(--teal)}
.grade-spec-guide-page .disclaimer a,.grade-spec-guide-page .section-body p a,.grade-spec-guide-page .section-body li a,.grade-spec-guide-page .callout a{text-decoration:underline;text-underline-offset:.15em}
html[data-theme="light"] .grade-spec-guide-page .search-box label{color:var(--muted)}html[data-theme="light"] .grade-spec-guide-page .section-head{background:#eef4fa;color:var(--text)}html[data-theme="light"] .grade-spec-guide-page .section-kicker{color:#0e6675}html[data-theme="light"] .grade-spec-guide-page .step,html[data-theme="light"] .grade-spec-guide-page .mini-card{background:#f6f9fc}html[data-theme="light"] .grade-spec-guide-page .mini-card h4{color:var(--text)}html[data-theme="light"] .grade-spec-guide-page td{background:#fff}html[data-theme="light"] .grade-spec-guide-page .example,html[data-theme="light"] .grade-spec-guide-page details{background:#f6f9fc;color:var(--text)}html[data-theme="light"] .grade-spec-guide-page .example .value{color:var(--text)}html[data-theme="light"] .grade-spec-guide-page .example-title,html[data-theme="light"] .grade-spec-guide-page summary{color:var(--text)}html[data-theme="light"] .grade-spec-guide-page details>div{color:var(--muted)}html[data-theme="light"] .grade-spec-guide-page .step::before{color:#0e6675}html[data-theme="light"] .grade-spec-guide-page .hero-side ol{color:var(--muted)}html[data-theme="light"] .grade-spec-guide-page .formula{background:#eef4fa;color:var(--text);border-color:var(--line)}html[data-theme="light"] .grade-spec-guide-page .workflow span{background:#f3f7fb;color:#30465f}html[data-theme="light"] .grade-spec-guide-page .step strong,html[data-theme="light"] .grade-spec-guide-page .callout strong{color:var(--text)}
.grade-spec-guide-page .status.incomplete{background:#8a5a00;color:#fff}.grade-spec-guide-page .status.invalid{background:#9f1239;color:#fff}
.grade-spec-tool-page .brand-row>.brand{display:block}.grade-spec-tool-page .top-actions{align-items:center}.grade-spec-tool-page .top-actions .site-companion{border-color:#5c7898}.grade-spec-tool-page .top-actions .site-companion:hover{border-color:var(--teal)}
html[data-theme="light"]{--bg:#f3f7fb;--panel:#fff;--panel2:#eef4fa;--line:#cbd8e6;--text:#172033;--muted:#5e6b7f;--white:#172033;--shadow:0 14px 34px rgba(15,42,67,.12)}
html[data-theme="light"] body.grade-spec-tool-page,html[data-theme="light"] body.grade-spec-guide-page{background:radial-gradient(circle at 20% 0,#dcecf8 0,transparent 34%),var(--bg);color:var(--text)}html[data-theme="light"] .top-shell,html[data-theme="light"] .topbar{background:rgba(255,255,255,.96);border-color:var(--line);box-shadow:0 8px 24px rgba(15,42,67,.10)}
html[data-theme="light"] .btn,html[data-theme="light"] .chip,html[data-theme="light"] .toggle-btn,html[data-theme="light"] .memory-chip{background:#fff;color:var(--text);border-color:var(--line)}html[data-theme="light"] .field input,html[data-theme="light"] .field select,html[data-theme="light"] input,html[data-theme="light"] select,html[data-theme="light"] textarea{background:#fff;color:var(--text);border-color:var(--line)}
html[data-theme="light"] .search-results,html[data-theme="light"] .search-item,html[data-theme="light"] .diagnostics,html[data-theme="light"] .diag-body,html[data-theme="light"] .diag-toggle,html[data-theme="light"] .grade-header,html[data-theme="light"] .card,html[data-theme="light"] .metric,html[data-theme="light"] .formula-box,html[data-theme="light"] .subcard,html[data-theme="light"] .note,html[data-theme="light"] .tool-panel,html[data-theme="light"] .checker-layout,html[data-theme="light"] .results-card,html[data-theme="light"] .input-card,html[data-theme="light"] .hero-main,html[data-theme="light"] .hero-side,html[data-theme="light"] .guide-section,html[data-theme="light"] .sidebar{background:#fff;color:var(--text);border-color:var(--line)}
html[data-theme="light"] .search-item:hover,html[data-theme="light"] .toc a:hover,html[data-theme="light"] .toc a.active{background:#eaf4f7;color:#0e6675}html[data-theme="light"] .anchor-bar{background:#edf4f9;border-color:var(--line)}html[data-theme="light"] .anchor-bar a{color:#30465f}html[data-theme="light"] .anchor-bar a:hover,html[data-theme="light"] .anchor-bar a.active{color:#0e7490}html[data-theme="light"] .disclaimer{background:#fff8e7;color:#6d4b00;border-color:#d6a744}
html[data-theme="light"] .brand small,html[data-theme="light"] .field label,html[data-theme="light"] .hero p,html[data-theme="light"] .section-body p,html[data-theme="light"] .section-body li,html[data-theme="light"] .mini-card p,html[data-theme="light"] td{color:var(--muted)}html[data-theme="light"] .spec-table th,html[data-theme="light"] table th{background:#17324d;color:#fff}html[data-theme="light"] .spec-table td,html[data-theme="light"] table td{border-color:var(--line)}
html[data-theme="light"] .hero-main,html[data-theme="light"] .hero-side{background:linear-gradient(135deg,#fff,#edf5fb)}html[data-theme="light"] .mark{background:linear-gradient(145deg,rgba(14,116,144,.12),rgba(217,119,6,.08));color:#0e6675}html[data-theme="light"] .badge,html[data-theme="light"] .badge-demo,html[data-theme="light"] .status,html[data-theme="light"] .clause{background:#f3f7fb;color:#30465f;border-color:var(--line)}
@media(max-width:1080px){.grade-spec-tool-page .top-shell,.grade-spec-guide-page .topbar{top:64px}}@media(max-width:760px){header.site.grade-sitebar{padding:12px 16px}.grade-spec-tool-page .top-shell,.grade-spec-guide-page .topbar{top:60px}.grade-spec-tool-page .top-shell{position:relative;top:auto;box-shadow:none;backdrop-filter:none}.grade-spec-tool-page .phase2-shell{scroll-margin-top:78px}.uss-tool-back{padding-left:12px;padding-right:12px}.grade-sitebar .brand span{font-size:15px}}@media(max-width:430px){.grade-sitebar .brand span{display:none}}@media print{header.site.grade-sitebar,nav.mobile-nav,.mnav-check,.uss-skip-link,.uss-tool-back,.theme-control{display:none!important}.grade-spec-tool-page .top-shell,.grade-spec-guide-page .topbar{top:0}}
</style>
<link rel="stylesheet" href="/assets/tool-site-header.css">
<script defer src="/tools/material-math-renderer.js"></script>`;

// The guide is a public page, so it uses the shared site chrome (footer and nav normalisation).
const guideSiteChrome = '\n<link rel="stylesheet" href="/site-nav.css">\n<script src="/site-nav.js" defer></script>\n<script src="/site-sections.js"></script>';
const backLink = '<div class="uss-tool-back"><a href="/engineering-tools">Back to Engineering Tools</a></div>';

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function decodeSource(source) {
  const encoded = (await readFile(join(sourceDirectory, source.file), 'utf8')).trim();
  const compressed = Buffer.from(encoded, 'base64');
  const original = source.compression === 'brotli'
    ? brotliDecompressSync(compressed)
    : gunzipSync(compressed);
  const actualHash = digest(original);
  if (actualHash !== source.sha256) {
    throw new Error(`Source integrity check failed for ${source.file}. Expected ${source.sha256}; received ${actualHash}.`);
  }
  return original.toString('utf8');
}

function renameTool(originalHtml) {
  return originalHtml
    .replaceAll('Steel Grade Specification Lookup', 'Material Specification Lookup')
    .replaceAll('Grade Specification Lookup', 'Material Specification Lookup')
    .replace(/\s*\/\s*QADW\b/gi, '')
    .replace(/\bQADW\s*/gi, '');
}

/* Both pages show the shared Account control. Only the application loads
   the access gate; the user guide remains public. */
const accountHead = `
<script src="/supabase-config.js"></script>
<script src="/vendor/supabase.js"></script>
<script src="/auth.js"></script>`;
const authHead = accountHead + `
<script src="/access-control.js"></script>\n<script src="/require-auth.js"></script>`;

function replaceRequired(value, search, replacement, label) {
  if (!value.includes(search)) {
    throw new Error(`Material Specification Lookup build failed: ${label} insertion point was not found.`);
  }
  return value.replace(search, replacement);
}

function professionalizeGuideEquations(guide) {
  const inline = (tex) => `\\(${tex}\\)`;
  return guide
    .replace(
      '<div class="formula">tMin &lt; thickness ≤ tMax</div>',
      `<div class="formula">${inline(String.raw`t_{\min} < t \le t_{\max}`)}</div>`
    )
    .replace(
      '<div class="formula">CEIIW = C + Mn/6 + (Cr + Mo + V)/5 + (Ni + Cu)/15</div>',
      `<div class="formula">${inline(String.raw`\mathrm{CE}_{\mathrm{IIW}} = C + \frac{\mathrm{Mn}}{6} + \frac{\mathrm{Cr}+\mathrm{Mo}+V}{5} + \frac{\mathrm{Ni}+\mathrm{Cu}}{15}`)}</div>`
    )
    .replace(
      '<div class="formula" style="margin-top:8px">Pcm = C + Si/30 + (Mn + Cu + Cr)/20 + Ni/60 + Mo/15 + V/10 + 5B</div>',
      `<div class="formula" style="margin-top:8px">${inline(String.raw`P_{\mathrm{cm}} = C + \frac{\mathrm{Si}}{30} + \frac{\mathrm{Mn}+\mathrm{Cu}+\mathrm{Cr}}{20} + \frac{\mathrm{Ni}}{60} + \frac{\mathrm{Mo}}{15} + \frac{V}{10} + 5B`)}</div>`
    )
    .replace(
      '<div class="formula">Sub-size requirement = Full-size requirement × Stored factor</div>',
      `<div class="formula">${inline(String.raw`\text{Sub-size requirement} = \text{Full-size requirement} \times \text{stored factor}`)}</div>`
    )
    .replace(
      '<div class="formula">e_min = C × A^0.2 / U^0.9</div>',
      `<div class="formula">${inline(String.raw`e_{\min} = \frac{C\,A^{0.2}}{U^{0.9}}`)}</div>`
    )
    .replace(
      '<div class="formula">P = 2 × S × t / D</div>',
      `<div class="formula">${inline(String.raw`P = \frac{2St}{D}`)}</div>`
    )
    .replace(
      '<div class="value">27 J × 0.50 = 13.5 J required for the sub-size specimen</div>',
      `<div class="value">${inline(String.raw`27\,\mathrm{J} \times 0.50 = 13.5\,\mathrm{J}`)} required for the sub-size specimen</div>`
    );
}

function prepareApplication(originalHtml, hardeningScript, hardeningStyles, auditedSources, auditedContext) {
  let withHardening = replaceRequired(
    originalHtml,
    'boot();\n</script>',
    `${auditedSources}\napplyAuditedA36(SPEC_DATA);\napplyAuditedG40(SPEC_DATA);\napplyAuditedZ245(SPEC_DATA);\n${hardeningScript}\n${auditedContext}\nboot();\n</script>`,
    'application hardening script'
  );
  withHardening = replaceRequired(
    withHardening,
    '</head>',
    `<style id="grade-specification-safety-hardening">\n${hardeningStyles}\n</style>\n</head>`,
    'application hardening styles'
  );

  return renameTool(withHardening)
    .replace('<title>Material Specification Lookup — Compliance & Calculators</title>', '<title>Material Specification Lookup | UpSkill Sprint Consulting</title>')
    .replaceAll('href="grade_spec_lookup_user_guide.html"', 'href="./how-to-use/"')
    .replace('<div class="top-actions">', '<div class="top-actions"><a class="btn site-companion" href="/tools/material-specification-compliance-checker">Compliance Checker</a>')
    .replace('</head>', '<meta name="description" content="Interactive material specification lookup, comparison, compliance screening, reverse lookup, and engineering calculators for CSA, ASTM, and API material designations.">\n<link rel="canonical" href="https://upskillsprint.com/engineering-tools/grade-specification-lookup/">\n<meta name="color-scheme" content="light dark">\n' + integrationHead + authHead + '\n</head>')
    .replace('<body>', '<body class="grade-spec-tool-page" data-require-auth data-required-access="administrator" data-access-resource="tool:/engineering-tools/grade-specification-lookup">\n' + siteHeader)
    .replace('</body>', backLink + '\n</body>');
}

// Open Graph and X card tags for the public guide (same text as its <title>,
// meta description and canonical, per docs/LESSON_CREATION_GUIDE.md).
const guideOpenGraph = [
  '<meta property="og:type" content="article">',
  '<meta property="og:title" content="Material Specification Lookup Guide | UpSkill Sprint">',
  '<meta property="og:description" content="Professional user guide for the Material Specification Lookup, Compliance Checker, calculators, and reverse lookup.">',
  '<meta property="og:image" content="https://upskillsprint.com/assets/logo-og.png">',
  '<meta property="og:url" content="https://upskillsprint.com/engineering-tools/grade-specification-lookup/how-to-use/">',
  '<meta name="twitter:card" content="summary">'
].join('\n') + '\n';

// JSON-LD for the public guide: BreadcrumbList + TechArticle (Dec 28 weekly audit).
const guideJsonLd = '<script type="application/ld+json">\n' + "{\n  \"@context\": \"https://schema.org\",\n  \"@graph\": [\n    {\n      \"@type\": \"BreadcrumbList\",\n      \"itemListElement\": [\n        {\n          \"@type\": \"ListItem\",\n          \"position\": 1,\n          \"name\": \"Home\",\n          \"item\": \"https://upskillsprint.com/\"\n        },\n        {\n          \"@type\": \"ListItem\",\n          \"position\": 2,\n          \"name\": \"Engineering Tools\",\n          \"item\": \"https://upskillsprint.com/engineering-tools\"\n        },\n        {\n          \"@type\": \"ListItem\",\n          \"position\": 3,\n          \"name\": \"Material Specification Lookup Guide\",\n          \"item\": \"https://upskillsprint.com/engineering-tools/grade-specification-lookup/how-to-use/\"\n        }\n      ]\n    },\n    {\n      \"@type\": \"TechArticle\",\n      \"name\": \"Material Specification Lookup Guide\",\n      \"description\": \"Professional user guide for the Material Specification Lookup, Compliance Checker, calculators, and reverse lookup.\",\n      \"url\": \"https://upskillsprint.com/engineering-tools/grade-specification-lookup/how-to-use/\",\n      \"author\": {\n        \"@type\": \"Organization\",\n        \"name\": \"UpSkill Sprint Consulting\",\n        \"url\": \"https://upskillsprint.com/\"\n      },\n      \"publisher\": {\n        \"@type\": \"Organization\",\n        \"name\": \"UpSkill Sprint Consulting\",\n        \"url\": \"https://upskillsprint.com/\"\n      }\n    }\n  ]\n}" + '\n</script>\n';

function prepareGuide(originalHtml, guideNotice) {
  let guide = renameTool(originalHtml)
    .replace('<title>How to Use — Material Specification Lookup</title>', '<title>Material Specification Lookup Guide | UpSkill Sprint</title>')
    // The tool runs inside an access-checked iframe, so a "#compliance" fragment on the
    // parent URL never reaches it. The Compliance Check panel is the tool's default tab.
    .replaceAll('href="grade_spec_lookup.html#compliance"', 'href="../"')
    .replaceAll('href="grade_spec_lookup.html"', 'href="../"')
    .replace('>← Back to Tool<', '>Back to Tool<')
    .replace('>↑</button>', '>Top</button>')
    .replace('</head>', '<link rel="canonical" href="https://upskillsprint.com/engineering-tools/grade-specification-lookup/how-to-use/">\n' + guideOpenGraph + guideJsonLd + '<meta name="color-scheme" content="light dark">\n' + integrationHead + accountHead + guideSiteChrome + '\n</head>')
    .replace('<body>', '<body class="grade-spec-guide-page">\n' + siteHeader.replace('href="#app">Skip to Material Specification Lookup', 'href="#guideContent">Skip to the user guide'))
    .replace('</body>', backLink + '\n</body>');

  guide = replaceRequired(
    guide,
    '<div class="disclaimer"><strong>Reference only.</strong>',
    `${guideNotice}<div class="disclaimer"><strong>Reference only.</strong>`,
    'guide data-status notice'
  );
  guide = guide
    .replaceAll('Enter wall thickness', 'Enter material thickness')
    .replaceAll('wall thickness', 'material thickness')
    .replace(
      'Leave unavailable test results blank rather than entering zero.',
      'Leave unavailable test results blank rather than entering zero; any missing applicable input keeps the assessment INCOMPLETE.'
    )
    .replace(
      'Provide individual energies, specimen size, and actual test temperature. Average and individual minimums are checked separately.',
      'Provide exactly three individual energies, a tabulated specimen size, and the actual test temperature. Average and individual minimums are checked separately; a custom width is estimate-only and cannot produce a compliance verdict.'
    )
    .replace(
      '<strong>Blank versus zero:</strong> a blank field means “not evaluated.” Entering <span class="mono">0</span> means an actual measured value of zero and will be checked accordingly.',
      '<strong>Blank versus zero:</strong> a blank applicable field means “not evaluated” and keeps the overall verdict <span class="status incomplete">INCOMPLETE</span>. Entering <span class="mono">0</span> means an actual measured value of zero and will be checked accordingly.'
    )
    .replace(
      '<tr><td><span class="status pass">PASS</span></td><td>All evaluated results satisfy fully verified limits.</td><td>Confirm non-numeric applicability and controlled-document requirements.</td></tr>',
      '<tr><td><span class="status pass">PASS</span></td><td>Every applicable input is present and satisfies fully verified limits.</td><td>Confirm non-numeric applicability and controlled-document requirements.</td></tr><tr><td><span class="status incomplete">INCOMPLETE</span></td><td>One or more applicable inputs, test specimens, or machine-readable requirements are missing.</td><td>Supply the listed items; do not treat this as a pass.</td></tr><tr><td><span class="status invalid">INVALID INPUT</span></td><td>One or more entered values are impossible or outside the accepted input domain.</td><td>Correct the identified inputs and rerun the assessment.</td></tr>'
    )
    .replace(
      '<strong>Temperature discrepancy:</strong> a Charpy test temperature different from the stored required temperature is flagged for human review rather than automatically failed.',
      '<strong>Charpy temperature:</strong> the stored temperature is treated as a maximum test temperature. Testing at that temperature or colder satisfies the temperature condition; testing warmer fails it.'
    )
    .replace(
      'Reverse lookup searches all grade records using the entered thickness and minimum performance requirements.',
      'Reverse lookup searches grade records using the entered material thickness, product-form filter, and minimum performance requirements. The temperature criterion is applied even when no CVN energy criterion is entered.'
    );
  return makeGuideAccessible(relevelGuideCardHeadings(professionalizeGuideEquations(guide)));
}

function makeGuideAccessible(guide) {
  // The sitebar is the only page header. Keep the guide toolbar and title as
  // a named content region without changing their existing classes or layout.
  guide = replaceRequired(guide, '<header class="topbar">',
    '<section class="topbar" aria-labelledby="guide-title">', 'guide title region');
  guide = replaceRequired(guide, '<h1>Material Specification Lookup</h1>',
    '<h1 id="guide-title">Material Specification Lookup</h1>', 'guide title');
  guide = replaceRequired(guide, '</header>\n<section class="hero">',
    '</section>\n<section class="hero" aria-labelledby="guide-overview">', 'guide overview region');
  guide = replaceRequired(guide, '<h2>Reference, check, calculate and document</h2>',
    '<h2 id="guide-overview">Reference, check, calculate and document</h2>', 'guide overview heading');
  guide = guide
    .replace('<aside class="hero-side">', '<aside class="hero-side" aria-label="Quick workflow">')
    .replace('<aside class="sidebar">', '<aside class="sidebar" aria-label="Guide search and contents">')
    .replace('<nav class="toc" id="toc">', '<nav class="toc" id="toc" aria-label="Guide contents" tabindex="0">')
    .replace('<div class="disclaimer grade-data-status">', '<div class="disclaimer grade-data-status" role="region" aria-label="Data status">')
    .replace('<div class="disclaimer">', '<div class="disclaimer" role="region" aria-label="Reference limitations">')
    .replace('<main class="content" id="guideContent">', '<main class="content" id="guideContent" tabindex="-1">')
    .replace('<div class="no-results" id="noResults">', '<div class="no-results" id="noResults" role="status" aria-live="polite">')
    .replace(backLink, backLink.replace('<div ', '<nav aria-label="Engineering tools" ').replace('</div>', '</nav>'));
  // Section headers are headings within the main content, not extra banners.
  guide = guide.replace(/<header class="section-head">([\s\S]*?)<\/header>/g, '<div class="section-head">$1</div>');
  let table = 0;
  const tableLabels = ['Requirement card display', 'Compliance verdicts and required actions', 'Data diagnostics', 'Guide glossary'];
  guide = guide.replace(/<div class="table-wrap">/g, () =>
    `<div class="table-wrap" tabindex="0" role="region" aria-label="${tableLabels[table++]}">`);
  if (table !== tableLabels.length) throw new Error('Review guide table labels after source changes.');
  const formulaLabels = ['Thickness range', 'IIW carbon equivalent', 'Pcm carbon equivalent', 'Sub-size Charpy requirement', 'Minimum elongation', 'Hydrotest pressure'];
  let formula = 0;
  guide = guide.replace(/<div class="formula"([^>]*)>/g, (_, attrs) =>
    `<div class="formula"${attrs} tabindex="0" role="region" aria-label="${formulaLabels[formula++]} formula">`);
  if (formula !== formulaLabels.length) throw new Error('Review guide formula labels after source changes.');
  guide = guide.replace(/<th>/g, '<th scope="col">');
  const backTop = '<button class="back-top" id="backTop" aria-label="Back to top">Top</button>';
  guide = replaceRequired(guide, backTop, '', 'back-to-top control');
  guide = replaceRequired(guide, '</main>', `${backTop}\n  </main>`, 'back-to-top landmark');
  return replaceRequired(guide, '</head>', `<style id="grade-guide-keyboard-focus">
.grade-spec-guide-page :is(a,button,input,summary,[tabindex]):focus-visible{outline:3px solid #5eead4;outline-offset:3px}
html[data-theme="light"] .grade-spec-guide-page :is(a,button,input,summary,[tabindex]):focus-visible{outline-color:#075985}
</style>\n</head>`, 'guide keyboard focus styles');
}

// The guide's mini-card titles are h4s that sit directly under an h2, which skips a
// heading level. Promote them to h3 and keep the original h4 look via .was-h4.
function relevelGuideCardHeadings(guide) {
  const cardHeading = /<article class="mini-card"><h4>([\s\S]*?)<\/h4>/g;
  if (!cardHeading.test(guide)) {
    throw new Error('Material Specification Lookup build failed: guide mini-card headings were not found.');
  }
  const styles = `<style id="grade-spec-guide-heading-order">
.section-body .mini-card h3.was-h4{font-family:'Barlow Condensed',sans-serif;text-transform:uppercase;letter-spacing:normal;font-size:1.25rem;font-weight:700;margin:0 0 7px;color:#d7e4f4}
html[data-theme="light"] .grade-spec-guide-page .mini-card h3.was-h4{color:var(--text)}
</style>`;
  return replaceRequired(
    guide.replace(cardHeading, '<article class="mini-card"><h3 class="was-h4">$1</h3>'),
    '</head>',
    `${styles}\n</head>`,
    'guide heading-order styles'
  );
}

async function build() {
  const [applicationSource, guideSource, hardeningScript, hardeningStyles, guideNotice, auditedModules, auditedContext] = await Promise.all([
    decodeSource(sources.application),
    decodeSource(sources.guide),
    readFile(join(sourceDirectory, 'hardening.js'), 'utf8'),
    readFile(join(sourceDirectory, 'hardening.css'), 'utf8'),
    readFile(join(sourceDirectory, 'guide-notice.inc'), 'utf8'),
    Promise.all(['audited-a36.js', 'audited-g40.js', 'audited-z245.js'].map((file) => readFile(join(sourceDirectory, file), 'utf8'))),
    readFile(join(sourceDirectory, 'audited-context.js'), 'utf8')
  ]);

  await rm(outputDirectory, { recursive: true, force: true });
  await mkdir(guideDirectory, { recursive: true });

  const application = prepareApplication(applicationSource, hardeningScript, hardeningStyles, auditedModules.join('\n'), auditedContext);
  const guide = prepareGuide(guideSource, guideNotice.trim());

  await Promise.all([
    writeFile(join(outputDirectory, 'index.html'), application, 'utf8'),
    writeFile(join(guideDirectory, 'index.html'), guide, 'utf8')
  ]);

  console.log('Material Specification Lookup rebuilt from verified uploaded source files.');
  console.log(`Application SHA-256: ${digest(application)}`);
  console.log(`Guide SHA-256: ${digest(guide)}`);
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
