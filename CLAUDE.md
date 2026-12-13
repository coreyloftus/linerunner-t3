# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

LineRunner is a theatre/script line-running application built with Next.js 16 and the T3 stack. It helps actors practice their lines by providing an interactive script runner with multiple data sources and playback modes.

## Tech Stack

- **Framework**: Next.js 16 with App Router
- **Authentication**: NextAuth.js
- **Backend**: tRPC for type-safe APIs
- **UI**: React with Tailwind CSS and Radix UI components
- **Cloud Storage**: Firebase/Firestore for user scripts
- **State Management**: React Context (ScriptContext)
- **Icons**: React Icons

## Development Commands

```bash
# Start development server with debugging
npm run dev

# Build and deployment
npm run build
npm run start
npm run lint

# Install dependencies
npm install
```

## Architecture Overview

### Data Sources

The application supports three data sources:

- **local**: JSON files in `public/sceneData/`
- **public**: Shared scripts in Firestore public collection
- **firestore**: User-specific scripts requiring authentication

### Core Data Structure

Scripts follow this JSON schema:

```typescript
interface ProjectJSON {
  project: string;
  scenes: SceneJSON[];
}

interface SceneJSON {
  title: string;
  lines: {
    character: string;
    line: string;
    sung?: boolean;
  }[];
}
```

### Application Architecture

**Frontend Structure:**

- `src/app/page.tsx` - Main app with tabbed interface (Line Runner, Line Viewer, Script Data, Add Script)
- `src/app/context.tsx` - Global state management via React Context
- `src/components/` - Reusable UI components
- `src/hooks/useShowData.ts` - Show lists by source plus the selected show and scene

**Backend Structure:**

- `src/server/api/routers/scriptData.ts` - tRPC router for script operations
- `src/server/scriptService.ts` - Business logic for script data management
- `src/server/store.ts` - Firestore access helpers

**Key Components:**

- `ScriptBox` - Main script runner with line-by-line playback
- `ScriptViewer` - Full script viewing mode
- `ScriptData` - Script editing interface with drag-and-drop
- `AddScriptDoc` - Interface for creating new scripts

### State Management

The `ScriptContext` manages:

- Script selection (project, scene, character)
- Playback state (current line, word index, playing status)
- User preferences (display, playback, layout, melody, theme)

### Authentication & Data Access

- NextAuth.js handles user authentication
- Firestore access requires authenticated users
- Admin functions restricted to specific email (`coreyloftus@gmail.com`)
- Public scripts accessible without authentication

## Key Development Patterns

- Use tRPC procedures for all data operations
- Use the `useShowData` hook to read show data; refresh it with `api.useUtils().scriptData.getAll.invalidate()`
- Components should access global state via `useScriptContext()`
- Follow existing TypeScript patterns and interfaces
- UI components built with Radix UI primitives and Tailwind styling

## Testing & Quality

Run linting before commits:

```bash
npm run lint
```

To test signed-in pages, run the app against a local Firestore emulator:

```bash
npm run dev:emulator             # next dev
npm run dev:emulator -- --start  # next build, then next start
```

Wait for the `READY <url>` line. The next lines give the session cookie for a test user who already has one show. This needs no `.env` and cannot write to production; plain `npm run dev` uses the production Firestore from `.env`. Do not start the emulator with `npx firebase-tools`: it needs Java 25.

The codebase uses TypeScript strict mode and ESLint with Next.js configuration.

## Deployments

Vercel deploys `main` in about 30 seconds. To wait for a deploy, run:

```bash
node scripts/wait-deploy.mjs        # latest commit on origin/main
node scripts/wait-deploy.mjs <ref>  # a pushed branch or commit
```

It exits 1 if the deploy fails. Do not poll `vercel ls` with `2>/dev/null`: the status column goes to stderr, so the loop never ends.
