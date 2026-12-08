import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  fold,
  slug,
  lineOf,
  byLine,
  groupStops,
  findLine,
  findStop,
  shortId,
  searchStops,
  gtfsDate,
  createNetwork,
  MODES,
  COMMUNES,
  communesOf,
} from '../src/network.js';
import { readGtfs } from '../src/gtfs.js';
import { createSankeoClient } from '../src/sankeo-api.js';
import { createStore } from '../src/store.js';
import { newDaySince } from '../src/time.js';
import {
  GTFS_ZIP,
  NOW,
  TZ,
  fakeSankeo,
  makeZip,
  gtfsFiles,
  GTFS_URL,
  TRIP_UPDATES_URL,
  storePath,
  silent,
  GTFS_ETAG,
} from './helpers/fixtures.js';
import { fingerprint } from '../src/sankeo-api.js';

const reference = await readGtfs(GTFS_ZIP);
const lines = reference.routes.map(lineOf).sort(byLine);
const stops = groupStops(reference.stops, reference.linesByStop);

test('names folded for comparisons, slugs for the ids', () => {
  assert.equal(fold('Côte-Radieuse (Perpignan)'), 'cote radieuse perpignan');
  assert.equal(fold("C. Ccial Porte d'Espagne"), 'c ccial porte d espagne');
  assert.equal(slug("St-Féliu d'Avall"), 'st-feliu-d-avall');
  assert.equal(slug('Arago (St-Estève)'), 'arago-st-esteve');
  assert.equal(gtfsDate(NOW, TZ), '20261208');
  // The short form of a GTFS id: Sankéo sends plain ids.
  assert.equal(shortId('PEcast1'), 'PEcast1');
  assert.equal(shortId('Sankeo:StopPoint:PEcast1'), 'PEcast1');
  assert.equal(shortId(''), '');
});

test('lines: route id, public name, mode and colour, in the order of the network', () => {
  assert.deepEqual(
    lines.find((line) => line.name === '1'),
    {
      id: '1',
      name: '1',
      longName: "St-Féliu d'Avall <> Le Soler <> Orfila / Roseraie",
      mode: 'bus',
      color: '#86569E',
      order: 0,
    },
  );
  // The order of the network (route_sort_order): the numbered lines, each
  // express EX before its line, the lines A to C, then the school lines;
  // every line is a bus, its route id its name.
  assert.deepEqual(
    lines.map((line) => line.name),
    [
      '1',
      '2',
      '3',
      '4',
      '5EX',
      '5',
      '6',
      '7',
      '10',
      '11',
      '15',
      '21',
      '25',
      '26',
      'A',
      'B',
      'C',
      '108',
      '142',
      '194',
    ],
  );
  assert.ok(lines.every((line) => line.mode === MODES.BUS && line.id === line.name));
  const all = [
    { id: '20', shortName: 'S1', type: 3 },
    { id: '50', shortName: 'A', type: 3 },
    { id: '42', shortName: 'N2A', type: 3 },
    { id: '2', shortName: '80', type: 3 },
    { id: '118', shortName: '1E', type: 3 },
    { id: '114', shortName: '1', type: 3 },
    { id: 'X', shortName: 'X', type: 715 },
  ]
    .map(lineOf)
    .sort(byLine);
  assert.deepEqual(
    all.map((line) => line.name),
    ['1', '1E', '80', 'A', 'N2A', 'S1', 'X'],
  );
  assert.equal(all.at(-1).mode, MODES.BUS);
  // A network that sends its order keeps it.
  const ordered = [
    { id: '2', shortName: '2', type: 3, sortOrder: 1 },
    { id: 'T', shortName: 'T', type: 0, sortOrder: 2 },
  ]
    .map(lineOf)
    .sort(byLine);
  assert.deepEqual(
    ordered.map((line) => line.id),
    ['2', 'T'],
  );
});

test('a line is typed the way riders read it', () => {
  const id = (typed) => findLine(lines, typed)?.id ?? null;
  assert.equal(id('1'), '1');
  assert.equal(id('ligne 1'), '1');
  assert.equal(id('10'), '10');
  assert.equal(id('bus 3'), '3');
  assert.equal(id('A'), 'A');
  assert.equal(id('a'), 'A');
  assert.equal(id('ligne B'), 'B');
  assert.equal(id('5ex'), '5EX');
  assert.equal(id('5 EX'), '5EX');
  assert.equal(id('108'), '108');
  // No tram at Sankéo: "tram" names none.
  assert.equal(id('Tramway'), null);
  // One tram only (another network): that one.
  const single = [lineOf({ id: 'T', shortName: 'T', type: 0 })];
  assert.equal(findLine(single, 'tram')?.id, 'T');
  // Not in the fixture, on demand only, or not a line: unknown.
  assert.equal(id('D'), null);
  assert.equal(id('NCSU'), null);
  assert.equal(id('Z'), null);
  assert.equal(id(''), null);
});

test('the commune of a platform: from the first letters of its id, else the nearest', () => {
  assert.equal(COMMUNES.PE, 'Perpignan');
  assert.equal(COMMUNES.ES, 'St-Estève');
  const communes = communesOf([
    { id: 'PEcast1', lat: 42.701, lon: 2.894 },
    // School platforms are written in mixed case.
    { id: 'Pecoma1', lat: 42.69, lon: 2.89 },
    { id: 'BOarag2', lat: 42.73, lon: 2.94 },
    // A depot: no commune of its own, the one of the nearest platform.
    { id: 'Sc1', lat: 42.7305, lon: 2.9405 },
  ]);
  assert.deepEqual(Object.fromEntries(communes), {
    PEcast1: 'Perpignan',
    Pecoma1: 'Perpignan',
    BOarag2: 'Bompas',
    Sc1: 'Bompas',
  });
  assert.deepEqual([...communesOf([{ id: 'XX1', lat: 0, lon: 0 }])], [['XX1', '']]);
});

test('stops: the platforms of one name in one place, their codes and lines', () => {
  assert.equal(stops.length, 447);
  // Castillet: both platforms ("Castillet 1" and "Castillet 2").
  assert.deepEqual(
    stops.find((stop) => stop.name === 'Castillet'),
    {
      code: 'castillet',
      name: 'Castillet',
      commune: 'Perpignan',
      ids: ['PEcast1', 'PEcast2'],
      platforms: ['PEcast1', 'PEcast2'],
      lines: ['2', '5', '15', '26', 'A', 'C', '1', '3', '4', '7', 'B'],
      lat: 42.70098,
      lon: 2.89396,
    },
  );
  const station = stops.find((stop) => stop.name === 'Gare TGV');
  assert.equal(station.code, 'gare-tgv');
  assert.deepEqual(station.platforms, ['PEgare1', 'PEgare2']);
  // A name of several communes takes its commune: Arago in Bompas,
  // Perpignan and St-Estève; Baixas in Baixas stays Baixas.
  assert.deepEqual(
    stops
      .filter((stop) => /^(arago|baixas)/.test(stop.code))
      .map((stop) => [stop.code, stop.name, stop.platforms]),
    [
      ['arago-bompas', 'Arago (Bompas)', ['BOarag2', 'BOarag3']],
      ['arago-perpignan', 'Arago (Perpignan)', ['PEarag2']],
      ['arago-st-esteve', 'Arago (St-Estève)', ['ESarag1', 'ESarag2']],
      ['baixas', 'Baixas', ['BXbaix1', 'BXbaix2']],
      ['baixas-st-esteve', 'Baixas (St-Estève)', ['ESbaix1', 'ESbaix2']],
    ],
  );
  // Every code is unique.
  assert.equal(new Set(stops.map((stop) => stop.code)).size, stops.length);
  // A name in two places of one commune makes two stops, "-2" for the place
  // of the greater smallest platform id; two communes, their names.
  const homonyms = groupStops(
    [
      { id: 'PEmair2', code: '', name: 'Mairie', lat: 42.7, lon: 2.89 },
      { id: 'PEmair3', code: '', name: 'Mairie', lat: 42.7005, lon: 2.8905 },
      { id: 'PEmair1', code: '', name: 'Mairie', lat: 42.75, lon: 2.95 },
      { id: 'PEhote1', code: '', name: 'Hôtel de Ville', lat: 42.7, lon: 2.89 },
      { id: 'PEhote2', code: '', name: 'Hotel-de-Ville', lat: 42.7, lon: 2.89 },
      { id: 'CNport1', code: '', name: 'Port', lat: 42.7, lon: 3.03 },
      { id: 'LBport1', code: '', name: 'Port', lat: 42.79, lon: 3.04 },
    ],
    {},
  );
  assert.deepEqual(
    homonyms.map((stop) => [stop.code, stop.name, stop.ids]),
    [
      ['hotel-de-ville', 'Hôtel de Ville', ['PEhote1', 'PEhote2']],
      ['mairie', 'Mairie', ['PEmair1']],
      ['mairie-2', 'Mairie', ['PEmair2', 'PEmair3']],
      ['port-canet-en-roussillon', 'Port (Canet-en-Roussillon)', ['CNport1']],
      ['port-le-barcares', 'Port (Le Barcarès)', ['LBport1']],
    ],
  );
});

test('a stop is typed by its name, a few of its words or a platform id', () => {
  const name = (typed) => findStop(stops, typed)?.name ?? null;
  assert.equal(name('Castillet'), 'Castillet');
  assert.equal(name('CASTILLET'), 'Castillet');
  assert.equal(name('gare-tgv'), 'Gare TGV');
  assert.equal(name('tgv'), 'Gare TGV');
  // A name of several communes: with its commune, or its code.
  assert.equal(name('arago bompas'), 'Arago (Bompas)');
  assert.equal(name('Arago (St-Estève)'), 'Arago (St-Estève)');
  assert.equal(name('arago-perpignan'), 'Arago (Perpignan)');
  assert.equal(name('Baixas'), 'Baixas');
  // A platform id, in any case.
  assert.equal(name('PEcast2'), 'Castillet');
  assert.equal(name('pegare1'), 'Gare TGV');
  // Several stops hold the words: the user says which.
  assert.equal(name('arago'), null);
  assert.equal(name('gare'), null);
  assert.equal(name('Nulle part'), null);
  assert.equal(name(''), null);
  assert.deepEqual(
    searchStops(stops, 'gare').map((stop) => stop.name),
    ['Gare Routière Méditerranée', 'Gare SNCF', 'Gare TGV'],
  );
  assert.deepEqual(
    searchStops(stops, 'arago').map((stop) => stop.name),
    ['Arago (Bompas)', 'Arago (Perpignan)', 'Arago (St-Estève)'],
  );
  assert.deepEqual(searchStops(stops, '  '), []);
});

/**
 * @description A network on the fake Sankéo, with its store.
 * @param {object} [options] - `{ path, clock }`.
 * @returns {Promise<object>} `{ network, api, fetch, store, clock, path }`.
 */
async function network({ path = storePath(), clock = { now: NOW } } = {}) {
  const fetch = fakeSankeo();
  const api = createSankeoClient({
    fetch,
    now: () => clock.now,
    gtfsUrl: GTFS_URL,
    tripUpdatesUrl: TRIP_UPDATES_URL,
  });
  const store = createStore({ path });
  await store.load();
  return {
    network: createNetwork({
      api,
      store,
      zipPath: join(dirname(path), 'sankeo-perpignan-gtfs.zip'),
      now: () => clock.now,
      isNewDay: (since) => newDaySince(since, clock.now, TZ),
      timeZone: TZ,
      logger: silent,
    }),
    api,
    fetch,
    store,
    clock,
    path,
  };
}

test('the timetable is read once, kept with the zip, asked again with If-None-Match', async () => {
  const first = await network();
  assert.equal((await first.network.lines()).length, 20);
  assert.equal((await first.network.stops()).length, 447);
  await first.network.resolveStop('gare tgv');
  assert.equal(first.fetch.calls.length, 1);
  assert.equal(first.store.data.network.version, `etag:${GTFS_ETAG}`);
  assert.ok(existsSync(join(dirname(first.path), 'sankeo-perpignan-gtfs.zip')));
  // A restart: the store and the zip, nothing downloaded.
  const restart = await network({ path: first.path });
  assert.equal((await restart.network.resolveLine('ligne A')).id, 'A');
  assert.equal(restart.fetch.calls.length, 0);
  // The next day (after 04:00): asked again, a 304, nothing read.
  restart.clock.now = NOW + 24 * 3600 * 1000;
  await restart.network.lines();
  assert.deepEqual(
    restart.fetch.calls.map((call) => [call.path, call.headers['if-none-match']]),
    [[GTFS_URL, GTFS_ETAG]],
  );
  assert.equal(restart.api.requests.notModified, 1);
  // A new timetable is read: a line less.
  const files = gtfsFiles();
  restart.fetch.state.zip = makeZip({
    ...files,
    'routes.txt': files['routes.txt']
      .split('\n')
      .filter((line) => !line.startsWith('194,'))
      .join('\n'),
  });
  restart.fetch.state.etag = 'mecatran-perpignan-databundle-gtfs-16119-1796783424105-70064900';
  assert.equal((await restart.network.lines(true)).length, 19);
  assert.equal(
    restart.store.data.network.version,
    'etag:mecatran-perpignan-databundle-gtfs-16119-1796783424105-70064900',
  );
  // A failure keeps what is known.
  restart.fetch.state.fail = 503;
  assert.equal((await restart.network.lines(true)).length, 19);
});

test('a server without ETag nor Last-Modified: the zip compared by its SHA-1', async () => {
  const { network: net, fetch, store } = await network();
  fetch.state.etag = '';
  await net.lines();
  assert.equal(store.data.network.version, fingerprint(GTFS_ZIP));
});

test('without anything kept, a failure is an error', async () => {
  const { network: net, fetch } = await network();
  fetch.state.fail = 'network';
  await assert.rejects(net.lines(), { kind: 'unreachable' });
});

test('the timetable of the stops: built from the zip, kept while it holds them', async () => {
  const { network: net } = await network();
  const central = await net.resolveStop('Castillet');
  const station = await net.resolveStop('gare tgv');
  const first = await net.timetable([central]);
  assert.deepEqual(first.codes, ['castillet']);
  // From yesterday (by the calendar) to six days ahead.
  assert.equal(first.from, '20261207');
  assert.equal(first.to, '20261214');
  assert.ok(first.rows.length > 10);
  assert.ok(first.rows.every(([, stopId]) => central.ids.includes(stopId)));
  // Kept as is for the same stop.
  assert.equal(await net.timetable([central]), first);
  // Another stop: both.
  const both = await net.timetable([station]);
  assert.deepEqual(both.codes, ['castillet', 'gare-tgv']);
  assert.equal(net.describeTimetable().stops.length, 2);
  // The lines of the stop of a platform.
  assert.deepEqual(net.linesOfPlatform('PEcast2'), [
    '2',
    '5',
    '15',
    '26',
    'A',
    'C',
    '1',
    '3',
    '4',
    '7',
    'B',
  ]);
  assert.equal(net.peekLine('1').name, '1');
  assert.equal(net.peekLine('5EX').name, '5EX');
  assert.equal(net.peekLine('3').mode, 'bus');
});
