function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d')!;
}

/** Diagonal red lines, seamless when tiled. */
export function drawHatch() {
  const g = canvas(28, 28);
  g.strokeStyle = 'rgba(255,75,62,.7)';
  g.lineWidth = 3.5;
  for (const o of [-28, 0, 28]) {
    g.beginPath();
    g.moveTo(o - 4, 32);
    g.lineTo(o + 32, -4);
    g.stroke();
  }
  return g.getImageData(0, 0, 28, 28);
}

/** A left and a right shoe print: black, on a pale rim so they stay visible on a dark map. */
export function drawPrints() {
  const g = canvas(44, 52);
  for (const [x, y] of [[13, 32], [31, 18]]) {
    for (const [grow, color] of [[3.5, '#eef1f4'], [0, '#000']] as const) {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x, y - 5, 5.5 + grow, 8.5 + grow, 0, 0, 7);
      g.fill();
      g.beginPath();
      g.ellipse(x, y + 9, 4 + grow, 4.5 + grow, 0, 0, 7);
      g.fill();
    }
  }
  return g.getImageData(0, 0, 44, 52);
}
