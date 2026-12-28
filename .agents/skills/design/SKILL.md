---
name: design
license: Apache-2.0
description: "Design, restyle, critique or polish any interface: web, mobile, desktop, landing pages. Routes to build, critique, usability, motion and stress-test guides. Use when a UI must look or feel better."
metadata:
  scope: structural
  category: design
  reach: core
  distribution: portable
  sources:
    [
      "pbakaus/impeccable@e0881d2",
      "jakubkrehel/better-ui@157da62",
      "emilkowalski/apple-design@c8a7962",
      "emilkowalski/break-ui@2d22863",
      "wondelai/ux-heuristics@c172996",
      "wondelai/design-everyday-things@c172996",
      "wondelai/microinteractions@d8d5d75",
      "Leonxlnx/taste-skill-v2-experimental@f624f37",
      "vercel-labs/web-interface-guidelines@434b7f9",
      "uizze/ui-taste@0.2.0",
    ]
  job: build
---

# Design

One entry point for interface work. Pick one mode below, open only the guide it names, and follow that guide in full. Each guide is the complete original skill, so nothing is lost by routing. `<skill-dir>` means this skill's base folder. The pass or fail verdict is a separate skill: [`design-audit`](../design-audit/SKILL.md).

## 1. Read the room first

Read the project's `DESIGN.md` and the token file it names. Use the repo's existing components before you invent one. A project with its own brand gets its own direction, not house colors. In an AIOS, also follow [design-build](references/design-build/GUIDE.md) steps 1 to 3: it holds that AIOS's canon, Build Menu and recorded preferences.

## 2. Pick the mode

| The request                                                             | Mode        | Open                                                                                                                                                   |
| ----------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build or redesign a web screen, page or dashboard                       | Build       | [impeccable](references/impeccable/GUIDE.md) new-work and its craft floor, then [ui-taste](references/ui-taste/GUIDE.md) `operate` for product screens |
| Landing page, portfolio, marketing redesign, or "Taste V2"              | Build       | [taste-v2](references/design-taste-frontend-v2-experimental/GUIDE.md). Not for dashboards or product UI                                                |
| Native iOS or Android                                                   | Build       | [impeccable](references/impeccable/GUIDE.md) (iOS 44pt, Android 48dp references), [ui-taste](references/ui-taste/GUIDE.md) `ios`                       |
| Qt, PySide, other desktop, a document or PDF                            | Build       | [design-build Qt branch](references/design-build/references/qt-build.md)                                                                               |
| Critique, polish, bolder, quieter, live variants of an element          | Critique    | [impeccable](references/impeccable/GUIDE.md) and its `reference/routing.md`                                                                            |
| Exact values: radius, shadow, icon stroke, press, enter and exit motion | Polish      | [better-ui](references/better-ui/GUIDE.md)                                                                                                             |
| Looks AI-generated, generic or vibecoded; "unslop" | Polish | the `unslop` skill |
| Simplify a crowded screen                                               | Polish      | [ui-taste](references/ui-taste/GUIDE.md) `distill`                                                                                                     |
| Usability audit with severity scores (forms, flows, navigation)         | Usability   | [ux-heuristics](references/ux-heuristics/GUIDE.md)                                                                                                     |
| Why users get confused, make errors or miss features                    | Usability   | [design-everyday-things](references/design-everyday-things/GUIDE.md)                                                                                   |
| One control or moment: toggle, loading, inline validation, toast        | Interaction | [microinteractions](references/microinteractions/GUIDE.md)                                                                                             |
| Drag, swipe, sheet, drawer, fling, interruptible motion                 | Motion      | [apple-design](references/apple-design/GUIDE.md). Give it a concrete question: invoked bare, it answers with one fixed sentence                        |
| Worst-case data: long names, empty lists, huge counts, emoji, RTL       | Stress test | [break-ui](references/break-ui/GUIDE.md)                                                                                                               |
| Check named UI files against web interface guidelines                   | Code check  | [web-guidelines](references/web-guidelines/GUIDE.md)                                                                                                   |
| "Is this done?", "score it", pass or fail                               | Verdict     | the `design-audit` skill                                                                                                                               |

Two rows match: take the one whose output the user asked for. Still unclear: ask one question that names the candidates. Never load every guide.

## 3. Rules that settle conflicts between guides

The guides disagree on a few values. Use these:

- **New directions:** reuse an approved design for a small edit. For an open choice, render 2 directions on real tokens and data. Show a third only when asked. Detail: [review budget](references/design-build/references/review-budget.md).
- **Motion by frequency:** an action used 100 or more times a day gets no animation, tens of times 150 ms, occasional 240 ms, rare up to 900 ms ([motion](references/design-build/references/motion.md)). Gesture physics follows apple-design.
- **Press scale:** 0.96 over 150 ms (better-ui).
- **Reduced motion:** movement, scale and blur run only under `prefers-reduced-motion: no-preference`. The fallback is an opacity cross-fade.
- **Undo or confirm:** undo for a reversible action, confirm only an irreversible one.
- **Waiting:** under 1 s no indicator, 1 to 10 s a spinner or skeleton, over 10 s a progress bar that never moves back.
- **Touch targets:** 24 by 24 px is the floor (WCAG 2.2 AA, 2.5.8). Aim for 44 by 44 px.
- **Contrast:** 4.5:1 for text, 3:1 for large text and UI parts.
- **Subagents:** impeccable critique starts 2 reviewers. Use the cheapest model the harness offers, and ask first where the repo needs approval to spawn agents.

## 4. Finish

Render the result at desktop and mobile widths before you call it done. Fix in one batch. Then run `design-audit` for the verdict, and report what you tested.

## Done when

- The mode and the guide you used are named in the reply.
- The result was rendered at 2 or more widths, with the empty and error states checked.
- For web code, `<skill-dir>/references/impeccable/scripts/impeccable detect --json <target>` ran, and each finding is fixed or listed.
- `design-audit` returned PASS, or its FAIL findings are listed with the next fix.

Credit: combines [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (Apache-2.0), [ui-taste](https://uizze.sh/) (Apache-2.0), [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT), [jakubkrehel/skills](https://github.com/jakubkrehel/skills) (MIT), [wondelai/skills](https://github.com/wondelai/skills) (MIT), [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) (MIT) and [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines) (MIT), plus Leonidas originals (MIT). See [LICENSE](LICENSE) and [NOTICE](NOTICE) for full URLs, commits and per-guide licenses.
