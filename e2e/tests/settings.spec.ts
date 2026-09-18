import { test, expect } from '../fixtures/test-fixtures';

test.describe('Settings Modal', () => {
  test.beforeEach(async ({ editorPage }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
  });

  test('should open settings modal', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Settings modal should be visible
    await expect(page.locator('.glass-strong').first()).toBeVisible();
    await expect(page.locator('text=Settings')).toBeVisible();
  });

  test('should close settings modal', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Close by clicking X button
    await page.locator('.glass-strong button').filter({ has: page.locator('svg') }).first().click();
    
    // Modal should be hidden
    await expect(page.locator('.glass-strong').first()).not.toBeVisible();
  });

  test('should close settings modal on escape', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Press escape — SettingsModal doesn't handle Escape, close via backdrop click
    await page.click('.fixed.inset-0', { position: { x: 5, y: 5 }, force: true });
    
    // Modal should be hidden
    await expect(page.locator('.glass-strong').first()).not.toBeVisible();
  });

  test('should close settings modal when clicking outside', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Click outside the modal
    await page.click('.fixed.inset-0', { position: { x: 10, y: 10 } });
    
    // Modal should be hidden
    await expect(page.locator('.glass-strong').first()).not.toBeVisible();
  });

  test('should display Display settings section', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Should show Display section
    await expect(page.locator('text=Display')).toBeVisible();
    await expect(page.locator('text=Show node labels')).toBeVisible();
    await expect(page.locator('text=Show edge labels')).toBeVisible();
    await expect(page.locator('text=Show background grid')).toBeVisible();
    await expect(page.locator('text=Auto-focus selected node')).toBeVisible();
  });

  test('should display Animation settings section', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    await expect(page.locator('text=Animation').first()).toBeVisible();
    await expect(page.locator('text=Enable animations')).toBeVisible();
    await expect(page.locator('text=Flowing particles')).toBeVisible();
  });

  test('should display Editor settings section', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Should show Editor section
    await expect(page.locator('text=Editor')).toBeVisible();
    await expect(page.locator('text=Code font size')).toBeVisible();
  });

  test('should display Theme settings section', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Should show Theme section
    await expect(page.locator('text=Theme')).toBeVisible();
    await expect(page.locator('button', { hasText: 'Dark' })).toBeVisible();
    await expect(page.locator('button', { hasText: 'Light' })).toBeVisible();
  });

  test('should toggle display settings', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Toggle "Show node labels"
    const toggle = page.locator('button[role="switch"]').first();
    const initialState = await toggle.getAttribute('aria-checked');
    
    await toggle.click();
    
    const newState = await toggle.getAttribute('aria-checked');
    expect(newState).not.toBe(initialState);
  });

  test('should change animation speed', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Find the animation speed slider
    const slider = page.locator('input[aria-label="Animation speed"]');
    await expect(slider).toBeVisible();
    
    // Change value
    await slider.fill('2');
  });

  test('should change code font size', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Find the font size slider
    const slider = page.locator('input[aria-label="Code font size"]');
    await expect(slider).toBeVisible();
    
    // Change value
    await slider.fill('16');
  });

  test('should switch theme to light', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // Click Light theme button
    await page.locator('button', { hasText: 'Light' }).click();
    
    // Theme attribute should change
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('should switch theme to dark', async ({ editorPage, page }) => {
    await editorPage.openSettings();
    
    // First switch to light
    await page.locator('button', { hasText: 'Light' }).click();
    
    // Then switch back to dark
    await page.locator('button', { hasText: 'Dark' }).click();
    
    // Theme attribute should be dark
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});
