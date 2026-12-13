// Which ESPN games belong to which tournament.
//
// Games are matched by the competition note headline ESPN attaches: the
// headline must start with `name` (e.g. "Players Era 16 - Bracket Final",
// "College Football Playoff Quarterfinal at the Vrbo Fiesta Bowl"); the rest
// is the game's label. `dates` are ESPN scoreboard dates (US Eastern calendar
// days). `sport` picks the ESPN API path (see server/espn.js).
//
// `format` picks the bracket builder (server/bracket.js):
//  - 'players-era': 8-team brackets where every team plays three games.
//    `brackets` is how many run in parallel; with 2, the bracket winners meet
//    in a separate "Championship" game.
//  - 'playoff': the 12-team College Football Playoff (seeds 5-12 play a first
//    round, seeds 1-4 get byes, fixed bracket after that). Optional `semis`
//    names which quarterfinal bowls feed each semifinal bowl, e.g.
//    { 'Orange Bowl': ['Peach Bowl', 'Rose Bowl'] }. Without it, and until
//    ESPN fills in semifinal teams, the earlier semifinal is assumed to take
//    the 1/4 seed side of the bracket.
//
// `location` and `recordLabel` are display text ("3-0 in Vegas").

module.exports = {
  title: 'Bracket Live',
  events: [
    {
      key: 'cfp',
      name: 'College Football Playoff',
      short: 'CFP',
      sport: 'football',
      format: 'playoff',
      location: 'Campus sites & bowls',
      recordLabel: 'in the playoff',
      dates: ['20261218', '20261219', '20261230', '20261231', '20270101', '20270114', '20270115', '20270125'],
    },
    {
      key: 'pe16',
      name: 'Players Era 16',
      short: 'PE16',
      sport: 'basketball',
      format: 'players-era',
      brackets: 2,
      location: 'Las Vegas, NV',
      recordLabel: 'in Vegas',
      dates: ['20261124', '20261125', '20261126', '20261127', '20261128'],
    },
    {
      key: 'pe8',
      name: 'Players Era 8',
      short: 'PE8',
      sport: 'basketball',
      format: 'players-era',
      brackets: 1,
      location: 'Las Vegas, NV',
      recordLabel: 'in Vegas',
      dates: ['20261117', '20261118', '20261119'],
    },
  ],
};
