import { describe, expect, it } from 'vitest';
import { analyzeFiles } from '@/analysis/buildIr';
import { enrichWithDataFlow } from '@/analysis/dataFlow';
import { enrichWithCFG } from '@/analysis/controlFlow';
import { detectLanguageFromContent } from '@/analysis/language/detect';
import { SAMPLES } from '@/samples';
import type { CodeProject, LanguageId } from '@/types/ir';

type Input = { name: string; source: string; language: LanguageId };

function analyzeAll(...files: Input[]): CodeProject {
  const project = analyzeFiles(files.map((f) => ({ ...f, path: f.name })));
  enrichWithCFG(project);
  enrichWithDataFlow(project);
  return project;
}
const analyze = (source: string) => analyzeAll({ name: 'a.asm', source, language: 'assembly' });

/** The recovered structure as indented text. */
function outline(project: CodeProject): string[] {
  const out: string[] = [];
  const walk = (id: string, depth: number) => {
    const s = project.symbols.get(id)!;
    const value = s.kind === 'variable' ? ` = ${s.metadata.value}` : '';
    out.push(`${'  '.repeat(Math.max(0, depth))}${s.kind === 'file' ? '' : `${s.kind} ${s.name}${value}`}`);
    s.childrenIds.forEach((c) => walk(c, depth + 1));
  };
  for (const s of project.symbols.values()) if (s.kind === 'file') walk(s.id, -1);
  return out.filter((l) => l.trim());
}
const edges = (p: CodeProject, kind: string) =>
  p.edges.filter((e) => e.kind === kind).map((e) => `${p.symbols.get(e.source)!.name}@${p.symbols.get(e.source)!.range.lineStart}>${p.symbols.get(e.target)!.name}@${p.symbols.get(e.target)!.range.lineStart}`);

describe('assembly structure', () => {
  it('turns a conditional jump over code into an if with the opposite test', () => {
    expect(outline(analyze('f:\n cmp eax, 10\n jge done\n add eax, 1\ndone:\n ret'))).toEqual([
      'function f', '  condition if (eax < 10)', '    variable eax = eax + 1', '  return ret',
    ]);
  });

  it('separates if and else', () => {
    const p = analyze('f:\n test edi, edi\n je zero\n mov eax, 1\n jmp end\nzero:\n mov eax, 2\nend:\n ret');
    const cond = [...p.symbols.values()].find((s) => s.kind === 'condition')!;
    expect(cond.name).toBe('if (edi != 0)');
    expect(edges(p, 'true-branch')).toEqual(['if (edi != 0)@3>eax@4']);
    expect(edges(p, 'false-branch')).toEqual(['if (edi != 0)@3>eax@7']);
  });

  it('recovers a top-tested loop, with NASM local labels staying in their function', () => {
    const p = analyze('global f\nf:\n xor ecx, ecx\n.next:\n cmp ecx, 5\n jge .done\n inc ecx\n jmp .next\n.done:\n ret\ng:\n.next:\n dec eax\n jnz .next\n ret');
    expect(outline(p)).toEqual([
      'function f', '  variable ecx = 0', '  loop while (ecx < 5)', '    variable ecx = ecx + 1', '  return ret',
      'function g', '  loop do … while (eax != 0)', '    variable eax = eax - 1', '  return ret',
    ]);
    expect(p.files[0].diagnostics).toEqual([]);
  });

  it('nests loops', () => {
    const p = analyze('f:\nouter:\n mov esi, 0\ninner:\n inc esi\n cmp esi, ecx\n jl inner\n dec ecx\n jnz outer\n ret');
    expect(outline(p)).toEqual([
      'function f', '  loop do … while (ecx != 0)', '    variable esi = 0', '    loop do … while (esi < ecx)',
      '      variable esi = esi + 1', '    variable ecx = ecx - 1', '  return ret',
    ]);
  });

  it('keeps a break out of a loop visible', () => {
    const p = analyze('f:\nagain:\n inc eax\n cmp eax, ebx\n je found\n cmp eax, 9\n jl again\n mov eax, 0\nfound:\n ret');
    expect(outline(p)).toContain('    condition if (eax == ebx)');
    expect(outline(p)).toContain('      expression je found');
  });

  it('gives the same result for Intel and AT&T syntax', () => {
    const intel = analyze('f:\n mov eax, [rdi+rcx*4+8]\n sub eax, 3\n cmp eax, 7\n jle out\n mov ebx, eax\nout:\n ret');
    const att = analyze('f:\n movl 8(%rdi,%rcx,4), %eax\n subl $3, %eax\n cmpl $7, %eax\n jle out\n movl %eax, %ebx\nout:\n ret');
    expect(outline(att)).toEqual(outline(intel));
    expect(outline(att)).toContain('  variable eax = [rdi+rcx*4+8]');
  });

  it('reads ARM and RISC-V', () => {
    expect(outline(analyze('f:\n ldr w2, [x0, #4]\n cbz w2, out\n subs w1, w1, #1\n b.ne f\nout:\n ret'))).toContain('    variable w1 = w1 - 1');
    expect(outline(analyze('f:\n lw t0, 0(a0)\n beqz t0, out\n addi a0, a0, -4\nout:\n ret'))).toEqual([
      'function f', '  variable t0 = [a0]', '  condition if (t0 != 0)', '    variable a0 = a0 - 4', '  return ret',
    ]);
  });

  it('reads 32-bit ARM, including conditional returns', () => {
    expect(outline(analyze('f:\n push {r4, lr}\n ldr r3, [r0]\n cmp r3, #0\n bxeq lr\n bl g\n pop {r4, pc}\ng:\n bx lr'))).toEqual([
      'function f', '  variable r3 = [r0]', '  condition if (r3 == 0)', '    return bxeq lr', '  expression g(...)', '  return pop {r4, pc}',
      'function g', '  return bx lr',
    ]);
  });

  it('reads macros and numeric labels', () => {
    const p = analyze('%macro twice 1\n add %1, %1\n%endmacro\nf:\n1:\n twice eax\n dec ecx\n jnz 1b\n jmp 1f\n nop\n1:\n ret');
    expect(outline(p)).toEqual([
      'function twice', '  variable %1 = %1 + %1',
      'function f', '  loop do … while (ecx != 0)', '    expression twice(...)', '    variable ecx = ecx - 1', '  expression jmp 1f', '  return ret',
    ]);
    expect(edges(p, 'call')).toEqual(['f@4>twice@1']);
  });

  it('reads MASM procedures, data and structs', () => {
    const p = analyze('.data\nmsg db "a;b",0\nPoint STRUCT\n x dd ?\n y dd ?\nPoint ENDS\n.code\nadd2 PROC\n mov eax, ecx\n add eax, 2\n ret\nadd2 ENDP\nmain PROC\n call add2\n ret\nmain ENDP\nEND main');
    expect(outline(p)).toEqual([
      'variable msg = db "a;b",0', 'struct Point', '  variable x = x dd ?', '  variable y = y dd ?',
      'function add2', '  variable eax = ecx', '  variable eax = eax + 2', '  return ret',
      'function main', '  expression add2(...)', '  return ret',
    ]);
  });
});

describe('assembly relationships', () => {
  it('links calls, tail calls and recursion', () => {
    const p = analyze('global g\nf:\n dec edi\n call f\n jmp g\ng:\n call [rax+8]\n call puts\n ret');
    expect(edges(p, 'call').filter((e) => e.startsWith('f@'))).toEqual(['f@2>f@2', 'f@2>g@6']);
    expect([...p.symbols.values()].find((s) => s.name === 'f')!.isRecursive).toBe(true);
  });

  it('links calls between assembly and C', () => {
    const p = analyzeAll(
      { name: 'a.s', language: 'assembly', source: '.globl fast\nfast:\n call helper\n ret' },
      { name: 'm.c', language: 'c', source: 'int helper(void) { return 1; }\nint main(void) { return fast(); }' },
    );
    expect(edges(p, 'call').sort()).toEqual(['fast@2>helper@1', 'main@2>fast@2']);
  });

  it('follows a value through differently named parts of one register', () => {
    const p = analyze('f:\n mov eax, 5\n mov rbx, rax\n movzx ecx, bl\n ret');
    expect(edges(p, 'data-flow')).toEqual(['eax@2>rbx@3', 'rbx@3>ecx@4']);
  });

  it('does not carry the result register across a call', () => {
    expect(edges(analyze('f:\n mov eax, 5\n call g\n mov ebx, eax\n ret\ng:\n ret'), 'data-flow')).toEqual([]);
  });

  it('finds data declared after the code that uses it', () => {
    expect(edges(analyze('f:\n mov eax, [total]\n ret\nsection .data\ntotal dd 3'), 'data-flow')).toEqual(['total@5>eax@2']);
  });
});

describe('assembly input', () => {
  it.each(SAMPLES.map((s) => [s.id, s] as const))('sniffs %s correctly', (_, s) => {
    expect(detectLanguageFromContent(s.code) === 'assembly').toBe(s.language === 'assembly');
  });

  it('sniffs short snippets, but not code that merely resembles one', () => {
    expect(detectLanguageFromContent('start:\n  mov eax, 5\nagain:\n  dec eax\n  jnz again\n  ret')).toBe('assembly');
    expect(detectLanguageFromContent('add(a1, b);\nsub(a1, b);\nlet x1 = pop(a1);\n')).not.toBe('assembly');
    expect(detectLanguageFromContent('move a1 to the left\nadd s1, then stop\n')).not.toBe('assembly');
  });

  it('survives broken and hostile input', () => {
    for (const s of SAMPLES.filter((x) => x.language === 'assembly')) {
      for (let cut = 1; cut < s.code.length; cut += 7) {
        const p = analyze(s.code.slice(0, cut));
        expect(p.files[0].diagnostics.filter((d) => d.level === 'error')).toEqual([]);
      }
    }
    expect(() => analyze('jmp\ncmp\nje\ncall\nmov ,\n:\n[[[((\n"\n\'')).not.toThrow();
    // Many jumps to one place, and a chain of loops, must not blow up.
    const jumps = Array.from({ length: 3000 }, (_, i) => ` cmp eax, ${i}\n je end\nl${i}:\n jne l${i >> 1}`).join('\n');
    const start = performance.now();
    analyze(`f:\n${jumps}\nend:\n ret`);
    expect(performance.now() - start).toBeLessThan(8000);
  });

  it('warns about a jump to a missing local label', () => {
    expect(analyze('f:\n jmp .nowhere\n ret').files[0].diagnostics[0]).toMatchObject({ level: 'warning', line: 2 });
  });
});
