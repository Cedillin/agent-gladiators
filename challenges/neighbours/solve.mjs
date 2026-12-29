// { points, radius }: points is a list of { x, y } with integer coordinates.
// Returns, for each point, how many other points are at distance <= radius.
export function solve({ points, radius }) {
  return points.map((p, i) =>
    points.filter((q, j) => i !== j && Math.sqrt((p.x - q.x) ** 2 + (p.y - q.y) ** 2) <= radius).length
  );
}
