export type ErrorStage = "Lexer" | "Parser" | "Evaluator" | "Runtime";

export interface ErrorInfo {
  stage: ErrorStage;
  line: number;
  message: string;
  sourceLine: string;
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
  | "NEWLINE"
  | "STRING"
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

export type RuntimeValue =
  | { type: "int"; value: number; displayValue: string }
  | { type: "float"; value: number; displayValue: string }
  | { type: "str"; value: string; displayValue: string }
  | { type: "bool"; value: boolean; displayValue: string }
  | { type: "nothing"; value: null; displayValue: string }
  | { type: "list"; value: RuntimeValue[]; displayValue: string }
  | { type: "set"; value: RuntimeValue[]; keys: Set<string>; displayValue: string }
  | { type: "dict"; value: DictEntry[]; displayValue: string };

export interface VariableCell {
  name: string;
  address: number;
  type: RuntimeValue["type"];
  value: number | string | boolean | null | RuntimeValue[] | DictEntry[];
  keys?: Set<string>;
  displayValue: string;
}

export interface Scope {
  vars: Map<string, VariableCell>;
  parent: Scope | null;
}

export interface VariableSnapshot {
  name: string;
  address: number;
  type: RuntimeValue["type"];
  value: number | string | boolean | null;
  displayValue: string;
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
  shouldStop?: () => boolean;
  yieldToUI?: boolean;
}

export interface EvaluateResult {
  variables: VariableSnapshot[];
  functions: FunctionSnapshot[];
  output: string[];
}

export interface RunResult {
  ok: boolean;
  stopped: boolean;
  variables: VariableSnapshot[];
  functions: FunctionSnapshot[];
  output: string[];
  error: ErrorInfo | null;
  statementCount: number;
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
  | { type: "CALL"; name: string; args: ExprNode[]; line: number };

export type MutationTargetNode = Extract<ExprNode, { type: "VAR_REF" | "INDEX" }>;

export interface IfBranch {
  condition: ExprNode;
  body: StmtNode[];
  line: number;
}

export interface FuncDefNode {
  type: "FUNC_DEF";
  name: string;
  params: string[];
  body: StmtNode[];
  line: number;
}

export interface ChooseBranch {
  matchValues: ExprNode[];
  body: StmtNode[];
  line: number;
}

export type StmtNode =
  | { type: "IMPORT"; target: string; line: number }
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
  | { type: "WAIT_SECONDS"; secondsNode: ExprNode; line: number }
  | { type: "RAISE"; messageNode: ExprNode; line: number }
  | { type: "JUMP_LABEL"; label: string; line: number }
  | { type: "GOTO"; label: string; line: number }
  | { type: "GET"; beforeText: string; afterText: string; varName: string; convertAs?: ConvertKind; line: number }
  | { type: "CALL_STMT"; call: Extract<ExprNode, { type: "CALL" }>; line: number }
  | { type: "INPUT_UNTIL"; stmt: StmtNode; condition: ExprNode; line: number }
  | { type: "TRY_FAIL"; tryBody: StmtNode[]; failBody: StmtNode[]; line: number }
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
  | { type: "SORT_IN_PLACE"; target: MutationTargetNode; descending?: boolean; line: number }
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
  | { type: "FOR_EACH"; varName: string; valueVarName?: string; posVarName?: string; iterExpr: ExprNode; body: StmtNode[]; line: number }
  | { type: "FOR"; counters: string[]; startExpr: ExprNode; endExpr: ExprNode; body: StmtNode[]; line: number };

export type FlowSignal =
  | { kind: "return"; value: RuntimeValue }
  | { kind: "stop" }
  | { kind: "skip" }
  | { kind: "goto"; label: string; line: number };
