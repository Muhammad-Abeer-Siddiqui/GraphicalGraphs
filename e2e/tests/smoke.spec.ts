import { test, expect } from '@playwright/test';

test.describe('Smoke Test', () => {
  test('should load the application', async ({ page }) => {
    // Navigate to the app
    await page.goto('/');
    
    // Wait for the page to load
    await page.waitForLoadState('networkidle');
    
    // Should show the landing page
    await expect(page.locator('h1')).toContainText('Stop reading code');
  });

  test('should navigate to editor', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    
    // Click on a sample or blank editor
    await page.locator('button', { hasText: 'blank editor' }).click();
    
    // Should navigate to editor
    await expect(page).toHaveURL(/\/editor/);
    
    // Editor should load
    await expect(page.locator('.react-flow')).toBeVisible({ timeout: 10000 });
  });
});
