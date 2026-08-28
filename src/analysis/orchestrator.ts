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
import { detectLanguageFromPath, isLanguageSupported } from './language/detect';
import type { LanguageId } from '@/types/ir';

export interface AnalyzeInput {
  files: { name: string; path: string; source: string }[];
  /** Per-file language override; otherwise detected from extension. */
  language?: LanguageId;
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
  const files = input.files.map((f) => ({
    name: f.name,
    path: f.path,
    source: f.source,
    language: input.language ?? detectLanguageFromPath(f.path),
  }));

  const primaryLang = files[0].language;
  if (!isLanguageSupported(primaryLang)) {
    // Build a minimal project so the UI can show the unsupported message.
    const project = analyzeFiles(files, { withExplanations: false });
    const graph = emptyGraph();
    return { project, graph, unsupported: true };
  }

  let project: CodeProject;
  try {
    project = analyzeFiles(files, { name: 'Project', withExplanations: true });
  } catch (e) {
    return {
      project: { id: 'err', name: 'Error', language: primaryLang, files: [], symbols: new Map(), edges: [], createdAt: Date.now(), diagnostics: [{ level: 'error', message: String(e) }], stats: emptyStats() },
      graph: emptyGraph(),
      error: e instanceof Error ? e.message : String(e),
    };
  }

  // Enrichment passes
  enrichWithCFG(project);
  enrichWithDataFlow(project);
  buildExplanations(project);

  const opts: BuildGraphOptions = { view, filters, level, focusScopeId };
  const graph = buildGraph(project, opts);

  return { project, graph };
}

function emptyGraph(): GraphModel {
  return { nodes: [], edges: [] };
}
function emptyStats() {
  return { functions: 0, classes: 0, variables: 0, loops: 0, conditions: 0, imports: 0, edges: 0, files: 0, maxComplexity: 0, recursive: 0 };
}
