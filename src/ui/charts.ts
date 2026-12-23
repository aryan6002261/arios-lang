/**
 * charts.ts — Pure SVG chart renderer (no chart library, no innerHTML).
 * Handles large datasets (10,000+ points) cleanly via fast binning / stride sampling.
 */
import type { ChartPayload } from "../interpreter/types.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const PALETTE = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16"];

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function addText(parent: SVGElement, x: number, y: number, text: string, opts: Record<string, string | number> = {}): void {
  const t = svgEl("text", { x, y, fill: "#e2e8f0", "font-size": 11, "font-family": "system-ui, sans-serif", ...opts });
  t.textContent = text;
  parent.appendChild(t);
}

function downsamplePair(xs: number[], ys: number[], maxPoints = 1200): { xs: number[]; ys: number[] } {
  if (xs.length <= maxPoints) return { xs, ys };
  const stride = Math.ceil(xs.length / maxPoints);
  const outX: number[] = [];
  const outY: number[] = [];
  for (let i = 0; i < xs.length; i += stride) {
    outX.push(xs[i]);
    outY.push(ys[i]);
  }
  if (outX[outX.length - 1] !== xs[xs.length - 1]) {
    outX.push(xs[xs.length - 1]);
    outY.push(ys[ys.length - 1]);
  }
  return { xs: outX, ys: outY };
}

function quantile(sorted: number[], p: number): number {
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function renderChartElement(payload: ChartPayload): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "arios-chart-card my-2 p-2 rounded border border-secondary-subtle";

  const W = 540;
  const H = 300;
  const padL = 52;
  const padR = 20;
  const padT = payload.title ? 34 : 18;
  const padB = payload.xLabel ? 46 : 32;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const accent = payload.color || "#38bdf8";

  const svg = svgEl("svg", {
    viewBox: `0 0 ${W} ${H}`,
    width: "100%",
    height: "auto",
    role: "img",
    "aria-label": payload.title || payload.kind,
    class: "arios-chart-svg",
  });
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: W, height: H, rx: 8, fill: "#0f172a" }));

  if (payload.title) {
    addText(svg, W / 2, 20, payload.title, { "text-anchor": "middle", "font-size": 14, "font-weight": "700", fill: "#f8fafc" });
  }
  if (payload.xLabel) {
    addText(svg, padL + plotW / 2, H - 10, payload.xLabel, { "text-anchor": "middle", "font-size": 11, fill: "#cbd5e1" });
  }
  if (payload.yLabel) {
    const yl = svgEl("text", {
      x: 16,
      y: padT + plotH / 2,
      fill: "#cbd5e1",
      "font-size": 11,
      "text-anchor": "middle",
      "font-family": "system-ui, sans-serif",
      transform: `rotate(-90 16 ${padT + plotH / 2})`,
    });
    yl.textContent = payload.yLabel;
    svg.appendChild(yl);
  }

  const drawAxes = (): void => {
    svg.appendChild(svgEl("line", { x1: padL, y1: padT, x2: padL, y2: padT + plotH, stroke: "#475569", "stroke-width": 1 }));
    svg.appendChild(svgEl("line", { x1: padL, y1: padT + plotH, x2: padL + plotW, y2: padT + plotH, stroke: "#475569", "stroke-width": 1 }));
  };

  if (payload.kind === "bar") {
    drawAxes();
    const vals = payload.values ?? [];
    const labels = payload.labels ?? vals.map((_, i) => String(i + 1));
    const maxV = Math.max(1e-9, ...vals.map((v) => Math.max(0, v)));
    const barSlot = plotW / Math.max(1, vals.length);
    const barW = Math.max(2, barSlot * 0.68);
    const labelStep = Math.max(1, Math.ceil(vals.length / 14));
    for (let i = 0; i < vals.length; i++) {
      const h = (Math.max(0, vals[i]) / maxV) * plotH;
      const x = padL + i * barSlot + (barSlot - barW) / 2;
      const y = padT + plotH - h;
      svg.appendChild(svgEl("rect", { x, y, width: barW, height: h, rx: 2, fill: payload.color || PALETTE[i % PALETTE.length] }));
      if (i % labelStep === 0) {
        addText(svg, x + barW / 2, padT + plotH + 14, labels[i].slice(0, 10), { "text-anchor": "middle", "font-size": 10 });
      }
    }
    addText(svg, padL - 6, padT + 6, String(Math.round(maxV * 100) / 100), { "text-anchor": "end", "font-size": 10 });
    addText(svg, padL - 6, padT + plotH, "0", { "text-anchor": "end", "font-size": 10 });
  } else if (payload.kind === "pie") {
    const vals = (payload.values ?? []).map((v) => Math.max(0, v));
    const labels = payload.labels ?? vals.map((_, i) => String(i + 1));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const cx = padL + plotW * 0.36;
    const cy = padT + plotH / 2;
    const r = Math.min(plotW * 0.32, plotH * 0.44);
    let angle = -Math.PI / 2;
    for (let i = 0; i < vals.length; i++) {
      const slice = (vals[i] / total) * Math.PI * 2;
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      const x2 = cx + r * Math.cos(angle + slice);
      const y2 = cy + r * Math.sin(angle + slice);
      const large = slice > Math.PI ? 1 : 0;
      const fill = PALETTE[i % PALETTE.length];
      if (vals.length === 1 || slice >= Math.PI * 2 - 1e-6) {
        svg.appendChild(svgEl("circle", { cx, cy, r, fill }));
      } else {
        const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
        svg.appendChild(svgEl("path", { d, fill, stroke: "#0f172a", "stroke-width": 1.5 }));
      }
      if (i < 10) {
        const lx = padL + plotW * 0.72;
        const ly = padT + 18 + i * 18;
        svg.appendChild(svgEl("rect", { x: lx, y: ly - 9, width: 10, height: 10, rx: 2, fill }));
        addText(svg, lx + 15, ly, `${labels[i].slice(0, 12)} (${Math.round((vals[i] / total) * 100)}%)`, { "font-size": 10 });
      }
      angle += slice;
    }
  } else if (payload.kind === "histogram") {
    drawAxes();
    const nums = payload.values ?? [];
    const binCount = Math.max(1, Math.min(60, payload.bins ?? Math.round(Math.sqrt(nums.length)) ?? 5));
    const minV = Math.min(...nums);
    const maxV = Math.max(...nums);
    const span = maxV - minV || 1;
    const counts = new Array<number>(binCount).fill(0);
    for (const n of nums) {
      const bi = Math.min(binCount - 1, Math.floor(((n - minV) / span) * binCount));
      counts[bi]++;
    }
    const maxC = Math.max(1, ...counts);
    const bw = plotW / binCount;
    for (let i = 0; i < binCount; i++) {
      const h = (counts[i] / maxC) * plotH;
      svg.appendChild(svgEl("rect", {
        x: padL + i * bw + 1,
        y: padT + plotH - h,
        width: Math.max(1, bw - 2),
        height: h,
        fill: accent,
      }));
    }
    addText(svg, padL, padT + plotH + 14, String(Math.round(minV * 100) / 100), { "font-size": 10 });
    addText(svg, padL + plotW, padT + plotH + 14, String(Math.round(maxV * 100) / 100), { "text-anchor": "end", "font-size": 10 });
    addText(svg, padL - 6, padT + 6, String(maxC), { "text-anchor": "end", "font-size": 10 });
    addText(svg, padL - 6, padT + plotH, "0", { "text-anchor": "end", "font-size": 10 });
  } else if (payload.kind === "line" || payload.kind === "scatter") {
    drawAxes();
    const rawX = payload.xs ?? (payload.values ?? []).map((_, i) => i + 1);
    const rawY = payload.ys ?? payload.values ?? [];
    const { xs, ys } = downsamplePair(rawX, rawY, payload.kind === "line" ? 1000 : 1200);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = maxX - minX || 1;
    const spanY = maxY - minY || 1;
    const sx = (x: number): number => padL + ((x - minX) / spanX) * plotW;
    const sy = (y: number): number => padT + plotH - ((y - minY) / spanY) * plotH;
    if (payload.kind === "line") {
      const pts = xs.map((x, i) => `${sx(x).toFixed(1)},${sy(ys[i]).toFixed(1)}`).join(" ");
      svg.appendChild(svgEl("polyline", { points: pts, fill: "none", stroke: accent, "stroke-width": 2 }));
    } else {
      for (let i = 0; i < xs.length; i++) {
        svg.appendChild(svgEl("circle", { cx: sx(xs[i]).toFixed(1), cy: sy(ys[i]).toFixed(1), r: xs.length > 400 ? 1.8 : 3.2, fill: accent, opacity: 0.85 }));
      }
    }
    addText(svg, padL, padT + plotH + 14, String(Math.round(minX * 100) / 100), { "font-size": 10 });
    addText(svg, padL + plotW, padT + plotH + 14, String(Math.round(maxX * 100) / 100), { "text-anchor": "end", "font-size": 10 });
    addText(svg, padL - 6, padT + 6, String(Math.round(maxY * 100) / 100), { "text-anchor": "end", "font-size": 10 });
    addText(svg, padL - 6, padT + plotH, String(Math.round(minY * 100) / 100), { "text-anchor": "end", "font-size": 10 });
  } else if (payload.kind === "boxplot") {
    drawAxes();
    const sorted = [...(payload.values ?? [])].sort((a, b) => a - b);
    const minV = sorted[0];
    const maxV = sorted[sorted.length - 1];
    const q1 = quantile(sorted, 0.25);
    const med = quantile(sorted, 0.5);
    const q3 = quantile(sorted, 0.75);
    const span = maxV - minV || 1;
    const sx = (v: number): number => padL + 20 + ((v - minV) / span) * (plotW - 40);
    const cy = padT + plotH / 2;
    svg.appendChild(svgEl("line", { x1: sx(minV), y1: cy, x2: sx(maxV), y2: cy, stroke: "#cbd5e1", "stroke-width": 2 }));
    svg.appendChild(svgEl("line", { x1: sx(minV), y1: cy - 18, x2: sx(minV), y2: cy + 18, stroke: "#cbd5e1", "stroke-width": 2 }));
    svg.appendChild(svgEl("line", { x1: sx(maxV), y1: cy - 18, x2: sx(maxV), y2: cy + 18, stroke: "#cbd5e1", "stroke-width": 2 }));
    svg.appendChild(svgEl("rect", { x: sx(q1), y: cy - 30, width: Math.max(2, sx(q3) - sx(q1)), height: 60, fill: accent, opacity: 0.75, stroke: "#f8fafc", "stroke-width": 1.5 }));
    svg.appendChild(svgEl("line", { x1: sx(med), y1: cy - 30, x2: sx(med), y2: cy + 30, stroke: "#facc15", "stroke-width": 3 }));
    addText(svg, sx(minV), cy + 36, `min ${Math.round(minV * 100) / 100}`, { "text-anchor": "middle", "font-size": 10 });
    addText(svg, sx(med), cy - 38, `med ${Math.round(med * 100) / 100}`, { "text-anchor": "middle", "font-size": 10, fill: "#fde047" });
    addText(svg, sx(maxV), cy + 36, `max ${Math.round(maxV * 100) / 100}`, { "text-anchor": "middle", "font-size": 10 });
  } else if (payload.kind === "heatmap") {
    const matrix = payload.matrix ?? [];
    const rCount = matrix.length;
    const cCount = Math.max(1, ...matrix.map((r) => r.length));
    const flat = matrix.flat();
    const minV = Math.min(...flat);
    const maxV = Math.max(...flat);
    const span = maxV - minV || 1;
    const cw = plotW / cCount;
    const ch = plotH / Math.max(1, rCount);
    for (let r = 0; r < rCount; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        const t = (matrix[r][c] - minV) / span;
        const red = Math.round(30 + t * 210);
        const green = Math.round(64 + (1 - Math.abs(t - 0.5) * 2) * 110);
        const blue = Math.round(220 - t * 180);
        svg.appendChild(svgEl("rect", {
          x: padL + c * cw,
          y: padT + r * ch,
          width: Math.max(1, cw - 1),
          height: Math.max(1, ch - 1),
          fill: `rgb(${red},${green},${blue})`,
        }));
      }
    }
  }

  wrap.appendChild(svg);

  const actions = document.createElement("div");
  actions.className = "d-flex justify-content-end mt-1";
  const dlBtn = document.createElement("button");
  dlBtn.type = "button";
  dlBtn.className = "btn btn-outline-light btn-sm py-0 px-2";
  dlBtn.textContent = "Download image";
  dlBtn.addEventListener("click", () => {
    const serializer = new XMLSerializer();
    const svgText = serializer.serializeToString(svg);
    const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(payload.title || payload.kind).replace(/[^a-zA-Z0-9_-]+/g, "_")}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  actions.appendChild(dlBtn);
  wrap.appendChild(actions);

  return wrap;
}
