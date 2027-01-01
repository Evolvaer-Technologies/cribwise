# Architecture summary

## Web

Next.js App Router, React 19 and TypeScript. Feature modules live under `apps/web/app`. Shared contracts live in `packages/contracts`. Shared domain, client and intelligence packages remain separate.

Supabase provides authentication and existing private/public database operations. Server routes use server-only configuration and published listing projections. Browser components use the publishable key only.

## Mobile

Expo/React Native shares contracts and design tokens with web. Native homes, comparison, Passport, viewing, account and preview state are separate from web session-state adapters.

## State

- Account library: existing Supabase library.
- Demo library: in-memory visit state.
- Intentions: session preview.
- Pulse: session and tab simulation.
- Seen/position/watching: account-keyed session state.
- Professional analytics: deterministic fixture adapter.

## Boundaries

Frontend role checks are presentation boundaries, not authority. Server and RLS permissions remain authoritative. Production preview features must remain behind environment/fixture gates.
