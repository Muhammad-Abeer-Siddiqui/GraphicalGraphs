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
import { hashId } from '@/utils/id';
import { countLines } from '@/utils/source';

interface FileInput {
  path: string;
  name: string;
  source: string;
  language: LanguageId;
}

export function buildProject(files: FileInput[], name = 'Project', withExplanations = true): CodeProject {
  const project: CodeProject = {
    id: 'proj',
    name,
    // Project metadata is a summary, not a parser choice: report the first language
    // we can actually analyze so a mixed project is never labelled 'unknown' just
    // because its first file is unsupported.
    language: files.find((f) => isLanguageSupported(f.language))?.language ?? files[0]?.language ?? 'unknown',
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
  resolveTypes(project);
  resolveCalls(project);
  resolveImports(project);
  detectRecursion(project);
  assignEdgeIds(project);
  computeComplexityAll(project);
  computeStats(project);
  if (withExplanations) buildExplanations(project);

  return project;
}

function buildFile(project: CodeProject, file: FileInput): CodeFile {
  const cf: CodeFile = {
    id: `file_${hashId(file.path)}`,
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
  // Ids are derived from *where a symbol sits* (its path of enclosing names), not from a
  // counter, so selection, focus and layout survive re-analysis while the user types.
  const paths = new Map<string, string>();
  const ordinals = new Map<string, number>();

  for (const raw of result.symbols) {
    const base = `${raw.parentId ? paths.get(raw.parentId) ?? '' : file.path}/${raw.kind}:${raw.name}`;
    const nth = ordinals.get(base) ?? 0;
    ordinals.set(base, nth + 1);
    const path = `${base}#${nth}`;
    paths.set(raw.id, path);
    const id = `sym_${hashId(path)}`;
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

  for (const id of cf.symbols) {
    const sym = project.symbols.get(id)!;
    if (sym.parentId) project.symbols.get(sym.parentId)?.childrenIds.push(id);
  }

  // Raw contains/call/data-flow edges
  for (const e of result.edges) {
    const source = e.source ? idMap.get(e.source) ?? fileRootId : fileRootId;
    const target = idMap.get(e.target);
    if (!target) continue;
    // self edges (imports / data-flow marker) on raw symbol use target==source id; remap
    const srcId = e.source === e.target ? target : source;
    project.edges.push({
      id: '',
      source: srcId,
      target,
      kind: e.kind,
      label: e.label,
      direction: e.kind === 'recursion' ? 'back' : 'forward',
      confidence: e.confidence ?? 'high',
      reason: e.reason,
    });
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

/**
 * Language family used for cross-file relationships. JavaScript and TypeScript share a
 * runtime and routinely import each other, so they resolve as one family; everything
 * else only relates to symbols written in the same language.
 */
function languageFamily(language: LanguageId | undefined): string {
  if (language === 'javascript' || language === 'typescript') return 'js';
  return language ?? 'unknown';
}

/** Give every edge a deterministic id built from its endpoints, kind and label. */
function assignEdgeIds(project: CodeProject): void {
  const seen = new Map<string, number>();
  for (const e of project.edges) {
    const key = `${e.source}>${e.target}>${e.kind}>${e.label ?? ''}`;
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    e.id = `edge_${hashId(nth ? `${key}>${nth}` : key)}`;
  }
}

const TYPE_KINDS = new Set(['class', 'struct', 'interface', 'enum', 'type']);

/** Index symbols by name, within a file and within a language family. */
function indexByName(project: CodeProject, include: (s: CodeSymbol) => boolean) {
  const language = new Map(project.files.map((f) => [f.path, languageFamily(f.language)]));
  const local = new Map<string, CodeSymbol[]>();
  const family = new Map<string, CodeSymbol[]>();
  const push = (m: Map<string, CodeSymbol[]>, k: string, s: CodeSymbol) => {
    const arr = m.get(k);
    if (arr) arr.push(s);
    else m.set(k, [s]);
  };
  for (const sym of project.symbols.values()) {
    if (!include(sym)) continue;
    push(local, `${sym.file}\u0000${sym.name}`, sym);
    push(family, `${language.get(sym.file)}\u0000${sym.name}`, sym);
  }
  /** Definitions of `name` visible from `file`: its own first, then its language family's. */
  return (file: string, name: string): CodeSymbol[] => {
    const own = language.get(file);
    const found = local.get(`${file}\u0000${name}`) ?? family.get(`${own}\u0000${name}`);
    if (found) return found;
    // Assembly is linked with C and C++, so calls cross between them.
    const linked = own === 'assembly' ? ['c', 'cpp'] : own === 'c' || own === 'cpp' ? ['assembly'] : [];
    return linked.map((l) => family.get(`${l}\u0000${name}`)).find(Boolean) ?? [];
  };
}

/**
 * Parsers record `class A extends B` as a self edge labelled "B", because B may live in
 * another file. Point those edges at the real type when the project defines it.
 */
function resolveTypes(project: CodeProject): void {
  const find = indexByName(project, (s) => TYPE_KINDS.has(s.kind));
  for (const e of project.edges) {
    if (e.source !== e.target || !e.label || (e.kind !== 'inherits' && e.kind !== 'implements')) continue;
    const from = project.symbols.get(e.source);
    if (!from) continue;
    const target = find(from.file, e.label).find((t) => t.id !== from.id);
    if (!target) continue;
    e.target = target.id;
    // `: IShape` cannot say whether IShape is an interface; its definition can.
    if (e.kind === 'inherits' && target.kind === 'interface' && from.kind !== 'interface') e.kind = 'implements';
  }
}

const SELF_NAMES = new Set(['this', 'self', 'Self', 'cls', 'super']);

function resolveCalls(project: CodeProject): void {
  const findFunction = indexByName(project, (s) => s.kind === 'function' || s.kind === 'method');
  const findType = indexByName(project, (s) => TYPE_KINDS.has(s.kind));

  /** Members of the type enclosing `sym`, or null outside any type. */
  const enclosingType = (sym: CodeSymbol): CodeSymbol | null => {
    let cur: CodeSymbol | undefined = sym;
    while (cur && !TYPE_KINDS.has(cur.kind)) cur = cur.parentId ? project.symbols.get(cur.parentId) : undefined;
    return cur ?? null;
  };
  const methodsNamed = (type: CodeSymbol | null | undefined, name: string): CodeSymbol[] =>
    (type?.childrenIds ?? []).map((c) => project.symbols.get(c)!).filter((c) => c.name === name && (c.kind === 'method' || c.kind === 'function'));
  const isBuiltin = (callee: string, member: string): boolean =>
    BUILTIN_CALLS.has(callee) || BUILTIN_CALLS.has(callee.replace(/\./g, '::')) || BUILTIN_CALLS.has(member);

  const lookup = (sym: CodeSymbol, callee: string): { targets: CodeSymbol[]; confidence: Confidence } => {
    const exact = findFunction(sym.file, callee);
    if (exact.length) {
      // `f()` inside a class with its own `f` means that one (Java, C++, C#).
      const own = methodsNamed(enclosingType(sym), callee);
      return { targets: own.length ? own : exact, confidence: 'high' };
    }
    const parts = callee.split(/\?\.|\.|::/);
    const member = parts[parts.length - 1];
    if (parts.length > 1) {
      const receiver = parts[parts.length - 2];
      if (parts.length === 2) {
        const owner = SELF_NAMES.has(receiver) ? enclosingType(sym) : undefined;
        const targets = owner
          ? methodsNamed(owner, member)
          : findType(sym.file, receiver).flatMap((t) => methodsNamed(t, member)).concat(
              findType(sym.file, `impl ${receiver}`).flatMap((t) => methodsNamed(t, member)));
        if (targets.length) return { targets, confidence: 'high' };
      }
      // `obj.method()`: the receiver's type is unknown, so a match by name is a guess.
      // Skip names every standard library has, which would match far too eagerly.
      if (!isBuiltin(callee, member)) {
        const byName = findFunction(sym.file, member);
        if (byName.length) return { targets: byName, confidence: 'medium' };
      }
    }
    return { targets: [], confidence: 'unknown' };
  };

  // For each call-expression symbol, link to the called function.
  const existing = new Set<string>();
  const link = (source: string, target: string, kind: EdgeKind, label: string, confidence: Confidence, reason?: string) => {
    const key = `${source}->${target}#${kind}`;
    if (existing.has(key)) return;
    existing.add(key);
    project.edges.push({ id: '', source, target, kind, label, direction: 'forward', confidence, ...(reason ? { reason } : {}) });
  };

  for (const sym of [...project.symbols.values()]) {
    if (sym.kind !== 'expression' || !sym.metadata.callee) continue;
    const callee = sym.metadata.callee as string;
    // Attribute the call to the enclosing function (walk up through return /
    // condition / loop wrappers) so call + recursion graphs are correct even
    // when the call sits inside a `return` or `if`.
    const callerId = enclosingFunctionId(project, sym) ?? sym.parentId ?? sym.id;

    // `new Foo()` (and Python's `Foo()`) creates an instance.
    const type = findType(sym.file, callee)[0];
    if (type) link(callerId, type.id, 'instance-of', callee, 'high');

    const { targets, confidence } = lookup(sym, callee);
    if (targets.length === 1) {
      link(callerId, targets[0].id, 'call', callee, confidence);
    } else if (targets.length > 1) {
      // Ambiguous — overloads, or several types sharing a method name.
      for (const t of targets) link(callerId, t.id, 'call', callee, 'low', `"${callee}" has ${targets.length} possible definitions.`);
    } else if (type) {
      continue;
    } else if (isBuiltin(callee, callee.split(/\.|::/).pop()!)) {
      link(callerId, sym.id, 'call', callee, 'medium');
    } else {
      link(callerId, sym.id, 'unknown', callee, 'unknown',
        `No static definition found for "${callee}". This may be runtime-generated, imported from another module, or dynamic dispatch.`);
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
  const paths = project.files.map((f) => ({ path: normalizePath(f.path), family: languageFamily(f.language), file: f }));
  const rootOf = new Map<string, string>();
  for (const s of project.symbols.values()) if (s.kind === 'file') rootOf.set(s.file, s.id);

  // Parsers mark every import with a self edge; replace it with the resolved one.
  project.edges = project.edges.filter((e) => !(e.kind === 'imports' && e.source === e.target));

  const familyOf = new Map(project.files.map((f) => [f.path, languageFamily(f.language)]));
  for (const sym of project.symbols.values()) {
    if (sym.kind !== 'import' || !sym.importTarget) continue;
    const target = sym.importTarget;
    // Never resolve an import onto a file of a different language: `./util` from a
    // Python file must not become `util.js`.
    const candidates = paths.filter((p) => p.family === familyOf.get(sym.file) && p.file.path !== sym.file);
    const matched = matchImport(sym.file, target, candidates);
    if (matched) sym.isExternal = false;
    project.edges.push({
      id: '',
      source: sym.id,
      target: (matched && rootOf.get(matched.path)) ?? sym.id,
      kind: 'imports',
      label: target,
      direction: 'forward',
      confidence: matched ? 'high' : 'medium',
    });
  }
}

function normalizePath(p: string): string {
  const out: string[] = [];
  for (const part of p.replace(/\\/g, '/').split('/')) {
    if (part === '..' && out.length && out[out.length - 1] !== '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

/** Find the project file an import refers to, by exact relative path and then by name. */
function matchImport<F extends { path: string; file: CodeFile }>(from: string, target: string, files: F[]): CodeFile | null {
  const stem = (p: string) => p.replace(/\.[A-Za-z]+$/, '');
  // `.pkg.util` / `pkg.util` (Python, Java) use dots as separators.
  const slashed = /[/\\]/.test(target) || /\.(h|hpp|hxx|[mc]?[jt]sx?)$/i.test(target) ? target : target.replace(/^\.+/, '').replace(/\.|::/g, '/');
  const dir = from.replace(/\\/g, '/').replace(/[^/]*$/, '');
  const wanted = target.startsWith('.') && slashed === target ? normalizePath(dir + slashed) : normalizePath(slashed);
  const exact = files.find((f) => f.path === wanted || stem(f.path) === wanted || stem(f.path) === stem(wanted) || stem(f.path) === `${wanted}/index`);
  if (exact) return exact.file;
  // Uploaded files arrive without their folders, so fall back to a unique basename —
  // but only for imports that are clearly local.
  const base = stem(slashed.split('/').pop() ?? '');
  const isLocal = target.startsWith('.') || slashed !== target || !target.includes('/');
  const byName = isLocal && base ? files.filter((f) => stem(f.path.split('/').pop()!) === base) : [];
  return byName.length === 1 ? byName[0].file : null;
}

/* ------------------------- Recursion ------------------------- */

function detectRecursion(project: CodeProject): void {
  const calls = new Map<string, string[]>();
  for (const e of project.edges) {
    // Low-confidence edges are name guesses; do not accuse a function on their account.
    if (e.kind !== 'call' || e.confidence === 'low') continue;
    const kind = project.symbols.get(e.target)?.kind;
    if (kind !== 'function' && kind !== 'method') continue;
    const arr = calls.get(e.source);
    if (arr) arr.push(e.target);
    else calls.set(e.source, [e.target]);
  }

  for (const [id, targets] of calls) {
    const sym = project.symbols.get(id);
    if (!sym || (sym.kind !== 'function' && sym.kind !== 'method')) continue;
    if (targets.includes(id)) {
      sym.isRecursive = true;
      project.edges.push({ id: '', source: id, target: id, kind: 'recursion', label: 'self', direction: 'back', confidence: 'high' });
      continue;
    }
    // Mutual recursion: can this function reach itself through others?
    const via = new Map<string, string>(targets.map((t) => [t, id]));
    const queue = [...targets];
    for (let k = 0; k < queue.length; k++) {
      const at = queue[k];
      if (!(calls.get(at) ?? []).includes(id)) {
        for (const t of calls.get(at) ?? []) if (!via.has(t)) { via.set(t, at); queue.push(t); }
        continue;
      }
      const cycle: string[] = [];
      for (let c = at; c !== id; c = via.get(c)!) cycle.unshift(project.symbols.get(c)?.name ?? '?');
      sym.isRecursive = true;
      sym.metadata = { ...sym.metadata, recursiveVia: cycle };
      break;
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


  for (const s of subtree) {
    if (s.kind === 'condition') {
      // `else` and `default` add no decision, and a switch is counted by its cases.
      if (s.name === 'else' || s.name === 'default' || s.name === 'case _') continue;
      if (s.condition?.conditionKind === 'switch-case' && s.childrenIds.some((c) => project.symbols.get(c)?.condition?.conditionKind === 'switch-case')) continue;
      cyclomatic++;
      branches++;
    } else if (s.kind === 'loop') {
      cyclomatic++;
      loops++;
    } else if (s.kind === 'try' && (s.metadata.variant === 'catch' || s.metadata.variant === 'except')) {
      cyclomatic++; // each handler adds a path
    } else if (s.kind === 'expression' && s.metadata?.callee) {
      calls++;
    }
  }

  // nesting depth via condition/loop parent chains
  maxNesting = computeNesting(project, subtree);
  statements = subtree.length;
  // `a && b || c` hides extra decisions inside one test.
  for (const s of subtree) {
    const test = s.condition?.conditionKind !== 'switch-case' ? s.condition?.test : undefined;
    cyclomatic += ((test ?? s.loop?.condition ?? '').match(/&&|\|\||\band\b|\bor\b/g) ?? []).length;
  }
  const loc = Math.max(1, fn.range.lineEnd - fn.range.lineStart + 1);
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
      case 'class': case 'struct': case 'interface': case 'enum': classes++; break;
      case 'variable': case 'pointer': case 'reference': case 'borrow': variables++; break;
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
  const out = new Map<string, CodeEdge[]>();
  const into = new Map<string, CodeEdge[]>();
  for (const e of project.edges) {
    if (!out.get(e.source)?.push(e)) out.set(e.source, [e]);
    if (!into.get(e.target)?.push(e)) into.set(e.target, [e]);
  }
  for (const sym of project.symbols.values()) {
    sym.explanation = explainSymbol(sym, project, out.get(sym.id) ?? [], into.get(sym.id) ?? []);
  }
}

function explainSymbol(sym: CodeSymbol, project: CodeProject, out: CodeEdge[], into: CodeEdge[]): string {
  switch (sym.kind) {
    case 'function':
    case 'method': {
      const c = sym.complexity;
      const calls = out.filter((e) => e.kind === 'call');
      const calledBy = into.filter((e) => e.kind === 'call');
      const parts = [`${sym.kind === 'method' ? 'Method' : 'Function'} "${sym.name}"${sym.params?.length ? '' : '.'}`];
      if (sym.params && sym.params.length) parts.push(`takes ${sym.params.length} parameter(s): ${sym.params.join(', ')}.`);
      if (calls.length) parts.push(`Calls ${calls.length} known function(s).`);
      if (calledBy.length) parts.push(`Called by ${calledBy.length} function(s).`);
      if (c) parts.push(`Cognitive complexity ${c.cognitive} (${c.rating}).`);
      if (sym.isRecursive) {
        const via = sym.metadata.recursiveVia as string[] | undefined;
        parts.push(via ? `This function is recursive — it calls itself through ${via.join(' → ')}.` : 'This function is recursive — it calls itself.');
      }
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
      if (sym.name === 'else') return 'The branch taken when no earlier condition was true.';
      if (sym.name === 'default') return 'The branch taken when no case matches.';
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
      const bases = out
        .filter((e) => e.kind === 'inherits' || e.kind === 'implements')
        .map((e) => {
          const t = project.symbols.get(e.target);
          return t && t.id !== sym.id ? t.name : e.label;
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
      if (sym.metadata.instruction) return `Sets ${sym.name} to ${String(sym.metadata.value)} (${String(sym.metadata.instruction)}).`;
      if (sym.metadata.op === 'data') return `Data "${sym.name}", stored in memory: ${String(sym.metadata.value)}.`;
      return `${sym.kind === 'parameter' ? 'Parameter' : 'Variable'} "${sym.name}"${sym.metadata?.op ? ` (assigned with ${sym.metadata.op})` : ''}.`;
    case 'pointer':
      return `Pointer "${sym.name}" — references another variable's address.`;
    case 'reference':
      return `Reference "${sym.name}" — an alias to another variable.`;
    case 'borrow':
      return `Borrow "${sym.name}" — holds a reference to another value (e.g. ${sym.metadata?.borrowTarget ? `borrows ${String(sym.metadata.borrowTarget)}` : 'by reference'}).`;
    case 'concurrency': {
      const spawns = into.filter((e) => e.kind === 'spawns');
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
  return buildProject(files, opts.name ?? 'Project', opts.withExplanations !== false);
}

export type { Diagnostic, EdgeKind, Confidence };
