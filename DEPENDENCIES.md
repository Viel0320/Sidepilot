# SidePilot Dependency List

## Runtime Dependencies

SidePilot has no npm runtime dependencies. The packaged Chrome extension uses browser APIs, bundled project modules, and static assets only.

## Development Dependencies

| Package | Version | Purpose |
| --- | --- | --- |
| `@crxjs/vite-plugin` | `^2.4.0` | Chrome Extension Vite Plugin (Provides development-server integration, extension reload support, and HMR wiring for `npm run dev`.) |
| `typescript` | `^6.0.3` | TypeScript Compiler (Type-checks the migrated `src/domain/` modules before Vite packages or serves the extension.) |
| `vite` | `^8.0.16` | Vite Build Tool (Bundles deterministic MV3 extension entrypoints into `dist/` and runs the development server.) |

## Tooling Entry Points

| Command | Purpose |
| --- | --- |
| `npm install` | Installs the dependency graph recorded by `package-lock.json`. |
| `npm run build` | Writes the production extension package to `dist/` through Vite. |
| `npm run dev` | Starts TypeScript watch plus the CRXJS/Vite development server for extension reload during development. |
| `npm run verify` | Runs the full regression gate, including build output, manifest, workflow, version, and domain-module checks. |
| `update-dist.cmd` | Windows one-click wrapper around `npm run build` for refreshing `dist/`. |

## Version Source

Project release version is stored in root `VERSION`. `manifest.json`, `package.json`, and README must show the same version.
