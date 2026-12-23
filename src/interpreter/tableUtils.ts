import { LanguageError } from "./errors.js";
import type { DictEntry, RuntimeValue, TableData } from "./types.js";

function fmtCell(val: RuntimeValue): string {
  if (val.type === "nothing") return "";
  if (val.type === "str") return val.value;
  if (val.type === "bool") return val.value ? "True" : "False";
  if (val.type === "float") return val.displayValue;
  return val.displayValue;
}

export function formatTableText(tbl: TableData): string {
  if (tbl.columns.length === 0) return "(empty table)";
  const colWidths = tbl.columns.map((c) => c.length);
  const strRows: string[][] = tbl.rows.map((row) =>
    tbl.columns.map((_, ci) => {
      const s = row[ci] ? fmtCell(row[ci]) : "nothing";
      const display = s === "" && row[ci]?.type === "nothing" ? "nothing" : s;
      if (display.length > colWidths[ci]) colWidths[ci] = display.length;
      return display;
    }),
  );
  const sep = `+${colWidths.map((w) => "-".repeat(w + 2)).join("+")}+`;
  const lines: string[] = [
    sep,
    `|${tbl.columns.map((c, ci) => ` ${c.padEnd(colWidths[ci])} `).join("|")}|`,
    sep,
  ];
  for (const r of strRows) {
    lines.push(`|${r.map((cell, ci) => ` ${cell.padEnd(colWidths[ci])} `).join("|")}|`);
  }
  lines.push(sep);
  return lines.join("\n");
}

function parseAutoCell(raw: string): RuntimeValue {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed.toLowerCase() === "na" || trimmed.toLowerCase() === "n/a" || trimmed.toLowerCase() === "null") {
    return { type: "nothing", value: null, displayValue: "nothing" };
  }
  if (/^-?\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return { type: "int", value: n === 0 ? 0 : n, displayValue: String(n === 0 ? 0 : n) };
  }
  if (/^-?\d+\.\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    const clean = n === 0 ? 0 : n;
    return { type: "float", value: clean, displayValue: trimmed };
  }
  return { type: "str", value: trimmed, displayValue: trimmed };
}

export function parseCsvToTable(csvText: string, line: number): TableData {
  const normalized = csvText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let curRow: string[] = [];
  let curField = "";
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          curField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        curField += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      curRow.push(curField);
      curField = "";
    } else if (ch === "\n") {
      curRow.push(curField);
      curField = "";
      if (curRow.length > 1 || curRow[0].trim() !== "") rows.push(curRow);
      curRow = [];
    } else {
      curField += ch;
    }
  }
  curRow.push(curField);
  if (curRow.length > 1 || curRow[0].trim() !== "") rows.push(curRow);

  if (rows.length === 0) {
    throw new LanguageError("CSV file is empty.", line, "Evaluator");
  }
  const columns = rows[0].map((h) => h.trim());
  const dataRows: RuntimeValue[][] = rows.slice(1).map((r) =>
    columns.map((_, ci) => parseAutoCell(r[ci] ?? "")),
  );
  return { columns, rows: dataRows };
}

export function tableToCsv(tbl: TableData): string {
  const esc = (s: string): string =>
    /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  const header = tbl.columns.map(esc).join(",");
  const body = tbl.rows.map((row) =>
    tbl.columns.map((_, ci) => esc(row[ci] ? fmtCell(row[ci]) : "")).join(","),
  );
  return [header, ...body].join("\n");
}

export function getSampleDataset(name: string, line: number): TableData {
  const key = name.trim().toLowerCase();
  if (key === "iris") {
    return parseCsvToTable(
      [
        "sepalLength,sepalWidth,petalLength,petalWidth,species",
        "5.1,3.5,1.4,0.2,setosa",
        "4.9,3.0,1.4,0.2,setosa",
        "6.2,2.9,4.3,1.3,versicolor",
        "5.7,2.8,4.1,1.3,versicolor",
        "6.3,3.3,6.0,2.5,virginica",
        "7.1,3.0,5.9,2.1,virginica",
      ].join("\n"),
      line,
    );
  }
  if (key === "grades") {
    return parseCsvToTable(
      [
        "name,subject,score,city",
        "Asha,Math,92,Delhi",
        "Ravi,Math,78,Mumbai",
        "Maya,Science,88,Delhi",
        "Leo,Science,65,Pune",
        "Zoe,Math,95,Mumbai",
        "Sam,Science,81,Pune",
      ].join("\n"),
      line,
    );
  }
  if (key === "cities") {
    return parseCsvToTable(
      [
        "city,population,temp,area",
        "Delhi,19000,32,1484",
        "Mumbai,12400,29,603",
        "Pune,3100,25,331",
        "Jaipur,3000,33,467",
        "Kochi,2100,28,94",
      ].join("\n"),
      line,
    );
  }
  throw new LanguageError(
    `Unknown sample dataset '${name}'. Available samples: "iris", "grades", "cities".`,
    line,
    "Evaluator",
    "notFound",
  );
}

export function tableFromDictList(items: RuntimeValue[], line: number): TableData {
  const columns: string[] = [];
  const colSet = new Set<string>();
  const dicts: DictEntry[][] = [];
  for (const it of items) {
    if (it.type !== "dict") {
      throw new LanguageError("'table from [list]' expects a list of dictionaries.", line, "Evaluator", "type");
    }
    dicts.push(it.value);
    for (const entry of it.value) {
      const k = String(entry.key.value);
      if (!colSet.has(k)) {
        colSet.add(k);
        columns.push(k);
      }
    }
  }
  const rows: RuntimeValue[][] = dicts.map((d) =>
    columns.map((col) => {
      const found = d.find((e) => String(e.key.value) === col);
      return found ? found.value : { type: "nothing", value: null, displayValue: "nothing" };
    }),
  );
  return { columns, rows };
}

export function rowToDict(tbl: TableData, rowIdx: number): Extract<RuntimeValue, { type: "dict" }> {
  const row = tbl.rows[rowIdx];
  const entries: DictEntry[] = tbl.columns.map((col, ci) => ({
    keyKey: `s:${col}`,
    key: { type: "str", value: col, displayValue: col },
    value: row[ci] ?? { type: "nothing", value: null, displayValue: "nothing" },
  }));
  const disp = `{${entries.map((e) => `"${String(e.key.value)}": ${e.value.type === "str" ? `"${e.value.displayValue}"` : e.value.displayValue}`).join(", ")}}`;
  return { type: "dict", value: entries, displayValue: disp };
}

export function getTableColIndex(tbl: TableData, colName: string, line: number): number {
  const idx = tbl.columns.indexOf(colName);
  if (idx === -1) {
    throw new LanguageError(`Column '${colName}' not found in table (available: ${tbl.columns.join(", ")}).`, line, "Evaluator", "notFound");
  }
  return idx;
}

export function makeTableValue(tbl: TableData): Extract<RuntimeValue, { type: "table" }> {
  return { type: "table", value: tbl, displayValue: formatTableText(tbl) };
}

export function describeTable(tbl: TableData): TableData {
  const cols = ["column", "count", "missing", "mean", "min", "max"];
  const rows: RuntimeValue[][] = [];
  for (let ci = 0; ci < tbl.columns.length; ci++) {
    const colName = tbl.columns[ci];
    let missing = 0;
    let count = 0;
    const nums: number[] = [];
    for (const r of tbl.rows) {
      const cell = r[ci];
      if (!cell || cell.type === "nothing") missing++;
      else {
        count++;
        if (cell.type === "int" || cell.type === "float") nums.push(cell.value);
      }
    }
    const fmtNum = (n: number): RuntimeValue => {
      const rounded = Math.round(n * 100) / 100;
      const isInt = Number.isInteger(rounded);
      return { type: isInt ? "int" : "float", value: rounded, displayValue: isInt ? String(rounded) : rounded.toFixed(2) };
    };
    rows.push([
      { type: "str", value: colName, displayValue: colName },
      { type: "int", value: count, displayValue: String(count) },
      { type: "int", value: missing, displayValue: String(missing) },
      nums.length > 0 ? fmtNum(nums.reduce((a, b) => a + b, 0) / nums.length) : { type: "nothing", value: null, displayValue: "nothing" },
      nums.length > 0 ? fmtNum(Math.min(...nums)) : { type: "nothing", value: null, displayValue: "nothing" },
      nums.length > 0 ? fmtNum(Math.max(...nums)) : { type: "nothing", value: null, displayValue: "nothing" },
    ]);
  }
  return { columns: cols, rows };
}

export function computeAggregate(
  agg: "average" | "sum" | "count" | "smallest" | "largest" | "median",
  values: RuntimeValue[],
  line: number,
): RuntimeValue {
  if (agg === "count") {
    const n = values.filter((v) => v.type !== "nothing").length;
    return { type: "int", value: n, displayValue: String(n) };
  }
  const nums = values
    .filter((v): v is { type: "int" | "float"; value: number; displayValue: string } => v.type === "int" || v.type === "float")
    .map((v) => v.value);
  if (nums.length === 0) return { type: "nothing", value: null, displayValue: "nothing" };
  let res = 0;
  if (agg === "sum") res = nums.reduce((a, b) => a + b, 0);
  else if (agg === "average") res = nums.reduce((a, b) => a + b, 0) / nums.length;
  else if (agg === "smallest") res = Math.min(...nums);
  else if (agg === "largest") res = Math.max(...nums);
  else if (agg === "median") {
    nums.sort((a, b) => a - b);
    const mid = Math.floor(nums.length / 2);
    res = nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  } else {
    throw new LanguageError(`Unsupported aggregation '${String(agg)}'.`, line, "Evaluator");
  }
  const clean = Math.round(res * 10000) / 10000;
  const isInt = Number.isInteger(clean);
  return { type: isInt ? "int" : "float", value: clean, displayValue: isInt ? String(clean) : String(clean) };
}
