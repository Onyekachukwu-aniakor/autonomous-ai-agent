// What staff's decisions must show before approval is relaxed.
export const REVIEW = { decisions: 100, unchanged: 0.95 };

export const add = (counts) => Object.values(counts).reduce((sum, count) => sum + count, 0);

export function meetsTarget(decisions) {
  const total = add(decisions);
  return total >= REVIEW.decisions && decisions.unchanged / total >= REVIEW.unchanged;
}
