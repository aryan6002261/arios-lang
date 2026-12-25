import type { DsaData } from "./dsaUtils.js";
import type { BoundMethodData, ClassDef, ClassMemberAst, ObjectData, TraitDef } from "./oopUtils.js";

export type ErrorStage = "Lexer" | "Parser" | "Evaluator" | "Runtime";

export interface ErrorInfo {
  stage: ErrorStage;
  line: number;
  column?: number;
  message: string;
  sourceLine: string;
  learnMoreKey?: string;
}

export type TokenType =
  | "BOOL"
  | "RETURN"
  | "IF"
  | "ELSE"
  | "THEN"
  | "WHILE"
  | "FOR"
  | "DO"
  | "STOP"
  | "SKIP"
  | "PUT"
  | "GET"
  | "IN"
  | "IMPORT"
  | "DELETE"
  | "TRY"
  | "FAIL"
  | "ERROR_KW"
  | "AND"
  | "OR"
  | "NOT"
  | "XOR"
  | "NAND"
  | "NOR"
  | "XNOR"
  | "IS"
  | "COMPOUND_ASSIGN"
  | "ELLIPSIS"
  | "FAT_ARROW"
  | "SLASH_SLASH"
  | "STAR_STAR"
  | "PLUS_PLUS"
  | "MINUS_MINUS"
  | "AMP_AMP"
  | "PIPE_PIPE"
  | "LSHIFT"
  | "RSHIFT"
  | "EQ"
  | "NEQ"
  | "LTE"
  | "GTE"
  | "PLUS"
  | "MINUS"
  | "STAR"
  | "SLASH"
  | "PERCENT"
  | "CARET"
  | "LT"
  | "GT"
  | "EQUALS"
  | "AT"
  | "HASH"
  | "LPAREN"
  | "RPAREN"
  | "LBRACE"
  | "RBRACE"
  | "LBRACKET"
  | "RBRACKET"
  | "COMMA"
  | "COLON"
  | "SEMICOLON"
  | "DOT"
  | "NEWLINE"
  | "STRING"
  | "TEMPLATE_STRING"
  | "INT"
  | "FLOAT"
  | "IDENTIFIER"
  | "IMPORT_STMT"
  | "PUT_TEMPLATE"
  | "GET_TEMPLATE";

export type RawTemplatePart =
  | { kind: "text"; value: string }
  | { kind: "expr"; raw: string; line: number };

export interface Token {
  type: TokenType;
  value: string | number | boolean;
  raw?: string;
  line: number;
  column?: number;
  spaceBefore?: boolean;
  spaceAfter?: boolean;
  target?: string;
  parts?: RawTemplatePart[];
  noNewline?: boolean;
}

export interface DictEntry {
  keyKey: string;
  key: RuntimeValue;
  value: RuntimeValue;
}

export interface TableData {
  columns: string[];
  rows: RuntimeValue[][];
}

export type TableAggOp = "average" | "sum" | "count" | "smallest" | "largest" | "median";

export type ChartKind = "bar" | "pie" | "histogram" | "line" | "scatter" | "boxplot" | "heatmap";

export type CanvasCommand =
  | { kind: "new"; width: number; height: number }
  | { kind: "fill"; color: string }
  | { kind: "clear" }
  | { kind: "circle"; x: number; y: number; radius: number; color: string; filled: boolean }
  | { kind: "rect"; x: number; y: number; width: number; height: number; color: string; filled: boolean }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; color: string; width?: number }
  | { kind: "text"; text: string; x: number; y: number; size?: number; color: string }
  | { kind: "polygon"; points: Array<[number, number]>; color: string; filled: boolean }
  | { kind: "image"; grid: Array<Array<number | string>> };

export type SoundCommand =
  | { kind: "tone"; freq: number; duration: number }
  | { kind: "note"; note: string; duration: number }
  | { kind: "notes"; notes: string[]; tempo?: number }
  | { kind: "stop" };

export interface FormWidgetSpec {
  kind: "button" | "textbox" | "slider" | "checkbox" | "dropdown" | "label";
  label: string;
  varName?: string;
  handlerId?: number;
  min?: number;
  max?: number;
  options?: string[];
}

export interface ChartPayload {
  kind: ChartKind;
  values?: number[];
  labels?: string[];
  xs?: number[];
  ys?: number[];
  matrix?: number[][];
  bins?: number;
  title?: string;
  xLabel?: string;
  yLabel?: string;
  color?: string;
}

export type DeclaredType =
  | "integer"
  | "decimal"
  | "number"
  | "text"
  | "list"
  | "set"
  | "dictionary"
  | "table"
  | "function"
  | "truth"
  | "object"
  | string;

export interface FunctionParamSpec {
  name: string;
  defaultExpr?: ExprNode;
  isRest?: boolean;
}

export interface GeneratorState {
  id: number;
  done: boolean;
  started: boolean;
  pullNext: () => Promise<{ done: true } | { done: false; value: RuntimeValue }>;
  close: () => void;
}

export interface TimerState {
  id: number;
  kind: "after" | "every";
  cancelled: boolean;
}

export interface FunctionValueData {
  name: string;
  params: string[];
  paramSpecs?: FunctionParamSpec[];
  body: StmtNode[];
  closureScope: Scope;
  isGenerator?: boolean;
  cached?: boolean;
  line: number;
}

export type RuntimeValue =
  | { type: "int"; value: number; big?: bigint; displayValue: string }
  | { type: "float"; value: number; displayValue: string }
  | { type: "str"; value: string; displayValue: string }
  | { type: "bool"; value: boolean; displayValue: string }
  | { type: "nothing"; value: null; displayValue: string }
  | { type: "list"; value: RuntimeValue[]; displayValue: string }
  | { type: "set"; value: RuntimeValue[]; keys: Set<string>; displayValue: string }
  | { type: "dict"; value: DictEntry[]; displayValue: string }
  | { type: "table"; value: TableData; displayValue: string }
  | { type: "dsa"; value: DsaData; displayValue: string }
  | { type: "object"; value: ObjectData; displayValue: string }
  | { type: "class"; value: ClassDef; displayValue: string }
  | { type: "trait"; value: TraitDef; displayValue: string }
  | { type: "boundMethod"; value: BoundMethodData; displayValue: string }
  | { type: "function"; value: FunctionValueData; displayValue: string }
  | { type: "generator"; value: GeneratorState; displayValue: string }
  | { type: "timer"; value: TimerState; displayValue: string };

export interface VariableCell {
  name: string;
  address: number;
  type: RuntimeValue["type"];
  value: number | string | boolean | null | RuntimeValue[] | DictEntry[] | TableData | DsaData | ObjectData | ClassDef | TraitDef | BoundMethodData | FunctionValueData | GeneratorState | TimerState;
  big?: bigint;
  keys?: Set<string>;
  isConstant?: boolean;
  declaredType?: DeclaredType;
  displayValue: string;
}

export interface Scope {
  vars: Map<string, VariableCell>;
  parent: Scope | null;
  globals?: Set<string>;
}

export interface VariableSnapshot {
  name: string;
  address: number;
  type: RuntimeValue["type"];
  value: number | string | boolean | null;
  displayValue: string;
  fields?: Array<{ name: string; value: string }>;
}

export interface FunctionSnapshot {
  name: string;
  params: string[];
  line: number;
}

export interface StepInfo {
  line: number;
  variables: VariableSnapshot[];
  functions: FunctionSnapshot[];
  callStack?: string[];
  myObject?: { className: string; fields: Array<{ name: string; value: string }> };
}

export interface ProfileLineStat {
  line: number;
  hits: number;
  timeMs: number;
}

export interface TestCaseReport {
  name: string;
  ok: boolean;
  line?: number;
  expected?: string;
  actual?: string;
  message?: string;
}

export interface InputRequest {
  beforeText: string;
  afterText: string;
  varName: string;
}

export interface ImportRequest {
  target: string;
  isUrl: boolean;
  key: string;
}

export interface RunOptions {
  onOutput?: (text: string) => void;
  onOutputInline?: (text: string, newline: boolean, appendToLast: boolean) => void;
  onClearOutput?: () => void;
  onInput?: (req: InputRequest) => Promise<string>;
  onStep?: ((info: StepInfo) => Promise<void>) | null;
  onLoadImport?: ((req: ImportRequest) => Promise<string>) | null;
  onConfirmImportUrl?: ((url: string) => Promise<boolean>) | null;
  onPickCsv?: (() => Promise<string>) | null;
  onLoadCsvUrl?: ((url: string) => Promise<string>) | null;
  onSaveCsv?: ((filename: string, csvText: string) => void) | null;
  onShowChart?: ((payload: ChartPayload) => void) | null;
  breakpoints?: number[];
  enableProfiling?: boolean;
  runTestsOnly?: boolean;
  onStorageSave?: ((key: string, jsonValue: string) => Promise<void> | void) | null;
  onStorageLoad?: ((key: string) => Promise<string | null> | string | null) | null;
  onStorageDelete?: ((key: string) => Promise<void> | void) | null;
  onStorageList?: (() => Promise<string[]> | string[]) | null;
  onStorageClearAll?: (() => Promise<boolean> | boolean) | null;
  onPickTextFile?: (() => Promise<string>) | null;
  onWriteTextFile?: ((filename: string, content: string) => void) | null;
  onProfileReport?: ((stats: ProfileLineStat[]) => void) | null;
  onTestReport?: ((reports: TestCaseReport[]) => void) | null;
  onCanvasCommand?: ((cmd: CanvasCommand) => void) | null;
  onSoundCommand?: ((cmd: SoundCommand) => void) | null;
  onFormAdd?: ((spec: FormWidgetSpec) => void) | null;
  onFormClear?: (() => void) | null;
  onWaitFormEvent?: (() => Promise<{ kind: "click"; handlerId: number } | { kind: "change"; varName: string; value: string | number | boolean } | { kind: "stop" }>) | null;
  useInterpreter?: boolean;
  shouldStop?: () => boolean;
  yieldToUI?: boolean;
  practiceMode?: boolean;
}

export interface EvaluateResult {
  variables: VariableSnapshot[];
  functions: FunctionSnapshot[];
  output: string[];
  stepsUsed?: number;
  profileStats?: ProfileLineStat[];
  testReports?: TestCaseReport[];
  definedTests?: string[];
  engineUsed?: "compiler" | "interpreter";
}

export interface RunResult {
  ok: boolean;
  stopped: boolean;
  variables: VariableSnapshot[];
  functions: FunctionSnapshot[];
  output: string[];
  error: ErrorInfo | null;
  statementCount: number;
  elapsedMs?: number;
  stepsUsed?: number;
  profileStats?: ProfileLineStat[];
  testReports?: TestCaseReport[];
  definedTests?: string[];
  engineUsed?: "compiler" | "interpreter";
}

export type CompiledPutPart =
  | { kind: "text"; value: string }
  | { kind: "expr"; node: ExprNode };

export interface ComprehensionBinding {
  varName: string;
  valueVarName?: string;
  iterNode: ExprNode;
}

export type NumberPropOp =
  | "is even"
  | "is not even"
  | "is odd"
  | "is not odd"
  | "is prime"
  | "is not prime"
  | "is positive"
  | "is not positive"
  | "is negative"
  | "is not negative"
  | "is whole"
  | "is not whole"
  | "is palindrome"
  | "is not palindrome"
  | "is integer"
  | "is not integer"
  | "is decimal"
  | "is not decimal"
  | "is number"
  | "is not number"
  | "is text"
  | "is not text"
  | "is list"
  | "is not list"
  | "is set"
  | "is not set"
  | "is dictionary"
  | "is not dictionary"
  | "is function"
  | "is not function"
  | "is nothing"
  | "is not nothing";

export type BinaryCheckOp =
  | "starts with"
  | "ends with"
  | "contains"
  | "is divisible by"
  | "is not divisible by";

export type SetCheckOp =
  | "is subset of"
  | "is not subset of"
  | "is superset of"
  | "is not superset of"
  | "is disjoint from"
  | "is not disjoint from";

export type ConvertKind = "integer" | "decimal" | "text" | "truth";

export type ExprNode =
  | { type: "LITERAL"; dataType: "int" | "float"; value: number; raw: string; line: number }
  | { type: "LITERAL"; dataType: "str"; value: string; raw: string; line: number }
  | { type: "LITERAL"; dataType: "bool"; value: boolean; raw: string; line: number }
  | { type: "NOTHING_LITERAL"; line: number }
  | { type: "CONST_PI"; line: number }
  | { type: "CONST_INF"; line: number }
  | { type: "TODAY"; line: number }
  | { type: "CURRENT_TIME"; line: number }
  | { type: "LIST_LITERAL"; items: ExprNode[]; line: number }
  | { type: "SET_LITERAL"; items: ExprNode[]; line: number }
  | { type: "DICT_LITERAL"; entries: Array<{ key: ExprNode; value: ExprNode }>; line: number }
  | { type: "NEW_SET"; line: number }
  | { type: "NEW_DICT"; line: number }
  | { type: "INDEX"; target: ExprNode; index: ExprNode; line: number }
  | { type: "SLICE"; target: ExprNode; start: ExprNode | null; end: ExprNode | null; step: ExprNode | null; line: number }
  | { type: "GET"; beforeText: string; afterText: string; varName: string; convertAs?: ConvertKind; line: number }
  | { type: "ADDR_OF"; name: string; line: number }
  | { type: "DEREF"; operand: ExprNode; line: number }
  | { type: "VAR_REF"; name: string; line: number }
  | { type: "ERROR_REF"; line: number }
  | { type: "ERROR_KIND_REF"; line: number }
  | { type: "LAMBDA"; paramSpecs: FunctionParamSpec[]; body: StmtNode[]; line: number }
  | { type: "MAP_OVER"; fnNode: ExprNode; target: ExprNode; line: number }
  | { type: "FILTER_USING"; target: ExprNode; fnNode: ExprNode; line: number }
  | { type: "REDUCE_USING"; target: ExprNode; fnNode: ExprNode; initNode: ExprNode | null; line: number }
  | { type: "COUNT_WHERE_FN"; target: ExprNode; fnNode: ExprNode; line: number }
  | { type: "QUANTIFIER_FN"; quant: "any" | "all"; target: ExprNode; fnNode: ExprNode; line: number }
  | { type: "TAKE_FROM_GEN"; countNode: ExprNode; genNode: ExprNode; line: number }
  | { type: "NEXT_OF_GEN"; genNode: ExprNode; line: number }
  | { type: "AFTER_DO_EXPR"; secondsNode: ExprNode; body: StmtNode[]; line: number }
  | { type: "EVERY_DO_EXPR"; secondsNode: ExprNode; body: StmtNode[]; untilNode: ExprNode | null; line: number }
  | { type: "UNARY_NEG"; operand: ExprNode; line: number }
  | { type: "UNARY_POS"; operand: ExprNode; line: number }
  | { type: "UNARY_NOT"; operand: ExprNode; line: number }
  | { type: "SQUARED"; operand: ExprNode; line: number }
  | { type: "SQRT"; operand: ExprNode; line: number }
  | { type: "ROUND_TO"; valueNode: ExprNode; placesNode: ExprNode; line: number }
  | { type: "CONVERT_AS"; valueNode: ExprNode; kind: ConvertKind; line: number }
  | { type: "LOGIC_OP"; op: string; left: ExprNode; right: ExprNode; line: number }
  | { type: "BITWISE_OP"; op: string; left: ExprNode; right: ExprNode; line: number }
  | { type: "SET_OP"; op: "union" | "intersection" | "difference" | "symdiff"; left: ExprNode; right: ExprNode; line: number }
  | { type: "SET_CHECK"; op: SetCheckOp; left: ExprNode; right: ExprNode; line: number }
  | { type: "SHIFT_OP"; op: string; left: ExprNode; right: ExprNode; line: number }
  | { type: "BINARY_OP"; op: string; left: ExprNode; right: ExprNode; line: number }
  | { type: "COMPARE"; op: string; left: ExprNode; right: ExprNode; line: number }
  | { type: "COMPARE_CHAIN"; ops: string[]; operands: ExprNode[]; line: number }
  | { type: "NUMBER_PROP"; op: NumberPropOp; operand: ExprNode; line: number }
  | { type: "BETWEEN"; value: ExprNode; lo: ExprNode; hi: ExprNode; line: number }
  | { type: "FIRST_OF"; target: ExprNode; line: number }
  | { type: "LAST_OF"; target: ExprNode; line: number }
  | { type: "EMPTY_CHECK"; target: ExprNode; line: number }
  | { type: "LENGTH_OF"; target: ExprNode; line: number }
  | { type: "SUM_OF"; target: ExprNode; line: number }
  | { type: "AVG_OF"; target: ExprNode; line: number }
  | { type: "MIN_OF"; target: ExprNode; line: number }
  | { type: "MAX_OF"; target: ExprNode; line: number }
  | { type: "ABS_OF"; target: ExprNode; line: number }
  | { type: "SORTED_COPY"; target: ExprNode; descending?: boolean; line: number }
  | { type: "REVERSED_COPY"; target: ExprNode; line: number }
  | { type: "SHUFFLED_COPY"; target: ExprNode; line: number }
  | { type: "RANDOM_ITEM_OF"; target: ExprNode; line: number }
  | { type: "COMBINE_WITH"; left: ExprNode; right: ExprNode; line: number }
  | { type: "CHUNK_BY"; target: ExprNode; sizeNode: ExprNode; line: number }
  | { type: "ROTATE_BY"; target: ExprNode; amountNode: ExprNode; line: number }
  | { type: "FIND_FIRST_WHERE"; varName: string; iterNode: ExprNode; condNode: ExprNode; line: number }
  | { type: "NEW_LIST_FILLED"; sizeNode: ExprNode; fillNode: ExprNode; line: number }
  | { type: "NEW_GRID_FILLED"; rowsNode: ExprNode; colsNode: ExprNode; fillNode: ExprNode; line: number }
  | { type: "ROW_OF"; rowNode: ExprNode; target: ExprNode; line: number }
  | { type: "SIZE_OF"; target: ExprNode; line: number }
  | { type: "PRODUCT_OF"; target: ExprNode; line: number }
  | { type: "MEDIAN_OF"; target: ExprNode; line: number }
  | { type: "MOST_COMMON_IN"; target: ExprNode; line: number }
  | { type: "RUNNING_TOTAL_OF"; target: ExprNode; line: number }
  | { type: "TEXT_OP"; op: "uppercase" | "lowercase" | "trimmed" | "words" | "characters" | "lines"; target: ExprNode; line: number }
  | { type: "BINARY_CHECK"; op: BinaryCheckOp; left: ExprNode; right: ExprNode; line: number }
  | { type: "MATH_UNARY"; op: "floor" | "ceiling" | "sign"; target: ExprNode; line: number }
  | { type: "LOG_OF"; valueNode: ExprNode; baseNode: ExprNode | null; line: number }
  | { type: "PERCENT_OF"; pctNode: ExprNode; totalNode: ExprNode; line: number }
  | { type: "LCM_OF"; a: ExprNode; b: ExprNode; line: number }
  | { type: "SUM_OF_DIGITS"; n: ExprNode; line: number }
  | { type: "BINARY_OF"; n: ExprNode; line: number }
  | { type: "FROM_BINARY"; textNode: ExprNode; line: number }
  | { type: "TYPE_OF"; target: ExprNode; line: number }
  | { type: "NUMBERS_FROM"; start: ExprNode; end: ExprNode; line: number }
  | { type: "RAND_INT_FROM"; start: ExprNode; end: ExprNode; line: number }
  | { type: "RAND_NUM_FROM"; start: ExprNode; end: ExprNode; line: number }
  | { type: "SET_OF"; target: ExprNode; line: number }
  | { type: "LIST_OF"; target: ExprNode; line: number }
  | { type: "DICT_OF"; target: ExprNode; line: number }
  | { type: "KEYS_OF"; target: ExprNode; line: number }
  | { type: "VALUES_OF"; target: ExprNode; line: number }
  | { type: "PAIRS_OF"; target: ExprNode; line: number }
  | { type: "COPY_OF"; target: ExprNode; line: number }
  | { type: "VALUE_OF_IN"; keyNode: ExprNode; target: ExprNode; fallbackNode: ExprNode; line: number }
  | { type: "MERGE_WITH"; left: ExprNode; right: ExprNode; line: number }
  | { type: "FIND_IN"; needle: ExprNode; target: ExprNode; line: number }
  | { type: "FIND_ALL_IN"; needle: ExprNode; target: ExprNode; line: number }
  | { type: "COUNT_IN"; needle: ExprNode; target: ExprNode; line: number }
  | { type: "REPLACE_ALL_STR"; oldNode: ExprNode; newNode: ExprNode; target: ExprNode; line: number }
  | { type: "SLICE_KW"; target: ExprNode; start: ExprNode | null; end: ExprNode | null; step: ExprNode | null; line: number }
  | { type: "TAKE_KW"; side: "first" | "last"; countNode: ExprNode; target: ExprNode; line: number }
  | { type: "SKIP_FIRST_KW"; countNode: ExprNode; target: ExprNode; line: number }
  | { type: "COMPREHENSION"; bindings: ComprehensionBinding[]; whereNode: ExprNode | null; giveNode: ExprNode | null; line: number }
  | { type: "ANY_WHERE"; varName: string; iterNode: ExprNode; condNode: ExprNode; line: number }
  | { type: "ALL_WHERE"; varName: string; iterNode: ExprNode; condNode: ExprNode; line: number }
  | { type: "FLATTEN"; target: ExprNode; line: number }
  | { type: "TRANSPOSE"; target: ExprNode; line: number }
  | { type: "COLUMN_OF"; colNode: ExprNode; target: ExprNode; line: number }
  | { type: "UNIQUE"; target: ExprNode; line: number }
  | { type: "JOIN_WITH"; target: ExprNode; sepNode: ExprNode; line: number }
  | { type: "SPLIT_BY"; target: ExprNode; sepNode: ExprNode; line: number }
  | { type: "ZIP_AND"; left: ExprNode; right: ExprNode; line: number }
  | { type: "GCD_OF"; a: ExprNode; b: ExprNode; line: number }
  | { type: "FACTORIAL_OF"; n: ExprNode; line: number }
  | { type: "DIGITS_OF"; n: ExprNode; line: number }
  | { type: "LOAD_CSV_FILE"; line: number }
  | { type: "LOAD_CSV_URL"; url: string; line: number }
  | { type: "LOAD_SAMPLE"; nameNode: ExprNode; line: number }
  | { type: "TABLE_FROM"; listNode: ExprNode; line: number }
  | { type: "TABLE_WITH_COLS"; colNodes: ExprNode[]; line: number }
  | { type: "HEAD_OF"; target: ExprNode; countNode: ExprNode | null; line: number }
  | { type: "TAIL_OF"; target: ExprNode; countNode: ExprNode | null; line: number }
  | { type: "COLUMNS_OF"; target: ExprNode; line: number }
  | { type: "DESCRIBE_TABLE"; target: ExprNode; line: number }
  | { type: "ROWS_WHERE"; target: ExprNode; condNode: ExprNode; line: number }
  | { type: "SELECT_COLS"; colNodes: ExprNode[]; target: ExprNode; line: number }
  | { type: "MISSING_IN"; target: ExprNode; line: number }
  | { type: "DROP_MISSING"; target: ExprNode; line: number }
  | { type: "FILL_MISSING"; target: ExprNode; fillNode: ExprNode; line: number }
  | { type: "UNIQUE_VALUES_OF"; colNode: ExprNode; target: ExprNode; line: number }
  | { type: "REMOVE_DUPLICATES"; target: ExprNode; line: number }
  | { type: "GROUP_BY_GIVING"; target: ExprNode; groupColNode: ExprNode; aggOp: TableAggOp; aggColNode: ExprNode | null; line: number }
  | { type: "COUNT_BY"; target: ExprNode; groupColNode: ExprNode; line: number }
  | { type: "JOIN_TABLES"; left: ExprNode; right: ExprNode; onColNode: ExprNode; line: number }
  | { type: "COMBINE_ROWS"; left: ExprNode; right: ExprNode; line: number }
  // Phase 3 (v15): Math
  | { type: "CONST_E"; line: number }
  | { type: "TRIG_OP"; op: "sin" | "cos" | "tan" | "arcsin" | "arccos" | "arctan"; operand: ExprNode; degrees?: boolean; line: number }
  | { type: "POWER_TO"; base: ExprNode; exp: ExprNode; line: number }
  | { type: "NTH_ROOT"; degree: ExprNode; value: ExprNode; line: number }
  | { type: "STATS_OP"; op: "mean" | "mode" | "variance" | "stddev" | "normalize"; target: ExprNode; line: number }
  | { type: "PERCENTILE_OF"; pctNode: ExprNode; target: ExprNode; line: number }
  | { type: "PAIR_STATS_OP"; op: "correlation" | "linearFit" | "dotProduct"; a: ExprNode; b: ExprNode; line: number }
  | { type: "PERMUTATIONS_OF"; target: ExprNode; takenNode: ExprNode | null; line: number }
  | { type: "COMBINATIONS_OF"; target: ExprNode; takenNode: ExprNode; line: number }
  | { type: "SUBSETS_OF"; target: ExprNode; line: number }
  | { type: "PAIRS_FROM"; a: ExprNode; b: ExprNode; line: number }
  | { type: "PRIME_FACTORS"; n: ExprNode; line: number }
  | { type: "NTH_FIBONACCI"; n: ExprNode; line: number }
  | { type: "PRIMES_UP_TO"; n: ExprNode; line: number }
  | { type: "MATRIX_MUL"; a: ExprNode; b: ExprNode; line: number }
  | { type: "MATRIX_UNARY"; op: "determinant" | "inverse"; target: ExprNode; line: number }
  | { type: "IDENTITY_MATRIX"; sizeNode: ExprNode; line: number }
  // Phase 3 (v15): Text
  | { type: "REGEX_MATCHES"; patternNode: ExprNode; target: ExprNode; line: number }
  | { type: "REGEX_FIND_ALL"; patternNode: ExprNode; target: ExprNode; line: number }
  | { type: "REGEX_REPLACE"; patternNode: ExprNode; replaceNode: ExprNode; target: ExprNode; line: number }
  | { type: "PARSE_JSON"; target: ExprNode; line: number }
  | { type: "TO_JSON"; target: ExprNode; line: number }
  | { type: "DATE_OF"; target: ExprNode; line: number }
  | { type: "DAYS_BETWEEN"; a: ExprNode; b: ExprNode; line: number }
  | { type: "ADD_DAYS_TO"; daysNode: ExprNode; dateNode: ExprNode; line: number }
  | { type: "FORMAT_DATE"; dateNode: ExprNode; fmtNode: ExprNode; line: number }
  // Phase 3 (v15): DSA constructors, queries & algorithms
  | { type: "NEW_DSA"; kind: "stack" | "queue" | "deque" | "minHeap" | "maxHeap" | "linkedList" | "graph" | "directedGraph" | "tree" | "trie"; line: number }
  | { type: "NEW_GROUPS_OF"; sizeNode: ExprNode; line: number }
  | { type: "DSA_POP"; op: "popStack" | "dequeue" | "popFront" | "popBack" | "takeSmallest" | "takeLargest"; target: ExprNode; line: number }
  | { type: "DSA_PEEK"; op: "topStack" | "frontQueue" | "peekSmallest" | "peekLargest" | "middleList" | "hasLoop" | "heightTree" | "inorder" | "preorder" | "postorder" | "levelOrder" | "nodesGraph" | "edgesGraph" | "groupCount" | "hasCycle" | "topoOrder" | "connectedParts" | "mst"; target: ExprNode; line: number }
  | { type: "DSA_GRAPH_NODE_QUERY"; op: "neighbors" | "degree"; nodeVal: ExprNode; graphNode: ExprNode; line: number }
  | { type: "DSA_SEARCH_TREE"; valNode: ExprNode; treeNode: ExprNode; line: number }
  | { type: "DSA_TRIE_CHECK"; mode: "word" | "prefix"; trieNode: ExprNode; textNode: ExprNode; line: number }
  | { type: "DSA_TRIE_WORDS"; prefixNode: ExprNode; trieNode: ExprNode; line: number }
  | { type: "DSA_SAME_GROUP"; a: ExprNode; b: ExprNode; ufNode: ExprNode; line: number }
  | { type: "DSA_TRAVERSAL"; order: "bfs" | "dfs"; graphNode: ExprNode; startNode: ExprNode; line: number }
  | { type: "DSA_PATH"; mode: "path" | "distance"; fromNode: ExprNode; toNode: ExprNode; graphNode: ExprNode; line: number }
  | { type: "ALGO_BINARY_SEARCH"; needle: ExprNode; listNode: ExprNode; line: number }
  | { type: "ALGO_SEQ_PAIR"; op: "lcs" | "editDistance"; a: ExprNode; b: ExprNode; line: number }
  | { type: "ALGO_LIST"; op: "lis" | "prefixSums" | "maxSubarray"; target: ExprNode; line: number }
  | { type: "ALGO_COIN_WAYS"; targetNode: ExprNode; coinsNode: ExprNode; line: number }
  // Phase 4 (v16): Storage & Files expressions
  | { type: "STORAGE_LOAD"; keyNode: ExprNode; line: number }
  | { type: "STORAGE_EXISTS"; keyNode: ExprNode; line: number }
  | { type: "STORAGE_LIST"; line: number }
  | { type: "READ_TEXT_FILE"; line: number }
  | { type: "READ_LINES_FILE"; line: number }
  // Phase v19: OOP expressions
  | { type: "NEW_OBJECT"; className: string; args: ExprNode[]; callArgs?: CallArg[]; line: number }
  | { type: "MY_REF"; fieldName?: string; line: number }
  | { type: "GET_PROP"; target: ExprNode; propName: string; viaDot?: boolean; line: number }
  | { type: "ASK_CALL"; target: ExprNode; methodName: string; args: ExprNode[]; callArgs?: CallArg[]; mode: "to" | "for" | "dot"; line: number }
  | { type: "PARENT_CALL"; methodName: string; args: ExprNode[]; callArgs?: CallArg[]; viaDot?: boolean; line: number }
  | { type: "TRAIT_CALL"; traitName: string; methodName: string; args: ExprNode[]; callArgs?: CallArg[]; line: number }
  | { type: "FIELDS_OF"; target: ExprNode; line: number }
  | { type: "IS_A_CHECK"; target: ExprNode; typeName: string; negated: boolean; line: number }
  | { type: "CAN_TRAIT_CHECK"; target: ExprNode; traitName: string; line: number }
  | { type: "TEMPLATE_STR"; parts: CompiledPutPart[]; line: number }
  | { type: "CALL"; name: string; callee?: ExprNode; args: ExprNode[]; callArgs?: CallArg[]; line: number };

export type MutationTargetNode = Extract<ExprNode, { type: "VAR_REF" | "INDEX" }>;

export type DestructureTarget =
  | { kind: "var"; name: string }
  | { kind: "ignore" }
  | { kind: "rest"; name: string }
  | { kind: "list"; items: DestructureTarget[] }
  | { kind: "dict"; keys: string[] };

export type PatternNode =
  | { kind: "value"; expr: ExprNode }
  | { kind: "ignore" }
  | { kind: "type"; typeName: DeclaredType | "nothing" }
  | { kind: "bind"; name: string; guard?: ExprNode }
  | { kind: "list"; items: PatternNode[]; restName?: string }
  | { kind: "dict"; entries: Array<{ key: string; pattern: PatternNode }> };

export interface CallArg {
  value: ExprNode;
  spread?: boolean;
  named?: string;
}

export interface FailBranch {
  kind: "any" | "contains" | "isKind";
  matchExpr?: ExprNode;
  body: StmtNode[];
  line: number;
}

export interface IfBranch {
  condition: ExprNode;
  body: StmtNode[];
  line: number;
}

export interface FuncDefNode {
  type: "FUNC_DEF";
  name: string;
  params: string[];
  paramSpecs?: FunctionParamSpec[];
  body: StmtNode[];
  isGenerator?: boolean;
  cached?: boolean;
  line: number;
}

export interface ChooseBranch {
  matchValues: ExprNode[];
  patterns?: PatternNode[];
  body: StmtNode[];
  line: number;
}

export type StmtNode =
  | { type: "USE_GROUPS"; groups: string[]; line: number }
  | { type: "GLOBAL_DECL"; names: string[]; line: number }
  | { type: "CONST_ASSIGN"; name: string; valueNode: ExprNode; line: number }
  | { type: "DECLARE_TYPED"; name: string; declaredType: DeclaredType; allowNothing?: boolean; valueNode: ExprNode; line: number }
  | { type: "ENUM_DECL"; enumName: string; members: string[]; line: number }
  | { type: "DESTRUCTURE_ASSIGN"; targets: DestructureTarget[]; valueNodes: ExprNode[]; line: number }
  | { type: "YIELD_STMT"; valueNode: ExprNode; line: number }
  | { type: "AFTER_DO"; secondsNode: ExprNode; body: StmtNode[]; line: number }
  | { type: "EVERY_DO"; secondsNode: ExprNode; body: StmtNode[]; untilNode: ExprNode | null; line: number }
  | { type: "CANCEL_TIMER"; timerNode: ExprNode; line: number }
  | { type: "IMPORT"; target: string; onlyNames?: string[]; line: number }
  | { type: "EXPORT_DECL"; names: string[]; line: number }
  // Phase 4 (v16): Testing, Storage & Tools statements
  | { type: "TEST_DEF"; name: string; body: StmtNode[]; line: number }
  | { type: "SETUP_BLOCK"; body: StmtNode[]; line: number }
  | { type: "ASSERT_STMT"; condition: ExprNode; messageNode?: ExprNode | null; line: number }
  | { type: "EXPECT_STMT"; mode: "equal" | "fail" | "close" | "contain" | "beA"; actualNode: ExprNode; expectedNode?: ExprNode | null; withinNode?: ExprNode | null; typeName?: string; line: number }
  | { type: "RUN_TESTS"; filterNode?: ExprNode | null; line: number }
  | { type: "STORAGE_SAVE"; valueNode: ExprNode; keyNode: ExprNode; line: number }
  | { type: "STORAGE_DELETE"; keyNode: ExprNode; line: number }
  | { type: "STORAGE_CLEAR_ALL"; line: number }
  | { type: "WRITE_TEXT_FILE"; valueNode: ExprNode; filenameNode: ExprNode; line: number }
  | { type: "BREAKPOINT"; line: number }
  | { type: "PROFILE_BLOCK"; body: StmtNode[]; line: number }
  // Phase 6 (v18): Graphics, Sound & Forms statements
  | { type: "CANVAS_NEW"; widthNode: ExprNode; heightNode: ExprNode; line: number }
  | { type: "CANVAS_FILL"; colorNode: ExprNode; line: number }
  | { type: "CANVAS_CLEAR"; line: number }
  | { type: "CANVAS_DRAW_CIRCLE"; xNode: ExprNode; yNode: ExprNode; radiusNode: ExprNode; colorNode: ExprNode; filled: boolean; line: number }
  | { type: "CANVAS_DRAW_RECT"; xNode: ExprNode; yNode: ExprNode; wNode: ExprNode; hNode: ExprNode; colorNode: ExprNode; filled: boolean; line: number }
  | { type: "CANVAS_DRAW_LINE"; x1Node: ExprNode; y1Node: ExprNode; x2Node: ExprNode; y2Node: ExprNode; colorNode: ExprNode; widthNode?: ExprNode | null; line: number }
  | { type: "CANVAS_DRAW_TEXT"; textNode: ExprNode; xNode: ExprNode; yNode: ExprNode; sizeNode?: ExprNode | null; colorNode: ExprNode; line: number }
  | { type: "CANVAS_DRAW_POLYGON"; pointsNode: ExprNode; colorNode: ExprNode; filled: boolean; line: number }
  | { type: "CANVAS_DRAW_IMAGE"; gridNode: ExprNode; line: number }
  | { type: "SOUND_TONE"; freqNode: ExprNode; durNode: ExprNode; line: number }
  | { type: "SOUND_NOTE"; noteNode: ExprNode; durNode: ExprNode; line: number }
  | { type: "SOUND_NOTES"; notesNode: ExprNode; tempoNode?: ExprNode | null; line: number }
  | { type: "SOUND_STOP"; line: number }
  | { type: "FORM_ADD_BUTTON"; labelNode: ExprNode; body: StmtNode[]; line: number }
  | { type: "FORM_ADD_INPUT"; kind: "textbox" | "checkbox"; labelNode: ExprNode; varName: string; line: number }
  | { type: "FORM_ADD_SLIDER"; labelNode: ExprNode; minNode: ExprNode; maxNode: ExprNode; varName: string; line: number }
  | { type: "FORM_ADD_DROPDOWN"; labelNode: ExprNode; optionsNode: ExprNode; varName: string; line: number }
  | { type: "FORM_ADD_LABEL"; labelNode: ExprNode; line: number }
  | { type: "FORM_CLEAR"; line: number }
  | { type: "EXIT_PROGRAM"; line: number }
  // Phase v19: OOP statements
  | { type: "CLASS_DEF"; name: string; parentName?: string | null; traitNames: string[]; members: ClassMemberAst[]; line: number }
  | { type: "TRAIT_DEF"; name: string; members: ClassMemberAst[]; line: number }
  | { type: "SET_PROP"; target: ExprNode; propName: string; valueNode: ExprNode; op?: string; rawOp?: string; viaDot?: boolean; line: number }
  | { type: "MY_SET"; fieldName: string; valueNode: ExprNode; op?: string; rawOp?: string; line: number }
  | { type: "MY_INC_DEC"; fieldName: string; op: "++" | "--"; line: number }
  | { type: "PROP_INC_DEC"; target: ExprNode; propName: string; op: "++" | "--"; viaDot?: boolean; line: number }
  | { type: "ASK_STMT"; call: Extract<ExprNode, { type: "ASK_CALL" }>; line: number }
  | { type: "PARENT_CALL_STMT"; call: Extract<ExprNode, { type: "PARENT_CALL" }>; line: number }
  | { type: "TRAIT_CALL_STMT"; call: Extract<ExprNode, { type: "TRAIT_CALL" }>; line: number }
  | { type: "ASSIGNMENT"; name: string; valueNode: ExprNode; line: number }
  | { type: "MULTI_ASSIGN"; targets: string[]; valueNodes: ExprNode[]; line: number }
  | { type: "COMPOUND_ASSIGN"; name: string; op: string; rawOp: string; valueNode: ExprNode; line: number }
  | { type: "INDEX_ASSIGN"; target: ExprNode; indexNode: ExprNode; valueNode: ExprNode; line: number }
  | { type: "INDEX_COMPOUND_ASSIGN"; target: ExprNode; indexNode: ExprNode; op: string; rawOp: string; valueNode: ExprNode; line: number }
  | { type: "DEREF_ASSIGN"; addrNode: ExprNode; valueNode: ExprNode; line: number }
  | { type: "DEREF_COMPOUND_ASSIGN"; addrNode: ExprNode; op: string; rawOp: string; valueNode: ExprNode; line: number }
  | { type: "PUT"; parts: CompiledPutPart[]; noNewline?: boolean; line: number }
  | { type: "CLEAR_OUTPUT"; line: number }
  | { type: "SHOW_TABLE"; target: ExprNode; line: number }
  | { type: "SHOW_CHART"; kind: ChartKind; target: ExprNode; target2?: ExprNode | null; binsNode?: ExprNode | null; titleNode?: ExprNode | null; xLabelNode?: ExprNode | null; yLabelNode?: ExprNode | null; colorNode?: ExprNode | null; line: number }
  | { type: "ADD_ROW_TO"; rowNode: ExprNode; target: MutationTargetNode; line: number }
  | { type: "ADD_COLUMN_TO"; colNameNode: ExprNode; target: MutationTargetNode; exprNode: ExprNode; line: number }
  | { type: "RENAME_COL_IN"; oldNameNode: ExprNode; newNameNode: ExprNode; target: MutationTargetNode; line: number }
  | { type: "DROP_COL_FROM"; colNameNode: ExprNode; target: MutationTargetNode; line: number }
  | { type: "SAVE_AS_CSV"; target: ExprNode; line: number }
  // Phase 3 (v15): DSA statements
  | { type: "DSA_PUSH"; op: "pushStack" | "enqueue" | "pushFront" | "pushBack"; valueNode: ExprNode; target: MutationTargetNode; line: number }
  | { type: "DSA_HEAP_ADD"; valueNode: ExprNode; priorityNode: ExprNode; target: MutationTargetNode; line: number }
  | { type: "DSA_GRAPH_EDGE"; mode: "connect" | "disconnect"; aNode: ExprNode; bNode: ExprNode; graphNode: MutationTargetNode; weightNode?: ExprNode | null; line: number }
  | { type: "DSA_UF_JOIN"; aNode: ExprNode; bNode: ExprNode; ufNode: MutationTargetNode; line: number }
  | { type: "CLEAR_CACHE"; line: number }
  | { type: "WAIT_SECONDS"; secondsNode: ExprNode; line: number }
  | { type: "RAISE"; messageNode: ExprNode; kindNode?: ExprNode | null; line: number }
  | { type: "JUMP_LABEL"; label: string; line: number }
  | { type: "GOTO"; label: string; line: number }
  | { type: "GET"; beforeText: string; afterText: string; varName: string; convertAs?: ConvertKind; line: number }
  | { type: "CALL_STMT"; call: Extract<ExprNode, { type: "CALL" }>; line: number }
  | { type: "INPUT_UNTIL"; stmt: StmtNode; condition: ExprNode; line: number }
  | { type: "TRY_FAIL"; tryBody: StmtNode[]; failBody: StmtNode[]; failBranches?: FailBranch[]; finallyBody?: StmtNode[] | null; line: number }
  | { type: "DELETE_VARS"; names: string[]; line: number }
  | { type: "ADD_TO"; valueNode: ExprNode; countNode: ExprNode | null; target: MutationTargetNode; indexNode: ExprNode | null; asValueNode: ExprNode | null; line: number }
  | { type: "ADD_EVERY_TO"; sourceNode: ExprNode; target: MutationTargetNode; line: number }
  | { type: "MOVE_IN_LIST"; fromNode: ExprNode; toNode: ExprNode; target: MutationTargetNode; line: number }
  | { type: "SHUFFLE_IN_PLACE"; target: MutationTargetNode; line: number }
  | { type: "REMOVE_FROM"; mode: "first" | "all" | "at"; valueNode: ExprNode | null; indexNode: ExprNode | null; target: MutationTargetNode; line: number }
  | { type: "REPLACE_AT"; indexNode: ExprNode; target: MutationTargetNode; valueNode: ExprNode; line: number }
  | { type: "REPLACE_ALL_STMT"; oldNode: ExprNode; newNode: ExprNode; target: MutationTargetNode; line: number }
  | { type: "SWAP_IN_LIST"; iNode: ExprNode; jNode: ExprNode; target: MutationTargetNode; line: number }
  | { type: "SWAP_VARS"; aName: string; bName: string; line: number }
  | { type: "CLEAR_TARGET"; target: MutationTargetNode; line: number }
  | { type: "SORT_IN_PLACE"; target: MutationTargetNode; descending?: boolean; keyFnNode?: ExprNode | null; byColNode?: ExprNode | null; line: number }
  | { type: "REVERSE_IN_PLACE"; target: MutationTargetNode; line: number }
  | { type: "INC_DEC"; name: string; op: "++" | "--"; line: number }
  | FuncDefNode
  | { type: "RETURN"; valueNode: ExprNode; line: number }
  | { type: "STOP"; line: number }
  | { type: "SKIP"; line: number }
  | { type: "IF"; branches: IfBranch[]; elseBody: StmtNode[] | null; line: number }
  | { type: "CHOOSE"; targetNode: ExprNode; branches: ChooseBranch[]; elseBody: StmtNode[] | null; line: number }
  | { type: "REPEAT_TIMES"; countNode: ExprNode; body: StmtNode[]; line: number }
  | { type: "WHILE"; condition: ExprNode; body: StmtNode[]; line: number }
  | { type: "FOR_EACH"; varName: string; valueVarName?: string; posVarName?: string; destructureTarget?: DestructureTarget; iterExpr: ExprNode; body: StmtNode[]; line: number }
  | { type: "FOR"; counters: string[]; startExpr: ExprNode; endExpr: ExprNode; body: StmtNode[]; line: number };

export type FlowSignal =
  | { kind: "return"; value: RuntimeValue }
  | { kind: "stop" }
  | { kind: "skip" }
  | { kind: "goto"; label: string; line: number };
