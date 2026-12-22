"""Builds the synthetic Word worksheet and worksheet photos. Nothing here is real class material.

    pip install python-docx pillow
    python fixtures/math/build-word-and-photos.py

The "handwriting" is a computer font (Segoe Print, on Windows), so it is far neater than a real student's.
"""
import datetime
import io
import pathlib
import random
import sys
import zipfile

import docx
from docx.oxml import parse_xml
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

HERE = pathlib.Path(__file__).parent
LABEL = "SYNTHETIC TEST MATERIAL. Made for testing Studigo. Not from a real class."
M = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"'
text = lambda value: f"<m:r><m:t>{value}</m:t></m:r>"
stack = lambda top, bottom: f"<m:f><m:num>{text(top)}</m:num><m:den>{text(bottom)}</m:den></m:f>"


def word():
    page = docx.Document()
    page.core_properties.created = page.core_properties.modified = datetime.datetime(2026, 1, 1)
    page.add_paragraph(LABEL)
    page.add_heading("Equations Homework", 1)
    page.add_paragraph("Solve for x. Show each step.")
    page.add_paragraph("5x − 3 = 2x + 9", style="List Number")
    equation = page.add_paragraph(style="List Number")
    equation._p.append(parse_xml(f'<m:oMath {M}>{stack("x+1", "4")}{text("=")}{stack("x−2", "3")}</m:oMath>'))
    square = page.add_paragraph("x", style="List Number")
    square.add_run("2").font.superscript = True
    square.add_run(" = 9")
    page.add_paragraph("Extra practice")
    grid = page.add_table(1, 2)
    grid.cell(0, 0).text, grid.cell(0, 1).text = "4. 3x = 21", "5. x/2 = 7"
    raw = io.BytesIO()
    page.save(raw)
    # Fixed times inside the zip, so rebuilding gives the same file.
    with zipfile.ZipFile(raw) as source, zipfile.ZipFile(HERE / "synthetic-word-homework.docx", "w", zipfile.ZIP_DEFLATED) as target:
        for name in source.namelist():
            target.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), source.read(name), zipfile.ZIP_DEFLATED)


def photo(name, draw_page, blur=0.6):
    random.seed(7)
    paper = Image.new("RGB", (1100, 1000), (247, 244, 236))
    draw_page(paper, ImageDraw.Draw(paper))
    shadow = Image.linear_gradient("L").resize(paper.size).rotate(90).point(lambda value: 190 + value // 4)
    paper = ImageChops.multiply(paper, Image.merge("RGB", [shadow] * 3))
    desk = Image.new("RGB", (1240, 1140), (92, 74, 58))
    desk.paste(paper, (70, 70))
    desk.rotate(-1.6, resample=Image.BICUBIC, fillcolor=(92, 74, 58)).filter(ImageFilter.GaussianBlur(blur)).save(HERE / name, quality=82)


def font(file, size):
    try:
        return ImageFont.truetype(file, size)
    except OSError:
        sys.exit(f"The photos need the font {file}. Build them on Windows, or change the font here.")


def worksheet(paper, draw):
    printed, small, hand = font("times.ttf", 44), font("times.ttf", 20), font("segoepr.ttf", 40)
    draw.text((70, 40), LABEL, font=small, fill=(110, 110, 110))
    draw.text((70, 90), "Warm Up: Solve for x", font=font("timesbd.ttf", 50), fill=(20, 20, 20))
    draw.text((70, 220), "1.   4x + 7 = 31", font=printed, fill=(25, 25, 25))
    draw.text((150, 285), "4x = 24", font=hand, fill=(38, 62, 140))
    draw.text((70, 420), "2.   3x − 5 = 16", font=printed, fill=(25, 25, 25))
    # A smudge over the 5: it could be a 5 or a 6.
    smudge = Image.new("L", paper.size, 0)
    ImageDraw.Draw(smudge).ellipse((212, 422, 256, 470), fill=235)
    paper.paste((150, 140, 128), mask=smudge.filter(ImageFilter.GaussianBlur(5)))
    draw.text((70, 620), "3.   2x + 9 = 1", font=printed, fill=(25, 25, 25))
    draw.ellipse((150, 590, 420, 700), fill=(116, 84, 52))


def too_blurry(paper, draw):
    draw.text((70, 40), LABEL, font=font("times.ttf", 20), fill=(110, 110, 110))
    for row in range(5):
        draw.text((90, 180 + row * 130), f"{row + 1}.   {random.randint(2, 9)}x + {random.randint(2, 9)} = {random.randint(11, 40)}", font=font("times.ttf", 44), fill=(60, 60, 60))


word()
photo("synthetic-photo-warm-up.jpg", worksheet)
photo("synthetic-photo-too-blurry.jpg", too_blurry, blur=16)
print("Wrote the Word worksheet and two photos")
