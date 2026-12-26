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

- **Eleven languages, parsed not grepped** — **JavaScript** and **TypeScript** use
  `@babel/parser`; **Python, C, C++, Java, Go, Rust and C#** use purpose-built
  tokenizers and structural parsers; **Assembly** (x86/x86-64 in Intel or AT&T
  syntax, ARM/AArch64, RISC-V, MIPS) has its loops and branches recovered from labels
  and jumps; **JSON** is drawn as a config tree. One project
  can mix them. The non-JS parsers understand structure (types, functions, branches,
  loops, calls), not full semantics: there is no type checking or macro expansion.
- **Graph views**:
  - **All** — everything at once, with relationship edges.
  - **Calls** — the call graph (`A → B`).
  - **Flow** — control-flow graph (branches, loops, returns).
  - **Data** — data-flow edges.
  - **Deps** — imports / dependencies.
  - **Symbols** — the containment hierarchy.
- **2D + 3D modes**. 2D uses [React Flow](https://reactflow.dev); 3D uses
  [Three.js](https://threejs.org) via React Three Fiber, with a holographic space
  aesthetic and optional bloom.
- **Execution animation** — a *bounded* static simulation of the control-flow graph.
  Select a function, press **Run** and watch the active node walk through it, in 2D
  or 3D. Loops are unrolled a fixed number of times (never infinite).
- **Focus mode** — zoom into a class/function and see only its subtree.
- **Abstraction levels (L1–L4)** — from architecture only (L1) to every variable
  and expression (L4).
- **Deterministic explanations** — every node gets a plain-language description
  generated from the model. No AI, no network, no hallucination.
- **Complexity metrics** — cyclomatic + cognitive complexity, nesting depth,
  branch/loop counts, and a severity rating per function.
- **Recursion detection** — recursive functions are flagged with a badge, including
  functions that recurse through each other.
- **Code ⇄ graph sync** — click a node to highlight its source; click a line in the
  editor to select the deepest symbol there.
- **Search** (`Ctrl`/`Cmd`+`K`), **filters and multi-file** projects, with calls,
  imports and inheritance linked across files.
- **Stays put while you type** — nodes keep their identity, position and selection
  between edits, and a half-typed line does not wipe the graph.
- **Remembers your settings** and theme in this browser.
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
    parser/           #   per-language parsers -> RawSymbol/RawEdge (cLikeBase.ts is shared by C, C++, Java, Go, Rust, C#)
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

`buildTrace` walks one function's CFG with hard caps — `maxLoopIterations = 4` and an
absolute `MAX_STEPS = 400`. Calls, recursive ones included, are shown as a step and not
entered. Infinite loops therefore animate a finite, representative slice rather than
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

The unit suite covers the pure analysis core:

- language detection + support matrix
- parsing → IR for every supported language, including broken code
- call, import and type resolution, recursion detection, complexity
- graph builder (filters, views, abstraction levels, focus scope)
- layout algorithms (determinism, completeness, separation)
- control-flow graph + bounded execution trace
- share-link encode/decode round-trip (incl. unicode)

```bash
npm run test       # unit tests (Vitest)
npm run test:e2e   # browser tests (Playwright; uses Microsoft Edge locally)
```

## License

[MIT](./LICENSE) — free, open source, forever.
