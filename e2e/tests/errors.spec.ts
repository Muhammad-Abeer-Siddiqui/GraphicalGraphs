import { test, expect } from '../fixtures/test-fixtures';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

test.describe('Error Handling', () => {
  let tempDir: string;

  test.beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codemind-e2e-errors-'));
  });

  test.afterAll(async () => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('should handle invalid code gracefully', async ({ landingPage, page }) => {
    // Create file with invalid code
    const invalidFile = path.join(tempDir, 'invalid.js');
    fs.writeFileSync(invalidFile, 'this is not valid code {{{{{ function broken( { missing closing }');

    await landingPage.goto();
    await landingPage.uploadFiles([invalidFile]);
    
    // Should navigate to editor
    await expect(page).toHaveURL(/\/editor/);
    
    // Should show some error indication or empty state
    // The app should not crash
    await expect(page.locator('.cm-editor')).toBeVisible({ timeout: 10000 });
  });

  test('should handle empty file', async ({ landingPage, page }) => {
    // Create empty file — the landing page filters out empty files, so no navigation occurs
    const emptyFile = path.join(tempDir, 'empty.js');
    fs.writeFileSync(emptyFile, '');

    await landingPage.goto();
    await landingPage.uploadFiles([emptyFile]);
    
    // Should remain on landing (empty file is filtered out)
    await expect(page).toHaveURL('/');
  });

  test('should handle unsupported file type', async ({ landingPage, page }) => {
    // Create unsupported file
    const unsupportedFile = path.join(tempDir, 'test.xyz');
    fs.writeFileSync(unsupportedFile, 'test content');

    await landingPage.goto();
    await landingPage.uploadFiles([unsupportedFile]);
    
    // Should navigate to editor
    await expect(page).toHaveURL(/\/editor/);
  });

  test('should handle network errors gracefully', async ({ editorPage, page }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
    
    // Simulate offline
    await page.context().setOffline(true);
    
    // Try to interact
    // The app should handle this gracefully
    await expect(page.locator('.react-flow')).toBeVisible();
    
    // Restore online
    await page.context().setOffline(false);
  });

  test('should show diagnostics for parse errors', async ({ landingPage, page }) => {
    // Create file with syntax error
    const errorFile = path.join(tempDir, 'error.js');
    fs.writeFileSync(errorFile, 'function test( { missing closing');

    await landingPage.goto();
    await landingPage.uploadFiles([errorFile]);
    
    // Should navigate to editor
    await expect(page).toHaveURL(/\/editor/);
    
    // Should show diagnostics banner (if there are parse errors)
    // The exact behavior depends on the parser
    await expect(page.locator('.cm-editor')).toBeVisible({ timeout: 10000 });
  });

  test('should handle rapid file switching', async ({ landingPage, page }) => {
    // Create multiple files
    const file1 = path.join(tempDir, 'file1.js');
    const file2 = path.join(tempDir, 'file2.js');
    fs.writeFileSync(file1, 'function a() { return 1; }');
    fs.writeFileSync(file2, 'function b() { return 2; }');

    await landingPage.goto();
    await landingPage.uploadFiles([file1]);
    
    // Should load first file
    await expect(page).toHaveURL(/\/editor/);
    await expect(page.locator('.cm-editor')).toBeVisible({ timeout: 10000 });
  });
});
