import { test, expect } from '../fixtures/test-fixtures';

test.describe('Toolbar Controls', () => {
  test.beforeEach(async ({ editorPage }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
  });

  test('should switch between 2D and 3D view modes', async ({ editorPage, page }) => {
    // 2D button should be active initially
    const btn2d = page.locator('button', { hasText: '2D' }).first();
    await expect(btn2d).toHaveClass(/bg-plasma-blue/);
    
    // Switch to 3D
    await editorPage.switchTo3D();
    const btn3d = page.locator('button', { hasText: '3D' }).first();
    await expect(btn3d).toHaveClass(/bg-plasma-blue/);
    
    // Switch back to 2D
    await editorPage.switchTo2D();
    await expect(btn2d).toHaveClass(/bg-plasma-blue/);
  });

  test('should change graph layout', async ({ editorPage, page }) => {
    const layoutSelect = page.locator('select').first();
    // Select a different layout
    await layoutSelect.selectOption('force');
    await expect(layoutSelect).toHaveValue('force');
  });

  test('should change abstraction level', async ({ editorPage, page }) => {
    for (let level = 1; level <= 4; level++) {
      await editorPage.selectAbstractionLevel(level);
      const activeButton = page.locator(`button:has-text("L${level}")`).first();
      await expect(activeButton).toHaveClass(/bg-plasma-blue/);
    }
  });

  test('should toggle graph view modes', async ({ editorPage, page }) => {
    // View mode buttons use title attribute with icons
    const allBtn = page.locator('button[title="All"]').first();
    const callsBtn = page.locator('button[title="Calls"]').first();
    const flowBtn = page.locator('button[title="Flow"]').first();
    
    await allBtn.click();
    await expect(allBtn).toHaveClass(/bg-plasma-blue/);
    
    await callsBtn.click();
    await expect(callsBtn).toHaveClass(/bg-plasma-blue/);
    
    await flowBtn.click();
    await expect(flowBtn).toHaveClass(/bg-plasma-blue/);
  });

  test('should open filter menu on hover', async ({ editorPage, page }) => {
    const filterBtn = page.locator('button', { hasText: 'Types' }).first();
    await filterBtn.hover();
    await expect(page.locator('[class*="absolute"][class*="right-0"]').first()).toBeVisible();
  });

  test('should have node types legend', async ({ editorPage, page }) => {
    const legendButton = page.locator('button[title="Node types"]').first();
    await expect(legendButton).toBeVisible();
  });

  test('should have search input in toolbar', async ({ page }) => {
    const searchInput = page.locator('input[placeholder="Find symbol…"]').first();
    await expect(searchInput).toBeVisible();
  });

  test('should filter symbols via toolbar search', async ({ page }) => {
    const searchInput = page.locator('input[placeholder="Find symbol…"]').first();
    await searchInput.fill('fibonacci');
    await page.waitForFunction(() => {
      const input = document.querySelector('input[placeholder="Find symbol…"]') as HTMLInputElement;
      return input && input.value === 'fibonacci';
    }, { timeout: 5000 });
  });
});
