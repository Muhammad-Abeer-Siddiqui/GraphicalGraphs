import { test, expect } from '../fixtures/test-fixtures';

test.describe('Export Functionality', () => {
  test.beforeEach(async ({ editorPage }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
  });

  test('should open export menu', async ({ editorPage, page }) => {
    await editorPage.openExportMenu();
    
    // Export menu should be visible
    await expect(page.locator('[class*="fixed"][class*="z-50"][class*="w-"]').first()).toBeVisible();
  });

  test('should show PNG and JSON export options', async ({ editorPage, page }) => {
    await editorPage.openExportMenu();
    
    await expect(page.locator('button', { hasText: 'Export PNG' }).first()).toBeVisible();
    await expect(page.locator('button', { hasText: 'Export JSON' }).first()).toBeVisible();
  });

  test('should close export menu when clicking outside', async ({ editorPage, page }) => {
    await editorPage.openExportMenu();
    
    await page.click('body', { position: { x: 10, y: 10 } });
    
    await expect(page.locator('button', { hasText: 'Export PNG' }).first()).not.toBeVisible();
  });

  test('should show export description', async ({ editorPage, page }) => {
    await editorPage.openExportMenu();
    
    await expect(page.locator('text=Graph image & full IR').first()).toBeVisible();
  });

  test('should handle PNG export click', async ({ editorPage, page }) => {
    await editorPage.openExportMenu();
    await editorPage.exportPNG.click();
  });

  test('should handle JSON export click', async ({ editorPage, page }) => {
    await editorPage.openExportMenu();
    await editorPage.exportJSON.click();
  });
});
