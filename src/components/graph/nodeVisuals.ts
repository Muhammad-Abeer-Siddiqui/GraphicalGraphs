/**
 * Visual tokens for the 2D graph. Each node category gets a color + icon + shape so
 * nodes are distinguishable without relying on color alone (per the accessibility
 * requirement). Edge kinds get a color + dash style.
 */

import type { NodeFilterKind } from '@/types/graph';
import type { EdgeKind } from '@/types/ir';
import {
  FunctionSquare, Box, Variable, Repeat, GitBranch, ArrowRight, Database, FileDown,
  CornerUpLeft, AlertTriangle, Link2, Network, ExternalLink, CircleDot,
} from 'lucide-react';

export const NODE_COLORS: Record<NodeFilterKind, string> = {
  function: '#4d7dff',
  class: '#a06bff',
  variable: '#46f0a0',
  loop: '#ffc24b',
  condition: '#38e8ff',
  call: '#ff5fd0',
  dependency: '#ff9d5d',
  external: '#ff5d6c',
  import: '#7fd1ff',
  return: '#9affd0',
  error: '#ff7a7a',
  'data-flow': '#5fe0c0',
};

export const NODE_ICONS: Record<NodeFilterKind, any> = {
  function: FunctionSquare,
  class: Box,
  variable: Variable,
  loop: Repeat,
  condition: GitBranch,
  call: ArrowRight,
  dependency: Network,
  external: ExternalLink,
  import: FileDown,
  return: CornerUpLeft,
  error: AlertTriangle,
  'data-flow': Link2,
};

export const NODE_LABELS: Record<NodeFilterKind, string> = {
  function: 'FUNCTION',
  class: 'CLASS',
  variable: 'VARIABLE',
  loop: 'LOOP',
  condition: 'CONDITION',
  call: 'CALL',
  dependency: 'DEP',
  external: 'EXTERNAL',
  import: 'IMPORT',
  return: 'RETURN',
  error: 'ERROR',
  'data-flow': 'DATA',
};

/** Files and the various types share a color with others, so name the exact kind. */
export function nodeLabel(kind: string, category: NodeFilterKind): string {
  return kind === 'file' || category === 'class' ? kind.toUpperCase() : NODE_LABELS[category];
}

export const EDGE_COLORS: Record<EdgeKind, string> = {
  call: '#ff5fd0',
  contains: '#3a4a6a',
  imports: '#7fd1ff',
  'depends-on': '#ff9d5d',
  'data-flow': '#5fe0c0',
  'control-flow': '#9fb3ff',
  'true-branch': '#46f0a0',
  'false-branch': '#ff5d6c',
  'loop-back': '#ffc24b',
  'loop-body': '#ffc24b',
  returns: '#9affd0',
  inherits: '#a06bff',
  'instance-of': '#a06bff',
  implements: '#c08bff',
  recursion: '#ff5fd0',
  'pointer-to': '#ff9d5d',
  'borrow-of': '#46f0a0',
  move: '#9affd0',
  spawns: '#ffc24b',
  channels: '#5fe0c0',
  await: '#38e8ff',
  'module-of': '#7fd1ff',
  'defines-type': '#a06bff',
  unknown: '#8a93b0',
};

/** true => dashed (uncertain / back edge). */
export function edgeDashed(kind: EdgeKind, confidence: string): boolean {
  if (kind === 'unknown') return true;
  if (confidence === 'unknown') return true;
  if (kind === 'loop-back' || kind === 'recursion') return true;
  // pointer/borrow/move are static-ish but the relation is advisory — dash low-confidence ones
  if ((kind === 'pointer-to' || kind === 'borrow-of' || kind === 'move') && confidence !== 'high') return true;
  if (kind === 'channels') return true;
  return false;
}

export const EDGE_LABELS: Record<EdgeKind, string> = {
  call: 'calls',
  contains: 'contains',
  imports: 'imports',
  'depends-on': 'depends',
  'data-flow': 'data',
  'control-flow': '',
  'true-branch': 'true',
  'false-branch': 'false',
  'loop-back': 'next',
  'loop-body': 'body',
  returns: 'returns',
  inherits: 'inherits',
  'instance-of': 'instance',
  implements: 'implements',
  recursion: 'recursion',
  'pointer-to': 'points to',
  'borrow-of': 'borrows',
  move: 'moves',
  spawns: 'spawns',
  channels: 'channel',
  await: 'await',
  'module-of': 'module',
  'defines-type': 'defines',
  unknown: '?',
};
