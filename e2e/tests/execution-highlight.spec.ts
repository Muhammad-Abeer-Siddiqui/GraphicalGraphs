import { test, expect, type Page } from '../fixtures/test-fixtures';
import { waitForGraphNodes } from '../utils/helpers';

/**
 * Execution-mode highlighting, verified against the rendered graph.
 *
 * The trace addresses symbols; the canvas renders nodes derived from those same
 * symbols. These tests assert the rendered state (`data-exec-active` /
 * `data-exec-dimmed`, set by CodeNode/CodeEdge from the execution view-model)
 * rather than internal ids, so a mismatch between trace ids and rendered ids
 * shows up here as "nothing highlighted".
 */

// A function call, an if/else branch and a loop — the three constructs the
// animation has to walk.
const JAVASCRIPT_SOURCE = `function process(items) {
  let total = 0;
  for (let i = 0; i < items.length; i++) {
    if (items[i] > 10) {
      total += format(items[i]).length;
    } else {
      total -= 1;
    }
  }
  return total;
}

function format(value) {
  return value > 10 ? "big" : "small";
}

const result = process([3, 12, 7, 21, 5]);
console.log(result);
`;

const PYTHON_SOURCE = `def process(items):
    total = 0
    for item in items:
        if item > 10:
            total += len(classify(item))
        else:
            total -= 1
    return total

def classify(value):
    if value > 10:
        result = "big"
    else:
        result = "small"
    return result

print(process([3, 12, 7, 21, 5]))
`;

/** Share links carry source into the workspace, so a test can load exact code. */
function editorUrl(source: string, fileName: string): string {
  const payload = {
    v: 1,
    files: [
      {
        name: fileName,
        path: fileName,
        source,
        language: fileName.endsWith('.py') ? 'python' : 'javascript',
      },
    ],
    settings: {},
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `/editor#share=${encoded}`;
}

interface ExecState {
  total: number;
  active: number;
  dimmed: number;
  activeEdges: number;
}

/** Rendered execution highlight state, read from the live canvas. */
async function execState(page: Page): Promise<ExecState> {
  return page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.react-flow__node')];
    return {
      total: nodes.length,
      active: nodes.filter((n) => n.querySelector('[data-exec-active="true"]')).length,
      dimmed: nodes.filter((n) => n.querySelector('[data-exec-dimmed="true"]')).length,
      activeEdges: document.querySelectorAll('.react-flow__edge [data-exec-active="true"]').length,
    };
  });
}

/** Wait until analysis has finished and the canvas stopped changing. */
async function waitForGraphSettled(page: Page): Promise<void> {
  await waitForGraphNodes(page, 1, 20000);
  await page.waitForFunction(
    () => {
      const count = document.querySelectorAll('.react-flow__node').length;
      const w = window as unknown as { __cmLastNodeCount?: number };
      const stable = count > 0 && w.__cmLastNodeCount === count;
      w.__cmLastNodeCount = count;
      return stable;
    },
    undefined,
    { polling: 250, timeout: 20000 },
  );
}

async function loadSource(page: Page, source: string, fileName: string): Promise<void> {
  await page.goto(editorUrl(source, fileName));
  await waitForGraphSettled(page);
}

async function selectLevel(page: Page, level: number): Promise<void> {
  await page.locator(`button:has-text("L${level}")`).click();
  await waitForGraphSettled(page);
}

/** Start the animation and immediately pause it so steps can be inspected. */
async function startPaused(page: Page): Promise<void> {
  await page.locator('button[title="Run execution animation"]').click();
  const pause = page.locator('button[title="Pause"]').first();
  await pause.waitFor({ state: 'visible' });
  await pause.click();
}

/** Current `step/total` indicator from the execution controls. */
async function readCounter(page: Page): Promise<{ index: number; total: number }> {
  const text =
    (await page.locator('span.font-mono').filter({ hasText: /^\d+\/\d+$/ }).first().textContent()) ?? '';
  const match = text.trim().match(/^(\d+)\/(\d+)$/);
  if (!match) throw new Error(`execution counter not found, got "${text}"`);
  return { index: Number(match[1]), total: Number(match[2]) };
}

/** Visit the current step and every following one. */
async function visitAllSteps(
  page: Page,
  visit: (state: ExecState, index: number) => Promise<void> | void,
): Promise<void> {
  const stepForward = page.locator('button[title="Step forward"]').first();
  const { index: first, total } = await readCounter(page);
  for (let i = first; i <= total; i++) {
    await visit(await execState(page), i);
    if (i === total) break;
    await stepForward.click();
    await expect
      .poll(async () => (await readCounter(page)).index, { timeout: 5000 })
      .toBe(Math.min(i + 1, total));
  }
}

test.describe('Execution highlighting', () => {
  test('highlights the executing node and dims off-path nodes', async ({ page }) => {
    await loadSource(page, JAVASCRIPT_SOURCE, 'process.js');
    await selectLevel(page, 3);
    await startPaused(page);

    const state = await execState(page);
    expect(state.total).toBeGreaterThan(1);
    expect(state.active).toBe(1);
    // Off-path nodes dim, but the graph never collapses to nothing.
    expect(state.dimmed).toBeGreaterThan(0);
    expect(state.dimmed).toBeLessThan(state.total);
  });

  test('never dims the whole graph, and only dims while a node is active', async ({ page }) => {
    await loadSource(page, JAVASCRIPT_SOURCE, 'process.js');
    // L1 keeps only files and top-level functions, so most steps have no
    // rendered node at all — the case where dimming must stay off.
    await selectLevel(page, 1);
    await startPaused(page);

    let sawActiveStep = false;
    let sawUnmappedStep = false;

    await visitAllSteps(page, (state) => {
      expect(state.dimmed).toBeLessThan(state.total);
      if (state.dimmed > 0) {
        expect(state.active).toBe(1);
        sawActiveStep = true;
      }
      if (state.active === 0) {
        expect(state.dimmed).toBe(0);
        sawUnmappedStep = true;
      }
    });

    // Both modes were actually exercised by this fixture.
    expect(sawActiveStep).toBe(true);
    expect(sawUnmappedStep).toBe(true);
  });

  test('highlights the edge traversed by the executing step', async ({ page }) => {
    await loadSource(page, JAVASCRIPT_SOURCE, 'process.js');
    // L4 renders the call-expression node too, so every step maps to a node.
    await selectLevel(page, 4);
    await startPaused(page);

    let sawEdgeHighlight = false;

    await visitAllSteps(page, (state) => {
      expect(state.active).toBe(1);
      expect(state.activeEdges).toBeLessThanOrEqual(1);
      if (state.activeEdges === 1) sawEdgeHighlight = true;
    });

    expect(sawEdgeHighlight).toBe(true);
  });

  test('highlights Python execution steps', async ({ page }) => {
    await loadSource(page, PYTHON_SOURCE, 'process.py');
    await selectLevel(page, 3);
    await startPaused(page);

    let activeSteps = 0;
    await visitAllSteps(page, (state) => {
      expect(state.dimmed).toBeLessThan(state.total);
      if (state.active === 1) {
        activeSteps += 1;
        expect(state.dimmed).toBeGreaterThan(0);
      }
    });

    expect(activeSteps).toBeGreaterThan(0);
  });

  test('highlights at abstraction levels L1 through L4', async ({ page }) => {
    await loadSource(page, JAVASCRIPT_SOURCE, 'process.js');

    for (const level of [1, 2, 3, 4]) {
      await selectLevel(page, level);
      await startPaused(page);

      const state = await execState(page);
      // Step 1 is the function entry, which every level renders.
      expect(state.total).toBeGreaterThan(1);
      expect(state.active).toBe(1);
      expect(state.dimmed).toBeGreaterThan(0);
      expect(state.dimmed).toBeLessThan(state.total);
    }
  });

  test('keeps node ids and highlighting after an edit', async ({ page }) => {
    await loadSource(page, JAVASCRIPT_SOURCE, 'process.js');
    await selectLevel(page, 3);

    // Appending a statement re-analyzes the project. Every node that was already
    // there keeps its id, so selection, dragged positions and highlighting survive.
    const nodeIds = () =>
      page.evaluate(() => [...document.querySelectorAll('.react-flow__node')].map((n) => n.getAttribute('data-id')));
    const before = await nodeIds();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\nconst extra = 1;\n');

    await expect.poll(async () => (await nodeIds()).length, { timeout: 20000 }).toBe(before.length + 1);
    expect(await nodeIds()).toEqual(expect.arrayContaining(before));
    await waitForGraphSettled(page);

    await startPaused(page);
    const state = await execState(page);
    expect(state.active).toBe(1);
    expect(state.dimmed).toBeGreaterThan(0);
  });

  test('replays an animation that already finished', async ({ page }) => {
    await loadSource(page, JAVASCRIPT_SOURCE, 'process.js');
    await selectLevel(page, 3);
    await startPaused(page);

    await page.locator('button[title="Skip to end"]').first().click();
    const end = await readCounter(page);
    expect(end.index).toBe(end.total);

    await page.locator('button[title="Run execution animation"]').click();
    await page.locator('button[title="Pause"]').first().click();

    await expect
      .poll(async () => (await readCounter(page)).index, { timeout: 5000 })
      .toBeLessThan(end.total);
  });
});
