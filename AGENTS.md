# Repository agent guidance

## Standing rule: no accidental GitHub mentions

**Mandatory for every AI agent and everyone contributing on GitHub.** In PR #632, unfilled
`@CR@`-style placeholders notified 12 unrelated GitHub users.

- Never write `@` directly before a word in commits, PR titles or descriptions, issue or PR comments, or review replies. GitHub notifies that user as soon as the text is saved.
- Wrap code, decorators, email addresses, handles, and any example username in backticks, for example `@media` or `hello@upskillsprint.com`. PR titles are plain text, so reword a title to avoid such a mention.
- Never use placeholders delimited by at signs, such as `@NAME@`. Use `{{NAME}}` instead.
- Only tag a person when Ernest explicitly asks you to tag that person.
- Fill in every placeholder and check for stray mentions before saving or publishing any PR text. Check commit messages before committing.
- If someone was pinged by mistake, fix the text right away and tell Ernest. Do not repeat the bare mention and never force-push.
- Run `node scripts/check-stray-mentions.mjs <file>` on saved PR text, comments, and commit messages before publishing. The read-only workflow `.github/workflows/no-stray-mentions.yml` is a backstop; it cannot prevent the first notification.

## UpSkillSprint Plotly

Before planning or modifying UpSkillSprint Plotly, read [the development roadmap](docs/upskillsprint-plotly/ROADMAP.md). Follow the authorized phase, shared data architecture, validation gates and review requirements documented there. Verify implementation status against the code and open pull requests. Do not merge or deploy to production without explicit approval.

Follow any more specific instructions in nested directories and existing project documentation. This guidance does not replace existing workflows for unrelated features.
