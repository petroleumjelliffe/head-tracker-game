<!--
Guidance for AI coding agents working in this repository.
Keep instructions short, concrete, and tied to files in the repo.
-->

# Copilot instructions — head-tracker-game

Brief, actionable guidance to help an AI be productive in this React + Vite template.

- Project type: single-page React app using Vite. Entry: `index.html` → `src/main.jsx`. Main UI: `src/App.jsx`.
- Build & dev: scripts in `package.json`:
  - `npm run dev` → starts Vite (HMR). Use this for iterative UI changes.
  - `npm run build` → production build (`dist` output).
  - `npm run preview` → preview production build locally.
  - `npm run lint` → runs ESLint using `eslint.config.js`.

- Coding patterns to follow (discoverable in code):
  - Components are plain React function components in `.jsx` files (see `src/App.jsx`). Keep JSX and CSS colocated: styles live in `src/*.css`.
  - Static assets: `src/assets/*` and `/vite.svg` are imported directly (example: `import viteLogo from '/vite.svg'` in `src/App.jsx`). Use Vite's asset import rules.
  - Use React 19 entry APIs: `createRoot` from `react-dom/client` (see `src/main.jsx`).

- Lint and formatting expectations:
  - ESLint config is `eslint.config.js` (extends @eslint/js + react-hooks + react-refresh). Important rule: unused vars are allowed for patterns starting with uppercase or underscore (see `no-unused-vars` setting).

- When editing files, prefer the smallest change that preserves behavior. For UI tweaks use `npm run dev` to verify HMR updates.

- Tests & CI: none detected. Do not add speculative test harnesses unless requested.

- External integrations and dependencies:
  - Only runtime deps are `react` and `react-dom`. Dev tooling: `vite`, `@vitejs/plugin-react`, ESLint.
  - No server, API, or backend code; focus is solely on frontend assets.

- Common tasks an AI may be asked to perform (how to proceed):
  - Add a new component: create `src/components/YourComp.jsx`, include stylesheet `src/components/YourComp.css`, and import into `src/App.jsx` or `src/main.jsx` as appropriate. Verify HMR with `npm run dev`.
  - Add an npm script or dependency: update `package.json` and do not change the project's module type (`"type": "module"`).
  - Fix lint issues: run `npm run lint` locally. Preserve rules in `eslint.config.js`.

- Files to reference when unsure:
  - `package.json` — scripts and deps
  - `vite.config.js` — Vite plugins and dev server config
  - `eslint.config.js` — lint rules and allowances
  - `src/main.jsx`, `src/App.jsx` — app bootstrapping and main UI

If anything here is unclear or you need additional conventions (tests, CI, authoring style), ask before making large-scoped changes.
