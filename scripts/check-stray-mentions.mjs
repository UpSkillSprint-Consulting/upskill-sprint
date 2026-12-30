#!/usr/bin/env node
// Detect accidental GitHub mentions before saving commits, pull requests, or comments.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ALLOWED_MENTIONS = new Set(['dependabot', 'netlify']);

function blank(text) {
  return text.replace(/[^\n]/g, ' ');
}

function escaped(text, index) {
  let count = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) count++;
  return count % 2 === 1;
}

function maskInlineCode(text) {
  const runs = [...text.matchAll(/\x60+/g)].map(m => ({ index: m.index, length: m[0].length }));
  // Index closing runs by length so unmatched delimiters do not cause repeated scans.
  const byLength = new Map();
  for (const run of runs) {
    if (!byLength.has(run.length)) byLength.set(run.length, []);
    byLength.get(run.length).push(run);
  }
  const cursors = new Map();
  let result = '';
  let copied = 0;
  for (const run of runs) {
    if (run.index < copied) continue;
    let start = run.index;
    let length = run.length;
    if (escaped(text, start)) {
      start++;
      length--;
    }
    if (!length) continue;
    const candidates = byLength.get(length) || [];
    let cursor = cursors.get(length) || 0;
    while (cursor < candidates.length && candidates[cursor].index <= run.index) cursor++;
    cursors.set(length, cursor);
    const close = candidates[cursor];
    if (!close) continue;
    const end = close.index + close.length;
    result += text.slice(copied, start) + blank(text.slice(start, end));
    copied = end;
  }
  return result + text.slice(copied);
}

// Preserve offsets and line numbers while removing Markdown code.
export function stripCode(input) {
  const text = String(input ?? '');
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
  let result = '';
  let prose = '';
  let fence = null;

  function flush() {
    // Inline code spans cannot cross paragraph boundaries.
    result += prose.split(/(\n[ \t]*\r?\n)/).map((part, i) => i % 2 ? part : maskInlineCode(part)).join('');
    prose = '';
  }

  for (const line of lines) {
    const content = line.replace(/\r?\n$/, '');
    if (fence) {
      result += blank(line);
      const close = content.match(/^ {0,3}(\x60{3,}|~{3,})[ \t]*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null;
      continue;
    }
    const open = content.match(/^ {0,3}(\x60{3,}|~{3,})(.*)$/);
    if (open && !(open[1][0] === '\x60' && open[2].includes('\x60'))) {
      flush();
      fence = { char: open[1][0], length: open[1].length };
      result += blank(line);
    } else {
      prose += line;
    }
  }
  flush();
  return result;
}

export function findStrayMentions(input, { markdown = true } = {}) {
  const text = markdown ? stripCode(input) : String(input ?? '');
  const findings = [];
  const pattern = /@([A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?)(?:\/([A-Za-z0-9][A-Za-z0-9_-]*))?/g;
  let line = 1;
  let lineStart = 0;
  let scanned = 0;

  for (const match of text.matchAll(pattern)) {
    const index = match.index;
    while (scanned < index) {
      if (text[scanned] === '\n') {
        line++;
        lineStart = scanned + 1;
      }
      scanned++;
    }
    const previous = index > 0 ? Array.from(text.slice(Math.max(0, index - 2), index)).pop() : '';
    if (/[\p{L}\p{N}]/u.test(previous)) continue;
    // Email local parts may also end in punctuation, such as a plus tag.
    if (previous && /[._%+\-]/.test(previous)) {
      const domain = text.slice(index + 1).match(/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/);
      let start = index - 1;
      while (start > 0 && /[\p{L}\p{N}._%+\-]/u.test(text[start - 1])) start--;
      if (domain && /[\p{L}\p{N}]/u.test(text.slice(start, index))) continue;
    }
    // Markdown italics can wrap a mention: _ followed by the mention.
    if (previous === '_' ) {
      const domain = text.slice(index + 1).match(/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/);
      if (domain) continue;
    }
    const name = match[1];
    const team = match[2];
    if (!team && ALLOWED_MENTIONS.has(name.toLowerCase())) continue;
    findings.push({
      match: match[0],
      line,
      column: index - lineStart + 1,
    });
  }
  return findings;
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
}

export function readPullRequest(eventPath, cwd = process.cwd()) {
  const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  const pr = event.pull_request;
  if (!pr) throw new Error('The GitHub event does not contain a pull request.');
  const base = pr.base?.sha;
  const head = pr.head?.sha;
  for (const sha of [base, head]) {
    if (typeof sha !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha)) {
      throw new Error('The pull request event is missing a valid base or head commit.');
    }
  }
  const log = git(cwd, ['log', '-z', '--reverse', '--format=%H%n%B', base + '..' + head, '--']);
  const sources = [
    { source: 'PR title', text: pr.title ?? '', markdown: false },
    { source: 'PR description', text: pr.body ?? '' },
  ];
  for (const entry of log.split('\0')) {
    if (!entry) continue;
    const record = entry.replace(/^\n/, '');
    const split = record.indexOf('\n');
    const sha = split < 0 ? record : record.slice(0, split);
    sources.push({
      source: 'Commit ' + sha.slice(0, 12),
      text: split < 0 ? '' : record.slice(split + 1),
    });
  }
  return sources;
}

export function report(sources) {
  const errors = [];
  for (const { source, text, markdown = true } of sources) {
    for (const finding of findStrayMentions(text, { markdown })) {
      errors.push(source + ':' + finding.line + ':' + finding.column + ': stray mention ' + finding.match);
    }
  }
  if (errors.length) {
    return {
      code: 1,
      output: [
        'Found ' + errors.length + ' stray GitHub mention(s). GitHub may notify these accounts.',
        ...errors.map(error => '- ' + error),
        '',
        'How to fix: edit the PR title or description and wrap code, decorators, email addresses, handles,',
        'and example usernames in backticks (PR titles are plain text; reword titles instead).',
        'Fill in every placeholder before saving, and use {{NAME}} for placeholders in templates.',
        'Only tag a person when Ernest explicitly asks. If someone was pinged by mistake, fix the text',
        'right away, tell Ernest, and do not repeat the bare mention.',
        'For a commit message that has not been pushed, correct it before pushing.',
        'Never force-push a pushed commit; tell Ernest about an offending pushed commit.',
      ].join('\n'),
    };
  }
  return { code: 0, output: 'No stray GitHub mentions found.' };
}

function main(args) {
  let sources;
  if (args.length === 1 && args[0] === '--event') {
    if (!process.env.GITHUB_EVENT_PATH) throw new Error('GITHUB_EVENT_PATH is not set.');
    sources = readPullRequest(process.env.GITHUB_EVENT_PATH);
  } else if (args.length === 2 && args[0] === '--event') {
    sources = readPullRequest(args[1]);
  } else if (args.length === 2 && args[0] === '--title') {
    sources = [{ source: 'PR title', text: args[1], markdown: false }];
  } else if (args.length > 0 && !args[0].startsWith('--')) {
    sources = args.map(file => ({
      source: file === '-' ? 'stdin' : file,
      text: fs.readFileSync(file === '-' ? 0 : file, 'utf8'),
    }));
  } else {
    throw new Error('Usage: node scripts/check-stray-mentions.mjs <file ...|-> | --title <title> | --event [event.json]');
  }
  const result = report(sources);
  (result.code ? console.error : console.log)(result.output);
  process.exitCode = result.code;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error('Unable to check for stray GitHub mentions: ' + error.message);
    process.exitCode = 2;
  }
}
