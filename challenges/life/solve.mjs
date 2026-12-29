// { cells, size, steps }: cells is a list of live [x, y] on a size x size toroidal board.
// Returns the live cells after steps generations, as [x, y] sorted by y and then x.
export function solve({ cells, size, steps }) {
  let alive = new Set(cells.map(([x, y]) => `${x},${y}`));
  for (let s = 0; s < steps; s++) {
    const next = new Set();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if ((dx || dy) && alive.has(`${(x + dx + size) % size},${(y + dy + size) % size}`)) n++;
        if (n === 3 || (n === 2 && alive.has(`${x},${y}`))) next.add(`${x},${y}`);
      }
    }
    alive = next;
  }
  return [...alive].map((k) => k.split(',').map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}
