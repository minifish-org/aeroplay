# AeroPlay

Eight offline-first games for iPhone Safari and MacBook Safari. The collection includes 2048, Lights Out, Flappy Bird, Sudoku, Match-3, Pocket Cargo, Sky Rush and Robot Pushball. Three.js renders every playfield. A resident ONNX/WASM worker lets TAMEV play on the device.

## Run and build

Use Node.js 22 and npm.

```sh
npm ci
npm run build:decision
npm run dev -- --host 127.0.0.1
```

`build:decision` verifies the pinned TAMEV assets and downloads missing or invalid files at build time. Once they are present, `npm run build` creates `dist/` from local assets.

Preview the production build with `npm run preview -- --host 127.0.0.1`. Only the production build installs its offline cache. The HTML-only Pages headers prevent intermediary script injection. Deployment policy files affect the cache version and stay out of the runtime precache.

## Play and controls

Choose a card or press **1–8** to open a game. Arrow keys move between focused cards and Enter opens the selection. Back returns focus to the previous card. Scores and actions sit above the scene. The three-dot menu holds less frequent actions and sound. First-play tips disappear on input. Results appear below or beside the board.

**Daily Three** gives each game an optional goal. Complete any three for the day, or continue through all eight. The hub shows progress for each game and a mark for each successful day in the past week. The goals rotate at local midnight. Progress survives a refresh and updates in other open tabs. Watching TAMEV and taking over an AI run leave personal goals unchanged. Playing the blue robot against TAMEV counts as a personal game.

Choose **Postmodern** or **Jelly** at the top of the hub. Postmodern combines printed geometric margins with dimensional boards. Jelly gives the pieces a translucent finish, with squash and rebound on merges, taps, pushes and dashes. Reduced motion settles the pieces and the background immediately. Both themes and all previews work offline. Theme changes preserve saved runs.

| Game | iPhone | MacBook | In play |
| --- | --- | --- | --- |
| 2048 | Swipe | Arrows to move, Z to undo, Y to redo | Redo restores the same spawn. A new move replaces the redo branch. |
| Lights Out | Tap a lamp | Hover or use arrows to preview, Enter or Space to toggle, Z to undo | Preview the affected cross. Use Hint, Retry or Next. |
| Flappy Bird | Tap to flap | Space to flap, P to pause | Aim for the gold center. After a new seeded flight ends, Same route replays its gates. Retry starts a fresh course. |
| Sudoku | Tap a cell and a digit | Arrows select, digits enter, Backspace/Delete/0 erase, N toggles notes, C fills candidates, Z undoes | Fill candidates uses the visible board. A correct entry prunes peer notes. Undo restores them together. |
| Match-3 | Tap neighbors or drag | Click, drag or select neighbors with arrows and Enter or Space | Chains multiply the score. A reload continues an unfinished cascade. The run is endless. |
| Pocket Cargo | Tap a floor tile to walk, tap an adjacent crate to push, or use the D-pad or swipes | Click to walk and push, arrows or WASD to move, Z to undo | A dotted path never pushes a crate. New input interrupts the walk. Hint finds a step toward delivery. |
| Sky Rush | Tap the left or right half, swipe or use the steering buttons | Left/Right or A/D steer, Space/Up start or boost, P pauses, Enter starts or resumes | Lane markings warn of approaching obstacles. The HUD shows shield state and boost charge. |
| Robot Pushball | Move the stick and tap Dash | Arrows/WASD move in screen directions, Space dashes, P/Escape pauses | Blue attacks the coral goal. The arrow shows the dash direction and the ring fills as it recharges. First to three wins. |

MacBook also supports F to toggle fullscreen. Buttons keep keyboard focus cues. Sound is optional and the preference applies across games.

The seven solo games offer **Watch** and **Take over** in one control. First Watch holds the game clock while TAMEV loads. A reserved bar shows playback status and Pause or Resume. At the end it offers the next round and **Your run**. Taking over cancels the AI's pending input and exposes **Your run** immediately, so you can restore your saved position in one click. Robot Pushball loads its local opponent when you choose **Start match**.

## Architecture

```text
src/
  main.ts
  core/                  renderer, input, HUD, clock, storage, goals, audio, themes
  ai/                    player.ts, tamev.ts, planner.worker.ts
  hub/                   hub.ts
  games/
    registry.ts
    <game>/              index.ts, model.ts, view.ts, hud.ts
styles/                  tokens.css, hub.css, game.css
public/                  local assets, model files, manifest, service worker
scripts/                 model preparation, preview capture and verification
```

- `core/stage.ts` owns the single shared Three renderer, cameras, lights, materials, geometry helpers, hit testing, and bounded effects. Game navigation releases scene resources while retaining the renderer.
- Each `model.ts` contains pure gameplay state and rules, without Three, DOM, or storage. `view.ts` presents snapshots, `hud.ts` defines accessible in-stage controls, and `index.ts` wires input, persistence, and lifecycle.
- `ai/player.ts` owns human/AI input authority, cancellation, stale-plan guards, model loading state, and resident client diagnostics. The eight planners read public snapshots in `planner.worker.ts`. The worker uses `tamev.ts` for checked local inference.
- Pushball measures how much game time elapsed during a decision and uses it to forecast the next shot. A late plan still expires. The 120 ms movement window, geometry checks and normal controls apply to every shot.
- Presentation uses shared three-point lighting, soft shadows, ACES tone mapping, pixel ratio at most 2, and effects at most 400 ms. Reduced motion applies final states directly. The HUD uses DOM text and controls. Playable cells and gems are Three objects.

The shared layout targets 390×844 and 844×390 iPhone viewports, and MacBook viewports from 1440×900, with 1512×982 as the main acceptance size. One short-side threshold of 700 pixels selects phone layout in both orientations. Safe-area padding remains active.

## Saves and records

The existing `aeroplay:<game>:*` keys remain readable, including `aeroplay:game2048:*`. Human and AI profiles are separate. AI results stay under `aeroplay:ai:<game>:*` even after takeover. Daily progress uses a separate `aeroplay:daily-v1:<game>` entry. It stores the local day, credited events, completed dates in the last seven days and, for Sudoku, the cells already counted that day.

All seven solo games restore personal saves. Flappy Bird and Sky Rush reopen active flights paused. A legacy Flappy Bird save can continue its flight, but needs a new seeded run before Same route is available. Pushball stores wins and completed matches. Bounded undo history survives navigation and reload in 2048, Lights Out, Sudoku and Pocket Cargo. The 2048 redo stack persists as well.

Sudoku and Pocket Cargo generate puzzles from the saved level number and advance automatically after a human solve. Sudoku also reads the older `puzzleIndex` field. Each puzzle has a unique solution reachable with naked and hidden singles. The Cargo generator accepts an island only after the solver proves a delivery within the hint budget of 20,000 nodes. Human hints use that solver without starting TAMEV.

## Prepare offline use

1. Open the production site while connected and wait for **Offline ready** on the hub. This completes the service-worker cache, including game modules, previews, TAMEV, and WASM.
2. On iPhone, optionally add the site to Home Screen. Once cached, return to the site or Home Screen app in Flight Mode.
3. Play normally or select Watch TAMEV. The cached model initializes locally when requested. Pushball initializes its opponent on Start match.

A device must obtain the site once before disconnected use. A previously cached site can cold-start without the server. The site serves all runtime resources, including the model, from its own origin. Each build fingerprints the precache. Activation replaces old cache entries.

## Verification

Use an installed Playwright ESM module with WebKit and Chromium. Start the development server on port 5173 and preview the production build on 4173, then run these checks from the repository root.

```sh
export PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs
export TEST_BROWSER=webkit
export TEST_DEVELOPMENT_URL=http://127.0.0.1:5173
export TEST_PRODUCTION_URL=http://127.0.0.1:4173
export TEST_URL="$TEST_PRODUCTION_URL"
node scripts/verify-daily.mjs
node scripts/verify-hub.mjs
node scripts/verify-upgrade.mjs
node scripts/verify-layout.mjs
node scripts/verify-games.mjs
node scripts/verify-ai.mjs
node scripts/verify-motion.mjs
node scripts/verify-audio.mjs
TEST_BROWSER=chromium node scripts/verify-offline.mjs
```

Calendar tests cover rollover, repeated actions and seven-day expiry. Hub tests complete three goals across tabs, check keyboard navigation and exercise both themes at the four target sizes and two compact phone sizes. The upgrade checks complete all 16 goals by playing the eight games on two consecutive calendar days. Pass one or more game IDs to `verify-upgrade.mjs` to narrow a development run.

The layout verifier checks touch targets, menus, playable bounds, AI takeover, rotation and renderer reuse. The game verifier covers mechanics, native input, full results, recovery and saves. The AI suite tests the bundled worker's recovery on the production URL. It uses the development URL to import the same live player and Pushball modules that run the cancellation, ownership and decision probes. Both environments run the real local model. Motion checks compare development and production. The audio verifier exercises the shared sound controls and game soundtracks.

The offline verifier serves `dist/`, populates a fresh browser profile, stops the server and reopens that profile. It checks cold play, local inference, cache updates, CSP and same-origin requests. Chromium covers persistent service-worker caching because the automated WebKit build previously returned empty CacheStorage. Physical Safari and Home Screen checks remain separate.

`render_game_to_text()` exposes public state and diagnostics. `advanceTime()` steps the ordinary simulation. To refresh the card images, run `scripts/capture-previews.mjs` with each theme in a private WebKit context.

```sh
TEST_BASE_URL="$TEST_DEVELOPMENT_URL" node scripts/capture-previews.mjs --theme=postmodern
TEST_BASE_URL="$TEST_DEVELOPMENT_URL" node scripts/capture-previews.mjs --theme=jelly
```

## Review and delivery

[Player experience review](docs/PLAYER-EXPERIENCE.md) records the eight-game play coverage, improvements, replay evidence and device limits. [Page decisions](docs/PAGES.md) preserve the baseline element inventory and link the implemented pages and tracked before/after screenshots. [Delivery acceptance](docs/DELIVERY.md) records measurements, phase commits, verifier results, screenshots and remaining risks. [Progress](progress.md) records phase commits and validation evidence.

A push to `main` triggers GitHub Actions, which runs `npm run build:decision` and deploys `dist/` to Cloudflare Pages. Release acceptance requires a successful build, the verification suite, and opening the hub plus every game. Post-push checks verify successful Actions, matching local/deployed asset hashes, and the service-worker cache fingerprint.
