"""Build the clock's sprite atlas from the approved 160-frame transparent WebP."""
import argparse
from pathlib import Path
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
args = parser.parse_args()
source = Image.open(args.source)
if source.n_frames != 160:
    raise ValueError("Expected approved 160-frame animation")
w, h = 284, 183
atlas = Image.new("RGBA", (w * 8, h * 20))
for i in range(160):
    source.seek(i)
    atlas.paste(source.convert("RGBA").resize((w, h), Image.Resampling.LANCZOS),
                ((i % 8) * w, (i // 8) * h))
destination = Path("public/assets/st-patrick/leprechaun-atlas.webp")
destination.parent.mkdir(parents=True, exist_ok=True)
atlas.save(destination, quality=87, method=4)
