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

// ──────────────────────────────────────────────
// JavaScript examples
// ──────────────────────────────────────────────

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

// ──────────────────────────────────────────────
// TypeScript examples
// ──────────────────────────────────────────────

const tsInterfaces = `interface User {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'user' | 'guest';
}

function greet(user: User): string {
  return \`Hello, \${user.name} (\${user.role})\`;
}

function isAdmin(user: User): boolean {
  return user.role === 'admin';
}

const alice: User = { id: 1, name: 'Alice', email: 'alice@example.com', role: 'admin' };
console.log(greet(alice));
console.log(isAdmin(alice));`;

const tsGenerics = `function first<T>(arr: T[]): T | undefined {
  return arr[0];
}

function zip<A, B>(a: A[], b: B[]): [A, B][] {
  const len = Math.min(a.length, b.length);
  const result: [A, B][] = [];
  for (let i = 0; i < len; i++) {
    result.push([a[i], b[i]]);
  }
  return result;
}

const nums = [1, 2, 3];
const strs = ['a', 'b', 'c'];
console.log(first(nums));
console.log(zip(nums, strs));`;

const tsAsync = `async function fetchData<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(\`HTTP \${res.status}\`);
  }
  return res.json() as Promise<T>;
}

interface Post {
  id: number;
  title: string;
  body: string;
}

async function loadPosts(): Promise<Post[]> {
  try {
    const posts = await fetchData<Post[]>('/api/posts');
    return posts.filter((p) => p.title.length > 0);
  } catch (err) {
    console.error('Failed to load posts', err);
    return [];
  }
}`;

const tsEnum = `enum Direction {
  Up = 'UP',
  Down = 'DOWN',
  Left = 'LEFT',
  Right = 'RIGHT',
}

function move(dir: Direction, x: number, y: number): [number, number] {
  switch (dir) {
    case Direction.Up:    return [x, y + 1];
    case Direction.Down:  return [x, y - 1];
    case Direction.Left:  return [x - 1, y];
    case Direction.Right: return [x + 1, y];
  }
}

const steps = [Direction.Up, Direction.Right, Direction.Up];
let pos: [number, number] = [0, 0];
for (const step of steps) {
  pos = move(step, pos[0], pos[1]);
}
console.log(pos);`;

const tsClasses = `abstract class Shape {
  abstract area(): number;
  abstract perimeter(): number;

  describe(): string {
    return \`Area: \${this.area().toFixed(2)}, Perimeter: \${this.perimeter().toFixed(2)}\`;
  }
}

class Circle extends Shape {
  constructor(private radius: number) {
    super();
  }

  area(): number {
    return Math.PI * this.radius ** 2;
  }

  perimeter(): number {
    return 2 * Math.PI * this.radius;
  }
}

class Rectangle extends Shape {
  constructor(private width: number, private height: number) {
    super();
  }

  area(): number {
    return this.width * this.height;
  }

  perimeter(): number {
    return 2 * (this.width + this.height);
  }
}

const shapes: Shape[] = [new Circle(5), new Rectangle(4, 6)];
for (const s of shapes) {
  console.log(s.describe());
}`;

const tsMap = `function groupBy<T>(items: T[], keyFn: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyFn(item);
    const group = map.get(key) ?? [];
    group.push(item);
    map.set(key, group);
  }
  return map;
}

interface Student {
  name: string;
  grade: string;
}

const students: Student[] = [
  { name: 'Alice', grade: 'A' },
  { name: 'Bob', grade: 'B' },
  { name: 'Carol', grade: 'A' },
  { name: 'Dave', grade: 'B' },
];

const grouped = groupBy(students, (s) => s.grade);
console.log(grouped);`;

// ──────────────────────────────────────────────
// Python examples
// ──────────────────────────────────────────────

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

const pyRecursion = `def fibonacci(n):
    if n <= 1:
        return n
    return fibonacci(n - 1) + fibonacci(n - 2)

def flatten(lst):
    result = []
    for item in lst:
        if isinstance(item, list):
            result.extend(flatten(item))
        else:
            result.append(item)
    return result

print([fibonacci(i) for i in range(10)])
print(flatten([1, [2, 3], [4, [5, 6]]]))`;

const pyDecorators = `def log_calls(func):
    def wrapper(*args, **kwargs):
        print(f"Calling {func.__name__}({args}, {kwargs})")
        result = func(*args, **kwargs)
        print(f"  -> {result}")
        return result
    return wrapper

@log_calls
def add(a, b):
    return a + b

@log_calls
def greet(name, greeting="Hello"):
    return f"{greeting}, {name}!"

add(3, 4)
greet("Alice", greeting="Hi")`;

const pyListComp = `def sieve_of_eratosthenes(limit):
    primes = []
    is_prime = [True] * (limit + 1)
    is_prime[0] = is_prime[1] = False
    for i in range(2, limit + 1):
        if is_prime[i]:
            primes.append(i)
            for j in range(i * i, limit + 1, i):
                is_prime[j] = False
    return primes

def transpose(matrix):
    return [list(row) for row in zip(*matrix)]

primes = sieve_of_eratosthenes(30)
print(primes)

matrix = [[1, 2, 3], [4, 5, 6]]
print(transpose(matrix))`;

const pyException = `class ValidationError(Exception):
    def __init__(self, field, message):
        self.field = field
        self.message = message
        super().__init__(f"{field}: {message}")

def validate_age(age):
    if not isinstance(age, int):
        raise ValidationError("age", "must be an integer")
    if age < 0 or age > 150:
        raise ValidationError("age", "must be between 0 and 150")
    return True

try:
    validate_age(25)
    print("Valid age")
except ValidationError as e:
    print(f"Error: {e}")

try:
    validate_age(-5)
except ValidationError as e:
    print(f"Error: {e}")`;

// ──────────────────────────────────────────────
// C examples
// ──────────────────────────────────────────────

const cSample = `#include <stdio.h>
#include <stdlib.h>

int square(int x) {
  return x * x;
}

int sum_array(int *arr, int n) {
  int total = 0;
  for (int i = 0; i < n; i++) {
    total += arr[i];
  }
  return total;
}

int main() {
  int vals[3] = {2, 3, 4};
  int *p = vals;
  int s = sum_array(p, 3);
  printf("%d\\n", square(s));
  return 0;
}`;

const cRecursion = `#include <stdio.h>

int factorial(int n) {
  if (n <= 1) return 1;
  return n * factorial(n - 1);
}

int fibonacci(int n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

void print_array(int arr[], int size) {
  for (int i = 0; i < size; i++) {
    printf("%d ", arr[i]);
  }
  printf("\\n");
}

int main() {
  printf("5! = %d\\n", factorial(5));
  printf("fib(8) = %d\\n", fibonacci(8));
  return 0;
}`;

const cStructs = `#include <stdio.h>
#include <string.h>

typedef struct {
  char name[50];
  int age;
  float gpa;
} Student;

void print_student(Student *s) {
  printf("%s (age %d) GPA: %.1f\\n", s->name, s->age, s->gpa);
}

Student create_student(const char *name, int age, float gpa) {
  Student s;
  strncpy(s.name, name, sizeof(s.name) - 1);
  s.age = age;
  s.gpa = gpa;
  return s;
}

int main() {
  Student students[3];
  students[0] = create_student("Alice", 20, 3.8);
  students[1] = create_student("Bob", 22, 3.5);
  students[2] = create_student("Carol", 21, 3.9);

  for (int i = 0; i < 3; i++) {
    print_student(&students[i]);
  }
  return 0;
}`;

const cLinkedlist = `#include <stdio.h>
#include <stdlib.h>

typedef struct Node {
  int data;
  struct Node *next;
} Node;

Node *create_node(int data) {
  Node *node = malloc(sizeof(Node));
  node->data = data;
  node->next = NULL;
  return node;
}

void push_front(Node **head, int data) {
  Node *node = create_node(data);
  node->next = *head;
  *head = node;
}

void print_list(Node *head) {
  Node *cur = head;
  while (cur != NULL) {
    printf("%d -> ", cur->data);
    cur = cur->next;
  }
  printf("NULL\\n");
}

void free_list(Node *head) {
  while (head != NULL) {
    Node *tmp = head;
    head = head->next;
    free(tmp);
  }
}

int main() {
  Node *list = NULL;
  push_front(&list, 3);
  push_front(&list, 2);
  push_front(&list, 1);
  print_list(list);
  free_list(list);
  return 0;
}`;

const cMacros = `#include <stdio.h>
#include <math.h>

#define MAX(a, b) ((a) > (b) ? (a) : (b))
#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define CLAMP(x, lo, hi) MAX(lo, MIN(x, hi))

#define PI 3.14159265

double circle_area(double r) {
  return PI * r * r;
}

double circle_circumference(double r) {
  return 2.0 * PI * r;
}

int main() {
  double r = 5.0;
  printf("radius: %.1f\\n", r);
  printf("area: %.2f\\n", circle_area(r));
  printf("circumference: %.2f\\n", circle_circumference(r));
  printf("clamp(15, 0, 10) = %d\\n", CLAMP(15, 0, 10));
  return 0;
}`;

const cFileio = `#include <stdio.h>
#include <string.h>

typedef struct {
  char name[50];
  int score;
} Record;

int write_records(const char *filename, Record recs[], int count) {
  FILE *f = fopen(filename, "w");
  if (!f) return -1;
  for (int i = 0; i < count; i++) {
    fprintf(f, "%s,%d\\n", recs[i].name, recs[i].score);
  }
  fclose(f);
  return 0;
}

int read_records(const char *filename, Record recs[], int max) {
  FILE *f = fopen(filename, "r");
  if (!f) return -1;
  int count = 0;
  while (count < max && fscanf(f, "%49[^,],%d\\n", recs[count].name, &recs[count].score) == 2) {
    count++;
  }
  fclose(f);
  return count;
}

int main() {
  Record data[] = { {"Alice", 95}, {"Bob", 87}, {"Carol", 92} };
  write_records("scores.txt", data, 3);

  Record loaded[3];
  int n = read_records("scores.txt", loaded, 3);
  for (int i = 0; i < n; i++) {
    printf("%s: %d\\n", loaded[i].name, loaded[i].score);
  }
  return 0;
}`;

// ──────────────────────────────────────────────
// C++ examples
// ──────────────────────────────────────────────

const cppSample = `#include <iostream>
#include <vector>

using namespace std;

class Animal {
public:
  virtual void speak() { cout << "..."; }
};

class Dog : public Animal {
public:
  void speak() override { cout << "Woof"; }
};

void pet(Dog& d) {
  d.speak();
}

int main() {
  Dog d;
  pet(d);
  return 0;
}`;

const cppTemplates = `#include <iostream>
#include <vector>
#include <algorithm>

using namespace std;

template <typename T>
T find_max(const vector<T>& vec) {
  T mx = vec[0];
  for (const auto& v : vec) {
    if (v > mx) mx = v;
  }
  return mx;
}

template <typename T>
void print_vec(const vector<T>& vec) {
  for (const auto& v : vec) {
    cout << v << " ";
  }
  cout << "\\n";
}

int main() {
  vector<int> nums = {3, 1, 4, 1, 5, 9};
  vector<string> words = {"banana", "apple", "cherry"};

  print_vec(nums);
  cout << "max: " << find_max(nums) << "\\n";

  print_vec(words);
  cout << "max: " << find_max(words) << "\\n";
  return 0;
}`;

const cppStl = `#include <iostream>
#include <map>
#include <set>
#include <vector>
#include <algorithm>

using namespace std;

map<string, int> count_words(const vector<string>& words) {
  map<string, int> freq;
  for (const auto& w : words) {
    freq[w]++;
  }
  return freq;
}

set<int> intersection(const set<int>& a, const set<int>& b) {
  set<int> result;
  set_intersection(a.begin(), a.end(), b.begin(), b.end(),
    inserter(result, result.begin()));
  return result;
}

int main() {
  vector<string> words = {"hello", "world", "hello", "cpp"};
  auto freq = count_words(words);
  for (const auto& [word, count] : freq) {
    cout << word << ": " << count << "\\n";
  }

  set<int> s1 = {1, 2, 3, 4};
  set<int> s2 = {3, 4, 5, 6};
  auto common = intersection(s1, s2);
  for (int x : common) cout << x << " ";
  cout << "\\n";
  return 0;
}`;

const cppSmartptr = `#include <iostream>
#include <memory>
#include <vector>

using namespace std;

class Resource {
  string name_;
public:
  Resource(const string& name) : name_(name) {
    cout << "Acquired " << name_ << "\\n";
  }
  ~Resource() {
    cout << "Released " << name_ << "\\n";
  }
  void use() { cout << "Using " << name_ << "\\n"; }
};

void process(shared_ptr<Resource> res) {
  res->use();
  cout << "ref count: " << res.use_count() << "\\n";
}

int main() {
  auto res = make_shared<Resource>("database");
  process(res);

  vector<shared_ptr<Resource>> pool;
  pool.push_back(res);
  pool.push_back(res);
  cout << "pool size ref count: " << res.use_count() << "\\n";

  pool.clear();
  cout << "after clear ref count: " << res.use_count() << "\\n";
  return 0;
}`;

const cppLambda = `#include <iostream>
#include <vector>
#include <algorithm>
#include <numeric>

using namespace std;

int main() {
  vector<int> nums = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10};

  auto is_even = [](int n) { return n % 2 == 0; };
  int count = count_if(nums.begin(), nums.end(), is_even);
  cout << "even count: " << count << "\\n";

  vector<int> squared;
  squared.reserve(nums.size());
  transform(nums.begin(), nums.end(), back_inserter(squared),
    [](int n) { return n * n; });

  int sum = accumulate(squared.begin(), squared.end(), 0);
  cout << "sum of squares: " << sum << "\\n";

  sort(nums.begin(), nums.end(), [](int a, int b) { return a > b; });
  for (int n : nums) cout << n << " ";
  cout << "\\n";
  return 0;
}`;

const cppRaii = `#include <iostream>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

using namespace std;

class Logger {
  ofstream file_;
  int indent_;
public:
  Logger(const string& path) : file_(path), indent_(0) {}
  ~Logger() { file_.close(); }

  void scope_open(const string& name) {
    for (int i = 0; i < indent_; i++) file_ << "  ";
    file_ << name << " {\\n";
    indent_++;
  }

  void scope_close() {
    indent_--;
    for (int i = 0; i < indent_; i++) file_ << "  ";
    file_ << "}\\n";
  }

  void log(const string& msg) {
    for (int i = 0; i < indent_; i++) file_ << "  ";
    file_ << msg << "\\n";
  }
};

int main() {
  {
    Logger log("output.log");
    log.scope_open("main");
    log.log("starting process");
    log.scope_open("loop");
    log.log("iteration 1");
    log.log("iteration 2");
    log.scope_close();
    log.log("done");
    log.scope_close();
  }
  cout << "log written\\n";
  return 0;
}`;

// ──────────────────────────────────────────────
// Java examples
// ──────────────────────────────────────────────

const javaSample = `import java.util.List;

interface Shape {
  double area();
}

class Circle implements Shape {
  private double r;
  public Circle(double r) { this.r = r; }
  public double area() { return Math.PI * r * r; }
}

public class Main {
  public static double totalArea(List<Shape> shapes) {
    double sum = 0;
    for (Shape s : shapes) {
      sum += s.area();
    }
    return sum;
  }

  public static void main(String[] args) {
    System.out.println(totalArea(List.of(new Circle(2))));
  }
}`;

const javaGenerics = `import java.util.ArrayList;
import java.util.List;

class Pair<A, B> {
  private final A first;
  private final B second;

  public Pair(A first, B second) {
    this.first = first;
    this.second = second;
  }

  public A getFirst() { return first; }
  public B getSecond() { return second; }

  @Override
  public String toString() {
    return "(" + first + ", " + second + ")";
  }
}

public class Main {
  public static <T extends Comparable<T>> T findMin(List<T> items) {
    T min = items.get(0);
    for (T item : items) {
      if (item.compareTo(min) < 0) min = item;
    }
    return min;
  }

  public static void main(String[] args) {
    List<Pair<String, Integer>> pairs = new ArrayList<>();
    pairs.add(new Pair<>("alice", 90));
    pairs.add(new Pair<>("bob", 85));
    System.out.println(pairs);

    List<Integer> nums = List.of(5, 3, 8, 1, 9);
    System.out.println("min: " + findMin(nums));
  }
}`;

const javaStreams = `import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

record Person(String name, int age, String city) {}

public class Main {
  public static void main(String[] args) {
    List<Person> people = List.of(
      new Person("Alice", 30, "NYC"),
      new Person("Bob", 25, "LA"),
      new Person("Carol", 35, "NYC"),
      new Person("Dave", 28, "LA"),
      new Person("Eve", 32, "Chicago")
    );

    List<String> names = people.stream()
      .filter(p -> p.age() > 28)
      .map(Person::name)
      .sorted()
      .collect(Collectors.toList());
    System.out.println("over 28: " + names);

    Map<String, Long> byCity = people.stream()
      .collect(Collectors.groupingBy(Person::city, Collectors.counting()));
    System.out.println("by city: " + byCity);
  }
}`;

const javaInheritance = `abstract class Vehicle {
  protected String make;
  protected int year;

  public Vehicle(String make, int year) {
    this.make = make;
    this.year = year;
  }

  public abstract double fuelEfficiency();

  public String describe() {
    return year + " " + make + " (" + String.format("%.1f", fuelEfficiency()) + " mpg)";
  }
}

class Car extends Vehicle {
  private boolean electric;

  public Car(String make, int year, boolean electric) {
    super(make, year);
    this.electric = electric;
  }

  public double fuelEfficiency() {
    return electric ? 120.0 : 32.5;
  }
}

class Truck extends Vehicle {
  private double payload;

  public Truck(String make, int year, double payload) {
    super(make, year);
    this.payload = payload;
  }

  public double fuelEfficiency() {
    return 18.0;
  }
}

public class Main {
  public static void main(String[] args) {
    Vehicle[] fleet = {
      new Car("Tesla", 2024, true),
      new Car("Toyota", 2023, false),
      new Truck("Ford", 2022, 2000)
    };
    for (Vehicle v : fleet) {
      System.out.println(v.describe());
    }
  }
}`;

const javaException = `import java.util.HashMap;
import java.util.Map;

class Cache<K, V> {
  private final Map<K, V> store = new HashMap<>();
  private final int maxSize;

  public Cache(int maxSize) {
    this.maxSize = maxSize;
  }

  public void put(K key, V value) {
    if (store.size() >= maxSize) {
      throw new IllegalStateException("Cache is full");
    }
    store.put(key, value);
  }

  public V get(K key) {
    V val = store.get(key);
    if (val == null) {
      throw new RuntimeException("Key not found: " + key);
    }
    return val;
  }

  public V getOrDefault(K key, V defaultVal) {
    return store.getOrDefault(key, defaultVal);
  }
}

public class Main {
  public static void main(String[] args) {
    Cache<String, Integer> cache = new Cache<>(3);
    cache.put("alice", 90);
    cache.put("bob", 85);

    try {
      System.out.println("alice: " + cache.get("alice"));
      System.out.println("carol: " + cache.get("carol"));
    } catch (RuntimeException e) {
      System.out.println("Error: " + e.getMessage());
    }

    System.out.println("carol (default): " + cache.getOrDefault("carol", 0));
  }
}`;

const javaCollections = `import java.util.*;

public class Main {
  public static void main(String[] args) {
    List<String> names = new ArrayList<>(List.of("Charlie", "Alice", "Bob"));
    Collections.sort(names);
    System.out.println("sorted: " + names);

    Set<Integer> set1 = new HashSet<>(List.of(1, 2, 3, 4));
    Set<Integer> set2 = new HashSet<>(List.of(3, 4, 5, 6));
    Set<Integer> intersection = new HashSet<>(set1);
    intersection.retainAll(set2);
    System.out.println("intersection: " + intersection);

    Map<String, Integer> scores = new LinkedHashMap<>();
    scores.put("Alice", 95);
    scores.put("Bob", 87);
    scores.put("Carol", 92);
    scores.forEach((name, score) ->
      System.out.println(name + " -> " + score));
  }
}`;

// ──────────────────────────────────────────────
// Go examples
// ──────────────────────────────────────────────

const goSample = `package main

import (
  "fmt"
  "time"
)

type Counter struct {
  n int
}

func (c *Counter) inc() {
  c.n++
}

func worker(id int, done chan bool) {
  fmt.Printf("worker %d\\n", id)
  done <- true
}

func main() {
  c := &Counter{}
  c.inc()
  done := make(chan bool)
  go worker(1, done)
  <-done
  time.Sleep(10 * time.Millisecond)
}`;

const goInterfaces = `package main

import (
  "fmt"
  "math"
)

type Shape interface {
  Area() float64
  Perimeter() float64
}

type Circle struct {
  Radius float64
}

func (c Circle) Area() float64 {
  return math.Pi * c.Radius * c.Radius
}

func (c Circle) Perimeter() float64 {
  return 2 * math.Pi * c.Radius
}

type Rect struct {
  Width, Height float64
}

func (r Rect) Area() float64 {
  return r.Width * r.Height
}

func (r Rect) Perimeter() float64 {
  return 2 * (r.Width + r.Height)
}

func PrintInfo(s Shape) {
  fmt.Printf("Area=%.2f Perimeter=%.2f\\n", s.Area(), s.Perimeter())
}

func main() {
  shapes := []Shape{Circle{Radius: 5}, Rect{Width: 4, Height: 6}}
  for _, s := range shapes {
    PrintInfo(s)
  }
}`;

const goGoroutines = `package main

import (
  "fmt"
  "sync"
)

func worker(id int, jobs <-chan int, results chan<- int, wg *sync.WaitGroup) {
  defer wg.Done()
  for job := range jobs {
    results <- job * job
  }
}

func main() {
  jobs := make(chan int, 5)
  results := make(chan int, 5)

  var wg sync.WaitGroup
  for i := 0; i < 3; i++ {
    wg.Add(1)
    go worker(i, jobs, results, &wg)
  }

  for _, j := range []int{2, 3, 4, 5, 6} {
    jobs <- j
  }
  close(jobs)

  go func() {
    wg.Wait()
    close(results)
  }()

  for r := range results {
    fmt.Println(r)
  }
}`;

const goError = `package main

import (
  "errors"
  "fmt"
  "strconv"
)

func divide(a, b float64) (float64, error) {
  if b == 0 {
    return 0, errors.New("division by zero")
  }
  return a / b, nil
}

func parseAndDouble(s string) (int, error) {
  n, err := strconv.Atoi(s)
  if err != nil {
    return 0, fmt.Errorf("parse failed: %w", err)
  }
  return n * 2, nil
}

func main() {
  result, err := divide(10, 3)
  if err != nil {
    fmt.Println("Error:", err)
  } else {
    fmt.Printf("10/3 = %.2f\\n", result)
  }

  _, err = divide(1, 0)
  if err != nil {
    fmt.Println("Error:", err)
  }

  val, err := parseAndDouble("21")
  if err != nil {
    fmt.Println("Error:", err)
  } else {
    fmt.Println("double:", val)
  }
}`;

const goSlice = `package main

import (
  "fmt"
  "sort"
)

func filter(nums []int, predicate func(int) bool) []int {
  var result []int
  for _, n := range nums {
    if predicate(n) {
      result = append(result, n)
    }
  }
  return result
}

func mapInts(nums []int, fn func(int) int) []int {
  result := make([]int, len(nums))
  for i, n := range nums {
    result[i] = fn(n)
  }
  return result
}

func groupByFirstDigit(nums []int) map[string][]int {
  groups := make(map[string][]int)
  for _, n := range nums {
    key := fmt.Sprintf("%d", n/10)
    groups[key] = append(groups[key], n)
  }
  return groups
}

func main() {
  nums := []int{12, 5, 8, 23, 15, 7, 31, 42, 19}

  evens := filter(nums, func(n int) bool { return n%2 == 0 })
  fmt.Println("evens:", evens)

  doubled := mapInts(nums, func(n int) int { return n * 2 })
  fmt.Println("doubled:", doubled)

  sorted := make([]int, len(nums))
  copy(sorted, nums)
  sort.Ints(sorted)
  fmt.Println("sorted:", sorted)
}`;

const goChannels = `package main

import (
  "fmt"
  "time"
)

func producer(ch chan<- int, count int) {
  for i := 0; i < count; i++ {
    ch <- i * i
    time.Sleep(5 * time.Millisecond)
  }
  close(ch)
}

func consumer(ch <-chan int, done chan<- bool) {
  for val := range ch {
    fmt.Println("received:", val)
  }
  done <- true
}

func main() {
  ch := make(chan int, 3)
  done := make(chan bool)

  go producer(ch, 5)
  go consumer(ch, done)

  <-done
  fmt.Println("all done")
}`;

// ──────────────────────────────────────────────
// Rust examples
// ──────────────────────────────────────────────

const rustSample = `struct Point {
    x: i32,
    y: i32,
}

impl Point {
    fn norm(&self) -> i32 {
        self.x + self.y
    }
}

fn describe(p: &Point) -> String {
    let b = &p.x;
    match *b {
        n if n > 0 => format!("pos {}", n),
        _ => "non-pos".to_string(),
    }
}

fn main() {
    let p = Point { x: 3, y: 4 };
    let s = describe(&p);
    println!("{} {}", p.norm(), s);
}`;

const rustEnums = `#[derive(Debug)]
enum Shape {
    Circle(f64),
    Rectangle { width: f64, height: f64 },
    Triangle(f64, f64),
}

impl Shape {
    fn area(&self) -> f64 {
        match self {
            Shape::Circle(r) => std::f64::consts::PI * r * r,
            Shape::Rectangle { width, height } => width * height,
            Shape::Triangle(a, b) => 0.5 * a * b,
        }
    }

    fn describe(&self) -> String {
        match self {
            Shape::Circle(r) => format!("Circle(r={})", r),
            Shape::Rectangle { width, height } => format!("Rect({}x{})", width, height),
            Shape::Triangle(a, b) => format!("Triangle({},{})", a, b),
        }
    }
}

fn main() {
    let shapes = vec![
        Shape::Circle(5.0),
        Shape::Rectangle { width: 4.0, height: 6.0 },
        Shape::Triangle(3.0, 8.0),
    ];
    for s in &shapes {
        println!("{}: area={:.2}", s.describe(), s.area());
    }
}`;

const rustOwnership = `fn longest<'a>(x: &'a str, y: &'a str) -> &'a str {
    if x.len() > y.len() { x } else { y }
}

struct Buffer {
    data: Vec<u8>,
    pos: usize,
}

impl Buffer {
    fn new(capacity: usize) -> Self {
        Buffer { data: vec![0; capacity], pos: 0 }
    }

    fn write(&mut self, bytes: &[u8]) {
        let end = (self.pos + bytes.len()).min(self.data.len());
        self.data[self.pos..end].copy_from_slice(&bytes[..end - self.pos]);
        self.pos = end;
    }

    fn read(&self) -> &[u8] {
        &self.data[..self.pos]
    }

    fn reset(&mut self) {
        self.pos = 0;
    }
}

fn main() {
    let s1 = String::from("hello");
    let result;
    {
        let s2 = String::from("world");
        result = longest(s1.as_str(), s2.as_str()).to_string();
    }
    println!("{}", result);

    let mut buf = Buffer::new(32);
    buf.write(b"hello");
    buf.write(b" world");
    println!("{}", String::from_utf8_lossy(buf.read()));
}`;

const rustTraits = `use std::fmt;

trait Summary {
    fn summarize(&self) -> String;

    fn preview(&self) -> String {
        format!("{}...", &self.summarize()[..20.min(self.summarize().len())])
    }
}

struct Article {
    title: String,
    author: String,
    content: String,
}

impl Summary for Article {
    fn summarize(&self) -> String {
        format!("{}, by {} - {}", self.title, self.author, &self.content[..50.min(self.content.len())])
    }
}

struct Tweet {
    username: String,
    text: String,
}

impl Summary for Tweet {
    fn summarize(&self) -> String {
        format!("@{}: {}", self.username, self.text)
    }
}

fn notify(item: &impl Summary) {
    println!("Breaking: {}", item.summarize());
}

fn main() {
    let article = Article {
        title: String::from("Rust is Great"),
        author: String::from("Alice"),
        content: String::from("Rust provides memory safety without garbage collection..."),
    };
    let tweet = Tweet {
        username: String::from("rustlang"),
        text: String::from("Rust 1.75 is out!"),
    };
    notify(&article);
    notify(&tweet);
}`;

const rustIter = `fn main() {
    let nums = vec![1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    let evens: Vec<&i32> = nums.iter().filter(|&&n| n % 2 == 0).collect();
    println!("evens: {:?}", evens);

    let squares: Vec<i32> = nums.iter().map(|&n| n * n).collect();
    println!("squares: {:?}", squares);

    let sum: i32 = nums.iter().sum();
    println!("sum: {}", sum);

    let product: i32 = nums.iter().fold(1, |acc, &n| acc * n);
    println!("product: {}", product);

    let grouped: std::collections::HashMap<&str, Vec<&i32>> = nums
        .iter()
        .group_by(|&&n| if n % 2 == 0 { "even" } else { "odd" })
        .into_iter()
        .map(|(k, g)| (k, g.collect()))
        .collect();
    println!("grouped: {:?}", grouped);
}`;

const rustPattern = `fn classify(n: i32) -> String {
    match n {
        0 => "zero".to_string(),
        1..=9 => format!("small ({})", n),
        10..=99 => format!("medium ({})", n),
        100..=999 => format!("large ({})", n),
        _ => format!("huge ({})", n),
    }
}

fn process(val: Option<i32>) -> String {
    match val {
        Some(n) if n > 0 => format!("positive: {}", n),
        Some(0) => "zero".to_string(),
        Some(n) => format!("negative: {}", n),
        None => "nothing".to_string(),
    }
}

fn main() {
    for n in [0, 5, 42, 150, 1234] {
        println!("{}: {}", n, classify(n));
    }

    for val in [Some(10), Some(0), Some(-5), None] {
        println!("{:?}: {}", val, process(val));
    }
}`;

// ──────────────────────────────────────────────
// C# examples
// ──────────────────────────────────────────────

const csharpSample = `using System;
using System.Threading.Tasks;

interface IShape {
  double Area();
}

class Square : IShape {
  private double side;
  public Square(double side) { this.side = side; }
  public double Area() => side * side;
}

class Program {
  static async Task<double> ComputeAsync(IShape s) {
    await Task.Delay(10);
    return s.Area();
  }

  static async Task Main() {
    var sq = new Square(3);
    Console.WriteLine(await ComputeAsync(sq));
  }
}`;

const csharpGenerics = `using System;
using System.Collections.Generic;

class Stack<T> {
  private readonly List<T> items = new();

  public void Push(T item) => items.Add(item);
  public T Pop() {
    var item = items[^1];
    items.RemoveAt(items.Count - 1);
    return item;
  }
  public T Peek() => items[^1];
  public int Count => items.Count;
}

class Program {
  static T Max<T>(T a, T b) where T : IComparable<T> {
    return a.CompareTo(b) > 0 ? a : b;
  }

  static void Main() {
    var stack = new Stack<int>();
    stack.Push(10);
    stack.Push(20);
    stack.Push(30);
    Console.WriteLine($"peek: {stack.Peek()}");
    Console.WriteLine($"pop: {stack.Pop()}");

    Console.WriteLine($"max: {Max(5, 8)}");
    Console.WriteLine($"max: {Max("apple", "banana")}");
  }
}`;

const csharpLinq = `using System;
using System.Linq;
using System.Collections.Generic;

record Student(string Name, int Age, double GPA);

class Program {
  static void Main() {
    var students = new List<Student> {
      new("Alice", 22, 3.8),
      new("Bob", 20, 3.5),
      new("Carol", 23, 3.9),
      new("Dave", 21, 3.2),
      new("Eve", 22, 3.7),
    };

    var honors = students
      .Where(s => s.GPA >= 3.7)
      .OrderByDescending(s => s.GPA)
      .Select(s => $"{s.Name} ({s.GPA})");

    Console.WriteLine("Honors: " + string.Join(", ", honors));

    var avg = students.Average(s => s.GPA);
    Console.WriteLine($"Average GPA: {avg:F2}");

    var grouped = students.GroupBy(s => s.Age);
    foreach (var g in grouped) {
      Console.WriteLine($"Age {g.Key}: {string.Join(", ", g.Select(s => s.Name))}");
    }
  }
}`;

const csharpAsync = `using System;
using System.Collections.Generic;
using System.Threading.Tasks;

class DataFetcher {
  private readonly string name;
  private readonly int delayMs;

  public DataFetcher(string name, int delayMs) {
    this.name = name;
    this.delayMs = delayMs;
  }

  public async Task<string> FetchAsync() {
    await Task.Delay(delayMs);
    return $"{name} data";
  }
}

class Program {
  static async Task<List<string>> FetchAll(List<DataFetcher> fetchers) {
    var tasks = fetchers.Select(f => f.FetchAsync()).ToList();
    var results = await Task.WhenAll(tasks);
    return results.ToList();
  }

  static async Task Main() {
    var fetchers = new List<DataFetcher> {
      new("users", 100),
      new("posts", 200),
      new("comments", 150),
    };

    Console.WriteLine("Fetching...");
    var results = await FetchAll(fetchers);
    foreach (var r in results) {
      Console.WriteLine($"  got: {r}");
    }
  }
}`;

const csharpEvents = `using System;
using System.Collections.Generic;

class EventEmitter {
  private readonly Dictionary<string, List<Action<object>>> listeners = new();

  public void On(string event_name, Action<object> callback) {
    if (!listeners.ContainsKey(event_name))
      listeners[event_name] = new List<Action<object>>();
    listeners[event_name].Add(callback);
  }

  public void Emit(string event_name, object data) {
    if (listeners.TryGetValue(event_name, out var handlers)) {
      foreach (var handler in handlers)
        handler(data);
    }
  }
}

class Button {
  public event Action<string> Clicked;
  public string Label { get; }

  public Button(string label) { Label = label; }
  public void Click() => Clicked?.Invoke(Label);
}

class Program {
  static void Main() {
    var emitter = new EventEmitter();
    emitter.On("log", data => Console.WriteLine($"LOG: {data}"));
    emitter.On("log", data => Console.WriteLine($"AUDIT: {data}"));
    emitter.Emit("log", "user signed in");

    var btn = new Button("Submit");
    btn.Clicked += label => Console.WriteLine($"Button '{label}' clicked");
    btn.Click();
  }
}`;

const csharpException = `using System;

class InsufficientFundsException : Exception {
  public decimal Balance { get; }
  public decimal Amount { get; }

  public InsufficientFundsException(decimal balance, decimal amount)
    : base($"Cannot withdraw {amount}: balance is {balance}") {
    Balance = balance;
    Amount = amount;
  }
}

class Wallet {
  public decimal Balance { get; private set; }

  public Wallet(decimal initial) { Balance = initial; }

  public void Withdraw(decimal amount) {
    if (amount > Balance)
      throw new InsufficientFundsException(Balance, amount);
    Balance -= amount;
  }

  public void Deposit(decimal amount) {
    if (amount <= 0) throw new ArgumentException("Amount must be positive");
    Balance += amount;
  }
}

class Program {
  static void Main() {
    var wallet = new Wallet(100);
    try {
      wallet.Withdraw(30);
      Console.WriteLine($"Balance: {wallet.Balance}");
      wallet.Withdraw(80);
    } catch (InsufficientFundsException e) {
      Console.WriteLine($"Error: {e.Message}");
      Console.WriteLine($"Tried: {e.Amount}, had: {e.Balance}");
    }
  }
}`;

// ──────────────────────────────────────────────
// JSON examples
// ──────────────────────────────────────────────

const jsonConfig = `{
  "name": "my-app",
  "version": "2.1.0",
  "private": true,
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview",
    "test": "vitest"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "zustand": "^4.4.0"
  },
  "devDependencies": {
    "typescript": "^5.3.0",
    "vite": "^5.0.0",
    "vitest": "^1.0.0"
  }
}`;

const jsonData = `{
  "users": [
    { "id": 1, "name": "Alice", "email": "alice@example.com", "role": "admin" },
    { "id": 2, "name": "Bob", "email": "bob@example.com", "role": "user" },
    { "id": 3, "name": "Carol", "email": "carol@example.com", "role": "user" }
  ],
  "posts": [
    { "id": 101, "userId": 1, "title": "Hello World", "tags": ["intro", "welcome"] },
    { "id": 102, "userId": 2, "title": "Rust Tips", "tags": ["rust", "programming"] }
  ],
  "meta": {
    "totalUsers": 3,
    "totalPosts": 2,
    "lastUpdated": "2024-01-15T10:30:00Z"
  }
}`;

// ──────────────────────────────────────────────
// Exported samples
// ──────────────────────────────────────────────

// ──────────────────────────────────────────────
// Assembly examples
// ──────────────────────────────────────────────

const asmArray = `; Sum the positive numbers in an array (x86-64 Linux, NASM)
section .data
    numbers dd 4, -7, 15, 0, 23, -1
    count   equ 6

section .text
global _start

; eax = sum_positive(rdi = array, esi = length)
sum_positive:
    xor eax, eax            ; total = 0
    xor ecx, ecx            ; i = 0
.next:
    cmp ecx, esi
    jge .done
    mov edx, [rdi + rcx*4]
    cmp edx, 0
    jle .skip
    add eax, edx
.skip:
    inc ecx
    jmp .next
.done:
    ret

_start:
    lea rdi, [rel numbers]
    mov esi, count
    call sum_positive
    mov edi, eax
    mov eax, 60             ; exit(total)
    syscall`;

const asmFactorial = `; Recursive factorial, printed with C's printf (x86-64, NASM)
extern printf
global main

section .data
    format db "%d! = %ld", 10, 0

section .text
factorial:
    cmp edi, 1
    jg .recurse
    mov eax, 1
    ret
.recurse:
    push rbx
    mov ebx, edi
    lea edi, [rbx - 1]
    call factorial
    imul rax, rbx
    pop rbx
    ret

main:
    push rbx
    mov edi, 5
    call factorial
    lea rdi, [rel format]
    mov esi, 5
    mov rdx, rax
    xor eax, eax
    call printf
    xor eax, eax
    pop rbx
    ret`;

const asmBubble = `; Bubble sort: a loop inside a loop (32-bit x86, NASM)
section .data
    values dd 9, 4, 7, 1, 8
    length equ 5

section .text
global bubble_sort

bubble_sort:
    mov ecx, length
    dec ecx
outer:
    xor esi, esi
inner:
    mov eax, [values + esi*4]
    mov ebx, [values + esi*4 + 4]
    cmp eax, ebx
    jle in_order
    mov [values + esi*4], ebx
    mov [values + esi*4 + 4], eax
in_order:
    inc esi
    cmp esi, ecx
    jl inner
    dec ecx
    jnz outer
    ret`;

const asmGcd = `# Greatest common divisor, as GCC writes it (x86-64, AT&T syntax)
    .text
    .globl gcd
    .type gcd, @function
gcd:
    movl %edi, %eax
    jmp .L2
.L3:
    movl %esi, %ecx
    cltd
    idivl %ecx
    movl %ecx, %eax
    movl %edx, %esi
.L2:
    testl %esi, %esi
    jne .L3
    ret

    .globl main
    .type main, @function
main:
    subq $8, %rsp
    movl $36, %esi
    movl $48, %edi
    call gcd
    addq $8, %rsp
    ret`;

const asmArm = `// Largest value in an array, and its absolute value (AArch64)
    .data
values: .word 12, -40, 33, 7

    .text
    .global _start

// w0 = max(x0 = array, w1 = length)
max:
    ldr w2, [x0], #4        // best = first value
    subs w1, w1, #1
    b.eq finished
again:
    ldr w3, [x0], #4
    cmp w3, w2
    csel w2, w3, w2, gt
    subs w1, w1, #1
    b.ne again
finished:
    mov w0, w2
    ret

abs_value:
    cmp w0, #0
    b.ge positive
    neg w0, w0
positive:
    ret

_start:
    adr x0, values
    mov w1, #4
    bl max
    bl abs_value
    mov x8, #93             // exit
    svc #0`;

const asmRiscv = `# Is a number even or odd, and Fibonacci (RISC-V)
    .data
even:   .asciz "even"
odd:    .asciz "odd"

    .text
    .globl main

# a0 = fib(a0)
fib:
    li t0, 2
    blt a0, t0, fib_end
    addi sp, sp, -16
    sw ra, 12(sp)
    sw a0, 8(sp)
    addi a0, a0, -1
    call fib
    sw a0, 4(sp)
    lw a0, 8(sp)
    addi a0, a0, -2
    call fib
    lw t1, 4(sp)
    add a0, a0, t1
    lw ra, 12(sp)
    addi sp, sp, 16
fib_end:
    ret

main:
    li a0, 10
    call fib
    andi t0, a0, 1
    beqz t0, is_even
    la a0, odd
    j print
is_even:
    la a0, even
print:
    li a7, 4                # print string
    ecall
    li a7, 10               # exit
    ecall`;

export const SAMPLES: SampleProject[] = [
  // JavaScript
  { id: 'loop', title: 'Simple loop', description: 'A sum loop with a condition inside it.', language: 'javascript', fileName: 'process.js', code: loopProcess },
  { id: 'recursion', title: 'Recursion', description: 'Classic factorial recursion.', language: 'javascript', fileName: 'factorial.js', code: recursion },
  { id: 'nested', title: 'Nested loops', description: 'Loop inside loop inside a while.', language: 'javascript', fileName: 'nested.js', code: nestedLoops },
  { id: 'mergesort', title: 'MergeSort', description: 'Recursive divide-and-conquer sort.', language: 'javascript', fileName: 'mergesort.js', code: mergeSort },
  { id: 'quicksort', title: 'QuickSort', description: 'Recursive partitioning sort.', language: 'javascript', fileName: 'quicksort.js', code: quickSort },
  { id: 'bfs', title: 'BFS', description: 'Breadth-first graph traversal.', language: 'javascript', fileName: 'bfs.js', code: bfs },
  { id: 'binarysearch', title: 'Binary search', description: 'Logarithmic search loop.', language: 'javascript', fileName: 'binarysearch.js', code: binarySearch },
  { id: 'async', title: 'Async JavaScript', description: 'await / try / catch / finally.', language: 'javascript', fileName: 'async.js', code: asyncJs },
  { id: 'react', title: 'React component', description: 'Hooks, state, and effects.', language: 'javascript', fileName: 'Counter.jsx', code: reactApp },
  { id: 'api', title: 'API request flow', description: 'Server > handler > db > view.', language: 'javascript', fileName: 'server.js', code: apiFlow },
  { id: 'deps', title: 'Complex dependency', description: 'Multi-module call + import graph.', language: 'javascript', fileName: 'main.js', code: complexDeps },

  // TypeScript
  { id: 'ts-interfaces', title: 'Interfaces & types', description: 'Type narrowing and interfaces.', language: 'typescript', fileName: 'user.ts', code: tsInterfaces },
  { id: 'ts-generics', title: 'Generics', description: 'Generic functions and type parameters.', language: 'typescript', fileName: 'generics.ts', code: tsGenerics },
  { id: 'ts-async', title: 'Async with types', description: 'Typed async/await and fetch.', language: 'typescript', fileName: 'fetch.ts', code: tsAsync },
  { id: 'ts-enum', title: 'Enums & switch', description: 'Enum types and switch statements.', language: 'typescript', fileName: 'direction.ts', code: tsEnum },
  { id: 'ts-classes', title: 'Abstract classes', description: 'Polymorphism with abstract base.', language: 'typescript', fileName: 'shapes.ts', code: tsClasses },
  { id: 'ts-map', title: 'Map & groupBy', description: 'Typed maps and grouping logic.', language: 'typescript', fileName: 'group.ts', code: tsMap },

  // Python
  { id: 'python-class', title: 'Class & methods', description: 'Methods, conditions, exceptions.', language: 'python', fileName: 'bank.py', code: pythonClass },
  { id: 'python-graph', title: 'Graph traversal', description: 'DFS over a graph in Python.', language: 'python', fileName: 'graph.py', code: graphTraversal },
  { id: 'python-recursion', title: 'Recursion & flatten', description: 'Fibonacci and recursive flatten.', language: 'python', fileName: 'recurse.py', code: pyRecursion },
  { id: 'python-decorators', title: 'Decorators', description: 'Function decorators with logging.', language: 'python', fileName: 'decorators.py', code: pyDecorators },
  { id: 'python-listcomp', title: 'Sieve & transpose', description: 'Sieve of Eratosthenes and matrix ops.', language: 'python', fileName: 'sieve.py', code: pyListComp },
  { id: 'python-exception', title: 'Custom exceptions', description: 'Custom exception classes.', language: 'python', fileName: 'validate.py', code: pyException },

  // C
  { id: 'c-pointers', title: 'Pointers & arrays', description: 'Pointer arithmetic and call graph.', language: 'c', fileName: 'pointers.c', code: cSample },
  { id: 'c-recursion', title: 'Recursion', description: 'Factorial and fibonacci.', language: 'c', fileName: 'recurse.c', code: cRecursion },
  { id: 'c-structs', title: 'Structs', description: 'Struct creation and array of structs.', language: 'c', fileName: 'student.c', code: cStructs },
  { id: 'c-linkedlist', title: 'Linked list', description: 'Node-based linked list with malloc.', language: 'c', fileName: 'list.c', code: cLinkedlist },
  { id: 'c-macros', title: 'Macros & math', description: 'Preprocessor macros and geometry.', language: 'c', fileName: 'math.c', code: cMacros },
  { id: 'c-fileio', title: 'File I/O', description: 'Reading and writing text files.', language: 'c', fileName: 'fileio.c', code: cFileio },

  // C++
  { id: 'cpp-class', title: 'Classes & inheritance', description: 'Virtual dispatch and polymorphism.', language: 'cpp', fileName: 'shapes.cpp', code: cppSample },
  { id: 'cpp-templates', title: 'Templates', description: 'Generic max and print functions.', language: 'cpp', fileName: 'templates.cpp', code: cppTemplates },
  { id: 'cpp-stl', title: 'STL containers', description: 'Maps, sets, and algorithms.', language: 'cpp', fileName: 'stl.cpp', code: cppStl },
  { id: 'cpp-smartptr', title: 'Smart pointers', description: 'shared_ptr and RAII.', language: 'cpp', fileName: 'smartptr.cpp', code: cppSmartptr },
  { id: 'cpp-lambda', title: 'Lambdas & algorithms', description: 'Lambda expressions with STL.', language: 'cpp', fileName: 'lambda.cpp', code: cppLambda },
  { id: 'cpp-raii', title: 'RAII logger', description: 'Resource management with destructor.', language: 'cpp', fileName: 'raii.cpp', code: cppRaii },

  // Java
  { id: 'java-shapes', title: 'Interfaces', description: 'interface / implements / inheritance.', language: 'java', fileName: 'Main.java', code: javaSample },
  { id: 'java-generics', title: 'Generics', description: 'Generic classes and bounded types.', language: 'java', fileName: 'Pair.java', code: javaGenerics },
  { id: 'java-streams', title: 'Streams & records', description: 'Stream pipeline and grouping.', language: 'java', fileName: 'Stream.java', code: javaStreams },
  { id: 'java-inherit', title: 'Inheritance', description: 'Abstract class and subclasses.', language: 'java', fileName: 'Vehicle.java', code: javaInheritance },
  { id: 'java-exception', title: 'Cache & exceptions', description: 'Custom exceptions and generics.', language: 'java', fileName: 'Cache.java', code: javaException },
  { id: 'java-collections', title: 'Collections', description: 'Lists, sets, maps, and sorting.', language: 'java', fileName: 'Collections.java', code: javaCollections },

  // Go
  { id: 'go-goroutine', title: 'Goroutines', description: 'Concurrency with goroutines and channels.', language: 'go', fileName: 'main.go', code: goSample },
  { id: 'go-interfaces', title: 'Interfaces', description: 'Interface satisfaction and geometry.', language: 'go', fileName: 'shapes.go', code: goInterfaces },
  { id: 'go-concurrency', title: 'Worker pool', description: 'Fan-out with WaitGroup and channels.', language: 'go', fileName: 'pool.go', code: goGoroutines },
  { id: 'go-error', title: 'Error handling', description: 'Custom errors and wrapping.', language: 'go', fileName: 'errors.go', code: goError },
  { id: 'go-slice', title: 'Slices & higher-order', description: 'Filter, map, groupBy on slices.', language: 'go', fileName: 'slices.go', code: goSlice },
  { id: 'go-channels', title: 'Channel pipeline', description: 'Producer-consumer with channels.', language: 'go', fileName: 'pipeline.go', code: goChannels },

  // Rust
  { id: 'rust-borrow', title: 'Borrows & structs', description: 'Borrowing, struct, impl, match.', language: 'rust', fileName: 'main.rs', code: rustSample },
  { id: 'rust-enums', title: 'Enums & match', description: 'Enum variants and pattern matching.', language: 'rust', fileName: 'shape.rs', code: rustEnums },
  { id: 'rust-ownership', title: 'Ownership', description: 'Lifetimes and mutable buffers.', language: 'rust', fileName: 'ownership.rs', code: rustOwnership },
  { id: 'rust-traits', title: 'Traits', description: 'Trait objects and default methods.', language: 'rust', fileName: 'traits.rs', code: rustTraits },
  { id: 'rust-iter', title: 'Iterators', description: 'Iterator chains and fold.', language: 'rust', fileName: 'iter.rs', code: rustIter },
  { id: 'rust-pattern', title: 'Pattern matching', description: 'Ranges and Option matching.', language: 'rust', fileName: 'pattern.rs', code: rustPattern },

  // C#
  { id: 'csharp-async', title: 'Async/await', description: 'Interface and Task-based async.', language: 'csharp', fileName: 'Program.cs', code: csharpSample },
  { id: 'csharp-generics', title: 'Generics', description: 'Generic stack and constraints.', language: 'csharp', fileName: 'Stack.cs', code: csharpGenerics },
  { id: 'csharp-linq', title: 'LINQ queries', description: 'Filter, sort, group with LINQ.', language: 'csharp', fileName: 'Linq.cs', code: csharpLinq },
  { id: 'csharp-fetchall', title: 'Parallel async', description: 'Task.WhenAll for parallel fetch.', language: 'csharp', fileName: 'Fetcher.cs', code: csharpAsync },
  { id: 'csharp-events', title: 'Events & delegates', description: 'Event emitter pattern.', language: 'csharp', fileName: 'Events.cs', code: csharpEvents },
  { id: 'csharp-exception', title: 'Custom exceptions', description: 'Typed exceptions with properties.', language: 'csharp', fileName: 'Wallet.cs', code: csharpException },

  // Assembly
  { id: 'asm-array', title: 'Loop over an array', description: 'x86-64 loop with a condition inside.', language: 'assembly', fileName: 'sum.asm', code: asmArray },
  { id: 'asm-factorial', title: 'Recursion', description: 'x86-64 factorial, printed with printf.', language: 'assembly', fileName: 'factorial.asm', code: asmFactorial },
  { id: 'asm-bubble', title: 'Bubble sort', description: 'Nested loops in 32-bit x86.', language: 'assembly', fileName: 'bubble.asm', code: asmBubble },
  { id: 'asm-gcd', title: 'Compiler output', description: 'GCD in AT&T syntax, as GCC emits it.', language: 'assembly', fileName: 'gcd.s', code: asmGcd },
  { id: 'asm-arm', title: 'ARM64 maximum', description: 'AArch64 loop, calls and a system call.', language: 'assembly', fileName: 'max.s', code: asmArm },
  { id: 'asm-riscv', title: 'RISC-V Fibonacci', description: 'Double recursion and an if / else.', language: 'assembly', fileName: 'fib.s', code: asmRiscv },

  // JSON
  { id: 'json-config', title: 'Package config', description: 'Package.json with deps and scripts.', language: 'json', fileName: 'package.json', code: jsonConfig },
  { id: 'json-data', title: 'Nested data', description: 'Nested objects and arrays.', language: 'json', fileName: 'data.json', code: jsonData },
];

export function getSample(id: string): SampleProject | undefined {
  return SAMPLES.find((s) => s.id === id);
}
