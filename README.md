# CodeMind 3D

> Stop reading code. **See it.**

CodeMind 3D turns complicated code into an interactive, holographic visual map of
how it actually works — call graphs, control-flow, data-flow, dependencies, and a
step-by-step execution animation. It runs **entirely in your browser**: no server,
no paid APIs, no accounts. Your code never leaves the device.

![CodeMind 3D](https://img.shields.io/badge/license-MIT-blue) ![client-side](https://img.shields.io/badge/runs-client--side-✔-success) ![no-backend](https://img.shields.io/badge/backend-none-✔-success)

---

## Why

Reading a 2,000-line file top to bottom is the wrong tool for understanding *how*
it behaves. CodeMind 3D parses your code into a language-neutral model and draws
the structure and execution as a graph you can explore, filter, focus, and animate —
so you can answer *“what calls this?”, “what happens when I run it?”, “where does
this value come from?”* in seconds instead of scroll-minutes.

## Features

- **Real AST parsing** (not regex) for **JavaScript, TypeScript, and Python** via
  `@babel/parser` and a purpose-built Python tokenizer. **JSON** is supported for
  config visualization. Unsupported languages degrade gracefully with a warning.
- **Graph views**:
  - **All** — everything at once, with relationship edges.
  - **Calls** — the call graph (`A → B`).
  - **Flow** — control-flow graph (branches, loops, returns).
  - **Data** — data-flow edges.
  - **Deps** — imports / dependencies.
  - **Symbols** — the containment hierarchy.
- **2D + 3D modes**. 2D uses [React Flow](https://reactflow.dev); 3D uses
  [Three.js](https://threejs.org) via React Three Fiber, with a holographic space
  aesthetic, particles, and bloom.
- **Execution animation** — a *bounded* static simulation of the control-flow graph.
  Press **Run** and watch the active node walk through the function. Loops and
  recursion are unrolled a fixed number of times (never infinite).
- **Focus mode** — zoom into a class/function and see only its subtree.
- **Abstraction levels (L1–L4)** — from architecture only (L1) to every variable
  and expression (L4).
- **Deterministic explanations** — every node gets a plain-language description
  generated from the model. No AI, no network, no hallucination.
- **Complexity metrics** — cyclomatic + cognitive complexity, nesting depth,
  branch/loop counts, and a severity rating per function.
- **Recursion detection** — recursive functions are flagged with a badge and a
  self-edge.
- **Code ⇄ graph sync** — click a node to highlight its source; click a line in the
  editor to select the deepest symbol there.
- **Search, filters, multi-file** support.
- **Export** the graph as **PNG** or the full analysis as **JSON**.
- **Shareable links** — the source + settings are encoded into the URL hash. Opening
  the link rebuilds the visualization. Nothing is uploaded anywhere.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production bundle into dist/
npm run preview    # serve the production build locally
npm run test       # run the vitest suite
```

Requires Node 18+.

## Deploy to Vercel

CodeMind 3D is a static client-side app — it needs **no server, no environment
variables, no secrets**.

1. Push this repo to GitHub.
2. In Vercel, **Import** the repository.
3. Framework preset: **Vite** (auto-detected). Build command `npm run build`,
   output `dist` — both are also declared in [`vercel.json`](./vercel.json).
4. Deploy. The included `vercel.json` adds an SPA rewrite so deep links resolve.

That's it. No backend to provision.

## Architecture

```
src/
  analysis/            # language-neutral analysis pipeline (the heart)
    parser/           #   per-language parsers (js/ts, python, json) -> RawSymbol/RawEdge
    buildIr.ts        #   Raw* -> CodeProject (IR): call resolution, recursion, complexity, explanations
    controlFlow/      #   CFG construction per function
    execution/        #   bounded execution-trace simulation for the animation
    dataFlow/         #   value-flow passes
    language/detect.ts#   extension -> language mapping + support matrix
  graph/
    graphBuilder/     #   CodeProject -> renderable GraphModel (view + filters + level + focus)
    layouts/          #   hierarchical / force / radial / circular / lr / tb
    nodeTypes/        #   symbol -> node category mapping + edge visibility rules
  components/         #   React UI: Toolbar, Inspector, Graph2D/Graph3D, Editor, Landing, ...
  store/              #   Zustand state + settings
  workers/            #   analysis runs off the main thread
  utils/              #   id, source offsets, share/export
  samples/            #   built-in example projects
tests/                #   vitest suite (parsers, IR, graph builder, layouts, execution, share)
```

**Data flow:** `source` → `parser` → **IR (`CodeProject`)** → `graphBuilder` →
`GraphModel` → renderer. All downstream stages consume only the IR, never a
parser-specific AST, so adding a language means writing one parser.

## How the execution animation stays safe

`buildTrace` walks the CFG with hard caps — `maxLoopIterations = 4`,
`maxRecursionDepth = 4`, and an absolute `MAX_STEPS = 400`. Infinite loops and
recursive functions therefore animate a finite, representative slice rather than
hanging the tab.

## Privacy & security

- **No network calls** are made with your code. Parsing, analysis, rendering, and
  the execution simulation all happen locally.
- **Share links** encode the source into the URL fragment (`#share=…`) only. The
  fragment is never sent to a server. If you paste a link into a chat, anyone with
  the link can see that code — treat it like any other shared snippet.
- Exported PNG/JSON are generated and downloaded in-browser.

## Tech stack

React 18 · TypeScript · Vite · Tailwind CSS · Zustand · @xyflow/react (React Flow) ·
Three.js + @react-three/fiber + drei · CodeMirror 6 · @babel/parser · lucide-react ·
Vitest.

## Testing

The suite (50+ tests) covers the pure analysis core:

- language detection + support matrix
- JS/TS, Python, and JSON parsing → IR
- call resolution, recursion detection, complexity
- graph builder (filters, views, abstraction levels, focus scope)
- layout algorithms (determinism, completeness, separation)
- control-flow graph + bounded execution trace
- share-link encode/decode round-trip (incl. unicode)

```bash
npm run test
```

## License

[MIT](./LICENSE) — free, open source, forever.
