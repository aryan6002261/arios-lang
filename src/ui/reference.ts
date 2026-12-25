import "bootstrap/dist/css/bootstrap.min.css";
import { KEYWORD_DOCS } from "./keywordDocs.js";

document.getElementById("print-btn")?.addEventListener("click", () => window.print());

const listEl = document.getElementById("ref-list");
const searchEl = document.getElementById("ref-search") as HTMLInputElement | null;

function render(query: string): void {
  if (!listEl) return;
  const q = query.trim().toLowerCase();
  const frag = document.createDocumentFragment();
  for (const doc of KEYWORD_DOCS) {
    if (q && !`${doc.name} ${doc.category} ${doc.description} ${doc.syntax}`.toLowerCase().includes(q)) continue;
    const card = document.createElement("section");
    card.className = "card border";
    const body = document.createElement("div");
    body.className = "card-body py-2 px-3 small";
    const top = document.createElement("div");
    top.className = "d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1";
    const title = document.createElement("code");
    title.className = "fw-bold fs-6";
    title.textContent = doc.name;
    const meta = document.createElement("span");
    meta.className = "badge text-bg-light border";
    meta.textContent = doc.group ? `${doc.category} (use ${doc.group})` : doc.category;
    top.append(title, meta);
    const desc = document.createElement("p");
    desc.className = "mb-1";
    desc.textContent = doc.description;
    const syn = document.createElement("div");
    syn.className = "text-body-secondary font-monospace mb-1";
    syn.textContent = `Syntax: ${doc.syntax}`;
    const ex = document.createElement("pre");
    ex.className = "bg-light border rounded p-2 mb-0 font-monospace small";
    ex.textContent = doc.example;
    body.append(top, desc, syn, ex);
    card.appendChild(body);
    frag.appendChild(card);
  }
  listEl.replaceChildren(frag);
}

searchEl?.addEventListener("input", () => render(searchEl.value));
render("");
