import { test, expect } from '../fixtures/test-fixtures';

test.describe('Mobile Responsive Layout', () => {
  test.use({ viewport: { width: 375, height: 812 } }); // iPhone X

  test.beforeEach(async ({ editorPage }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
  });

  test('should display mobile tab bar', async ({ page }) => {
    // Mobile tab bar should be visible
    const tabBar = page.locator('nav').filter({ has: page.locator('button', { hasText: /graph|code|inspector/ }) });
    await expect(tabBar).toBeVisible();
  });

  test('should have graph, code, and inspector tabs', async ({ page }) => {
    await expect(page.locator('button', { hasText: 'graph' })).toBeVisible();
    await expect(page.locator('button', { hasText: 'code' })).toBeVisible();
    await expect(page.locator('button', { hasText: 'inspector' })).toBeVisible();
  });

  test('should default to graph tab', async ({ page }) => {
    // Graph tab should be active by default
    const graphTab = page.locator('button', { hasText: 'graph' });
    await expect(graphTab).toHaveClass(/border-plasma-blue/);
  });

  test('should switch to code tab', async ({ page }) => {
    // Click code tab
    await page.locator('button', { hasText: 'code' }).click();
    
    // Code tab should be active
    const codeTab = page.locator('button', { hasText: 'code' });
    await expect(codeTab).toHaveClass(/border-plasma-blue/);
    
    // Code editor should be visible
    await expect(page.locator('.cm-editor')).toBeVisible();
  });

  test('should switch to inspector tab', async ({ page }) => {
    // Click inspector tab
    await page.locator('button', { hasText: 'inspector' }).click();
    
    // Inspector tab should be active
    const inspectorTab = page.locator('button', { hasText: 'inspector' });
    await expect(inspectorTab).toHaveClass(/border-plasma-blue/);
  });

  test('should hide desktop toolbar on mobile', async ({ page }) => {
    // Desktop toolbar should be hidden
    const desktopToolbar = page.locator('.hidden.lg\\:flex');
    await expect(desktopToolbar).not.toBeVisible();
  });

  test('should hide desktop header buttons on mobile', async ({ page }) => {
    // The Run button text label "Run" is hidden on mobile via hidden sm:inline
    const runLabel = page.locator('button[title="Run execution animation"] span').first();
    await expect(runLabel).not.toBeVisible();
  });

  test('should show mobile-optimized header', async ({ page }) => {
    // Header should still be visible
    await expect(page.locator('header')).toBeVisible();
    
    // Logo should be visible
    await expect(page.locator('text=CodeMind3D')).toBeVisible();
  });

  test('should handle node selection on mobile', async ({ page }) => {
    // Click on a node in the graph
    const node = page.locator('.react-flow__node').first();
    if (await node.isVisible()) {
      await node.click();
      
      // Should auto-switch to inspector tab on mobile
      const inspectorTab = page.locator('button', { hasText: 'inspector' });
      await expect(inspectorTab).toHaveClass(/border-plasma-blue/);
    }
  });

  test('should display graph on mobile', async ({ page }) => {
    // Graph should be visible
    await expect(page.locator('.react-flow')).toBeVisible();
  });

  test('should have proper mobile spacing', async ({ page }) => {
    // Check that the layout doesn't overflow
    const body = page.locator('body');
    const bodyBox = await body.boundingBox();
    
    expect(bodyBox?.width).toBeLessThanOrEqual(375);
  });
});
