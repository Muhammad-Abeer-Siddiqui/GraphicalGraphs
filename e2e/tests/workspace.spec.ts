import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/test-fixtures';
import { waitForGraphNodes } from '../utils/helpers';

/** Open the editor with exact files, through a share link. */
async function open(page: Page, files: Record<string, string>): Promise<void> {
  const payload = {
    v: 1,
    files: Object.entries(files).map(([name, source]) => ({ name, path: name, source })),
    settings: { layout: 'left-right', panelSize: 'huge', nonsense: true },
  };
  await page.goto(`/editor#share=${Buffer.from(JSON.stringify(payload)).toString('base64url')}`);
  await waitForGraphNodes(page, 1, 20000);
}

const FILES = {
  'a.js': 'function alpha() { return beta(); }\nfunction beta() { return 1; }\n',
  'b.py': 'def gamma(n):\n    return gamma(n - 1)\n',
};
const node = (page: Page, name: string) =>
  page.locator('.react-flow__node').filter({ has: page.locator(`[title="${name}"]`) });
const fileName = (page: Page) => page.locator('select[title="Select language"]').locator('xpath=preceding-sibling::span');

test.describe('Workspace', () => {
  test('toolbar search jumps to a symbol and opens its file', async ({ page }) => {
    await open(page, FILES);
    await expect(fileName(page)).toHaveText('b.py');
    await page.locator('input[placeholder="Find symbol…"]').fill('alph');
    await page.keyboard.press('Enter');
    await expect(fileName(page)).toHaveText('a.js');
    await expect(page.locator('.cm-content')).toContainText('function alpha');
  });

  test('Ctrl+K opens search and Enter picks the highlighted result', async ({ page }) => {
    await open(page, FILES);
    await page.keyboard.press('Control+k');
    await page.locator('input[placeholder*="Search symbols"]').fill('gamma');
    await page.keyboard.press('Enter');
    await expect(page.locator('input[placeholder*="Search symbols"]')).not.toBeVisible();
    await expect(page.getByRole('button', { name: 'Close inspector' })).toBeVisible();
  });

  test('keeps the last good graph while the code has a syntax error', async ({ page }) => {
    await open(page, { 'a.js': FILES['a.js'] });
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('function (');
    await expect(page.locator('text=/⚠ Line \\d+/')).toBeVisible();
    await expect(node(page, 'alpha')).toBeVisible();
  });

  test('Run follows the selected function', async ({ page }) => {
    await open(page, { 'a.js': FILES['a.js'] });
    const active = page.locator('.react-flow__node:has([data-exec-active="true"])');
    const run = page.locator('button[title="Run execution animation"]');
    await node(page, 'beta').click();
    await run.click();
    await page.locator('button[title="Pause"]').click();
    await expect(active.locator('[title="beta"]')).toBeVisible();
    await node(page, 'alpha').click();
    await run.click();
    await page.locator('button[title="Pause"]').click();
    await expect(active.locator('[title="alpha"]')).toBeVisible();
  });

  test('says so when there is nothing to run', async ({ page }) => {
    await open(page, { 'a.js': 'const x = 1;\n' });
    await page.locator('button[title="Run execution animation"]').click();
    await expect(page.getByRole('status')).toContainText('no function to run');
  });

  test('applies valid shared settings, ignores the rest, and remembers them', async ({ page }) => {
    await open(page, FILES);
    const layout = page.locator('select').first();
    await expect(layout).toHaveValue('left-right');
    await page.locator('button:has-text("L2")').click();
    await page.goto('/editor');
    await expect(layout).toHaveValue('left-right');
    await expect(page.locator('button:has-text("L2")')).toHaveClass(/text-plasma-blue/);
  });

  test('removes a file', async ({ page }) => {
    await open(page, FILES);
    await page.getByRole('button', { name: 'Remove b.py' }).click();
    await expect(node(page, 'gamma')).toHaveCount(0);
    await expect(fileName(page)).toHaveText('a.js');
  });

  test('typing on a phone does not leave the code tab', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page, { 'a.js': FILES['a.js'] });
    await page.locator('nav button', { hasText: 'code' }).click();
    await page.locator('.cm-content').click();
    await page.keyboard.type(' ');
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.getByRole('button', { name: 'Preferences' }).click();
    await expect(page.locator('.glass-strong')).toBeVisible();
  });
});
