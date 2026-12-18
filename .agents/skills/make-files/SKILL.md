---
name: make-files
description: "Make a document, spreadsheet, slide deck, PDF or report file, and analyze numbers or a spreadsheet. Use for a file to open or send, a table of data, a chart, totals, or what the numbers show."
metadata:
  scope: structural
  category: efficiency
  reach: core
  distribution: portable
  job: write
license: MIT
---

# Make Files

Produce a real file the user can open, and check it before you hand it over. For numbers, find the answer with a script, not by eye.

## Steps

1. **Pick the format from the use.** A letter, report or guide: a document (`.docx` or Markdown). Rows and totals: a spreadsheet (`.xlsx` or `.csv`). A talk: slides. A fixed layout to send: PDF. If the user does not say, pick the simplest format that fits and say which.
2. **Use what is installed.** Check for a tool or library that writes the format. If none exists, write a format any app opens (Markdown, HTML, CSV) and say how to convert it. Never claim a file exists that you did not write.
3. **Get the content right first.** Ask only for what is missing: the audience, the key points, the data. Build the structure (headings, columns, slides), then fill it.
4. **Make it clean.** Short headings. One style. Numbers aligned, with units. In a spreadsheet: a header row, one table per sheet, and formulas for totals, not typed numbers.
5. **Check the file.** Open it, or read it back. Check that totals add up, text is not cut off and pages are not blank. Fix what is wrong.
6. **Tell the user where it is.** Give the full path and what it holds in one line.

## Analyze numbers

1. State the question in one line ("which month cost most").
2. Load the data and look at it first: rows, columns, blanks, odd values. Report any you drop or fix.
3. Compute with a script or spreadsheet formulas. Never add long columns in your head.
4. Lead with the answer. Then show the table or chart that proves it. Say what you assumed.
5. A trend is not a cause. Say which one you can show.

## Hand off

- A picture, video or audio file: use `make-media`.
- Marketing copy for the file: use `grow-my-business`.
- Plain writing with no file: use `technical-writing`.

## Never

- Overwrite a file the user gave you. Save a new copy.
- Put private data in a file name or a shared file unasked.

## Done when

- The file opens, and the path is in the reply.
- Every number in the reply comes from the data or is marked as an assumption.
