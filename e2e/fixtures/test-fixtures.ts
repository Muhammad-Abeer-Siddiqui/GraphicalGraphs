import { test as base } from '@playwright/test';
import { LandingPage } from '../pages/LandingPage';
import { EditorPage } from '../pages/EditorPage';

/**
 * Custom test fixtures that provide page objects and common test utilities
 */
type TestFixtures = {
  landingPage: LandingPage;
  editorPage: EditorPage;
  authenticatedPage: EditorPage;
};

export const test = base.extend<TestFixtures>({
  landingPage: async ({ page }, use) => {
    const landingPage = new LandingPage(page);
    await use(landingPage);
  },

  editorPage: async ({ page }, use) => {
    const editorPage = new EditorPage(page);
    await use(editorPage);
  },

  authenticatedPage: async ({ page }, use) => {
    const editorPage = new EditorPage(page);
    await editorPage.goto();
    await editorPage.waitForGraphLoaded();
    await use(editorPage);
  },
});

export { expect } from '@playwright/test';
