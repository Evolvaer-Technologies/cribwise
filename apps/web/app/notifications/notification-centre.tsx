"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { useAccount } from "../account-session";
import { supabase } from "../../lib/supabase-browser";

const categories = [
  ["listing", "Saved listings"],
  ["property", "Property changes"],
  ["evidence", "Evidence updates"],
  ["financial", "Cost changes"],
  ["community", "Community observations"],
  ["location", "Location updates"],
  ["preference", "Preference updates"],
  ["comparison", "Comparison changes"],
  ["transport", "Transport changes"],
  ["pulse", "Property Pulse updates"],
  ["watching", "Watched property changes"],
  ["group", "Household updates"],
  ["viewing", "Viewing opportunities"],
] as const;
const categorySchema = z.enum(categories.map(([value]) => value) as [string, ...string[]]);
const alertSchema = z.object({
  id: z.uuid(),
  category: categorySchema,
  title: z.string().min(1).max(100),
  summary: z.string().min(1).max(180),
  deep_link: z.enum([
    "/houses", "/compare", "/community", "/budget", "/register", "/my-comparisons", "/notifications", "/my-home",
  ]),
  created_at: z.iso.datetime({ offset: true }),
  occurred_at: z.iso.datetime({ offset: true }),
  read_at: z.iso.datetime({ offset: true }).nullable(),
});
const preferencesSchema = z.object({
  categories: z.array(categorySchema),
  emailEnabled: z.boolean(),
  pushEnabled: z.boolean(),
  emailFrequency: z.enum(["immediate", "daily", "weekly"]),
  quietStart: z.string().nullable(),
  quietEnd: z.string().nullable(),
  timezone: z.string(),
  digestTime: z.string(),
  financialThresholdPercent: z.number().min(1).max(100),
});
const subscriptionSchema = z.object({
  id: z.uuid(),
  status: z.enum(["active", "paused", "expired"]),
  target_type: z.string().optional(),
  profile_id: z.uuid().optional(),
  property_id: z.uuid().nullable().optional(),
  comparison_id: z.string().nullable().optional(),
  expires_at: z.iso.datetime({ offset: true }),
});
type Alert = z.infer<typeof alertSchema>;
type Preferences = z.infer<typeof preferencesSchema>;
type Subscription = z.infer<typeof subscriptionSchema> & { profileSubscription: boolean };
type View = "all" | "unread";

const defaultPreferences: Preferences = {
  categories: categories.map(([value]) => value),
  emailEnabled: false,
  pushEnabled: false,
  emailFrequency: "immediate",
  quietStart: null,
  quietEnd: null,
  timezone: "UTC",
  digestTime: "09:00:00",
  financialThresholdPercent: 10,
};

function timeInput(value: string | null) {
  return value?.slice(0, 5) ?? "";
}

function openDelivery(panel:HTMLDetailsElement|null) {
  if (!panel) return;
  panel.open = true;
  panel.querySelector("summary")?.focus({ preventScroll:true });
  panel.scrollIntoView?.({ block:"start" });
}

export function NotificationCentre() {
  const { profile } = useAccount();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [saved, setSaved] = useState<Preferences>(defaultPreferences);
  const [draft, setDraft] = useState<Preferences>();
  const [feedback, setFeedback] = useState("");
  const preferences = draft ?? saved;
  const settings = useRef<HTMLDetailsElement>(null);
  const categoryPicker = useRef<HTMLDetailsElement>(null);
  const costChanges = useRef<HTMLInputElement>(null);
  const categoryFilter = useRef<HTMLSelectElement>(null);
  const start = timeInput(preferences.quietStart);
  const end = timeInput(preferences.quietEnd);
  const invalidHours = (!!start !== !!end) || (!!start && start === end);
  function setPreferences(change: (current: Preferences) => Preferences) {
    setFeedback("");
    setDraft(change(preferences));
  }
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [category, setCategory] = useState("all");
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>("all");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!profile?.userId) return;
    if (!supabase) {
      setNotice("Notification services are unavailable. Please try again later.");
      return;
    }
    const [alertResult, preferenceResult, subscriptionResult, profileSubscriptionResult] =
      await Promise.all([
        supabase.rpc("list_cribwise_monitor_alerts", { p_limit: 100 }),
        supabase.rpc("get_cribwise_notification_preferences"),
        supabase.rpc("list_cribwise_monitor_subscriptions"),
        supabase.rpc("list_cribwise_monitor_profile_subscriptions"),
      ]);
    const failed = [alertResult, preferenceResult, subscriptionResult, profileSubscriptionResult]
      .find((result) => result.error);
    if (failed?.error) {
      setNotice("Could not load notifications and preferences. Please retry.");
      return;
    }
    const parsedAlerts = z.array(alertSchema).safeParse(alertResult.data);
    const parsedPreferences = preferencesSchema.safeParse(preferenceResult.data);
    const normalSubscriptions = z.array(subscriptionSchema).safeParse(subscriptionResult.data);
    const profileSubscriptions = z.array(subscriptionSchema).safeParse(profileSubscriptionResult.data);
    if (!parsedPreferences.success || !parsedAlerts.success ||
      !normalSubscriptions.success || !profileSubscriptions.success) {
      setNotice("Some notification data could not be displayed safely. Please refresh.");
      return;
    }
    setLoaded(true);
    setAlerts(parsedAlerts.data);
    setSaved(parsedPreferences.data);
    setSubscriptions([
      ...normalSubscriptions.data.map((item) => ({ ...item, profileSubscription: false })),
      ...profileSubscriptions.data.map((item) => ({
        ...item,
        target_type: "profile",
        profileSubscription: true,
      })),
    ]);
  }, [profile?.userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!loaded) return;
    function followReminderLink() {
      if (location.hash === "#delivery-settings") {
        openDelivery(settings.current);
      } else if (location.hash === "#reminders") {
        setView("all");
        setCategory("financial");
        categoryFilter.current?.focus();
      } else if (location.hash === "#cost-changes" && settings.current && categoryPicker.current) {
        settings.current.open = true;
        categoryPicker.current.open = true;
        costChanges.current?.focus();
        costChanges.current?.scrollIntoView?.({ block: "center" });
      }
    }
    followReminderLink();
    window.addEventListener("hashchange", followReminderLink);
    return () => window.removeEventListener("hashchange", followReminderLink);
  }, [loaded]);

  async function savePreferences(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !profile?.userId || busy) return;
    if (!draft || invalidHours) return;
    setBusy(true);
    setNotice("");
    setFeedback("");
    try {
      const { data, error } = await supabase.rpc("set_cribwise_notification_preferences", {
        p_categories: preferences.categories,
        p_email_enabled: preferences.emailEnabled,
        p_push_enabled: preferences.pushEnabled,
        p_email_frequency: preferences.emailFrequency,
        p_quiet_start: preferences.quietStart ? `${preferences.quietStart.slice(0, 5)}:00` : null,
        p_quiet_end: preferences.quietEnd ? `${preferences.quietEnd.slice(0, 5)}:00` : null,
        p_timezone: preferences.timezone,
        p_digest_time: `${preferences.digestTime.slice(0, 5)}:00`,
        p_financial_threshold_percent: preferences.financialThresholdPercent,
      });
      const result = preferencesSchema.safeParse(data);
      if (error || !result.success) throw Error();
      setSaved(result.data);
      setDraft(undefined);
      setFeedback("Notification preferences saved.");
    } catch {
      setFeedback("Could not confirm the save. Check your timezone and connection, then retry.");
      return;
    } finally {
      setBusy(false);
    }
    await load();
  }

  async function markRead(alert: Alert) {
    if (!supabase || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("mark_cribwise_monitor_alert_read", { p_id: alert.id });
    setBusy(false);
    if (error) {
      setNotice("Could not update this notification. It may have expired or access may have changed.");
      return;
    }
    await load();
  }

  async function markAllRead() {
    if (!supabase || busy) return;
    const unread = visibleAlerts.filter((alert) => !alert.read_at);
    if (!unread.length) return;
    setBusy(true);
    setNotice("");
    for (const alert of unread) {
      const { error } = await supabase.rpc("mark_cribwise_monitor_alert_read", { p_id: alert.id });
      if (error) {
        setBusy(false);
        setNotice("Could not mark every notification as read. Please retry.");
        await load();
        return;
      }
    }
    setBusy(false);
    setNotice(category === "all" ? "All notifications marked as read." : "Matching notifications marked as read.");
    await load();
  }

  async function updateSubscription(subscription: Subscription) {
    if (!supabase || busy) return;
    const nextStatus = subscription.status === "active" ? "paused" : "active";
    setBusy(true);
    const { error } = await supabase.rpc(
      subscription.profileSubscription
        ? "set_cribwise_monitor_profile_subscription"
        : "set_cribwise_monitor_subscription",
      { p_id: subscription.id, p_status: nextStatus },
    );
    setBusy(false);
    if (error) {
      setNotice("Could not update this follow. It may have expired or access may have changed.");
      return;
    }
    setNotice(nextStatus === "paused" ? "Monitoring paused." : "Monitoring resumed.");
    await load();
  }

  async function deleteSubscription(subscription: Subscription) {
    if (!supabase || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("delete_cribwise_monitor_subscription", {
      p_id: subscription.id,
    });
    setBusy(false);
    if (error) {
      setNotice("Could not remove this follow.");
      return;
    }
    setNotice("Monitoring removed.");
    await load();
  }

  if (!profile) return <p role="status">Loading…</p>;
  if (!profile.userId) return <section className="inbox-login">
    <h2>Stay up to date</h2>
    <p>Sign in for saved home alerts, cost changes and reminders.</p>
    <Link className="cw-pill blue" href="/login">Log in</Link>
  </section>;

  if (!loaded) return <div>
    <p role="status">{notice || "Loading notifications…"}</p>
    {notice && <button className="cw-pill blue" onClick={() => { setNotice(""); void load(); }}>Retry</button>}
  </div>;

  const matching = alerts.filter(alert => category === "all" || alert.category === category);
  const visibleAlerts = matching.filter(alert => view === "all" || !alert.read_at);
  const unreadCount = matching.filter(alert => !alert.read_at).length;

  return <>
    <div className="inbox-tools">
      <div role="group" aria-label="Read status">
        <button aria-pressed={view === "all"} onClick={() => setView("all")}>All</button>
        <button aria-pressed={view === "unread"} onClick={() => setView("unread")}>{unreadCount} unread</button>
      </div>
      <button className="inbox-settings-link" aria-controls="delivery-settings" onClick={() => {
        openDelivery(settings.current);
      }}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 7h4m6 0h8M3 17h8m6 0h4"/><circle cx="10" cy="7" r="3"/><circle cx="14" cy="17" r="3"/>
        </svg>
        Settings{draft && " · Unsaved"}
      </button>
      <select ref={categoryFilter} aria-label="Filter by category" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="all">All categories</option>
        {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </div>
    {notice && <p className="notification-notice" role="status">{notice}</p>}
    <div className="inbox-layout">
      <section className="notification-feed" aria-labelledby="notification-list-title">
        <div className="notification-section-heading">
          <h2 id="notification-list-title">Your updates</h2>
          <button disabled={busy || !unreadCount} onClick={() => void markAllRead()}>
            {busy ? "Updating…" : category === "all" ? "Mark all read" : "Mark matching read"}
          </button>
        </div>
        {alerts.length === 100 && <p>Showing the latest 100 updates.</p>}
        {visibleAlerts.length ? <ul className="notification-list">
          {visibleAlerts.map((alert) => <li key={alert.id} data-unread={!alert.read_at}>
            <div className="notification-card-heading">
              <span className="notification-category">{categories.find(([key]) => key === alert.category)?.[1]}</span>
              {!alert.read_at && <strong>Unread</strong>}
              <time dateTime={alert.created_at}>{new Date(alert.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</time>
            </div>
            <h3>{alert.title}</h3>
            <p>{alert.summary}</p>
            <div className="notification-actions">
              <Link href={alert.deep_link}>Open update</Link>
              {!alert.read_at && <button type="button" disabled={busy} onClick={() => void markRead(alert)}>
                Mark as read
              </button>}
            </div>
          </li>)}
        </ul> : <p className="notification-empty">
          {category !== "all" ? "No updates match these filters." : view === "unread" ? "You’re all caught up." : "No notifications yet."}
        </p>}
        {!visibleAlerts.length && (category !== "all" || view !== "all") &&
          <button onClick={() => { setCategory("all"); setView("all"); }}>Show all updates</button>}
      </section>
      <div className="inbox-options">
        <details ref={settings} id="delivery-settings" className="notification-section">
          <summary>Delivery and alert preferences</summary>
          <div className="delivery-summary" aria-label="Saved delivery settings" role="group">
            <span><strong>{saved.categories.length}/{categories.length}</strong> Categories</span>
            <span><strong>{saved.emailEnabled ? "On" : "Off"}</strong> Email</span>
          </div>
          <form className="notification-preferences" onSubmit={(event) => void savePreferences(event)}>
            <fieldset disabled={busy} className="delivery-controls">
              <legend>Delivery options</legend>
              <details ref={categoryPicker} className="alert-picker">
                <summary>Alert categories ({preferences.categories.length})</summary>
                <div className="notification-category-grid">
                  {categories.map(([value, label]) => <label key={value}>
                    <input ref={value === "financial" ? costChanges : undefined} type="checkbox" checked={preferences.categories.includes(value)}
                      onChange={(event) => setPreferences((current) => ({
                        ...current,
                        categories: event.target.checked
                          ? [...current.categories, value]
                          : current.categories.filter((item) => item !== value),
                      }))} />
                    {label}
                  </label>)}
                </div>
                <small>Unselected categories are hidden here and excluded from email delivery. Existing monitoring remains active.</small>
              </details>
              <div className="notification-setting-grid">
                <label className="notification-check">
                  <input type="checkbox" checked={preferences.emailEnabled}
                    onChange={(event) => setPreferences((current) => ({ ...current, emailEnabled: event.target.checked }))} />
                  Send email notifications
                </label>
                <label className="notification-check">
                  <input type="checkbox" checked={preferences.pushEnabled}
                    onChange={(event) => setPreferences((current) => ({ ...current, pushEnabled: event.target.checked }))} />
                  Allow push when a supported mobile device is registered
                </label>
                {preferences.emailEnabled && <label>Email frequency
                  <select value={preferences.emailFrequency}
                    onChange={(event) => setPreferences((current) => ({
                      ...current,
                      emailFrequency: event.target.value as Preferences["emailFrequency"],
                    }))}>
                    <option value="immediate">Immediate, with a five-minute cooldown</option>
                    <option value="daily">Daily digest</option>
                    <option value="weekly">Weekly digest</option>
                  </select>
                </label>}
                <label>Quiet hours start
                  <input type="time" value={timeInput(preferences.quietStart)}
                    onChange={(event) => setPreferences((current) => ({ ...current, quietStart: event.target.value || null }))} />
                </label>
                <label>Quiet hours end
                  <input type="time" value={timeInput(preferences.quietEnd)}
                    onChange={(event) => setPreferences((current) => ({ ...current, quietEnd: event.target.value || null }))} />
                </label>
                {invalidHours && <small role="alert">Choose different start and end times, or clear both.</small>}
                <label>Timezone
                  <input maxLength={80} value={preferences.timezone}
                    onChange={(event) => setPreferences((current) => ({ ...current, timezone: event.target.value }))} />
                </label>
                {preferences.emailEnabled && preferences.emailFrequency !== "immediate" && <label>Digest delivery time
                  <input type="time" value={timeInput(preferences.digestTime)}
                    onChange={(event) => setPreferences((current) => ({ ...current, digestTime: event.target.value || "09:00" }))} />
                </label>}
                <label>Minimum cost change to notify (%)
                  <input type="number" min={1} max={100} step={1}
                    value={preferences.financialThresholdPercent}
                    onChange={(event) => setPreferences((current) => ({
                      ...current, financialThresholdPercent: Number(event.target.value),
                    }))} />
                </label>
              </div>
              <p className="notification-push-note">
                Push delivery is currently unavailable.
              </p>
            </fieldset>
            {feedback && <p role="status">{feedback}</p>}
            <div className="delivery-actions">
              <button className="button" type="submit" disabled={busy || !draft || invalidHours}>Save preferences</button>
              {draft && <button type="button" disabled={busy} onClick={() => {
                setDraft(undefined);
                setFeedback("Changes discarded.");
              }}>Discard</button>}
            </div>
          </form>
        </details>

        <details className="notification-section">
          <summary>Monitoring ({subscriptions.length})</summary>
          <p>Pause or remove the properties, comparisons and profiles you follow.</p>
          {subscriptions.length ? <ul className="notification-subscriptions">
            {subscriptions.map((subscription) => <li key={subscription.id}>
              <div>
                <strong>{subscription.profileSubscription ? "Housing profile" : subscription.target_type ?? "Saved search"}</strong>
                <span>{subscription.status} · expires {new Date(subscription.expires_at).toLocaleDateString()}</span>
              </div>
              <div className="notification-actions">
                {subscription.status !== "expired" && <button type="button" disabled={busy}
                  onClick={() => void updateSubscription(subscription)}>
                  {subscription.status === "active" ? "Pause" : "Resume"}
                </button>}
                <button type="button" disabled={busy} onClick={() => void deleteSubscription(subscription)}>
                  Remove
                </button>
              </div>
            </li>)}
          </ul> : <p className="notification-empty">You’re not following any monitored items.</p>}
        </details>
      </div>
    </div>
  </>;
}
