// The report as an A4 PDF, built on the server with @react-pdf/renderer, as a
// replica of Pinnacle's "Pinnacle Report v5.5" design. Every size, weight,
// colour and position below was measured from the designer's PDF, in points
// (A4 is 595.28 x 841.89). "top" always means the top of the letters, as it
// was measured there. Chart maths comes from charts.ts.

import "server-only";

import path from "node:path";

import { Circle, Document, Font, Image as PdfImage, Line, Page, Path, Polygon, Rect, renderToBuffer, Svg, Text, View } from "@react-pdf/renderer";

import { radarGeometry, ringArc, scoreLabel } from "./charts.ts";
import { APPENDIX, layoutAppendix, rowHeight, type PlacedTable } from "./appendix.ts";
import { fontMetrics, itemsFrom, splitColumns, type ColumnItem } from "./columns.ts";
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
// The design breaks lines between words only.
Font.registerHyphenationCallback((word) => [word]);

const LOGO = { black: brand("pinnacle-logo-black.png"), white: brand("pinnacle-logo-white.png") };
// The supplied symbol, cut where the page edge cuts it on the back cover (it bleeds off the page there).
const SYMBOL_BACK_COVER = brand("pinnacle-symbol-black-back-cover.png");
// Background photos from the design, already blended into the page colour.
const PHOTO = {
  cover: photo("cover.jpg"),
  introduction: photo("introduction.jpg"),
  attachment: photo("attachment.jpg"),
  psychologicalHealth: photo("psychological-health.jpg"),
  summary: photo("summary.jpg"),
  // The dandelion behind "How to Read This Report", taken from Mike's report
  // of 18 Nov 2026 (the page with its text removed).
  howToRead: photo("how-to-read.jpg"),
};

// ---- Measurements from the design ------------------------------------------
const W = 595.28;
const H = 841.89;
const LEFT = 70.87;
const RIGHT = 524.41;
const CONTENT = RIGHT - LEFT;
const COLUMN = 212.6;
const COLUMN_2 = 310.4;
const MID = 297.64;

const C = {
  black: "#000000",
  white: "#ffffff",
  gray: "#616b84",
  light: "#eef5fd",
  violet: "#4f19ff",
  spoke: "#b0b6c2",
  trackOuter: "#848ba0",
  trackInner: "#717b91",
  ringTrack: "#80899c",
};

/** Body text: Geist Regular 8 pt on 11 pt lines, 6 pt between paragraphs. */
const BODY = { size: 8, line: 11, gap: 6 };

// How far the top of the letters (as measured in the design) sits below the
// top of a text box, as a share of the font size. Nohemi's sits slightly
// above. Calibrated by measuring the rendered PDF the same way as the design.
const CAP = { Geist: 0.3, Nohemi: -0.07 };
/** The same for body text (react-pdf adds no space above the first line). */
const BODY_OFFSET = BODY.size * CAP.Geist;
const HEAD12 = 12 * CAP.Nohemi;
/** The same for the How to Read page's text (8.37 pt on 11.6 pt lines); calibrated like CAP. */
const READ_OFFSET = 8.37 * CAP.Geist + (11.6 - 8.37 * 11 / 8) / 2;

const metrics = fontMetrics(GEIST, GEIST_BOLD, BODY.size);

type Tone = "gray" | "black" | "white";
const BG: Record<Tone, string> = { gray: C.gray, black: C.black, white: C.white };
const FG: Record<Tone, string> = { gray: C.white, black: C.white, white: C.black };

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
  /** Geist Medium (500), used by the appendix table. */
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
function At({ left, top, size, family = "Geist", bold = false, medium = false, unkerned = false, spacing, color, width, align = "left", children }: AtProps) {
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

function Body({ children, color, style }: { children: React.ReactNode; color: string; style?: TextStyle }) {
  const base = { fontFamily: "Geist", fontSize: BODY.size, lineHeight: BODY.line / BODY.size, color };
  return <Text style={{ ...base, ...style }}>{children}</Text>;
}

/** Paragraphs, bold subheadings and bullet points in body text. */
function Blocks({ items, color, gap = BODY.gap }: { items: ColumnItem[]; color: string; gap?: number }) {
  return (
    <View>
      {items.map((it, i) => {
        const last = i === items.length - 1;
        if (it.kind === "heading") {
          return (
            <Body key={i} color={color} style={{ fontWeight: 700 }}>
              {it.text}
            </Body>
          );
        }
        if (it.kind === "bullet") {
          const after = last || items[i + 1]?.kind === "bullet" ? 0 : gap;
          return (
            <View key={i} style={{ flexDirection: "row", marginBottom: after }}>
              <Body color={color} style={{ width: 10 }}>
                •
              </Body>
              <Body color={color} style={{ flex: 1 }}>
                {it.text}
              </Body>
            </View>
          );
        }
        return (
          <Body key={i} color={color} style={{ marginBottom: last || it.continues ? 0 : gap }}>
            {it.text}
          </Body>
        );
      })}
    </View>
  );
}

/**
 * Text in two columns. Running text (the introduction and summary) carries on
 * from the first column into the second; a section introduction of two
 * paragraphs puts one in each column, as the design does.
 */
function TwoColumns({ items, color }: { items: ColumnItem[]; color: string }) {
  const onePerColumn = items.length === 2 && items.every((it) => it.kind === "paragraph");
  const [first, second] = onePerColumn
    ? [[items[0]], [items[1]]]
    : splitColumns(items, { lineHeight: BODY.line, paragraphGap: BODY.gap, bulletGap: 0, bulletIndent: 10, width: COLUMN }, metrics);
  return (
    <View style={{ flexDirection: "row" }}>
      <View style={{ width: COLUMN }}>
        <Blocks items={first} color={color} />
      </View>
      <View style={{ width: COLUMN, marginLeft: COLUMN_2 - LEFT - COLUMN }}>
        <Blocks items={second} color={color} />
      </View>
    </View>
  );
}

/** Body text whose first line's letters start at page y `top`, placed absolutely. */
function Placed({ top, width = CONTENT, left = LEFT, children }: { top: number; width?: number; left?: number; children: React.ReactNode }) {
  return <View style={{ position: "absolute", left, top: top - BODY_OFFSET, width }}>{children}</View>;
}

// ---- Page furniture ------------------------------------------------------------

/** The coloured strip down the left edge of a section's pages. */
const Strip = ({ color }: { color: string }) => (
  <View fixed style={{ position: "absolute", left: 0, top: 0, width: 16.51, height: H, backgroundColor: color }} />
);

/** The Pinnacle logo running up the left side of each inside page. */
function Sidebar({ tone }: { tone: Tone }) {
  // In the design it fills x 30.64 to 43.22 and y 76.71 to 146.83, reading upwards.
  const w = 70.12;
  const h = 12.58;
  const cx = 36.93;
  const cy = 111.77;
  return (
    <PdfImage
      fixed
      src={tone === "black" ? LOGO.white : LOGO.black}
      style={{ position: "absolute", left: cx - w / 2, top: cy - h / 2, width: w, height: h, transform: "rotate(-90deg)" }}
    />
  );
}

const PagePhoto = ({ src }: { src: string }) => (
  <PdfImage fixed src={src} style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} />
);

/**
 * The page number, centred at the foot of every page except the covers, as
 * in Mike's report of 18 Nov 2026 (Geist 8.37 pt, letters' top at 823.8).
 */
const PageNumber = ({ color }: { color: string }) => (
  <View fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }}>
    <Text
      style={{ position: "absolute", left: 0, width: W, textAlign: "center", top: 823.8 - 8.37 * CAP.Geist, fontFamily: "Geist", fontSize: 8.37, lineHeight: 1, color }}
      render={({ pageNumber }) => `${pageNumber}`}
    />
  </View>
);

/** The section title, Nohemi 30 pt, on every page of the section. */
const Title = ({ children, color }: { children: string; color: string }) => (
  <View fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: 120 }}>
    <At left={LEFT} top={71} size={30} family="Nohemi" color={color}>
      {children}
    </At>
  </View>
);

function InsidePage({
  tone,
  strip,
  title,
  contentTop = 122,
  background,
  children,
}: {
  tone: Tone;
  strip?: string;
  title: string;
  contentTop?: number;
  background?: string;
  children: React.ReactNode;
}) {
  return (
    <Page
      size="A4"
      style={{ backgroundColor: BG[tone], fontFamily: "Geist", paddingTop: contentTop, paddingBottom: 56, paddingLeft: LEFT, paddingRight: W - RIGHT }}
    >
      {background && <PagePhoto src={background} />}
      {strip && <Strip color={strip} />}
      <Sidebar tone={tone} />
      <Title color={FG[tone]}>{title}</Title>
      {children}
      <PageNumber color={FG[tone]} />
    </Page>
  );
}

// ---- Legends -----------------------------------------------------------------

type Marker = "line" | "circle" | "tick";

/** Space above the legend text, so the marker is never clipped. */
const LEGEND_PAD = 6;

/**
 * "Submission 1" with its marker, for a box that starts at the content edge.
 * The top of the text is LEGEND_PAD below the top of the box; `x` is where
 * the marker starts on the page.
 */
function Legend({ marker, color, x = LEFT }: { marker: Marker; color: string; x?: number }) {
  const textX = marker === "line" ? x + 22.43 : marker === "circle" ? x + 14.53 : x + 10.53;
  return (
    <View style={{ position: "relative", height: LEGEND_PAD + 12 }}>
      <Svg style={{ position: "absolute", left: -LEFT, top: 0, width: W, height: LEGEND_PAD + 12 }} viewBox={`0 0 ${W} ${LEGEND_PAD + 12}`}>
        {marker === "line" && <Line x1={x + 5.26} y1={LEGEND_PAD + 3.65} x2={x + 13.04} y2={LEGEND_PAD + 3.65} stroke={C.black} strokeWidth={4} strokeLinecap="round" />}
        {marker === "circle" && <Circle cx={x + 3.25} cy={LEGEND_PAD + 3.3} r={3.715} fill={C.white} stroke={C.black} strokeWidth={2} />}
        {marker === "tick" && <Line x1={x + 2.78} y1={LEGEND_PAD - 1.95} x2={x + 2.78} y2={LEGEND_PAD + 9.75} stroke={C.black} strokeWidth={3} />}
      </Svg>
      <At left={textX - LEFT} top={LEGEND_PAD} size={BODY.size} color={color}>
        Submission 1
      </At>
    </View>
  );
}

/** A legend placed with the top of its text at page y `top`. */
const LegendAt = ({ top, ...props }: { top: number; marker: Marker; color: string; x?: number }) => (
  <View style={{ position: "absolute", left: LEFT, top: top - LEGEND_PAD, width: CONTENT }}>
    <Legend {...props} />
  </View>
);

/** The legend at the top of domain pages: on every page, or only after the first. */
function RepeatedLegend({ top, marker, color, fromFirstPage }: { top: number; marker: Marker; color: string; fromFirstPage: boolean }) {
  return (
    <View
      fixed
      style={{ position: "absolute", left: LEFT, top: top - LEGEND_PAD, width: CONTENT, height: LEGEND_PAD + 12 }}
      render={({ subPageNumber }) => (fromFirstPage || subPageNumber > 1 ? <Legend marker={marker} color={color} /> : null)}
    />
  );
}

// ---- Bars ----------------------------------------------------------------------

type BarStyle = "outer" | "psych" | "inner";
// labelAbove and endsAbove: how far above the track the score and the 0% / 100% labels sit.
const BAR: Record<BarStyle, { from: number; to: number; track: string; score: string; labelAbove: number; endsAbove: number }> = {
  outer: { from: 74.29, to: 522.65, track: C.trackOuter, score: C.white, labelAbove: 11.5, endsAbove: 0.5 },
  psych: { from: 72.55, to: 520.91, track: C.gray, score: C.black, labelAbove: 13.4, endsAbove: 1.9 },
  inner: { from: 72.55, to: 520.91, track: C.trackInner, score: C.white, labelAbove: 15.5, endsAbove: 1.5 },
};

/** A score bar whose track is centred at y (in its parent box). */
function Bar({ score, y, style }: { score: number; y: number; style: BarStyle }) {
  const b = BAR[style];
  const x = b.from + (score / 100) * (b.to - b.from);
  return (
    <>
      <Svg style={{ position: "absolute", left: -LEFT, top: 0, width: W, height: y + 12 }} viewBox={`0 0 ${W} ${y + 12}`}>
        <Line x1={b.from} y1={y} x2={b.to} y2={y} stroke={b.track} strokeWidth={7} strokeLinecap="round" />
        {[191.8, MID, 403.47].map((tx) => (
          <Line key={tx} x1={tx} y1={y - 4.71} x2={tx} y2={y + 4.71} stroke={C.gray} strokeWidth={1} />
        ))}
        {style === "inner" ? (
          <Line x1={x} y1={y - 5.855} x2={x} y2={y + 5.855} stroke={C.black} strokeWidth={3} />
        ) : (
          <Circle cx={x} cy={y} r={3.715} fill={C.white} stroke={C.black} strokeWidth={2} />
        )}
      </Svg>
      <At left={72.9 - LEFT} top={y - b.endsAbove} size={6} color={C.white}>
        0%
      </At>
      <At left={RIGHT - 60 - LEFT} width={60} align="right" top={y - b.endsAbove} size={6} color={C.white}>
        100%
      </At>
      <Centred x={x - LEFT} width={40} top={y - b.labelAbove} size={6} color={b.score}>
        {scoreLabel(score)}
      </Centred>
    </>
  );
}

const nameOf = (d: DesignedDomain) => (d.reversed ? `${d.name} (reversed score)` : d.name);

/** A domain on the Outer Leadership or Psychological Health pages: name, bar, narrative. */
function DomainBars({ d, style, color }: { d: DesignedDomain; style: "outer" | "psych"; color: string }) {
  // Distances from the top of the name, measured in the design (averaged
  // where the designer's spacing varies from block to block).
  const o = style === "outer" ? { left: 70.8, track: 29.5, text: 44, next: 47 } : { left: 69, track: 31.4, text: 56, next: 50 };
  return (
    <View wrap={false} style={{ marginBottom: o.next - BODY.line + BODY_OFFSET - HEAD12 }}>
      <View style={{ position: "relative", height: HEAD12 + o.text - BODY_OFFSET }}>
        <At left={o.left - LEFT} top={HEAD12} size={12} family="Nohemi" color={color}>
          {nameOf(d)}
        </At>
        <Bar score={d.displayScore} y={HEAD12 + o.track} style={style} />
      </View>
      <Body color={color}>{d.narrative}</Body>
    </View>
  );
}

/** An Inner Leadership trait: centred name, bar, its two ends, narrative. */
function DomainTwoEnded({ d }: { d: DesignedDomain }) {
  return (
    <View wrap={false} style={{ marginBottom: 46 - BODY.line + BODY_OFFSET - HEAD12 }}>
      <View style={{ position: "relative", height: HEAD12 + 61 - BODY_OFFSET }}>
        <Centred x={MID - LEFT} width={CONTENT} top={HEAD12} size={12} family="Nohemi" color={C.white}>
          {d.name}
        </Centred>
        <Bar score={d.displayScore} y={HEAD12 + 38.5} style="inner" />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 24 - BODY.line }}>
        <Body color={C.white} style={{ width: 183 }}>
          {d.low}
        </Body>
        <Body color={C.white} style={{ width: 183, textAlign: "right" }}>
          {d.high}
        </Body>
      </View>
      <Body color={C.white}>{d.narrative}</Body>
    </View>
  );
}

// ---- Radar charts ----------------------------------------------------------------

/** Where each label sits in the design: its centre x and the top of its letters, from the chart centre. */
const OUTER_LABELS = [
  [0, -187.7],
  [149.4, -101.7],
  [149.4, 98.3],
  [-2.4, 195.3],
  [-172, 98.3],
  [-172, -101.7],
];
const PSYCH_LABELS = [
  [0.7, -105.7],
  [97, -38.7],
  [66.1, 101.3],
  [-61.8, 101.3],
  [-124.2, -38.7],
];
const MINI_LABELS = [
  [0.3, -48.9],
  [44.9, -17.9],
  [30.8, 47.1],
  [-28.6, 47.1],
  [-57.5, -17.9],
];

/** Long names break after the "&" as in the design: "Depression &" / "Burnout". */
function nameLines(name: string): string[] {
  const amp = name.indexOf("& ");
  return name.length > 16 && amp > 0 ? [name.slice(0, amp + 1), name.slice(amp + 2)] : [name];
}

function RadarShape(props: {
  scores: number[];
  cx: number;
  cy: number;
  radius: number;
  line: number;
  dot: number;
  dotLine: number;
  spoke: number;
}) {
  const g = radarGeometry(props.scores, { x: props.cx, y: props.cy }, props.radius);
  return (
    <>
      {g.axes.map((a, i) => (
        <Line key={`s${i}`} x1={props.cx} y1={props.cy} x2={a.end.x} y2={a.end.y} stroke={C.spoke} strokeWidth={props.spoke} />
      ))}
      <Polygon points={g.polygon} fill="none" stroke={C.black} strokeWidth={props.line} strokeLinejoin="round" />
      {g.points.map((p, i) => (
        <Circle key={`p${i}`} cx={p.x} cy={p.y} r={props.dot} fill={C.white} stroke={C.black} strokeWidth={props.dotLine} />
      ))}
    </>
  );
}

/** Outer Leadership's six-axis radar, centred at page (300.29, legendTop + 225.7). */
function OuterRadar({ section, legendTop }: { section: DesignedSection; legendTop: number }) {
  const cx = 300.29;
  const cy = legendTop + 225.7;
  const radar = section.radar!;
  return (
    <>
      <Svg fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} viewBox={`0 0 ${W} ${H}`}>
        <RadarShape scores={radar.map((a) => a.score)} cx={cx} cy={cy} radius={169.5} line={3} dot={5.82} dotLine={2.62} spoke={0.65} />
      </Svg>
      <View fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }}>
        {radar.map((a, i) => (
          <Centred key={a.name} x={cx + OUTER_LABELS[i][0]} width={180} top={cy + OUTER_LABELS[i][1]} size={10.46} color={C.white}>
            {a.name}
          </Centred>
        ))}
      </View>
    </>
  );
}

/** Psychological Health's large radar and the small "Submission 1" radar beside it. */
function PsychRadar({ section, legendTop }: { section: DesignedSection; legendTop: number }) {
  const big = { x: 238.54, y: legendTop + 160.71 };
  const mini = { x: 474.98, y: legendTop + 68.87 };
  const radar = section.radar!;
  const scores = radar.map((a) => a.score);
  return (
    <>
      <Svg fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} viewBox={`0 0 ${W} ${H}`}>
        <Line x1={379.97} y1={legendTop - 15.35} x2={379.97} y2={legendTop + 360} stroke={C.black} strokeWidth={0.25} />
        <RadarShape scores={scores} cx={big.x} cy={big.y} radius={92} line={2} dot={4.035} dotLine={1.55} spoke={0.45} />
        <RadarShape scores={scores} cx={mini.x} cy={mini.y} radius={42} line={0.7} dot={1.41} dotLine={0.54} spoke={0.2} />
      </Svg>
      <View fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }}>
        {radar.map((a, i) => {
          const [dx, dy] = PSYCH_LABELS[i];
          const lines = nameLines(a.name);
          return [
            ...lines.map((l, j) => (
              <Centred key={`${a.name}${j}`} x={big.x + dx} width={140} top={big.y + dy + j * 13} size={10.88} family="Nohemi" color={C.black}>
                {l}
              </Centred>
            )),
            a.reversed ? (
              <Centred key={`${a.name}r`} x={big.x + dx} width={140} top={big.y + dy + (lines.length - 1) * 13 + 15} size={9} family="Nohemi" color={C.black}>
                (reverse scored)
              </Centred>
            ) : null,
          ];
        })}
        <Centred x={471.8} width={120} top={legendTop} size={8.83} family="Nohemi" color={C.black}>
          Submission 1
        </Centred>
        {radar.map((a, i) => {
          const [dx, dy] = MINI_LABELS[i];
          return nameLines(a.name).map((l, j) => (
            <Centred key={`${a.name}m${j}`} x={mini.x + dx} width={70} top={mini.y + dy + j * 6} size={5.04} family="Nohemi" color={C.black}>
              {l}
            </Centred>
          ));
        })}
      </View>
    </>
  );
}

// ---- Pages ---------------------------------------------------------------------

function Cover({ report, footer, date }: { report: DesignedReport; footer: string; date: string }) {
  return (
    <Page size="A4" style={{ backgroundColor: C.gray }}>
      <PagePhoto src={PHOTO.cover} />
      <PdfImage src={LOGO.black} style={{ position: "absolute", left: 46.62, top: 81.78, width: 182.28, height: 32.69 }} />
      <At left={42.5} top={278} size={50} family="Nohemi" color={C.white}>
        {report.title}
      </At>
      {[
        ["Name", report.clientName, 359],
        ["Date", date, 383],
      ].map(([label, value, top]) => (
        <View key={label as string}>
          <At left={42.5} top={top as number} size={16} family="Nohemi" color={C.white}>
            {label}
          </At>
          <At left={114.5} top={top as number} size={16} family="Nohemi" color={C.white}>
            {value}
          </At>
        </View>
      ))}
      <At left={42.5} top={793} size={BODY.size} color={C.black}>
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
      <At left={42.5} top={793} size={BODY.size} color={C.black}>
        {footer}
      </At>
    </Page>
  );
}

/** A black page of running text in two columns: the introduction and the summary. */
function TextPage({ title, items, background }: { title: string; items: ColumnItem[]; background: string }) {
  return (
    <InsidePage tone="black" title={title} contentTop={122 - BODY_OFFSET} background={background}>
      <TwoColumns items={items} color={C.white} />
    </InsidePage>
  );
}

/** The two columns of domain definitions on a section's opening page. */
function Descriptions({ domains, color, pitch }: { domains: DesignedDomain[]; color: string; pitch: number }) {
  const half = Math.ceil(domains.length / 2);
  const column = (list: DesignedDomain[]) =>
    list.map((d, i) => (
      <View key={d.id} style={{ marginBottom: i === list.length - 1 ? 0 : pitch - BODY.line }}>
        <Body color={color} style={{ fontWeight: 700 }}>
          {d.name}
        </Body>
        <Body color={color}>{d.description}</Body>
      </View>
    ));
  return (
    <View style={{ flexDirection: "row" }}>
      <View style={{ width: COLUMN }}>{column(domains.slice(0, half))}</View>
      <View style={{ width: COLUMN, marginLeft: COLUMN_2 - LEFT - COLUMN }}>{column(domains.slice(half))}</View>
    </View>
  );
}

function OuterPages({ s }: { s: DesignedSection }) {
  const legendTop = 360;
  return (
    <>
      <InsidePage tone="gray" strip={C.light} title={s.name}>
        <Placed top={114}>
          <Blocks items={itemsFrom(null, s.intro)} color={C.white} />
        </Placed>
        <Placed top={159}>
          <Descriptions domains={s.descriptions} color={C.white} pitch={22} />
        </Placed>
        <LegendAt top={legendTop} marker="line" color={C.white} />
        <OuterRadar section={s} legendTop={legendTop} />
      </InsidePage>
      <InsidePage tone="gray" strip={C.light} title={s.name} contentTop={146 - HEAD12}>
        <RepeatedLegend top={129} marker="circle" color={C.white} fromFirstPage />
        {s.domains.map((d) => (
          <DomainBars key={d.id} d={d} style="outer" color={C.white} />
        ))}
      </InsidePage>
    </>
  );
}

function InnerPages({ s }: { s: DesignedSection }) {
  // Pages after the first start with the legend at 118 and the first trait at
  // 155. The first page pulls its introduction up to 122, with the legend at
  // 216 and the first trait at 252.
  const contentTop = 155 - HEAD12;
  const introTop = 122 - BODY_OFFSET;
  return (
    <InsidePage tone="gray" strip={C.black} title={s.name} contentTop={contentTop}>
      <RepeatedLegend top={118} marker="tick" color={C.white} fromFirstPage={false} />
      <View style={{ marginTop: introTop - contentTop, height: 216 - LEGEND_PAD - introTop }}>
        <TwoColumns items={itemsFrom(null, s.intro)} color={C.white} />
      </View>
      <View style={{ height: 252 - HEAD12 - 216 + LEGEND_PAD }}>
        <Legend marker="tick" color={C.white} />
      </View>
      {s.domains.map((d) => (
        <DomainTwoEnded key={d.id} d={d} />
      ))}
    </InsidePage>
  );
}

function AttachmentPage({ s }: { s: DesignedSection }) {
  const d = s.domains[0];
  const centre = { x: 441.3, y: 200.2 };
  return (
    <InsidePage tone="gray" strip={C.white} title={s.name} contentTop={122 - BODY_OFFSET} background={PHOTO.attachment}>
      <Svg fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} viewBox={`0 0 ${W} ${H}`}>
        <Circle cx={centre.x} cy={centre.y} r={80.1} fill="none" stroke={C.ringTrack} strokeWidth={6} />
        {d.displayScore > 0 && <Path d={ringArc(d.displayScore, centre, 72.9)} fill="none" stroke={C.black} strokeWidth={4} strokeLinecap="round" />}
      </Svg>
      <View fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }}>
        <Centred x={centre.x} width={160} top={189} size={30} family="Nohemi" color={C.white}>
          {scoreLabel(d.displayScore)}
        </Centred>
      </View>
      <LegendAt top={339} marker="line" color={C.white} x={356.9} />
      <View style={{ width: 228 }}>
        <Blocks items={[...itemsFrom(null, s.intro), { kind: "paragraph", text: d.narrative }]} color={C.white} />
      </View>
    </InsidePage>
  );
}

function PsychPages({ s }: { s: DesignedSection }) {
  const legendTop = 449;
  return (
    <>
      <InsidePage tone="white" strip={C.violet} title={s.name}>
        <Placed top={115}>
          <Blocks items={itemsFrom(null, s.intro)} color={C.black} gap={5} />
        </Placed>
        <Placed top={200}>
          <Descriptions domains={s.descriptions} color={C.black} pitch={20} />
        </Placed>
        <LegendAt top={legendTop} marker="circle" color={C.black} />
        <PsychRadar section={s} legendTop={legendTop} />
      </InsidePage>
      <InsidePage tone="white" strip={C.violet} title={s.name} contentTop={144 - HEAD12} background={PHOTO.psychologicalHealth}>
        <RepeatedLegend top={118} marker="circle" color={C.black} fromFirstPage />
        {s.domains.map((d) => (
          <DomainBars key={d.id} d={d} style="psych" color={C.black} />
        ))}
      </InsidePage>
    </>
  );
}

function SectionPages({ s }: { s: DesignedSection }) {
  if (s.style === "ring") return <AttachmentPage s={s} />;
  if (s.style === "two-ended-bars") return <InnerPages s={s} />;
  return s.id === "psychological-health" ? <PsychPages s={s} /> : <OuterPages s={s} />;
}

// ---- How to Read This Report ----------------------------------------------------
// Measured from Mike's report of 18 Nov 2026 (page 3): one full-width column
// of Geist 8.37 pt on 11.6 pt lines, Nohemi 29.75 pt title, no side logo.

const READ = { letterSpacing: -0.024, size: 8.37, line: 11.6, left: 69.73, width: 455.54, gap: 9.3, beforeList: 9.8, afterList: 10.3, itemGap: 1.42, indent: 8.36 };

function ReadText({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  return <Text style={{ fontFamily: "Geist", fontSize: READ.size, lineHeight: READ.line / READ.size, color: C.white, ...NO_KERNING, letterSpacing: READ.letterSpacing, ...style }}>{children}</Text>;
}

function HowToReadPage({ part }: { part: DesignedReport["howToRead"] }) {
  const items = itemsFrom(null, part.paragraphs);
  return (
    <Page size="A4" style={{ backgroundColor: C.black, paddingTop: 125.2 - READ_OFFSET, paddingLeft: READ.left, paddingRight: W - READ.left - READ.width }}>
      <PagePhoto src={PHOTO.howToRead} />
      <At unkerned left={READ.left} top={68.8} size={29.75} family="Nohemi" color={C.white}>
        {part.heading}
      </At>
      {items.map((it, i) => {
        const next = items[i + 1];
        const last = !next;
        if (it.kind === "bullet") {
          const after = last ? 0 : next.kind === "bullet" ? READ.itemGap : READ.afterList;
          return (
            <View key={i} style={{ flexDirection: "row", marginBottom: after }}>
              {/* The dot is centred 0.7 pt right of the text edge, so its box starts 2 pt to the left. */}
              <Svg style={{ marginLeft: -2, width: READ.indent + 2, height: READ.line }} viewBox={`0 0 ${READ.indent + 2} ${READ.line}`}>
                <Circle cx={2.695} cy={READ_OFFSET + 2.88} r={1.625} fill={C.white} />
              </Svg>
              <ReadText style={{ flex: 1 }}>{it.text}</ReadText>
            </View>
          );
        }
        const after = last ? 0 : next.kind === "bullet" ? READ.beforeList : READ.gap;
        return (
          <ReadText key={i} style={{ marginBottom: after }}>
            {it.text}
          </ReadText>
        );
      })}
      <PageNumber color={C.white} />
    </Page>
  );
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

/** The violet ring used as the appendix's marker. */
const Ring = ({ cx, cy, outer, inner }: { cx: number; cy: number; outer: number; inner: number }) => (
  <Circle cx={cx} cy={cy} r={(outer + inner) / 2} fill={C.white} stroke={C.violet} strokeWidth={outer - inner} />
);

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
      <Sidebar tone="white" />
      <At unkerned left={APPENDIX.left} top={68.8} size={29.75} family="Nohemi" color={C.black}>
        Appendix
      </At>
      <Svg fixed style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} viewBox={`0 0 ${W} ${H}`}>
        <Ring cx={78.095} cy={127.83} outer={8.365} inner={4.645} />
      </Svg>
      <At unkerned spacing={APPENDIX_SPACING} left={92.97} top={125.7} size={READ.size} color={C.black}>
        {APPENDIX_LEGEND}
      </At>
      {[
        ["1 - Strongly Disagree, 2 - Disagree,", 125.7, 523.13],
        ["3 - Neither Agree or Disagree,", 138.2, APPENDIX.right],
        ["4 - Agree, 5 - Strongly Agree", 150.8, APPENDIX.right],
      ].map(([text, top, right]) => (
        <At unkerned spacing={APPENDIX_SPACING} key={text as string} left={(right as number) - 200} width={200} align="right" top={top as number} size={READ.size} color={C.black}>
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
      <TextPage title={report.introduction.heading} items={itemsFrom(null, report.introduction.paragraphs)} background={PHOTO.introduction} />
      <HowToReadPage part={report.howToRead} />
      {report.sections.map((s) => (
        <SectionPages key={s.id} s={s} />
      ))}
      <TextPage title="Summary" items={itemsFrom(report.summary.heading, report.summary.paragraphs)} background={PHOTO.summary} />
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
