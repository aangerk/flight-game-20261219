# Emberwing Post — The Dawn Mail Run

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/aangerk/flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/aangerk/flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

An original flight game. First light over Kestrel Isle, and the mail must
fly: take the little Emberwing off Runway 36, thread the twelve amber
beacon rings around the pine ridges, harbour town and lighthouse, then
bring her home and land before the fuel gauge runs dry. Centred rings pay
more, the clock and the tank both pay bonuses, and the tradewind is always
trying to push you off the line.

See the bounty: https://make.fun/bounty/best-flight-game-20261219-1200

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and open
http://localhost:8080). No network request, no build step, no image or
sound files: the island is a deterministic heightfield, the aircraft and
its lit instrument panel are painted in code, and the engine, wind and
beacon chimes are synthesised with WebAudio.

- **Mouse:** steer — move to bank and pitch toward the pointer.
- **Keyboard:** `←` `→` bank, `↑` `↓` pitch, `W`/`S` throttle, `A`/`D`
  rudder, `Shift` boost, `Space` brake, `C` chase/cockpit camera,
  `P` pause, `M` mute, `R` restart, `Enter` take off from the menu.
- **The run:** take off, fly the twelve numbered rings in order (the HUD
  diamond and arrow always point at the next one), then land gently on
  Runway 36 — aligned, slow and shallow, or the dawn wins.
- **Watch the panel:** airspeed, horizon, altimeter, heading gyro, RPM
  and fuel gauges are all live, with compass, speed and altitude tapes
  and stall / low-fuel warnings on the HUD.
- **Three mornings:** Breeze (wide rings, full tank), Tradewind
  (crosswind), Gale (narrow rings, lean tank, strong drift).

## Hand in

`node main.ts` (Node 22) copies `game/` and `screenshots/` to `/output`
(or `$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with `buildDossier`
from the vendored `vendor/makefun-game.ts`, byte-for-byte as the gate
rebuilds it. Screenshots are real renders of the game itself, staged from
seeded states via `?shot=title|flight|runway|win`.

MIT licensed. All names, places, art and sounds are original to this entry.
