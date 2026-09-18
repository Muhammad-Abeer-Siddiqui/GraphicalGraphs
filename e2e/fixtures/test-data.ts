/**
 * Test data and sample code files for E2E testing
 */

export const SAMPLE_CODE = {
  javascript: `// Fibonacci sequence
function fibonacci(n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

// Factorial
function factorial(n) {
  if (n === 0) return 1;
  return n * factorial(n - 1);
}

// Main execution
const result = fibonacci(10);
console.log('Fibonacci:', result);`,

  python: `# Fibonacci sequence
def fibonacci(n):
    if n <= 1:
        return n
    return fibonacci(n - 1) + fibonacci(n - 2)

# Factorial
def factorial(n):
    if n == 0:
        return 1
    return n * factorial(n - 1)

# Main execution
result = fibonacci(10)
print(f'Fibonacci: {result}')`,

  typescript: `// TypeScript example with types
interface Point {
  x: number;
  y: number;
}

function distance(p1: Point, p2: Point): number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function midpoint(p1: Point, p2: Point): Point {
  return {
    x: (p1.x + p2.x) / 2,
    y: (p1.y + p2.y) / 2,
  };
}

const p1: Point = { x: 0, y: 0 };
const p2: Point = { x: 3, y: 4 };
console.log('Distance:', distance(p1, p2));`,

  invalid: `this is not valid code {{{{
  function broken( {
    missing closing
  }
  // Missing brackets`,
};

export const EXPECTED_SYMBOLS = {
  javascript: ['fibonacci', 'factorial'],
  python: ['fibonacci', 'factorial'],
  typescript: ['distance', 'midpoint'],
};

export const SAMPLE_FILE_CONTENT = {
  name: 'sample.js',
  content: SAMPLE_CODE.javascript,
};

export const TEST_TIMEOUTS = {
  quick: 5000,
  medium: 10000,
  slow: 30000,
};
