// Quantized pairwise logistic ranker. Refit with scripts/train-lookout.mjs.
const WEIGHTS = [276, 149, -94, -172] as const;

export type PatrolChoice = readonly [
  timeSinceVisit: number,
  nearbyPlayer: number,
  travelTime: number,
  crowding: number,
];

/** Scores a fixed set of reachable patrols, with stable tie-breaking. */
export function choosePatrol(choices: readonly PatrolChoice[]) {
  let best = 0;
  let highScore = -Infinity;
  for (const [index, features] of choices.entries()) {
    const score = WEIGHTS.reduce(
      (sum, weight, feature) => sum + weight * features[feature],
      0,
    );
    if (score > highScore) {
      best = index;
      highScore = score;
    }
  }
  return best;
}
