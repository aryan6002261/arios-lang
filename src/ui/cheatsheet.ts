import "bootstrap/dist/css/bootstrap.min.css";
import { KEYWORD_DOCS } from "./keywordDocs.js";

document.getElementById("print-btn")?.addEventListener("click", () => window.print());

const grid = document.getElementById("cheatsheet-grid");
if (grid) {
  const byCat = new Map<string, typeof KEYWORD_DOCS>();
  for (const doc of KEYWORD_DOCS) {
    const list = byCat.get(doc.category) ?? [];
    list.push(doc);
    byCat.set(doc.category, list);
  }

  for (const [category, items] of byCat.entries()) {
    const col = document.createElement("div");
    col.className = "col-12 col-md-6 col-lg-4";
    const card = document.createElement("section");
    card.className = "card h-100 border";
    const header = document.createElement("div");
    header.className = "card-header py-1 px-2 fw-semibold small bg-light";
    header.textContent = category;
    const body = document.createElement("div");
    body.className = "card-body p-2";
    const ul = document.createElement("ul");
    ul.className = "list-unstyled mb-0 small";
    for (const item of items) {
      const li = document.createElement("li");
      li.className = "mb-1";
      const code = document.createElement("code");
      code.textContent = item.name;
      li.appendChild(code);
      if (item.group) {
        const badge = document.createElement("span");
        badge.className = "badge text-bg-light border ms-1";
        badge.textContent = `use ${item.group}`;
        li.appendChild(badge);
      }
      const desc = document.createElement("span");
      desc.className = "text-body-secondary";
      desc.textContent = ` — ${item.description}`;
      li.appendChild(desc);
      ul.appendChild(li);
    }
    body.appendChild(ul);
    card.append(header, body);
    col.appendChild(card);
    grid.appendChild(col);
  }
}
