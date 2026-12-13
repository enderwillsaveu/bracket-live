// Turns raw ESPN payloads into the compact shapes the bracket builder and the
// web client use.

// Splits a note headline into the configured event name it starts with and
// the rest, which is the game's label: "Players Era 16 - Bracket Final" or
// "College Football Playoff First Round Game". The longest matching name wins.
function matchNote(headline, names) {
  if (!headline) return null;
  let event = null;
  for (const name of names) {
    if (headline !== name && !headline.startsWith(`${name} `)) continue;
    if (!event || name.length > event.length) event = name;
  }
  if (!event) return null;
  const label = headline.slice(event.length).replace(/^\s*-\s*/, '').trim() || null;
  return { event, label };
}

function kindFromLabel(label) {
  if (!label) return 'round';
  const l = label.toLowerCase();
  if (l.includes('third')) return 'third';
  if (l.includes('fifth')) return 'fifth';
  if (l.includes('seventh')) return 'seventh';
  if (l.includes('bracket final')) return 'final';
  if (l.includes('first round')) return 'r1';
  if (l.includes('quarterfinal')) return 'qf';
  if (l.includes('semifinal')) return 'sf';
  if (l.includes('championship')) return 'championship';
  return 'round';
}

function hex(c) {
  return c && /^[0-9a-f]{6}$/i.test(c) ? `#${c.toLowerCase()}` : null;
}

function logoFrom(logos, rel) {
  const hit = (logos || []).find((l) => (l.rel || []).includes(rel));
  return hit ? hit.href : null;
}

function normalizeTeam(t) {
  if (!t || !t.id || t.id === '-1' || t.abbreviation === 'TBD') return null;
  return {
    id: String(t.id),
    abbr: t.abbreviation,
    name: t.displayName,
    short: t.shortDisplayName || t.location,
    location: t.location,
    mascot: t.name,
    color: hex(t.color) || '#555555',
    alt: hex(t.alternateColor) || '#dddddd',
    logo: t.logo || logoFrom(t.logos, 'default'),
    logoDark: t.logoDark || logoFrom(t.logos, 'dark'),
  };
}

function normalizeCompetitor(c, state) {
  const team = normalizeTeam(c.team);
  const rank = c.curatedRank && c.curatedRank.current;
  const total = (c.records || []).find((r) => r.type === 'total');
  return {
    team,
    homeAway: c.homeAway || null,
    score: team && state !== 'pre' && c.score != null ? Number(c.score) : null,
    winner: Boolean(c.winner),
    rank: rank && rank <= 25 ? rank : null,
    record: total ? total.summary : null,
    linescores: (c.linescores || []).map((l) => Number(l.displayValue ?? l.value)),
  };
}

function normalizeStatus(s) {
  const type = (s && s.type) || {};
  return {
    state: type.state || 'pre', // pre | in | post
    name: type.name || null,
    completed: Boolean(type.completed),
    detail: type.detail || '',
    shortDetail: type.shortDetail || '',
    clock: s && s.displayClock,
    period: s && s.period,
  };
}

function cityOf(venue) {
  const a = venue && venue.address;
  if (!a || !a.city) return null;
  return a.state ? `${a.city}, ${a.state}` : a.city;
}

// Returns a normalized game, or null unless the ESPN event's note headline
// starts with one of `names` (the configured event names).
function normalizeGame(e, names) {
  const comp = e.competitions && e.competitions[0];
  if (!comp) return null;
  const headline = (comp.notes || []).map((n) => n.headline).find(Boolean);
  const note = matchNote(headline, names);
  if (!note) return null;
  const { event, label } = note;
  const status = normalizeStatus(comp.status || e.status);
  const odds = comp.odds && comp.odds[0];
  const broadcast = (comp.broadcasts || []).flatMap((b) => b.names || []);
  return {
    id: String(e.id),
    date: e.date,
    event,
    label,
    kind: kindFromLabel(label),
    venue: comp.venue ? { id: String(comp.venue.id), name: comp.venue.fullName, city: cityOf(comp.venue) } : null,
    status,
    broadcast: broadcast.length ? broadcast.join(' · ') : null,
    odds: odds ? { details: odds.details || null, overUnder: odds.overUnder ?? null } : null,
    competitors: (comp.competitors || []).map((c) => normalizeCompetitor(c, status.state)),
  };
}

const BASKETBALL_STATS = {
  'fieldGoalsMade-fieldGoalsAttempted': 'fg',
  fieldGoalPct: 'fgPct',
  'threePointFieldGoalsMade-threePointFieldGoalsAttempted': 'three',
  threePointFieldGoalPct: 'threePct',
  'freeThrowsMade-freeThrowsAttempted': 'ft',
  freeThrowPct: 'ftPct',
  totalRebounds: 'reb',
  offensiveRebounds: 'oreb',
  assists: 'ast',
  steals: 'stl',
  blocks: 'blk',
  totalTurnovers: 'to',
  pointsInPaint: 'paint',
  fastBreakPoints: 'fastBreak',
  turnoverPoints: 'ptsOffTo',
  largestLead: 'largestLead',
};

const FOOTBALL_STATS = {
  totalYards: 'totalYards',
  netPassingYards: 'passYds',
  completionAttempts: 'compAtt',
  rushingYards: 'rushYds',
  rushingAttempts: 'rushAtt',
  firstDowns: 'firstDowns',
  thirdDownEff: 'thirdDown',
  fourthDownEff: 'fourthDown',
  turnovers: 'to',
  totalPenaltiesYards: 'pen',
  possessionTime: 'top',
};

// Numbers the client can compare, derived from football's "made-tries",
// "count-yards" and "mm:ss" strings.
function footballDerived(stats) {
  const out = {};
  const pair = (v) => (v || '').split('-').map(Number);
  const [made, tries] = pair(stats.thirdDown);
  if (tries > 0) out.thirdDownPct = String(Math.round((made / tries) * 100));
  const [, yards] = pair(stats.pen);
  if (Number.isFinite(yards)) out.penYds = String(yards);
  const [m, sec] = (stats.top || '').split(':').map(Number);
  if (Number.isFinite(m) && Number.isFinite(sec)) out.topSec = String(m * 60 + sec);
  return out;
}

// Leader categories per sport. Football shows the yardage as the value and
// ESPN's full line ("16/27, 186 YDS, 1 TD") as the detail.
const LEADERS = {
  basketball: [
    { name: 'points', unit: 'PTS' },
    { name: 'rebounds', unit: 'REB' },
    { name: 'assists', unit: 'AST' },
  ],
  football: [
    { name: 'passingYards', unit: 'PASS YDS', detail: true },
    { name: 'rushingYards', unit: 'RUSH YDS', detail: true },
    { name: 'receivingYards', unit: 'REC YDS', detail: true },
  ],
};

function normalizeSummary(d, sport = 'basketball') {
  const football = sport === 'football';
  const header = (d.header && d.header.competitions && d.header.competitions[0]) || {};
  const status = normalizeStatus(header.status);
  const info = d.gameInfo || {};

  const statKeys = football ? FOOTBALL_STATS : BASKETBALL_STATS;
  const statsByTeam = new Map();
  for (const t of (d.boxscore && d.boxscore.teams) || []) {
    const stats = {};
    for (const s of t.statistics || []) {
      const key = statKeys[s.name];
      if (key) stats[key] = s.displayValue;
    }
    statsByTeam.set(String(t.team.id), football ? { ...stats, ...footballDerived(stats) } : stats);
  }

  const leadersByTeam = new Map();
  for (const l of d.leaders || []) {
    const list = [];
    for (const cat of LEADERS[sport] || LEADERS.basketball) {
      const group = (l.leaders || []).find((x) => x.name === cat.name);
      const top = group && group.leaders && group.leaders[0];
      if (!top || !top.athlete) continue;
      list.push({
        category: cat.name,
        unit: cat.unit,
        value: cat.detail && top.value != null ? String(top.value) : top.displayValue,
        detail: cat.detail ? top.displayValue : null,
        name: top.athlete.displayName,
        short: top.athlete.shortName,
        jersey: top.athlete.jersey || null,
        position: top.athlete.position ? top.athlete.position.abbreviation : null,
        headshot: top.athlete.headshot ? top.athlete.headshot.href : null,
      });
    }
    leadersByTeam.set(String(l.team.id), list);
  }

  const teams = (header.competitors || []).map((c) => {
    const base = normalizeCompetitor(c, status.state);
    const id = base.team && base.team.id;
    return { ...base, stats: statsByTeam.get(id) || null, leaders: leadersByTeam.get(id) || [] };
  });

  // Win probability, downsampled, tagged with each play's period so the
  // client can mark halftime. Football nests its plays inside drives.
  const plays = [
    ...(d.plays || []),
    ...((d.drives && d.drives.previous) || []).flatMap((dr) => dr.plays || []),
    ...((d.drives && d.drives.current && d.drives.current.plays) || []),
  ];
  const periodOf = new Map(plays.map((p) => [String(p.id), p.period && p.period.number]));
  const wp = d.winprobability || [];
  const step = Math.max(1, Math.ceil(wp.length / 240));
  const winProb = [];
  for (let i = 0; i < wp.length; i += step) {
    winProb.push({ home: wp[i].homeWinPercentage, period: periodOf.get(String(wp[i].playId)) || null });
  }
  if (wp.length && (wp.length - 1) % step !== 0) {
    const last = wp[wp.length - 1];
    winProb.push({ home: last.homeWinPercentage, period: periodOf.get(String(last.playId)) || null });
  }

  const odds = (d.pickcenter && d.pickcenter[0]) || null;
  return {
    id: String(header.id || (d.header && d.header.id)),
    date: header.date,
    status,
    venue: info.venue ? info.venue.fullName : null,
    city: cityOf(info.venue),
    attendance: info.attendance || null,
    broadcast: (header.broadcasts || []).map((b) => b.media && b.media.shortName).filter(Boolean).join(' · ') || null,
    odds: odds ? { details: odds.details || null, overUnder: odds.overUnder ?? null } : null,
    teams,
    winProb,
  };
}

module.exports = { matchNote, kindFromLabel, normalizeGame, normalizeSummary };
