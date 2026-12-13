# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An unofficial live bracket site for the 12-team College Football Playoff and the Players Era men's college basketball tournaments in Las Vegas (the 8-team event and the 16-team, two-arena event). Data comes from ESPN's public, keyless, undocumented site API. It can change without notice, and multi-day `dates=` ranges on the basketball scoreboard endpoint return 400, so fetch one day at a time.

## Commands

- `npm run dev`: Node API on :3000 (restarts on `server/` changes) plus the Vite dev server on :5173, which proxies `/api` to the API. Set `PORT` to move the API; the proxy follows it.
- `npm run build`: builds the React app into `dist/`.
- `npm start`: production. Serves `dist/` and `/api` from one Node process. Needs `npm run build` first.
- `npm test`: runs `node --test` over `test/**/*.test.js`.
- Single test: `node --test --test-name-pattern="poll plan" test/bracket.test.js`

Deep links work for manual checks: `/?team=TENN&event=pe8&view=teams&game=<espnEventId>` (events: `cfp`, `pe16`, `pe8`).

## Architecture

The repo has two halves with different module systems. `server/` is CommonJS with zero runtime dependencies (`package.json` has `"type": "commonjs"`). `web/` is ESM, React 19 + `motion`, and Vite builds it (the config is `vite.config.mjs`, with `root: 'web'`).

**Data flow:** `server/tournament.js` fetches the ESPN scoreboard for every (sport, date) pair in `server/config.js`; each event has a `sport` (`basketball` or `football`, mapped to ESPN paths in `server/espn.js`) and a `format`. It normalizes the games (`server/normalize.js`), keeps those whose note headline starts with a configured event name (the rest of the headline is the game's label), and builds bracket structures (`server/bracket.js`). `/api/game/:id?sport=` fetches the summary for the drawer; stats and leaders differ by sport. One shared in-memory cache sits in front of ESPN, and its TTL depends on game state. The response includes `pollMs` (15s live, 30s near tip, 2m idle, 10m done), and the client polls at that rate (`web/src/lib/usePolling.js`). Polling pauses while the tab is hidden and backs off on errors. When ESPN fails, the last good data is served with `stale: true`.

**Bracket inference (`server/bracket.js`) is the core logic.** ESPN doesn't say which game feeds which, so the structure is inferred. `buildEvent` dispatches on `format`.

`players-era`: the fixed 8-team template (QF → winners' SF and consolation SF → Final / 3rd / 5th / 7th):

- Round games (no placement label) sorted by tip time: the first 4 are QFs, the rest are round two.
- QF pairing comes from which QFs' teams meet in round two. A round-two game is a winners' semi if its teams won their QF.
- Placement games are identified by their note label ("Bracket Final", "Third Place Game", ...). In a one-bracket event, "Championship" is that bracket's final. In a two-bracket event it's the separate title game.
- Two-bracket events are split by venue, then corrected by team membership.

`playoff` (12-team CFP): R1 (5-12 seeds, on campus) → QF bowls (1-4 seeds have byes) → SF bowls → National Championship. Kinds come from labels (`First Round` / `Quarterfinal` / `Semifinal` / `Championship`). ESPN's `curatedRank` on these games is the seed. Feeders are matched by shared teams, then by seed rules (QF of seed k ← R1 with seed 9−k; QFs of seeds 1 & 4 meet, 2 & 3 meet), then by tip order. Which semifinal bowl hosts which side isn't knowable until ESPN fills teams in: until then the slot is `bowlGuessed` and named by seeds ("1/4 Semi"), unless the event's optional `semis` config names the pairing. Playoff placements are shared (T-3, T-5, T-9) and carry `short`/`line` display text.

Both formats: every slot has `sides` ordered to match its `feeders`, so the client's bracket lines connect correctly. A `null` feeder means a seeded side with a bye. A TBD side gets a `projected` team once its feeder game is final.

Fixtures are real normalized snapshots. `test/fixtures/games-2026-11-25.json`: PE8 complete, PE16 after round one. `cfp-2025-26.json`: last season's playoff, complete. `cfp-2026-12-12.json`: this season's after selection, nothing played. Tests simulate later rounds by mutating copies.

**Client:** `Bracket.jsx` renders `PlayoffBracket` or `PlayersEraBracket` by `event.format`; sport-specific words, stats and line scores key off `event.sport`. `App.jsx` owns the polling, the selected event/view/team (in localStorage), and the change feed that diffs consecutive polls to fire toasts and title confetti. The bracket lines are SVG paths that `Connectors.jsx` computes from DOM positions using `data-card` / `data-anchor` attributes. It must use a passive `useEffect`, because a child's layout effect runs before the parent container's ref is attached. Team colors come from ESPN and are often too dark for the dark UI. `lib/colors.js` `palette()` picks legible accents, and the components consume them as `--t` / `--ta` / `--ta2` CSS variables. Picking a team rewrites the root `--brand` / `--accent` / `--accent-2` variables to theme the whole site.

## Updating for a new season

Edit `server/config.js`: event `name` (must match ESPN's note headline prefix), `dates` (US Eastern calendar days), `brackets` (Players Era) and optionally `semis` (CFP, once the semifinal bowl pairing is announced). Nothing else is year-specific. To find CFP dates, `football/college-football/scoreboard?seasontype=3&groups=80&dates=<year>` lists the whole postseason in one call.
