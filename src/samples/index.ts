/**
 * Built-in sample projects used by the "TRY EXAMPLE" buttons and tests. Each is a
 * small, well-formed snippet that exercise a specific construct.
 */

export interface SampleProject {
  id: string;
  title: string;
  description: string;
  language: string;
  fileName: string;
  code: string;
}

const loopProcess = `function process(items) {
  let total = 0;

  for (let i = 0; i < items.length; i++) {
    if (items[i] > 10) {
      total += items[i];
    }
  }

  return total;
}

const result = process([3, 12, 7, 21, 5]);
console.log(result);`;

const recursion = `function factorial(n) {
  if (n <= 1) {
    return 1;
  }
  return n * factorial(n - 1);
}

const fact5 = factorial(5);
console.log(fact5);`;

const nestedLoops = `function findPairs(matrix, target) {
  for (let r = 0; r < matrix.length; r++) {
    if (matrix[r].length === 0) {
      continue;
    }
    for (let c = 0; c < matrix[r].length; c++) {
      while (matrix[r][c] > 0) {
        if (matrix[r][c] === target) {
          return [r, c];
        }
        matrix[r][c] -= 1;
      }
    }
  }
  return null;
}`;

const mergeSort = `function mergeSort(arr) {
  if (arr.length <= 1) {
    return arr;
  }
  const mid = Math.floor(arr.length / 2);
  const left = mergeSort(arr.slice(0, mid));
  const right = mergeSort(arr.slice(mid));
  return merge(left, right);
}

function merge(left, right) {
  const out = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] < right[j]) {
      out.push(left[i++]);
    } else {
      out.push(right[j++]);
    }
  }
  return out.concat(left.slice(i), right.slice(j));
}

const sorted = mergeSort([5, 2, 9, 1, 7]);
console.log(sorted);`;

const bfs = `function bfs(graph, start) {
  const visited = new Set();
  const queue = [start];
  const order = [];

  while (queue.length > 0) {
    const node = queue.shift();
    if (visited.has(node)) {
      continue;
    }
    visited.add(node);
    order.push(node);
    for (const neighbor of graph[node]) {
      if (!visited.has(neighbor)) {
        queue.push(neighbor);
      }
    }
  }
  return order;
}`;

const binarySearch = `function binarySearch(arr, target) {
  let low = 0;
  let high = arr.length - 1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (arr[mid] === target) {
      return mid;
    } else if (arr[mid] < target) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return -1;
}`;

const asyncJs = `async function fetchUser(id) {
  try {
    const res = await fetch('/api/users/' + id);
    if (!res.ok) {
      throw new Error('Not found');
    }
    const user = await res.json();
    return formatUser(user);
  } catch (err) {
    console.error('Failed', err);
    return null;
  } finally {
    console.log('done');
  }
}

function formatUser(u) {
  return { name: u.name, active: true };
}`;

const reactApp = `import React, { useState, useEffect } from 'react';

function Counter() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    document.title = \`Count: \${count}\`;
  }, [count]);

  function increment() {
    setCount(count + 1);
  }

  function decrement() {
    if (count > 0) {
      setCount(count - 1);
    }
  }

  return render(count, increment, decrement);
}

function render(count, inc, dec) {
  return { count, inc, dec };
}`;

const pythonClass = `class BankAccount:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = balance

    def deposit(self, amount):
        if amount <= 0:
            raise ValueError("Amount must be positive")
        self.balance += amount
        return self.balance

    def withdraw(self, amount):
        if amount > self.balance:
            return None
        self.balance -= amount
        return amount

    def statement(self):
        return f"{self.owner}: {self.balance}"

account = BankAccount("Ada", 100)
account.deposit(50)
print(account.statement())`;

const graphTraversal = `class Graph:
    def __init__(self):
        self.edges = {}

    def add(self, a, b):
        if a not in self.edges:
            self.edges[a] = []
        self.edges[a].append(b)

    def dfs(self, start):
        visited = set()
        stack = [start]
        path = []
        while stack:
            node = stack.pop()
            if node in visited:
                continue
            visited.add(node)
            path.append(node)
            for nxt in self.edges.get(node, []):
                if nxt not in visited:
                    stack.append(nxt)
        return path

g = Graph()
g.add(1, 2)
g.add(2, 3)
print(g.dfs(1))`;

const apiFlow = `import express from 'express';

function createServer() {
  const app = express();
  app.get('/data', handleRequest);
  app.listen(3000, onListen);
  return app;
}

function handleRequest(req, res) {
  const data = loadFromDb(req.query.id);
  if (data == null) {
    res.status(404).send('missing');
    return;
  }
  const view = transform(data);
  res.json(view);
}

function loadFromDb(id) {
  return queryDatabase(id);
}

function transform(row) {
  return { id: row.id, name: row.name.toUpperCase() };
}

createServer();`;

const complexDeps = `import { auth } from './auth.js';
import { db } from './db.js';
import { render } from './ui.js';

function main() {
  const user = auth.login();
  if (!user) {
    render.error('denied');
    return;
  }
  const data = db.query(user.id);
  const view = render.page(data);
  return view;
}

function cleanup() {
  db.close();
}

export { main, cleanup };`;

const quickSort = `function quickSort(arr) {
  if (arr.length <= 1) {
    return arr;
  }
  const pivot = arr[0];
  const less = [];
  const greater = [];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] < pivot) {
      less.push(arr[i]);
    } else {
      greater.push(arr[i]);
    }
  }
  return quickSort(less).concat([pivot], quickSort(greater));
}`;

export const SAMPLES: SampleProject[] = [
  { id: 'loop', title: 'Simple loop', description: 'A sum loop with a condition inside it.', language: 'javascript', fileName: 'process.js', code: loopProcess },
  { id: 'recursion', title: 'Recursion', description: 'Classic factorial recursion.', language: 'javascript', fileName: 'factorial.js', code: recursion },
  { id: 'nested', title: 'Nested loops', description: 'Loop inside loop inside a while — nesting test.', language: 'javascript', fileName: 'nested.js', code: nestedLoops },
  { id: 'mergesort', title: 'MergeSort', description: 'Recursive divide-and-conquer sort.', language: 'javascript', fileName: 'mergesort.js', code: mergeSort },
  { id: 'quicksort', title: 'QuickSort', description: 'Recursive partitioning sort.', language: 'javascript', fileName: 'quicksort.js', code: quickSort },
  { id: 'bfs', title: 'BFS', description: 'Breadth-first graph traversal.', language: 'javascript', fileName: 'bfs.js', code: bfs },
  { id: 'binarysearch', title: 'Binary search', description: 'Logarithmic search loop.', language: 'javascript', fileName: 'binarysearch.js', code: binarySearch },
  { id: 'async', title: 'Async JavaScript', description: 'await / try / catch / finally.', language: 'javascript', fileName: 'async.js', code: asyncJs },
  { id: 'react', title: 'React component', description: 'Hooks, state, and effects.', language: 'javascript', fileName: 'Counter.jsx', code: reactApp },
  { id: 'python-class', title: 'Python class', description: 'Methods, conditions, exceptions.', language: 'python', fileName: 'bank.py', code: pythonClass },
  { id: 'python-graph', title: 'Graph traversal (Py)', description: 'DFS over a graph in Python.', language: 'python', fileName: 'graph.py', code: graphTraversal },
  { id: 'api', title: 'API request flow', description: 'Server → handler → db → view.', language: 'javascript', fileName: 'server.js', code: apiFlow },
  { id: 'deps', title: 'Complex dependency', description: 'Multi-module call + import graph.', language: 'javascript', fileName: 'main.js', code: complexDeps },
];

export function getSample(id: string): SampleProject | undefined {
  return SAMPLES.find((s) => s.id === id);
}
