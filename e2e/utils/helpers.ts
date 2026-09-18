import { Page } from '@playwright/test';

/**
 * Utility functions for E2E testing
 */

/**
 * Wait for the graph to be fully loaded with nodes
 */
export async function waitForGraphNodes(page: Page, minNodes: number = 1, timeout: number = 10000) {
  await page.waitForFunction(
    (min) => {
      const nodes = document.querySelectorAll('.react-flow__node');
      return nodes.length >= min;
    },
    minNodes,
    { timeout }
  );
}

/**
 * Get the count of graph nodes
 */
export async function getNodeCount(page: Page): Promise<number> {
  return await page.locator('.react-flow__node').count();
}

/**
 * Get the count of graph edges
 */
export async function getEdgeCount(page: Page): Promise<number> {
  return await page.locator('.react-flow__edge').count();
}

/**
 * Dismiss any alert dialogs that might appear
 */
export async function setupAlertHandler(page: Page) {
  page.on('dialog', async (dialog) => {
    await dialog.accept();
  });
}

/**
 * Take a screenshot with a meaningful name
 */
export async function takeScreenshot(page: Page, name: string, fullPage: boolean = false) {
  await page.screenshot({
    path: `test-results/screenshots/${name}.png`,
    fullPage,
  });
}

/**
 * Wait for network idle with timeout
 */
export async function waitForStable(page: Page, timeout: number = 5000) {
  await page.waitForLoadState('networkidle', { timeout });
}

/**
 * Check if element is visible with retry
 */
export async function isElementVisible(page: Page, selector: string, timeout: number = 5000): Promise<boolean> {
  try {
    await page.waitForSelector(selector, { state: 'visible', timeout });
    return true;
  } catch {
    return false;
  }
}

/**
 * Create a temporary test file for upload testing
 */
export async function createTestFile(page: Page, filename: string, content: string): Promise<string> {
  const fs = await import('fs');
  const path = await import('path');
  const os = await import('os');
  
  const tempDir = os.tmpdir();
  const filePath = path.join(tempDir, filename);
  fs.writeFileSync(filePath, content);
  
  return filePath;
}

/**
 * Clean up test files
 */
export async function cleanupTestFile(filePath: string) {
  const fs = await import('fs');
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}
