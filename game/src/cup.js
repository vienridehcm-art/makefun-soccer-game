// The Harbour Cup: four teams, two semi-finals and a final. The player always plays as
// Harbour Reds; the other semi-final is played out by a seeded simulation, so the bracket
// is complete without a second match the player cannot play. A cup tie that ends level
// is replayed — a real cup has no drawn semi-final. Pure bracket state: no drawing, no
// browser, nothing here touches the match engine except through world.setFixture.

import { CUP_TEAMS } from './config.js';

/** A fresh cup: Reds meet Cliff Greens, Blues meet Quay Purples, winners meet in the final. */
export function createCup(random) {
  return {
    random,
    semi1: { home: 'reds', away: 'greens', homeScore: null, awayScore: null },
    semi2: { home: 'blues', away: 'purples', homeScore: null, awayScore: null },
    final: { home: 'reds', away: null, homeScore: null, awayScore: null },
    stage: 'semi1', // 'semi1' | 'final' | 'done'
    champion: null,
    out: false,
    inMatch: false,
  };
}

/** A simulated result that always has a winner: no drawn semi-final, no shoot-out. */
function simulatedScore(random) {
  const home = Math.floor(random() * 4);
  let away = Math.floor(random() * 4);
  if (home === away) away += 1;
  return { home, away };
}

function winnerOf(tie) {
  return tie.homeScore > tie.awayScore ? tie.home : tie.away;
}

export function cupTeamName(key) {
  return CUP_TEAMS[key].name;
}

/** The next fixture the player must play, or null when the cup is decided. */
export function nextCupFixture(cup) {
  if (cup.stage === 'semi1') return { home: 'reds', away: 'greens', stage: 'semi-final' };
  if (cup.stage === 'final') return { home: 'reds', away: cup.final.away, stage: 'final' };
  return null;
}

/**
 * Record a played tie and advance the bracket. Returns 'replay' when the tie ended level
 * (it is played again), otherwise 'done'. The other semi-final is simulated the moment
 * the Reds' semi-final is decided; the final is simulated too once the Reds are out, so
 * the bracket always shows a complete cup.
 */
export function recordCupResult(cup, homeScore, awayScore) {
  if (cup.stage === 'semi1') {
    if (homeScore === awayScore) return 'replay';
    cup.semi1.homeScore = homeScore;
    cup.semi1.awayScore = awayScore;
    const semi2 = simulatedScore(cup.random);
    cup.semi2.homeScore = semi2.home;
    cup.semi2.awayScore = semi2.away;
    if (homeScore < awayScore) {
      // The Reds are out: the final is played without them, by simulation.
      cup.final.home = winnerOf(cup.semi1);
      cup.final.away = winnerOf(cup.semi2);
      const finalScore = simulatedScore(cup.random);
      cup.final.homeScore = finalScore.home;
      cup.final.awayScore = finalScore.away;
      cup.champion = winnerOf(cup.final);
      cup.out = true;
      cup.stage = 'done';
      return 'done';
    }
    cup.final.away = winnerOf(cup.semi2);
    cup.stage = 'final';
    return 'done';
  }
  if (cup.stage === 'final') {
    if (homeScore === awayScore) return 'replay';
    cup.final.homeScore = homeScore;
    cup.final.awayScore = awayScore;
    cup.champion = winnerOf(cup.final);
    cup.out = cup.champion !== 'reds';
    cup.stage = 'done';
    return 'done';
  }
  return 'done';
}
