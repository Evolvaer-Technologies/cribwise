import { notFound } from "next/navigation";
import { MyHome } from "./workspace";

export const metadata = { title: "My Home", robots: { index: false, follow: false } };

export default function HomePage() {
  if (process.env.NEXT_PUBLIC_LIVING_ENABLED !== "true") notFound();
  return <MyHome />;
}
