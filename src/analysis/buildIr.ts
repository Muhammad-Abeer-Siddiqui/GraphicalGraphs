/**
 * IR builder — converts per-file ParserResult (raw symbols + raw edges) into the
 * canonical CodeProject (global ids, scope resolution, complexity metrics, call
 * graph, recursion detection). This is the single place where the language-neutral
 * parser output becomes the CodeModel the rest of the app consumes.
 */

import type {
  CodeProject,
  CodeFile,
  CodeSymbol,
  CodeEdge,
  Diagnostic,
  LanguageId,
  ComplexityMetrics,
  ComplexityRating,
  EdgeKind,
  Confidence,
} from '@/types/ir';
import { parseSource, type ParserResult } from './parser';
import { isLanguageSupported, unsupportedMessage } from './language/detect';
import { uid } from '@/utils/id';
import { countLines, sliceSource } from '@/utils/source';

interface FileInput {
  path: string;
  name: string;
  source: string;
  language: LanguageId;
}

export function buildProject(files: FileInput[], name = 'Project'): CodeProject {
  const project: CodeProject = {
    id: uid('proj'),
    name,
    language: files[0]?.language ?? 'unknown',
    files: [],
    symbols: new Map(),
    edges: [],
    createdAt: Date.now(),
    diagnostics: [],
    stats: {
      functions: 0, classes: 0, variables: 0, loops: 0, conditions: 0,
      imports: 0, edges: 0, files: 0, maxComplexity: 0, recursive: 0,
    },
  };

  for (const file of files) {
    const cf = buildFile(project, file);
    project.files.push(cf);
  }

  // Cross-file: resolve call edges + imports + inheritance + complexity
  resolveCalls(project);
  resolveImports(project);
  detectRecursion(project);
  computeComplexityAll(project);
  computeStats(project);
  buildExplanations(project);

  return project;
}

function buildFile(project: CodeProject, file: FileInput): CodeFile {
  const cf: CodeFile = {
    id: uid('file'),
    name: file.name,
    path: file.path,
    language: file.language,
    source: file.source,
    symbols: [],
    diagnostics: [],
    lines: countLines(file.source),
  };

  if (!isLanguageSupported(file.language)) {
    cf.diagnostics.push({ level: 'warning', message: unsupportedMessage(file.language) });
    return cf;
  }

  let result: ParserResult;
  try {
    result = parseSource(file.source, file.path, file.language);
  } catch (e) {
    cf.diagnostics.push({ level: 'error', message: `Parse failed: ${e instanceof Error ? e.message : String(e)}` });
    return cf;
  }

  cf.diagnostics.push(...result.diagnostics);

  // Map raw ids -> canonical symbol ids (file-local)
  const idMap = new Map<string, string>();
  let fileRootId = '';

  for (const raw of result.symbols) {
    const id = uid('sym');
    idMap.set(raw.id, id);
    if (raw.kind === 'file') fileRootId = id;

    const sym: CodeSymbol = {
      id,
      kind: raw.kind,
      name: raw.name,
      file: file.path,
      range: raw.range,
      parentId: raw.parentId ? idMap.get(raw.parentId) ?? null : null,
      childrenIds: [],
      references: [],
      loop: raw.loop,
      condition: raw.condition,
      params: raw.params,
      isExternal: raw.isExternal,
      importTarget: raw.importTarget,
      metadata: raw.metadata ?? {},
    };
    project.symbols.set(id, sym);
    cf.symbols.push(id);
  }

  // parent-child links + file membership
  for (const sym of project.symbols.values()) {
    if (sym.file === file.path && sym.parentId) {
      const parent = project.symbols.get(sym.parentId);
      if (parent) parent.childrenIds.push(sym.id);
    }
  }

  // Raw contains/call/data-flow edges
  for (const e of result.edges) {
    const source = e.source ? idMap.get(e.source) ?? fileRootId : fileRootId;
    const target = idMap.get(e.target);
    if (!target) continue;
    // self edges (imports / data-flow marker) on raw symbol use target==source id; remap
    const srcId = e.source === e.target ? target : source;
    project.edges.push({
      id: uid('edge'),
      source: srcId,
      target,
      kind: e.kind,
      label: e.label,
      direction: e.kind === 'recursion' ? 'back' : 'forward',
      confidence: e.confidence ?? 'high',
      reason: e.reason,
    });
  }

  // Mark imports with file path
  for (const sym of project.symbols.values()) {
    if (sym.file === file.path && sym.kind === 'import') {
      // already has importTarget
    }
  }

  return cf;
}

/* ------------------------- Call resolution ------------------------- */

const BUILTIN_CALLS = new Set([
  'console.log', 'console.error', 'console.warn', 'console.info', 'console.table',
  'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'requestAnimationFrame',
  'fetch', 'JSON.parse', 'JSON.stringify', 'Math.max', 'Math.min', 'Math.floor',
  'Math.ceil', 'Math.round', 'Math.random', 'parseInt', 'parseFloat', 'String',
  'Number', 'Array.from', 'Object.keys', 'Object.values', 'Promise', 'map', 'filter',
  'reduce', 'forEach', 'push', 'pop', 'slice', 'splice', 'join', 'split', 'print',
  'len', 'range', 'enumerate', 'sorted', 'list', 'dict', 'set', 'str', 'int', 'float',
  'abs', 'sum', 'min', 'max', 'input', 'open', 'append', 'add', 'get', 'pop',
  // C / C++ stdlib
  'printf', 'fprintf', 'sprintf', 'scanf', 'fscanf', 'sscanf', 'malloc', 'calloc',
  'realloc', 'free', 'strlen', 'strcpy', 'strncpy', 'strcat', 'strcmp', 'strstr',
  'memcpy', 'memset', 'memmove', 'atoi', 'atof', 'strtol', 'exit', 'abort', 'assert',
  'puts', 'getchar', 'putchar', 'fopen', 'fclose', 'fread', 'fwrite', 'rand', 'srand',
  'std::cout', 'std::cin', 'std::endl', 'std::vector', 'std::string', 'std::map',
  'std::sort', 'std::find',
  // Java stdlib
  'System.out.println', 'System.out.print', 'System.out.printf', 'System.err.println',
  'Math.sqrt', 'Math.abs', 'Math.pow', 'Math.max', 'Math.min', 'Integer.parseInt',
  'Double.parseDouble', 'String.valueOf', 'StringBuilder', 'ArrayList', 'HashMap',
  'Collections.sort', 'Arrays.sort', 'Arrays.toString', 'Objects.requireNonNull',
  // Go stdlib
  'fmt.Println', 'fmt.Print', 'fmt.Printf', 'fmt.Sprintf', 'fmt.Sprintf', 'make',
  'append', 'len', 'cap', 'new', 'panic', 'recover', 'defer', 'copy', 'delete',
  // Rust stdlib
  'println!', 'print!', 'eprintln!', 'format!', 'vec!', 'panic!', 'assert!', 'dbg!',
  'String::new', 'Vec::new', 'Vec::with_capacity', 'Option::unwrap', 'Result::unwrap',
  'String::from', 'to_string', 'clone', 'Box::new', 'Rc::new', 'Arc::new',
  // C# stdlib
  'Console.WriteLine', 'Console.Write', 'Console.ReadLine', 'Console.Read', 'Math.Sqrt',
  'Math.Abs', 'Math.Pow', 'int.Parse', 'Convert.ToInt32', 'string.Format', 'Task.Run',
  'Task.Delay', 'List.Add', 'Dictionary.Add', 'Enumerable.ToList', 'StringBuilder',
]);

function resolveCalls(project: CodeProject): void {
  // Build name -> symbol(s) index (functions/methods) within the project
  const nameIndex = new Map<string, string[]>();
  for (const sym of project.symbols.values()) {
    if (sym.kind === 'function' || sym.kind === 'method') {
      const arr = nameIndex.get(sym.name) ?? [];
      arr.push(sym.id);
      nameIndex.set(sym.name, arr);
    }
  }

  // For each call-expression symbol, link to the called function.
  const existing = new Set<string>();
  for (const sym of project.symbols.values()) {
    if (sym.kind === 'expression' && sym.metadata?.callee) {
      const callee = sym.metadata.callee as string;
      // Attribute the call to the enclosing function (walk up through return /
      // condition / loop wrappers) so call + recursion graphs are correct even
      // when the call sits inside a `return` or `if`.
      const callerId = enclosingFunctionId(project, sym) ?? sym.parentId ?? sym.id;
      const candidates = nameIndex.get(callee);
      if (candidates && candidates.length === 1) {
        const targetId = candidates[0];
        const key = `${callerId}->${targetId}`;
        if (!existing.has(key)) {
          project.edges.push({
            id: uid('edge'),
            source: callerId,
            target: targetId,
            kind: 'call',
            label: callee,
            direction: 'forward',
            confidence: 'high',
          });
          existing.add(key);
        }
      } else if (BUILTIN_CALLS.has(callee)) {
        // Mark as external/runtime dependency edge
        project.edges.push({
          id: uid('edge'),
          source: callerId,
          target: sym.id,
          kind: 'call',
          label: callee,
          direction: 'forward',
          confidence: 'medium',
        });
      } else if (candidates && candidates.length > 1) {
        // ambiguous — multiple defs with same name
        for (const c of candidates) {
          project.edges.push({
            id: uid('edge'),
            source: callerId,
            target: c,
            kind: 'call',
            label: callee,
            direction: 'forward',
            confidence: 'low',
          });
        }
      } else {
        // Unknown callee — represent as runtime/unknown dependency
        project.edges.push({
          id: uid('edge'),
          source: callerId,
          target: sym.id,
          kind: 'unknown',
          label: callee,
          direction: 'forward',
          confidence: 'unknown',
          reason: `No static definition found for "${callee}". This may be runtime-generated, imported from another module, or dynamic dispatch.`,
        });
      }
    }
  }
}

/** Walk up from a symbol to the nearest enclosing function/method. */
function enclosingFunctionId(project: CodeProject, sym: CodeSymbol): string | null {
  let cur: CodeSymbol | undefined = sym;
  while (cur) {
    if (cur.kind === 'function' || cur.kind === 'method') return cur.id;
    cur = cur.parentId ? project.symbols.get(cur.parentId) : undefined;
  }
  return null;
}

/* ------------------------- Import resolution ------------------------- */

function resolveImports(project: CodeProject): void {
  // For multi-file projects: link import symbols to files in the project.
  const fileByBase = new Map<string, string>(); // basename -> file path
  for (const f of project.files) {
    const base = f.path.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
    fileByBase.set(base, f.path);
    fileByBase.set(f.path, f.path);
  }

  for (const sym of project.symbols.values()) {
    if (sym.kind === 'import' && sym.importTarget) {
      const target = sym.importTarget;
      const matched = fileByBase.get(target) ?? fileByBase.get(target.replace(/^\.\//, ''));
      if (matched) {
        const targetFileSym = [...project.symbols.values()].find((s) => s.kind === 'file' && s.file === matched);
        project.edges.push({
          id: uid('edge'),
          source: sym.id,
          target: targetFileSym?.id ?? sym.id,
          kind: 'imports',
          label: target,
          direction: 'forward',
          confidence: 'high',
        });
      } else {
        project.edges.push({
          id: uid('edge'),
          source: sym.id,
          target: sym.id,
          kind: 'imports',
          label: target,
          direction: 'forward',
          confidence: 'medium',
        });
      }
    }
  }
}

/* ------------------------- Recursion ------------------------- */

function detectRecursion(project: CodeProject): void {
  for (const sym of project.symbols.values()) {
    if (sym.kind !== 'function' && sym.kind !== 'method') continue;
    // A direct self-call: a 'call' edge whose source function === target function
    const selfCall = project.edges.some(
      (e) => e.kind === 'call' && e.source === sym.id && e.target === sym.id,
    );
    if (selfCall) {
      sym.isRecursive = true;
      // augment edge already present; ensure one marked 'recursion'
      const rec = project.edges.find((e) => e.kind === 'recursion' && e.source === sym.id && e.target === sym.id);
      if (!rec) {
        project.edges.push({
          id: uid('edge'),
          source: sym.id,
          target: sym.id,
          kind: 'recursion',
          label: 'self',
          direction: 'back',
          confidence: 'high',
        });
      }
    }
  }
}

/* ------------------------- Complexity ------------------------- */

function computeComplexityAll(project: CodeProject): void {
  // Compute per function by scanning its subtree of symbols.
  for (const sym of project.symbols.values()) {
    if (sym.kind === 'function' || sym.kind === 'method') {
      sym.complexity = computeComplexity(project, sym);
    }
  }
}

function computeComplexity(project: CodeProject, fn: CodeSymbol): ComplexityMetrics {
  const subtree = collectSubtree(project, fn.id);
  let cyclomatic = 1;
  let branches = 0;
  let loops = 0;
  let calls = 0;
  let maxNesting = 0;
  let statements = 0;

  let currentNest = 0;
  let minLine = fn.range.lineStart;
  let maxLine = fn.range.lineEnd;

  for (const s of subtree) {
    minLine = Math.min(minLine, s.range.lineStart);
    maxLine = Math.max(maxLine, s.range.lineEnd);
    if (s.kind === 'condition') {
      cyclomatic++;
      branches++;
    } else if (s.kind === 'loop') {
      cyclomatic++;
      loops++;
    } else if (s.kind === 'return') {
      cyclomatic++;
    } else if (s.kind === 'try') {
      // each handler adds a path
    } else if (s.kind === 'expression' && s.metadata?.callee) {
      calls++;
    }
  }

  // nesting depth via condition/loop parent chains
  maxNesting = computeNesting(project, subtree);
  statements = subtree.length;
  const loc = Math.max(1, maxLine - minLine + 1);
  const cognitive = cyclomatic + branches + loops * 2 + maxNesting;

  const rating: ComplexityRating =
    cognitive >= 18 ? 'severe' : cognitive >= 10 ? 'high' : cognitive >= 5 ? 'moderate' : 'low';

  return { cyclomatic, branches, loops, calls, maxNesting, statements, loc, cognitive, rating };
}

function collectSubtree(project: CodeProject, rootId: string): CodeSymbol[] {
  const out: CodeSymbol[] = [];
  const visited = new Set<string>();
  const stack = [...(project.symbols.get(rootId)?.childrenIds ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const s = project.symbols.get(id);
    if (!s) continue;
    out.push(s);
    stack.push(...s.childrenIds);
  }
  return out;
}

function computeNesting(project: CodeProject, subtree: CodeSymbol[]): number {
  // nesting = longest chain of condition/loop where each is a descendant (contains) of prior
  const kindSet = new Set(subtree.filter((s) => s.kind === 'condition' || s.kind === 'loop').map((s) => s.id));
  let maxDepth = 0;
  const depthCache = new Map<string, number>();

  const depthOf = (id: string): number => {
    if (depthCache.has(id)) return depthCache.get(id)!;
    const s = project.symbols.get(id);
    if (!s || !s.parentId || !kindSet.has(s.parentId)) {
      depthCache.set(id, 1);
      return 1;
    }
    const d = depthOf(s.parentId) + 1;
    depthCache.set(id, d);
    return d;
  };

  for (const id of kindSet) {
    maxDepth = Math.max(maxDepth, depthOf(id));
  }
  return maxDepth;
}

/* ------------------------- Stats ------------------------- */

function computeStats(project: CodeProject): void {
  let functions = 0, classes = 0, variables = 0, loops = 0, conditions = 0, imports = 0, recursive = 0, maxC = 0;
  for (const s of project.symbols.values()) {
    switch (s.kind) {
      case 'function': case 'method': functions++; break;
      case 'class': classes++; break;
      case 'variable': variables++; break;
      case 'loop': loops++; break;
      case 'condition': conditions++; break;
      case 'import': imports++; break;
    }
    if (s.isRecursive) recursive++;
    if (s.complexity) maxC = Math.max(maxC, s.complexity.cognitive);
  }
  project.stats = {
    functions, classes, variables, loops, conditions, imports,
    edges: project.edges.length, files: project.files.length,
    maxComplexity: maxC, recursive,
  };
}

/* ------------------------- Explanations ------------------------- */

export function buildExplanations(project: CodeProject): void {
  for (const sym of project.symbols.values()) {
    sym.explanation = explainSymbol(sym, project);
  }
}

function explainSymbol(sym: CodeSymbol, project: CodeProject): string {
  switch (sym.kind) {
    case 'function':
    case 'method': {
      const c = sym.complexity;
      const calls = project.edges.filter((e) => e.kind === 'call' && e.source === sym.id);
      const calledBy = project.edges.filter((e) => e.kind === 'call' && e.target === sym.id);
      const parts = [`Function "${sym.name}"`];
      if (sym.params && sym.params.length) parts.push(`takes ${sym.params.length} parameter(s): ${sym.params.join(', ')}.`);
      if (calls.length) parts.push(`Calls ${calls.length} known function(s).`);
      if (calledBy.length) parts.push(`Called by ${calledBy.length} function(s).`);
      if (c) parts.push(`Cognitive complexity ${c.cognitive} (${c.rating}).`);
      if (sym.isRecursive) parts.push('This function is recursive — it calls itself.');
      return parts.join(' ');
    }
    case 'loop': {
      const l = sym.loop;
      if (!l) return 'A loop.';
      if (l.loopKind === 'for') {
        return `A for-loop${l.init ? ` that initializes ${l.init}` : ''}${l.condition ? `, repeats while ${l.condition}` : ''}${l.update ? `, and updates via ${l.update}` : ''}.`;
      }
      if (l.loopKind === 'while') {
        return `A while-loop that repeats as long as ${l.condition ?? 'the condition'} is true.`;
      }
      if (l.loopKind === 'do-while') {
        return `A do-while-loop that runs the body once, then repeats while ${l.condition ?? 'the condition'} is true.`;
      }
      if (l.loopKind === 'for-of' || l.loopKind === 'for-in') {
        return `A ${l.loopKind} loop iterating over ${l.iterable ?? 'a collection'}.`;
      }
      return 'A loop.';
    }
    case 'condition': {
      const c = sym.condition;
      if (c?.conditionKind === 'switch-case') return `A switch branch on ${c.test ?? 'a value'}.`;
      if (c?.conditionKind === 'else-if') return `An else-if branch (when the previous condition was false) testing ${c.test ?? 'a condition'}.`;
      return `A conditional branch that tests ${c?.test ?? 'a condition'}.`;
    }
    case 'class':
    case 'interface':
    case 'struct':
    case 'enum':
    case 'type':
    case 'object':
    case 'module': {
      const noun =
        sym.kind === 'interface' ? 'interface'
          : sym.kind === 'struct' ? 'struct'
          : sym.kind === 'enum' ? 'enum'
          : sym.kind === 'type' ? 'type'
          : sym.kind === 'module' ? 'module'
          : sym.kind === 'object' ? 'object'
          : 'class';
      const bases = project.edges
        .filter((e) => (e.kind === 'inherits' || e.kind === 'implements') && e.source === sym.id)
        .map((e) => {
          const t = project.symbols.get(e.target);
          return t?.name ?? e.label;
        })
        .filter(Boolean);
      let s = `A ${noun} "${sym.name}" with ${sym.childrenIds.length} member(s).`;
      if (bases.length) s += ` It extends/implements ${bases.join(', ')}.`;
      return s;
    }
    case 'import':
      return `Imports from "${sym.importTarget ?? sym.name}"${sym.isExternal ? ' (external dependency).' : ' (local file).'}`;
    case 'return':
      return `Returns ${sym.metadata?.expression ? `the value "${sym.metadata.expression}"` : 'from the enclosing function'}.`;
    case 'throw':
      return `Throws ${sym.metadata?.expression ? `"${sym.metadata.expression}"` : 'an error'}.`;
    case 'try':
      return `A try/catch block that guards against errors.`;
    case 'variable':
    case 'parameter':
      return `${sym.kind === 'parameter' ? 'Parameter' : 'Variable'} "${sym.name}"${sym.metadata?.op ? ` (assigned with ${sym.metadata.op})` : ''}.`;
    case 'pointer':
      return `Pointer "${sym.name}" — references another variable's address.`;
    case 'reference':
      return `Reference "${sym.name}" — an alias to another variable.`;
    case 'borrow':
      return `Borrow "${sym.name}" — holds a reference to another value (e.g. ${sym.metadata?.borrowTarget ? `borrows ${String(sym.metadata.borrowTarget)}` : 'by reference'}).`;
    case 'concurrency': {
      const spawns = project.edges.filter((e) => e.kind === 'spawns' && e.source === sym.id);
      return `Concurrency primitive "${sym.name}"${spawns.length ? ` — spawns ${spawns.length} task(s)` : ''}.`;
    }
    case 'external_api':
      return `External API / runtime call "${sym.name}".`;
    default:
      return `${sym.kind}: ${sym.name}`;
  }
}

/* ------------------------- Public entrypoint ------------------------- */

export interface AnalyzeOptions {
  name?: string;
  withExplanations?: boolean;
}

export function analyzeFiles(files: FileInput[], opts: AnalyzeOptions = {}): CodeProject {
  const project = buildProject(files, opts.name ?? 'Project');
  if (opts.withExplanations !== false) {
    buildExplanations(project);
  }
  return project;
}

export type { Diagnostic, EdgeKind, Confidence };
