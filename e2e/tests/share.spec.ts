import { test, expect } from '../fixtures/test-fixtures';

test.describe('Share Functionality', () => {
  test.beforeEach(async ({ editorPage }) => {
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
  });

  test('should have a share button', async ({ editorPage }) => {
    await expect(editorPage.shareButton).toBeVisible();
  });
});
