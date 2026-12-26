/**
 * CodeMind 3D — Normalized Internal Representation (IR).
 *
 * This is the single source of truth that the parser layer produces and every
 * downstream analysis / visualization stage consumes. Parsers for any language
 * must translate their native AST into these structures. Nothing in the analysis
 * or rendering layers should ever depend on a parser-specific AST shape.
 */

export type LanguageId =
  | 'javascript'
  | 'typescript'
  | 'python'
  | 'c'
  | 'cpp'
  | 'java'
  | 'go'
  | 'rust'
  | 'csharp'
  | 'assembly'
  | 'json'
  | 'unknown';

export type SymbolKind =
  | 'file'
  | 'function'
  | 'method'
  | 'class'
  | 'interface'
  | 'struct'
  | 'enum'
  | 'module'
  | 'type'
  | 'object'
  | 'variable'
  | 'import'
  | 'export'
  | 'condition'
  | 'loop'
  | 'return'
  | 'throw'
  | 'try'
  | 'expression'
  | 'parameter'
  | 'pointer'
  | 'reference'
  | 'borrow'
  | 'concurrency'
  | 'external_api'
  | 'unknown';

/** Loop sub-kinds, used for the loop-explainer. */
export type LoopKind = 'for' | 'while' | 'do-while' | 'for-in' | 'for-of' | 'foreach' | 'unknown';

/** Condition sub-kinds. */
export type ConditionKind = 'if' | 'else-if' | 'switch-case' | 'ternary' | 'guard' | 'unknown';

/** Confidence marks where static analysis cannot be certain. */
export type Confidence = 'high' | 'medium' | 'low' | 'unknown';

/**
 * A source range. `start` / `end` are character offsets; line numbers are
 * 1-based (as editors display them) and kept alongside for the inspector.
 */
export interface SourceRange {
  start: number;
  end: number;
  lineStart: number;
  lineEnd: number;
  columnStart: number;
  columnEnd: number;
}

/**
 * Core symbol node. Every function, class, variable, condition, loop, return,
 * import, etc. produced by analysis is a CodeSymbol. Hierarchy is expressed via
 * `parentId` + `childrenIds`, so the model is a forest that the call-graph and
 * control-flow passes enrich with edges.
 */
export interface CodeSymbol {
  id: string;
  kind: SymbolKind;
  name: string;
  file: string;
  range: SourceRange;
  parentId: string | null;
  childrenIds: string[];
  /** Symbol ids this symbol references (read/use). */
  references: string[];
  /** For functions: measured complexity metrics. */
  complexity?: ComplexityMetrics;
  /** For loops. */
  loop?: LoopInfo;
  /** For conditions. */
  condition?: ConditionInfo;
  /** For functions/classes: parameters. */
  params?: string[];
  /** For functions: whether the function calls itself (direct recursion). */
  isRecursive?: boolean;
  /** For variables: the enclosing scope symbol id. */
  scopeId?: string | null;
  /** For imports: the resolved target (file or external). */
  importTarget?: string;
  /** For imports: whether the target is external (node_modules / stdlib). */
  isExternal?: boolean;
  /** For variables: assignment count (mutation tracking). */
  mutationCount?: number;
  /** Human-readable derived explanation (no AI). */
  explanation?: string;
  /** Extra free-form metadata. */
  metadata: Record<string, unknown>;
}

export interface LoopInfo {
  loopKind: LoopKind;
  init?: string;
  condition?: string;
  update?: string;
  iterable?: string;
  bodyRange: SourceRange;
}

export interface ConditionInfo {
  conditionKind: ConditionKind;
  test?: string;
  trueRange?: SourceRange;
  falseRange?: SourceRange;
}

export interface ComplexityMetrics {
  cyclomatic: number;
  branches: number;
  loops: number;
  calls: number;
  maxNesting: number;
  statements: number;
  loc: number;
  cognitive: number;
  /** 'low' | 'moderate' | 'high' | 'severe' */
  rating: ComplexityRating;
}

export type ComplexityRating = 'low' | 'moderate' | 'high' | 'severe';

/** Relationship kind — the semantic edge type. */
export type EdgeKind =
  | 'call' // A calls B
  | 'contains' // A contains B (scope/hierarchy)
  | 'imports' // file A imports B
  | 'depends-on' // general dependency
  | 'data-flow' // value flows A -> B
  | 'control-flow' // execution step A -> B
  | 'true-branch' // condition true edge
  | 'false-branch' // condition false edge
  | 'loop-back' // back-edge to loop condition
  | 'loop-body' // loop -> body
  | 'returns' // function returns value from / to
  | 'inherits' // class A inherits class B
  | 'instance-of' // object instance of class
  | 'implements' // class A implements interface I
  | 'recursion' // self call
  | 'pointer-to' // C/C++: p points to x (&x / assignment)
  | 'borrow-of' // Rust: y borrows x (&x)
  | 'move' // Rust: move semantics (low confidence)
  | 'spawns' // Go goroutine / thread / Task.Run spawn (concurrency)
  | 'channels' // Go channel send/recv (low confidence)
  | 'await' // async/await edge
  | 'module-of' // module hierarchy
  | 'defines-type' // type/interface/struct/enum definition edge
  | 'unknown'; // could not statically determine

export interface CodeEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  label?: string;
  /** 'forward' | 'back' — back edges are loops/recursion. */
  direction: 'forward' | 'back' | 'both';
  confidence: Confidence;
  /** For unknown edges: why we couldn't determine. */
  reason?: string;
}

/** A single source file inside a project. */
export interface CodeFile {
  id: string;
  name: string;
  path: string;
  language: LanguageId;
  source: string;
  symbols: string[]; // symbol ids defined in this file
  /** Parse errors / diagnostics, if any. */
  diagnostics: Diagnostic[];
  /** Number of lines. */
  lines: number;
}

export interface Diagnostic {
  level: 'error' | 'warning' | 'info';
  message: string;
  line?: number;
  column?: number;
}

/** A whole analyzed project (one or many files). */
export interface CodeProject {
  id: string;
  name: string;
  language: LanguageId;
  files: CodeFile[];
  /** Flat map of symbol id -> symbol. */
  symbols: Map<string, CodeSymbol>;
  /** Flat list of edges. */
  edges: CodeEdge[];
  createdAt: number;
  /** Top-level diagnostics for the whole project. */
  diagnostics: Diagnostic[];
  /** Stats for the overview panel. */
  stats: ProjectStats;
}

export interface ProjectStats {
  functions: number;
  classes: number;
  variables: number;
  loops: number;
  conditions: number;
  imports: number;
  edges: number;
  files: number;
  maxComplexity: number;
  recursive: number;
}

/** Result wrapper returned by the analysis pipeline. */
export interface AnalysisResult {
  project: CodeProject;
  /** True when the language is unsupported. */
  unsupported?: boolean;
  unsupportedMessage?: string;
}
