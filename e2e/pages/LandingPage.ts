import { Page, Locator } from '@playwright/test';

/**
 * Page Object Model for the Landing/Home page
 * Handles hero section, example gallery, file upload, and navigation to editor
 */
export class LandingPage {
  readonly page: Page;
  readonly heroTitle: Locator;
  readonly heroSubtitle: Locator;
  readonly featureBadges: Locator;
  readonly languageTabs: Locator;
  readonly exampleCards: Locator;
  readonly blankEditorButton: Locator;
  readonly uploadButton: Locator;
  readonly fileInput: Locator;
  readonly githubLink: Locator;
  readonly footer: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heroTitle = page.locator('h1');
    this.heroSubtitle = page.locator('text=Paste any source file');
    this.featureBadges = page.locator('text=Call graphs').locator('..');
    this.languageTabs = page.locator('button').filter({ hasText: /JavaScript|TypeScript|Python|C\+\+|Java|Go|Rust|C#|Assembly|JSON/ });
    this.exampleCards = page.locator('.glass').filter({ hasText: /Fibonacci|Quick Sort|Merge Sort|Binary Search/ });
    this.blankEditorButton = page.locator('button', { hasText: 'blank editor' });
    this.uploadButton = page.locator('button', { hasText: 'Upload files' });
    this.fileInput = page.locator('input[type="file"]');
    this.githubLink = page.locator('a', { hasText: 'Source' });
    this.footer = page.locator('footer');
  }

  async goto() {
    await this.page.goto('/');
    await this.page.waitForLoadState('domcontentloaded');
  }

  async selectLanguageTab(language: string) {
    await this.page.locator('button', { hasText: language }).first().click();
  }

  async pickExample(index: number = 0) {
    const cards = this.page.locator('.glass').filter({ has: this.page.locator('.font-medium') });
    await cards.nth(index).click();
  }

  async startBlankEditor() {
    await this.blankEditorButton.click();
  }

  async uploadFiles(filePaths: string[]) {
    await this.fileInput.setInputFiles(filePaths);
  }

  async getExampleCount() {
    return await this.page.locator('.glass').filter({ has: this.page.locator('.font-medium') }).count();
  }
}
