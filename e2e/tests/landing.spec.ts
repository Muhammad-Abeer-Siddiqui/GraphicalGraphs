import { test, expect } from '../fixtures/test-fixtures';
import { SAMPLE_CODE, EXPECTED_SYMBOLS } from '../fixtures/test-data';

test.describe('Landing Page', () => {
  test.beforeEach(async ({ landingPage }) => {
    await landingPage.goto();
  });

  test('should display hero section with title and subtitle', async ({ page }) => {
    await expect(page.locator('h1')).toContainText('Stop reading code');
    await expect(page.locator('h1')).toContainText('See it');
    await expect(page.locator('text=Paste any source file')).toBeVisible();
  });

  test('should display feature badges', async ({ page }) => {
    const badges = page.locator('.rounded-full.bg-space-800\\/80');
    await expect(badges.filter({ hasText: 'Call graphs' })).toBeVisible();
    await expect(badges.filter({ hasText: 'Control flow' })).toBeVisible();
    await expect(badges.filter({ hasText: 'Data flow' })).toBeVisible();
    await expect(badges.filter({ hasText: 'Abstraction levels' })).toBeVisible();
  });

  test('should display language tabs', async ({ page }) => {
    const languages = ['JavaScript', 'TypeScript', 'Python'];
    for (const lang of languages) {
      await expect(page.locator('button', { hasText: lang }).first()).toBeVisible();
    }
  });

  test('should switch language tabs and show different examples', async ({ landingPage, page }) => {
    // Click TypeScript tab
    await landingPage.selectLanguageTab('TypeScript');
    
    // Verify TypeScript examples appear
    await expect(page.locator('text=Interfaces & types')).toBeVisible();
  });

  test('should navigate to editor when clicking an example', async ({ landingPage, page }) => {
    // Click first example
    await landingPage.pickExample(0);
    
    // Should navigate to editor
    await expect(page).toHaveURL(/\/editor/);
    
    // Editor should be loaded
    await expect(page.locator('.react-flow')).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to blank editor', async ({ landingPage, page }) => {
    await landingPage.startBlankEditor();
    
    await expect(page).toHaveURL(/\/editor/);
    
    // Should show empty state
    await expect(page.locator('.react-flow')).toBeVisible({ timeout: 10000 });
  });

  test('should have GitHub source link', async ({ page }) => {
    const githubLink = page.locator('a', { hasText: 'Source' });
    await expect(githubLink).toBeVisible();
    await expect(githubLink).toHaveAttribute('href', /^https:\/\/github\.com\/.+\/GraphicalGraphs$/);
  });

  test('should display footer', async ({ page }) => {
    await expect(page.locator('footer')).toContainText('CodeMind 3D');
    await expect(page.locator('footer')).toContainText('React, Three.js, React Flow & Zustand');
  });

  test('should display 11 languages supported message', async ({ page }) => {
    await expect(page.locator('text=11 languages supported')).toBeVisible();
  });
});
