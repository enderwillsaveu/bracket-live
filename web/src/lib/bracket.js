// Helpers over the /api/tournament event shape (see server/bracket.js).

// Every slot in a bracket, whatever its format (Players Era: qf/sf/csf/final/
// third/fifth/seventh; playoff: r1/qf/sf/final).
export function bracketSlots(b) {
  return Object.values(b.slots).flat();
}

export function eventSlots(event) {
  const all = event.brackets.flatMap(bracketSlots);
  if (event.championship) all.push(event.championship);
  return all;
}

export const gameSlots = (event) => eventSlots(event).filter((s) => s.game);

export const byTip = (a, b) => new Date(a.game.date) - new Date(b.game.date);

export const hasTeam = (slot, teamId) => Boolean(teamId) && slot.sides.some((s) => s.team && s.team.id === teamId);

// Final placement for a team (1 = champion), or null if not decided yet.
// In two-bracket events only the title game decides 1st/2nd; the rest of a
// bracket's placements are within that bracket. Playoff placements also carry
// `short` ("T-5") and `line` ("Lost in the quarterfinals") display text.
export function placementOf(event, teamId) {
  if (event.champion && event.champion.id === teamId) return { place: 1, of: 'overall', ...extra(event, teamId) };
  if (event.runnerUp && event.runnerUp.id === teamId) return { place: 2, of: 'overall', ...extra(event, teamId) };
  for (const b of event.brackets) {
    const p = b.placements.find((x) => x.team && x.team.id === teamId);
    if (!p) continue;
    if (event.brackets.length > 1 && p.place <= 1) return null;
    return { place: p.place, of: event.brackets.length > 1 ? b.name : 'overall', short: p.short, line: p.line };
  }
  return null;
}

function extra(event, teamId) {
  if (event.brackets.length !== 1) return {};
  const p = event.brackets[0].placements.find((x) => x.team && x.team.id === teamId);
  return p ? { short: p.short, line: p.line } : {};
}

// "in Vegas" / "in the playoff", for records like "3-0 in Vegas".
export const recordLabel = (event) => event.recordLabel || 'in event';

// Sport-specific words.
export const startWord = (event) => (event.sport === 'football' ? 'Kickoff' : 'Tip-off');

export function findTeam(data, teamId) {
  if (!data || !teamId) return null;
  for (const e of data.events) {
    const t = e.teams.find((x) => x.id === teamId);
    if (t) return t;
  }
  return null;
}

// The team's games in an event, in tip order.
export const teamPath = (event, teamId) => gameSlots(event).filter((s) => hasTeam(s, teamId)).sort(byTip);
