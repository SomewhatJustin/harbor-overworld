// Fit a pairwise logistic ranker to authored patrol preferences. Each row
// contrasts a preferred trip with another available trip in the same world.
// Features: time since visit, nearby player, walk time, and crowding, all 0–1.
const pairs = [
  [
    [1, 0, 0.8, 0],
    [0.1, 0, 0.4, 0],
  ],
  [
    [1, 0, 0.9, 0],
    [0.15, 1, 0.5, 0],
  ],
  [
    [0.85, 0, 0.8, 0],
    [0.25, 0.6, 0.6, 0],
  ],
  [
    [0.9, 0, 0.5, 0],
    [0.9, 0, 0.9, 0],
  ],
  [
    [0.8, 0, 0.5, 0],
    [0.8, 0, 0.8, 0],
  ],
  [
    [0.9, 0.9, 0.9, 0],
    [0.9, 0, 0.5, 0],
  ],
  [
    [0.6, 0.8, 0.8, 0],
    [0.7, 0, 0.5, 0],
  ],
  [
    [0.9, 0.5, 0.8, 0],
    [0.9, 0.5, 0.8, 1],
  ],
  [
    [0.75, 0.85, 0.9, 0],
    [0.85, 1, 0.9, 1],
  ],
  [
    [0.5, 0.8, 0.7, 0],
    [0.5, 0.8, 0.7, 0.6],
  ],
  [
    [0.95, 0, 0.9, 0],
    [0.65, 0.2, 0.4, 0],
  ],
  [
    [0.7, 0.8, 0.65, 0],
    [0.75, 0, 0.5, 0],
  ],
  [
    [0.9, 1, 0.8, 0.3],
    [0.9, 0, 0.5, 0],
  ],
  [
    [0.6, 0.3, 0.4, 0],
    [0.6, 0.3, 0.9, 0],
  ],
  [
    [0.75, 0.4, 0.35, 0.1],
    [0.75, 0.4, 0.9, 0.1],
  ],
  [
    [0.5, 0.2, 0.3, 0],
    [0.5, 0.2, 0.85, 0],
  ],
  [
    [0.8, 0.65, 0.3, 0],
    [0.8, 0.65, 0.85, 0],
  ],
];
const weights = [0, 0, 0, 0];
for (let epoch = 0; epoch < 1000; epoch++) {
  for (const [preferred, other] of pairs) {
    const difference = preferred.map((value, i) => value - other[i]);
    const margin = difference.reduce(
      (sum, value, i) => sum + value * weights[i],
      0,
    );
    const error = 1 / (1 + Math.exp(margin));
    for (let i = 0; i < weights.length; i++)
      weights[i] += 0.05 * (error * difference[i] - 0.015 * weights[i]);
  }
}
console.log(JSON.stringify(weights.map((weight) => Math.round(weight * 100))));
