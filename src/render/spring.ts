// The distant spring of the opening (plan v2 a.1, review H2), painted into the material buffer around
// (0, 0) = the cleft in the rock. Sizes in CSS px times c (art px per CSS px).
import { BS, INK, PAPER, SL, V, WATER, line, mat, poly, rect, type Ctx } from './paint';

export function paintSpring(g: Ctx, c: number, u: number) {
  const lw = Math.max(1, Math.round(u));
  const thin = Math.max(1, Math.round(u * 0.6));
  const P = (pts: number[]) => pts.map((v) => Math.round(v * c));
  // cypresses on the left
  for (const [x, hgt] of [[-33, 17], [-28, 12], [-37, 10]] as const) poly(g, P([x - 2.2, 26, x, 26 - hgt, x + 2.2, 26]), mat(V, 0.72), 0);
  // rock face: a big boulder with the cleft and a smaller one to the right
  poly(g, P([-24, 26, -22, 10, -15, 0, -6, -6, 4, -5, 12, 2, 15, 14, 14, 26]), mat(BS, 0.34), lw);
  poly(g, P([-6, -6, 4, -5, 12, 2, 15, 14, 14, 26, 5, 26, 7, 12, 3, 2]), mat(BS, 0.55), 0);
  poly(g, P([-20, 26, -18, 17, -12, 13, -7, 17, -6, 26]), mat(SL, 0.42), thin);
  // cleft and the water falling from it into a pool
  poly(g, P([-2, -1, 2, -2, 3, 4, 0, 6, -2, 4]), INK, 0);
  for (const dx of [-0.8, 0.6]) {
    g.strokeStyle = WATER;
    g.lineWidth = Math.max(1, Math.round(1.1 * c));
    g.beginPath();
    g.moveTo(Math.round((0.5 + dx) * c), Math.round(5 * c));
    g.bezierCurveTo(Math.round((2 + dx) * c), Math.round(10 * c), Math.round((0 + dx) * c), Math.round(16 * c), Math.round((1.5 + dx) * c), Math.round(22 * c));
    g.stroke();
  }
  g.beginPath();
  g.ellipse(Math.round(2 * c), Math.round(23.5 * c), Math.round(12 * c), Math.max(2, Math.round(2.6 * c)), 0, 0, Math.PI * 2);
  g.fillStyle = WATER;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = thin;
  g.stroke();
  // the old aqueduct, broken: three piers, one arch still standing, a fallen block
  const pier = (x: number, top: number) => {
    rect(g, Math.round(x * c), Math.round(top * c), Math.round(4 * c), Math.round((26 - top) * c), mat(V, 0.3));
    rect(g, Math.round((x + 2.6) * c), Math.round(top * c), Math.round(1.4 * c), Math.round((26 - top) * c), mat(BS, 0.6));
    g.strokeStyle = INK;
    g.lineWidth = thin;
    g.strokeRect(Math.round(x * c), Math.round(top * c), Math.round(4 * c), Math.round((26 - top) * c));
  };
  pier(18, 8);
  pier(28, 8);
  pier(38, 15);
  g.beginPath();
  g.moveTo(Math.round(18 * c), Math.round(8 * c));
  g.lineTo(Math.round(32 * c), Math.round(8 * c));
  g.lineTo(Math.round(32 * c), Math.round(4 * c));
  g.lineTo(Math.round(17 * c), Math.round(4 * c));
  g.closePath();
  g.fillStyle = mat(V, 0.3);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = thin;
  g.stroke();
  g.beginPath();
  g.arc(Math.round(25 * c), Math.round(11 * c), Math.round(3.2 * c), Math.PI, 0);
  g.fillStyle = PAPER;
  g.fill();
  g.stroke();
  rect(g, Math.round(22 * c), Math.round(11 * c), Math.round(6.4 * c), Math.round(15 * c), PAPER);
  line(g, Math.round(21.8 * c), Math.round(11 * c), Math.round(21.8 * c), Math.round(26 * c), thin);
  line(g, Math.round(28.2 * c), Math.round(11 * c), Math.round(28.2 * c), Math.round(26 * c), thin);
  // broken stub of the next arch, rubble at the foot
  poly(g, P([32, 4, 35, 3, 36, 7, 32, 8]), mat(V, 0.3), thin);
  poly(g, P([33, 26, 35, 22, 39, 21, 43, 26]), mat(SL, 0.45), thin);
  // ground line
  rect(g, Math.round(-38 * c), Math.round(26 * c), Math.round(82 * c), lw, INK);
}
