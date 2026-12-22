export const HIGHLIGHT_KEYWORDS = new Set<string>([
  "True", "False", "if", "then", "else", "return", "while", "for", "from", "to", "do",
  "stop", "skip", "put", "get", "until", "try", "fail", "error", "in", "import", "delete",
  "and", "or", "not", "xor", "nand", "nor", "xnor", "is",
  "add", "remove", "replace", "swap", "find", "count", "clear", "first", "last", "empty",
  "slice", "step", "take", "each", "where", "give", "flatten", "transpose", "column",
  "unique", "join", "split", "zip", "any", "all", "even", "odd", "prime", "between",
  "gcd", "factorial", "digits", "of", "at", "with", "by", "as",
  "length", "sum", "average", "smallest", "largest", "absolute", "value",
  "sort", "sorted", "reverse", "reversed", "numbers", "random", "integer", "number",
  "round", "places", "place", "square", "root", "squared",
  "new", "set", "list", "dictionary", "union", "intersection", "difference", "symmetric",
  "subset", "superset", "disjoint", "keys", "values", "pairs", "otherwise", "merge",
]);

export const HIGHLIGHT_BUILTINS = new Set<string>([
  "int", "float", "str", "bool", "min", "max", "abs", "input", "print",
  "len", "append", "sort", "reverse", "sum", "avg", "range", "randint", "random",
]);

function appendToken(frag: DocumentFragment, text: string, className: string): void {
  if (!className) {
    frag.appendChild(document.createTextNode(text));
    return;
  }
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  frag.appendChild(span);
}

export function renderHighlightedCode(src: string, layer: HTMLElement): void {
  const frag = document.createDocumentFragment();
  let i = 0;

  while (i < src.length) {
    if (src.slice(i, i + 4) === "\\<--") {
      appendToken(frag, "\\<--", "tok-op");
      i += 4;
      continue;
    }

    if (
      src.slice(i, i + 3) === "<--" &&
      (i === 0 || src[i - 1] === "\n" || src[i - 1] === " " || src[i - 1] === "\t")
    ) {
      const end = src.indexOf("-->", i + 3);
      const stop = end === -1 ? src.length : end + 3;
      appendToken(frag, src.slice(i, stop), "tok-comment");
      i = stop;
      continue;
    }

    const ch = src[i];
    if (ch === "\\" && i + 1 < src.length && src[i + 1] !== "\n") {
      const kwMatch = /^[A-Za-z][A-Za-z0-9]*/.exec(src.slice(i + 1));
      if (kwMatch && HIGHLIGHT_KEYWORDS.has(kwMatch[0])) {
        appendToken(frag, `\\${kwMatch[0]}`, "tok-str");
        i += 1 + kwMatch[0].length;
        continue;
      }
      appendToken(frag, src.slice(i, i + 2), "tok-op");
      i += 2;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      while (j < src.length && src[j] !== "\n") {
        if (src[j] === "\\" && j + 1 < src.length) {
          j += 2;
          continue;
        }
        if (src[j] === q) {
          j++;
          break;
        }
        j++;
      }
      appendToken(frag, src.slice(i, j), "tok-str");
      i = j;
      continue;
    }

    if (ch >= "0" && ch <= "9") {
      let j = i;
      while (j < src.length && ((src[j] >= "0" && src[j] <= "9") || src[j] === ".")) j++;
      appendToken(frag, src.slice(i, j), "tok-num");
      i = j;
      continue;
    }

    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      let j = i;
      while (
        j < src.length &&
        ((src[j] >= "a" && src[j] <= "z") ||
          (src[j] >= "A" && src[j] <= "Z") ||
          (src[j] >= "0" && src[j] <= "9") ||
          src[j] === "_")
      ) {
        j++;
      }
      const word = src.slice(i, j);
      let k = j;
      while (src[k] === " " || src[k] === "\t") k++;

      if (HIGHLIGHT_KEYWORDS.has(word)) appendToken(frag, word, "tok-kw");
      else if (HIGHLIGHT_BUILTINS.has(word) || src[k] === "(") appendToken(frag, word, "tok-fn");
      else appendToken(frag, word, "tok-var");
      i = j;
      continue;
    }

    if ("+-*/%=<>!&|^@#;:{}()[]".includes(ch)) {
      appendToken(frag, ch, "tok-op");
      i++;
      continue;
    }

    appendToken(frag, ch, "");
    i++;
  }

  if (src.endsWith("\n")) frag.appendChild(document.createTextNode("\n"));
  layer.replaceChildren(frag);
}
