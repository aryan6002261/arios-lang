import "bootstrap/dist/css/bootstrap.min.css";
import { encodeCodeForUrl } from "./compression.js";
import { LESSONS } from "./tutorialData.js";

function renderTutorialPage(): void {
  const tocList = document.getElementById("toc-list");
  const container = document.getElementById("lessons-container");
  if (!tocList || !container) return;

  const tocFrag = document.createDocumentFragment();
  const cardsFrag = document.createDocumentFragment();

  LESSONS.forEach((lesson, idx) => {
    const num = idx + 1;

    const tocLink = document.createElement("a");
    tocLink.href = `#lesson-${lesson.id}`;
    tocLink.className = "btn btn-outline-secondary btn-sm";
    tocLink.textContent = `${num}. ${lesson.title}`;
    tocFrag.appendChild(tocLink);

    const card = document.createElement("section");
    card.className = "card shadow-sm";
    card.id = `lesson-${lesson.id}`;

    const header = document.createElement("div");
    header.className = "card-header bg-white d-flex flex-wrap align-items-center justify-content-between gap-2 py-2";

    const titleWrap = document.createElement("div");
    titleWrap.className = "d-flex align-items-center gap-2";

    const badge = document.createElement("span");
    badge.className = "badge text-bg-primary";
    badge.textContent = String(num);

    const heading = document.createElement("h2");
    heading.className = "h6 mb-0 fw-semibold";
    heading.textContent = lesson.title;

    titleWrap.appendChild(badge);
    titleWrap.appendChild(heading);

    const tryBtn = document.createElement("a");
    tryBtn.href = `index.html#try=${encodeCodeForUrl(lesson.code)}`;
    tryBtn.className = "btn btn-success btn-sm px-3";
    tryBtn.textContent = "Try it";

    header.appendChild(titleWrap);
    header.appendChild(tryBtn);

    const body = document.createElement("div");
    body.className = "card-body";

    const para = document.createElement("p");
    para.className = "small mb-2";
    para.textContent = lesson.explanation;

    const pre = document.createElement("pre");
    pre.className = "lesson-code mb-0";
    const codeEl = document.createElement("code");
    codeEl.textContent = lesson.code;
    pre.appendChild(codeEl);

    body.appendChild(para);
    body.appendChild(pre);

    card.appendChild(header);
    card.appendChild(body);
    cardsFrag.appendChild(card);
  });

  tocList.replaceChildren(tocFrag);
  container.replaceChildren(cardsFrag);
}

renderTutorialPage();
