/** Rounds the corners of a line of [x, z] points; its ends stay in place. */
export const smoothLine = (line, passes) => {
  for (let k = 0; k < passes; k++) line = line.map((p, i) => (i === 0 || i === line.length - 1 ? p : [0, 1].map((c) => (line[i - 1][c] + 2 * p[c] + line[i + 1][c]) / 4)));
  return line;
};
