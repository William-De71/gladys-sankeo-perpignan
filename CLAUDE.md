# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** for Sankéo, the buses of
Perpignan Méditerranée Métropole: a Node.js service (Node 22+, ESM, no build
step) that runs in its own sandboxed Docker container and talks to Gladys
through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
its only runtime dependency. It reads the official open data of Sankéo
(Licence Ouverte 2.0), served by Mecatran with the public `apiKey` that
Sankéo publishes with its dataset (no account, no key of the user's own;
`SANKEO_API_KEY` overrides it): the timetable of the urban and school lines
(GTFS zip, 7.3 MB, rebuilt by Mecatran every night, kept in /data, asked
again daily with If-None-Match: 304 when unchanged) and the GTFS-RT trip
updates of the whole network (about 110 KB, one request for every followed
stop). The only service alerts of the dataset are those of the school lines
(zenbus): the integration has no traffic part. The passages of the followed
stops — three in the form, up to 10 more added with the "Add a stop" button
— come from the timetable corrected by the real time.
Transport: cloud only.
Dataset: https://transport.data.gouv.fr/datasets/gtfs-sankeo

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/widgets.test.js          # one file
DEBUG=gladys-integration-sdk npm test     # with the SDK debug logs
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
scripts/build-cover.sh                    # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh              # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next     # the version the next release would get
```

## Architecture

```
index.js                SDK wiring only (new GladysIntegration + createApp)
src/app.js              every handler, registered before connect(); the timers
src/sankeo-api.js       HTTP client of the open data of Sankéo (Mecatran): GTFS (If-None-Match), trip updates, errors
src/gtfs.js             the GTFS zip (central directory + zlib, stop_times streamed) and its CSV
src/gtfs-rt.js          a GTFS Realtime (Protocol Buffers) decoder, without dependency
src/network.js          lines (buses), stops (platforms of one name in one place, communes), the timetable
src/departures.js       timetable + trip updates -> passages (real time, delay, cancelled)
src/events.js           scene trigger transitions, payloads, scene action outputs
src/device.js           the stop devices and their states
src/widgets.js          the departures dashboard widget
src/store.js            /data/sankeo-perpignan.json: network, `seen` (the zip: /data/sankeo-perpignan-gtfs.zip)
src/time.js             Paris wall-clock times, times of day (TZ), the service day
src/config.js           configuration (three stops + `added_stops`, interval, language)
src/i18n.js             runtime texts, en / fr / de / es
gladys-assistant-integration.json   manifest
docs/{en,fr,de,es}.md   user documentation, re-hosted by the store
docs/illustrations/     generated widget images (render.sh, gen.mjs, render.js)
test/fixtures/          real open data of Sankéo, reduced (Licence Ouverte 2.0): GTFS files, one feed
test/helpers/           the fake Sankéo: a zip writer, a GTFS-RT encoder, fetch
.github/scripts/release.mjs         version, changelog, bump (tested in test/)
```

## Rules

- **External ids are forever**, and so is every key users store: device and
  feature external ids (`stop:<stop code>_<line name>_<direction>`, e.g.
  `stop:castillet_1_le-soler`; the stop code is the slug of the stop name,
  with its commune for a name found in several communes —
  `arago-bompas`, `arago-st-esteve` — and "-2", "-3"… for another place of
  the same slug in one commune, in the order of its smallest platform id),
  feature `category` / `type` / `unit` / `min` / `max` / `step`, the keys of
  `config_schema`, `actions`, the widget and its settings, scene triggers
  (fields, options, variables) and scene actions (fields, outputs), and the
  internal config keys `added_stops` (`[{ stop, line, direction }]`, stored
  as stop codes and route ids, read back by route id first) and
  `last_language`. The table `COMMUNES` of network.js and `platformName()`
  of gtfs.js shape the stop codes: changing them changes external ids.
  `test/structure.test.js` compares them to
  `test/fixtures/discovery.baseline.json`: never update the baseline to make
  a test pass without a documented migration.
- **Category / type pairs.** The next passage is `text` / `text`, the waits
  and the delay `duration` / `integer` in minutes (0-180, 0-120). Without a
  passage the waits are not published (a 0 would announce a bus now); without
  real time the delay is not published.
- **`should_poll` stays false**: the integration reads on its own timer — the
  trip updates of the network in ONE request for every followed stop every
  `interval` (30 s to 5 min, 1 min by default; 10 min while no stop announces
  anything in the next half hour); the timetable daily after 04:00
  (If-None-Match with the ETag of Mecatran sent back exactly, without quotes:
  the 7.3 MB zip only when it changed; the version is stored as
  `etag:<ETag>`; a server with a Last-Modified only gets If-Modified-Since,
  one with neither is compared by SHA-1 after the download). A widget or a
  scene action reuses a reading of less than 90 s.
- **Memory.** The container has 256 MB: stop_times.txt (38 MB and 570 000
  rows inflated, about 6 600 of them on-demand calls; shapes.txt, 16 MB, is
  never read) is inflated as a stream and scanned line by line, never held
  whole, and only the rows of the followed platforms are kept; the heap is
  bounded in the Dockerfile (measure a real reading: `docker run -m 256m`).
  The timetable of the stops lives in memory only (eight service days),
  rebuilt from the zip each day and when a stop is added.
- **Times.** GTFS times count from the noon of the service day in Paris minus
  12 hours (`serviceStart()`), beyond 24:00 after midnight; GTFS-RT times are
  Unix seconds. Never parse a GTFS time as a wall-clock time.
- **Real time.** A trip update is matched by trip id (the GTFS and the
  GTFS-RT share them, e.g. `0_21292853`; school trips read
  `1321741-2609-HIV-…`) and its `start_date` (always sent; an update of
  another service day is not applied), a platform by its id and the estimate
  closest to the timetable (a loop calls twice at a platform). Sankéo
  (Mecatran) sends the runs under way or due within about two hours, every
  platform of each run (the ones already left too), a `time` and a `delay`
  on each. A platform without its own estimate takes the delay of the last
  platform before it; a platform missing from a run under way is `passed`
  when due within `PASSED_MS` (30 min). A cancelled trip or a skipped
  platform (SKIPPED, no time: a diversion — the 10 in Le Barcarès — a run
  cut short — the A without its six platforms of Tecnosud — or a run
  skipping every platform) is a cancelled passage (left out of the waits,
  shown in the widget, fired once by `departure_cancelled` when due within
  the hour). Mecatran sometimes freezes the forecast of a run (seen at
  Möbius: from one platform on, every platform at the instant of the one
  before): from `FROZEN_RUN` (3) platforms in a row at one instant, the
  estimates are dropped and the last real delay carries on. Two platforms
  in a row at one instant are common at Sankéo (close platforms, a first
  platform and the next one) and are kept: dropping them cut the real time
  of whole runs (a 6 14 min late read as 3 min late). An estimate more than
  `EARLY_LIMIT_S` (10 min) early is dropped as well. Without a trip update,
  the timetable only (say it: "(timetable)"), which knows none of the
  diversions. Never invent a delay.
- **No traffic.** The open data of Sankéo hold no service alerts for the
  urban lines (the zenbus feed of the dataset covers the school lines only):
  no line device, no traffic widget, no line trigger. Do not add one from
  the website sankeo.com without the maintainer's decision.
- **Lines and headsigns.** Routes are route_type 3 (700 reads the same:
  buses). **The route ids are the names** ("1", "2EX", "A", "NCDV", "5P22",
  "103"), but a typed line is still looked for by name first, by route id
  last, and an added stop stores the route id and is read back by route id
  first (`resolveLineById`): another network, or a later GTFS, may change
  them. Sankéo sends a `route_sort_order` for every line: the lines 1 to 26,
  each express EX before its line, the lines A to D, the shuttles NCAN,
  NCDV, NCMI, NCSU, NITB, then the school lines (agency `Sankéo_scol`, sort
  order beyond 1000: 2P1…23P1, 100 to 522), kept as lines. Devices use the
  line name ("a", "1", "5ex"). A call with pickup_type 2 (on demand: about
  6 600 calls, the ends of some suburban runs, the NCSU, most of the Sunday
  lines) is never a departure, and a line on demand only is no line; a call
  with pickup_type 1 (alighting only) neither. The destination is the name
  of the last stop of the trip (the headsigns say the same less evenly:
  "Cité St-Assiscl", "Retour"). The calls that end a trip under its last
  stop name are arrivals, not departures: the 15 ends at Castillet and never
  leaves "towards Castillet"; a loop leaving a stop to come back to it still
  leaves it (`runStart` in gtfs.js).
- **Stops.** Platforms are plain ids whose first two letters name the
  commune, in upper case for the urban lines and mixed case for the school
  ones ("PEcast1", "Pecoma1": Perpignan; "BOarag2": Bompas; table
  `COMMUNES`, checked against the Base Adresse Nationale; a depot or another
  prefix takes the commune of the nearest platform). The stations
  (location_type 1) are skipped, but their names drop the number some
  platforms carry ("Castillet 1", "Castillet 2", "Catalogne (Brasserie) 2"
  read "Castillet", "Catalogne (Brasserie)"; "Tecnosud 2", whose station is
  "Tecnosud 2", stays). Platforms are grouped by name within 500 m; a name
  found in several communes (about 50: Arago, Mairie, Poste, Port…) takes
  its commune ("Arago (Bompas)"), except in the commune of that name
  ("Baixas" in Baixas, "Baixas (St-Estève)"). The hub Catalogne has four
  stops of their own names ("Catalogne (Point Chaud)"…).
- **Events once.** `seen` (in /data) remembers the reminders fired and the
  cancellations reported per stop. The first reading of a stop is a
  baseline: nothing fires. A scene action or a widget never fires an event.
- **Data licence.** Licence Ouverte 2.0 (Etalab): keep "Sankéo" and the time
  of the reading visible in the widget, the credit (Sankéo, Perpignan
  Méditerranée Métropole, Mecatran) in the README, the docs and NOTICE, and
  the source of the extract in test/fixtures.
- **The container rootfs is read-only.** Write only under `/data`.
- **Four languages.** Every user-facing text (manifest, runtime messages in
  `src/i18n.js`, `docs/*.md`, README) exists in English, French, German and
  Spanish. `test/i18n.test.js` checks it. Names of stops and destinations stay
  in French.
- **Widget images.** After any change to the content of a widget, run
  `docs/illustrations/render.sh` again and look at the four PNG files.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json`, the lockfile or the manifest, nor the `docker_image` tag.
  The version stays below 1.0.0 until the maintainer runs the Release workflow
  with `release-as: 1.0.0`.
- **Changelog.** Never edit CHANGELOG.md by hand, it is generated at the
  release. Write the PR title as the line the user will read.
- **Commits and PR titles** follow Conventional Commits, in English: `feat` ->
  minor, `fix` / `perf` -> patch, `!` or `BREAKING CHANGE:` -> major (minor
  below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build`
  release nothing.
- **Manifest.** Texts are objects `{ "en", "fr", "de", "es" }`; the catalog
  `description` holds 10 to 100 characters per language; the file stays under
  100 KB. `gladys_version` is `>=5.3.0` (widgets, scene triggers, catalog
  `keywords` and `countries`). Transport: `["cloud"]`. No permission, no
  secret.
- **Forum drafts** (`.github/forum-*.md`) are never committed.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network (the fake API of
  `test/helpers/fixtures.js`).
