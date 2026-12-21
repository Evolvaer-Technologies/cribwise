import { supabase } from "./supabase-browser";
import type { HousingProfile } from "./housing-preferences";
import type { HousingFeedbackEvent } from "./housing-intelligence";

type FeedbackWrite = Omit<HousingFeedbackEvent, "eventType"> & {
  eventType: HousingFeedbackEvent["eventType"];
};

export async function recordHousingFeedback(
  accountId: string | null,
  profile: HousingProfile,
  event: FeedbackWrite,
): Promise<boolean> {
  if (!profile.feedbackProcessingAllowed || !accountId) return false;
  if (!supabase) throw new Error("Private feedback storage is unavailable.");
  if (event.observedArea !== null && event.observedArea.trim().length > 200)
    throw new Error("The listing area is too long to save as feedback.");
  if (event.observedWeeklyRentMinor !== null &&
      (!Number.isSafeInteger(event.observedWeeklyRentMinor) || event.observedWeeklyRentMinor < 0 ||
        event.observedWeeklyRentMinor > 1_000_000_000))
    throw new Error("The listing rent is outside the supported feedback range.");
  const { error } = await supabase.from("cribwise_housing_feedback_events").insert({
    account_id: accountId,
    profile_id: profile.id,
    profile_version: profile.version,
    event_type: event.eventType,
    subject_listing_id: event.listingId,
    reason: event.reason,
    observed_weekly_rent_minor: event.observedWeeklyRentMinor,
    observed_area: event.observedArea?.trim() || null,
    useful: event.useful,
    suggestion_key: event.suggestionKey,
  });
  if (error) throw error;
  return true;
}
