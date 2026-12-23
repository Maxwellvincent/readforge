/** 10th and 90th percentile of the number right when each question is right with its own chance. */
export function middle80(chances: number[]): [number, number] {
  let dist = [1];
  for (const p of chances) {
    const next = new Array(dist.length + 1).fill(0);
    dist.forEach((d, k) => {
      next[k] += d * (1 - p);
      next[k + 1] += d * p;
    });
    dist = next;
  }
  const at = (q: number) => {
    let sum = 0;
    return Math.max(0, dist.findIndex((d) => (sum += d) >= q));
  };
  return [at(0.1), at(0.9)];
}
