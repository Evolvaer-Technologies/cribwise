"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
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

export function NotificationCentre() {
  const { profile } = useAccount();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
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
    setAlerts(parsedAlerts.data);
    setPreferences(parsedPreferences.data);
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

  async function savePreferences(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !profile?.userId || busy) return;
    setBusy(true);
    setNotice("");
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
    setBusy(false);
    if (error || !preferencesSchema.safeParse(data).success) {
      setNotice("Could not save notification preferences. Check the quiet hours and timezone.");
      return;
    }
    setPreferences(preferencesSchema.parse(data));
    setNotice("Notification preferences saved.");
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
    const unread = alerts.filter((alert) => !alert.read_at);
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
    setNotice("All notifications marked as read.");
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

  if (!profile?.userId) {
    return <main className="notification-signed-out">
      <section className="notification-signin-hero">
        <div>
          <p className="notification-kicker">Your account</p>
          <h1>Stay current on the homes that matter.</h1>
          <p>Sign in to follow properties, comparisons and housing profiles, then manage every update in one private inbox.</p>
        </div>
        <Link className="button notification-signin-button" href="/login">Log in</Link>
      </section>
      <section className="notification-signin-grid" aria-label="Notification benefits">
        <article>
          <span>01</span>
          <h2>Follow your shortlist</h2>
          <p>Keep housing changes, evidence updates and cost changes together.</p>
        </article>
        <article>
          <span>02</span>
          <h2>Choose what matters</h2>
          <p>Set categories, quiet hours and delivery preferences for your account.</p>
        </article>
        <article>
          <span>03</span>
          <h2>Control monitoring</h2>
          <p>Pause or remove any property, comparison or profile follow at any time.</p>
        </article>
      </section>
    </main>;
  }

  const visibleAlerts = alerts.filter((alert) => view === "all" || !alert.read_at);
  const unreadCount = alerts.filter((item) => !item.read_at).length;
  return <div className="notification-page">
    <aside className="notification-rail" aria-label="Account sections">
      <p className="notification-rail-label">Account</p>
      <nav>
        <Link href="/profile">Profile</Link>
        <Link href="/my-comparisons">Comparisons</Link>
        <Link href="/notifications" aria-current="page">Notifications <span>{unreadCount}</span></Link>
        <Link href="/saved">Saved homes</Link>
      </nav>
    </aside>
    <header className="notification-heading">
      <div>
        <p className="notification-kicker">Personal housing updates</p>
        <h1>Notifications</h1>
        <p>Alerts remain private to your account. Links only open supported Kribwise sections.</p>
      </div>
      <div className="notification-heading-actions">
        <span className="notification-unread" aria-label={`${alerts.filter((item) => !item.read_at).length} unread`}>
          {alerts.filter((item) => !item.read_at).length} unread
        </span>
        <button type="button" className="notification-mark-all" disabled={busy || !alerts.some((item) => !item.read_at)}
          onClick={() => void markAllRead()}>
          {busy ? "Updating…" : "Mark all read"}
        </button>
      </div>
    </header>
    {notice && <p className="notification-notice" role="status">{notice}</p>}

    <section className="notification-section notification-feed" aria-labelledby="notification-list-title">
      <div className="notification-section-heading">
        <h2 id="notification-list-title">Your updates</h2>
        <label>Show
          <select value={view} onChange={(event) => setView(event.target.value as View)}>
            <option value="all">All notifications</option>
            <option value="unread">Unread only</option>
          </select>
        </label>
      </div>
      {visibleAlerts.length ? <ul className="notification-list">
        {visibleAlerts.map((alert) => <li key={alert.id} data-unread={!alert.read_at}>
          <div className="notification-card-heading">
            <span className="notification-category">{alert.category.replaceAll("_", " ")}</span>
            <time dateTime={alert.created_at}>{new Date(alert.created_at).toLocaleString()}</time>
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
        {view === "unread" ? "You’re all caught up." : "No notifications yet. Follow a property, comparison or housing profile to get relevant updates."}
      </p>}
    </section>

    <section className="notification-section notification-settings" aria-labelledby="notification-preferences-title">
      <h2 id="notification-preferences-title">Delivery and alert preferences</h2>
      <p>In-app updates are available here. Email is optional and off until you enable it.</p>
      <form className="notification-preferences" onSubmit={(event) => void savePreferences(event)}>
        <fieldset>
          <legend>Alert categories</legend>
          <div className="notification-category-grid">
            {categories.map(([value, label]) => <label key={value}>
              <input type="checkbox" checked={preferences.categories.includes(value)}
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
        </fieldset>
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
          <label>Email frequency
            <select value={preferences.emailFrequency}
              onChange={(event) => setPreferences((current) => ({
                ...current,
                emailFrequency: event.target.value as Preferences["emailFrequency"],
              }))}>
              <option value="immediate">Immediate, with a five-minute cooldown</option>
              <option value="daily">Daily digest</option>
              <option value="weekly">Weekly digest</option>
            </select>
          </label>
          <label>Quiet hours start
            <input type="time" value={timeInput(preferences.quietStart)}
              onChange={(event) => setPreferences((current) => ({ ...current, quietStart: event.target.value || null }))} />
          </label>
          <label>Quiet hours end
            <input type="time" value={timeInput(preferences.quietEnd)}
              onChange={(event) => setPreferences((current) => ({ ...current, quietEnd: event.target.value || null }))} />
          </label>
          <label>Timezone
            <input maxLength={80} value={preferences.timezone}
              onChange={(event) => setPreferences((current) => ({ ...current, timezone: event.target.value }))} />
          </label>
          <label>Digest delivery time
            <input type="time" value={timeInput(preferences.digestTime)}
              onChange={(event) => setPreferences((current) => ({ ...current, digestTime: event.target.value || "09:00" }))} />
          </label>
          <label>Minimum cost change to notify (%)
            <input type="number" min={1} max={100} step={1}
              value={preferences.financialThresholdPercent}
              onChange={(event) => setPreferences((current) => ({
                ...current, financialThresholdPercent: Number(event.target.value),
              }))} />
          </label>
        </div>
        <p className="notification-push-note">
          Push delivery is not active yet because no mobile client/provider is connected. This preference will not trigger push delivery by itself.
        </p>
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save preferences"}
        </button>
      </form>
    </section>

    <section className="notification-section notification-monitoring" aria-labelledby="monitoring-title">
      <h2 id="monitoring-title">Monitoring</h2>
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
    </section>
  </div>;
}
