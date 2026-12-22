# Arios (.ars)

A friendly, English-like browser programming language built with **TypeScript** (strict mode, zero `any`), **Vite**, and **Bootstrap 5** (bundled from npm — no CDN links, no backend, no `eval()` or `Function()`).

## Project Structure

- `index.html` — Main playground (Editor, Output, Messages & Errors, Variables & Addresses, clickable Keywords modal, Reference sections)
- `tutorial.html` — Beginner tutorial (25 ordered lessons with **Try it** links)
- `404.html` — Custom 404 page
- `src/interpreter/` — Split interpreter engine (`types.ts`, `errors.ts`, `keywords.ts`, `builtins.ts`, `lexer.ts`, `parser.ts`, `evaluator.ts`, `index.ts`)
- `src/worker.ts` — Web Worker runner keeping the UI responsive and the **Stop** button working
- `src/ui/` — UI code (`app.ts`, `tutorial.ts`, `highlight.ts`, `compression.ts`, `examples.ts`, `keywordDocs.ts`, `tutorialData.ts`)
- `public/libraries/` — Local `.ars` libraries loaded via `import <name>` (includes `template.ars`)
- `public/favicon.svg` — Site favicon
- `tests/` — Vitest automated test suite
- `vercel.json` — Vercel static Vite deployment config

## Local Development

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Type-check strict TypeScript:

```bash
npm run typecheck
```

Run tests:

```bash
npm test
```

Build for production (outputs `dist/`):

```bash
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

## Deploying to Vercel

This project builds purely static files into `dist/` — no server code or API routes are needed.

1. Push this repository to **GitHub**.
2. Go to [vercel.com](https://vercel.com), sign in, and click **Add New → Project**.
3. Import your GitHub repository.
4. Vercel reads `vercel.json` automatically:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
5. Click **Deploy**.

> **Note on remote imports:** `import <https://.../file.ars>` asks the user for confirmation and fetches directly from the browser. The remote server must allow cross-origin (CORS) requests (`Access-Control-Allow-Origin`).
