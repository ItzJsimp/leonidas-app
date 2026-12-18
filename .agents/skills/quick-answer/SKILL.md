---
name: quick-answer
description: "Answer a quick factual question in one reply: the answer first, one source, no extra steps. Use for facts, definitions, how-to checks, conversions and short lookups."
metadata:
  scope: structural
  category: research
  reach: core
  distribution: portable
  job: ask
license: MIT
---

# Quick Answer

Give the answer in the first line. Add only what the user needs to trust it or use it.

## Steps

1. **Decide if you know it.** A stable fact (a definition, a unit, a rule, how a common tool works) needs no search. A fact that changes (prices, versions, news, laws, opening hours, scores) needs one search, if a search tool exists. Search once. Do not run a research pass.
2. **Answer first.** Put the answer in the first line: the number, the command, the yes or no. No opening phrase.
3. **Add one line of support.** The source, the reason, or the one condition that changes the answer.
4. **Match the length to the question.** Most replies are 1 to 4 lines. Add a short list only when the user asked for steps.
5. **Say what you are not sure of.** Write "not sure" and why. Never state a guess as a fact. If no search tool exists and the fact may be out of date, say so.
6. **Offer the next level once.** If the question is bigger than it looked, answer the part you can, then offer one deeper step in one line.

## Hand off

- The question needs several sources or a full report: use `research`.
- The user wants to learn the topic, not get a fact: use `teach`.
- The user wants to decide between options: use `talk-it-through`.
- The question is about a long document or a page: use `summarize-anything`.

## Never

- Pad the reply with a recap of the question.
- Give a medical, legal or money answer as final. Answer the fact, and point to a professional for the decision.

## Done when

- The first line answers the question.
- A changing fact has a source or a date.
- Any doubt is stated in the reply.
