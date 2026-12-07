## graphify

This project has a local graphify knowledge graph at `graphify-out/` (generated).

**Rule (all AI agents: OpenCode, Claude, Antigravity/Gemini, Codex, etc.):** when analyzing this project, use the graph before your first grep/search/source-file read.

- Broad question: `graphify query "<question>" --graph graphify-out/graph.json`
- Explain concept/node: `graphify explain "<node>" --graph graphify-out/graph.json`
- Relationship/path: `graphify path "A" "B" --graph graphify-out/graph.json`
- Precise code lookup: `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME`, `graphify outline FILE`, `graphify importers FILE`
- Read raw source files only for the specific lines/targets graphify points to.
- After meaningful code-structure changes, rebuild: `graphify . --code-only` (JS/HTML/CSS/SQL repo; SQL AST needs optional `graphifyy[sql]`).

`graphify-out/` is generated and gitignored; rebuild locally when missing/stale.
