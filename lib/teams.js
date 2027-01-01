// Team play, shared by the server and the browser.
// solo: everybody for themselves. teams: everybody answers on their own phone and
// the team gets the average. shared: one phone per team, so every player IS a team.
const MODES = ['solo', 'teams', 'shared'];
const MIN_TEAMS = 2;
const TIME_FACTORS = [1, 2, 3]; // shared: the team needs time to talk
// A team's id is its place in this list. The emoji is for those who can't tell the colours apart.
const TEAMS = [
  { name: 'Rasande Räkor', emoji: '🦐', color: '#C93F23', fg: '#FFFFFF' },
  { name: 'Blåa Bläckfiskar', emoji: '🐙', color: '#2A6FC0', fg: '#FFFFFF' },
  { name: 'Gula Getingar', emoji: '🐝', color: '#EFA81C', fg: '#2B1508' },
  { name: 'Lila Lamor', emoji: '🦙', color: '#7D4AA8', fg: '#FFFFFF' },
  { name: 'Rosa Flamingor', emoji: '🦩', color: '#F4A3BD', fg: '#2B1508' },
  { name: 'Turkosa Tigrar', emoji: '🐯', color: '#6FD0C8', fg: '#2B1508' },
];

// Adds rank to a list sorted by score. The same score gives the same place.
const ranked = (list) => list.map((x) => Object.assign({}, x, { rank: 1 + list.filter((y) => y.score > x.score).length }));

module.exports = { MODES, MIN_TEAMS, TIME_FACTORS, TEAMS, ranked };
