# What Studigo can read

What each file type gives a student, and where it stops. Every line under "Works" has a test in `packages/documents/src/`, unless it says otherwise.

Math, problem numbers, powers and table layout need the `STUDIGO_DOCUMENT_MATH` flag ([FLAGS.md](FLAGS.md)). It is on locally and in previews, and off in production until William turns it on.

## Files

| File | Works | Known gaps |
|---|---|---|
| PDF with real text | Text by page, two-column worksheets, stacked fractions, exponents, equations set by a typesetter | Square roots, matrices and long division come out as plain characters. A page that is a picture goes through photo reading |
| Word (`.docx`) | Text, headings, automatic problem numbers, powers, equation objects, tables | Sources point to a section, because Word files do not store page numbers. Lettered parts (a, b, c) become bullets. Drawings and text inside pictures are skipped |
| Slides (`.pptx`) | Text by slide, speaker notes, automatic numbers, powers, equation objects, tables | Charts, SmartArt and text inside pictures are skipped |
| Text, Markdown | Everything, as typed | Sources point to a section, because these files have no pages |
| Photo (PNG, JPEG, WebP) | Printed text and math on one page | See "Photos and scans" |

Not accepted: older Office files (`.doc`, `.ppt`), Pages, Google Docs links, HEIC photos, video, and password-protected files.

## Limits

| Limit | Value |
|---|---|
| File size | 50 MB |
| Photo edge | 8,000 pixels |
| Pages read as pictures in one file | 40 |
| Text used to build one topic list | 60,000 characters |
| Topics from one file | 60. Any after that are left out |

Over a size, page or text limit, the file is refused or marked "Needs attention" with a next step.

## Math

Studigo checks arithmetic (whole numbers, decimals, fractions, mixed numbers) and linear equations and expressions with one variable. It says plainly that it cannot check powers, square roots, two variables, inequalities or word problems, and does not guess.

Before Coach uses a problem from a page, the student sees how Studigo read it and says yes or no. A problem that could be read two ways, such as `1/2x`, is offered as choices.

## Photos and scans

A page without usable text is read by a vision model. That reading can be wrong, so:

- The model marks a character it is unsure of. Coach names it: the student is asked to check that character against the page.
- An unreadable part is never filled in. Coach asks the student to type the problem.
- Handwriting on a printed page is kept apart from the printed text, so a student's own answer is not mistaken for the problem.
- A page that cannot be read is listed as a gap. The rest of the file still works.

**Not yet measured:** how accurate the reading is on real photos and handwriting. The rules above are tested with scripted readings. A live model and a set of real worksheets are needed for a number, so nothing in the app promises one.

## When this page is wrong

Change it in the same PR as the behavior. The upload box in `apps/web/components/room/materials-panel.tsx` and the accepted types in `packages/documents/src/index.ts` must agree with it.
