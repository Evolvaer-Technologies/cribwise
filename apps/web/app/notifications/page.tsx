import { Decisions } from "../community/decisions";
import { NotificationCentre } from "./notification-centre";
import "./notifications.css";

export const metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return <><Decisions /><NotificationCentre /></>;
}
