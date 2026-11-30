// The designed report as an A4 PDF, built on the server with @react-pdf/renderer
// (plain JavaScript, so it runs the same on Netlify or Vercel). It follows
// Pinnacle's v5.5 report design and draws every chart from charts.ts, the
// same geometry the on-screen report uses.

import "server-only";

import path from "node:path";

import { Circle, Document, Font, Image as PdfImage, Line, Page, Path, Polygon, renderToBuffer, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";

import { barPosition, radarGeometry, ringArc, scoreLabel } from "./charts.ts";
import type { DesignedDomain, DesignedReport, DesignedSection } from "./designed.ts";
import type { Block } from "./template.ts";

// Font and logo files are read from disk; next.config.ts makes sure they are
// shipped with the PDF route.
const font = (file: string) => path.join(process.cwd(), "src/lib/report/assets", file);
const brand = (file: string) => path.join(process.cwd(), "public/brand", file);
Font.register({ family: "Nohemi", src: font("Nohemi-Light.ttf"), fontWeight: 300 });
Font.register({
  family: "Geist",
  fonts: [
    { src: font("Geist-Light.ttf"), fontWeight: 300 },
    { src: font("Geist-Regular.ttf"), fontWeight: 400 },
    { src: font("Geist-Medium.ttf"), fontWeight: 500 },
  ],
});
// Long words are never split with hyphens.
Font.registerHyphenationCallback((word) => [word]);
const LOGO_WHITE = brand("pinnacle-logo-white.png");
const LOGO_BLACK = brand("pinnacle-logo-black.png");

const C = { black: "#000000", light: "#eef5fd", gray: "#616b84", violet: "#4f19ff", white: "#ffffff" };

type Tone = "gray" | "black" | "white";
const BG: Record<Tone, string> = { gray: C.gray, black: C.black, white: C.white };
const FG: Record<Tone, string> = { gray: C.light, black: C.light, white: C.black };

const A4_WIDTH = 595.28;
const LEFT = 72;
const RIGHT = 48;
const CONTENT = A4_WIDTH - LEFT - RIGHT;

const s = StyleSheet.create({
  page: { fontFamily: "Geist", fontWeight: 300, fontSize: 9, lineHeight: 1.5, paddingTop: 48, paddingBottom: 56, paddingLeft: LEFT, paddingRight: RIGHT },
  h1: { fontFamily: "Nohemi", fontSize: 46, lineHeight: 1.1, marginBottom: 28 },
  h2: { fontFamily: "Nohemi", fontSize: 26, lineHeight: 1.2, marginBottom: 16 },
  h3: { fontFamily: "Nohemi", fontSize: 14, lineHeight: 1.3, marginBottom: 4 },
  para: { marginBottom: 7 },
  bullet: { flexDirection: "row", marginBottom: 2, paddingLeft: 6 },
  small: { fontSize: 7 },
});

function Sidebar({ tone }: { tone: Tone }) {
  // The design's vertical logo down the left edge, on every page of a section.
  return (
    <View fixed style={{ position: "absolute", left: 18, top: 120, width: 14, height: 80 }}>
      <PdfImage
        src={tone === "white" ? LOGO_BLACK : LOGO_WHITE}
        style={{ position: "absolute", width: 80, height: 14, left: -33, top: 33, transform: "rotate(-90deg)" }}
      />
    </View>
  );
}

function Footer({ tone, text }: { tone: Tone; text: string }) {
  return (
    <View fixed style={{ position: "absolute", bottom: 24, left: LEFT, right: RIGHT, flexDirection: "row", justifyContent: "space-between", color: FG[tone], opacity: 0.75 }}>
      <Text style={s.small}>{text}</Text>
      <Text style={s.small} render={({ pageNumber }) => `${pageNumber}`} />
    </View>
  );
}

function ReportPage({ tone, edge = false, footer, children }: { tone: Tone; edge?: boolean; footer: string; children: React.ReactNode }) {
  return (
    <Page size="A4" style={[s.page, { backgroundColor: BG[tone], color: FG[tone] }]}>
      {edge && <View fixed style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 10, backgroundColor: C.violet }} />}
      <Sidebar tone={tone} />
      {children}
      <Footer tone={tone} text={footer} />
    </Page>
  );
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <View>
      {blocks.map((b, i) =>
        typeof b === "string" ? (
          <Text key={i} style={s.para}>
            {b}
          </Text>
        ) : (
          <View key={i} style={{ marginBottom: 7 }}>
            {b.list.map((item) => (
              <View key={item} style={s.bullet} wrap={false}>
                <Text style={{ width: 10 }}>•</Text>
                <Text style={{ flex: 1 }}>{item}</Text>
              </View>
            ))}
          </View>
        ),
      )}
    </View>
  );
}

function Legend({ tone }: { tone: Tone }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.black, marginRight: 5, borderWidth: tone === "black" ? 1 : 0, borderColor: C.light }} />
      <Text style={s.small}>Pre-program score</Text>
    </View>
  );
}

// ---- Charts ----------------------------------------------------------------

function Radar({ axes, tone }: { axes: { name: string; score: number }[]; tone: Tone }) {
  const W = CONTENT;
  const H = 250;
  const g = radarGeometry(
    axes.map((a) => a.score),
    { x: W / 2, y: H / 2 + 4 },
    95,
    10,
  );
  const spoke = tone === "white" ? C.gray : C.light;
  const LABEL_W = 130;
  return (
    <View style={{ width: W, height: H, position: "relative" }} wrap={false}>
      <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {g.axes.map((a, i) => (
          <Line key={i} x1={g.centre.x} y1={g.centre.y} x2={a.end.x} y2={a.end.y} stroke={spoke} strokeOpacity={0.45} strokeWidth={0.7} />
        ))}
        <Polygon points={g.axes.map((a) => `${a.end.x},${a.end.y}`).join(" ")} fill="none" stroke={spoke} strokeOpacity={0.2} strokeWidth={0.7} />
        <Polygon points={g.polygon} fill={C.black} fillOpacity={0.08} stroke={C.black} strokeWidth={1.5} />
        {g.points.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={2.8} fill={C.black} />
        ))}
      </Svg>
      {g.axes.map((a, i) => {
        const left = a.anchor === "start" ? a.label.x : a.anchor === "end" ? a.label.x - LABEL_W : a.label.x - LABEL_W / 2;
        const align = a.anchor === "start" ? "left" : a.anchor === "end" ? "right" : "center";
        return (
          <Text key={i} style={{ position: "absolute", left, top: a.label.y - 6, width: LABEL_W, textAlign: align, fontSize: 8.5 }}>
            {axes[i].name}
          </Text>
        );
      })}
    </View>
  );
}

function PositionBar({ score, tone }: { score: number; tone: Tone }) {
  const x = barPosition(score, 0, CONTENT);
  const track = tone === "white" ? "#d5d8e0" : "#8a92a6";
  return (
    <View style={{ height: 34, position: "relative", marginTop: 4 }}>
      <Text style={{ position: "absolute", top: 0, left: x - 30, width: 60, textAlign: "center", fontSize: 7.5 }}>{scoreLabel(score)}</Text>
      <View style={{ position: "absolute", top: 14, left: 0, width: CONTENT, height: 3, borderRadius: 2, backgroundColor: track }} />
      <View style={{ position: "absolute", top: 10, left: x - 5.5, width: 11, height: 11, borderRadius: 6, backgroundColor: C.black, borderWidth: 1.2, borderColor: C.white }} />
      <Text style={{ position: "absolute", top: 22, left: 0, fontSize: 6.5, opacity: 0.75 }}>0%</Text>
      <Text style={{ position: "absolute", top: 22, right: 0, fontSize: 6.5, opacity: 0.75 }}>100%</Text>
    </View>
  );
}

function Ring({ score }: { score: number }) {
  const size = 150;
  const c = { x: size / 2, y: size / 2 };
  return (
    <View style={{ width: size, height: size, position: "relative" }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={c.x} cy={c.y} r={60} fill="none" stroke={C.light} strokeOpacity={0.3} strokeWidth={8} />
        {score > 0 && <Path d={ringArc(score, c, 60)} fill="none" stroke={C.black} strokeWidth={8} strokeLinecap="round" />}
      </Svg>
      <Text style={{ position: "absolute", top: size / 2 - 14, left: 0, width: size, textAlign: "center", fontFamily: "Nohemi", fontSize: 24 }}>
        {scoreLabel(score)}
      </Text>
    </View>
  );
}

// ---- Pages -----------------------------------------------------------------

function DomainBlock({ d, tone, twoEnded }: { d: DesignedDomain; tone: Tone; twoEnded: boolean }) {
  return (
    <View style={{ marginBottom: 18 }} wrap={false}>
      <Text style={s.h3}>{d.name}</Text>
      <PositionBar score={d.displayScore} tone={tone} />
      {twoEnded && (
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4, fontSize: 7.5 }}>
          <Text style={{ width: "44%" }}>{d.low}</Text>
          <Text style={{ width: "44%", textAlign: "right" }}>{d.high}</Text>
        </View>
      )}
      <Text style={{ marginTop: 4 }}>{d.narrative}</Text>
    </View>
  );
}

function SectionPages({ section, footer }: { section: DesignedSection; footer: string }) {
  const tone: Tone = section.id === "psychological-health" ? "white" : "gray";
  const edge = tone === "white";
  if (section.style === "ring") {
    const d = section.domains[0];
    return (
      <ReportPage tone={tone} footer={footer}>
        <Text style={s.h2}>{section.name}</Text>
        <View style={{ flexDirection: "row", gap: 24 }}>
          <View style={{ flex: 1 }}>
            <Blocks blocks={section.intro} />
          </View>
          <View style={{ alignItems: "center" }}>
            <Ring score={d.displayScore} />
            <Legend tone={tone} />
          </View>
        </View>
        <Text style={{ marginTop: 12 }}>{d.narrative}</Text>
      </ReportPage>
    );
  }
  if (section.style === "two-ended-bars") {
    return (
      <ReportPage tone={tone} footer={footer}>
        <Text style={s.h2}>{section.name}</Text>
        <Blocks blocks={section.intro} />
        <View style={{ marginTop: 6 }}>
          <Legend tone={tone} />
        </View>
        {section.domains.map((d) => (
          <DomainBlock key={d.id} d={d} tone={tone} twoEnded />
        ))}
      </ReportPage>
    );
  }
  return (
    <>
      <ReportPage tone={tone} edge={edge} footer={footer}>
        <Text style={s.h2}>{section.name}</Text>
        <Blocks blocks={section.intro} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", marginTop: 6, marginBottom: 8 }}>
          {section.domains.map((d) => (
            <View key={d.id} style={{ width: "48%", marginBottom: 8 }} wrap={false}>
              <Text style={{ fontWeight: 500, fontSize: 8.5 }}>{d.name}</Text>
              <Text style={{ fontSize: 7.5 }}>{d.description}</Text>
            </View>
          ))}
        </View>
        <Legend tone={tone} />
        <Radar axes={section.radar!} tone={tone} />
      </ReportPage>
      <ReportPage tone={tone} edge={edge} footer={footer}>
        <Text style={s.h2}>{section.name}</Text>
        <Legend tone={tone} />
        {section.domains.map((d) => (
          <DomainBlock key={d.id} d={d} tone={tone} twoEnded={false} />
        ))}
      </ReportPage>
    </>
  );
}

function ReportDocument({ report }: { report: DesignedReport }) {
  const year = new Date(report.date).getUTCFullYear();
  const footer = `${report.confidentiality} Copyright ${year} Pinnacle.`;
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(report.date));
  return (
    <Document title={`${report.title}: ${report.clientName}`} author="Pinnacle" creator="Pinnacle" producer="Pinnacle">
      <Page size="A4" style={[s.page, { backgroundColor: C.gray, color: C.light, paddingLeft: 48 }]}>
        <PdfImage src={LOGO_WHITE} style={{ width: 150, height: 27, marginBottom: 190 }} />
        <Text style={{ fontSize: 9, letterSpacing: 2.5, marginBottom: 10, opacity: 0.85 }}>{report.programme.toUpperCase()}</Text>
        <Text style={s.h1}>{report.title}</Text>
        <View style={{ flexDirection: "row", fontSize: 10.5, marginBottom: 3 }}>
          <Text style={{ width: 60, opacity: 0.8 }}>Name</Text>
          <Text>{report.clientName}</Text>
        </View>
        <View style={{ flexDirection: "row", fontSize: 10.5 }}>
          <Text style={{ width: 60, opacity: 0.8 }}>Date</Text>
          <Text>{date}</Text>
        </View>
        <Text style={[s.small, { position: "absolute", bottom: 30, left: 48, opacity: 0.8 }]}>{footer}</Text>
      </Page>

      <ReportPage tone="black" footer={footer}>
        <Text style={s.h2}>{report.introduction.heading}</Text>
        <Blocks blocks={report.introduction.paragraphs} />
        <Text style={[s.h2, { fontSize: 18, marginTop: 10 }]}>{report.howToRead.heading}</Text>
        <Blocks blocks={report.howToRead.paragraphs} />
      </ReportPage>

      {report.sections.map((section) => (
        <SectionPages key={section.id} section={section} footer={footer} />
      ))}

      <ReportPage tone="black" footer={footer}>
        <Text style={s.h2}>Summary</Text>
        <Text style={[s.h3, { marginBottom: 10 }]}>{report.summary.heading}</Text>
        <Blocks blocks={report.summary.paragraphs} />
      </ReportPage>

      <ReportPage tone="white" footer={footer}>
        <Text style={s.h2}>Appendix: your answers</Text>
        <Text style={[s.small, { color: C.gray, marginBottom: 8 }]}>1 = strongly disagree, 5 = strongly agree.</Text>
        {report.appendix.map((item, i) => (
          <View key={item.code} wrap={false} style={{ flexDirection: "row", borderTopWidth: 0.5, borderTopColor: "#d5d8e0", paddingVertical: 3, fontSize: 7.5 }}>
            <Text style={{ width: 20, color: C.gray }}>{i + 1}</Text>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text>{item.text}</Text>
              <Text style={{ fontSize: 6.5, color: C.gray }}>{item.domain}</Text>
            </View>
            <Text style={{ width: 20, textAlign: "right" }}>{item.answer}</Text>
          </View>
        ))}
      </ReportPage>

      <Page size="A4" style={[s.page, { backgroundColor: C.gray, color: C.light, paddingLeft: 48, justifyContent: "flex-end" }]}>
        <PdfImage src={LOGO_WHITE} style={{ width: 150, height: 27, marginBottom: 10 }} />
        <Text style={[s.small, { opacity: 0.8 }]}>{footer}</Text>
      </Page>
    </Document>
  );
}

/** The report as PDF bytes. */
export async function renderReportPdf(report: DesignedReport): Promise<Buffer> {
  return renderToBuffer(<ReportDocument report={report} />);
}
