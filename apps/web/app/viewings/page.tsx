import { notFound } from "next/navigation";
import { previewEnabled } from "./model";
import { ViewingInbox } from "./preview";

export const metadata = { title: "Messages and viewings", robots: { index: false, follow: false } };

export default function ViewingsPage() {
  if (!previewEnabled) notFound();
  return <ViewingInbox />;
}
