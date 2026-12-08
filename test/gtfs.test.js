import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  zipEntries,
  readEntry,
  splitCsvLine,
  eachRow,
  gtfsSeconds,
  serviceDates,
  readGtfs,
  cleanName,
  platformName,
} from '../src/gtfs.js';
import { GTFS_ZIP, makeZip, gtfsFiles } from './helpers/fixtures.js';

test('a zip, deflated or stored, read through its central directory', async () => {
  for (const store of [false, true]) {
    const zip = makeZip({ 'a.txt': 'héllo', 'dir/b.txt': 'b' }, { store });
    const entries = zipEntries(zip);
    assert.deepEqual([...entries.keys()], ['a.txt', 'b.txt']);
    assert.equal((await readEntry(zip, entries, 'a.txt')).toString('utf8'), 'héllo');
    assert.equal(await readEntry(zip, entries, 'none.txt'), null);
  }
  assert.throws(() => zipEntries(Buffer.from('not a zip at all, not at all')), {
    kind: 'invalid',
  });
});

test('CSV: quotes, CRLF, a byte order mark', () => {
  assert.deepEqual(splitCsvLine('a,"b, c",d'), ['a', 'b, c', 'd']);
  assert.deepEqual(splitCsvLine('"say ""hi""",x'), ['say "hi"', 'x']);
  const rows = [];
  eachRow(Buffer.from('﻿id,name\r\n1,"Gare, Perpignan"\r\n\r\n2,GARE\r\n'), (row, column) =>
    rows.push([row[column('id')], row[column('name')]]),
  );
  assert.deepEqual(rows, [
    ['1', 'Gare, Perpignan'],
    ['2', 'GARE'],
  ]);
  eachRow(null, () => assert.fail('no row'));
});

test('GTFS times beyond midnight; the dates of the services', () => {
  assert.equal(gtfsSeconds('06:43:00'), 6 * 3600 + 43 * 60);
  assert.equal(gtfsSeconds('25:10:30'), 25 * 3600 + 10 * 60 + 30);
  assert.equal(gtfsSeconds('soon'), null);
  const calendar = Buffer.from(
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'WEEK,1,1,1,1,1,0,0,20261001,20261231\n',
  );
  const dates = Buffer.from(
    'service_id,date,exception_type\nWEEK,20261028,2\nSUN,20261101,1\nOLD,20250101,1\n',
  );
  assert.deepEqual(Object.fromEntries(serviceDates(calendar, dates, '20261026', '20261102')), {
    WEEK: ['20261026', '20261027', '20261029', '20261030', '20261102'],
    SUN: ['20261101'],
  });
});

test('names as written, spaces tidied; the number of a platform left out', () => {
  assert.equal(cleanName("  St-Féliu  d'Avall "), "St-Féliu d'Avall");
  assert.equal(cleanName("C. Ccial Porte d'Espagne"), "C. Ccial Porte d'Espagne");
  assert.equal(cleanName(undefined), '');
  // Sankéo numbers some platforms of a stop; its station does not.
  assert.equal(platformName('Castillet 1', 'Castillet'), 'Castillet');
  assert.equal(
    platformName('Catalogne (Brasserie) 2', 'Catalogne Brasserie'),
    'Catalogne (Brasserie)',
  );
  // A number the station also ends with is part of the name.
  assert.equal(platformName('Tecnosud 2', 'Tecnosud 2'), 'Tecnosud 2');
  assert.equal(platformName('Bas Vernet 4', 'Bas Vernet 4'), 'Bas Vernet 4');
  // Without a station, or without a number: kept.
  assert.equal(platformName('Vauban 2', ''), 'Vauban 2');
  assert.equal(platformName('Gare TGV', 'Gare TGV'), 'Gare TGV');
});

test('the GTFS of Sankéo: reference data, then the departures of some platforms', async () => {
  const reference = await readGtfs(GTFS_ZIP);
  // The routes that run, with the order of the network (route_sort_order);
  // the route ids are the names. The school lines (sort order beyond 1000)
  // come after; the NCSU, on demand only in the fixture, is no line.
  assert.deepEqual(
    reference.routes.map((route) => [route.id, route.shortName, route.type, route.sortOrder]),
    [
      ['1', '1', 3, 0],
      ['2', '2', 3, 2],
      ['3', '3', 3, 4],
      ['4', '4', 3, 6],
      ['5EX', '5EX', 3, 7],
      ['5', '5', 3, 8],
      ['6', '6', 3, 10],
      ['7', '7', 3, 11],
      ['10', '10', 3, 15],
      ['11', '11', 3, 16],
      ['15', '15', 3, 18],
      ['21', '21', 3, 24],
      ['25', '25', 3, 28],
      ['26', '26', 3, 29],
      ['A', 'A', 3, 30],
      ['B', 'B', 3, 31],
      ['C', 'C', 3, 32],
      ['108', '108', 3, 1022],
      ['142', '142', 3, 1050],
      ['194', '194', 3, 1096],
    ],
  );
  assert.ok(!reference.routes.some((route) => route.id === 'NCSU'));
  // The platforms only: the stations (location_type 1, "1:PECAST" for
  // Castillet) are skipped.
  assert.equal(reference.stops.length, 731);
  assert.equal(reference.timetable, null);
  assert.ok(!reference.stops.some((stop) => stop.id.startsWith('1:')));
  // "Castillet 1" and "Castillet 2" read "Castillet"; "Catalogne (Brasserie)
  // 1" and "2" read "Catalogne (Brasserie)".
  assert.deepEqual(
    reference.stops.filter((stop) => stop.name === 'Castillet').map((stop) => stop.id),
    ['PEcast1', 'PEcast2'],
  );
  assert.deepEqual(
    reference.stops
      .filter((stop) => stop.name.startsWith('Catalogne'))
      .map((stop) => `${stop.id} ${stop.name}`),
    [
      'PEcbra1 Catalogne (Brasserie)',
      'PEcbra2 Catalogne (Brasserie)',
      'PEcjea2 Catalogne (Jeantet Violet)',
      'PEcptc2 Catalogne (Point Chaud)',
      'PEcsul2 Catalogne (rue Sully)',
    ],
  );
  // The names as Sankéo writes them, accents and abbreviations included.
  assert.ok(reference.stops.some((stop) => stop.name === 'Gare TGV'));
  assert.ok(reference.stops.some((stop) => stop.name === "St-Féliu d'Avall"));
  // Castillet: the lines of each platform, one per direction of the centre.
  const lines = (id) => [...reference.linesByStop[id]].sort();
  assert.deepEqual(lines('PEcast1'), ['15', '2', '26', '5', 'A', 'C']);
  assert.deepEqual(lines('PEcast2'), ['1', '3', '4', '7', 'B']);
  const ids = ['PEcast1', 'PEcast2'];
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(ids),
    from: '20261208',
    to: '20261209',
  });
  assert.equal(timetable.rows.length, 38);
  assert.deepEqual(
    ids.map((id) => timetable.rows.filter((row) => row[1] === id).length),
    [21, 17],
  );
  // calendar.txt and calendar_dates.txt: the Tuesday 8th and the Wednesday
  // 9th of the fixture.
  assert.deepEqual(timetable.services, { '0_2': ['20261208'], '1_3': ['20261209'] });
  // The destination: the name of the last stop.
  assert.deepEqual(timetable.trips['0_21292853'], ['A', '0_2', 'Languedoc', 1]);
  assert.deepEqual(timetable.trips['0_21308665'], ['C', '0_2', 'Sankéo', 1]);
  for (const [tripId, stopId, seconds] of timetable.rows) {
    assert.ok(ids.includes(stopId));
    assert.ok(seconds >= 5 * 3600 && seconds <= 18 * 3600, `${tripId} ${seconds}`);
    const trip = timetable.trips[tripId];
    assert.ok(timetable.services[trip[1]].length > 0, tripId);
  }
  // A terminus is an arrival, never a departure: the last stop of a trip
  // (its highest stop_sequence).
  const files = gtfsFiles();
  const rows = files['stop_times.txt']
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => line.split(','));
  const tripId = '0_21292853';
  const last = rows
    .filter((row) => row[0] === tripId)
    .sort((a, b) => Number(b[4]) - Number(a[4]))[0];
  const { timetable: end } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set([last[3]]),
    from: '20261207',
    to: '20261214',
  });
  assert.ok(!end.rows.some(([id]) => id === last[0]));
});

test('a trip ending at a stop it serves: an arrival there', async () => {
  // The 15 (0_21293965) from Pollestres ends at Castillet 1: it arrives,
  // and never leaves "towards Castillet".
  const ids = ['PEcast1', 'PEcast2'];
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(ids),
    from: '20261208',
    to: '20261208',
  });
  assert.ok(timetable.rows.length > 0);
  assert.ok(!timetable.rows.some(([id]) => id === '0_21293965'));
  // The A through Castillet still leaves from it.
  assert.ok(timetable.rows.some(([id, stopId]) => id === '0_21292853' && stopId === 'PEcast1'));
});

test('a loop leaves from its first stop; the end of a trip under one name arrives', async () => {
  const files = {
    'routes.txt': 'route_id,route_short_name,route_type\nR,9,3\n',
    'stops.txt':
      'stop_id,stop_name,stop_lat,stop_lon\n' +
      'A1,Alpha,45.65,0.16\nA2,Alpha,45.6501,0.1601\nB,Bravo,45.66,0.17\nX,Xray,45.67,0.18\n',
    'trips.txt': 'route_id,service_id,trip_id,trip_headsign\nR,W,loop,\nR,W,end,\n',
    'calendar.txt':
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'W,1,1,1,1,1,1,1,20261201,20261231\n',
    'stop_times.txt':
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type\n' +
      // A -> B -> A: a loop, it leaves from A.
      'loop,08:00:00,08:00:00,A1,1,0\nloop,08:10:00,08:10:00,B,2,0\nloop,08:20:00,08:20:00,A1,3,0\n' +
      // X -> A (platform 1) -> A (platform 2): it ends at A.
      'end,09:00:00,09:00:00,X,1,0\nend,09:10:00,09:10:00,A1,2,0\nend,09:12:00,09:12:00,A2,3,0\n',
  };
  const { timetable } = await readGtfs(makeZip(files), {
    stopIds: new Set(['A1', 'A2']),
    from: '20261208',
    to: '20261208',
  });
  assert.deepEqual(
    timetable.rows.map(([tripId, stopId, seconds]) => [tripId, stopId, seconds]),
    [['loop', 'A1', 8 * 3600]],
  );
});

test('on demand (pickup_type 2): never a departure', async () => {
  // The Navette Cimetière Sud (NCSU) runs on demand: its trip of 09:00
  // from Castillet 1 on Tuesdays and Thursdays has pickup_type 2.
  const trip = '1294131-2609-HIV-26k16Hlv-L-Ma-J-V-00-0101000';
  const files = gtfsFiles();
  const booked = `${trip},09:00:00,09:00:00,PEcast1,1,,2,2,`;
  assert.ok(files['stop_times.txt'].includes(booked));
  const range = { stopIds: new Set(['PEcast1']), from: '20261208', to: '20261208' };
  const { timetable } = await readGtfs(GTFS_ZIP, range);
  assert.ok(!timetable.rows.some(([tripId]) => tripId === trip));
  // The same call turned regular by hand: a departure, and the NCSU a line.
  const regular = files['stop_times.txt'].replace(
    booked,
    `${trip},09:00:00,09:00:00,PEcast1,1,,0,0,`,
  );
  const zip = makeZip({ ...files, 'stop_times.txt': regular });
  const { timetable: fixed } = await readGtfs(zip, range);
  assert.ok(fixed.rows.some(([tripId]) => tripId === trip));
  assert.ok((await readGtfs(zip)).routes.some((route) => route.shortName === 'NCSU'));
});

test('a bus route of route_type 700 is a line like the others', async () => {
  // Sankéo writes route_type 3 everywhere; 700 (bus service) reads the same:
  // the line 10 turned one by hand.
  const files = gtfsFiles();
  const zip = makeZip({
    ...files,
    'routes.txt': files['routes.txt'].replace(
      '10,Sankéo,10,Le Barcarès <> Languedoc <> Gare TGV,3,',
      '10,Sankéo,10,Le Barcarès <> Languedoc <> Gare TGV,700,',
    ),
  });
  const reference = await readGtfs(zip);
  assert.deepEqual(
    reference.routes.filter((route) => route.id === '10').map((route) => route.type),
    [700],
  );
});

test('a line dropping riders on demand ("FLEX…") is left out with its own platforms', async () => {
  // None at Sankéo today: a made-up line through a made-up platform.
  const files = gtfsFiles();
  const zip = makeZip({
    ...files,
    'routes.txt': `${files['routes.txt'].trimEnd()}\nFLEX,Sankéo,FLEX,Flex,3,000000,FFFFFF,999\n`,
    'trips.txt': `${files['trips.txt'].trimEnd()}\nFLEX,0_2,FLEX-1,Flex,0,,,0,0\n`,
    'stops.txt': `${files['stops.txt'].trimEnd()}\nFX0,,Flex zone,,42.70,2.90,,,0,,0,\n`,
    'stop_times.txt': `${files['stop_times.txt'].trimEnd()}\nFLEX-1,16:30:00,16:30:00,PEcast1,1,,0,0,0,1\nFLEX-1,16:40:00,16:40:00,FX0,2,,0,0,0,1\n`,
  });
  const reference = await readGtfs(zip);
  assert.ok(!reference.routes.some((route) => route.id === 'FLEX'));
  assert.ok(!reference.stops.some((stop) => stop.id === 'FX0'));
  assert.ok(reference.stops.some((stop) => stop.id === 'PEcast1'));
});

test('destinations: the last stop of the trip, whatever the headsign', async () => {
  const files = {
    'routes.txt': 'route_id,route_short_name,route_type\nR,9,3\n',
    'stops.txt':
      'stop_id,stop_name,stop_lat,stop_lon\nS1,Un,48.00,0.19\nS2,Deux Sèvres,48.01,0.19\n',
    'trips.txt':
      'route_id,service_id,trip_id,trip_headsign\nR,W,t1,DEUX SEVRES\nR,W,t2,Aller\nR,W,t3,\n',
    'calendar.txt':
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'W,1,1,1,1,1,1,1,20261201,20261231\n',
    'stop_times.txt':
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type\n' +
      't1,08:00:00,08:00:00,S1,1,0\nt1,08:05:00,08:05:00,S2,2,0\n' +
      't2,09:00:00,09:00:00,S1,1,\nt2,09:05:00,09:05:00,S2,2,\n' +
      't3,10:00:00,10:00:00,S1,1,2\nt3,10:05:00,10:05:00,S2,2,2\n',
  };
  const zip = makeZip(files);
  const reference = await readGtfs(zip);
  assert.deepEqual(reference.linesByStop, { S1: ['R'], S2: ['R'] });
  const { timetable } = await readGtfs(zip, {
    stopIds: new Set(['S1']),
    from: '20261203',
    to: '20261203',
  });
  assert.deepEqual(
    timetable.rows.map(([tripId]) => [tripId, timetable.trips[tripId][2]]),
    [
      ['t1', 'Deux Sèvres'],
      ['t2', 'Deux Sèvres'],
    ],
  );
  // A line on demand everywhere is no line.
  const onDemand = await readGtfs(
    makeZip({
      ...files,
      'stop_times.txt': files['stop_times.txt'].replace(/,0\n/g, ',2\n').replace(/,\n/g, ',2\n'),
    }),
  );
  assert.deepEqual(onDemand.routes, []);
});

test('a GTFS without its files is refused', async () => {
  await assert.rejects(readGtfs(makeZip({ 'agency.txt': 'agency_id\n1\n' })), {
    kind: 'invalid',
  });
});
