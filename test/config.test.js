import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeConfig,
  readLanguage,
  readInterval,
  parseAddedStops,
  DEFAULT_INTERVAL,
  MAX_ADDED_STOPS,
} from '../src/config.js';

test('stops, interval and language from the raw config', () => {
  const config = normalizeConfig({
    stop_1: ' Castillet ',
    stop_1_line: 'A',
    stop_1_direction: 'Languedoc',
    stop_2: '',
    stop_3: 'Arago (Bompas)',
    // The traffic lines of an older form are ignored: Sankéo has no alerts.
    lines: '1, 2',
    interval: '30',
    language: 'de',
  });
  assert.deepEqual(config, {
    stops: [
      { slot: 1, stop: 'Castillet', line: 'A', direction: 'Languedoc' },
      { slot: 3, stop: 'Arago (Bompas)', line: '', direction: '' },
    ],
    addedStops: [],
    interval: 30,
    language: 'de',
  });
  assert.deepEqual(normalizeConfig(null), {
    stops: [],
    addedStops: [],
    interval: DEFAULT_INTERVAL,
    language: 'auto',
  });
});

test('bounds: the intervals offered, the stored language', () => {
  assert.equal(readInterval(45), DEFAULT_INTERVAL);
  assert.equal(readInterval(300), 300);
  assert.equal(readLanguage({ last_language: 'es' }, 'fr'), 'es');
  assert.equal(readLanguage({ last_language: 'español' }, 'fr'), 'fr');
  assert.equal(readLanguage(undefined, 'en'), 'en');
});

test('the stops added with the buttons follow the three of the form', () => {
  const added = [
    { stop: 'castillet', line: 'A', direction: '' },
    { stop: ' gare-tgv ', line: '4', direction: 'Canohès' },
    { stop: '', line: '1' },
    'Castillet',
  ];
  const config = normalizeConfig({ stop_2: 'Castillet', added_stops: added });
  assert.deepEqual(config.stops, [
    { slot: 2, stop: 'Castillet', line: '', direction: '' },
    { slot: null, added: 1, stop: 'castillet', line: 'A', direction: '' },
    { slot: null, added: 2, stop: 'gare-tgv', line: '4', direction: 'Canohès' },
  ]);
  assert.equal(config.addedStops.length, 2);
  // Stored as JSON text by an older core: read the same.
  assert.deepEqual(parseAddedStops(JSON.stringify(added)), config.addedStops);
  assert.deepEqual(parseAddedStops('not json'), []);
  assert.deepEqual(parseAddedStops(undefined), []);
  const many = Array.from({ length: 20 }, (_, n) => ({ stop: `S${n}` }));
  assert.equal(parseAddedStops(many).length, MAX_ADDED_STOPS);
});
