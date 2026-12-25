import "bootstrap/dist/css/bootstrap.min.css";

interface GuideStep {
  title: string;
  explanation: string;
  code: string;
}

const STEPS: GuideStep[] = [
  {
    title: "1. Say Hello (30 seconds)",
    explanation: "Use 'put' to print plain text directly — no quotes needed. Put expressions inside [ ].",
    code: `put Hello from Arios!\nput 2 + 3 is [2 + 3]`,
  },
  {
    title: "2. Variables & Backtick Text (1 minute)",
    explanation: "Store values with '='. Use plain \"quotes\" for literal text, or `backticks` to fill in [expressions] anywhere.",
    code: `player = "Asha"\nscore = 1_250\nmsg = \`[player] scored [score] points!\`\nput [msg]`,
  },
  {
    title: "3. Lists & Loops (1 minute)",
    explanation: "Counting starts at 1 in Arios! Loop through items with 'for each'. Use '_' to ignore a value you don't need.",
    code: `snacks = ["apple", "mango", "banana"]\nput First snack: [snacks[1]]\nfor each snack in [snacks] do put I like [snack]`,
  },
  {
    title: "4. Functions & Decisions (1 minute)",
    explanation: "Write a short function in one line or use { } for multiple lines.",
    code: `greet(name) = \`Welcome, [name]!\`\nput [greet("Leo")]\npoints = 85\nif points >= 80 then put Great job! else put Keep going!`,
  },
  {
    title: "5. Your First One-Line Class (1 minute)",
    explanation: "Bundle related data and actions with a one-line class — no braces needed for short definitions.",
    code: `class Student has name, grade ; when printed() = \`[my name]: [my grade]\`\ns = new Student("Maya", "A+")\nput [s]`,
  },
];

const container = document.getElementById("gs-steps");
if (container) {
  for (const step of STEPS) {
    const card = document.createElement("section");
    card.className = "card shadow-sm";
    const body = document.createElement("div");
    body.className = "card-body";
    const h = document.createElement("h2");
    h.className = "h5 fw-bold mb-1";
    h.textContent = step.title;
    const p = document.createElement("p");
    p.className = "text-body-secondary small mb-2";
    p.textContent = step.explanation;
    const pre = document.createElement("pre");
    pre.className = "bg-dark text-light rounded p-3 small mb-2 font-monospace";
    pre.textContent = step.code;
    const btn = document.createElement("a");
    btn.className = "btn btn-primary btn-sm";
    btn.textContent = "Try it in Playground";
    btn.href = `index.html#code=${encodeURIComponent(step.code)}`;
    body.append(h, p, pre, btn);
    card.appendChild(body);
    container.appendChild(card);
  }
}
