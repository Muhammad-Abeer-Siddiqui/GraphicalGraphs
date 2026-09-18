import { test, expect } from '../fixtures/test-fixtures';

test.describe('Execution Animation', () => {
  test.beforeEach(async ({ editorPage }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
  });

  test('should have Run button in header', async ({ editorPage }) => {
    await expect(editorPage.runButton).toBeVisible();
  });
});
