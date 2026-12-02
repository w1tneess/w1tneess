# Turns the GitHub avatar into the colour grid the neofetch card draws as ASCII.
# Run locally when the profile picture changes (needs Pillow), then commit assets/portrait.json:
#   python scripts/portrait.py [username]
import base64, io, json, sys, urllib.request
from pathlib import Path
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

user = sys.argv[1] if len(sys.argv) > 1 else "w1tneess"
COLS, CW, LH = 70, 5.4, 9  # grid width and the cell size the card draws (px)
CROP = (.16, .12, .84, .92)  # head and shoulders as fractions of the photo; tune if the picture changes

raw = urllib.request.urlopen(f"https://github.com/{user}.png?size=460", timeout=30).read()
img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
w, h = img.size
img = img.crop((int(w * CROP[0]), int(h * CROP[1]), int(w * CROP[2]), int(h * CROP[3])))
rows = round(COLS * CW / LH * img.height / img.width)
small = img.resize((COLS, rows), Image.LANCZOS)
luma = ImageOps.autocontrast(ImageOps.grayscale(img).filter(ImageFilter.UnsharpMask(3, 120)).resize((COLS, rows), Image.LANCZOS), cutoff=1)

cells = ["".join(f"{r:02x}{g:02x}{b:02x}{luma.getpixel((x, y)):02x}" for x in range(COLS) for r, g, b in [small.getpixel((x, y))]) for y in range(rows)]
# Soft colour photo the card lays under the glyphs so the face reads at a glance.
buf = io.BytesIO()
ImageEnhance.Color(img.resize((COLS * 2, rows * 2), Image.LANCZOS)).enhance(1.3).save(buf, "JPEG", quality=72, optimize=True)
photo = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()
dest = Path(__file__).resolve().parent.parent / "assets" / "portrait.json"
dest.write_text(json.dumps({"user": user, "cols": COLS, "rows": rows, "cw": CW, "lh": LH, "photo": photo, "cells": cells}, indent=0) + "\n")
print(f"wrote {dest} ({COLS}x{rows})")
