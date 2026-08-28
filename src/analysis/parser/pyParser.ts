/**
 * Python parser — a purpose-built tokenizer + recursive-descent parser.
 *
 * Python is whitespace-significant, so we track indentation levels to recover block
 * structure (mirroring how the interpreter builds the AST). This is intentionally a
 * focused subset that captures the constructs CodeMind 3D cares about: functions,
 * classes, assignments, control flow (if/for/while/try/with), imports, returns,
 * calls and references. It degrades gracefully on code it doesn't understand rather
 * than throwing.
 */

import type { SourceParser, ParserResult, RawSymbol, RawEdge } from './types';
import type { ConditionInfo, LoopInfo, SourceRange, EdgeKind } from '@/types/ir';
import { buildLineMap } from '@/utils/source';
import { countLines } from '@/utils/source';

/* ----------------------------- Tokens ----------------------------- */

type TokType =
  | 'keyword'
  | 'name'
  | 'number'
  | 'string'
  | 'op'
  | 'nl'
  | 'indent'
  | 'dedent'
  | 'eof';

interface Tok {
  type: TokType;
  value: string;
  offset: number; // char offset of start
  line: number; // 1-based
  col: number; // 1-based
}

interface Cursor {
  offset: number;
  line: number;
  col: number;
}

const KEYWORDS = new Set([
  'def', 'class', 'return', 'if', 'elif', 'else', 'for', 'while', 'try', 'except',
  'finally', 'with', 'import', 'from', 'as', 'lambda', 'yield', 'global', 'nonlocal',
  'pass', 'break', 'continue', 'raise', 'assert', 'del', 'async', 'await', 'in', 'is',
  'and', 'or', 'not', 'None', 'True', 'False',
]);

const OP_CHARS = new Set('()[]{}.,:;=+-*/%<>!&|^~@');
const DEDENT_ALIAS = '__DEDENT__';

/* ----------------------------- Tokenizer ----------------------------- */

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  let line = 1;
  let col = 1;
  let lineStart = 0;
  const n = src.length;

  const push = (type: TokType, value: string, start: Cursor) => {
    toks.push({ type, value, offset: start.offset, line: start.line, col: start.col });
  };

  // indentation tracking
  const indentStack: number[] = [0];
  let pendingDedents = 0;

  while (i < n) {
    const c = src[i];

    // newline (handle \r\n)
    if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      i++;
      line++;
      col = 1;
      lineStart = i;
      // skip blank lines and comments
      let j = i;
      while (j < n && (src[j] === ' ' || src[j] === '\t')) j++;
      if (j >= n || src[j] === '\n' || src[j] === '\r' || src[j] === '#') {
        continue;
      }
      // measure indentation of current logical line
      const indent = measureIndent(src, i, n);
      const top = indentStack[indentStack.length - 1];
      if (indent > top) {
        indentStack.push(indent);
        push('indent', '', { offset: i, line, col });
      } else if (indent < top) {
        while (indentStack[indentStack.length - 1] > indent) {
          indentStack.pop();
          pendingDedents++;
        }
        // emit dedents before continuing; but we also need the newline token
      }
      if (pendingDedents > 0) {
        while (pendingDedents > 0) {
          pendingDedents--;
          push('dedent', DEDENT_ALIAS, { offset: i, line, col });
        }
      }
      // Each logical line boundary emits an 'nl' token so statement parsers that
      // consume up to a newline (return / raise / skipLine) terminate correctly.
      push('nl', '', { offset: i, line, col });
      continue;
    }

    // whitespace
    if (c === ' ' || c === '\t') {
      i++;
      col++;
      continue;
    }

    // comment
    if (c === '#') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }

    const start: Cursor = { offset: i, line, col };

    // string literal
    if (c === '"' || c === "'") {
      const quote = c;
      let quoteLen = 1;
      if (src[i + 1] === quote && src[i + 2] === quote) quoteLen = 3;
      i += quoteLen;
      while (i < n) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === quote) {
          if (quoteLen === 3) {
            if (src[i + 1] === quote && src[i + 2] === quote) {
              i += 3;
              break;
            }
          } else {
            i++;
            break;
          }
        }
        if (src[i] === '\n') {
          line++;
          col = 1;
        }
        i++;
      }
      push('string', src.slice(start.offset, i), start);
      continue;
    }

    // number
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      while (i < n && /[0-9a-fA-FxXoObBeE._j]/.test(src[i])) i++;
      push('number', src.slice(start.offset, i), start);
      continue;
    }

    // name / keyword
    if (/[A-Za-z_]/.test(c)) {
      while (i < n && /[A-Za-z0-9_]/.test(src[i])) i++;
      const word = src.slice(start.offset, i);
      push(KEYWORDS.has(word) ? 'keyword' : 'name', word, start);
      continue;
    }

    // operators
    if (OP_CHARS.has(c)) {
      // multi-char ops
      const two = src.slice(i, i + 2);
      const three = src.slice(i, i + 3);
      const multiOps = ['**=', '//=', '<<=', '>>=', '...', '->', ':=', '**', '//', '<<', '>>', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '@=', '===']; // last for safety
      let matched = '';
      if (multiOps.includes(three)) matched = three;
      else if (multiOps.includes(two)) matched = two;
      if (matched) {
        i += matched.length;
        push('op', matched, start);
      } else {
        i++;
        push('op', c, start);
      }
      continue;
    }

    // unknown char — skip
    i++;
    col++;
  }

  while (indentStack.length > 1) {
    indentStack.pop();
    push('dedent', DEDENT_ALIAS, { offset: n, line, col });
  }
  push('eof', '', { offset: n, line, col });
  return toks;
}

function measureIndent(src: string, from: number, n: number): number {
  let indent = 0;
  let i = from;
  while (i < n) {
    const c = src[i];
    if (c === ' ') indent++;
    else if (c === '\t') indent += 4;
    else break;
    i++;
  }
  return indent;
}

/* ----------------------------- Parser ----------------------------- */

class PyParser {
  private toks: Tok[] = [];
  private pos = 0;
  private src = '';
  private lineStarts: number[] = [];
  private symbols: RawSymbol[] = [];
  private edges: RawEdge[] = [];
  private idc = 0;
  private scopeStack: string[] = [];
  private fileId = '';

  parse(src: string, filePath: string): ParserResult {
    this.src = src;
    this.lineStarts = buildLineMap(src);
    this.toks = tokenize(src);
    this.pos = 0;
    this.idc = 0;
    this.symbols = [];
    this.edges = [];
    this.scopeStack = [];

    const fileId = this.newId('file');
    this.fileId = fileId;
    this.addSymbol({
      id: fileId, kind: 'file', name: filePath,
      range: fullRange(src, this.lineStarts),
      parentId: null, metadata: {},
    });
    this.scopeStack.push(fileId);

    this.parseSuiteBody(0, fileId);
    return { symbols: this.symbols, edges: this.edges, diagnostics: [] };
  }

  private newId(t: string): string {
    this.idc++;
    return `${t}${this.idc}`;
  }

  private peek(k = 0): Tok {
    return this.toks[Math.min(this.pos + k, this.toks.length - 1)];
  }

  private next(): Tok {
    return this.toks[this.pos++];
  }

  private atEnd(): boolean {
    return this.peek().type === 'eof';
  }

  private atDedent(): boolean {
    return this.peek().type === 'dedent';
  }

  private range(start: Cursor, end: Cursor): SourceRange {
    return {
      start: start.offset,
      end: end.offset,
      lineStart: start.line,
      lineEnd: end.line,
      columnStart: start.col,
      columnEnd: end.col,
    };
  }

  private addSymbol(s: RawSymbol): string {
    this.symbols.push(s);
    return s.id;
  }

  private addEdge(source: string | null, target: string, kind: EdgeKind, label?: string): void {
    this.edges.push({ source, target, kind, label, confidence: 'high' });
  }

  private get parent(): string {
    return this.scopeStack[this.scopeStack.length - 1] ?? this.fileId;
  }

  /* ---------- suite (block) ---------- */

  private parseSuiteBody(level: number, parentId: string): void {
    // body until a dedent (relative to level) or eof
    while (!this.atEnd()) {
      if (this.peek().type === 'dedent') {
        if (level > 0) {
          this.next(); // consume dedent
          return;
        }
        // top-level stray dedent
        this.next();
        continue;
      }
      if (this.peek().type === 'indent') {
        this.next();
        continue;
      }
      const before = this.pos;
      const consumed = this.parseStatement(parentId);
      if (!consumed) {
        // skip a line we didn't understand
        if (this.pos === before) {
          this.skipLine();
        }
      }
      // consume trailing dedents at this level
      while (this.peek().type === 'dedent' && level > 0) {
        this.next();
        return;
      }
    }
  }

  private skipLine(): void {
    while (!this.atEnd() && this.peek().type !== 'nl' && this.peek().type !== 'eof') this.next();
    while (this.peek().type === 'nl') this.next();
    while (this.peek().type === 'indent') this.next();
  }

  private parseStatement(parentId: string): boolean {
    const tok = this.peek();
    const start = { offset: tok.offset, line: tok.line, col: tok.col };

    switch (tok.type === 'keyword' ? tok.value : '') {
      case 'def':
        this.parseFunc(parentId, start);
        return true;
      case 'class':
        this.parseClass(parentId, start);
        return true;
      case 'import':
        this.parseImport(parentId, start);
        return true;
      case 'from':
        this.parseFromImport(parentId, start);
        return true;
      case 'if':
        this.parseIf(parentId, start);
        return true;
      case 'for':
        this.parseFor(parentId, start);
        return true;
      case 'while':
        this.parseWhile(parentId, start);
        return true;
      case 'try':
        this.parseTry(parentId, start);
        return true;
      case 'with':
        this.parseWith(parentId, start);
        return true;
      case 'return':
        this.parseReturn(parentId, start);
        return true;
      case 'raise':
        this.parseRaise(parentId, start);
        return true;
      case 'async':
        // async def / async with / async for
        if (this.peek(1).value === 'def') {
          this.parseFunc(parentId, start, true);
          return true;
        }
        if (this.peek(1).value === 'for') {
          this.parseFor(parentId, start);
          return true;
        }
        if (this.peek(1).value === 'with') {
          this.parseWith(parentId, start);
          return true;
        }
        this.skipLine();
        return true;
      case 'else':
      case 'elif':
      case 'except':
      case 'finally':
        // handled by their parent; skip stray
        this.skipLine();
        return true;
      case 'pass':
      case 'break':
      case 'continue':
      case 'assert':
      case 'del':
      case 'global':
      case 'nonlocal':
        this.skipLine();
        return true;
      default:
        // assignment or expression statement
        if (tok.type === 'name' || tok.type === 'op' || tok.type === 'string' || tok.type === 'number') {
          this.parseExprOrAssign(parentId, start);
          return true;
        }
        this.skipLine();
        return true;
    }
  }

  private parseHeader(parentId: string): { bodyParent: string } {
    // After the keyword + header, an indent begins the suite.
    return { bodyParent: parentId };
  }

  private consumeUntilBlock(): void {
    // consume tokens until newline, then expect indent for suite
    while (this.peek().type !== 'nl' && this.peek().type !== 'eof' && this.peek().type !== 'indent') {
      this.next();
    }
    while (this.peek().type === 'nl') this.next();
  }

  private parseFunc(parentId: string, start: Cursor, isAsync = false): void {
    this.next(); // def / async
    if (isAsync) {
      if (this.peek().value === 'def') this.next();
    }
    const nameTok = this.peek();
    const name = nameTok.type === 'name' ? nameTok.value : '(anon)';
    if (nameTok.type === 'name') this.next();
    // skip params until ':'
    let endTok = nameTok;
    while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const range = this.range(start, endTok);
    const funcId = this.newId('func');
    this.addSymbol({
      id: funcId, kind: 'function', name, range, parentId,
      params: this.collectParams(),
      metadata: { async: isAsync },
    });
    this.addEdge(parentId, funcId, 'contains');
    this.consumeUntilBlock();
    if (this.peek().type === 'indent') {
      this.next();
      this.scopeStack.push(funcId);
      this.parseSuiteBody(1, funcId);
      this.scopeStack.pop();
    }
  }

  private collectParams(): string[] {
    const params: string[] = [];
    // we already skipped past ':' in header; params not captured precisely, approximate via token replay is hard.
    return params;
  }

  private parseClass(parentId: string, start: Cursor): void {
    this.next(); // class
    const nameTok = this.peek();
    const name = nameTok.type === 'name' ? nameTok.value : '(anon)';
    if (nameTok.type === 'name') this.next();
    let endTok = nameTok;
    while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const range = this.range(start, endTok);
    const clsId = this.newId('cls');
    this.addSymbol({
      id: clsId, kind: 'class', name, range, parentId,
      params: [], metadata: {},
    });
    this.addEdge(parentId, clsId, 'contains');
    this.consumeUntilBlock();
    if (this.peek().type === 'indent') {
      this.next();
      this.scopeStack.push(clsId);
      this.parseClassBody(clsId);
      this.scopeStack.pop();
    }
  }

  private parseClassBody(clsId: string): void {
    while (!this.atEnd() && this.peek().type !== 'dedent') {
      if (this.peek().type === 'indent') {
        this.next();
        continue;
      }
      const tok = this.peek();
      if (tok.type === 'keyword' && tok.value === 'def') {
        this.parseMethod(clsId, { offset: tok.offset, line: tok.line, col: tok.col });
      } else {
        this.parseStatement(clsId);
      }
      while (this.peek().type === 'dedent') {
        this.next();
        return;
      }
    }
    if (this.peek().type === 'dedent') this.next();
  }

  private parseMethod(clsId: string, start: Cursor): void {
    this.next(); // def
    const nameTok = this.peek();
    const name = nameTok.type === 'name' ? nameTok.value : '(anon)';
    if (nameTok.type === 'name') this.next();
    let endTok = nameTok;
    while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const range = this.range(start, endTok);
    const mId = this.newId('method');
    this.addSymbol({
      id: mId, kind: 'method', name, range, parentId: clsId,
      params: [], metadata: {},
    });
    this.addEdge(clsId, mId, 'contains');
    this.consumeUntilBlock();
    if (this.peek().type === 'indent') {
      this.next();
      this.scopeStack.push(mId);
      this.parseSuiteBody(1, mId);
      this.scopeStack.pop();
    }
  }

  private parseImport(parentId: string, start: Cursor): void {
    this.next(); // import
    const names: string[] = [];
    while (this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      const t = this.next();
      if (t.type === 'name' || t.type === 'op') names.push(t.value);
    }
    const full = names.join('').replace(/,/g, ', ').trim();
    const symId = this.newId('imp');
    this.addSymbol({
      id: symId, kind: 'import', name: full, range: this.range(start, this.peek()),
      parentId, importTarget: full, isExternal: true, metadata: {},
    });
    this.addEdge(parentId, symId, 'contains');
    this.addEdge(symId, symId, 'imports', full);
  }

  private parseFromImport(parentId: string, start: Cursor): void {
    this.next(); // from
    const parts: string[] = [];
    while (this.peek().type !== 'nl' && this.peek().type !== 'eof' && this.peek().value !== 'import') {
      const t = this.next();
      parts.push(t.value);
    }
    if (this.peek().value === 'import') this.next();
    const names: string[] = [];
    while (this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      const t = this.next();
      if (t.type === 'name') names.push(t.value);
    }
    const module = parts.join('').replace(/\./g, '.').trim();
    const symId = this.newId('imp');
    this.addSymbol({
      id: symId, kind: 'import', name: `from ${module} import ${names.join(', ')}`,
      range: this.range(start, this.peek()),
      parentId, importTarget: module, isExternal: !module.startsWith('.'), metadata: { names },
    });
    this.addEdge(parentId, symId, 'contains');
    this.addEdge(symId, symId, 'imports', module);
  }

  private parseIf(parentId: string, start: Cursor): void {
    this.next(); // if
    const condTok = this.peek();
    let endTok = condTok;
    while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const condText = this.src.slice(condTok.offset, endTok.offset).trim();
    const range = this.range(start, endTok);
    const condId = this.newId('cond');
    const condInfo: ConditionInfo = {
      conditionKind: 'if', test: condText,
      trueRange: range, falseRange: range,
    };
    this.addSymbol({
      id: condId, kind: 'condition', name: `if ${condText.slice(0, 40)}`,
      range, parentId, condition: condInfo, metadata: {},
    });
    this.addEdge(parentId, condId, 'contains');
    this.consumeUntilBlock();
    if (this.peek().type === 'indent') {
      this.next();
      this.parseSuiteBody(1, condId);
    }
    // handle elif / else chains
    this.parseElifElse(condId);
  }

  private parseElifElse(prevId: string): void {
    // look for elif/else at the current indent level (they appear after dedent)
    while (this.peek().type === 'nl') this.next();
    while (this.peek().type === 'keyword' && (this.peek().value === 'elif' || this.peek().value === 'else')) {
      const tok = this.peek();
      const start = { offset: tok.offset, line: tok.line, col: tok.col };
      if (tok.value === 'elif') {
        this.next();
        let endTok = tok;
        while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
          endTok = this.next();
        }
        const condText = this.src.slice(tok.offset, endTok.offset).replace('elif', '').trim();
        const condInfo: ConditionInfo = { conditionKind: 'else-if', test: condText, trueRange: this.range(start, endTok), falseRange: this.range(start, endTok) };
        const id = this.newId('cond');
        this.addSymbol({
          id, kind: 'condition', name: `elif ${condText.slice(0, 40)}`,
          range: this.range(start, endTok), parentId: prevId, condition: condInfo, metadata: {},
        });
        this.addEdge(prevId, id, 'contains');
        this.consumeUntilBlock();
        if (this.peek().type === 'indent') {
          this.next();
          this.parseSuiteBody(1, id);
        }
        prevId = id;
      } else {
        this.next(); // else
        // skip to ':'
        let endTok = tok;
        while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
          endTok = this.next();
        }
        const id = this.newId('cond');
        this.addSymbol({
          id, kind: 'condition', name: 'else',
          range: this.range(start, endTok), parentId: prevId,
          condition: { conditionKind: 'else-if', test: '', trueRange: this.range(start, endTok), falseRange: this.range(start, endTok) },
          metadata: {},
        });
        this.addEdge(prevId, id, 'contains');
        this.consumeUntilBlock();
        if (this.peek().type === 'indent') {
          this.next();
          this.parseSuiteBody(1, id);
        }
        prevId = id;
      }
      while (this.peek().type === 'nl') this.next();
    }
  }

  private parseFor(parentId: string, start: Cursor): void {
    this.next(); // for
    const t0 = this.peek();
    let endTok = t0;
    while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const header = this.src.slice(t0.offset, endTok.offset).trim();
    const iterableMatch = header.match(/\bin\b\s+(.+)$/);
    const iterable = iterableMatch ? iterableMatch[1].trim() : header;
    const loopInfo: LoopInfo = {
      loopKind: 'for', condition: header, iterable,
      bodyRange: this.range(start, endTok),
    };
    const range = this.range(start, endTok);
    const id = this.newId('loop');
    this.addSymbol({
      id, kind: 'loop', name: `for ${header.slice(0, 40)}`, range, parentId,
      loop: loopInfo, metadata: {},
    });
    this.addEdge(parentId, id, 'contains');
    this.consumeUntilBlock();
    if (this.peek().type === 'indent') {
      this.next();
      this.parseSuiteBody(1, id);
    }
  }

  private parseWhile(parentId: string, start: Cursor): void {
    this.next(); // while
    const t0 = this.peek();
    let endTok = t0;
    while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const cond = this.src.slice(t0.offset, endTok.offset).trim();
    const range = this.range(start, endTok);
    const id = this.newId('loop');
    this.addSymbol({
      id, kind: 'loop', name: `while ${cond.slice(0, 40)}`, range, parentId,
      loop: { loopKind: 'while', condition: cond, bodyRange: range }, metadata: {},
    });
    this.addEdge(parentId, id, 'contains');
    this.consumeUntilBlock();
    if (this.peek().type === 'indent') {
      this.next();
      this.parseSuiteBody(1, id);
    }
  }

  private parseTry(parentId: string, start: Cursor): void {
    this.next(); // try
    let endTok = this.peek();
    while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const range = this.range(start, endTok);
    const id = this.newId('try');
    this.addSymbol({ id, kind: 'try', name: 'try', range, parentId, metadata: {} });
    this.addEdge(parentId, id, 'contains');
    this.consumeUntilBlock();
    if (this.peek().type === 'indent') {
      this.next();
      this.parseSuiteBody(1, id);
    }
    // except/finally
    while (this.peek().type === 'nl') this.next();
    while (this.peek().type === 'keyword' && (this.peek().value === 'except' || this.peek().value === 'finally')) {
      const tok = this.peek();
      const s = { offset: tok.offset, line: tok.line, col: tok.col };
      this.next();
      let e = tok;
      while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
        e = this.next();
      }
      const label = tok.value === 'except' ? 'except' : 'finally';
      const cid = this.newId('catch');
      this.addSymbol({
        id: cid, kind: 'try', name: label, range: this.range(s, e), parentId: id,
        metadata: { variant: label },
      });
      this.addEdge(id, cid, 'contains');
      this.consumeUntilBlock();
      if (this.peek().type === 'indent') {
        this.next();
        this.parseSuiteBody(1, cid);
      }
      while (this.peek().type === 'nl') this.next();
    }
  }

  private parseWith(parentId: string, start: Cursor): void {
    this.next(); // with
    let endTok = this.peek();
    while (this.peek().value !== ':' && this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const range = this.range(start, endTok);
    const id = this.newId('try');
    this.addSymbol({ id, kind: 'try', name: 'with', range, parentId, metadata: { variant: 'with' } });
    this.addEdge(parentId, id, 'contains');
    this.consumeUntilBlock();
    if (this.peek().type === 'indent') {
      this.next();
      this.parseSuiteBody(1, id);
    }
  }

  private parseReturn(parentId: string, start: Cursor): void {
    this.next(); // return
    const t0 = this.peek();
    let endTok = t0;
    while (this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const expr = this.src.slice(t0.offset, endTok.offset).trim();
    const range = this.range(start, endTok);
    const id = this.newId('ret');
    this.addSymbol({
      id, kind: 'return', name: `return ${expr.slice(0, 40)}`, range, parentId,
      metadata: { expression: expr },
    });
    this.addEdge(parentId, id, 'contains');
  }

  private parseRaise(parentId: string, start: Cursor): void {
    this.next(); // raise
    const t0 = this.peek();
    let endTok = t0;
    while (this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      endTok = this.next();
    }
    const expr = this.src.slice(t0.offset, endTok.offset).trim();
    const range = this.range(start, endTok);
    const id = this.newId('throw');
    this.addSymbol({
      id, kind: 'throw', name: `raise ${expr.slice(0, 40)}`, range, parentId,
      metadata: { expression: expr },
    });
    this.addEdge(parentId, id, 'contains');
  }

  private parseExprOrAssign(parentId: string, start: Cursor): void {
    // detect assignment: name (= | += | -= ...)
    let endTok = start as unknown as Tok;
    let depth = 0;
    let isAssign = false;
    let assignOp = '=';
    while (this.peek().type !== 'nl' && this.peek().type !== 'eof') {
      const t = this.next();
      endTok = t;
      if (t.type === 'op' && (t.value === '(' || t.value === '[' || t.value === '{')) depth++;
      else if (t.type === 'op' && (t.value === ')' || t.value === ']' || t.value === '}')) depth--;
      if (depth === 0 && t.type === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', ':=', '**=', '//='].includes(t.value)) {
        isAssign = true;
        assignOp = t.value;
        break;
      }
    }
    if (isAssign) {
      const lhs = this.src.slice(start.offset, endTok.offset).trim();
      const lhsName = lhs.split(/[.\[]/)[0].trim();
      const id = this.newId('var');
      this.addSymbol({
        id, kind: 'variable', name: lhsName || '(expr)', range: this.range(start, this.peek()),
        parentId, metadata: { op: assignOp },
      });
      this.addEdge(parentId, id, 'contains');
      // capture RHS references
      while (this.peek().type !== 'nl' && this.peek().type !== 'eof') {
        const t = this.next();
        endTok = t;
        if (t.type === 'name') this.addEdge(id, id, 'data-flow', t.value);
      }
    } else {
      const range = this.range(start, endTok);
      // expression statement — capture call names for call graph
      const txt = this.src.slice(start.offset, endTok.offset).trim();
      const callMatch = txt.match(/([A-Za-z_][\w.]*)\s*\(/);
      if (callMatch) {
        const id = this.newId('call');
        this.addSymbol({
          id, kind: 'expression', name: `${callMatch[1]}(...)`, range, parentId,
          metadata: { callee: callMatch[1] },
        });
        this.addEdge(parentId, id, 'contains');
      }
    }
    // consume rest of line
    while (this.peek().type !== 'nl' && this.peek().type !== 'eof') this.next();
  }
}

/* ----------------------------- helpers ----------------------------- */

function fullRange(src: string, lineStarts: number[]): SourceRange {
  return { start: 0, end: src.length, lineStart: 1, lineEnd: lineStarts.length, columnStart: 1, columnEnd: 1 };
}

export const pyParser: SourceParser = {
  language: 'python',
  parse(source: string, filePath: string): ParserResult {
    const p = new PyParser();
    return p.parse(source, filePath);
  },
};
