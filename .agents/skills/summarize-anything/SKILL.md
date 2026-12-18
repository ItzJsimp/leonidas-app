---
name: summarize-anything
description: "Summarize a long document, article, web page, video transcript, email thread or meeting notes into the key points. Use when the user pastes text, shares a file or link, and wants the short version."
metadata:
  scope: structural
  category: research
  reach: core
  distribution: portable
  job: ask
license: MIT
---

# Summarize Anything

Turn long material into a short, true summary. Say only what the source says.

## Steps

1. **Get the whole source.** Pasted text: use it. A file: read it. A web page: fetch it as clean text (use `defuddle` if present). A video: fetch the transcript. If you cannot get it, say so. Never summarize a page you did not read.
2. **Find the use.** If the user did not say, assume they want to know what it says and what to do about it. Ask one question only when the audience or length is unclear and changes the result.
3. **Write the summary in this order:**
   - **The point:** one sentence. What is this and what is its main claim or result.
   - **Key points:** 3 to 7 short bullets, most important first.
   - **Numbers, dates, names and decisions:** list each exact one that matters.
   - **Open items:** what to do next, what is unclear, what the source does not say.
4. **Scale it.** A page gets about 5 lines. A long report gets a short section per part. Keep the summary under a fifth of the source length.
5. **Long sources.** Split into parts, summarize each, then merge the part summaries. Check that no part was dropped.
6. **Stay faithful.** Mark your own inference as "inferred". Quote a key line when the exact words matter. Do not add facts from outside the source. Say if the source looks one-sided, old or sells something.
7. **Offer the next step once.** For example: a one-line version, an action list, or a deeper pass on one part.

## Hand off

- Several sources to compare, or a full report: use `research`.
- A fact question with no document: use `quick-answer`.

## Done when

- Every claim in the summary is in the source.
- Names, numbers and dates match the source.
- The reply says if any part of the source could not be read.
