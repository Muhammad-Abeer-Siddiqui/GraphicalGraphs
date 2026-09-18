import { test, expect } from '../fixtures/test-fixtures';
import { SAMPLE_CODE, EXPECTED_SYMBOLS } from '../fixtures/test-data';

test.describe('Editor Workspace', () => {
  test.beforeEach(async ({ editorPage }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
  });

  test('should load editor page with all panels', async ({ page }) => {
    // Header should be visible
    await expect(page.locator('header')).toBeVisible();
    
    // Code editor should be visible
    await expect(page.locator('.cm-editor')).toBeVisible();
    
    // Graph visualization should be visible
    await expect(page.locator('.react-flow')).toBeVisible();
  });

  test('should display CodeMind3D logo', async ({ page }) => {
    await expect(page.locator('text=CodeMind3D')).toBeVisible();
  });

  test('should have home link in header', async ({ page }) => {
    const homeLink = page.locator('a[title="Home"]');
    await expect(homeLink).toBeVisible();
    await expect(homeLink).toHaveAttribute('href', '/');
  });

  test('should navigate back to home', async ({ page }) => {
    await page.locator('a[title="Home"]').click();
    await expect(page).toHaveURL('/');
  });

  test('should have Run button', async ({ page }) => {
    const runButton = page.locator('button[title="Run execution animation"]');
    await expect(runButton).toBeVisible();
  });

  test('should have Search button', async ({ page }) => {
    const searchButton = page.locator('button[title="Search"]');
    await expect(searchButton).toBeVisible();
  });

  test('should have Share button', async ({ page }) => {
    const shareButton = page.locator('button[title="Share link"]').first();
    await expect(shareButton).toBeVisible();
  });

  test('should have Export button', async ({ page }) => {
    const exportButton = page.locator('button[title="Export PNG/JSON"]').first();
    await expect(exportButton).toBeVisible();
  });

  test('should display graph nodes when code is loaded', async ({ page }) => {
    // Wait for React Flow to render
    const rf = page.locator('.react-flow');
    await expect(rf).toBeVisible();
    // @xyflow/react v12 renders nodes inside a container; just verify the graph has content
    await page.waitForFunction(() => {
      const flow = document.querySelector('.react-flow');
      if (!flow) return false;
      // Count all children with role or aria attributes (nodes render with custom divs)
      return flow.querySelectorAll('.react-flow__node, [class*="node"], [data-id]').length > 0
        || flow.querySelector('.react-flow__nodes')?.children.length > 0;
    }, { timeout: 15000 });
  });

  test('should display graph edges when code is loaded', async ({ page }) => {
    await expect(page.locator('.react-flow')).toBeVisible();
    await page.waitForFunction(() => {
      const edges = document.querySelectorAll('.react-flow__edge, [class*="edge"]');
      return edges.length > 0;
    }, { timeout: 10000 });
    
    const edgeCount = await page.locator('.react-flow__edge, [class*="edge"]').count();
    expect(edgeCount).toBeGreaterThan(0);
  });

  test('should show language selector in toolbar', async ({ page }) => {
    await expect(page.locator('select[title="Select language"]')).toBeVisible();
  });

  test('should have 2D/3D view mode toggle', async ({ page }) => {
    await expect(page.locator('button', { hasText: '2D' })).toBeVisible();
    await expect(page.locator('button', { hasText: '3D' })).toBeVisible();
  });

  test('should have abstraction level buttons', async ({ page }) => {
    await expect(page.locator('button', { hasText: 'L1 Arch' })).toBeVisible();
    await expect(page.locator('button', { hasText: 'L2 Fn' })).toBeVisible();
    await expect(page.locator('button', { hasText: 'L3 Flow' })).toBeVisible();
    await expect(page.locator('button', { hasText: 'L4 Full' })).toBeVisible();
  });

  test('should have filter/types button', async ({ page }) => {
    await expect(page.locator('button', { hasText: 'Types' }).first()).toBeVisible();
  });

  test('should have settings button', async ({ page }) => {
    await expect(page.locator('button[title="Settings"]')).toBeVisible();
  });
});
