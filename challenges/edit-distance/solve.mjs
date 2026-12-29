// { a, b }: two strings of lowercase letters.
// Returns the Levenshtein distance (insertions, deletions and substitutions).
export function solve({ a, b }) {
  const m = [];
  for (let i = 0; i <= a.length; i++) {
    m.push([]);
    for (let j = 0; j <= b.length; j++) {
      if (i === 0) m[i].push(j);
      else if (j === 0) m[i].push(i);
      else {
        const options = [
          m[i - 1][j] + 1,
          m[i][j - 1] + 1,
          m[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1),
        ];
        m[i].push(options.sort((p, q) => p - q)[0]);
      }
    }
  }
  return m[a.length][b.length];
}
