"""Build the three Escape menu button bitmaps in the game's native size."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent / "data" / "texture" / "ui"
font = ImageFont.truetype("C:/Windows/Fonts/tahoma.ttf", 10)
for suffix, fill, border in (
    ("a", "#382c20", "#876a4a"),
    ("b", "#57432b", "#ae8757"),
    ("c", "#251d17", "#70583e"),
):
    image = Image.new("RGB", (221, 20), fill)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 220, 19), outline=border)
    box = draw.textbbox((0, 0), "Auto Sell", font=font)
    draw.text(((221 - (box[2] - box[0])) / 2, (20 - (box[3] - box[1])) / 2 - box[1]),
              "Auto Sell", fill="#f6ede1", font=font)
    image.save(OUT / f"esc_auto_sell_{suffix}.bmp")
