import { test, expect } from '../fixtures/test-fixtures';

test.describe('Navigation', () => {
  test('should navigate from landing to editor via example', async ({ landingPage, page }) => {
    await landingPage.goto();
    
    // Click first example
    await landingPage.pickExample(0);
    
    // Should navigate to editor
    await expect(page).toHaveURL(/\/editor/);
    
    // Editor should be loaded
    await expect(page.locator('.react-flow')).toBeVisible({ timeout: 10000 });
  });

  test('should navigate from landing to editor via blank', async ({ landingPage, page }) => {
    await landingPage.goto();
    
    // Click blank editor button
    await landingPage.startBlankEditor();
    
    // Should navigate to editor
    await expect(page).toHaveURL(/\/editor/);
  });

  test('should navigate from editor back to landing', async ({ editorPage, page }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
    
    // Click home link
    await editorPage.homeLink.click();
    
    // Should navigate to landing
    await expect(page).toHaveURL('/');
    
    // Landing should be loaded
    await expect(page.locator('h1')).toContainText('Stop reading code');
  });

  test('should handle browser back button', async ({ landingPage, page }) => {
    await landingPage.goto();
    
    // Navigate to editor
    await landingPage.pickExample(0);
    await expect(page).toHaveURL(/\/editor/);
    
    // Go back
    await page.goBack();
    
    // Should be back on landing
    await expect(page).toHaveURL('/');
  });

  test('should handle browser forward button', async ({ landingPage, page }) => {
    await landingPage.goto();
    
    // Navigate to editor
    await landingPage.pickExample(0);
    await expect(page).toHaveURL(/\/editor/);
    
    // Go back
    await page.goBack();
    await expect(page).toHaveURL('/');
    
    // Go forward
    await page.goForward();
    
    // Should be back on editor
    await expect(page).toHaveURL(/\/editor/);
  });

  test('should handle direct URL to editor', async ({ page }) => {
    // Navigate directly to editor
    await page.goto('/editor');
    
    // Editor should load
    await expect(page.locator('.react-flow')).toBeVisible({ timeout: 10000 });
  });

  test('should handle 404 page', async ({ page }) => {
    await page.goto('/nonexistent');
    await expect(page.locator('h1', { hasText: '404' })).toBeVisible();
    await expect(page.locator('text=Return Home')).toBeVisible();
  });

  test('should have link to go home from 404', async ({ page }) => {
    await page.goto('/nonexistent');
    const homeLink = page.locator('a', { hasText: 'Return Home' });
    await expect(homeLink).toBeVisible();
    await homeLink.click();
    await expect(page).toHaveURL('/');
  });

  test('should preserve state when navigating between pages', async ({ landingPage, page }) => {
    await landingPage.goto();
    
    // Navigate to editor with sample
    await landingPage.pickExample(0);
    await expect(page).toHaveURL(/\/editor/);
    
    // Navigate back
    await page.goBack();
    
    // Navigate forward
    await page.goForward();
    
    // Editor should still have content
    await expect(page.locator('.react-flow')).toBeVisible({ timeout: 10000 });
  });
});
