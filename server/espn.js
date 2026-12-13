// Thin client for ESPN's public (undocumented, keyless) site API.

const ROOT = 'https://site.api.espn.com/apis/site/v2/sports';

// ESPN path and scoreboard group per sport. groups=50 is Division I
// basketball, groups=80 is FBS football.
const SPORTS = {
  basketball: { path: 'basketball/mens-college-basketball', groups: 50 },
  football: { path: 'football/college-football', groups: 80 },
};

function sportOf(sport) {
  const s = SPORTS[sport];
  if (!s) throw new Error(`Unknown sport "${sport}"`);
  return s;
}

async function fetchJson(url, timeoutMs = 8000) {
  const res = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`ESPN responded ${res.status} for ${url}`);
  return res.json();
}

// ESPN rejects multi-day ranges on this endpoint, so callers fetch one day at
// a time.
function fetchScoreboard(sport, date) {
  const s = sportOf(sport);
  return fetchJson(`${ROOT}/${s.path}/scoreboard?dates=${date}&groups=${s.groups}&limit=400`);
}

function fetchSummary(sport, eventId) {
  return fetchJson(`${ROOT}/${sportOf(sport).path}/summary?event=${encodeURIComponent(eventId)}`);
}

module.exports = { fetchScoreboard, fetchSummary, SPORTS };
