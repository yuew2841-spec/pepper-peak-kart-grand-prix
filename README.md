# Pepper Peak Kart Grand Prix

A complete top-down kart racer in plain HTML/CSS/JavaScript — no build step, no
libraries, no network requests, no image or audio files. Everything (track, karts,
particles, engine sound) is drawn and synthesised in code.

Serve the `game/` folder with any static HTTP server and open `game/index.html`
in a desktop browser:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

## The race

Three laps of the **Pepper Peak Circuit** against seven rival drivers — Pepper,
Mint, Azure, Violet, Sunny, Rose and Slate — each with their own colour, racing
line, braking nerve and appetite for items. You start fifth on the grid. The
circuit runs from a long start straight past the grandstand into an eastern
sweeper and a folding hairpin, along a northern ridge, down the western descent
and through a final kink back to the chequered line.

**The shortcut:** a signed dirt lane chords across the inside of the eastern
loop. It is far shorter than the paved road, but the dirt caps your speed — it
pays with a clean entry or a Turbo Pepper, and costs you if you arrive sideways.
Rivals take it too, some laps. It is drawn dashed on the minimap.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / arrow keys | accelerate, brake/reverse, steer |
| `Shift` / `Space` (hold) | drift — hold through corners to charge, release for boost |
| `E` / `F` / mouse click | use held item |
| `P` / `Esc` | pause |
| `R` | restart race |
| `T` | reset a stuck kart to the road |
| `M` | mute |
| Mouse | menu buttons, and click-to-use-item while racing |

## Systems

- **Drifting with intent:** holding drift loosens lateral grip and charges two
  tiers (blue sparks, then orange/violet); releasing pays the charge out as a
  boost. A charge bar shows exactly where you stand.
- **Five original items** from glowing item boxes, weighted by position so the
  back of the field draws comeback tools while leaders get defence:
  *Turbo Pepper* (fiery boost), *Slick Peel* (dropped trap), *Seeker Sprocket*
  (homing projectile), *Bubble Shield* (absorbs one hit) and *Starfruit Spark*
  (brief invincibility, speed and contact spins). A hit spins you exactly once.
- **Boost pads** on the racing line, grass that bogs you down, a wrong-way
  warning, checkpoint quarters so infield cuts cannot fake a lap.
- **Live race direction:** lap counter, position, standings tower with gaps,
  race/lap/best timers, minimap with every kart, item slot, speedometer,
  announcements, countdown lights, pause and a full results classification.
  Your best race time persists in `localStorage`.
- **Rival AI:** look-ahead steering on personal racing lines, curvature-based
  braking, drifting, peel dodging, shortcut decisions, item use with intent,
  stuck recovery and gentle rubber-banding (a few percent of top speed).
- **Synthesised audio:** WebAudio engine pitch that follows speed, countdown
  beeps, pickup chimes, boost whoosh, spin-outs and a finish fanfare. `M` mutes.

## Source layout

One clear job per file under `game/src/`:

- `track.js` — the circuit spline, sampled centreline, surfaces, shortcut, decor
- `karts.js` — racer roster, grid placement, kart drawing
- `physics.js` — arcade handling, drift tiers, boosts, spin-outs, collisions
- `ai.js` — rival driving brains
- `items.js` — item rolls, use, projectiles, traps, item art
- `particles.js` — smoke, sparks, flames, stars, confetti
- `render.js` — grass, road, kerbs, grandstand, world drawing
- `hud.js` — lap/position/timers, minimap, menus, results
- `audio.js` — WebAudio synthesis
- `input.js` — keyboard and mouse
- `shots.js` — deterministic `?shot=1..4` scenes used for the screenshots
- `main.js` — phase machine, simulation loop, laps, rankings, camera

`main.ts` at the repository root hands the game in: it copies `game/` and
`screenshots/` to `MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json`
with the vendored make.fun library in `vendor/makefun-game.ts`.

## License

MIT — see `LICENSE`.
