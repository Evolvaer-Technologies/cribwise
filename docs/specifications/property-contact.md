# Property messages, calls and viewings

## Web walkthrough

Development mode or NEXT_PUBLIC_VIEWINGS_PREVIEW=fixture enables the in-memory preview. The example passport must also be enabled. The isolated browser test build enables both. Leave the viewing flag unset in production.

Open /houses/demo-oak. Send an example message, switch the preview perspective and reply. Request a future local time, follow My viewings in the same tab and switch to Landlord / agent to confirm or decline. Either side can cancel a confirmed time. The switch changes the example perspective only. The current appointment and messages are keyed by example listing and discarded on refresh or account change. No calls, notifications, analytics events or bookings leave this preview. Use synthetic text only.

## Contact shortcuts

On example Homes cards, Saved property updates and synthetic Pulse cards or viewers, choose Message or Viewing to open the contact panel in place. Call is available inside the panel. Escape returns focus to the shortcut. Pulse stays paused until resumed. The main menu opens Messages & viewings. Use in-app navigation in the same tab to keep the preview state. No contact buttons are added to published listing cards.

## Inbox and calendar

On /viewings, Inbox lists each contacted example home with the latest message. Calendar shows the current appointment per property in local time. Highlighted dates filter the agenda. Select the same date again to clear it. Upcoming includes pending requests and confirmed visits. Past excludes declined and cancelled visits. A new request replaces the previous appointment for that home. The preview perspective follows you between example conversations in the same account session.

## Availability and rescheduling

In the Viewing panel, switch to Landlord / agent and open Manage availability. Suggested local start times are optional and scoped to one example property. Removing one leaves existing requests intact. Renters can also enter a different time.

After confirmation, either participant can suggest another time. The calendar retains the confirmed appointment until the other participant accepts. The proposer can withdraw, the recipient can keep the original and cancellation clears the proposal. A proposal lapses when either time passes. The calendar and viewing panel show a reminder during the last 24 hours before a confirmed visit. These indicators refresh while the preview is open and do not schedule background notifications.

## Before real accounts can communicate

- Resolve the professional from an active, published listing and verified representation on the server. Recheck on each operation, including notification opens. Account type alone grants no access. Reject unavailable listings, revoked representatives and unrelated accounts.
- Store one private conversation per renter, representation and listing. Authorise both participants with RLS. Never transfer old conversations to a new representative. Implement blocking, reporting, rate limits, bounded messages, retention and deletion. Exclude message bodies and phone numbers from logs and notification previews.
- Agree on masked calling or explicitly opted-in business phone numbers. Authorise each connection. Never infer a telephone number from uploaded material.
- Let professionals publish available intervals. Store UTC instants and the property's time zone. Validate availability and reserve atomically with overlap protection, idempotency keys and revision checks. Distinguish request, confirmation, decline, cancellation and expiry. Keep a history. Sync the same booking into both calendars and the existing notification infrastructure.
- Keep migration 099 private mobile viewing notes separate. Emit analytics only for real accepted events. Test unrelated users, concurrent booking, double submission, access revocation, time changes and delivery failures with isolated accounts before enabling real actions.
