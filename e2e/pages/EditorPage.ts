import { Page, Locator } from '@playwright/test';

/**
 * Page Object Model for the Editor/Workspace page
 * Handles graph visualization, toolbar controls, search, share, export, and settings
 */
export class EditorPage {
  readonly page: Page;
  
  // Header elements
  readonly header: Locator;
  readonly logo: Locator;
  readonly homeLink: Locator;
  readonly runButton: Locator;
  readonly searchButton: Locator;
  readonly shareButton: Locator;
  readonly exportButton: Locator;
  
  // Toolbar elements
  readonly toolbar: Locator;
  readonly viewMode2D: Locator;
  readonly viewMode3D: Locator;
  readonly layoutSelect: Locator;
  readonly abstractionButtons: Locator;
  readonly filterButton: Locator;
  readonly settingsButton: Locator;
  
  // Editor panel
  readonly codeEditor: Locator;
  readonly fileExplorer: Locator;
  
  // Graph visualization
  readonly graphContainer: Locator;
  readonly graphNodes: Locator;
  readonly graphEdges: Locator;
  
  // Inspector panel
  readonly inspector: Locator;
  
  // Search panel
  readonly searchPanel: Locator;
  readonly searchInput: Locator;
  readonly searchResults: Locator;
  
  // Settings modal
  readonly settingsModal: Locator;
  
  // Export menu
  readonly exportMenu: Locator;
  readonly exportPNG: Locator;
  readonly exportJSON: Locator;

  constructor(page: Page) {
    this.page = page;
    
    // Header
    this.header = page.locator('header');
    this.logo = page.locator('text=CodeMind3D').first();
    this.homeLink = page.locator('a[title="Home"]');
    this.runButton = page.locator('button[title="Run execution animation"]');
    this.searchButton = page.locator('button[title="Search"]');
    this.shareButton = page.locator('button[title="Share link"]').first();
    this.exportButton = page.locator('button[title="Export PNG/JSON"]').first();
    
    // Toolbar
    this.toolbar = page.locator('.flex.flex-wrap.items-center.gap-2').first();
    this.viewMode2D = page.locator('button', { hasText: '2D' });
    this.viewMode3D = page.locator('button', { hasText: '3D' });
    this.layoutSelect = page.locator('select');
    this.abstractionButtons = page.locator('button', { hasText: /L[1-4]/ });
    this.filterButton = page.locator('button', { hasText: 'Types' });
    this.settingsButton = page.locator('button[title="Settings"]');
    
    // Editor
    this.codeEditor = page.locator('.cm-editor').first();
    this.fileExplorer = page.locator('[class*="file"]').first();
    
    // Graph
    this.graphContainer = page.locator('.react-flow').first();
    this.graphNodes = page.locator('.react-flow__node');
    this.graphEdges = page.locator('.react-flow__edge');
    
    // Inspector
    this.inspector = page.locator('[class*="inspector"]').first();
    
    // Search
    this.searchPanel = page.locator('.fixed.inset-0').first();
    this.searchInput = page.locator('input[placeholder*="Search symbols"]');
    this.searchResults = page.locator('.fixed.inset-0 button').filter({ has: page.locator('.font-mono') });
    
    // Settings
    this.settingsModal = page.locator('.glass-strong').first();
    
    // Export
    this.exportMenu = page.locator('.fixed.z-50.w-\\[160px\\]');
    this.exportPNG = page.locator('button', { hasText: 'Export PNG' });
    this.exportJSON = page.locator('button', { hasText: 'Export JSON' });
  }

  async goto() {
    await this.page.goto('/editor');
    await this.page.waitForLoadState('domcontentloaded');
  }

  async waitForGraphLoaded() {
    await this.page.waitForSelector('.react-flow', { state: 'visible', timeout: 10000 });
    await this.page.waitForFunction(() => {
      const flow = document.querySelector('.react-flow');
      if (!flow) return false;
      return flow.querySelector('.react-flow__nodes') !== null;
    }, { timeout: 10000 });
  }

  async switchTo2D() {
    await this.viewMode2D.click();
  }

  async switchTo3D() {
    await this.viewMode3D.click();
  }

  async selectLayout(layout: string) {
    await this.layoutSelect.selectOption(layout);
  }

  async selectAbstractionLevel(level: number) {
    await this.page.locator(`button:has-text("L${level}")`).click();
  }

  async openSearch() {
    await this.searchButton.click();
    await this.page.waitForSelector('.fixed.inset-0', { timeout: 5000 });
  }

  async searchSymbol(query: string) {
    await this.searchInput.fill(query);
  }

  async selectSearchResult(index: number = 0) {
    await this.searchResults.nth(index).click();
  }

  async closeSearch() {
    await this.page.locator('.fixed.inset-0 button').filter({ has: this.page.locator('svg') }).first().click();
  }

  async openSettings() {
    await this.settingsButton.click();
    await this.page.waitForSelector('.glass-strong', { timeout: 5000 });
  }

  async closeSettings() {
    await this.page.locator('.glass-strong button').filter({ has: this.page.locator('svg') }).first().click();
  }

  async openExportMenu() {
    await this.exportButton.click();
  }

  async clickShare() {
    await this.shareButton.click();
  }

  async getNodeCount() {
    return await this.graphNodes.count();
  }

  async getEdgeCount() {
    return await this.graphEdges.count();
  }

  async selectNode(index: number = 0) {
    await this.graphNodes.nth(index).click();
  }

  async runExecution() {
    await this.runButton.click();
  }
}
