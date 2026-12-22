"""Shrinks the box-cover renders (art/raw/card-<box>.png, not committed) to public/assets/img/boxes/<box>.webp.
Needs Pillow: python3 scripts/covers.py"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
for src in sorted((ROOT / 'art/raw').glob('card-*.png')):
    out = ROOT / 'public/assets/img/boxes' / (src.stem.removeprefix('card-') + '.webp')
    out.parent.mkdir(parents=True, exist_ok=True)
    Image.open(src).convert('RGB').resize((560, 420), Image.LANCZOS).save(out, quality=84, method=6)
    print(out.relative_to(ROOT), out.stat().st_size // 1024, 'KB')
