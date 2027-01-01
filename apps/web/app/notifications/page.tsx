import { ViewingReminders } from "./viewing-reminders";
import { SiteFooter } from "../site-frame";
import { Decisions } from "../community/decisions";
import { NotificationCentre } from "./notification-centre";
import "./notifications.css";
import { PropertyWatchPreview } from "../property-watching";

export const metadata = { title: "Notifications", robots: { index: false, follow: false } };

export default function NotificationsPage() {
  return <div className="landing cw-home">
    <div className="cw-wrap inbox">
      <header className="inbox-banner">
        <div><p className="cw-kicker">Private inbox</p><h1>Notifications</h1></div>
        <svg viewBox="0 0 140 112" aria-hidden="true">
          <circle cx="70" cy="56" r="52" fill="var(--blue)" />
          <g transform="rotate(12 70 56)" fill="var(--yellow)">
            <circle cx="70" cy="83" r="10"/>
            <path d="M37 78Q33 75 40 68Q46 63 46 46A24 24 0 0 1 94 46Q94 62 100 68Q107 75 103 78Z"/>
          </g>
          <circle cx="99" cy="26" r="14" fill="var(--pink)" stroke="var(--ink)" strokeWidth="4"/>
          <path d="M22 30l-8-9m9 20L9 39m101 42 13 5" stroke="white" strokeWidth="4" strokeLinecap="round"/>
        </svg>
      </header>
      <ViewingReminders />
      <Decisions />
      <PropertyWatchPreview />
      <NotificationCentre />
    </div>
    <SiteFooter />
  </div>;
}
