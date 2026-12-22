# Shoebox Skatepark artwork

The logo, icons, social card and key art are described in [`brand/README.md`](../brand/README.md). This page covers the 3D art made for the game, all by Codex (gpt-6.3-astra) from written briefs, with `brand/title-screen.png` attached as the look to match.

| What | Source | In the game |
| --- | --- | --- |
| Trainer, boot, pencil, bow and bed | `scripts/props.py`, which builds them in Blender | `public/assets/models/props/*.glb` |
| Covers of the three built-in boxes | Generated images in `art/raw/card-<box>.png` (not committed) | `public/assets/img/boxes/<box>.webp` |

```sh
blender -b -P scripts/props.py    # rebuild the props
python3 scripts/covers.py         # shrink new covers (needs Pillow)
```

One unit is one skatepark tile, about 3.3 cm of real life, so the trainer is 9 units long. Each prop stands on y = 0 with its long side along x, uses plain materials with no textures, and stays under 4,000 triangles. Where each one stands beside the box is set in `PROPS` in `src/world/Shoebox.ts`.

The ramps, rails, riders and palette icons are Kenney's Mini Skate, unchanged.
