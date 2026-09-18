import { test, expect } from '../fixtures/test-fixtures';

test.describe('Graph Interaction', () => {
  test.beforeEach(async ({ editorPage }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
  });

  test('should render graph container', async ({ page }) => {
    await expect(page.locator('.react-flow')).toBeVisible();
  });

  test('should display graph edges', async ({ page }) => {
    await expect(page.locator('.react-flow')).toBeVisible();
    await page.waitForFunction(() => {
      const edges = document.querySelectorAll('.react-flow__edge, [class*="edge"]');
      return edges.length > 0;
    }, { timeout: 15000 });
  });

  test('should have minimap', async ({ page }) => {
    await expect(page.locator('.react-flow')).toBeVisible();
    await expect(page.locator('.react-flow__minimap')).toBeVisible();
  });

  test('should have background pattern', async ({ page }) => {
    await expect(page.locator('.react-flow')).toBeVisible();
    await expect(page.locator('.react-flow__background')).toBeVisible();
  });

  test('should zoom in and out', async ({ page }) => {
    await expect(page.locator('.react-flow')).toBeVisible();
    const zoomIn = page.locator('.react-flow__controls button').first();
    if (await zoomIn.isVisible()) {
      await zoomIn.click();
      await page.locator('.react-flow__controls button').nth(1).click();
    }
  });

  test('should fit view', async ({ page }) => {
    await expect(page.locator('.react-flow')).toBeVisible();
    const fitView = page.locator('.react-flow__controls button').last();
    if (await fitView.isVisible()) {
      await fitView.click();
    }
  });
});
