# NEXUS 2027 — Personal Growth & Innovation Operating System

**Tagline:** Learn. Build. Connect. Innovate. Achieve.

NEXUS 2027 is a full-stack personal growth, AI learning, AI + ECE integration, innovation project management, hackathon, workshop, networking CRM, career tracking, review, and AI mentoring platform.

## Architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Lucide React, Recharts, jsPDF
- **Backend:** Node.js, Express, TypeScript, Zod validation, Helmet, Scrypt password hashing, HMAC-SHA256 `httpOnly` JWT sessions
- **Database:** Local persistent SQLite (`node:sqlite` at `data/nexus2027.db`) out of the box + full Supabase PostgreSQL schema with Row Level Security (`supabase/migrations/001_nexus2027_schema.sql`)
- **AI Mentor:** Server-side Gemini API integration (`GEMINI_API_KEY`) with persistent context retrieval and a transparent Local Context-Grounded Mentor fallback when no API key is set

## Quick Start

```bash
npm install
cp .env.example .env
npm run dev
```

- Web App: `http://localhost:5173`
- API Server: `http://localhost:3001`

## Build & Verification

```bash
npm run build
npm run test:api
```
