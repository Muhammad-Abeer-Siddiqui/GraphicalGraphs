/**
 * Assembly, line by line: finds the instruction set, splits a file into labels,
 * instructions, data and directives, and reduces each instruction to what it *does*
 * (sets a value, jumps, calls, returns). `asmParser.ts` builds structure on top.
 *
 * Covers x86/x86-64 in Intel (NASM, MASM) and AT&T (GAS) syntax, ARM and AArch64,
 * and RISC-V and MIPS.
 */

export type Arch = 'x86' | 'arm' | 'riscv';

/** One source line that holds something, with its comment removed. */
export interface AsmLine {
  text: string;
  /** Character offsets of `text` in the source. */
  start: number;
  end: number;
}

export interface Instruction extends AsmLine {
  mnemonic: string;
  operands: string[];
}

const X86_REG = /^(?:[er]?(?:ax|bx|cx|dx|si|di|sp|bp|ip)|[abcd][lh]|[sd]il|[sb]pl|r(?:8|9|1[0-5])[dwb]?|[xyz]mm\d+|st\d?|[c-gs]s)$/i;
const ARM_REG = /^(?:[wxvqdsbh]\d+|r\d+|[wx]zr|w?sp|lr|pc|fp|ip)(?:\.\w+)?$/i;
const RISCV_REG = /^(?:x\d+|f?[ast]\d+|f\d+|zero|ra|sp|gp|tp|fp|at|v[01]|k[01]|hi|lo|\$\d+)$/i;

const ARCH_HINTS: Record<Arch, RegExp> = {
  x86: /^(?:jmp|lea[lq]?|j(?:n?[ezlgbasc]|[lgba]e|mp)|inc|dec|xor[lq]?|test[bwlq]?|mov[bwlqsz]\w*|int|syscall|leaveq?|retq|callq|cmp[bwlq]|cdq|cqo|imul)$/i,
  arm: /^(?:ldrb?h?|strb?h?|ldp|stp|blx?|blr|bx|b\.\w+|cbn?z|tbn?z|adrp?|orr|eor|svc|swi|subs|adds|mov[zk]|stmfd|ldmfd|csel|cset|madd)$/i,
  riscv: /^(?:l[bhwd]u?|s[bhwd]|li|la|addiu?w?|jal|jalr|jr|j|b(?:eq|ne|lt|ge|gt|le)[uz]?|ecall|mv|move|slli?|srli?|slti?u?|lui|auipc|tail|addu|subu)$/i,
};

/** Guess the instruction set from the instructions and registers used. */
export function detectArch(source: string): Arch {
  const score: Record<Arch, number> = { x86: 0, arm: 0, riscv: 0 };
  for (const line of source.split('\n', 3000)) {
    const m = /^\s*(?:[\w.$?@]+:\s*)?([A-Za-z][\w.]*)(?:\s+(.*))?$/.exec(line.replace(/[;#].*$|\/\/.*$/, '').trimEnd());
    if (!m) continue;
    for (const arch of Object.keys(score) as Arch[]) if (ARCH_HINTS[arch].test(m[1])) score[arch]++;
    const rest = m[2] ?? '';
    if (/\b(?:[er](?:[abcd]x|[sd]i|[sb]p)|[abcd][lhx]|xmm\d+)\b/i.test(rest)) score.x86 += 2;
    if (/\$(?:[astvk]\d|zero|ra|sp)\b|\b(?:[ast]\d+|ra)\b/.test(rest)) score.riscv += 2;
    if (/\b(?:[wx]\d+|r\d+|lr)\b/i.test(rest)) score.arm++;
  }
  if (score.x86 >= score.arm && score.x86 >= score.riscv) return 'x86';
  return score.arm >= score.riscv ? 'arm' : 'riscv';
}

/** Does pasted text look like assembly? Needs instructions that name registers, and more besides. */
export function looksLikeAssembly(source: string): boolean {
  let hits = 0;
  let registerHits = 0;
  for (const line of source.split('\n', 200)) {
    if (/^\s*(?:section|segment)\s+\.(?:text|data|bss)|^\s*\.(?:globl|global|text)\b|^\s*global\s+_?\w+\s*$|^\s*\w+\s+(?:proc|endp)\s*$/i.test(line)) hits += 2;
    if (/^\s*(?:ret|syscall|ecall|j[a-z]{1,3}\s+[\w.]+|b\.?(?:eq|ne|lt|gt|le|ge)\s+[\w.]+)\s*(?:[;#@].*|\/\/.*)?$/i.test(line)) hits++;
    const m = /^\s*(?:[\w.$?@]+:\s*)?([a-z][\w.]*)\s+([^={}()"']*(?:\(%?\$?\w+\))?[^={}"']*)$/i.exec(line.replace(/[;#].*$|\/\/.*$/, '').trimEnd());
    if (!m || !/^(?:mov|add|sub|cmp|push|pop|ldm|stm)/i.test(m[1]) && !Object.values(ARCH_HINTS).some((re) => re.test(m[1]))) continue;
    const first = m[2].split(',')[0].trim().replace(/^[%$*{[]+|[\]}]+$/g, '');
    if (X86_REG.test(first) || ARM_REG.test(first) || RISCV_REG.test(first)) registerHits++;
  }
  return registerHits >= 2 && hits + registerHits >= 3;
}

/** Split a file into lines without comments. Offsets still point into the source. */
export function readLines(source: string, arch: Arch): AsmLine[] {
  const blanked = source.replace(/"(?:\\.|[^"\\\n])*"|\/\*[\s\S]*?(?:\*\/|$)/g, (m) => (m[0] === '"' ? m : m.replace(/[^\n]/g, ' ')));
  const lines: AsmLine[] = [];
  let offset = 0;
  for (const raw of blanked.split('\n')) {
    const end = commentStart(raw, arch);
    const text = raw.slice(0, end);
    const trimmed = text.trim();
    if (trimmed) {
      const start = offset + text.indexOf(trimmed);
      lines.push({ text: trimmed, start, end: start + trimmed.length });
    }
    offset += raw.length + 1;
  }
  return lines;
}

function commentStart(line: string, arch: Arch): number {
  // `#include` / `#define` in a .S file are preprocessor lines, not comments.
  if (/^\s*#\s*include\b/.test(line)) return line.length;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' || c === "'" || c === '`') {
      const close = line.indexOf(c, i + (line[i + 1] === '\\' ? 3 : 1));
      if (close > 0) i = close;
      continue;
    }
    if (c === ';' || (c === '/' && line[i + 1] === '/')) return i;
    // On ARM `#` starts a number, except at the start of a line; `@` starts a comment.
    if (c === '#' && (arch !== 'arm' || !line.slice(0, i).trim())) return i;
    if (c === '@' && arch === 'arm' && /(^|\s)$/.test(line.slice(0, i)) && !/^@(?:function|object|progbits|nobits)/.test(line.slice(i))) return i;
  }
  return line.length;
}

export function readInstruction(line: AsmLine): Instruction {
  const prefix = /^(?:rep(?:n?[ez])?|lock|bnd|notrack)\s+/i.exec(line.text)?.[0] ?? '';
  const [, mnemonic, rest] = /^(\S+)\s*([\s\S]*)$/.exec(line.text.slice(prefix.length))!;
  const isRep = /^rep/i.test(prefix) && !/^ret/i.test(mnemonic);
  return {
    ...line,
    mnemonic: (isRep ? prefix.trim() + ' ' : '').toLowerCase() + mnemonic.toLowerCase().replace(/\.[nw]$/, ''),
    operands: splitOperands(rest),
  };
}

/** Split on commas that are not inside brackets or quotes. */
export function splitOperands(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const close = text.indexOf(c, i + 1);
      if (close > 0) i = close;
    } else if ('[({'.includes(c)) depth++;
    else if ('])}'.includes(c)) depth--;
    else if (c === ',' && depth <= 0) {
      out.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  const last = text.slice(from).trim();
  if (last) out.push(last);
  return out;
}

/* ------------------------------ Operands ------------------------------ */

export interface Operand {
  /** Readable form, the same whichever syntax it was written in. */
  text: string;
  /** Identity for following values: `al`, `eax` and `rax` share one. */
  key: string;
  /** Keys whose value this operand depends on when read. */
  reads: string[];
  kind: 'register' | 'memory' | 'value';
}

const FRAME = new Set(['sp', 'bp', 'ip', 'x29', 'x30', 'fp', 'lr', 'ra', 'pc']);

/** Registers that only manage the stack or return address: noise in a value graph. */
export const isFrameKey = (key: string): boolean => FRAME.has(key);

function registerKey(name: string, arch: Arch): string | null {
  const r = name.toLowerCase();
  if (arch === 'x86') {
    if (!X86_REG.test(r)) return null;
    const numbered = /^(r\d+)[dwb]?$/.exec(r);
    if (numbered) return numbered[1];
    const byteReg = /^([abcd])[lhx]$/.exec(r);
    if (byteReg) return `${byteReg[1]}x`;
    return r.replace(/^[er](?=\w\w$)/, '').replace(/^([sd]i|[sb]p)l$/, '$1');
  }
  if (arch === 'arm') return ARM_REG.test(r) ? r.replace(/\..*$/, '').replace(/^w(?=\d|sp)/, r === 'wsp' ? '' : 'x') : null;
  return RISCV_REG.test(r) ? r : null;
}

export function readOperand(raw: string, arch: Arch): Operand {
  let text = raw
    .replace(/\b(?:byte|word|dword|qword|tbyte|oword|xmmword|ymmword|real[48])\s+(?:ptr\b\s*)?/gi, '')
    .replace(/\b(?:offset|short|near|far|rel|flat:)\s*/gi, '')
    .replace(/%(?=[a-z])/gi, '')
    .replace(/@(?:plt|gotpcrel|got|page|pageoff)\b/gi, '')
    .replace(/:(?:lo12|got|got_lo12):/gi, '')
    .trim()
    .replace(/^[*#=]+/, '');
  if (!(arch === 'riscv' && /^\$\d+$/.test(text))) text = text.replace(/\$(?=[\w.'-])/g, '');
  text = text.replace(/#/g, '');

  // A macro's parameter stands for whatever register it is given.
  if (/^(?:%\d+|\\\w+)$/.test(text)) return { text, key: text, reads: [text], kind: 'register' };

  const register = registerKey(text, arch);
  if (register) {
    const isZero = /^(?:zero|[wx]zr)$/i.test(text);
    return isZero ? { text: '0', key: '', reads: [], kind: 'value' } : { text, key: register, reads: [register], kind: 'register' };
  }

  // disp(base, index, scale), as AT&T, RISC-V and MIPS write it.
  const paren = arch === 'arm' ? null : /^([^()]*)\(([^()]*)\)$/.exec(text);
  const isRelocation = paren && /^hi$|^lo$|^pcrel/.test(paren[1]);
  let address: string | null = null;
  if (paren && !isRelocation) {
    const [base, idx, scale] = paren[2].split(',').map((s) => s.trim());
    address = [base, idx && (scale && scale !== '1' ? `${idx}*${scale}` : idx), paren[1].trim()].filter(Boolean).join('+');
  } else {
    // [base + disp], [base, #disp], disp[base]
    const bracket = /^([^[\]]*)\[([^[\]]*)\]!?$/.exec(text);
    if (bracket) address = [bracket[2].replace(/,/g, '+'), bracket[1]].filter((s) => s.trim()).join('+');
  }
  if (address === null) {
    return { text, key: '', reads: /^['"`]|^-?\d/.test(text) ? [] : names(text, arch), kind: 'value' };
  }

  address = address.replace(/\s+/g, '').replace(/\+-/g, '-').replace(/\b[er]ip\+|\+[er]ip\b/gi, '').replace(/\+0\b(?!x)/, '');
  const key = address.replace(/[A-Za-z_.$][\w.$]*/g, (w) => registerKey(w, arch) ?? w);
  const inside = names(address, arch).filter((r) => !isFrameKey(r));
  const isLabel = /^[A-Za-z_.][\w.$]*$/.test(address) && !registerKey(address, arch);
  return { text: isLabel ? address : `[${address}]`, key: isLabel ? address : `[${key}]`, reads: isLabel ? [address] : [`[${key}]`, ...inside], kind: 'memory' };
}

/** Registers (as keys) and symbols mentioned in an expression. */
const names = (text: string, arch: Arch): string[] =>
  (text.match(/(?<![\w.$])[A-Za-z_.$][\w.$]*/g) ?? []).map((w) => registerKey(w, arch) ?? w);

/* ------------------------------ Meaning ------------------------------ */

/** A test, and the opposite test for the path that falls through. */
export interface Test { yes: string; no: string }

export interface Assignment { target: Operand; value: string; reads: string[]; op: string }

export type Action =
  | { type: 'set'; sets: Assignment[] }
  | { type: 'jump'; target: string | null; via: string; test?: Test }
  | { type: 'call'; callee: string; indirect: boolean }
  | { type: 'return'; test?: Test }
  | { type: 'system'; name: string }
  | { type: 'other' }
  | { type: 'none' };

const OPERATORS: Record<string, string> = {
  add: '+', adc: '+', sub: '-', sbb: '-', sbc: '-', and: '&', or: '|', orr: '|', xor: '^', eor: '^',
  mul: '*', imul: '*', div: '/', idiv: '/', sdiv: '/', udiv: '/', rem: '%',
  shl: '<<', sal: '<<', lsl: '<<', sll: '<<', shr: '>>', lsr: '>>', srl: '>>', sar: '>>', asr: '>>', sra: '>>',
  fadd: '+', fsub: '-', fmul: '*', fdiv: '/',
};

const OPPOSITE: Record<string, string> = { '==': '!=', '!=': '==', '<': '>=', '>=': '<', '>': '<=', '<=': '>' };

const CONDITIONS: Record<string, string> = {
  e: '==', z: '==', eq: '==', ne: '!=', nz: '!=',
  l: '<', nge: '<', lt: '<', b: '<', nae: '<', c: '<', lo: '<', cc: '<', s: '<', mi: '<',
  ge: '>=', nl: '>=', ae: '>=', nb: '>=', nc: '>=', hs: '>=', cs: '>=', ns: '>=', pl: '>=',
  le: '<=', ng: '<=', be: '<=', na: '<=', ls: '<=', g: '>', nle: '>', gt: '>', a: '>', nbe: '>', hi: '>',
};
const FLAGS: Record<string, [string, string]> = {
  o: ['overflow', 'no overflow'], no: ['no overflow', 'overflow'], vs: ['overflow', 'no overflow'], vc: ['no overflow', 'overflow'],
  p: ['parity even', 'parity odd'], pe: ['parity even', 'parity odd'], np: ['parity odd', 'parity even'], po: ['parity odd', 'parity even'],
};
const CARRY: Record<string, boolean> = { b: true, nae: true, c: true, cs: true, hs: true, ae: false, nb: false, nc: false, cc: false, lo: false };
const ARM_CC = 'eq|ne|lt|ge|le|gt|lo|cc|hs|cs|ls|hi|mi|pl|vs|vc';

const compare = (left: string, op: string, right: string): Test => ({ yes: `${left} ${op} ${right}`, no: `${left} ${OPPOSITE[op]} ${right}` });

/** Turns instructions into actions, remembering what the processor flags describe. */
export class Interpreter {
  private flags: { left: string; right: string; fromCompare: boolean } | null = null;
  /** Last constant put in the register that selects a system call. */
  private systemCall: string | null = null;

  constructor(private arch: Arch, private isAtt: boolean) {}

  /** Execution can arrive at a label from elsewhere, so nothing is known there. */
  atLabel(): void {
    this.flags = null;
    this.systemCall = null;
  }

  private testFor(cc: string): Test {
    if (FLAGS[cc]) return { yes: FLAGS[cc][0], no: FLAGS[cc][1] };
    if (!this.flags) return { yes: `flag ${cc}`, no: `not flag ${cc}` };
    if (!this.flags.fromCompare && cc in CARRY) return CARRY[cc] ? { yes: 'carry', no: 'no carry' } : { yes: 'no carry', no: 'carry' };
    return compare(this.flags.left, CONDITIONS[cc], this.flags.right);
  }

  interpret(ins: Instruction): Action {
    const { mnemonic: mn } = ins;
    const ops = ins.operands;
    const flow = this.arch === 'x86' ? this.x86Flow(mn, ops) : this.arch === 'arm' ? this.armFlow(mn, ops) : this.riscvFlow(mn, ops);
    if (flow) {
      if (flow.type === 'system' && this.systemCall) flow.name += ` #${this.systemCall}`;
      if (flow.type === 'call') this.atLabel(); // the callee is free to change both
      return flow;
    }
    if (mn.startsWith('rep')) return { type: 'other' };
    return this.data(mn, ops);
  }

  private jump(target: string | undefined, via: string, test?: Test): Action {
    const name = (target ?? '').replace(/^(?:short|near)\s+/i, '').replace(/@plt$/i, '');
    const direct = /^[\w.$?@%]+$/.test(name) && !registerKey(name.replace(/^%/, ''), this.arch);
    return { type: 'jump', target: direct ? name : null, via: `${via} ${target ?? ''}`.trim(), test };
  }

  private call(target: string | undefined): Action {
    const isRegister = !!target && !!registerKey(target.replace(/^[*%]+/, ''), this.arch);
    // `call [rel printf wrt ..got]` still names what it calls; `call [rax+8]` does not.
    const operand = readOperand((target ?? '?').replace(/\s+wrt\s+\S+/i, '').replace(/^(?:near|far)\s+/i, ''), this.arch);
    const indirect = isRegister || operand.text.startsWith('[');
    return { type: 'call', callee: operand.text, indirect };
  }

  private x86Flow(mn: string, ops: string[]): Action | null {
    if (/^(?:ret[nfqlw]?|iret[dq]?|sysret|sysexit)$/.test(mn)) return { type: 'return' };
    if (/^call[lqw]?$/.test(mn)) return this.call(ops[0]);
    if (mn === 'invoke') return this.call(ops[0]);
    if (/^jmp[lqw]?$/.test(mn)) return this.jump(ops[0], 'jmp');
    if (/^j[er]?cxz$/.test(mn)) return this.jump(ops[0], mn, compare(mn.slice(1, -1), '==', '0'));
    if (/^loop(?:n?[ez])?$/.test(mn)) return this.jump(ops[0], mn, compare('--counter', '!=', '0'));
    const cc = /^j(\w+)$/.exec(mn)?.[1];
    if (cc && (cc in CONDITIONS || cc in FLAGS)) return this.jump(ops[0], mn, this.testFor(cc));
    if (mn === 'syscall' || mn === 'sysenter') return { type: 'system', name: mn };
    if (mn === 'int') return { type: 'system', name: `int ${ops[0] ?? ''}`.trim() };
    return null;
  }

  private armFlow(mn: string, ops: string[]): Action | null {
    const loadsPc = /(?:^|[{,\s])pc\s*\}/i.test(ops.join(','));
    let m: RegExpExecArray | null;
    if (/^(?:ret\w*|eret)$/.test(mn)) return { type: 'return' };
    if ((m = new RegExp(`^(?:bx|pop|ldmfd|ldmia|ldm|mov)(${ARM_CC})?$`).exec(mn))) {
      const returns = mn.startsWith('bx') ? /^lr$/i.test(ops[0]) : mn.startsWith('mov') ? /^pc$/i.test(ops[0]) && /^lr$/i.test(ops[1]) : loadsPc;
      if (returns) return { type: 'return', test: m[1] ? this.testFor(m[1]) : undefined };
      if (mn.startsWith('bx')) return this.jump(ops[0], mn);
    }
    if ((m = new RegExp(`^b\\.?(${ARM_CC})$`).exec(mn))) return this.jump(ops[0], mn, this.testFor(m[1]));
    if (/^(?:bl|blx|blr|blraa\w*)$/.test(mn)) return this.call(ops[0]);
    if (mn === 'b' || mn === 'b.al' || mn === 'br') return this.jump(ops[0], mn);
    if ((m = /^cb(n?)z$/.exec(mn))) return this.jump(ops[1], mn, compare(ops[0], m[1] ? '!=' : '==', '0'));
    if ((m = /^tb(n?)z$/.exec(mn))) return this.jump(ops[2], mn, compare(`bit ${ops[1]?.replace('#', '')} of ${ops[0]}`, m[1] ? '!=' : '==', '0'));
    if (mn === 'svc' || mn === 'swi') return { type: 'system', name: `${mn} ${ops[0] ?? ''}`.trim() };
    return null;
  }

  private riscvFlow(mn: string, ops: string[]): Action | null {
    const text = (i: number) => readOperand(ops[i] ?? '?', this.arch).text;
    const isLink = (op: string | undefined) => /^\$?(?:ra|x1|31)$/i.test(op ?? '');
    const isZero = (op: string | undefined) => /^\$?(?:zero|x0|0)$/i.test(op ?? '');
    if (/^[msu]?ret$/.test(mn) || (mn === 'jr' && isLink(ops[0]))) return { type: 'return' };
    if (mn === 'jalr' && isZero(ops[0]) && /ra|x1/.test(ops.slice(1).join())) return { type: 'return' };
    if (mn === 'jal' && isZero(ops[0])) return this.jump(ops[1], mn);
    if (/^(?:call|jalr?|bal)$/.test(mn)) return this.call(ops[ops.length > 1 ? 1 : 0]);
    if (/^(?:j|b|jr|tail)$/.test(mn)) return this.jump(ops[0], mn);
    const m = /^b(eq|ne|lt|ge|gt|le)(u?)(z?)$/.exec(mn);
    if (m) {
      return m[3]
        ? this.jump(ops[1], mn, compare(text(0), CONDITIONS[m[1]], '0'))
        : this.jump(ops[2], mn, compare(text(0), CONDITIONS[m[1]], text(1)));
    }
    if (mn === 'ecall' || mn === 'syscall' || mn === 'ebreak') return { type: 'system', name: mn };
    return null;
  }

  /** Everything that is not control flow: comparisons, copies, arithmetic, memory. */
  private data(rawMnemonic: string, rawOps: string[]): Action {
    const { arch } = this;
    const ops = rawOps.map((o) => readOperand(o, arch));
    // Work in destination-first order whatever the syntax.
    if (this.isAtt) ops.reverse();
    const [mn, setsFlags] = this.normalize(rawMnemonic);
    const [a, b] = ops;

    if (/^(?:cmp|cmn|u?comis[sd]|fcmpe?|teq)$/.test(mn) && a && b) {
      this.flags = { left: a.text, right: mn === 'cmn' ? `-${b.text}` : b.text, fromCompare: true };
      return { type: 'none' };
    }
    if (/^(?:test|tst)$/.test(mn) && a && b) {
      this.flags = { left: a.text === b.text ? a.text : `(${a.text} & ${b.text})`, right: '0', fromCompare: false };
      return { type: 'none' };
    }
    if (!a || /^(?:push|pop|leave|enter|nop|endbr|cfi|stm|ldm|prfm|dmb|dsb|isb|fence|cld|std|cli|sti|hlt|it[te]*$)/.test(mn)) return { type: 'none' };

    const sets: Assignment[] = [];
    const set = (target: Operand | undefined, value: string, from: (Operand | undefined)[]) => {
      if (!target || target.kind === 'value' || isFrameKey(target.key)) return;
      // Saving the return address or frame pointer is bookkeeping, not a value.
      if (target.kind === 'memory' && from.length === 1 && from[0] && isFrameKey(from[0].key)) return;
      sets.push({ target, value, op: rawMnemonic, reads: [...new Set(from.flatMap((o) => o?.reads ?? []))].filter((r) => !isFrameKey(r)) });
    };

    const operator = OPERATORS[mn];
    const isStore = arch === 'arm' ? /^st(?:r|ur|p|lr|xr)/.test(mn) : arch === 'riscv' && /^f?s[bhwd]$/.test(mn);
    if (isStore) {
      const at = ops.findIndex((o) => o.kind === 'memory');
      if (at > 0) set(ops[at], ops.slice(0, at).map((o) => o.text).join(', '), ops.slice(0, at));
    } else if (/^ldp/.test(mn)) {
      set(a, ops[2]?.text ?? '?', [ops[2]]);
      set(b, `next of ${ops[2]?.text ?? '?'}`, [ops[2]]);
    } else if (arch === 'x86' && /^(?:inc|dec)$/.test(mn)) {
      set(a, `${a.text} ${mn === 'inc' ? '+' : '-'} 1`, [a]);
    } else if (arch === 'x86' && /^i?(?:mul|div)$/.test(mn) && ops.length === 1) {
      const wide = a.text.startsWith('r') ? 'rax' : 'eax';
      const accumulator = readOperand(wide, arch);
      set(accumulator, `${wide} ${operator} ${a.text}`, [accumulator, a]);
      if (operator === '/') set(readOperand(wide.replace('a', 'd'), arch), `${wide} % ${a.text}`, [accumulator, a]);
    } else if (operator && ops.length >= 2) {
      const [left, right] = ops.length > 2 ? [ops[1], ops[2]] : [a, b];
      const clears = (operator === '^' || operator === '-') && left.text === right.text;
      set(a, clears ? '0' : `${left.text} ${operator} ${right.text}`.replace('+ -', '- '), clears ? [] : [left, right]);
    } else if (/^(?:neg|not|mvn)$/.test(mn)) {
      set(a, `${mn === 'neg' ? '-' : '~'}${(b ?? a).text}`, [b ?? a]);
    } else if (/^set\w+$/.test(mn) && arch === 'x86') {
      const cc = mn.slice(3);
      set(a, cc in CONDITIONS || cc in FLAGS ? this.testFor(cc).yes : mn, []);
    } else if (mn === 'csel' && ops[3]) {
      set(a, `${b.text} if ${this.testFor(ops[3].text.toLowerCase()).yes}, else ${ops[2].text}`, [b, ops[2]]);
    } else if (mn === 'cset' && b) {
      set(a, this.testFor(b.text.toLowerCase()).yes, []);
    } else if (mn === 'lea' && b) {
      set(a, `address of ${b.text.replace(/^\[(.*)\]$/, '$1')}`, [{ ...b, reads: b.reads.filter((r) => !r.startsWith('[')) }]);
    } else if (/^cmov/.test(mn) && b) {
      set(a, `${b.text} if ${this.testFor(mn.slice(4)).yes}`, [a, b]);
    } else if (b && (/^(?:v?mov|cvt|mv|li$|l?la$|adr|ldr|ldur|ldar|ldxr|f?l[bhwd]u?$|lui$|move$|fmov|f?mv)/.test(mn))) {
      set(a, b.text, [b]);
      if (b.kind === 'value' && /^(?:ax|x8|r7|a7|v0)$/.test(a.key)) this.systemCall = b.text;
    } else if (b || arch !== 'x86') {
      const from = arch === 'x86' && ops.length < 3 ? ops : ops.slice(1);
      set(a, `${mn}(${from.map((o) => o.text).join(', ')})`, from);
    }

    // `ldr w0, [x1], #4` moves the pointer on after using it.
    if (arch === 'arm' && b?.kind === 'memory' && ops[2]?.kind === 'value' && /^(?:ldr|str)/.test(mn)) {
      const pointer = readOperand(b.text.slice(1, -1), arch);
      set(pointer, `${pointer.text} + ${ops[2].text}`, [pointer]);
    }

    if (setsFlags) this.flags = { left: a.text, right: '0', fromCompare: false };
    return sets.length ? { type: 'set', sets } : { type: 'none' };
  }

  /** Strip size and variant suffixes; also says whether the flags change. */
  private normalize(mn: string): [name: string, setsFlags: boolean] {
    if (this.arch === 'x86') {
      const known = (m: string) => m in OPERATORS || /^(?:cmp|test|inc|dec|neg|not|lea|push|pop|mov)$/.test(m);
      const float = /^v?(add|sub|mul|div)[sp][sd]$/.exec(mn);
      if (float) return [float[1], false];
      const base = !known(mn) && /[bwlq]$/.test(mn) && known(mn.slice(0, -1)) ? mn.slice(0, -1) : mn;
      return [base, (base in OPERATORS && !/mul|div/.test(base)) || /^(?:inc|dec|neg)$/.test(base)];
    }
    if (this.arch === 'arm') {
      const m = new RegExp(`^v?(add|adc|sub|sbc|and|orr|eor|mul|lsl|lsr|asr|mov|mvn|neg|[su]div|cmp|cmn|tst)(s?)(?:${ARM_CC})?(?:\\.\\w+)?$`).exec(mn);
      return m ? [m[1], m[2] === 's'] : [mn, false];
    }
    const m = /^(add|sub|and|or|xor|mul|div|rem|sll|srl|sra)(?:i|w|u|iw|iu|uw|v)?$/.exec(mn);
    return [m ? m[1] : mn.replace(/^(fadd|fsub|fmul|fdiv)\..*/, '$1'), false];
  }
}
