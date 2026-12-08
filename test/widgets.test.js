// The widget contents pass the validator of the SDK (what the core would
// drop or truncate), in every language.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import {
  buildDeparturesWidget,
  messageContent,
  readCount,
  routeValue,
  BOARD_COUNT,
  WIDGETS,
} from '../src/widgets.js';
import { LANGUAGES } from '../src/i18n.js';
import { NOW, TZ, passage, fixturePassages } from './helpers/fixtures.js';

const CASTILLET = await fixturePassages('Castillet');
const GARE = await fixturePassages('Gare TGV');

/**
 * @description Assert that the core would keep the content whole.
 * @param {object} content - The content.
 * @param {string} label - For the message.
 */
function assertValid(content, label) {
  assert.deepEqual(validateWidgetContent(content), [], label);
}

test('one widget only: the departures (Sankéo publishes no traffic)', () => {
  assert.deepEqual(WIDGETS, { DEPARTURES: 'departures' });
});

test('departures widget: one compact row per route, soonest first, in every language', () => {
  for (const language of LANGUAGES) {
    const content = buildDeparturesWidget({
      title: 'Castillet',
      passages: CASTILLET,
      readAt: NOW,
      count: 6,
      language,
      now: NOW,
      timeZone: TZ,
    });
    assertValid(content, language);
    const [heading, caption, status] = content.components;
    assert.equal(heading.text, 'Castillet');
    assert.match(caption.text, /^Sankéo · .*16:50/);
    assert.equal(status.items.length, 6);
  }
  // Castillet at 16:50: the buses at the platform first ("À l’approche"),
  // the C and the 7, 5 and 6 min late, in orange.
  const castillet = buildDeparturesWidget({
    title: 'Castillet',
    passages: CASTILLET,
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.deepEqual(
    castillet.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['C → Sankéo', 'À l’approche · 14 min', 'warning'],
      ['3 → Canet Sud', 'À l’approche · 24 min', 'success'],
      ['7 → Diderot', 'À l’approche', 'warning'],
      ['1 → Roseraie', '1 min · 41 min', 'success'],
      ['2 → Corneilla-la-Rivière', '2 min · 38 min', 'success'],
      ['A → Languedoc', '4 min · 13 min', 'success'],
    ],
  );
  // Gare TGV: the 6 ending there is an arrival, not a row.
  const gare = buildDeparturesWidget({
    title: 'Gare TGV',
    passages: GARE,
    readAt: NOW,
    count: 4,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.deepEqual(
    gare.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['26 → Chefdebien', 'À l’approche · 23 min', 'success'],
      ['C → Sankéo', '3 min · 20 min', 'success'],
      ['4 → Bompas - Salanque', '3 min · 18 min', 'success'],
      ['B → Cité St-Assiscle', '4 min · 14 min', 'success'],
    ],
  );
});

test('departures widget: a cancelled trip and a late one colour their row', () => {
  const passages = [
    passage({ time: '16:55:08', line: '19', destination: 'Opoul', cancelled: true, trip: 'C1' }),
    passage({ time: '17:03:08', line: '19', destination: 'Opoul', trip: 'C2' }),
    passage({ time: '16:53:08', line: 'B', destination: 'Cité St-Assiscle', delay: 6 }),
    passage({ time: '16:57:08', line: '3', destination: 'Canet Village' }),
  ].sort((a, b) => a.at - b.at);
  const content = buildDeparturesWidget({
    title: 'Castillet',
    passages,
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'troubled');
  assert.deepEqual(
    content.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['3 → Canet Village', '7 min', 'success'],
      ['B → Cité St-Assiscle', '9 min', 'warning'],
      ['19 → Opoul', 'supprimé 16:55 · 13 min', 'warning'],
    ],
  );
});

test('departures widget: the two next trips, the cancellations of the hour, the colour of what is shown', () => {
  const rows = (passages) =>
    buildDeparturesWidget({
      title: 'Castillet',
      passages: passages.sort((a, b) => a.at - b.at),
      readAt: NOW,
      count: 6,
      language: 'fr',
      now: NOW,
      timeZone: TZ,
    }).components[2].items.map((item) => [item.label, item.value, item.color]);
  // A short destination: room for two trips and a cancellation.
  const short = (fields) => passage({ line: '19', destination: 'Opoul', ...fields });
  // A cancellation after the two next trips is shown: it explains the orange.
  assert.deepEqual(
    rows([
      short({ time: '16:57:08' }),
      short({ time: '17:07:08' }),
      short({ time: '17:17:08', cancelled: true }),
    ]),
    [['19 → Opoul', '7 min · 17 min · supprimé 17:17', 'warning']],
  );
  // A cancellation between two trips does not hide the second one.
  assert.deepEqual(
    rows([
      short({ time: '16:57:08' }),
      short({ time: '17:07:08', cancelled: true }),
      short({ time: '17:17:08' }),
    ]),
    [['19 → Opoul', '7 min · supprimé 17:07 · 27 min', 'warning']],
  );
  // Beyond the hour, the same service day: still two trips.
  assert.deepEqual(rows([short({ time: '18:10:08' }), short({ time: '18:19:08' })]), [
    ['19 → Opoul', '18:10 · 18:19', 'success'],
  ]);
  // Too long for one line: the trip after the next goes first, then the
  // latest cancellations; the next trip that runs always stays.
  const far = (fields) => passage({ line: '1', destination: 'Canet Village', ...fields });
  assert.deepEqual(
    rows([
      far({ time: '16:54:08', cancelled: true }),
      far({ time: '16:55:08', cancelled: true }),
      far({ time: '16:58:08' }),
      far({ time: '17:12:08' }),
    ]),
    [['1 → Canet Village', 'supprimé 16:54 · 8 min', 'warning']],
  );
  // A row cut down to its next trip is no longer orange for what it hides.
  const longest = (fields) =>
    passage({
      line: '4',
      destination: 'Corneilla-la-Rivière / St-Estève Cliniques / Villeneuve-de-la-Raho',
      ...fields,
    });
  assert.deepEqual(
    rows([longest({ time: '16:55:08', cancelled: true }), longest({ time: '16:58:08' })]).map(
      ([, value, color]) => [value, color],
    ),
    [['8 min', 'success']],
  );
});

test('departures widget: times beyond an hour, the next days, nothing announced', () => {
  const options = { language: 'en', now: NOW, timeZone: TZ };
  const late = [passage({ time: '16:57:08' }), passage({ time: '17:23:08', realtime: false })];
  assert.equal(routeValue(late, options), '7 min · 33 min');
  // Later today on the clock stays a plain time.
  assert.equal(routeValue([passage({ time: '18:19:08' })], options), '18:19');
  const timetable = (time) => passage({ time, realtime: false });
  assert.equal(routeValue([timetable('23:50')], options), '23:50');
  const tomorrow = buildDeparturesWidget({
    title: 'Castillet',
    passages: [timetable('29:55'), timetable('30:16')],
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(tomorrow, 'tomorrow');
  assert.equal(tomorrow.components[2].items[0].value, 'demain 05:55');
  assert.equal(routeValue([timetable('53:10')], options), 'Thu 05:10');
  const empty = buildDeparturesWidget({
    title: 'Castillet',
    passages: [],
    readAt: NOW,
    count: 6,
    language: 'de',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(empty, 'empty');
  assert.equal(
    empty.components[1].text,
    'Keine Abfahrt angekündigt. Sankéo · aktualisiert um 16:50.',
  );
  assert.equal(empty.ttl_seconds, 300);
});

test('departures widget: several stops in one list, a row per stop then its routes', () => {
  const content = buildDeparturesWidget({
    boards: [
      {
        title: 'Castillet',
        label: 'Castillet',
        passages: CASTILLET.filter((p) => p.lineId === 'A'),
        readAt: NOW,
      },
      {
        title: 'Gare TGV',
        label: 'Gare TGV',
        passages: GARE,
        readAt: NOW - 60000,
      },
      { title: 'Arago (Perpignan)', label: 'Arago (Perpignan)', passages: [], readAt: NOW },
    ],
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'several');
  const [heading, caption, status] = content.components;
  assert.equal(heading.text, 'Castillet · Gare TGV · Arago (Perpignan)');
  assert.equal(caption.text, 'Sankéo');
  assert.equal(status.items[0].icon, 'map-pin');
  assert.equal(status.items[0].value, 'lu à 16:50');
  // Ten rows at most: each stop keeps its row, its routes share the rest.
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value]),
    [
      ['Castillet', 'lu à 16:50'],
      ['A → Languedoc', '4 min · 13 min'],
      ['Gare TGV', 'lu à 16:49'],
      ['26 → Chefdebien', 'À l’approche · 23 min'],
      ['C → Sankéo', '3 min · 20 min'],
      ['Arago (Perpignan)', 'Aucun passage annoncé'],
    ],
  );
  assert.ok(status.items.length <= 10);
});

test('messages and settings', () => {
  assertValid(messageContent('Hello'), 'message');
  assert.equal(readCount(undefined, BOARD_COUNT), BOARD_COUNT.default);
  assert.equal(readCount('99', BOARD_COUNT), BOARD_COUNT.max);
  assert.equal(readCount(0, BOARD_COUNT), BOARD_COUNT.min);
});
