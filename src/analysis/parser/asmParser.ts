/**
 * Assembly parser.
 *
 * Assembly has no `if`, `while` or function blocks, only labels and jumps, so this
 * recovers them from the shape of the jumps:
 *
 *  - a jump backwards closes a loop that starts at its target;
 *  - a conditional jump forwards skips the body of an `if`, whose test is therefore the
 *    opposite of the jump's; if that body ends by jumping further on, what it jumps over
 *    is the `else`;
 *  - anything that fits neither stays visible as a jump.
 *
 * Reading individual instructions is the job of `asmSyntax.ts`.
 */

import type { Diagnostic, SourceRange } from '@/types/ir';
import { buildLineMap, rangeFromOffsets } from '@/utils/source';
import {
  detectArch, Interpreter, readInstruction, readLines, splitOperands,
  type Action, type AsmLine,
} from './asmSyntax';
import type { ParserResult, RawEdge, RawSymbol, SourceParser } from './types';

/** An instruction with its meaning. */
interface Step extends AsmLine { action: Action; mnemonic: string }

interface Label { name: string; line: AsmLine; at: number; local: boolean }

/** A stretch of instructions that is analyzed on its own: a routine or a macro. */
interface Routine { name: string; line: AsmLine; steps: Step[]; labels: Label[]; metadata: Record<string, unknown> }

/** Deeper nesting than this is drawn as plain jumps. */
const MAX_DEPTH = 40;

const LABEL = /^([A-Za-z_.$?@%][\w.$?@%]*|\d+)\s*:(?!:)\s*/;
const DATA = /^(?:(?:times\s+\S+\s+)?(?:d[bwdqto]|res[bwdqto])|s?byte|s?d?q?word|real[48]|\.(?:s?byte|[248]byte|short|h?word|half|long|int|quad|octa|dword|xword|ascii|asciz|string|zero|space|skip|fill|float|double|single))\b/i;
const NAMED_DATA = /^([A-Za-z_.$?@][\w.$?@]*)\s+((?:times\s+\S+\s+)?(?:d[bwdqto]|res[bwdqto]|s?byte|s?d?q?word|real[48]|equ)\b.*)$/i;
const isLocalLabel = (name: string) => /^(?:\.|\d+$|%%|@@|\$?L\d)/.test(name);

class AsmParser {
  private symbols: RawSymbol[] = [];
  private edges: RawEdge[] = [];
  private diagnostics: Diagnostic[] = [];
  private lineStarts: number[];
  private fileId: string;
  private counter = 0;
  /** Every spelling of a routine's name, mapped to the one it is drawn under. */
  private routineNames = new Map<string, string>();
  private allLabels = new Set<string>();

  constructor(private source: string, filePath: string) {
    this.lineStarts = buildLineMap(source);
    this.fileId = this.add('file', filePath, rangeFromOffsets(this.lineStarts, 0, source.length), null);
  }

  parse(): ParserResult {
    const arch = detectArch(this.source);
    const isAtt = arch === 'x86' && /%(?:[er]?(?:ax|bx|cx|dx|si|di|sp|bp)|[abcd]l|r\d+|xmm\d)/.test(this.source);
    const lines = readLines(this.source, arch);
    const macros = new Set<string>();
    for (const { text } of lines) {
      const m = /^[%.]macro\s+([\w.$]+)/i.exec(text) ?? /^([\w.$]+)\s+macro\b/i.exec(text);
      if (m) macros.add(m[1].toLowerCase());
    }

    const interpreter = new Interpreter(arch, isAtt);
    const main: Routine = { name: '', line: { text: '', start: 0, end: 0 }, steps: [], labels: [], metadata: { arch } };
    const routines: Routine[] = [];
    const exported = new Set<string>();
    const declared = new Set<string>();
    let current = main;
    /** Non-local label that `.local` names belong to, as NASM scopes them. */
    let scope = '';
    let struct: string | null = null;
    /** True from a call until its result register is set again: older values are gone. */
    let resultFromCall = false;
    const resultKeys = arch === 'x86' ? ['ax', 'xmm0'] : arch === 'arm' ? ['x0', 'r0'] : ['a0', 'v0', '$v0'];

    for (const whole of lines) {
      let line = whole;
      if (/^(?:%endmacro|\.endm|endm)\b/i.test(line.text)) { current = main; continue; }
      if (/^endstruc\b/i.test(line.text) || (struct && /\bends\b/i.test(line.text))) { struct = null; continue; }
      const structStart = /^struc\s+(\w+)/i.exec(line.text) ?? /^(\w+)\s+struct?\b/i.exec(line.text);
      if (structStart) { struct = this.add('struct', structStart[1], this.range(line), this.fileId); continue; }

      const macro = /^[%.]macro\s+([\w.$]+)/i.exec(line.text) ?? /^([\w.$]+)\s+macro\b/i.exec(line.text);
      if (macro) {
        current = { name: macro[1], line, steps: [], labels: [], metadata: { macro: true } };
        routines.push(current);
        continue;
      }

      // Labels, possibly several, possibly followed by something on the same line.
      const here: Label[] = [];
      for (let m = LABEL.exec(line.text); m; m = LABEL.exec(line.text)) {
        const name = m[1];
        if (!isLocalLabel(name)) scope = name;
        const labelLine = { text: name, start: line.start, end: line.start + name.length };
        here.push({ name: name.startsWith('.') && !/^\.L/.test(name) ? scope + name : name, line: labelLine, at: current.steps.length, local: isLocalLabel(name) });
        line = { text: line.text.slice(m[0].length), start: line.start + m[0].length, end: line.end };
        if (!line.text) break;
      }
      const proc = /^([\w.$?@]+)\s+proc\b/i.exec(line.text);
      if (proc) {
        scope = proc[1];
        declared.add(scope);
        here.push({ name: scope, line, at: current.steps.length, local: false });
      }
      if (struct) {
        const field = here[0]?.name.replace(/^.*(?=\.)/, '') ?? /^([\w.]+)\s+\S/.exec(line.text)?.[1];
        if (field) this.add('variable', field.replace(/^\./, ''), this.range(whole), struct, { value: line.text });
        continue;
      }
      if (here.length) interpreter.atLabel();

      const named = NAMED_DATA.exec(line.text) ?? /^([A-Za-z_.][\w.]*)\s*(=\s*[^=].*)$/.exec(line.text);
      if (!proc && (named || DATA.test(line.text))) {
        // `msg:` on its own line followed by `.asciz "hi"` names the data, not code.
        const waiting = current.labels;
        while (waiting.length && waiting[waiting.length - 1].at === current.steps.length) here.unshift(waiting.pop()!);
        const value = named ? named[2] : line.text;
        const labels = named ? [{ name: named[1], line }] : here;
        for (const l of labels) {
          const from = Math.min(l.line.start, line.start);
          this.add('variable', l.name, this.span(from, line.end), this.fileId, { value, reads: [], op: 'data' });
        }
        continue;
      }
      current.labels.push(...here);
      if (proc || !line.text || /\sendp$/i.test(line.text)) continue;
      if (this.directive(line, exported, declared)) continue;

      const ins = readInstruction(line);
      const action: Action = macros.has(ins.mnemonic)
        ? { type: 'call', callee: line.text.split(/\s/)[0], indirect: false }
        : interpreter.interpret(ins);
      if (action.type === 'call') resultFromCall = true;
      if (action.type === 'set') {
        for (const s of action.sets) if (resultFromCall) s.reads = s.reads.filter((r) => !resultKeys.includes(r));
        if (action.sets.some((s) => resultKeys.includes(s.target.key))) resultFromCall = false;
      }
      current.steps.push({ ...line, action, mnemonic: ins.mnemonic });
    }

    routines.push(...this.splitRoutines(main, exported, declared));
    for (const r of routines) {
      if (r.name) this.routineNames.set(r.name, r.name);
      for (const l of r.labels) {
        this.allLabels.add(l.name);
        if (r.name && l.at === 0 && !l.local) this.routineNames.set(l.name, r.name);
      }
    }
    for (const r of routines) this.emitRoutine(r, exported);
    return { symbols: this.symbols, edges: this.edges, diagnostics: this.diagnostics };
  }

  /** Handle a line that instructs the assembler. False if it is an instruction. */
  private directive(line: AsmLine, exported: Set<string>, declared: Set<string>): boolean {
    const m = /^([%.#]?\s*[\w]+)\s*(.*)$/.exec(line.text);
    if (!m) return true;
    const word = m[1].replace(/\s/g, '').toLowerCase();
    const list = splitOperands(m[2]);
    if (/^(?:\.globa?l|global|public|\.type|\.func|export|\.thumb_func)$/.test(word)) {
      const name = list[0]?.split(/[:\s]/)[0];
      if (name && (word !== '.type' || /function/.test(m[2]))) (word === '.type' ? declared : exported).add(name);
      return true;
    }
    if (/^(?:extern|extrn|\.extern|import)$/.test(word)) {
      for (const item of list) {
        const name = item.split(/[:\s]/)[0];
        this.add('import', name, this.range(line), this.fileId, {}, { isExternal: true, importTarget: name });
      }
      return true;
    }
    if (/^(?:%include|\.include|#include|include|includelib)$/.test(word)) {
      const target = m[2].replace(/^[<"']|[>"']$/g, '').trim();
      const id = this.add('import', target, this.range(line), this.fileId, {}, { isExternal: true, importTarget: target });
      this.edges.push({ source: id, target: id, kind: 'imports', label: target });
      return true;
    }
    if (/^\.l?comm$/.test(word) && list[0]) {
      this.add('variable', list[0], this.range(line), this.fileId, { value: `${list[1] ?? '?'} bytes`, reads: [], op: 'data' });
      return true;
    }
    return /^[%.#]/.test(word) || /^(?:section|segment|bits|use(?:16|32|64)|default|org|align|cpu|assume|end|title|option|area|entry|preserve8|thumb|code(?:16|32)?|proto)$/.test(word);
  }

  /** Cut the instruction stream at the labels that start a routine. */
  private splitRoutines(main: Routine, exported: Set<string>, declared: Set<string>): Routine[] {
    const called = new Set<string>();
    const jumped = new Set<string>();
    for (const { action } of main.steps) {
      if (action.type === 'call') called.add(action.callee);
      if (action.type === 'jump' && action.target) jumped.add(action.target);
    }
    const starts = new Map<number, Label>();
    for (const label of main.labels) {
      const { name, at } = label;
      if (at >= main.steps.length || starts.has(at)) continue;
      const before = main.steps[at - 1]?.action;
      const reachedFromAbove = !!before && !(before.type === 'return' || (before.type === 'jump' && !before.test));
      const isEntry = exported.has(name) || declared.has(name) || called.has(name) || /^_?(?:_?start|main)$/i.test(name);
      // A label nothing jumps to, after code that cannot fall into it, is an entry
      // point used from elsewhere, such as an interrupt handler. So is the very first one.
      if (isEntry || (!label.local && (at === 0 || (!jumped.has(name) && !reachedFromAbove)))) starts.set(at, label);
    }

    const cuts = [...starts.keys()].sort((a, b) => a - b);
    const out: Routine[] = [];
    const slice = (from: number, to: number, label?: Label): Routine => ({
      name: label?.name ?? '',
      line: label?.line ?? main.steps[from],
      steps: main.steps.slice(from, to),
      labels: main.labels.filter((l) => l.at >= from && (l.at < to || to === main.steps.length)).map((l) => ({ ...l, at: l.at - from })),
      metadata: main.metadata,
    });
    if (main.steps.length && cuts[0] !== 0) out.push(slice(0, cuts[0] ?? main.steps.length));
    cuts.forEach((at, i) => out.push(slice(at, cuts[i + 1] ?? main.steps.length, starts.get(at))));
    return out;
  }

  private emitRoutine(r: Routine, exported: Set<string>): void {
    let parent = this.fileId;
    if (r.name) {
      const last = r.steps[r.steps.length - 1] ?? r.line;
      parent = this.add('function', r.name, this.span(r.line.start, last.end), this.fileId, { ...r.metadata, exported: exported.has(r.name) });
    }
    new Structure(this, r).emit(parent);
  }

  /* ---- used by Structure ---- */

  range = (line: AsmLine): SourceRange => this.span(line.start, line.end);
  span = (start: number, end: number): SourceRange => rangeFromOffsets(this.lineStarts, start, end);

  add(kind: RawSymbol['kind'], name: string, range: SourceRange, parentId: string | null, metadata: Record<string, unknown> = {}, extra: Partial<RawSymbol> = {}): string {
    const id = `a${this.counter++}`;
    this.symbols.push({ id, kind, name, range, parentId, params: [], metadata, ...extra });
    if (parentId) this.edges.push({ source: parentId, target: id, kind: 'contains' });
    return id;
  }

  /** The routine a jump leaves for, or null when it stays inside some known code. */
  routineFor(target: string, line: AsmLine): string | null {
    const known = this.routineNames.get(target);
    if (known) return known;
    if (this.allLabels.has(target)) return null;
    if (isLocalLabel(target)) {
      this.diagnostics.push({ level: 'warning', message: `Label "${target}" is not defined.`, line: this.range(line).lineStart });
      return null;
    }
    return target; // defined in another file
  }

  calleeName = (name: string): string => this.routineNames.get(name) ?? name;
}

/** Recovers loops and branches inside one routine. */
class Structure {
  /** Step index each jump goes to, or -1 when it leaves the routine. */
  private targets: number[];
  /** Loop start -> the last jump back to it. */
  private loops = new Map<number, number>();

  constructor(private out: AsmParser, private routine: Routine) {
    const { steps, labels } = routine;
    const byName = new Map<string, number[]>();
    for (const l of labels) byName.set(l.name, [...(byName.get(l.name) ?? []), l.at]);

    /** Which non-local label each step sits under, for resolving NASM `.names`. */
    const scopes: string[] = [];
    let scope = routine.name;
    let next = 0;
    steps.forEach((_, i) => {
      for (; next < labels.length && labels[next].at <= i; next++) if (!labels[next].local) scope = labels[next].name;
      scopes.push(scope);
    });

    this.targets = steps.map(({ action }, i) => {
      if (action.type !== 'jump' || !action.target) return -1;
      const numeric = /^(\d+)([bf])$/.exec(action.target);
      if (numeric) {
        const places = byName.get(numeric[1]) ?? [];
        return (numeric[2] === 'f' ? places.find((p) => p > i) : [...places].reverse().find((p) => p <= i)) ?? -1;
      }
      const scoped = action.target.startsWith('.') ? byName.get(scopes[i] + action.target) : undefined;
      return (scoped ?? byName.get(action.target))?.[0] ?? -1;
    });
    this.targets.forEach((t, i) => {
      if (t >= 0 && t <= i) this.loops.set(t, i);
    });
  }

  emit(parent: string): void {
    this.region(0, this.routine.steps.length, parent, 0, new Set());
  }

  /** Does some loop start strictly between a jump and its target, yet end after it? */
  private landsInsideLoop(from: number, target: number): boolean {
    for (const [start, end] of this.loops) if (start > from && start < target && target <= end) return true;
    return false;
  }

  /** Emit steps `lo` up to (not including) `hi`, all children of `parent`. */
  private region(lo: number, hi: number, parent: string, depth: number, open: Set<number>): void {
    const { steps } = this.routine;
    for (let i = lo; i < hi; ) {
      const latch = this.loops.get(i);
      if (latch !== undefined && latch < hi && !open.has(i) && depth < MAX_DEPTH) {
        this.loop(i, latch, parent, depth, open, lo);
        i = latch + 1;
        continue;
      }
      const { action } = steps[i];
      const target = this.targets[i];
      if (action.type === 'jump' && action.test && target > i && target <= hi && depth < MAX_DEPTH && !this.landsInsideLoop(i, target)) {
        i = this.branch(i, target, hi, parent, depth, open);
        continue;
      }
      this.single(i, parent);
      i++;
    }
  }

  private loop(start: number, latch: number, parent: string, depth: number, open: Set<number>, regionStart: number): void {
    const { steps } = this.routine;
    const back = steps[latch].action as Extract<Action, { type: 'jump' }>;
    let kind: 'while' | 'do-while' = back.test ? 'do-while' : 'while';
    let condition = back.test?.yes;
    let exit = -1;

    if (back.test) {
      // `jmp check` into the loop from just above it means the test runs first.
      const entry = this.targets[start - 1];
      if (start > regionStart && !(steps[start - 1].action as { test?: unknown }).test && entry > start && entry <= latch) kind = 'while';
    } else {
      // An unconditional jump back: the first conditional way out is the loop's test,
      // provided nothing else that matters happens before it.
      for (let k = start; k < latch; k++) {
        const { action } = steps[k];
        if (action.type === 'set' || action.type === 'none') continue;
        if (action.type === 'jump' && action.test && this.targets[k] > latch) {
          exit = k;
          condition = action.test.no;
        }
        break;
      }
    }

    const range = this.out.span(steps[start].start, steps[latch].end);
    const name = condition === undefined ? 'loop forever' : kind === 'while' ? `while (${condition})` : `do … while (${condition})`;
    const id = this.out.add('loop', name, range, parent, {}, { loop: { loopKind: kind, condition: condition ?? 'always', bodyRange: range } });
    const inner = new Set(open).add(start);
    if (exit >= 0) {
      this.region(start, exit, id, depth + 1, inner);
      this.region(exit + 1, latch, id, depth + 1, inner);
    } else {
      this.region(start, latch, id, depth + 1, inner);
    }
  }

  /** An `if` (with its `else`, if any). Returns the step to continue from. */
  private branch(at: number, target: number, hi: number, parent: string, depth: number, open: Set<number>): number {
    const { steps } = this.routine;
    const { test } = steps[at].action as { test: { yes: string; no: string } };
    let thenEnd = target;
    let end = target;
    const last = steps[target - 1];
    const over = this.targets[target - 1];
    if (target - 1 > at && last.action.type === 'jump' && !last.action.test && over > target && over <= hi && !this.landsInsideLoop(at, over)) {
      thenEnd = target - 1;
      end = over;
    }
    const spanOf = (from: number, to: number) => (from < to ? this.out.span(steps[from].start, steps[to - 1].end) : undefined);
    const id = this.out.add('condition', `if (${test.no})`, this.out.span(steps[at].start, steps[end - 1].end), parent, {}, {
      condition: { conditionKind: 'if', test: test.no, trueRange: spanOf(at + 1, thenEnd), falseRange: spanOf(target, end) },
    });
    this.region(at + 1, thenEnd, id, depth + 1, open);
    this.region(target, end, id, depth + 1, open);
    return end;
  }

  /** A step that stands on its own. */
  private single(i: number, parent: string): void {
    const step = this.routine.steps[i];
    const { action } = step;
    const range = this.out.range(step);
    const test = 'test' in action ? action.test : undefined;
    if (test) {
      // The jump or return happens only if the test holds, so hang it under one.
      parent = this.out.add('condition', `if (${test.yes})`, range, parent, {}, {
        condition: { conditionKind: 'guard', test: test.yes, trueRange: range },
      });
    }
    switch (action.type) {
      case 'set':
        for (const s of action.sets) {
          this.out.add('variable', s.target.text, range, parent, { op: s.op, value: s.value, key: s.target.key, reads: s.reads, instruction: step.text });
        }
        break;
      case 'call':
        this.out.add('expression', `${action.callee}(...)`, range, parent, { callee: action.indirect ? `*${action.callee}` : this.out.calleeName(action.callee) });
        break;
      case 'return':
        this.out.add('return', step.text, range, parent);
        break;
      case 'system':
        this.out.add('external_api', action.name, range, parent);
        break;
      case 'jump': {
        const target = this.targets[i];
        // Entering a loop at its test, or stepping to the next instruction: implied.
        if (!test && (target === i + 1 || (this.loops.has(i + 1) && target > i && target <= this.loops.get(i + 1)!))) break;
        const leaves = target < 0 && action.target ? this.out.routineFor(action.target, step) : null;
        this.out.add('expression', action.via, range, parent, leaves ? { callee: leaves } : { tag: 'JUMP' });
        break;
      }
      case 'other':
        this.out.add('expression', step.text, range, parent, { tag: 'INSTRUCTION' });
        break;
      case 'none':
        break;
    }
  }
}

export const asmParser: SourceParser = {
  language: 'assembly',
  parse: (source, filePath) => new AsmParser(source, filePath).parse(),
};
