const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../server/config');
const { buildEvent } = require('../server/bracket');
const { pollPlan } = require('../server/tournament');
const { matchNote, kindFromLabel } = require('../server/normalize');
const { bowlOf } = require('../server/bracket');
const fixture = require('./fixtures/games-2026-11-25.json');
const cfp2025 = require('./fixtures/cfp-2025-26.json'); // 2025-26 playoff, complete
const cfp2026 = require('./fixtures/cfp-2026-12-12.json'); // 2026-27 playoff after selection, nothing played

// Snapshot from 2026-11-25: PE8 complete, PE16 after round one.
const games = () => structuredClone(fixture);
const cfg = (key) => config.events.find((e) => e.key === key);
const abbrs = (slot) => slot.sides.map((s) => (s.team ? s.team.abbr : null));
const byAbbrs = (list, a, b) =>
  list.find((g) => {
    const t = g.competitors.map((c) => c.team && c.team.abbr);
    return t.includes(a) && t.includes(b);
  });
const byLabel = (list, venueName, label) =>
  list.find((g) => g.venue.name.startsWith(venueName) && g.label && g.label.includes(label));

function finish(game, winner, loser, ws = 80, ls = 70) {
  game.status = { ...game.status, state: 'post', completed: true, shortDetail: 'Final', detail: 'Final' };
  for (const c of game.competitors) {
    if (!c.team) continue;
    c.winner = c.team.abbr === winner;
    c.score = c.team.abbr === winner ? ws : ls;
  }
  return game;
}

// Fill a TBD game with real teams, in the given (ESPN) order.
function fill(game, list, ...teamAbbrs) {
  const teams = new Map();
  for (const g of list) for (const c of g.competitors) if (c.team) teams.set(c.team.abbr, c.team);
  game.competitors.forEach((c, i) => {
    c.team = teams.get(teamAbbrs[i]);
  });
  return game;
}

test('note parsing', () => {
  const names = config.events.map((e) => e.name);
  assert.deepEqual(matchNote('Players Era 16 - Bracket Final', names), { event: 'Players Era 16', label: 'Bracket Final' });
  assert.deepEqual(matchNote('Players Era 8', names), { event: 'Players Era 8', label: null });
  assert.deepEqual(matchNote('College Football Playoff First Round Game', names), {
    event: 'College Football Playoff',
    label: 'First Round Game',
  });
  assert.equal(matchNote('Players Era 160 - Final', names), null);
  assert.equal(matchNote('Rose Bowl Game', names), null);
  assert.equal(kindFromLabel('First Round Game'), 'r1');
  assert.equal(kindFromLabel('Quarterfinal at the Goodyear Cotton Bowl Classic'), 'qf');
  assert.equal(kindFromLabel('Semifinal at the Chick-fil-A Peach Bowl'), 'sf');
  assert.equal(kindFromLabel('National Championship Presented by AT&T'), 'championship');
  assert.equal(bowlOf('Quarterfinal at the Rose Bowl Presented by Prudential'), 'Rose Bowl');
  assert.equal(bowlOf('Semifinal at the Chick-fil-A Peach Bowl'), 'Peach Bowl');
  assert.equal(kindFromLabel('Seventh Place Game'), 'seventh');
  assert.equal(kindFromLabel('Bracket Final'), 'final');
  assert.equal(kindFromLabel('Championship'), 'championship');
  assert.equal(kindFromLabel(null), 'round');
});

test('Players Era 8: full bracket and placements from real results', () => {
  const ev = buildEvent(cfg('pe8'), games());
  assert.equal(ev.brackets.length, 1);
  assert.equal(ev.championship, null);
  const { slots, placements } = ev.brackets[0];
  assert.deepEqual(slots.sf.map(abbrs), [['HOU', 'FLA'], ['KU', 'WVU']]);
  assert.deepEqual(slots.csf.map(abbrs), [['RUTG', 'ND'], ['UNLV', 'AUB']]);
  assert.equal(slots.final.title, 'Championship');
  assert.equal(ev.champion.abbr, 'HOU');
  assert.equal(ev.runnerUp.abbr, 'KU');
  assert.deepEqual(
    placements.map((p) => p.team.abbr),
    ['HOU', 'KU', 'FLA', 'WVU', 'ND', 'AUB', 'RUTG', 'UNLV'],
  );
  assert.deepEqual(ev.records[ev.champion.id], { w: 3, l: 0 });
});

test('Players Era 16: two brackets split by arena with inferred pairings', () => {
  const ev = buildEvent(cfg('pe16'), games());
  assert.deepEqual(
    ev.brackets.map((b) => b.name),
    ['Michelob ULTRA Bracket', 'T-Mobile Bracket'],
  );
  const [mich, tmo] = ev.brackets;
  assert.deepEqual(mich.slots.sf.map(abbrs), [['TENN', 'ISU'], ['LOU', 'SJU']]);
  assert.deepEqual(mich.slots.csf.map(abbrs), [['MD', 'SDSU'], ['TTU', 'ORE']]);
  assert.deepEqual(tmo.slots.sf.map(abbrs), [['TCU', 'CREI'], ['BAY', 'GONZ']]);
  assert.equal(mich.slots.final.sides[0].label, 'Winner TENN/ISU');
  assert.equal(ev.championship.sides[0].label, 'Michelob ULTRA Bracket winner');
  assert.equal(ev.champion, null);
});

test('finished feeders project teams into TBD slots', () => {
  const list = games();
  finish(byAbbrs(list, 'TENN', 'ISU'), 'ISU', 'TENN');
  const ev = buildEvent(cfg('pe16'), list);
  const { final, third } = ev.brackets[0].slots;
  assert.equal(final.sides[0].team.abbr, 'ISU');
  assert.equal(final.sides[0].projected, true);
  assert.equal(final.sides[0].score, null);
  assert.equal(final.sides[1].team, null);
  assert.equal(final.sides[1].label, 'Winner LOU/SJU');
  assert.equal(third.sides[0].team.abbr, 'TENN');
});

test('real competitors are ordered to match their feeder side', () => {
  const list = games();
  finish(byAbbrs(list, 'TENN', 'ISU'), 'TENN', 'ISU');
  finish(byAbbrs(list, 'LOU', 'SJU'), 'SJU', 'LOU');
  // ESPN lists the SF2 winner first; bracket must still put SF1's winner on top.
  fill(byLabel(list, 'Michelob', 'Bracket Final'), list, 'SJU', 'TENN');
  const { final } = buildEvent(cfg('pe16'), list).brackets[0].slots;
  assert.deepEqual(abbrs(final), ['TENN', 'SJU']);
  assert.ok(final.sides.every((s) => !s.projected));
});

test('championship crowns a champion once both brackets finish', () => {
  const list = games();
  const champ = list.find((g) => g.kind === 'championship');
  fill(champ, list, 'GONZ', 'TENN');
  finish(champ, 'GONZ', 'TENN', 77, 75);
  const ev = buildEvent(cfg('pe16'), list);
  assert.equal(ev.champion.abbr, 'GONZ');
  assert.equal(ev.runnerUp.abbr, 'TENN');
});

test('a game moved to the other arena stays in its own bracket', () => {
  const list = games();
  const g = byAbbrs(list, 'MD', 'SDSU');
  const tmobile = list.find((x) => x.venue.name.startsWith('T-Mobile')).venue;
  g.venue = { ...tmobile };
  const ev = buildEvent(cfg('pe16'), list);
  assert.deepEqual(abbrs(ev.brackets[0].slots.csf[0]), ['MD', 'SDSU']);
  assert.equal(ev.brackets[1].slots.csf.filter((s) => s.game).length, 2);
});

test('poll plan speeds up for live and imminent games', () => {
  const now = Date.parse('2026-11-26T17:50:00Z');
  const list = games();
  assert.equal(pollPlan(list, now).mode, 'soon');
  assert.equal(pollPlan(list, Date.parse('2026-11-25T20:00:00Z')).mode, 'idle');
  byAbbrs(list, 'MD', 'SDSU').status.state = 'in';
  assert.equal(pollPlan(list, now).mode, 'live');
  for (const g of list) g.status.state = 'post';
  assert.equal(pollPlan(list, now).mode, 'done');
});

// ── College Football Playoff ──

const cfp = (list) => buildEvent(cfg('cfp'), list);
const cfpGames = (fx) => structuredClone(fx);

test('CFP 2025-26: full bracket and placements from real results', () => {
  const ev = cfp(cfpGames(cfp2025));
  assert.equal(ev.brackets.length, 1);
  assert.equal(ev.format, 'playoff');
  const { r1, qf, sf, final } = ev.brackets[0].slots;
  assert.deepEqual(r1.map(abbrs), [['OU', 'ALA'], ['ORE', 'JMU'], ['TA&M', 'MIA'], ['MISS', 'TULN']]);
  assert.deepEqual(r1.map((s) => s.short), ['8 v 9', '5 v 12', '7 v 10', '6 v 11']);
  // Bye team on top, first-round winner below, matching the feeder side.
  assert.deepEqual(qf.map(abbrs), [['IU', 'ALA'], ['TTU', 'ORE'], ['OSU', 'MIA'], ['UGA', 'MISS']]);
  assert.deepEqual(qf.map((s) => s.short), ['Rose Bowl', 'Orange Bowl', 'Cotton Bowl', 'Sugar Bowl']);
  assert.deepEqual(qf[0].feeders, [null, { from: 'cfp-r1-1', take: 'W' }]);
  assert.deepEqual(sf.map(abbrs), [['IU', 'ORE'], ['MIA', 'MISS']]);
  assert.deepEqual(sf.map((s) => s.short), ['Peach Bowl', 'Fiesta Bowl']);
  assert.equal(final.title, 'National Championship');
  assert.equal(ev.champion.abbr, 'IU');
  assert.equal(ev.runnerUp.abbr, 'MIA');
  assert.deepEqual(ev.records[ev.champion.id], { w: 3, l: 0 });
  assert.deepEqual(ev.records[ev.runnerUp.id], { w: 3, l: 1 });
  const places = ev.brackets[0].placements;
  assert.equal(places.length, 12);
  assert.deepEqual(
    places.filter((x) => x.place === 3).map((x) => x.team.abbr).sort(),
    ['MISS', 'ORE'],
  );
  assert.equal(places.find((x) => x.team.abbr === 'JMU').short, 'T-9');
});

test('CFP 2026-27 after selection: seeds place every game before kickoff', () => {
  const ev = cfp(cfpGames(cfp2026));
  const { r1, qf, sf, final } = ev.brackets[0].slots;
  assert.equal(ev.teams.length, 12);
  assert.deepEqual(r1.map(abbrs), [['BYU', 'IU'], ['TEX', 'BOIS'], ['MIA', 'TTU'], ['TENN', 'IOWA']]);
  assert.deepEqual(qf.map((s) => s.sides[0].team.abbr), ['UGA', 'WAKE', 'UTAH', 'ND']);
  assert.deepEqual(qf.map((s) => s.sides[0].rank), [1, 4, 2, 3]);
  assert.equal(qf[0].sides[1].team, null);
  assert.equal(qf[0].sides[1].label, 'Winner BYU/IU');
  assert.ok(sf.every((s) => s.game && s.sides.every((x) => !x.team)));
  // Which bowl hosts which side is unknown yet, so the bowl name is held back.
  assert.deepEqual(sf.map((s) => [s.short, s.bowlGuessed]), [['1/4 Semi', true], ['2/3 Semi', true]]);
  assert.equal(final.sides[0].label, 'Winner 1/4 Semi');
  assert.ok(final.game);
  assert.equal(ev.champion, null);
  assert.deepEqual(ev.brackets[0].placements, []);
});

test('CFP: a finished first round projects its winner and eliminates the loser', () => {
  const list = cfpGames(cfp2026);
  finish(byAbbrs(list, 'BYU', 'IU'), 'IU', 'BYU', 31, 24);
  const ev = cfp(list);
  const qf1 = ev.brackets[0].slots.qf[0];
  assert.deepEqual(abbrs(qf1), ['UGA', 'IU']);
  assert.equal(qf1.sides[1].projected, true);
  assert.equal(qf1.sides[1].rank, 9);
  const out = ev.brackets[0].placements.find((x) => x.team.abbr === 'BYU');
  assert.equal(out.place, 9);
});

test('CFP: semifinal pairing follows teams once ESPN fills them in', () => {
  const list = cfpGames(cfp2026);
  // Put the 2 seed's quarterfinal winner into the earlier (Orange Bowl) semi.
  const orange = list.find((g) => g.kind === 'sf' && g.label.includes('Orange'));
  fill(orange, list, 'UTAH', 'TENN');
  const { sf } = cfp(list).brackets[0].slots;
  assert.equal(sf[1].short, 'Orange Bowl');
  assert.equal(sf[0].short, 'Sugar Bowl');
  assert.ok(sf.every((s) => !s.bowlGuessed));
});

test('CFP: config semis hint pairs bowls before teams are known', () => {
  const list = cfpGames(cfp2026);
  const ev = buildEvent({ ...cfg('cfp'), semis: { 'Sugar Bowl': ['Peach Bowl', 'Rose Bowl'] } }, list);
  assert.deepEqual(
    ev.brackets[0].slots.sf.map((s) => s.short),
    ['Sugar Bowl', 'Orange Bowl'],
  );
});
