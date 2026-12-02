/** Python's difflib.SequenceMatcher(None, a, b).ratio() (Ratcliff/Obershelp). */
export function similarity(a, b) {
  const matches = (s1, s2) => {
    if (!s1.length || !s2.length) return 0;
    let best = 0;
    let bi = 0;
    let bj = 0;
    const prev = new Array(s2.length + 1).fill(0);
    for (let i = 1; i <= s1.length; i++) {
      let diag = 0;
      for (let j = 1; j <= s2.length; j++) {
        const tmp = prev[j];
        prev[j] = s1[i - 1] === s2[j - 1] ? diag + 1 : 0;
        if (prev[j] > best) {
          best = prev[j];
          bi = i - best;
          bj = j - best;
        }
        diag = tmp;
      }
    }
    if (!best) return 0;
    return best + matches(s1.slice(0, bi), s2.slice(0, bj)) + matches(s1.slice(bi + best), s2.slice(bj + best));
  };
  const total = a.length + b.length;
  return total ? (2 * matches(a, b)) / total : 1;
}
