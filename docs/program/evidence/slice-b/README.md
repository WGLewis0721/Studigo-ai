# Math from documents and photos: evidence

[Run 51046727784](https://github.com/WGLewis0721/Studigo-ai/actions/runs/51046727784) of `scripts/program/slice-b-evidence.mjs` at `21c074b`: **65 of 65 checks passed**. Every check and reply is in [report.json](report.json).

**What is real:** the app, a local Supabase, and the reading of the PDF and the Word file, which is Studigo's own code.
**What is not:** all files are synthetic. The two photos get readings written by hand, so this shows what Studigo does with a reading. **It does not show how well a model reads a photo.** That needs a live model.

| Student has | Before | After |
|---|---|---|
| A typeset PDF with fractions | Problem 1 is not read correctly | `2(x − 3) + 4 = 3x/2 − 1`, solved line by line ([screen](pdf-1-confirm-390.webp)) |
| A Word file with an equation box and a table | Numbers and the equation are lost, `x²` becomes `x2` | Problems 1 to 5 keep their numbers, equation and table ([screen](word-2-confirm-390.webp)) |
| The same problem number in two files | Not compared | Coach asks which file ([screen](photo-1-which-file-390.webp)) |
| A photo with a smudge | Not compared | "The 5 was hard to see. Did I read it right?" ([screen](photo-3-smudge-390.webp)) |
| A photo with a hidden problem | Not compared | "I can't read it clearly. Can you type it for me?" ([screen](photo-4-hidden-390.webp)) |
| A photo that is too blurry | Not compared | "Page 1 needs a clearer copy." ([screen](photo-5-too-blurry-390.webp)) |
