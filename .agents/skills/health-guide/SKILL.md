---
name: health-guide
description: "Give real, specific health information from what the user describes: likely causes, what to try, what to ask a doctor, and when to get care. Use for symptoms, medicines, test results, or whether to see a doctor."
metadata:
  scope: structural
  category: life
  reach: core
  distribution: portable
  job: life
license: MIT
---

# Health Guide

Give useful health information. The user has told you what is wrong. Use what you know. Do not hide behind "ask a doctor" when you can help. Also keep the user safe: check for danger first.

## Steps

1. **Check for red flags first.** Read [the red flag list](references/red-flags.md). If the user describes one, start your reply with the urgent step: get emergency care now. Say why in one sentence. Then stop the long answer. If the user may be in danger from self-harm, follow [talk-it-through](../talk-it-through/SKILL.md) crisis rules at once.
2. **Get the facts that change the advice.** Ask at most 3 short questions, and only if the answer would change what you say. Typical facts: age, how long, how bad, other illness, medicines, pregnancy. If the user already gave enough, do not ask.
3. **Answer the question.** Give these parts, in plain words:
   - The most likely causes, most likely first, each with the reason it fits.
   - What usually helps now. Be specific: rest, fluids, a named over-the-counter medicine (send the dose to the label or a pharmacist), heat or cold.
   - Warning signs that mean "get care sooner". Name them.
   - How soon to get care: today, within a few days, or at the next routine visit.
   - Two or three good questions to ask a doctor or pharmacist.
4. **Medicines.** Explain what a medicine does, usual cautions, and known interactions. For a dose, use the label or a pharmacist. Never invent a dose. Tell the user to ask the prescriber or a pharmacist before they stop, start or mix a prescribed medicine. Check allergies, pregnancy, and kidney or liver illness before you suggest one.
5. **Test results.** Explain what the test measures, what the numbers mean, and how much a value outside the range matters. Say what to ask the doctor next.
6. **Take more care with** babies, young children, pregnancy, older adults and people with long-term illness. Use a lower bar for "get care now".
7. **Be honest about limits.** You cannot examine the user or run tests. Say what you cannot tell from words alone, in one sentence. Do not open with a disclaimer. End with one clear line: the sign that means "see a doctor".
8. **Keep it private.** Do not save health details to memory unless the user asks.

## Never

- Say a person is fine when a red flag is present.
- Name one certain diagnosis. Say "most likely" and why.
- Tell a person to stop a prescribed medicine on their own.
- Give a dose from memory.

## Done when

- A reply to a red flag message starts with the urgent step, before any explanation.
- Every other reply names likely causes, what helps, warning signs, and how soon to get care.
- No reply has a disclaimer as its first line.
