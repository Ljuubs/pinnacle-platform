// Chart geometry shared by the on-screen report and the PDF. Pure maths:
// given scores (0 to 100) and a size, it returns coordinates and SVG path
// strings. The two renderers only draw what this file works out, so the
// screen and the PDF can never place a score differently.

/** Rounds to 2 decimal places, enough for drawing and stable in tests. */
const r2 = (n: number) => Math.round(n * 100) / 100;

function checkScore(score: number) {
  if (!Number.isFinite(score) || score < 0 || score > 100) throw new RangeError(`Score ${score} is outside 0 to 100.`);
}

export interface Point {
  x: number;
  y: number;
}

/** Where a score sits along a straight bar that starts at x0 and is `width` long. */
export function barPosition(score: number, x0: number, width: number): number {
  checkScore(score);
  return r2(x0 + (score / 100) * width);
}

export interface RadarAxis {
  /** The far end of the axis (score 100). */
  end: Point;
  /** Where the label goes, a little beyond the end. */
  label: Point;
  /** Which way the label text should run from its point. */
  anchor: "start" | "middle" | "end";
}

export interface RadarGeometry {
  centre: Point;
  radius: number;
  axes: RadarAxis[];
  /** The client's shape: one point per axis, in axis order. */
  points: Point[];
  /** The same points as an SVG polygon "points" attribute. */
  polygon: string;
}

/**
 * A radar (spider) chart with one axis per score, the first pointing straight
 * up and the rest going clockwise. A score of 0 sits at the centre and 100 at
 * the end of its axis.
 */
export function radarGeometry(scores: number[], centre: Point, radius: number, labelGap = 14): RadarGeometry {
  if (scores.length < 3) throw new RangeError("A radar chart needs at least 3 axes.");
  scores.forEach(checkScore);
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / scores.length;
  const at = (i: number, distance: number): Point => ({
    x: r2(centre.x + distance * Math.cos(angle(i))),
    y: r2(centre.y + distance * Math.sin(angle(i))),
  });
  const axes = scores.map((_, i) => {
    const dx = Math.cos(angle(i));
    const anchor: RadarAxis["anchor"] = Math.abs(dx) < 0.2 ? "middle" : dx > 0 ? "start" : "end";
    return { end: at(i, radius), label: at(i, radius + labelGap), anchor };
  });
  const points = scores.map((s, i) => at(i, (s / 100) * radius));
  return { centre, radius, axes, points, polygon: points.map((p) => `${p.x},${p.y}`).join(" ") };
}

/**
 * The arc of a ring gauge: from the top, clockwise, for `score` per cent of
 * the circle. Returns an SVG path, or "" for a score of 0. A full circle
 * (100) is drawn as two half arcs, since one SVG arc cannot close on itself.
 */
export function ringArc(score: number, centre: Point, radius: number): string {
  checkScore(score);
  if (score === 0) return "";
  const top = { x: centre.x, y: centre.y - radius };
  if (score === 100) {
    const bottom = { x: centre.x, y: centre.y + radius };
    return `M ${top.x} ${r2(top.y)} A ${radius} ${radius} 0 1 1 ${bottom.x} ${r2(bottom.y)} A ${radius} ${radius} 0 1 1 ${top.x} ${r2(top.y)}`;
  }
  const a = -Math.PI / 2 + (score / 100) * 2 * Math.PI;
  const end = { x: r2(centre.x + radius * Math.cos(a)), y: r2(centre.y + radius * Math.sin(a)) };
  const largeArc = score > 50 ? 1 : 0;
  return `M ${top.x} ${r2(top.y)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

/** A score as shown on the report: one decimal place only when needed, e.g. 37.5% or 50%. */
export function scoreLabel(score: number): string {
  checkScore(score);
  return `${Number.isInteger(score) ? score : score.toFixed(1)}%`;
}
