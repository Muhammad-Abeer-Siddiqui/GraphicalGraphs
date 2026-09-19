#!/usr/bin/env node

/**
 * Test Report Generator
 * 
 * Generates a markdown report from Playwright test results
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RESULTS_FILE = path.join(__dirname, '..', 'test-results', 'results.json');
const TEMPLATE_FILE = path.join(__dirname, '..', 'e2e', 'REPORT_TEMPLATE.md');
const OUTPUT_FILE = path.join(__dirname, '..', 'TEST_REPORT.md');

function getPlaywrightVersion() {
  try {
    const pkgPath = path.join(__dirname, '..', 'node_modules', '@playwright', 'test', 'package.json');
    return JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).version;
  } catch {
    return 'unknown';
  }
}

function generateReport() {
  if (!fs.existsSync(RESULTS_FILE)) {
    console.log('No test results found. Run tests first with: npm run test:e2e');
    process.exit(1);
  }

  const results = JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf-8'));
  const template = fs.readFileSync(TEMPLATE_FILE, 'utf-8');

  const stats = {
    total: results.suites?.reduce((acc, suite) => acc + (suite.specs?.length || 0), 0) || 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    flaky: 0,
  };

  const passedTests = [];
  const failedTests = [];
  const skippedTests = [];

  if (results.suites) {
    results.suites.forEach(suite => {
      if (suite.specs) {
        suite.specs.forEach(spec => {
          if (spec.ok) {
            stats.passed++;
            passedTests.push(`- ✅ ${spec.title}`);
          } else if (spec.skipped) {
            stats.skipped++;
            skippedTests.push(`- ⏭️ ${spec.title}`);
          } else {
            stats.failed++;
            failedTests.push(`- ❌ ${spec.title}`);
          }
        });
      }
    });
  }

  const passRate = stats.total > 0 ? ((stats.passed / stats.total) * 100).toFixed(1) : 0;

  let report = template
    .replace('{{DATE}}', new Date().toISOString().split('T')[0])
    .replace('{{DURATION}}', results.stats?.duration ? `${(results.stats.duration / 1000).toFixed(1)}s` : 'N/A')
    .replace('{{STATUS}}', stats.failed === 0 ? 'PASSING' : 'FAILING')
    .replace('{{TOTAL}}', stats.total.toString())
    .replace('{{PASSED}}', stats.passed.toString())
    .replace('{{PASS_RATE}}', passRate.toString())
    .replace('{{FAILED}}', stats.failed.toString())
    .replace('{{SKIPPED}}', stats.skipped.toString())
    .replace('{{FLAKY}}', stats.flaky.toString())
    .replace('{{PASSED_TESTS}}', passedTests.join('\n') || 'None')
    .replace('{{FAILED_TESTS}}', failedTests.join('\n') || 'None')
    .replace('{{SKIPPED_TESTS}}', skippedTests.join('\n') || 'None')
    .replace('{{OS}}', process.platform)
    .replace('{{NODE_VERSION}}', process.version)
    .replace('{{PLAYWRIGHT_VERSION}}', getPlaywrightVersion())
    .replace('{{BROWSER}}', 'Chromium')
    .replace('{{RECOMMENDATIONS}}', generateRecommendations(stats));

  fs.writeFileSync(OUTPUT_FILE, report);

  console.log(`Report generated: ${OUTPUT_FILE}`);
  console.log(`\nSummary:`);
  console.log(`  Total: ${stats.total}`);
  console.log(`  Passed: ${stats.passed}`);
  console.log(`  Failed: ${stats.failed}`);
  console.log(`  Skipped: ${stats.skipped}`);
  console.log(`  Pass Rate: ${passRate}%`);
}

function generateRecommendations(stats) {
  const recommendations = [];

  if (stats.failed > 0) {
    recommendations.push('1. Investigate and fix failing tests');
    recommendations.push('2. Check for flaky tests and add retries');
    recommendations.push('3. Review test data and fixtures');
  }

  if (stats.total === 0) {
    recommendations.push('1. No tests found. Add test files to e2e/tests/');
    recommendations.push('2. Run `npm run test:e2e:install` to install browsers');
  }

  if (stats.passed === stats.total && stats.total > 0) {
    recommendations.push('1. All tests passing! Consider adding more edge cases');
    recommendations.push('2. Review test coverage for critical paths');
  }

  return recommendations.length > 0 ? recommendations.join('\n') : 'No recommendations at this time.';
}

generateReport();
