![Shoebox Skatepark: The tiniest place to land your biggest tricks.](public/assets/img/og-image.jpg)

# Shoebox Skatepark

> **The tiniest place to land your biggest tricks.**

[![Play Shoebox Skatepark](play-the-game.svg)](https://shoebox-skatepark.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/shoebox-skatepark/)

A world of ramps and rails that fits under your bed. Skate three shoeboxes, or build your own box tile by tile and share it with a link.

## How to play

Pick a box and drop in. A session lasts two minutes; free skate has no clock. Each goal you complete fills a star on the box.

| | Keyboard | Gamepad |
| --- | --- | --- |
| Push, brake, steer | Arrow keys or `WASD` | Stick or d-pad |
| Pop | Hold `Space`, then let go | A |
| Flip | `J` or `Z` | X |
| Grab | `K` or `X` | B |
| Grind (hold near a rail or edge) | `L` or `C` | Y |
| Spin | Left or right in the air | Left or right in the air |
| Get back up, pause, mute | `R`, `Esc`, `M` | Select, Start |

On a touch screen the buttons appear by themselves.

- Hold a direction as you flip, grab or grind to get a different trick.
- Everything you do before you roll away on flat ground is one combo. It pays the sum of its tricks, times how many there are.
- Crouch on the way up a quarter pipe and pop near the lip to go higher.
- Land sideways, or in the middle of a flip, and you bail. Landing backwards is fine.

## Building a box

Click a tile to place a piece, right-click or press `X` to erase, `R` to turn, `Ctrl+Z` to undo, and drag to look around. **Skate it** drops you straight in, and `Esc` brings you back. Boxes are saved in your browser. **Share** copies a link that holds the whole box.

## Development

```sh
npm install
npm run dev
npm test
npm run build
```

It is made with [three.js](https://threejs.org), TypeScript and Vite. There is no physics engine: the wheels follow the triangles of the models. The numbers that set the feel of the riding are in `TUNE` in [`src/game/Rider.ts`](src/game/Rider.ts).

Pushing to `main` tests, builds and deploys the game to GitHub Pages. `npm run startup` draws the iOS launch images, which the deploy also does; it needs Python with Pillow.

## Credits

- Ramps, rails and riders: [Mini Skate](https://kenney.nl/assets/mini-skate) by [Kenney](https://kenney.nl) (CC0)
- Bedroom props and box covers: made with Codex, see [`docs/artwork.md`](docs/artwork.md)
- Icons: [Hugeicons](https://hugeicons.com) (MIT)
- Lettering: [Inter](https://rsms.me/inter/) (OFL); the logo is described in [`brand/`](brand/README.md)
