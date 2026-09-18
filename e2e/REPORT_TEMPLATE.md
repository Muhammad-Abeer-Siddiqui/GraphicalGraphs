# E2E Test Report

**Date:** {{DATE}}
**Duration:** {{DURATION}}
**Status:** {{STATUS}}

## Summary

- **Total Tests:** {{TOTAL}}
- **Passed:** {{PASSED}} ({{PASS_RATE}}%)
- **Failed:** {{FAILED}}
- **Skipped:** {{SKIPPED}}
- **Flaky:** {{FLAKY}}

## Test Results

### ✅ Passed Tests

{{PASSED_TESTS}}

### ❌ Failed Tests

{{FAILED_TESTS}}

### ⏭️ Skipped Tests

{{SKIPPED_TESTS}}

## Failed Test Details

### {{FAILED_TEST_NAME}}

**File:** `{{FAILED_TEST_FILE}}`
**Error:** {{FAILED_TEST_ERROR}}
**Screenshot:** {{FAILED_TEST_SCREENSHOT}}
**Video:** {{FAILED_TEST_VIDEO}}

**Recommended Fix:**
{{FAILED_TEST_FIX}}

## Artifacts

- **HTML Report:** `playwright-report/index.html`
- **Screenshots:** `test-results/screenshots/*.png`
- **Videos:** `test-results/videos/*.webm`
- **Traces:** `test-results/traces/*.zip`

## Environment

- **OS:** {{OS}}
- **Node.js:** {{NODE_VERSION}}
- **Playwright:** {{PLAYWRIGHT_VERSION}}
- **Browser:** {{BROWSER}}

## Recommendations

{{RECOMMENDATIONS}}
