# Boundless Crown — core-loop prototype

Phone-first, single-page HTML5 canvas prototype (vanilla JS, no build step, no CDN). Art is drawn in code.

**Play:** https://johnsonswork-star.github.io/boundless-crown/  (add `?seed=123` for a repeatable map)

## Publishing the client

GitHub Pages publishes `main` with Jekyll and writes the commit SHA into the `style.css` and `game.js` URLs (`?v=`). A push to `main` publishes a new asset URL, so iPhone and iPad Safari load that build instead of a cached copy of the previous URL. The `{{ asset_v }}` tags in `index.html` stay as they are; the Pages build fills them in. Opening the folder with a local static server still loads the game. On the published site the title screen shows `Build` and the first 7 characters of the SHA. Pull requests run that same Pages build and fail if the stamp is missing.

The Cloudflare Worker in `/server` is separate. Endless API deploys stay a manual free-plan deploy.

### Confirm a fresh build on iPad

1. Wait until the **pages build and deployment** workflow for that commit is green.
2. In Safari, open `https://johnsonswork-star.github.io/boundless-crown/?fresh=` plus the short SHA (a query you have not used before). That loads the new HTML, and the HTML points at `style.css` and `game.js` with `?v=` set to the full SHA. A home-screen icon added before this change can keep the old page; open the link in Safari, or remove the icon and add it again.
3. The title card’s bottom line reads `Build` and those 7 characters. They match the commit the Pages workflow built.

## Modes
The title screen offers **Endless** and **Challenge**.

- **Endless** is the original game: survive as long as you can. There is no score and no finish line. It is **signed-in and online only** — create or sign in to a kingdom (name + password) to join the shared world and keep the run on any phone. If the world is unreachable, Endless is not playable; the game says **Endless needs internet. Challenge works offline.** and offers Challenge and Retry. Mid-game disconnects show a reconnecting banner and block input until the world is back. Challenge stays single-player, never talks to the server, and works offline.

### Accounts and the shared world (Endless, v24)
Endless talks to a free Cloudflare Worker + D1 backend. The client only knows the public URL `https://boundless-crown-api.pages.dev` (the same Worker is also at `https://boundless-crown.johnsonswork.workers.dev`). Passwords are hashed with PBKDF2-SHA-256 and a unique salt **in the Worker**; they are never stored in plaintext and no secrets live in this repo. A push to `main` that changes `server/` deploys the workers.dev Worker from GitHub Actions when `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set as repository secrets. Pull requests only dry-run that bundle. Setup is in `server/README.md`. The GitHub Pages game and the Pages API host keep their own publish steps.

- Kingdom names are unique (compared case-insensitively, ignoring extra spaces). The server rejects a taken name.
- Sign-in issues a session token (kept in `sessionStorage` on that phone). Your Endless map, coins, buildings, and villagers are saved to the server so a fresh phone can sign in and restore them.
- Every kingdom is placed into one permanent shared world at a spawn coordinate (groundwork for seeing other kingdoms later). Each Endless run is still its own saved 2400×2400 map in this step.
- Endless is not playable without the world. If the server cannot be reached, the game shows “Endless needs internet. Challenge works offline.” with Challenge and Retry. There is no guest, unsigned, or “play on this phone only” path.

### Shared world and city spawn (Endless, v25–v26)
Signed-in Endless connects over a WebSocket to a **region-sharded Durable Object room** (SQLite-backed, hibernation) so nearby kingdoms appear and update instantly — no polling. Challenge never talks to this API and is the only mode that works without internet.

- **Starting seat:** creating a kingdom asks the browser once for your location, with a clear on-screen explanation first. The client snaps the reading to a coarse **city-sized cell** (0.2°) and sends only that rounded cell. The Worker re-snaps, places a random offset inside the cell, and nudges the keep so it does not land on an existing kingdom. Exact coordinates are never stored or sent. Other players see the kingdom name and world seat, never a place name or address.
- If location is denied or unavailable, the kingdom starts at a **random** world seat (no cell is stored).
- That seat is only the starting spot. In signed-in Endless the monarch can **walk the whole shared world**; movement is not tied to real-world location. A Realms sheet lists nearby kingdoms (online/away) and can look toward them.

- Worker source lives in `/server` (no tokens, no `.dev.vars`). Stay on the Cloudflare free plan. Live rooms use SQLite-backed Durable Objects, which the free plan allows; do not switch to the paid key-value Durable Object backend.

QA and smoke tests should use kingdom names with the **`Qa` prefix** and a far test location (not a real city), then delete those rows from D1 afterwards so the shared world stays empty for real players.

- **Challenge** is a scored run. Survive **20 nights** (`TUNE.challengeNights`) to win — Blood Moons on nights 10 and 20 fall inside the run. Before you start, a loadout screen lets you toggle any number of **Curses** (harder, higher score) and **Blessings** (helpful, lower score). The live combined multiplier (the product of every toggle) is shown as you pick. Locked cards stay greyed until you reach nights 5, 10, 15, or 20 in any Challenge run; that progress is saved in `localStorage` under `bc-challenge-unlocks`. `window.__bc.unlockAll()` / `resetUnlocks()` are there for QA.

### Scoring (Challenge only)
Each survived night adds three parts, same shape as Thronefall:

- **+100** for the night.
- **Realm Protected** up to **+250** = `250 × (buildings still standing / buildings at nightfall)²`. Each wall segment counts. If you had no buildings, you get the full 250.
- **Time Bonus** up to **+250** if the wave is cleared within **5 s** of the last spawn. It then falls **linearly** to 0 at **90 s**, and is 0 after that: `250 × (90 − t) / 85`. (Thronefall used a squared falloff; Chris asked for a linear scale-down.)

**Unspent coins × 10**, the curse/blessing multiplier, and a **×1.1** no-restart bonus apply **only on a win**. Defeat still shows those lines, marked as not applied, and the final score is just the base. Retrying the same loadout from the end screen drops the no-restart bonus. A HUD chip shows the running base and the multiplier during the run.

Pacifist Pact: the monarch cannot attack; player buildings, archers, and workers have **2× health and 2× damage** (the current game.wiki description of live Thronefall Pacifist Pact). No Walls is a hard ban on walls and gates. No Towers and No Units make those options very expensive rather than banned.

### Fighting over land (Endless, v27)
Every zone a kingdom owns can have its own **Hall** (a governing building, separate from the kingdom castle in region 0). Wild land has no Hall. Claim it by planting a banner and holding it through the night (the same v23 rules). Capture makes the zone yours and unlocks a Hall build spot — it does **not** place a Hall for you. A Hall costs **8 coins** (`TUNE.hallCost`) and a Builder must finish it, same as any other building.

Until a Hall is built, the zone counts as owned (the owner’s name and color show) but a rival can retake it with a banner, just like wild land. Once the Hall is up, rivals cannot plant a banner; they walk in and fight. Destroying that zone’s Hall transfers the zone and every leftover building to the attacker. The new owner must also pay and build their own Hall. The kingdom castle is not a takeover target in this step. Zone ownership, Hall hit points, and building ownership are server-authoritative and sync live; the owner is alerted when their land is under attack.


## Controls
- **Drag anywhere** on the map: virtual joystick, the monarch walks that way (WASD/arrows on desktop).
- **Auto-attack:** the monarch hits the nearest enemy in reach. **Tap an enemy** to focus it.
- **Tap a hired worker** (villager, builder, farmer or archer) to select them — a gold ring and a **Tap where to send** hint appear. The next tap on **your land** sends them walking there (a small gold pin marks the destination). Archers take that spot as a new guard post; builders, farmers and villagers walk there, then resume their work from the new place. A tap on unowned land is refused (a toast says so) and they stay selected. Tap the same worker again, tap **Cancel**, or wait (`TUNE.sendTimeout` 6 s) to deselect. Tapping another worker switches the selection. Dragging is unchanged: a one-finger drag is still the joystick (or a camera pan in build mode) — there is no drag-to-send.
- **Tap a building** (keep, house, wall, gate, tower, farm, mine, fort, a tool stand, a banner, or a banner site) to open its **building screen**, a compact bottom sheet. The game keeps running — you can still see the map, drag to walk, and use Drop coin / Rally. The sheet shows a canvas portrait, the name and tier, current stats, and the upgrade (or stock) actions. Locked upgrades explain why (for example “Keep must be level 2” or “Needs a stone mine with a miner”). Pay the upgrade from your purse with the button; for a wood tower, pick Cannon or Ballista here. A wall screen upgrades the whole connected line at once. Close with the big **×**, by tapping empty ground, or Esc. If the building is destroyed, the sheet closes on its own. Tapping a building does not move the monarch (a drag is still the joystick).
- **Bottom bar (portrait):**
  - **Build** opens Wall 4 · Gate 6 · Tower 12 · Farm 8 · House 6 · Hammer stand 3 · Bow stand 5 · Scythe stand 5 · **Clear** (tree 1 / rock 2) · **Demolish** (free). Pick a building, then tap inside your land (or **drag** when Wall is selected). You pay and a **scaffold** appears, and a free **Builder** walks over and builds it (progress bar). With no builder it stays a scaffold. Build stays selected for repeats; tap **Cancel** (same button, or Esc) to stop. In build mode, a **one-finger drag** pans the camera (a short tap still places); **two fingers** pan and pinch-zoom. While dragging a Wall, the map **auto-scrolls** if your finger is near the screen edge. **Clear** lets you tap trees and rocks to mark them; a short tap still marks, a drag still pans. **Demolish** marks a player building with a red X; a Builder tears it down over a few seconds (no refund). Tap the same building again or Cancel to unmark. The Keep cannot be demolished.
  - **Walls** are click-and-drag: press and drag to preview a line of segments and the total cost, then release to order them all. Cancel drops the preview without placing. Build mode does not steer the joystick or start a pinch.
  - **Gates** can be placed on their own or by tapping an existing Wall (you pay the difference). Friendly units and the monarch walk through; the Pale Host is blocked and attacks a gate like a wall. The sprite opens when your people are near and closes when they leave. Builders repair gates.
  - **Drop coin** drops one coin at the monarch's feet; **hold** to keep dropping (Space on desktop). The coin falls, and the nearest valid target claims it: a **marked tree or rock** (from up to mark range, 170), a **vagrant** (recruited, if you have housing) or a **tool stand**. Unclaimed coins stay on the ground; walk away and back over them to pick them up.
  - **Rally** makes nearby archers follow you; tap again to send them back to guard.
- **Pinch with two fingers** to zoom (clamped in `TUNE`). The zoom stays centered on the pinch midpoint, then the camera eases back to the monarch. Two fingers never move the joystick or drop a coin. On desktop, the **mouse wheel** zooms toward the cursor. The HUD does not scale.
- `?debug=1` shows the old ⏭ day/night skip (and `N` key). It is hidden in normal play.

## Kingdom economy (Two Crowns style)
- **Vagrants** live at the **Vagrant camp**, which is only ever placed on **unowned** land (wild or Pale), just inside the nearest such region toward home (an edge arrow points to it). New ones show up every 18 s (max 4). Drop a coin on one and they walk home as a **Villager**. The camp never sits in a player-owned or **contested** region: if you plant a banner there, or later capture or retake the land, the camp disappears at once with a puff, and unhired vagrants relocate to the nearest remaining unowned camp spot — or vanish if no unowned land is left. Hired workers are not moved. If every region is yours, no camp is spawned. A camp can return if a region later falls out of your hands.
- **Starting coins:** a new game starts with **3 coins** in the purse (`TUNE.startCoins`) and no loose coins on the ground.
- **Housing:** the keep gives no slots (`TUNE.keepSlots` 0). Every built **House** holds 1 worker at wood, 2 at stone, and 3 at iron (`TUNE.houseSlotsByLevel`); the hire cap is the sum of finished houses. You start with the keep, 1 House and 1 **Builder** (1/1 used) — no pre-built stands, walls, towers or farms. The vagrant camp starts in the nearest unowned region and will never sit on land you own. Every villager, builder, farmer, miner and archer counts. With housing full, hiring is refused: a toast says **Build a house to hire more**, and the dropped coin stays on the ground (it is taken as soon as a House finishes if it is still by the vagrant).
- **Tool stands** are build orders (Hammer 3, Bow 5, Scythe 5, Pickaxe 5 in `TUNE.standCost` — the Hammer stand is cheap so you can get going). A Builder raises the scaffold, then drop coins on the finished stand to stock tools: **Bow 4** → Archer, **Hammer 3** → Builder, **Scythe 4** → Farmer, **Pickaxe 4** → Miner (prices on `TOOL`). Each stand shows its stock as tools hanging on the rack — one sprite per item, up to `TUNE.standMax` (3) — readable at phone distance. An empty stand is a bare rack, with no count bubble. Coins you are dropping still appear as payment glyphs on the stand. An idle villager walks over and takes one, and the count drops. A new Farmer who has no farm yet waits near the keep until you build one. A Miner walks to an owned stone or iron mine and works it.
- **Trees and rocks** block building until a Builder clears them. Tap one near the monarch (or choose **Clear** in the Build menu, then tap) to mark it in one tap: **1** coin for a tree or **2** for a rock is taken from your purse immediately (`TUNE.treeCost` / `TUNE.rockCost`), a small axe/pick marker appears, and a brief −1 / −2 floats up. If you cannot afford it, a toast says **Need 1 coin** or **Need 2 coins** and nothing is marked. Tap a marked tree or rock again to cancel and refund. A Builder then chops or breaks it (progress bar). A felled tree drops **2** coins and a broken rock drops **3** (`TUNE.treeCoin` / `TUNE.rockCoin`), so you net one coin. Walk over the coins to pick them up.
- **Demolish** (Build menu, free) marks one of your buildings with a red X sign. A Builder walks over and tears it down (`TUNE.demoTime` 4 s, progress bar), then it is removed with **no refund**. Tap the mark again or Cancel to unmark it. The Keep / home banner cannot be demolished (a toast says so). Demolishing a house evicts any workers over the new housing cap back to vagrants. Demolishing a tool stand drops its leftover stock (and any partial payment) as coins on the ground.
- **Builders** build scaffolds, raise paid upgrades, tear down demolish marks, clear marked trees and rocks, and by day they repair damaged buildings and banners.
- **Pathfinding:** Walking units (vagrants, villagers, builders, farmers, miners, archers, and the Pale Host) route around finished buildings and banners on a coarse grid (`TUNE.navCell` 16). If someone gets stuck they repath and step back onto walkable ground. The monarch slides around anything they bump into. Trees and rocks still only block building, not walking.

## Building upgrades
Tap a finished building (or the keep) to open its screen. Stone costs **12**, iron **20** (`TUNE.upgradeCost`); No Towers Pact triples tower upgrade prices. The upgrade button deducts the rest from the purse. Cancel before a Builder starts work to get a refund. A Builder then raises the upgrade (`TUNE.upgradeTime`). The **Keep** starts at wood and caps every other building: nothing may rise above the keep's level. Stone needs an owned stone mine with a miner working it; iron needs the iron mine the same way. Each map places one of each mine on wild land outside the start area. If you lose the mine's land, finished upgrades stay, but new ones of that material stop. Those requirements, and God of Choice locks, are shown on the building screen — they no longer pop up as notices or buttons on the map when you walk close.
- **Houses** hold 1, then 2, then 3 workers.
- **Walls** upgrade a whole connected line at once for one flat 12 / 20 cost (not per segment). One builder job does the line.
- **Towers** start as a wood archer tower. At stone you pick a permanent path — **Cannon** (slow area damage) or **Ballista** (long range, pierces several) — from two large buttons on the tower screen. Iron strengthens that same path. Captured forts stay archer nests (more shots at higher tiers, never cannon or ballista).
- **The keep** gains HP at each tier. Stone adds an archer on top who does not use a housing slot. No extra coin chest and no land expansion.
- **Farms** pay 1, then 2, then 3 coins per tick. Gates follow the same wood / stone / iron HP path. Iron walls and gates deal 8 spike damage back (`TUNE.wallSpikeDmg`).
- Placeholder drawings ship with the game for every tier, both tower branches, the mines, the miner, the pickaxe stand and a lock icon, keyed so official sprites can be swapped in later by the names in `art/upgrades/manifest.json`. Balance numbers live in `TUNE`.

- **Farms** pay +1 coin every 5 s by day, **only while a Farmer works them**. Passive income is now small (+1 per region every 10 s by day).
- The monarch does **not** regenerate health at night. Out of combat during the day they recover 4 HP/s (`TUNE.monarchRegen`), and dawn restores 40 HP.
- **Archers** do not follow by default. They guard posts (towers first, then banners, then walls), patrol around them by day and hold position at night, shooting anything in range.

## Night and the Pale Host
- Day lasts 60 s. Night ends **when every monster is slain** — not on a timer. The HUD shows the remaining host (living undead plus those still queued to spawn) instead of a countdown. Dawn triggers once the wave has actually started (so the short spawn delay at nightfall does not flash dawn) and both the spawn queue and the living host are empty, including skeletons the Necromancer raised. An empty wave never starts night. The monarch still does not regenerate until dawn. `?debug=1` skip jumps straight to the next phase. Each night the Pale Host enters from a fully random side (left, right, or both) with no pattern from earlier nights. With `?seed=` this is deterministic; otherwise it uses `Math.random`. The **Necromancer** comes only on every 10th day (day 10, 20, 30…), leading a blood-moon wave about twice as large (`TUNE.necroWaveMul`). A warning toast and Blood Moon HUD appear only on those nights; at the dawn of day 9 (19, 29…) a heads-up says the Necromancer comes tomorrow night. On a blood-moon night he picks the weakest, most exposed banner as the attack focus. While he lives the wave hits 25% harder and he **raises a skeleton every 5 s**. Kill him and the rest scatter, and a nearby Pale Warden is weakened by 40%. Ordinary nights are shamblers and skeletons only.
- Wave size: 2 + 7 × nights survived + 2 × (extra regions held), plus the necromancer.
- **Capturing a zone is a hold, not a kill.** Killing a region's **Guardian** (or a **Pale Warden**, when retaking) no longer flips the land instantly. It plants a **banner** (`requestPlantBanner(zoneId)`) and the zone becomes **contested**. The **next night** a **counterattack** wave about **twice** the regular night's spawn count marches on the banner, while the usual host still pressures the home base. A banner planted mid-night waits for that following night — dawn will not award the zone until it has faced the counterattack. If the banner is still standing when dawn comes (the night ends when every monster is slain), the zone is captured — bonus Encampment Fort or Ruin Keep, if any, are granted then. The banner is a building with HP; tap it for a sheet showing **Contested**, health, attempt number, and what happens if it falls. Realm Protected does **not** count the banner (cores were already excluded) and does not count the land's buildings until the zone is actually captured.
- If the contested banner falls, the zone stays enemy (wild or Pale, as it was) and can be retried. Each failure on that zone, stored in the run, compounds **+25% enemy count and +25% enemy HP and damage** (`TUNE.claimFailScale`) for the next counterattack. After a failure the site stays tappable so you can plant again; there is no coin cost. `claimFails` persist for that zone for the rest of the run, including a later retake.
- If undead destroy a **captured** region's banner, it turns **Pale Host**. Finished buildings flip to them (towers shoot you); unfinished scaffolds collapse. Kill the **Pale Warden**, plant a banner, and hold it through the counterattack to retake the land and get buildings back at 60% HP.
- Balance check (headless sim, 4 seeds): an undefended outpost falls on night 1–2; one tower + one archer falls around night 3–5; a region with the free Fort plus a tower can hold.

## Tuning
All knobs are in `TUNE` at the top of `game.js` (start coins, slots per house, gate cost, wall spacing, zoom min/max, costs, build times, farm rate, vagrant spawn, banner HP, wave scaling, necromancer raise rate, rally range, pathfinding grid and stuck-time). Per-tool stock prices are on `TOOL`.

## Visual style
The look is original and procedural (baked terrain plus pre-rendered canvas sprites — nothing is loaded from a CDN or taken from another game). It aims at the same read as a minimalist low-poly kingdom game: warm pastel grass and sand, soft blue water, terracotta roofs, chunky silhouettes, and gentle shadows.

- **Day** is a calm countryside. Owned land has a warm gold wash and a blue banner rim, wild land stays neutral olive, and Pale Host land is a grey-green fog with bare trees.
- **Night** eases in over a couple of seconds. A blue-purple veil covers the map, with warm light around the monarch, towers, forts, and keeps. Pale fires and the necromancer's staff burn green.
- **Buildings** are extruded stone and timber: wall segments, a roofed tower with an archer, the larger Encampment Fort, and a ruined Keep. Pale-occupied copies are ghostly grey with skull banners, not a flat recolor.
- **Units** are readable tokens: the crowned monarch on horseback with a cape, archers in green, a horned guardian, the taller Pale Warden, hunched shamblers in ragged tunics, bone skeletons with rusty blades, and a taller hooded necromancer with a violet orb. Pale Host sprites keep a dark rim so they read on day grass and through the night veil; night no longer covers them with filled ovals.
- **Effects** include arrow trails, a sword arc, hit flashes, death puffs, coin pops, and a capture ring.
- Terrain is cached on an offscreen canvas. Sprites, fog, and night lights are pre-rendered so the frame avoids per-entity shadow blurs and gradients. HUD, build-menu, and bottom-bar icons are chunky filled inline SVG (dark rim and a soft highlight), not emoji, so they still show on phones that don't render emoji. Tool-stand badges use the matching bow, hammer, and scythe.

## Placeholder / stubbed
- There is no audio. Challenge unlocks are the only save (localStorage).
- Units: Monarch, Vagrant, Villager, Builder, Farmer, Archer. Scout, Miner, Pikeman and Knight are not in yet. Archers don't hunt animals yet (there are none).
- Vagrants, villagers, builders, farmers, tool stands, farms, houses, scaffolds, coins and the vagrant camp are procedural sprites in the same warm low-poly style as the rest of the map.
- The map has no fog of war or terrain.
- "Smart" undead only means focusing one target. They don't yet claim new regions or man towers on their own beyond the flip-on-loss.
- The map is a fixed 2400×2400 world, not infinite.

## Test hooks
`window.__bc`: `S` (state), `teleport(x,y)`, `coins(n)`, `heal()`, `forceLose(regionId)`, `skipPhase()`, `guardianOf(id)`, `requestPlantBanner(zoneId)`, `failClaim`/`completeClaim`/`resolveClaims`, `claimScaleOf`, `isClaimable`, `contested`, `w2s`/`s2w`, `zoom`/`scale`/`setZoomAt`, `planWallLine`/`commitWallLine`/`setWallDrag`, `placeUndead`, `timeScale` (set >1 to fast-forward), `TUNE`, `dropCoin()`, `workers()`, `housingCap()`, `toggleRally()`, `markNavDirty()`, `nearestWalkable()`, `astarPath()`, `nav`, `openInspect`/`closeInspect`/`requestUpgrade(buildingId, option)`/`requestStock`/`requestPlantBanner`/`buildingAt`/`buildingById`.
