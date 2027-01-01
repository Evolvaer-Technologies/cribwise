# Feature flag inventory

| Flag | Scope | Default/enable condition |
|---|---|---|
| `NEXT_PUBLIC_LIVING_ENABLED` | Living/My Home | Explicit `"true"` |
| `NEXT_PUBLIC_RELOCATION_ENABLED` | Relocation | Explicit `"true"` |
| `NEXT_PUBLIC_PARTNERS_ENABLED` | Partner services | Explicit `"true"` |
| `NEXT_PUBLIC_TRUE_COST_ENABLED` | True Cost | Explicit `"true"` |
| `NEXT_PUBLIC_INTENT_PREVIEW` | Housing intentions | Development or fixture |
| `NEXT_PUBLIC_PULSE_STUDIO` | Pulse Studio | Development or fixture |
| `NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW` | Property Pulse preview | Development or fixture |
| `NEXT_PUBLIC_PROPERTY_WATCHING_PREVIEW` | Watching preview | Development or fixture |
| `NEXT_PUBLIC_PROPERTY_WATCHING_REAL` | Phase 09D live property watching RPC | Explicit `"fixture"`; remains unset until staging |
| `NEXT_PUBLIC_PULSE_PROPERTY_REAL` | Phase 09D live property detail Pulse RPC | Explicit `"fixture"`; remains unset until staging |
| `NEXT_PUBLIC_PULSE_DISCOVERY` | Pulse Discovery | Development or fixture |
| `NEXT_PUBLIC_INTENT_REAL` | Phase 09C live Housing Intent RPC | Explicit `"fixture"`; remains unset until staging |
| `NEXT_PUBLIC_PULSE_REAL_DISCOVERY` | Phase 09C live Pulse matching RPC | Explicit `"fixture"`; remains unset until staging |
| `NEXT_PUBLIC_PROFESSIONAL_ANALYTICS` | Professional analytics | Development or fixture |
| `NEXT_PUBLIC_PROFESSIONAL_ANALYTICS_REAL` | Phase 09F live professional analytics and demand RPC | Explicit `"fixture"`; remains unset until staging |
| `NEXT_PUBLIC_GROWTH_ENABLED` | Growth event collection | Explicit `"true"` plus server opt-in |
| `KRIBWISE_ADMIN_ENABLED` | Staff console | Explicit `"true"` |
| `KRIBWISE_PARTNER_EVENTS_ENABLED` | Partner event endpoint | Explicit `"true"` |

All preview features remain unapproved for ordinary production unless separately configured and reviewed.
