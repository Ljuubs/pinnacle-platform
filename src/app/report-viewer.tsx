"use client";

// A report, read page by page like a magazine (Ori's suggestion,
// 8 Dec 2026), instead of a PDF scrolled in the browser's own viewer.
//
// - The frozen PDF is drawn page by page in the browser (PDF.js), so what the
//   reader sees is exactly the PDF that downloads. Used for the client's
//   released report (portal) and the team's report page.
// - Larger screens: an open book, two pages side by side, with the cover
//   and back page on their own. Pages turn over at the spine.
// - Phones and narrow windows: one page at a time, sliding sideways, with
//   swipe.
// - Everywhere: a row of page numbers above to jump to any page, arrows at
//   the sides, and the arrow keys (also Home and End).
// - The text of each page is kept on the page for screen readers.
// - "Reduce motion" in the device settings turns the animations off.

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/** A4, the report's page size. */
const PAGE_RATIO = 595.28 / 841.89;
/** At least this wide (in CSS pixels) for two pages side by side. */
const SPREAD_MIN_WIDTH = 760;
const TURN_MS = 950;
const SLIDE_MS = 480;
/** A swipe must travel this far (px) to change page. */
const SWIPE_PX = 50;
/** Pixel width pages are drawn at, before the screen's pixel density. */
const DRAW_WIDTH = 900;

interface Page {
  src: string;
  text: string;
}

type Turn = { from: number; to: number; dir: "forward" | "back" };

/** Spread s shows pages 2s and 2s+1 (1-based); page 1, the cover, is alone on the right. */
const spreadOf = (page: number) => Math.floor(page / 2);

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduce(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduce;
}

/** Draws every page of the PDF to an image, in order, reporting each as it is ready. */
function usePdfPages(url: string) {
  const [count, setCount] = useState(0);
  const [pages, setPages] = useState<(Page | undefined)[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const made: string[] = [];
    let worker: Worker | null = null;
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      worker = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
      const task = pdfjs.getDocument({ url, worker: pdfjs.PDFWorker.create({ port: worker }) });
      const doc = await task.promise;
      if (cancelled) return void task.destroy();
      setCount(doc.numPages);
      setPages(Array.from({ length: doc.numPages }));
      const density = Math.min(window.devicePixelRatio || 1, 2.5);
      for (let n = 1; n <= doc.numPages && !cancelled; n++) {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: (DRAW_WIDTH * density) / base.width });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvas, viewport }).promise;
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
          .join("")
          .trim();
        page.cleanup();
        if (!blob || cancelled) break;
        const src = URL.createObjectURL(blob);
        made.push(src);
        setPages((all) => {
          const next = all.slice();
          next[n - 1] = { src, text };
          return next;
        });
      }
      await task.destroy();
    })().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      worker?.terminate();
      made.forEach((src) => URL.revokeObjectURL(src));
    };
  }, [url]);

  return { count, pages, failed };
}

/** One page of the report: the drawn image, or a quiet placeholder until it is ready. */
function Sheet({ page, number, count }: { page: Page | undefined; number: number; count: number }) {
  return (
    <figure className="relative m-0 h-full w-full overflow-hidden bg-pinnacle-gray-blue">
      {page ? (
        // A drawn page held in memory (blob:), so next/image does not apply.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={page.src} alt="" draggable={false} className="block h-full w-full select-none" />
      ) : (
        <div className="absolute inset-0 animate-pulse bg-ink/5" />
      )}
      <figcaption className="sr-only">
        Page {number} of {count}. {page?.text}
      </figcaption>
    </figure>
  );
}

export function ReportViewer({ url, title }: { url: string; title: string }) {
  const { count, pages, failed } = usePdfPages(url);
  const reduceMotion = usePrefersReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [page, setPage] = useState(1);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [drag, setDrag] = useState<{ x: number; dx: number } | null>(null);
  const pager = useRef<HTMLOListElement>(null);

  // Fit the pages to the space available.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => {
      // The space inside the side margins, which keep the arrows clear of the pages.
      const style = getComputedStyle(el);
      const sides = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      setSize({ width: el.clientWidth - sides, height: el.clientHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const spread = size.width >= SPREAD_MIN_WIDTH;
  // Whole pixels, so a sliding page never shows a sliver of its neighbour.
  const pageHeight = Math.floor(
    spread ? Math.min(size.height, size.width / 2 / PAGE_RATIO) : Math.min(size.height, size.width / PAGE_RATIO),
  );
  const pageWidth = Math.floor(pageHeight * PAGE_RATIO);
  const lastSpread = spreadOf(count);
  const current = spreadOf(page);

  /** The pages on show: both of an open spread, or the one page on a phone. */
  const showing = spread ? [2 * current, 2 * current + 1].filter((n) => n >= 1 && n <= count) : [page];

  const goTo = useCallback(
    (target: number) => {
      if (count === 0 || turn) return;
      const to = Math.min(count, Math.max(1, target));
      const from = spreadOf(page);
      const toSpread = spreadOf(to);
      setPage(to);
      if (spread && !reduceMotion && toSpread !== from) {
        setTurn({ from, to: toSpread, dir: toSpread > from ? "forward" : "back" });
      }
    },
    [count, turn, page, spread, reduceMotion],
  );

  /** Forward or back by one spread (or one page on a phone). */
  const step = useCallback(
    (dir: 1 | -1) => {
      if (!spread) return goTo(page + dir);
      const next = current + dir;
      if (next < 0 || next > lastSpread) return;
      goTo(Math.max(1, 2 * next));
    },
    [spread, goTo, page, current, lastSpread],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      const action = {
        ArrowRight: () => step(1),
        PageDown: () => step(1),
        ArrowLeft: () => step(-1),
        PageUp: () => step(-1),
        Home: () => goTo(1),
        End: () => goTo(count),
      }[event.key];
      if (action) {
        event.preventDefault();
        action();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, goTo, count]);

  // Keep the current page number in view in the row above.
  useEffect(() => {
    const button = pager.current?.querySelector<HTMLElement>(`[data-page="${page}"]`);
    button?.scrollIntoView({ block: "nearest", inline: "center", behavior: reduceMotion ? "auto" : "smooth" });
  }, [page, reduceMotion]);

  // Swipe (touch, pen or mouse drag) to turn.
  const onPointerDown = (event: ReactPointerEvent) => {
    if (event.pointerType === "mouse" && spread) return;
    setDrag({ x: event.clientX, dx: 0 });
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    if (drag) setDrag({ x: drag.x, dx: event.clientX - drag.x });
  };
  const endDrag = () => {
    if (!drag) return;
    if (drag.dx <= -SWIPE_PX) step(1);
    else if (drag.dx >= SWIPE_PX) step(-1);
    setDrag(null);
  };

  if (failed) {
    return (
      <p role="alert" className="notice mx-auto max-w-lg">
        The report could not be shown here. Please use the download link to read it as a PDF.
      </p>
    );
  }

  const atStart = page <= 1;
  const atEnd = spread ? current >= lastSpread : page >= count;
  const leftOf = (s: number) => 2 * s;
  const rightOf = (s: number) => 2 * s + 1;
  const has = (n: number) => n >= 1 && n <= count;

  // The open book shifts by half a page so a lone cover or back page sits in the middle.
  const bookShift = (s: number) => (!has(leftOf(s)) ? -pageWidth / 2 : !has(rightOf(s)) ? pageWidth / 2 : 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <nav aria-label="Pages" className="relative z-30 mx-auto mb-6 w-full max-w-full md:mb-8">
        <ol
          ref={pager}
          className="no-scrollbar flex snap-x gap-1 overflow-x-auto px-1 py-1 sm:justify-center"
          aria-label={`${title}: ${count || "…"} pages`}
        >
          {Array.from({ length: count }, (_, i) => i + 1).map((n) => {
            const on = showing.includes(n);
            return (
              <li key={n} className="snap-center">
                <button
                  type="button"
                  data-page={n}
                  onClick={() => goTo(n)}
                  aria-current={on ? "page" : undefined}
                  aria-label={`Page ${n}`}
                  className={`flex h-9 min-w-9 items-center justify-center px-1 font-display text-sm tabular-nums transition-colors ${
                    on ? "bg-ink text-canvas" : "text-muted hover:text-ink"
                  }`}
                >
                  {String(n).padStart(2, "0")}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={atStart}
          aria-label="Previous page"
          className="viewer-arrow absolute left-2 z-20 hidden disabled:invisible md:flex"
        >
          <span aria-hidden>←</span>
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={atEnd}
          aria-label="Next page"
          className="viewer-arrow absolute right-2 z-20 hidden disabled:invisible md:flex"
        >
          <span aria-hidden>→</span>
        </button>

        <div
          ref={stage}
          className="relative flex h-full min-h-0 w-full touch-pan-y items-center justify-center md:px-16"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={() => setDrag(null)}
          onPointerLeave={endDrag}
        >
          {pageHeight > 0 && spread && (
            <Book
              pages={pages}
              count={count}
              current={current}
              turn={turn}
              width={pageWidth}
              height={pageHeight}
              shift={bookShift}
              reduceMotion={reduceMotion}
              onTurned={() => setTurn(null)}
              onPageClick={(n) => (n % 2 === 0 ? step(-1) : step(1))}
            />
          )}
          {pageHeight > 0 && !spread && (
            <div
              className="overflow-hidden shadow-[0_24px_60px_-20px_rgba(0,0,0,0.7)]"
              style={{ width: pageWidth, height: pageHeight }}
            >
              <div
                className="flex h-full"
                style={{
                  transform: `translateX(${-(page - 1) * pageWidth + (drag?.dx ?? 0)}px)`,
                  transition:
                    drag || reduceMotion ? "none" : `transform ${SLIDE_MS}ms cubic-bezier(0.22, 0.61, 0.36, 1)`,
                }}
              >
                {Array.from({ length: count }, (_, i) => (
                  <div key={i} className="h-full shrink-0" style={{ width: pageWidth }} aria-hidden={i + 1 !== page}>
                    {Math.abs(i + 1 - page) <= 2 ? <Sheet page={pages[i]} number={i + 1} count={count} /> : null}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-center gap-6 text-xs text-muted md:mt-5">
        {/* On a phone the arrows sit here, under the page, clear of the reading. */}
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={atStart}
          aria-label="Previous page"
          className="flex h-11 w-11 items-center justify-center text-base text-ink disabled:invisible md:hidden"
        >
          <span aria-hidden>←</span>
        </button>
        <p aria-live="polite" className="min-w-32 text-center">
          {count === 0
            ? "Preparing your report…"
            : spread && showing.length === 2
              ? `Pages ${showing[0]} and ${showing[1]} of ${count}`
              : `Page ${showing[0] ?? page} of ${count}`}
        </p>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={atEnd}
          aria-label="Next page"
          className="flex h-11 w-11 items-center justify-center text-base text-ink disabled:invisible md:hidden"
        >
          <span aria-hidden>→</span>
        </button>
      </div>
    </div>
  );
}

/** The open book: two pages at the spine, and the leaf that turns between spreads. */
function Book({
  pages,
  count,
  current,
  turn,
  width,
  height,
  shift,
  reduceMotion,
  onTurned,
  onPageClick,
}: {
  pages: (Page | undefined)[];
  count: number;
  current: number;
  turn: Turn | null;
  width: number;
  height: number;
  shift: (spread: number) => number;
  reduceMotion: boolean;
  onTurned: () => void;
  onPageClick: (page: number) => void;
}) {
  const has = (n: number) => n >= 1 && n <= count;
  const sheet = (n: number) => (has(n) ? <Sheet page={pages[n - 1]} number={n} count={count} /> : null);

  // During a turn, the pages underneath are the ones being uncovered.
  const left = turn ? (turn.dir === "forward" ? 2 * turn.from : 2 * turn.to) : 2 * current;
  const right = turn ? (turn.dir === "forward" ? 2 * turn.to + 1 : 2 * turn.from + 1) : 2 * current + 1;
  // The leaf: its face now, and the face it lands on.
  const front = turn ? (turn.dir === "forward" ? 2 * turn.from + 1 : 2 * turn.from) : 0;
  const back = turn ? (turn.dir === "forward" ? 2 * turn.to : 2 * turn.to + 1) : 0;

  // The book's position follows where the turn lands, so a lone cover centres smoothly.
  const x = shift(turn ? turn.to : current);

  useEffect(() => {
    if (!turn) return;
    const timer = setTimeout(onTurned, reduceMotion ? 0 : TURN_MS);
    return () => clearTimeout(timer);
  }, [turn, onTurned, reduceMotion]);

  return (
    <div
      className="book relative"
      style={{
        width: width * 2,
        height,
        transform: `translateX(${x}px)`,
        transition: reduceMotion ? "none" : `transform ${TURN_MS}ms cubic-bezier(0.645, 0.045, 0.355, 1)`,
      }}
    >
      {/* Left and right pages, with the soft shadow of the spine. */}
      {has(left) && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={() => onPageClick(left)}
          className="book-page book-page-left absolute inset-y-0 left-0 cursor-w-resize"
          style={{ width }}
        >
          {sheet(left)}
        </button>
      )}
      {has(right) && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={() => onPageClick(right)}
          className="book-page book-page-right absolute inset-y-0 right-0 cursor-e-resize"
          style={{ width }}
        >
          {sheet(right)}
        </button>
      )}

      {/* Screen readers get the spread's pages once, in reading order. */}
      <div className="sr-only">
        {[2 * current, 2 * current + 1].filter(has).map((n) => (
          <p key={n}>
            Page {n} of {count}. {pages[n - 1]?.text}
          </p>
        ))}
      </div>

      {turn && (
        <div
          aria-hidden
          className={`book-leaf absolute inset-y-0 ${turn.dir === "forward" ? "book-leaf-forward right-0" : "book-leaf-back left-0"}`}
          style={{ width, animationDuration: `${TURN_MS}ms` }}
        >
          <div className="book-face book-face-front">
            {sheet(front)}
            <span className="book-shade" style={{ animationDuration: `${TURN_MS}ms` }} />
          </div>
          <div className="book-face book-face-back">
            {sheet(back)}
            <span className="book-shade book-shade-back" style={{ animationDuration: `${TURN_MS}ms` }} />
          </div>
        </div>
      )}
    </div>
  );
}
