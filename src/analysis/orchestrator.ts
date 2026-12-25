/**
 * Analysis orchestrator — the high-level pipeline invoked whenever code changes.
 *
 *   source code (+ language)
 *     -> parser (per language)
 *     -> CodeModel (CodeProject)
 *     -> CFG + data-flow + call/dep enrichment
 *     -> GraphModel (via buildGraph with view/filters)
 *
 * Kept framework-agnostic so it runs identically on the main thread or in a worker.
 */

import type { CodeProject } from '@/types/ir';
import { analyzeFiles, buildExplanations } from './buildIr';
import { enrichWithCFG } from './controlFlow';
import { enrichWithDataFlow } from './dataFlow';
import { buildGraph, type AbstractionLevel, type BuildGraphOptions } from '@/graph/graphBuilder';
import type { GraphModel, GraphView, NodeFilterKind } from '@/types/graph';
import { detectLanguageFromContent, detectLanguageFromPath, isLanguageSupported } from './language/detect';
import type { LanguageId } from '@/types/ir';

export interface AnalyzeFileInput {
  name: string;
  path: string;
  source: string;
  /** Explicit language metadata for *this* file. Wins over any detection. */
  language?: LanguageId;
}

export interface AnalyzeInput {
  files: AnalyzeFileInput[];
  /**
   * Project-level language hint (e.g. the language tab a sample was loaded from).
   * It is a last resort only: it never overrides a file's explicit language, and it
   * never overrides a language detected from that file's extension or content, so a
   * mixed-language project keeps one parser per file.
   */
  language?: LanguageId;
}

/** Where a file's language came from — exposed for diagnostics and tests. */
export type LanguageSource = 'explicit' | 'extension' | 'content' | 'project' | 'none';

export interface ResolvedFileLanguage {
  language: LanguageId;
  via: LanguageSource;
}

/**
 * Resolve the language for a single file, independently of every other file.
 *
 * Precedence: explicit metadata → extension → content sniff → project hint → unknown.
 */
export function resolveFileLanguage(
  file: AnalyzeFileInput,
  projectLanguage?: LanguageId,
): ResolvedFileLanguage {
  const explicit = file.language;
  if (explicit && explicit !== 'unknown' && isLanguageSupported(explicit)) {
    return { language: explicit, via: 'explicit' };
  }

  const byPath = detectLanguageFromPath(file.path || file.name);
  if (byPath !== 'unknown') return { language: byPath, via: 'extension' };

  const byContent = detectLanguageFromContent(file.source);
  if (byContent !== 'unknown') return { language: byContent, via: 'content' };

  if (projectLanguage && projectLanguage !== 'unknown' && isLanguageSupported(projectLanguage)) {
    return { language: projectLanguage, via: 'project' };
  }

  return { language: 'unknown', via: 'none' };
}

export interface AnalyzeOutput {
  project: CodeProject;
  graph: GraphModel;
  error?: string;
  unsupported?: boolean;
}

export function runAnalysis(
  input: AnalyzeInput,
  view: GraphView,
  filters: Record<NodeFilterKind, boolean>,
  level: AbstractionLevel,
  focusScopeId?: string | null,
): AnalyzeOutput {
  // Each file is resolved on its own: a project-level hint must never force one
  // parser onto files that carry their own language or a recognizable one.
  const files = input.files.map((f) => ({
    name: f.name,
    path: f.path,
    source: f.source,
    language: resolveFileLanguage(f, input.language).language,
  }));

  const supported = files.filter((f) => isLanguageSupported(f.language));
  const primaryLang: LanguageId =
    supported[0]?.language ?? files[0]?.language ?? input.language ?? 'unknown';

  if (!files.length) {
    return { project: emptyProject(primaryLang), graph: emptyGraph() };
  }

  if (!supported.length) {
    // Nothing in the project is analyzable: build the files anyway so the UI can
    // show per-file "unsupported" diagnostics instead of a blank screen.
    const project = analyzeFiles(files, { withExplanations: false });
    return { project, graph: emptyGraph(), unsupported: true };
  }

  let project: CodeProject;
  try {
    project = analyzeFiles(files, { name: 'Project', withExplanations: false });
  } catch (e) {
    return {
      project: emptyProject(primaryLang, e instanceof Error ? e.message : String(e)),
      graph: emptyGraph(),
      error: e instanceof Error ? e.message : String(e),
    };
  }

  // Enrichment passes
  enrichWithCFG(project);
  enrichWithDataFlow(project);
  buildExplanations(project); // last, so it can describe everything the passes added

  const opts: BuildGraphOptions = { view, filters, level, focusScopeId };
  const graph = buildGraph(project, opts);

  return { project, graph };
}

function emptyGraph(): GraphModel {
  return { nodes: [], edges: [] };
}

function emptyProject(language: LanguageId, message?: string): CodeProject {
  return {
    id: message ? 'err' : 'empty',
    name: message ? 'Error' : 'Project',
    language,
    files: [],
    symbols: new Map(),
    edges: [],
    createdAt: Date.now(),
    diagnostics: message ? [{ level: 'error', message }] : [],
    stats: emptyStats(),
  };
}

function emptyStats() {
  return { functions: 0, classes: 0, variables: 0, loops: 0, conditions: 0, imports: 0, edges: 0, files: 0, maxComplexity: 0, recursive: 0 };
}
