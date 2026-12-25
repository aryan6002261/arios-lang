import "bootstrap/dist/css/bootstrap.min.css";
import { EXAMPLES } from "./examples.js";

interface GalleryMeta {
  key: string;
  title: string;
  description: string;
  tags: string[];
}

function inferTags(key: string, code: string): string[] {
  const tags: string[] = [];
  const k = key.toLowerCase();
  if (k.startsWith("err")) tags.push("errors");
  if (/class |trait |bank|shape|vector|animal|ticket/.test(k + " " + code)) tags.push("classes");
  if (/list|grid|slice|shuffle|chunk|rotate|word/.test(k)) tags.push("lists");
  if (/chart|csv|table|iris|inventory/.test(k)) tags.push("charts");
  if (/game|bounce|piano|ball|calc|choose/.test(k)) tags.push("games");
  if (/stack|queue|graph|tree|trie|heap|dsa|bracket/.test(k)) tags.push("data structures");
  if (/basic|hello|math|put|input|loop|func|if|backtick|underscore|oneline/.test(k)) tags.push("beginner");
  if (tags.length === 0) tags.push("general");
  return tags;
}

function prettyTitle(key: string): string {
  return key
    .replace(/^err/, "Error Demo: ")
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

const ITEMS: GalleryMeta[] = Object.entries(EXAMPLES).map(([key, code]) => {
  const firstComment = code.split("\n")[0]?.match(/^<--\s*(.+?)\s*-->$/)?.[1] ?? "Interactive Arios example.";
  return {
    key,
    title: prettyTitle(key),
    description: firstComment,
    tags: inferTags(key, code),
  };
});

const ALL_TAGS = ["all", ...Array.from(new Set(ITEMS.flatMap((i) => i.tags))).sort()];
let activeTag = "all";

const searchEl = document.getElementById("gallery-search") as HTMLInputElement | null;
const tagsEl = document.getElementById("gallery-tags");
const gridEl = document.getElementById("gallery-grid");

function renderTags(): void {
  if (!tagsEl) return;
  const frag = document.createDocumentFragment();
  for (const tag of ALL_TAGS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = tag === activeTag ? "btn btn-primary btn-sm" : "btn btn-outline-secondary btn-sm";
    btn.textContent = tag;
    btn.addEventListener("click", () => {
      activeTag = tag;
      renderTags();
      renderGrid();
    });
    frag.appendChild(btn);
  }
  tagsEl.replaceChildren(frag);
}

function renderGrid(): void {
  if (!gridEl) return;
  const q = (searchEl?.value ?? "").trim().toLowerCase();
  const frag = document.createDocumentFragment();
  for (const item of ITEMS) {
    if (activeTag !== "all" && !item.tags.includes(activeTag)) continue;
    if (q && !`${item.title} ${item.description} ${item.tags.join(" ")}`.toLowerCase().includes(q)) continue;
    const col = document.createElement("div");
    col.className = "col-12 col-md-6 col-lg-4";
    const card = document.createElement("section");
    card.className = "card shadow-sm h-100";
    const body = document.createElement("div");
    body.className = "card-body d-flex flex-column";
    const title = document.createElement("h2");
    title.className = "h6 fw-bold mb-1";
    title.textContent = item.title;
    const desc = document.createElement("p");
    desc.className = "small text-body-secondary flex-grow-1 mb-2";
    desc.textContent = item.description;
    const foot = document.createElement("div");
    foot.className = "d-flex flex-wrap justify-content-between align-items-center gap-1";
    const tagRow = document.createElement("div");
    tagRow.className = "d-flex flex-wrap gap-1";
    for (const t of item.tags) {
      const b = document.createElement("span");
      b.className = "badge text-bg-light border";
      b.textContent = t;
      tagRow.appendChild(b);
    }
    const link = document.createElement("a");
    link.className = "btn btn-outline-primary btn-sm";
    link.textContent = "Run this";
    link.href = `index.html?example=${encodeURIComponent(item.key)}`;
    foot.append(tagRow, link);
    body.append(title, desc, foot);
    card.appendChild(body);
    col.appendChild(card);
    frag.appendChild(col);
  }
  gridEl.replaceChildren(frag);
}

searchEl?.addEventListener("input", renderGrid);
renderTags();
renderGrid();
