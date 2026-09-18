# E2E Test Suite for CodeMind 3D

This directory contains comprehensive end-to-end tests for the CodeMind 3D application using Playwright.

## Test Structure

```
e2e/
├── pages/                    # Page Object Models
│   ├── LandingPage.ts       # Landing page interactions
│   └── EditorPage.ts        # Editor workspace interactions
├── fixtures/                 # Test fixtures and data
│   ├── test-fixtures.ts     # Custom Playwright fixtures
│   └── test-data.ts         # Sample code and test data
├── utils/                    # Test utilities
│   └── helpers.ts           # Common helper functions
├── tests/                    # Test files
│   ├── smoke.spec.ts        # Basic smoke tests
│   ├── landing.spec.ts      # Landing page tests
│   ├── editor.spec.ts       # Editor workspace tests
│   ├── toolbar.spec.ts      # Toolbar controls tests
│   ├── search.spec.ts       # Search functionality tests
│   ├── export.spec.ts       # Export functionality tests
│   ├── settings.spec.ts     # Settings modal tests
│   ├── share.spec.ts        # Share functionality tests
│   ├── mobile.spec.ts       # Mobile responsive tests
│   ├── execution.spec.ts    # Execution animation tests
│   ├── graph.spec.ts        # Graph interaction tests
│   ├── upload.spec.ts       # File upload tests
│   ├── navigation.spec.ts   # Navigation tests
│   └── errors.spec.ts       # Error handling tests
└── index.ts                  # Test suite exports
```

## Prerequisites

1. **Node.js** (v18 or higher)
2. **npm** or **yarn**
3. **Playwright browsers** (Chrome, Firefox, or WebKit)

## Installation

### 1. Install dependencies

```bash
npm install
```

### 2. Install Playwright browsers

```bash
npx playwright install
```

Or install specific browsers:

```bash
npx playwright install chromium
npx playwright install firefox
npx playwright install webkit
```

### 3. Alternative: Use system Chrome

If you have Chrome installed, you can use it directly:

```bash
npx playwright install --with-deps chromium
```

## Running Tests

### Run all tests

```bash
npm run test:e2e
```

### Run specific test file

```bash
npx playwright test e2e/tests/smoke.spec.ts
```

### Run tests in headed mode (see browser)

```bash
npm run test:e2e:headed
```

### Debug tests

```bash
npm run test:e2e:debug
```

### Run tests in UI mode

```bash
npm run test:e2e:ui
```

### Run tests for specific browser

```bash
npm run test:e2e:chromium
npm run test:e2e:firefox
npm run test:e2e:webkit
```

### Run mobile tests

```bash
npm run test:e2e:mobile
```

## Test Coverage

### Critical User Flows

1. **Landing Page**
   - Hero section display
   - Feature badges
   - Language tabs
   - Example selection
   - File upload
   - Navigation to editor

2. **Editor Workspace**
   - Header controls
   - Graph visualization
   - Code editor
   - Toolbar controls
   - Panel layout

3. **Toolbar Controls**
   - 2D/3D view mode toggle
   - Graph view selection
   - Layout selection
   - Abstraction levels
   - Filter controls

4. **Search Functionality**
   - Open/close search panel
   - Symbol search
   - Filter by kind
   - Search results display
   - Result selection

5. **Export Functionality**
   - Export menu
   - PNG export
   - JSON export
   - Menu interactions

6. **Settings Modal**
   - Display settings
   - Animation settings
   - Editor settings
   - Theme switching

7. **Share Functionality**
   - Copy share link
   - URL generation
   - Clipboard handling

8. **Mobile Responsive**
   - Tab bar navigation
   - Panel switching
   - Touch interactions

9. **Execution Animation**
   - Start/pause execution
   - Step controls
   - Step counter

10. **Graph Interaction**
    - Node selection
    - Zoom controls
    - Minimap
    - Background pattern

11. **File Upload**
    - Single file upload
    - Multiple file upload
    - File type validation

12. **Navigation**
    - Page transitions
    - Browser history
    - Direct URL access

13. **Error Handling**
    - Invalid code
    - Empty files
    - Unsupported types
    - Network errors

## Page Object Model

### LandingPage

```typescript
import { LandingPage } from '../pages/LandingPage';

const landingPage = new LandingPage(page);
await landingPage.goto();
await landingPage.selectLanguageTab('JavaScript');
await landingPage.pickExample(0);
```

### EditorPage

```typescript
import { EditorPage } from '../pages/EditorPage';

const editorPage = new EditorPage(page);
await editorPage.goto();
await editorPage.waitForGraphLoaded();
await editorPage.switchTo2D();
await editorPage.openSearch();
```

## Test Fixtures

```typescript
import { test, expect } from '../fixtures/test-fixtures';

test('my test', async ({ landingPage, editorPage }) => {
  // Use page objects
  await landingPage.goto();
  await landingPage.pickExample(0);
  
  // Editor page is ready
  await editorPage.waitForGraphLoaded();
});
```

## Test Data

```typescript
import { SAMPLE_CODE, EXPECTED_SYMBOLS } from '../fixtures/test-data';

// Sample code for testing
const jsCode = SAMPLE_CODE.javascript;
const pyCode = SAMPLE_CODE.python;

// Expected symbols after parsing
const jsSymbols = EXPECTED_SYMBOLS.javascript;
```

## Artifacts

### Screenshots

Screenshots are captured on test failure:

```
test-results/
├── screenshots/
│   └── test-name.png
```

### Videos

Videos are captured on test failure:

```
test-results/
├── videos/
│   └── test-name.webm
```

### Traces

Traces are captured on first retry:

```
test-results/
├── traces/
│   └── test-name.zip
```

### HTML Report

Generate and view HTML report:

```bash
npm run test:e2e:report
```

## Configuration

### Playwright Config

The main configuration is in `playwright.config.ts`:

- **testDir**: `./e2e`
- **baseURL**: `http://localhost:5173`
- **retries**: 2 (in CI)
- **workers**: 1 (in CI)
- **trace**: on-first-retry
- **screenshot**: only-on-failure
- **video**: retain-on-failure

### Environment Variables

- `BASE_URL`: Override base URL for testing
- `CI`: Enable CI-specific settings

## Best Practices

### 1. Use Page Object Models

```typescript
// Good: Use page objects
await editorPage.openSearch();

// Bad: Use raw selectors
await page.locator('.fixed.inset-0').click();
```

### 2. Use Proper Waits

```typescript
// Good: Wait for specific condition
await page.waitForFunction(() => {
  return document.querySelectorAll('.react-flow__node').length > 0;
});

// Bad: Use arbitrary timeout
await page.waitForTimeout(5000);
```

### 3. Use Meaningful Assertions

```typescript
// Good: Assert specific behavior
await expect(page.locator('h1')).toContainText('Stop reading code');

// Bad: Assert generic visibility
await expect(page.locator('h1')).toBeVisible();
```

### 4. Keep Tests Independent

```typescript
// Good: Each test is independent
test('test 1', async ({ page }) => {
  // Setup, action, assertion
});

test('test 2', async ({ page }) => {
  // Setup, action, assertion (independent of test 1)
});
```

### 5. Use Test Data

```typescript
// Good: Use test data
import { SAMPLE_CODE } from '../fixtures/test-data';
await page.fill('textarea', SAMPLE_CODE.javascript);

// Bad: Hardcode test data
await page.fill('textarea', 'function test() {}');
```

## Troubleshooting

### Browser Won't Launch

1. Install browsers: `npx playwright install`
2. Use system Chrome: Add `channel: 'chrome'` to config
3. Check permissions: `npx playwright install --with-deps`

### Tests Timing Out

1. Increase timeout in config
2. Check network connectivity
3. Verify dev server is running

### Flaky Tests

1. Add proper waits
2. Use retry logic
3. Check for race conditions

### Screenshots Not Capturing

1. Check `test-results/` directory
2. Verify screenshot config in playwright.config.ts
3. Ensure proper permissions

## CI/CD Integration

### GitHub Actions

```yaml
- name: Install Playwright Browsers
  run: npx playwright install --with-deps

- name: Run E2E Tests
  run: npx playwright test

- name: Upload Test Results
  uses: actions/upload-artifact@v4
  if: always()
  with:
    name: playwright-report
    path: playwright-report/
    retention-days: 30
```

### GitLab CI

```yaml
e2e-tests:
  script:
    - npx playwright install --with-deps
    - npx playwright test
  artifacts:
    paths:
      - playwright-report/
    expire_in: 30 days
```

## Contributing

1. Add tests for new features
2. Update page objects for UI changes
3. Maintain test data freshness
4. Follow naming conventions
5. Document complex test scenarios

## License

MIT License - See LICENSE file for details
