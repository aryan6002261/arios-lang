import "bootstrap/dist/css/bootstrap.min.css";
import { LIMIT_DOCS } from "../interpreter/limits.js";

const tbody = document.getElementById("limits-body");
if (tbody) {
  const frag = document.createDocumentFragment();
  for (const doc of LIMIT_DOCS) {
    const tr = document.createElement("tr");
    const nameTd = document.createElement("td");
    nameTd.className = "ps-3 fw-semibold";
    nameTd.textContent = doc.name;
    const valTd = document.createElement("td");
    valTd.className = "font-monospace";
    valTd.textContent = `${doc.value.toLocaleString()} ${doc.unit}`;
    const descTd = document.createElement("td");
    descTd.className = "pe-3 small text-body-secondary";
    descTd.textContent = doc.description;
    tr.append(nameTd, valTd, descTd);
    frag.appendChild(tr);
  }
  tbody.replaceChildren(frag);
}
