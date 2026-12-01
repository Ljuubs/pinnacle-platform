// The report as an A4 PDF, built on the server with @react-pdf/renderer, as a
// replica of Mike's Evolve report of 18 Nov 2026 ("Pinnacle Report - Mike
// Ljubsa 19-11-2026"), which replaced the designer's v5.5 mock-up as the
// reference. Every size, weight, colour and position below was measured from
// that PDF, in points (A4 is 595.28 x 841.89). "top" always means the top of
// the letters, as it was measured there. Chart maths comes from charts.ts.

import "server-only";

import path from "node:path";

import { Circle, Document, Font, Image as PdfImage, Line, Page, Path, Polygon, Rect, renderToBuffer, Svg, Text, View } from "@react-pdf/renderer";

import { radarGeometry, ringArc, scoreLabel } from "./charts.ts";
import { APPENDIX, layoutAppendix, rowHeight, type PlacedTable } from "./appendix.ts";
import { fontMetrics, itemsFrom, wrap, type ColumnItem } from "./columns.ts";
import type { DesignedDomain, DesignedReport, DesignedSection } from "./designed.ts";

// ---- Files -----------------------------------------------------------------
// Read from disk; next.config.ts makes sure they ship with the PDF route.
const font = (file: string) => path.join(process.cwd(), "src/lib/report/assets", file);
const brand = (file: string) => path.join(process.cwd(), "public/brand", file);
const photo = (file: string) => path.join(process.cwd(), "public/report", file);

const GEIST = font("Geist-Regular.ttf");
const GEIST_BOLD = font("Geist-Bold.ttf");
const GEIST_MEDIUM = font("Geist-Medium.ttf");
Font.register({ family: "Nohemi", src: font("Nohemi-Regular.ttf"), fontWeight: 400 });
Font.register({
  family: "Geist",
  fonts: [
    { src: GEIST, fontWeight: 400 },
    { src: GEIST_MEDIUM, fontWeight: 500 },
    { src: GEIST_BOLD, fontWeight: 700 },
  ],
});
// The report breaks lines between words only.
Font.registerHyphenationCallback((word) => [word]);

const LOGO = { black: brand("pinnacle-logo-black.png"), white: brand("pinnacle-logo-white.png") };
// The supplied symbol, cut where the page edge cuts it on the back cover (it bleeds off the page there).
const SYMBOL_BACK_COVER = brand("pinnacle-symbol-black-back-cover.png");
// Page backgrounds taken from Mike's report of 18 Nov 2026 with its text and
// logos removed (the supplied logo files are drawn on top instead).
const PHOTO = {
  cover: photo("cover.jpg"),
  // The dandelion behind the introduction and "How to Read This Report".
  dandelion: photo("how-to-read.jpg"),
  attachment: photo("attachment.jpg"),
  // The second and later Psychological Health pages (with their own strip colour).
  psychologicalHealth: photo("psychological-health.jpg"),
  summary: photo("summary.jpg"),
};

// ---- Measurements from the report ------------------------------------------
const W = 595.28;
const H = 841.89;
/** The text column: every page's text starts at 69.73 and ends by 525.27. */
const LEFT = 69.73;
const RIGHT = 525.27;
const CONTENT = RIGHT - LEFT;
/** Two-column text (section openings): columns start at LEFT and COLUMN_2. */
const COLUMN_2 = 304.47;
const COLUMN = RIGHT - COLUMN_2;
/** Content stops here; the page number sits below. */
const BOTTOM = 36;

const C = {
  black: "#000000",
  white: "#ffffff",
  gray: "#616b84",
  light: "#eef5fd",
  violet: "#4f19ff",
  spoke: "#b0b6c2",
  trackOuter: "#848b9f",
  trackInner: "#717b91",
  divider: "#6c758c",
  ringTrack: "#81899d",
};

// How far the top of the letters (as measured in the report) sits below the
// top of a text box, as a share of the font size, for one-line text. Nohemi's
// sits slightly above. Calibrated by measuring the rendered PDF.
const CAP = { Geist: 0.3, Nohemi: -0.07 };

/**
 * Body text: Geist 8.37 pt, set without kerning, as the report is. Running
 * text sits on 11.6 pt lines; the score narratives on 12.55 pt lines.
 */
const TEXT = { size: 8.37, line: 11.6, narrative: 12.55, };
/** Where the top of the letters sits below the top of a text box with `line` pt lines (calibrated like CAP). */
const offset = (line: number) => TEXT.size * CAP.Geist + (line - (TEXT.size * 11) / 8) / 2;
const READ_OFFSET = offset(TEXT.line);
// Measured: the narratives sit 0.5 pt lower than the formula gives.
const NARRATIVE_OFFSET = offset(TEXT.narrative) - 0.5;
/** Spacing of running text: between paragraphs, around and within bullet lists. */
const FLOW = { gap: 9.3, beforeList: 9.8, afterList: 10.3, itemGap: 1.42, indent: 8.36 };

type TextStyle = Record<string, string | number>;

/**
 * Mike's report of 18 Nov 2026 sets its text without kerning (the small
 * spacing adjustments between letter pairs), so its lines run slightly
 * wider; matching it keeps every line break where the original has it.
 */
const NO_KERNING = { fontFeatureSettings: { kern: false } } as unknown as TextStyle;

// ---- Text --------------------------------------------------------------------

interface AtProps {
  left: number;
  top: number;
  size: number;
  family?: "Geist" | "Nohemi";
  bold?: boolean;
  /** Geist Medium (500), used by the appendix table and the cover. */
  medium?: boolean;
  /** Set without kerning, as Mike's report of 18 Nov 2026 is. */
  unkerned?: boolean;
  /** Extra space between letters, in points. */
  spacing?: number;
  color: string;
  width?: number;
  align?: "left" | "center" | "right";
  children: React.ReactNode;
}

/** One line of text placed so the top of its letters lands at `top` (relative to its parent box). */
function At({ left, top, size, family = "Geist", bold = false, medium = false, unkerned = true, spacing, color, width, align = "left", children }: AtProps) {
  return (
    <Text
      style={{
        position: "absolute",
        left,
        top: top - size * CAP[family],
        width,
        fontFamily: family,
        fontWeight: bold ? 700 : medium ? 500 : 400,
        fontSize: size,
        lineHeight: 1,
        color,
        textAlign: align,
        ...(unkerned ? NO_KERNING : {}),
        ...(spacing ? { letterSpacing: spacing } : {}),
      }}
    >
      {children}
    </Text>
  );
}

/** One line of text centred on x. */
function Centred({ x, width = 200, ...rest }: Omit<AtProps, "left" | "width" | "align"> & { x: number; width?: number }) {
  return <At {...rest} left={x - width / 2} width={width} align="center" />;
}

/**
 * Body text is broken into lines here rather than by the PDF library, which
 * measures with kerning even when it draws without it. The report was made
 * by a web browser, whose text measures very slightly differently from the
 * font's own widths, so each kind of text wraps at the width that, measured
 * with the font, reproduces the report's line breaks (fitted against every
 * line of Mike's report of 18 Nov 2026). Like a browser, a line may also
 * break after a hyphen or dash. A line that comes out wider than its box is
 * drawn very slightly tighter, as the report does.
 */
const bodyMetrics = fontMetrics(GEIST, GEIST_MEDIUM, TEXT.size, { kerning: false });
const SLACK = 20;
const WRAP = {
  /** Running text across the page (introduction, How to Read, summary, section introductions). */
  running: 460,
  narrative: 455.35,
  /** The Psychological Health narratives, set in Geist Medium. */
  narrativeMedium: 456.4,
  /** The left and right columns of a section's opening page. */
  columnLeft: 223.5,
  columnRight: 225.2,
  pole: 184.5,
};

/** Body text, Geist 8.37 pt, on `line` pt lines, in a box `width` wide, wrapped at `wrapAt`. */
function Body({
  children,
  color,
  width,
  wrapAt = width,
  line = TEXT.line,
  medium = false,
  right = false,
  style,
}: {
  children?: string;
  color: string;
  width: number;
  wrapAt?: number;
  line?: number;
  medium?: boolean;
  /** Right-aligned (the high end of an Inner Leadership trait). */
  right?: boolean;
  style?: TextStyle;
}) {
  // The box is a little wider than the text so the PDF library, measuring
  // with kerning, never breaks a line again; it reaches into the margin only.
  const box = { width: width + SLACK, ...(right ? { marginLeft: -SLACK, textAlign: "right" as const } : { marginRight: -SLACK }) };
  const lines = wrap(children ?? "", wrapAt, bodyMetrics, medium, { breakAfterDashes: true });
  return (
    <Text
      style={{
        fontFamily: "Geist",
        fontWeight: medium ? 500 : 400,
        fontSize: TEXT.size,
        lineHeight: line / TEXT.size,
        color,
        ...NO_KERNING,
        ...style,
        ...box,
      }}
    >
      {lines.map((l, i) => {
        const over = bodyMetrics.width(l, medium) - width;
        const text = i < lines.length - 1 ? `${l}\n` : l;
        return over > 0 ? (
          <Text key={i} style={{ letterSpacing: -over / Math.max(l.length - 1, 1) }}>
            {text}
          </Text>
        ) : (
          text
        );
      })}
    </Text>
  );
}

/** Running text: paragraphs and bullet lists, spaced as the report spaces them. */
function Flow({
  items,
  color,
  width = CONTENT,
  wrapAt = WRAP.running,
  gap = FLOW.gap,
}: {
  items: ColumnItem[];
  color: string;
  width?: number;
  wrapAt?: number;
  gap?: number;
}) {
  return (
    <View>
      {items.map((it, i) => {
        const next = items[i + 1];
        if (it.kind === "bullet") {
          const after = !next ? 0 : next.kind === "bullet" ? FLOW.itemGap : FLOW.afterList;
          return (
            <View key={i} style={{ flexDirection: "row", marginBottom: after }}>
              {/* The dot is centred 0.7 pt right of the text edge, so its box starts 2 pt to the left. */}
              <Svg style={{ marginLeft: -2, width: FLOW.indent + 2, height: TEXT.line }} viewBox={`0 0 ${FLOW.indent + 2} ${TEXT.line}`}>
                <Circle cx={2.695} cy={READ_OFFSET + 2.88} r={1.625} fill={color} />
              </Svg>
              <Body color={color} width={width - FLOW.indent} wrapAt={wrapAt - FLOW.indent}>
                {it.text}
              </Body>
            </View>
          );
        }
        const after = !next ? 0 : next.kind === "bullet" ? FLOW.beforeList : gap;
        return (
          <Body key={i} color={color} width={width} wrapAt={wrapAt} style={{ marginBottom: after }}>
            {it.text}
          </Body>
        );
      })}
    </View>
  );
}

// ---- Page furniture ------------------------------------------------------------

/** The coloured strip down the left edge of a section's pages. */
const Strip = ({ color }: { color: string }) => (
  <View fixed style={{ position: "absolute", left: 0, top: 0, width: 16.51, height: H, backgroundColor: color }} />
);

/** The Pinnacle logo running up the left side of each section page. */
function Sidebar({ white = false }: { white?: boolean }) {
  // It fills x 30.64 to 43.22 and y 76.71 to 146.83, reading upwards.
  const w = 70.12;
  const h = 12.58;
  const cx = 36.93;
  const cy = 111.77;
  return (
    <PdfImage
      fixed
      src={white ? LOGO.white : LOGO.black}
      style={{ position: "absolute", left: cx - w / 2, top: cy - h / 2, width: w, height: h, transform: "rotate(-90deg)" }}
    />
  );
}

const PagePhoto = ({ src }: { src: string }) => (
  <PdfImage fixed src={src} style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} />
);

/** The page number, centred at the foot of every page except the covers (Geist 8.37 pt, letters' top at 823.8). */
const PageNumber = ({ color }: { color: string }) => (
  <View fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }}>
    <Text
      style={{ position: "absolute", left: 0, width: W, textAlign: "center", top: 823.8 - TEXT.size * CAP.Geist, fontFamily: "Geist", fontSize: TEXT.size, lineHeight: 1, color }}
      render={({ pageNumber }) => `${pageNumber}`}
    />
  </View>
);

/** The page title, Nohemi 29.75 pt, on every page of a part. */
const Title = ({ children, color }: { children: string; color: string }) => (
  <View fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: 110 }}>
    <At left={LEFT} top={68.8} size={29.75} family="Nohemi" color={color}>
      {children}
    </At>
  </View>
);

type Tone = "gray" | "black" | "white";
const BG: Record<Tone, string> = { gray: C.gray, black: C.black, white: C.white };
const FG: Record<Tone, string> = { gray: C.white, black: C.white, white: C.black };

/**
 * A page of the report: background, strip, side logo, title and page number.
 * `top` is where the first content box starts; content runs on to further
 * pages, which repeat everything marked `fixed`.
 */
function ReportPage({
  tone,
  title,
  strip,
  sidebar = true,
  background,
  top = 0,
  children,
}: {
  tone: Tone;
  title: string;
  strip?: string;
  sidebar?: boolean;
  background?: string;
  top?: number;
  children: React.ReactNode;
}) {
  return (
    <Page size="A4" style={{ backgroundColor: BG[tone], fontFamily: "Geist", paddingTop: top, paddingBottom: BOTTOM, paddingLeft: LEFT, paddingRight: W - RIGHT }}>
      {background && <PagePhoto src={background} />}
      {strip && <Strip color={strip} />}
      {sidebar && <Sidebar white={tone === "black"} />}
      <Title color={FG[tone]}>{title}</Title>
      {children}
      <PageNumber color={FG[tone]} />
    </Page>
  );
}

// ---- Legends -------------------------------------------------------------------
// "pre-program" with the marker its section's charts use.

type Marker = "dot" | "ring" | "bar" | "pill";

/** The violet ring used as the Psychological Health and appendix marker. */
const Ring = ({ cx, cy, outer, inner }: { cx: number; cy: number; outer: number; inner: number }) => (
  <Circle cx={cx} cy={cy} r={(outer + inner) / 2} fill={C.white} stroke={C.violet} strokeWidth={outer - inner} />
);

/** The legend with the top of its text at page y `top` (fixed: on every page it is drawn on). */
function Legend({ marker, top, color, x = LEFT, fixed = false, laterPagesOnly = false }: { marker: Marker; top: number; color: string; x?: number; fixed?: boolean; laterPagesOnly?: boolean }) {
  const textX = { dot: 92.97, ring: 92.97, bar: 79.02, pill: 376.06 }[marker];
  const content = (
    <>
      <Svg style={{ position: "absolute", left: 0, top: 0, width: W, height: 30 }} viewBox={`0 ${top - 10} ${W} 30`}>
        {marker === "dot" && <Circle cx={x + 6.97} cy={top + 3.09} r={6.97} fill={C.violet} />}
        {marker === "ring" && <Ring cx={x + 8.365} cy={top + 2.23} outer={8.365} inner={4.645} />}
        {marker === "bar" && <Rect x={x} y={top - 3.84} width={4.65} height={13.95} fill={C.violet} />}
        {marker === "pill" && <Rect x={x} y={top + 2.67} width={13.94} height={4.65} rx={2.325} ry={2.325} fill={C.violet} />}
      </Svg>
      <At left={textX} top={10} size={TEXT.size} spacing={0.052} color={color}>
        pre-program
      </At>
    </>
  );
  // A small box around the legend, so it never pushes content onto another page.
  const box = { position: "absolute" as const, left: 0, top: top - 10, width: W, height: 30 };
  if (laterPagesOnly) return <View fixed style={box} render={({ subPageNumber }) => (subPageNumber > 1 ? content : null)} />;
  return (
    <View fixed={fixed} style={box}>
      {content}
    </View>
  );
}

// ---- Score bars ------------------------------------------------------------------
// A track the full text width, split into quarters, with the score's marker
// and its label above. Measured relative to the top of the domain's name.

type BarStyle = "outer" | "inner" | "psych";
const BAR: Record<
  BarStyle,
  { label: number; track: number; height: number; color: string; divider: string; dividerTop: number; dividerHeight: number; ends: number; shift: number; labelColor: string }
> = {
  outer: { label: 17.6, track: 28.39, height: 7.44, color: C.trackOuter, divider: C.divider, dividerTop: 0, dividerHeight: 7.44, ends: 30.3, shift: 0, labelColor: C.white },
  inner: { label: 23.6, track: 35.35, height: 7.44, color: C.trackInner, divider: C.divider, dividerTop: 0, dividerHeight: 7.44, ends: 37.3, shift: 0, labelColor: C.white },
  // The Psychological Health markers sit 2.33 pt right of the others (as measured).
  psych: { label: 18.5, track: 33.01, height: 7.43, color: C.gray, divider: C.gray, dividerTop: -1.86, dividerHeight: 9.29, ends: 34.9, shift: 2.33, labelColor: C.black },
};
const DIVIDERS = [183.61, 297.5, 411.39];
/** Where a score sits along the track. */
const scoreX = (score: number) => LEFT + (score / 100) * CONTENT;

/** A score bar, for a block whose name's letters start at the top of the parent box. */
function Bar({ score, style }: { score: number; style: BarStyle }) {
  const b = BAR[style];
  const y = b.track;
  const mid = y + b.height / 2;
  const x = scoreX(score) + b.shift;
  const bottom = y + 15;
  return (
    <>
      <Svg style={{ position: "absolute", left: -LEFT, top: 0, width: W, height: bottom }} viewBox={`0 0 ${W} ${bottom}`}>
        <Rect x={LEFT} y={y} width={CONTENT} height={b.height} rx={b.height / 2} ry={b.height / 2} fill={b.color} />
        {DIVIDERS.map((dx) => (
          <Rect key={dx} x={dx} y={y + b.dividerTop} width={0.93} height={b.dividerHeight} fill={b.divider} />
        ))}
        {style === "outer" && <Circle cx={x} cy={mid} r={6.97} fill={C.violet} />}
        {style === "inner" && <Rect x={x - 2.325} y={mid - 6.975} width={4.65} height={13.95} fill={C.violet} />}
        {style === "psych" && <Ring cx={x} cy={mid} outer={9.295} inner={5.575} />}
      </Svg>
      <At left={0} top={b.ends} size={6.51} color={C.white}>
        0%
      </At>
      <At left={CONTENT - 60} width={60} align="right" top={b.ends} size={6.51} color={C.white}>
        100%
      </At>
      <Centred x={scoreX(score) + 0.7 - LEFT} width={50} top={b.label} size={7.44} bold color={b.labelColor}>
        {scoreLabel(score)}
      </Centred>
    </>
  );
}

/**
 * A domain on the Outer Leadership or Psychological Health pages: name, bar,
 * narrative. `next` is the gap from the narrative's last line to the next name.
 */
function DomainBlock({ d, style, color }: { d: DesignedDomain; style: "outer" | "psych"; color: string }) {
  const text = style === "outer" ? 44.3 : 62.9;
  return (
    <View wrap={false} style={{ marginBottom: 34.2 - TEXT.narrative + NARRATIVE_OFFSET }}>
      <View style={{ position: "relative", height: text - NARRATIVE_OFFSET }}>
        <At left={0} top={0} size={12.09} family="Nohemi" color={color}>
          {d.name}
        </At>
        <Bar score={d.displayScore} style={style} />
      </View>
      <Body color={color} width={CONTENT} wrapAt={style === "psych" ? WRAP.narrativeMedium : WRAP.narrative} line={TEXT.narrative} medium={style === "psych"}>
        {d.narrative}
      </Body>
    </View>
  );
}

/** The width of an Inner Leadership trait's two end descriptions. */
const POLE = WRAP.pole;

/** An Inner Leadership trait: centred name, bar, its two ends, narrative. */
function TraitBlock({ d }: { d: DesignedDomain }) {
  return (
    <View wrap={false} style={{ marginBottom: 29.6 - TEXT.narrative + NARRATIVE_OFFSET }}>
      <View style={{ position: "relative", height: 56.4 - READ_OFFSET }}>
        <Centred x={297.73 - LEFT} width={CONTENT} top={0} size={12.09} family="Nohemi" color={C.white}>
          {d.name}
        </Centred>
        <Bar score={d.displayScore} style="inner" />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 30.6 - TEXT.line + READ_OFFSET - NARRATIVE_OFFSET }}>
        <Body color={C.white} width={POLE}>
          {d.low}
        </Body>
        <Body color={C.white} width={POLE} right style={{ marginRight: RIGHT - 524.81 }}>
          {d.high}
        </Body>
      </View>
      <Body color={C.white} width={CONTENT} wrapAt={WRAP.narrative} line={TEXT.narrative}>
        {d.narrative}
      </Body>
    </View>
  );
}

// ---- Radar charts ----------------------------------------------------------------

/**
 * Outer Leadership's six-axis radar. The spokes are drawn where the report
 * draws them; the shape uses the report's own scale (its points sit on a
 * circle of radius 154.7 about 297.57, 592.2).
 */
const OUTER_RADAR = {
  centre: { x: 297.57, y: 592.2 },
  radius: 154.7,
  spokes: [
    [297.5, 431.14, 297.5, 756.53],
    [159.11, 674.25, 431.25, 517.14],
    [159.11, 513.88, 431.25, 671.0],
  ],
  // Each label's left edge and the top of its letters, clockwise from the top.
  labels: [
    [255.66, 399.83],
    [436.95, 492.34],
    [436.95, 681.07],
    [255.66, 769.39],
    [86.46, 681.07],
    [60.43, 492.34],
  ],
};

function OuterRadar({ section }: { section: DesignedSection }) {
  const r = OUTER_RADAR;
  const radar = section.radar!;
  const g = radarGeometry(
    radar.map((a) => a.score),
    r.centre,
    r.radius,
  );
  return (
    <>
      <Svg fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} viewBox={`0 0 ${W} ${H}`}>
        {r.spokes.map(([x1, y1, x2, y2], i) => (
          <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={C.white} strokeWidth={0.465} />
        ))}
        <Polygon points={g.polygon} fill="none" stroke={C.violet} strokeWidth={6.5} strokeLinejoin="round" />
        {g.points.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={6.74} fill={C.white} stroke={C.violet} strokeWidth={4.18} />
        ))}
      </Svg>
      {radar.map((a, i) => (
        <At key={a.name} left={r.labels[i][0]} top={r.labels[i][1]} size={10.23} family="Nohemi" color={C.white}>
          {a.name}
        </At>
      ))}
    </>
  );
}

/**
 * Psychological Health's five-axis radar. The report stretches it sideways,
 * so each score is placed along its spoke as drawn there (0 at the centre,
 * 100 at the spoke's end).
 */
const PSYCH_RADAR = {
  centre: { x: 297.9, y: 590.1 },
  ends: [
    [297.96, 466.47],
    [425.21, 551.09],
    [376.6, 690.69],
    [219.62, 689.86],
    [170.71, 551.15],
  ],
  labels: [
    [250.55, 451.9],
    [435.56, 544.4],
    [378.85, 697.8],
    [140.38, 697.8],
    [100.41, 544.4],
  ],
};

function PsychRadar({ section }: { section: DesignedSection }) {
  const r = PSYCH_RADAR;
  const radar = section.radar!;
  const points = radar.map((a, i) => {
    const [ex, ey] = r.ends[i];
    const t = a.score / 100;
    return { x: r.centre.x + t * (ex - r.centre.x), y: r.centre.y + t * (ey - r.centre.y) };
  });
  return (
    <>
      <Svg fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} viewBox={`0 0 ${W} ${H}`}>
        {r.ends.map(([x, y], i) => (
          <Line key={i} x1={r.centre.x} y1={r.centre.y} x2={x} y2={y} stroke={C.spoke} strokeWidth={0.465} />
        ))}
        <Polygon points={points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={C.violet} strokeWidth={3.25} strokeLinejoin="round" />
        {points.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={4.13} fill={C.white} stroke={C.violet} strokeWidth={2.9} />
        ))}
      </Svg>
      {radar.map((a, i) => (
        <At key={a.name} left={r.labels[i][0]} top={r.labels[i][1]} size={10.23} family="Nohemi" color={C.black}>
          {a.name}
        </At>
      ))}
    </>
  );
}

// ---- Pages ---------------------------------------------------------------------

function Cover({ report, footer, date }: { report: DesignedReport; footer: string; date: string }) {
  return (
    <Page size="A4" style={{ backgroundColor: C.gray }}>
      <PagePhoto src={PHOTO.cover} />
      <PdfImage src={LOGO.black} style={{ position: "absolute", left: 46.62, top: 81.78, width: 182.28, height: 32.69 }} />
      {/* "Summit Pre-Program Profile", one word to a line. */}
      {report.title.split(" ").map((word, i) => (
        <At key={i} left={41.84} top={275.5 + i * 71.6} size={51.13} family="Nohemi" color={C.white}>
          {word}
        </At>
      ))}
      {[
        ["Name", report.clientName, 503.7],
        ["Date", date, 528.8],
      ].map(([label, value, top]) => (
        <View key={label as string}>
          <At left={41.84} top={top as number} size={16.73} medium color={C.white}>
            {label}
          </At>
          <At left={111.1} top={top as number} size={16.73} medium color={C.white}>
            {value}
          </At>
        </View>
      ))}
      <At left={42.77} top={794.6} size={TEXT.size} color={C.black}>
        {footer}
      </At>
    </Page>
  );
}

function BackCover({ footer }: { footer: string }) {
  return (
    <Page size="A4" style={{ backgroundColor: C.gray }}>
      <PdfImage fixed src={SYMBOL_BACK_COVER} style={{ position: "absolute", left: 316.39, top: 563.58, width: W - 316.39, height: H - 563.58 }} />
      <PdfImage src={LOGO.black} style={{ position: "absolute", left: 46.62, top: 740, width: 182.28, height: 32.69 }} />
      <At left={42.77} top={794.6} size={TEXT.size} color={C.black}>
        {footer}
      </At>
    </Page>
  );
}

/**
 * A black page of running text over a photograph, one full-width column:
 * the introduction, How to Read This Report and the summary.
 */
function ReadingPage({ title, items, background }: { title: string; items: ColumnItem[]; background: string }) {
  return (
    <ReportPage tone="black" title={title} sidebar={false} background={background} top={125.2 - READ_OFFSET}>
      <Flow items={items} color={C.white} />
    </ReportPage>
  );
}

/** Two columns of text side by side, both starting at the top of the box. */
function Columns({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row" }}>
      <View style={{ width: COLUMN }}>{left}</View>
      <View style={{ width: COLUMN, marginLeft: COLUMN_2 - LEFT - COLUMN }}>{right}</View>
    </View>
  );
}

/** The two columns of domain definitions on a section's opening page. */
function Descriptions({ domains, color }: { domains: DesignedDomain[]; color: string }) {
  const half = Math.ceil(domains.length / 2);
  const column = (list: DesignedDomain[], wrapAt: number) =>
    list.map((d, i) => (
      <View key={d.id} style={{ marginBottom: i === list.length - 1 ? 0 : 19.1 - TEXT.line + READ_OFFSET }}>
        <View style={{ position: "relative", height: 13.4 - READ_OFFSET }}>
          <At left={0} top={0} size={TEXT.size} family="Nohemi" color={color}>
            {d.name}
          </At>
        </View>
        <Body color={color} width={COLUMN} wrapAt={wrapAt}>
          {d.description}
        </Body>
      </View>
    ));
  return <Columns left={column(domains.slice(0, half), WRAP.columnLeft)} right={column(domains.slice(half), WRAP.columnRight)} />;
}

/** The space between the end of a text block and a heading whose letters start `gap` below its last line. */
const headingGap = (gap: number) => gap - TEXT.line + READ_OFFSET;

function OuterPages({ s }: { s: DesignedSection }) {
  return (
    <>
      <ReportPage tone="gray" strip={C.light} title={s.name} top={116.8 - READ_OFFSET}>
        <Flow items={itemsFrom(null, s.intro)} color={C.white} />
        <View style={{ marginTop: headingGap(19.1) }}>
          <Descriptions domains={s.descriptions} color={C.white} />
        </View>
        <OuterRadar section={s} />
      </ReportPage>
      <ReportPage tone="gray" strip={C.light} title={s.name} top={151.5}>
        <Legend marker="dot" top={117.3} color={C.white} fixed />
        {s.domains.map((d) => (
          <DomainBlock key={d.id} d={d} style="outer" color={C.white} />
        ))}
      </ReportPage>
    </>
  );
}

function InnerPages({ s }: { s: DesignedSection }) {
  // Pages after the first start with the legend at 117.3 and the first trait
  // at 156.1. The first page starts with the introduction at 116.8, the
  // legend at 207.9 and the first trait at 246.8.
  const top = 156.1;
  const introTop = 116.8 - READ_OFFSET;
  const [first, second] = s.intro;
  return (
    <ReportPage tone="gray" strip={C.black} title={s.name} top={top}>
      <Legend marker="bar" top={117.3} color={C.white} laterPagesOnly />
      <View style={{ marginTop: introTop - top, height: 246.8 - introTop }}>
        <Columns
          left={<Flow items={itemsFrom(null, [first])} color={C.white} width={COLUMN} wrapAt={WRAP.columnLeft} />}
          right={<Flow items={itemsFrom(null, second ? [second] : [])} color={C.white} width={COLUMN} wrapAt={WRAP.columnRight} />}
        />
      </View>
      <Legend marker="bar" top={207.9} color={C.white} />
      {s.domains.map((d) => (
        <TraitBlock key={d.id} d={d} />
      ))}
    </ReportPage>
  );
}

/** The width of the Attachment introduction, beside the ring. */
const ATTACHMENT_INTRO = 220.8;

function AttachmentPage({ s }: { s: DesignedSection }) {
  const d = s.domains[0];
  const centre = { x: 436.49, y: 214.755 };
  return (
    <ReportPage tone="gray" sidebar title={s.name} background={PHOTO.attachment} top={125.2 - READ_OFFSET}>
      <Svg fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} viewBox={`0 0 ${W} ${H}`}>
        <Circle cx={centre.x} cy={centre.y} r={83.67} fill="none" stroke={C.ringTrack} strokeWidth={5.578} />
        {d.displayScore > 0 && <Path d={ringArc(d.displayScore, centre, 83.67)} fill="none" stroke={C.violet} strokeWidth={5.578} />}
      </Svg>
      <Centred x={434.63} width={160} top={206.7} size={32.54} color={C.violet}>
        {scoreLabel(d.displayScore)}
      </Centred>
      <Legend marker="pill" x={357.47} top={334.8} color={C.white} />
      <View style={{ width: ATTACHMENT_INTRO }}>
        <Flow items={itemsFrom(null, s.intro)} color={C.white} width={ATTACHMENT_INTRO} wrapAt={WRAP.columnLeft} />
      </View>
      <View style={{ position: "relative", marginTop: headingGap(29.3), height: 17.1 - NARRATIVE_OFFSET }}>
        <At left={0} top={0} size={11.16} family="Nohemi" color={C.white}>
          Understanding your score
        </At>
      </View>
      <Body color={C.white} width={CONTENT} wrapAt={WRAP.narrative} line={TEXT.narrative}>
        {d.narrative}
      </Body>
    </ReportPage>
  );
}

function PsychPages({ s }: { s: DesignedSection }) {
  return (
    <>
      <ReportPage tone="white" strip={C.violet} title={s.name} top={116.8 - READ_OFFSET}>
        <Flow items={itemsFrom(null, s.intro)} color={C.black} />
        <View style={{ marginTop: headingGap(19.1) }}>
          <Descriptions domains={s.descriptions} color={C.black} />
        </View>
        <PsychRadar section={s} />
      </ReportPage>
      <ReportPage tone="white" title={s.name} background={PHOTO.psychologicalHealth} top={159.9}>
        <Legend marker="ring" top={125.6} color={C.black} fixed />
        {s.domains.map((d) => (
          <DomainBlock key={d.id} d={d} style="psych" color={C.black} />
        ))}
      </ReportPage>
    </>
  );
}

function SectionPages({ s }: { s: DesignedSection }) {
  if (s.style === "ring") return <AttachmentPage s={s} />;
  if (s.style === "two-ended-bars") return <InnerPages s={s} />;
  return s.id === "psychological-health" ? <PsychPages s={s} /> : <OuterPages s={s} />;
}

// ---- Appendix --------------------------------------------------------------------
// The client's answers, one table per section, as in Mike's report of
// 18 Nov 2026 (pages 14 to 16). Every row is measured and placed here, so
// a section starts on a new page when it does not fit, and a long section's
// rows are drawn closer together (as the original does on its first page)
// before any section is split.

/** The letters' top sits this far below the top of the row's text area (calibrated by measuring the rendered PDF). */
const APPENDIX_TEXT = 2.65;
/** Letter spacing of the legend and answer scale (measured from the original's line widths). */
const APPENDIX_SPACING = 0.052;
/** The legend's wording for a pre-program report. */
const APPENDIX_LEGEND = "pre-program";

const tableMetrics = fontMetrics(GEIST_MEDIUM, GEIST_MEDIUM, APPENDIX.size, { kerning: false });

function AppendixTable({ table }: { table: PlacedTable }) {
  const a = APPENDIX;
  const shapes: React.ReactNode[] = [];
  const texts: React.ReactNode[] = [];
  let y = table.top + a.headerHeight;
  table.rows.forEach((row, i) => {
    const first = i === 0;
    const h = rowHeight(row, first, table.pad);
    if (!first) shapes.push(<Rect key={`b${i}`} x={a.left} y={y} width={a.right - a.left} height={a.border} fill={a.rule} />);
    shapes.push(<Rect key={`c${i}`} x={a.col1} y={y} width={0.46} height={h} fill={a.rule} />);
    shapes.push(<Rect key={`d${i}`} x={a.col2} y={y} width={a.border} height={h} fill={a.rule} />);
    const textTop = y + (first ? 0 : a.border) + table.pad + APPENDIX_TEXT;
    row.question.forEach((line, j) =>
      texts.push(
        <At unkerned key={`q${i}.${j}`} left={a.questionX} top={textTop + j * a.line} size={a.size} medium color={C.black}>
          {line}
        </At>,
      ),
    );
    row.domain.forEach((line, j) =>
      texts.push(
        <At unkerned key={`n${i}.${j}`} left={a.domainX} top={textTop + j * a.line} size={a.size} medium color={C.black}>
          {line}
        </At>,
      ),
    );
    const lines = Math.max(row.question.length, row.domain.length, 1);
    texts.push(
      <Centred unkerned key={`a${i}`} x={a.answerX} width={30} top={textTop + ((lines - 1) * a.line) / 2} size={a.size} medium color={C.black}>
        {String(row.answer)}
      </Centred>,
    );
    y += h;
  });
  return (
    <>
      <Svg fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} viewBox={`0 0 ${W} ${H}`}>
        <Rect x={a.left} y={table.top + 19.52} width={a.right - a.left} height={0.93} fill={C.violet} />
        <Ring cx={513.655} cy={table.top + 12.085} outer={5.115} inner={3.255} />
        {shapes}
      </Svg>
      <At unkerned left={a.left} top={table.top + 8.82} size={11.16} color={C.violet}>
        {table.section}
      </At>
      {texts}
    </>
  );
}

function AppendixPage({ tables }: { tables: PlacedTable[] }) {
  return (
    <Page size="A4" style={{ backgroundColor: C.white }}>
      <Strip color={C.violet} />
      <Sidebar />
      <At unkerned left={APPENDIX.left} top={68.8} size={29.75} family="Nohemi" color={C.black}>
        Appendix
      </At>
      <Svg fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} viewBox={`0 0 ${W} ${H}`}>
        <Ring cx={78.095} cy={127.83} outer={8.365} inner={4.645} />
      </Svg>
      <At unkerned spacing={APPENDIX_SPACING} left={92.97} top={125.7} size={TEXT.size} color={C.black}>
        {APPENDIX_LEGEND}
      </At>
      {[
        ["1 - Strongly Disagree, 2 - Disagree,", 125.7, 523.13],
        ["3 - Neither Agree or Disagree,", 138.2, APPENDIX.right],
        ["4 - Agree, 5 - Strongly Agree", 150.8, APPENDIX.right],
      ].map(([text, top, right]) => (
        <At unkerned spacing={APPENDIX_SPACING} key={text as string} left={(right as number) - 200} width={200} align="right" top={top as number} size={TEXT.size} color={C.black}>
          {text}
        </At>
      ))}
      {tables.map((t) => (
        <AppendixTable key={`${t.section}${t.top}`} table={t} />
      ))}
      <PageNumber color={C.black} />
    </Page>
  );
}

function ReportDocument({ report }: { report: DesignedReport }) {
  const year = new Date(report.date).getUTCFullYear();
  const footer = `${report.confidentiality} Copyright ${year} Pinnacle.`;
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(report.date));
  return (
    <Document title={`${report.title}: ${report.clientName}`} author="Pinnacle" creator="Pinnacle" producer="Pinnacle">
      <Cover report={report} footer={footer} date={date} />
      <ReadingPage title={report.introduction.heading} items={itemsFrom(null, report.introduction.paragraphs)} background={PHOTO.dandelion} />
      <ReadingPage title={report.howToRead.heading} items={itemsFrom(null, report.howToRead.paragraphs)} background={PHOTO.dandelion} />
      {report.sections.map((s) => (
        <SectionPages key={s.id} s={s} />
      ))}
      <ReadingPage title={report.summary.heading} items={itemsFrom(null, report.summary.paragraphs)} background={PHOTO.summary} />
      {layoutAppendix(report.appendix, tableMetrics).map((tables, i) => (
        <AppendixPage key={i} tables={tables} />
      ))}
      <BackCover footer={footer} />
    </Document>
  );
}

/** The report as PDF bytes. */
export async function renderReportPdf(report: DesignedReport): Promise<Buffer> {
  return renderToBuffer(<ReportDocument report={report} />);
}
