// grid: NxN matrix of integers 1..9 (cost of entering each cell).
// Returns the minimum cost from the top-left to the bottom-right corner,
// moving in 4 directions. The starting cell is not counted.
export function solve(grid) {
  const n = grid.length;
  const dist = {};
  let open = [{ x: 0, y: 0, d: 0 }];
  dist['0,0'] = 0;
  while (open.length) {
    open.sort((a, b) => a.d - b.d);
    const { x, y, d } = open.shift();
    if (x === n - 1 && y === n - 1) return d;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const nd = d + grid[ny][nx];
      const key = nx + ',' + ny;
      if (dist[key] === undefined || nd < dist[key]) {
        dist[key] = nd;
        open.push({ x: nx, y: ny, d: nd });
      }
    }
  }
  return -1;
}
