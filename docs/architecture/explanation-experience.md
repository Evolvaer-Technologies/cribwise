# Explanation experience

## KW-705 · Contextual interface

Homes, Compare, Budget, Groups and Community include guidance with a short summary, a native disclosure and an ExplainThis evidence drawer. The drawer shows the inputs behind the explanation, uncertainties when available and questions to ask. Escape closes it and restores keyboard focus.

On a home with a property ID or a private account comparison, choose a topic and select **Check evidence**. This calls the [grounded explanation endpoint](grounded-explanations.md) using the current session. The server rechecks access on each request. AI prioritisation is opt-in. Guest drafts, demos, group snapshots and community posts do not become authorised property records. Their local guidance can explain the displayed inputs but cannot verify them. Unknown jurisdiction can prevent a reviewed definition from appearing.

## KW-706 · Personalisation

**Personalise this explanation** works without an account. Every field is optional. Household and priority choices select prompts. Weekly housing limits use the rent and bills totals where available on Compare and Budget. Elsewhere the panel gives a monthly equivalent using the shared period converter. Travel assumes one return journey per commuting day at the entered price. It excludes passes, irregular trips and changes in fares. A missing fare stays unknown. These estimates do not establish affordability.

Settings are component state. They are omitted from feedback, browser storage and provider requests. Closing the disclosure preserves them until the component unmounts or the user selects **Clear personal details**.

## KW-707 · Review procedure

Apply migration 011 after the earlier migrations before enabling persistent feedback. Signed-in submissions record the account, area, topic, optional target ID, version, mode, reason and optional comment. The app does not attach the raw explanation, source text or personalisation inputs. Guest comments remain in the current component and are never automatically submitted. Direct client inserts cannot set reviewer fields. Owner-only read access and account deletion cascades apply.

Use [the review script](../../infra/review/explanation-feedback.sql) from a trusted operator session with database access. Run it with no variables to list open reports. Treat notes and target IDs as untrusted. Reproduce the reported behaviour using authorised records, check source dates and calculation versions, and obtain the appropriate editorial review before issuing a correction. Reports have no effect on the property passport, knowledge approval, model inputs or prices.

Examples for an already configured psql connection follow.

```sh
psql -f infra/review/explanation-feedback.sql
psql -v report_id="$ID" -v decision=reviewed -f infra/review/explanation-feedback.sql
psql -v report_id="$ID" -v correction="Check the revised bill coverage in the current offer." -f infra/review/explanation-feedback.sql
```

Use decision=dismissed for an unsupported pending report. A reviewed report can subsequently receive a correction. A correction is a reply visible only to that reporter through **Check my reports** in the same context. Fix mistakes in the upstream source or versioned guide separately. **Regenerate** rebuilds from the current page details or re-fetches authorised context. It can produce the same explanation when underlying evidence has not changed. The review script requires an operator, and the queue has no automatic notification service.
