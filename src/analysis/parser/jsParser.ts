/**
 * JavaScript / TypeScript parser built on @babel/parser.
 * Produces a language-neutral ParserResult that the IR builder can normalize.
 */

import { parse } from '@babel/parser';
import type { SourceParser, ParserResult, RawSymbol, RawEdge } from './types';
import type { LoopInfo, ConditionInfo, SourceRange } from '@/types/ir';
import { buildLineMap, offsetToLine, offsetToColumn, rangeFromOffsets } from '@/utils/source';

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function preciseLocToRange(source: string, lineStarts: number[], node: { start: number; end: number }): SourceRange {
  return {
    start: node.start,
    end: node.end,
    lineStart: offsetToLine(lineStarts, node.start),
    lineEnd: offsetToLine(lineStarts, node.end),
    columnStart: offsetToColumn(lineStarts, node.start),
    columnEnd: offsetToColumn(lineStarts, node.end),
  };
}

/* ------------------------------------------------------------------ */
/*  Core walker                                                       */
/* ------------------------------------------------------------------ */

type Node = import('@babel/types').Node;

type LoopKindMap = 'for' | 'while' | 'do-while' | 'for-in' | 'for-of';

type SymbolDef = RawSymbol;

class JsWalker {
  private symbols: SymbolDef[] = [];
  private edges: RawEdge[] = [];
  private source: string = '';
  private lineStarts: number[] = [];
  private filePath: string = '';
  private fileId: string = '';
  private idCounter = 0;
  private scopeStack: string[] = [];

  constructor() {}

  walk(source: string, filePath: string): ParserResult {
    this.source = source;
    this.lineStarts = buildLineMap(source);
    this.filePath = filePath;
    this.idCounter = 0;
    this.scopeStack = [];
    this.symbols = [];
    this.edges = [];

    // Babel parse; wrap errors in diagnostics
    let ast: import('@babel/parser').ParseResult;
    try {
      ast = parse(source, {
        sourceType: 'unambiguous',
        plugins: ['typescript', 'jsx', 'decorators-legacy', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport', 'importMeta', 'topLevelAwait'],
        allowReturnOutsideFunction: true,
        allowSuperOutsideMethod: true,
        errorRecovery: true,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return { symbols: [], edges: [], diagnostics: [{ level: 'error', message: msg }] };
    }

    // File node
    const fileId = this.newId('file');
    this.addSymbol({
      id: fileId,
      kind: 'file',
      name: filePath,
      range: { start: 0, end: source.length, lineStart: 1, lineEnd: this.lineStarts.length, columnStart: 1, columnEnd: 1 },
      parentId: null,
      params: [],
      metadata: {},
    });
    this.fileId = fileId;
    this.scopeStack.push(fileId);

    for (const stmt of ast.program.body) {
      this.visitNode(stmt, fileId);
    }

    return { symbols: this.symbols, edges: this.edges, diagnostics: [] };
  }

  private newId(tag = 'n'): string {
    this.idCounter++;
    return `${tag}${this.idCounter}`;
  }

  private r(node: { start: number; end: number }): SourceRange {
    return preciseLocToRange(this.source, this.lineStarts, node);
  }

  private addSymbol(sym: SymbolDef): string {
    this.symbols.push(sym);
    return sym.id;
  }

  private addEdge(source: string | null, target: string, kind: import('@/types/ir').EdgeKind, label?: string, confidence: import('@/types/ir').Confidence = 'high'): void {
    this.edges.push({ source, target, kind, label, confidence });
  }

  private get parentScope(): string {
    return this.scopeStack[this.scopeStack.length - 1] ?? this.fileId;
  }

  /* ---------------------------------------------------------------- */
  /*  Statement / Declaration visitors                                 */
  /* ---------------------------------------------------------------- */

  private visitNode(node: Node, parentId: string): void {
    if (!node) return;
    const kind = node.type;

    switch (kind) {
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        this.visitFunction(node as any, parentId);
        break;
      case 'ClassDeclaration':
      case 'ClassExpression':
        this.visitClass(node as any, parentId);
        break;
      case 'VariableDeclaration':
        this.visitVarDecl(node as any, parentId);
        break;
      case 'ImportDeclaration':
        this.visitImport(node as any, parentId);
        break;
      case 'ExportDefaultDeclaration':
      case 'ExportNamedDeclaration':
        this.visitExport(node as any, parentId);
        break;
      case 'IfStatement':
        this.visitIf(node as any, parentId);
        break;
      case 'ForStatement':
        this.visitForLoop(node as any, parentId);
        break;
      case 'WhileStatement':
        this.visitWhileLoop(node as any, parentId);
        break;
      case 'DoWhileStatement':
        this.visitDoWhileLoop(node as any, parentId);
        break;
      case 'ForInStatement':
      case 'ForOfStatement':
        this.visitForInOfLoop(node as any, parentId);
        break;
      case 'ReturnStatement':
        this.visitReturn(node as any, parentId);
        break;
      case 'ThrowStatement':
        this.visitThrow(node as any, parentId);
        break;
      case 'TryStatement':
        this.visitTry(node as any, parentId);
        break;
      case 'SwitchStatement':
        this.visitSwitch(node as any, parentId);
        break;
      case 'ExpressionStatement':
        this.visitExprStmt(node as any, parentId);
        break;
      default:
        this.visitBlockLike(node as any, parentId);
        break;
    }
  }

  /* ---------- Function ---------- */

  private visitFunction(node: any, parentId: string): void {
    const name = node.id?.name ?? (node.type === 'ArrowFunctionExpression' ? '(arrow)' : '(anon)');
    const symId = this.newId('func');
    const range = this.r(node);

    const params: string[] = [];
    for (const p of node.params) {
      if (p.type === 'Identifier') params.push(p.name);
      else if (p.type === 'AssignmentPattern' && p.left?.type === 'Identifier') params.push(p.left.name);
      else if (p.type === 'RestElement' && p.argument?.type === 'Identifier') params.push(p.argument.name);
      else params.push('...');
    }

    this.addSymbol({
      id: symId,
      kind: node.parent?.type === 'ClassMethod' || node.parent?.type === 'ClassProperty' ? 'method' : (node.type === 'FunctionDeclaration' ? 'function' : 'function'),
      name,
      range,
      parentId,
      params,
      metadata: {},
    });
    this.addEdge(parentId, symId, 'contains');
    this.scopeStack.push(symId);
    this.visitBody(node.body, symId);
    this.scopeStack.pop();
  }

  /* ---------- Class ---------- */

  private visitClass(node: any, parentId: string): void {
    const symId = this.newId('cls');
    const range = this.r(node);
    const name = node.id?.name ?? '(anonymous class)';

    this.addSymbol({
      id: symId,
      kind: 'class',
      name,
      range,
      parentId,
      params: node.superClass ? ['extends'] : [],
      metadata: {},
    });
    this.addEdge(parentId, symId, 'contains');
    this.scopeStack.push(symId);

    for (const member of (node.body?.body ?? [])) {
      if (member.type === 'ClassMethod' || member.type === 'ClassProperty') {
        const mName = member.key?.name ?? '(computed)';
        const mId = this.newId('method');
        const mRange = this.r(member);
        const params: string[] = [];
        for (const p of member.params ?? []) {
          if (p.type === 'Identifier') params.push(p.name);
          else if (p.type === 'AssignmentPattern' && p.left?.type === 'Identifier') params.push(p.left.name);
          else if (p.type === 'RestElement' && p.argument?.type === 'Identifier') params.push(p.argument.name);
          else params.push('...');
        }
        this.addSymbol({
          id: mId,
          kind: 'method',
          name: mName,
          range: mRange,
          parentId: symId,
          params,
          metadata: {},
        });
        this.addEdge(symId, mId, 'contains');

        this.scopeStack.push(mId);
        // ClassMethod bodies are a BlockStatement; ClassProperty arrow/function
        // values wrap theirs in .value.body.
        const body = member.type === 'ClassMethod' ? member.body : member.value?.body;
        this.visitBody(body, mId);
        this.scopeStack.pop();
      }
    }

    this.scopeStack.pop();
  }

  /* ---------- Variable ---------- */

  private visitVarDecl(node: any, parentId: string): void {
    for (const decl of node.declarations ?? []) {
      const pat = decl.init ? decl.id : decl.id;
      const name = this.extractPatternName(pat) ?? 'unknown';
      const symId = this.newId('var');
      this.addSymbol({
        id: symId,
        kind: 'variable',
        name,
        range: this.r(decl),
        parentId,
        metadata: { kind: node.kind }, // let / const / var
      });
      this.addEdge(parentId, symId, 'contains');
      if (decl.init) {
        this.visitExpr(decl.init, symId);
      }
    }
  }

  private extractPatternName(pat: any): string | null {
    if (!pat) return null;
    if (pat.type === 'Identifier') return pat.name;
    if (pat.type === 'ArrayPattern') return '[array destructuring]';
    if (pat.type === 'ObjectPattern') return '{object destructuring}';
    return '?';
  }

  /* ---------- Import ---------- */

  private visitImport(node: any, parentId: string): void {
    const symId = this.newId('imp');
    const source = node.source?.value ?? '';
    const names = (node.specifiers ?? []).map((s: any) => {
      if (s.type === 'ImportDefaultSpecifier') return 'default';
      if (s.type === 'ImportNamespaceSpecifier') return '*';
      return s.imported?.name ?? s.local?.name ?? '?';
    });
    this.addSymbol({
      id: symId,
      kind: 'import',
      name: source,
      range: this.r(node),
      parentId,
      importTarget: source,
      isExternal: !source.startsWith('.') && !source.startsWith('/'),
      metadata: { specifiers: names },
    });
    this.addEdge(parentId, symId, 'contains');
    this.addEdge(symId, symId, 'imports', source);
  }

  /* ---------- Export ---------- */

  private visitExport(node: any, parentId: string): void {
    if (node.declaration) {
      this.visitNode(node.declaration, parentId);
    }
    for (const spec of node.specifiers ?? []) {
      // exports create reference edges later
    }
  }

  /* ---------- Control flow: If ---------- */

  private visitIf(node: any, parentId: string): void {
    const condId = this.newId('cond');
    const testSrc = node.test ? this.source.slice(node.test.start, node.test.end) : '';
    const range = this.r(node);

    const trueRange = node.consequent ? this.r(node.consequent) : range;
    const falseRange = node.alternate ? this.r(node.alternate) : range;

    const condInfo: ConditionInfo = {
      conditionKind: 'if',
      test: testSrc,
      trueRange,
      falseRange,
    };

    this.addSymbol({
      id: condId,
      kind: 'condition',
      name: `if (${testSrc.slice(0, 40)})`,
      range,
      parentId,
      condition: condInfo,
      metadata: {},
    });
    this.addEdge(parentId, condId, 'contains');

    // True branch
    this.visitBody(node.consequent, condId);
    // False branch
    if (node.alternate) {
      this.visitBody(node.alternate, condId);
    }
  }

  /* ---------- Loops ---------- */

  private visitForLoop(node: any, parentId: string): void {
    const loopId = this.newId('loop');
    const range = this.r(node);
    const testSrc = node.test ? this.source.slice(node.test.start, node.test.end) : '';
    const updateSrc = node.update ? this.source.slice(node.update.start, node.update.end) : '';
    const initSrc = node.init ? this.source.slice(node.init.start, node.init.end) : '';

    this.addSymbol({
      id: loopId,
      kind: 'loop',
      name: `for (${initSrc.slice(0, 20)}; ${testSrc.slice(0, 20)}; ${updateSrc.slice(0, 20)})`,
      range,
      parentId,
      loop: {
        loopKind: 'for',
        init: initSrc,
        condition: testSrc,
        update: updateSrc,
        bodyRange: node.body ? this.r(node.body) : range,
      },
      metadata: {},
    });
    this.addEdge(parentId, loopId, 'contains');
    this.visitBody(node.body, loopId);
  }

  private visitWhileLoop(node: any, parentId: string): void {
    const loopId = this.newId('loop');
    const range = this.r(node);
    const testSrc = node.test ? this.source.slice(node.test.start, node.test.end) : '';

    this.addSymbol({
      id: loopId,
      kind: 'loop',
      name: `while (${testSrc.slice(0, 40)})`,
      range,
      parentId,
      loop: {
        loopKind: 'while',
        condition: testSrc,
        bodyRange: node.body ? this.r(node.body) : range,
      },
      metadata: {},
    });
    this.addEdge(parentId, loopId, 'contains');
    this.visitBody(node.body, loopId);
  }

  private visitDoWhileLoop(node: any, parentId: string): void {
    const loopId = this.newId('loop');
    const range = this.r(node);
    const testSrc = node.test ? this.source.slice(node.test.start, node.test.end) : '';

    this.addSymbol({
      id: loopId,
      kind: 'loop',
      name: `do-while (${testSrc.slice(0, 40)})`,
      range,
      parentId,
      loop: {
        loopKind: 'do-while',
        condition: testSrc,
        bodyRange: node.body ? this.r(node.body) : range,
      },
      metadata: {},
    });
    this.addEdge(parentId, loopId, 'contains');
    this.visitBody(node.body, loopId);
  }

  private visitForInOfLoop(node: any, parentId: string): void {
    const loopId = this.newId('loop');
    const range = this.r(node);
    const kind = node.type === 'ForOfStatement' ? 'for-of' : 'for-in';
    const iterSrc = node.right ? this.source.slice(node.right.start, node.right.end) : '';
    const varName = this.extractPatternName(node.left);

    this.addSymbol({
      id: loopId,
      kind: 'loop',
      name: `${kind} (${varName} of ${iterSrc.slice(0, 30)})`,
      range,
      parentId,
      loop: {
        loopKind: kind,
        iterable: iterSrc,
        condition: iterSrc,
        bodyRange: node.body ? this.r(node.body) : range,
      },
      metadata: {},
    });
    this.addEdge(parentId, loopId, 'contains');
    this.visitBody(node.body, loopId);
  }

  /* ---------- Try / Catch / Finally ---------- */

  private visitTry(node: any, parentId: string): void {
    const tryId = this.newId('try');
    const range = this.r(node);
    this.addSymbol({
      id: tryId,
      kind: 'try',
      name: 'try',
      range,
      parentId,
      metadata: {},
    });
    this.addEdge(parentId, tryId, 'contains');
    if (node.block) this.visitBody(node.block, tryId);
    if (node.handler) {
      const catchParam = node.handler.param?.name ?? 'e';
      const catchId = this.newId('catch');
      this.addSymbol({
        id: catchId,
        kind: 'try',
        name: `catch (${catchParam})`,
        range: this.r(node.handler),
        parentId,
        metadata: { variant: 'catch', errorVar: catchParam },
      });
      this.addEdge(tryId, catchId, 'contains');
      if (node.handler.body) this.visitBody(node.handler.body, catchId);
    }
    if (node.finalizer) {
      const finId = this.newId('finally');
      this.addSymbol({
        id: finId,
        kind: 'try',
        name: 'finally',
        range: this.r(node.finalizer),
        parentId,
        metadata: { variant: 'finally' },
      });
      this.addEdge(tryId, finId, 'contains');
      this.visitBody(node.finalizer, finId);
    }
  }

  /* ---------- Switch ---------- */

  private visitSwitch(node: any, parentId: string): void {
    const switchId = this.newId('switch');
    const range = this.r(node);
    const discriminantSrc = node.discriminant ? this.source.slice(node.discriminant.start, node.discriminant.end) : '';
    this.addSymbol({
      id: switchId,
      kind: 'condition',
      name: `switch (${discriminantSrc.slice(0, 30)})`,
      range,
      parentId,
      condition: {
        conditionKind: 'switch-case',
        test: discriminantSrc,
      },
      metadata: {},
    });
    this.addEdge(parentId, switchId, 'contains');

    for (const cs of node.cases ?? []) {
      const caseId = this.newId('case');
      const caseLabel = cs.test ? this.source.slice(cs.test.start, cs.test.end) : 'default';
      this.addSymbol({
        id: caseId,
        kind: 'condition',
        name: `case ${caseLabel}`,
        range: this.r(cs),
        parentId: switchId,
        condition: {
          conditionKind: 'switch-case',
          test: caseLabel,
        },
        metadata: {},
      });
      this.addEdge(switchId, caseId, 'contains');
      for (const consequent of cs.consequent ?? []) {
        this.visitNode(consequent, caseId);
      }
    }
  }

  /* ---------- Return ---------- */

  private visitReturn(node: any, parentId: string): void {
    const symId = this.newId('ret');
    const range = this.r(node);
    const exprSrc = node.argument ? this.source.slice(node.argument.start, node.argument.end) : '';
    this.addSymbol({
      id: symId,
      kind: 'return',
      name: `return ${exprSrc.slice(0, 40)}`,
      range,
      parentId,
      metadata: { expression: exprSrc },
    });
    this.addEdge(parentId, symId, 'contains');
    // Visit the returned expression so calls inside a return (e.g. `return n * fib(n-1)`)
    // are captured and resolved into call edges.
    if (node.argument) this.visitExpr(node.argument, symId);
  }

  /* ---------- Throw ---------- */

  private visitThrow(node: any, parentId: string): void {
    const symId = this.newId('throw');
    const range = this.r(node);
    const exprSrc = node.argument ? this.source.slice(node.argument.start, node.argument.end) : '';
    this.addSymbol({
      id: symId,
      kind: 'throw',
      name: `throw ${exprSrc.slice(0, 40)}`,
      range,
      parentId,
      metadata: { expression: exprSrc },
    });
    this.addEdge(parentId, symId, 'contains');
  }

  /* ---------- Expression statement ---------- */

  private visitExprStmt(node: any, parentId: string): void {
    if (node.expression) {
      this.visitExpr(node.expression, parentId);
    }
  }

  /* ---------- Generic body / block ---------- */

  private visitBody(body: any, parentId: string): void {
    if (!body) return;
    if (Array.isArray(body)) {
      body.forEach((stmt) => this.visitNode(stmt, parentId));
    } else if (body.type === 'BlockStatement') {
      for (const stmt of body.body ?? []) {
        this.visitNode(stmt, parentId);
      }
    } else {
      this.visitNode(body, parentId);
    }
  }

  private visitBlockLike(node: any, parentId: string): void {
    if (node.body) {
      if (Array.isArray(node.body)) {
        for (const child of node.body) this.visitNode(child, parentId);
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Expression visitor (captures calls, assignments, references)     */
  /* ---------------------------------------------------------------- */

  private visitExpr(node: any, parentId: string): void {
    if (!node || typeof node !== 'object') return;
    switch (node.type) {
      case 'CallExpression':
      case 'NewExpression':
        this.visitCall(node, parentId);
        break;
      case 'AssignmentExpression':
        this.visitAssignment(node, parentId);
        break;
      case 'MemberExpression':
        this.visitMember(node, parentId);
        break;
      case 'Identifier':
        this.visitIdentifier(node, parentId);
        break;
      case 'BinaryExpression':
      case 'LogicalExpression':
        if (node.left) this.visitExpr(node.left, parentId);
        if (node.right) this.visitExpr(node.right, parentId);
        break;
      case 'UnaryExpression':
      case 'UpdateExpression':
      case 'SpreadElement':
      case 'AwaitExpression':
      case 'YieldExpression':
      case 'TypeCastExpression':
        if (node.argument) this.visitExpr(node.argument, parentId);
        break;
      case 'ConditionalExpression':
        if (node.test) this.visitExpr(node.test, parentId);
        if (node.consequent) this.visitExpr(node.consequent, parentId);
        if (node.alternate) this.visitExpr(node.alternate, parentId);
        break;
      case 'SequenceExpression':
        for (const expr of node.expressions ?? []) this.visitExpr(expr, parentId);
        break;
      case 'ArrayExpression':
        for (const elem of node.elements ?? []) if (elem) this.visitExpr(elem, parentId);
        break;
      case 'ObjectExpression':
        for (const prop of node.properties ?? []) {
          if (prop.value) this.visitExpr(prop.value, parentId);
          if (prop.key) this.visitExpr(prop.key, parentId);
        }
        break;
      default:
        // recursively visit any expression-like children we don't explicitly handle
        for (const key of Object.keys(node)) {
          if (key === 'type' || key === 'loc' || key === 'start' || key === 'end') continue;
          const val = node[key];
          if (val && typeof val === 'object') {
            if (Array.isArray(val)) {
              for (const child of val) {
                if (child && typeof child === 'object' && child.type) this.visitExpr(child, parentId);
              }
            } else if (val.type) {
              this.visitExpr(val, parentId);
            }
          }
        }
    }
  }

  private visitCall(node: any, parentId: string): void {
    // Record the call relationship
    const calleeName = this.extractCalleeName(node.callee);
    if (calleeName) {
      const callId = this.newId('call');
      const range = this.r(node);
      this.addSymbol({
        id: callId,
        kind: 'expression',
        name: `${calleeName}(...)`,
        range,
        parentId,
        metadata: { callee: calleeName },
      });
      this.addEdge(parentId, callId, 'contains');
    }
    // Visit arguments
    for (const arg of node.arguments ?? []) {
      this.visitExpr(arg, parentId);
    }
    // Also visit callee for member access chains
    if (node.callee && node.callee.type !== 'Identifier') {
      this.visitExpr(node.callee, parentId);
    }
  }

  private visitAssignment(node: any, parentId: string): void {
    if (node.left) this.visitExpr(node.left, parentId);
    if (node.right) this.visitExpr(node.right, parentId);
  }

  private visitMember(node: any, parentId: string): void {
    // track member access (potential data flow)
    if (node.object) this.visitExpr(node.object, parentId);
    if (node.property && !node.computed) {
      // static property access — no need to visit
    } else if (node.property) {
      this.visitExpr(node.property, parentId);
    }
  }

  private visitIdentifier(node: any, parentId: string): void {
    // This is a reference to a variable name. The IR builder resolves these to symbols.
    // We add an expression symbol so the graph can show this usage.
    const name = node.name;
    if (['undefined', 'null', 'true', 'false', 'NaN', 'Infinity'].includes(name)) return;
    // We don't create a separate symbol for every identifier reference;
    // we store the reference info on the symbol metadata for the IR builder.
  }

  private extractCalleeName(callee: any): string | null {
    if (!callee) return null;
    if (callee.type === 'Identifier') return callee.name;
    if (callee.type === 'MemberExpression') {
      const prop = callee.computed ? '[...]' : (callee.property?.name ?? '');
      const obj = callee.object?.name ?? '?';
      return `${obj}.${prop}`;
    }
    return null;
  }
}

/* ------------------------------------------------------------------ */
/*  Public API                                                         */
/* ------------------------------------------------------------------ */

export const jsParser: SourceParser = {
  language: 'js',
  parse(source: string, filePath: string): ParserResult {
    const walker = new JsWalker();
    return walker.walk(source, filePath);
  },
};
