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

  test('should analyze a mixed-language upload with one parser per file', async ({ landingPage, page }) => {
    const jsFile = path.join(tempDir, 'mixed-main.js');
    const pyFile = path.join(tempDir, 'mixed-tool.py');
    fs.writeFileSync(jsFile, 'function jsOnly(value) {\n  return value + 1;\n}\n');
    fs.writeFileSync(pyFile, 'def py_only(value):\n    if value:\n        return value\n    return 0\n');

    await landingPage.goto();
    await landingPage.uploadFiles([jsFile, pyFile]);
    await expect(page).toHaveURL(/\/editor/);

    const graph = page.locator('.react-flow').first();
    await expect(graph).toBeVisible({ timeout: 15000 });

    // The JS file is parsed by the JS parser...
    await expect(page.locator('.react-flow__node', { hasText: 'jsOnly' })).toBeVisible({ timeout: 15000 });
    // ...and the Python file by the Python parser. A JS parse of this file fails, so
    // this node only exists when per-file language resolution actually works.
    await expect(page.locator('.react-flow__node', { hasText: 'py_only' })).toBeVisible({ timeout: 15000 });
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
