#!/usr/bin/env node

/**
 * Test Report Generator
 * 
 * Generates a markdown report from Playwright test results
 */

const fs = require('fs');
const path = require('path');

const RESULTS_FILE = path.join(__dirname, '..', 'test-results', 'results.json');
const TEMPLATE_FILE = path.join(__dirname, '..', 'e2e', 'REPORT_TEMPLATE.md');
const OUTPUT_FILE = path.join(__dirname, '..', 'TEST_REPORT.md');

function generateReport() {
  // Check if results file exists
  if (!fs.existsSync(RESULTS_FILE)) {
    console.log('No test results found. Run tests first with: npm run test:e2e');
    process.exit(1);
  }

  // Read results
  const results = JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf-8'));

  // Read template
  const template = fs.readFileSync(TEMPLATE_FILE, 'utf-8');

  // Calculate statistics
  const stats = {
    total: results.suites?.reduce((acc, suite) => acc + (suite.specs?.length || 0), 0) || 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    flaky: 0,
  };

  // Count results
  if (results.suites) {
    results.suites.forEach(suite => {
      if (suite.specs) {
        suite.specs.forEach(spec => {
          if (spec.ok) {
            stats.passed++;
          } else if (spec.skipped) {
            stats.skipped++;
          } else {
            stats.failed++;
          }
        });
      }
    });
  }

  const passRate = stats.total > 0 ? ((stats.passed / stats.total) * 100).toFixed(1) : 0;

  // Build passed tests list
  const passedTests = [];
  if (results.suites) {
    results.suites.forEach(suite => {
      if (suite.specs) {
        suite.specs.forEach(spec => {
          if (spec.ok) {
            passedTests.push(`- ✅ ${spec.title}`);
          }
        });
      }
    });
  }

  // Build failed tests list
  const failedTests = [];
  if (results.suites) {
    results.suites.forEach(suite => {
      if (suite.specs) {
        suite.specs.forEach(spec => {
          if (!spec.ok && !spec.skipped) {
            failedTests.push(`- ❌ ${spec.title}`);
          }
        });
      }
    });
  }

  // Build skipped tests list
  const skippedTests = [];
  if (results.suites) {
    results.suites.forEach(suite => {
      if (suite.specs) {
        suite.specs.forEach(spec => {
          if (spec.skipped) {
            skippedTests.push(`- ⏭️ ${spec.title}`);
          }
        });
      }
    });
  }

  // Replace template variables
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
    .replace('{{PLAYWRIGHT_VERSION}}', '1.48.0')
    .replace('{{BROWSER}}', 'Chromium')
    .replace('{{RECOMMENDATIONS}}', generateRecommendations(stats));

  // Write report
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

// Run if called directly
if (require.main === module) {
  generateReport();
}

module.exports = { generateReport };
