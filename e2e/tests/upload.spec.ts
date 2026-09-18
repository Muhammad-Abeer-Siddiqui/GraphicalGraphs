import { test, expect } from '../fixtures/test-fixtures';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

test.describe('File Upload', () => {
  let tempDir: string;

  test.beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codemind-e2e-'));
  });

  test.afterAll(async () => {
    // Clean up temp directory
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('should upload a JavaScript file from landing page', async ({ landingPage, page }) => {
    // Create test file
    const testFile = path.join(tempDir, 'test.js');
    fs.writeFileSync(testFile, 'function test() { return 1; }');

    await landingPage.goto();
    
    // Upload file
    await landingPage.uploadFiles([testFile]);
    
    // Should navigate to editor
    await expect(page).toHaveURL(/\/editor/);
    
    // Should load the file
    await expect(page.locator('.cm-editor')).toBeVisible({ timeout: 10000 });
  });

  test('should upload multiple files', async ({ landingPage, page }) => {
    // Create multiple test files
    const file1 = path.join(tempDir, 'file1.js');
    const file2 = path.join(tempDir, 'file2.py');
    fs.writeFileSync(file1, 'function a() { return 1; }');
    fs.writeFileSync(file2, 'def b():\n    return 2');

    await landingPage.goto();
    
    // Upload files
    await landingPage.uploadFiles([file1, file2]);
    
    // Should navigate to editor
    await expect(page).toHaveURL(/\/editor/);
    
    // Should show file explorer
    await expect(page.locator('.cm-editor')).toBeVisible({ timeout: 10000 });
  });

  test('should handle invalid file gracefully', async ({ landingPage, page }) => {
    // Create invalid file
    const invalidFile = path.join(tempDir, 'invalid.txt');
    fs.writeFileSync(invalidFile, 'This is not code');

    await landingPage.goto();
    
    // Upload invalid file
    await landingPage.uploadFiles([invalidFile]);
    
    // Should still navigate to editor
    await expect(page).toHaveURL(/\/editor/);
  });

  test('should accept supported file extensions', async ({ landingPage, page }) => {
    const extensions = ['.js', '.ts', '.py', '.json', '.jsx', '.tsx'];
    
    for (const ext of extensions) {
      const testFile = path.join(tempDir, `test${ext}`);
      fs.writeFileSync(testFile, `// Test file ${ext}`);
      
      await landingPage.goto();
      await landingPage.uploadFiles([testFile]);
      
      await expect(page).toHaveURL(/\/editor/);
    }
  });
});
