import { describe, it, expect } from 'vitest';
import { analyzeFiles } from '@/analysis/buildIr';
import { buildCFG, enrichWithCFG, listFunctions, type ControlFlowGraph } from '@/analysis/controlFlow';
import type { LanguageId } from '@/types/ir';

/*
 * Control-flow regression suite.
 *
 * The previous suite only checked that *some* branch / loop edge existed, which
 * passes even when a branch body is attached to the wrong side, when only the first
 * statement of a body is inside it, or when the second statement of an `else` is
 * treated as a `true` branch. These tests assert the actual block topology.
 */

const IF_ELSE = `function classify(n) {
  if (n > 0) {
    positive(n);
    record(n);
  } else {
    negative(n);
    warn(n);
    notify(n);
  }
  return n;
}`;

const NESTED_IF = `function gate(a, b) {
  if (a) {
    if (b) {
      inner();
    }
    tail();
  }
  done();
}`;

const FOR_LOOP = `function total(items) {
  let sum = 0;
  for (let i = 0; i < items.length; i++) {
    visit(i);
    accumulate(i);
  }
  finish(sum);
}`;

const NESTED_LOOPS = `function grid(n) {
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      cell(i, j);
    }
    row(i);
  }
  done();
}`;

const EARLY_RETURN = `function check(v) {
  if (v < 0) {
    reject(v);
    return -1;
  }
  accept(v);
  return v;
}`;

const C_IF_ELSE = `int classify(int n) {
  if (n > 0) {
    int high = n;
    int higher = high;
  } else {
    int low = 0;
  }
  return n;
}`;

const PY_IF_ELSE = `def classify(n):
    if n > 0:
        high = n
        higher = high
    else:
        low = 0
    return n
`;

const PY_FOR_LOOP = `def total(items):
    for item in items:
        visit(item)
        record(item)
    return items
`;

const FIXTURES: [string, string, LanguageId][] = [
  ['if/else', IF_ELSE, 'javascript'],
  ['nested if', NESTED_IF, 'javascript'],
  ['for loop', FOR_LOOP, 'javascript'],
  ['nested loops', NESTED_LOOPS, 'javascript'],
  ['early return', EARLY_RETURN, 'javascript'],
  ['C if/else', C_IF_ELSE, 'c'],
  ['Python if/else', PY_IF_ELSE, 'python'],
  ['Python for loop', PY_FOR_LOOP, 'python'],
];

function projectOf(source: string, language: LanguageId = 'javascript') {
  return analyzeFiles([{ path: 'm.src', name: 'm.src', source, language }]);
}

function analyze(source: string, language: LanguageId = 'javascript') {
  const project = projectOf(source, language);
  enrichWithCFG(project);
  const fn = listFunctions(project)[0];
  expect(fn, 'fixture should declare a callable').toBeTruthy();
  const cfg = buildCFG(project, fn.id);
  expect(cfg).toBeTruthy();
  return { project, fn, cfg: cfg! };
}

/** First block whose label starts with `prefix` (labels are symbol names). */
function block(cfg: ControlFlowGraph, prefix: string) {
  const found = cfg.blocks.filter((b) => b.label.startsWith(prefix));
  expect(found.length, `expected a block labelled '${prefix}…'`).toBeGreaterThan(0);
  return found[0];
}

function outs(cfg: ControlFlowGraph, id: string, kind?: string) {
  return cfg.edges.filter((e) => e.source === id && (!kind || e.kind === kind));
}

function ins(cfg: ControlFlowGraph, id: string, kind?: string) {
  return cfg.edges.filter((e) => e.target === id && (!kind || e.kind === kind));
}

/** Single control-flow successor (branch/loop bodies are linear chains). */
function next(cfg: ControlFlowGraph, id: string): string | undefined {
  return outs(cfg, id, 'control-flow')[0]?.target;
}

function reachable(cfg: ControlFlowGraph, startId: string): Set<string> {
  const seen = new Set<string>();
  const stack = [startId];
  while (stack.length) {
    const id = stack.pop()!;
    if (!seen.has(id)) {
      seen.add(id);
      for (const e of outs(cfg, id)) stack.push(e.target);
    }
  }
  return seen;
}

describe('CFG — if / else branches', () => {
  it('puts every statement of the if body on the true branch', () => {
    const { cfg } = analyze(IF_ELSE);
    const cond = block(cfg, 'if (');
    const trueEdge = outs(cfg, cond.id, 'true-branch');
    expect(trueEdge).toHaveLength(1);

    const positive = block(cfg, 'positive');
    const record = block(cfg, 'record');
    expect(trueEdge[0].target).toBe(positive.id);
    // The second statement of the body stays on the branch, after the first.
    expect(next(cfg, positive.id)).toBe(record.id);
  });

  it('puts every statement of the else body on the false branch', () => {
    const { cfg } = analyze(IF_ELSE);
    const cond = block(cfg, 'if (');
    const falseEdge = outs(cfg, cond.id, 'false-branch');
    expect(falseEdge).toHaveLength(1);

    const negative = block(cfg, 'negative');
    const warn = block(cfg, 'warn');
    const notify = block(cfg, 'notify');
    expect(falseEdge[0].target).toBe(negative.id);
    expect(next(cfg, negative.id)).toBe(warn.id);
    expect(next(cfg, warn.id)).toBe(notify.id);
  });

  it('joins both branches on a single merge block', () => {
    const { cfg } = analyze(IF_ELSE);
    const cond = block(cfg, 'if (');
    const merge = block(cfg, 'continue');

    expect(merge.kind).toBe('merge');
    // The else-side marker "continue" belongs to the condition it merges.
    expect(merge.symbolId).toBe(cond.symbolId);

    const record = block(cfg, 'record');
    const notify = block(cfg, 'notify');
    expect(next(cfg, record.id)).toBe(merge.id);
    expect(next(cfg, notify.id)).toBe(merge.id);
    expect(ins(cfg, merge.id, 'control-flow')).toHaveLength(2);

    // Statements after the if continue from the merge, not from a branch.
    expect(next(cfg, merge.id)).toBe(block(cfg, 'return n').id);
  });

  it('never lets one branch reach the other branch’s statements', () => {
    const { cfg } = analyze(IF_ELSE);
    const positive = block(cfg, 'positive');
    const negative = block(cfg, 'negative');
    const record = block(cfg, 'record');
    const warn = block(cfg, 'warn');

    expect(reachable(cfg, positive.id).has(negative.id)).toBe(false);
    expect(reachable(cfg, positive.id).has(warn.id)).toBe(false);
    expect(reachable(cfg, negative.id).has(record.id)).toBe(false);
    // ...and the condition doesn't hang extra statements off itself.
    expect(outs(cfg, positive.id)).toHaveLength(1);
    expect(outs(cfg, negative.id)).toHaveLength(1);
  });

  it('records branch bodies for the C-like parser too', () => {
    const { cfg } = analyze(C_IF_ELSE, 'c');
    const cond = block(cfg, 'if (');
    const high = block(cfg, 'high');
    const higher = block(cfg, 'higher');
    const low = block(cfg, 'low');

    expect(outs(cfg, cond.id, 'true-branch')[0].target).toBe(high.id);
    expect(next(cfg, high.id)).toBe(higher.id);

    // `else { … }` is its own condition block carrying the else body.
    const elseBlock = block(cfg, 'else');
    expect(outs(cfg, cond.id, 'false-branch')[0].target).toBe(elseBlock.id);
    expect(reachable(cfg, elseBlock.id).has(low.id)).toBe(true);
    expect(reachable(cfg, high.id).has(low.id)).toBe(false);
  });


});

describe('CFG — nested conditions', () => {
  it('nests the inner condition inside the outer true branch', () => {
    const { cfg } = analyze(NESTED_IF);
    const outer = block(cfg, 'if (a)');
    const inner = block(cfg, 'if (b)');

    expect(outer.kind).toBe('condition');
    expect(inner.kind).toBe('condition');
    expect(outs(cfg, outer.id, 'true-branch')[0].target).toBe(inner.id);
    // An empty outer else goes straight to the outer merge.
    expect(outs(cfg, outer.id, 'false-branch')[0].target).toBe(block(cfg, 'continue').id);
  });

  it('gives each condition its own merge, with the inner merge feeding the outer', () => {
    const { cfg } = analyze(NESTED_IF);
    const outer = block(cfg, 'if (a)');
    const inner = block(cfg, 'if (b)');
    const merges = cfg.blocks.filter((b) => b.kind === 'merge');
    expect(merges).toHaveLength(2);

    const innerMerge = merges.find((m) => m.symbolId === inner.symbolId)!;
    const outerMerge = merges.find((m) => m.symbolId === outer.symbolId)!;
    expect(innerMerge).toBeTruthy();
    expect(outerMerge).toBeTruthy();
    expect(innerMerge.id).not.toBe(outerMerge.id);

    // inner: `if (b) inner();` then the rest of the outer body
    const work = block(cfg, 'inner(');
    expect(outs(cfg, inner.id, 'true-branch')[0].target).toBe(work.id);
    expect(next(cfg, work.id)).toBe(innerMerge.id);
    expect(next(cfg, innerMerge.id)).toBe(block(cfg, 'tail(').id);
    expect(next(cfg, block(cfg, 'tail(').id)).toBe(outerMerge.id);
    expect(next(cfg, outerMerge.id)).toBe(block(cfg, 'done(').id);
  });
});

describe('CFG — loops', () => {
  it('puts the whole loop body between the loop-body and loop-back edges', () => {
    const { cfg } = analyze(FOR_LOOP);
    const loop = block(cfg, 'for ');
    const visit = block(cfg, 'visit(');
    const accumulate = block(cfg, 'accumulate(');

    expect(loop.kind).toBe('loop');
    const bodyEdges = outs(cfg, loop.id, 'loop-body');
    expect(bodyEdges).toHaveLength(1);
    expect(bodyEdges[0].label).toBe('body');
    expect(bodyEdges[0].target).toBe(visit.id);

    // Second body statement is still inside the body...
    expect(next(cfg, visit.id)).toBe(accumulate.id);

    // ...and the body loops back to the condition block.
    const backEdges = outs(cfg, accumulate.id, 'loop-back');
    expect(backEdges).toHaveLength(1);
    expect(backEdges[0].target).toBe(loop.id);
    expect(backEdges[0].back).toBe(true);
    expect(cfg.edges.filter((e) => e.kind === 'loop-back')).toHaveLength(1);
  });

  it('exposes the exit path separately from the body path', () => {
    const { cfg } = analyze(FOR_LOOP);
    const loop = block(cfg, 'for ');
    const exit = block(cfg, 'loop exit');
    const visit = block(cfg, 'visit(');

    expect(outs(cfg, loop.id, 'false-branch')).toHaveLength(1);
    expect(outs(cfg, loop.id, 'false-branch')[0].label).toBe('exit');
    expect(outs(cfg, loop.id, 'false-branch')[0].target).toBe(exit.id);

    // Statements after the loop hang off the exit, not the body.
    const finish = block(cfg, 'finish(');
    expect(next(cfg, exit.id)).toBe(finish.id);
    for (const bodyBlock of [visit.id, block(cfg, 'accumulate(').id]) {
      expect(outs(cfg, bodyBlock).some((e) => e.target === finish.id)).toBe(false);
      expect(outs(cfg, bodyBlock).some((e) => e.target === exit.id)).toBe(false);
    }
  });

  it('nests loops so each body only loops back to its own condition', () => {
    const { cfg } = analyze(NESTED_LOOPS);
    const outer = block(cfg, 'for (let i');
    const inner = block(cfg, 'for (let j');
    const cellBlock = block(cfg, 'cell(');
    const row = block(cfg, 'row(');

    // The inner loop is the first thing in the outer body.
    expect(outs(cfg, outer.id, 'loop-body')[0].target).toBe(inner.id);

    const innerBack = outs(cfg, cellBlock.id, 'loop-back');
    expect(innerBack).toHaveLength(1);
    expect(innerBack[0].target).toBe(inner.id);

    const outerBack = outs(cfg, row.id, 'loop-back');
    expect(outerBack).toHaveLength(1);
    expect(outerBack[0].target).toBe(outer.id);

    // The inner loop exits before the rest of the outer body runs.
    const innerExit = cfg.blocks.find((b) => b.kind === 'merge' && b.label === 'loop exit' && b.symbolId === inner.symbolId)!;
    expect(next(cfg, innerExit.id)).toBe(row.id);
    // The inner body never jumps straight to the code that follows the inner loop.
    expect(outs(cfg, cellBlock.id).some((e) => e.target === row.id)).toBe(false);

    const outerExit = cfg.blocks.find((b) => b.kind === 'merge' && b.symbolId === outer.symbolId)!;
    expect(outerExit.id).not.toBe(innerExit.id);
    expect(next(cfg, outerExit.id)).toBe(block(cfg, 'done(').id);
  });
});

describe('CFG — early returns', () => {
  it('keeps a return inside its branch and joins at the merge', () => {
    const { cfg } = analyze(EARLY_RETURN);
    const cond = block(cfg, 'if (');
    const reject = block(cfg, 'reject(');
    const ret = block(cfg, 'return -1');

    expect(ret.kind).toBe('return');
    expect(outs(cfg, cond.id, 'true-branch')[0].target).toBe(reject.id);
    expect(next(cfg, reject.id)).toBe(ret.id);

    // The return ends its branch: its only successor is the merge.
    const merge = block(cfg, 'continue');
    expect(outs(cfg, ret.id)).toHaveLength(1);
    expect(next(cfg, ret.id)).toBe(merge.id);
    expect(next(cfg, merge.id)).toBe(block(cfg, 'accept(').id);
  });

  it('returns through the second branch independently of the first', () => {
    const { cfg } = analyze(EARLY_RETURN);
    const cond = block(cfg, 'if (');
    const reject = block(cfg, 'reject(');

    // The empty else goes straight to the merge; `reject` is never on it.
    expect(outs(cfg, cond.id, 'false-branch')[0].target).toBe(block(cfg, 'continue').id);
    expect(reachable(cfg, block(cfg, 'continue').id).has(reject.id)).toBe(false);
  });
});

describe('CFG — structural invariants', () => {
  it.each(FIXTURES)('%s: has no self edges and no duplicate edges', (_name, source, language) => {
    const { cfg } = analyze(source, language);
    const keys = cfg.edges.map((e) => `${e.source}->${e.target}#${e.kind}#${e.label ?? ''}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(cfg.edges.every((e) => e.source !== e.target)).toBe(true);
  });

  it.each(FIXTURES)('%s: gives every block a real symbol and reaches it from the entry', (_name, source, language) => {
    const { project, fn, cfg } = analyze(source, language);
    const entry = cfg.blocks[0];
    expect(entry.symbolId).toBe(fn.id);
    expect(entry.label).toBe(`▶ ${fn.name}`);
    expect(reachable(cfg, entry.id).size).toBe(cfg.blocks.length);

    for (const b of cfg.blocks) {
      expect(project.symbols.has(b.symbolId), `block ${b.id} (${b.label}) has a real symbol`).toBe(true);
      if (b.id !== entry.id) expect(ins(cfg, b.id).length, `block ${b.label} has an incoming edge`).toBeGreaterThan(0);
    }
  });

  it.each(FIXTURES)('%s: ends on a single exit block', (_name, source, language) => {
    const { cfg } = analyze(source, language);
    const exits = cfg.blocks.filter((b) => b.label === '■ exit');
    expect(exits).toHaveLength(1);
    expect(exits[0].kind).toBe('return');
    expect(outs(cfg, exits[0].id)).toHaveLength(0);

    const funcs = cfg.blocks.filter((b) => b.kind === 'function');
    expect(funcs).toHaveLength(1);
  });

  it('enriches the project with symbol-level CFG edges without self or duplicate edges', () => {
    const { project, cfg } = analyze(IF_ELSE);
    const cfgEdgeKinds = new Set(cfg.edges.map((e) => e.kind));
    const projectCfgEdges = project.edges.filter((e) => cfgEdgeKinds.has(e.kind));

    expect(projectCfgEdges.length).toBeGreaterThan(0);
    expect(projectCfgEdges.some((e) => e.kind === 'true-branch')).toBe(true);
    expect(projectCfgEdges.some((e) => e.kind === 'false-branch')).toBe(true);
    expect(projectCfgEdges.every((e) => e.source !== e.target)).toBe(true);

    const keys = projectCfgEdges.map((e) => `${e.source}->${e.target}#${e.kind}#${e.label ?? ''}`);
    expect(new Set(keys).size).toBe(keys.length);

    for (const e of projectCfgEdges) {
      expect(project.symbols.has(e.source)).toBe(true);
      expect(project.symbols.has(e.target)).toBe(true);
    }
  });
});
