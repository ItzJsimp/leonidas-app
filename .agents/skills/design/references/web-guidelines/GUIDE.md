# Web interface guidelines check

Check named UI code against the Vercel Web Interface Guidelines. The rules live upstream and change, so fetch them fresh for each review.

1. Get the files to check. If the user named none, ask for a file or a glob.
2. Fetch the rules: `https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md` (a web fetch tool). The fetched text holds every rule and the output format.
3. Read each file and check it against every fetched rule.
4. Report each finding as `file:line: rule: fix`, one line each, most severe first.

No network: say so, and use the [ux-heuristics WCAG checklist](../ux-heuristics/references/wcag-checklist.md) instead.

Rules: [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines) (MIT, see [LICENSE](LICENSE)). This guide is house text: the upstream wrapper skill had no license.
