import { Setup } from "./setup";
import "./onboarding.css";

export const metadata = { title: "Get started", robots: { index: false } };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const step = Number((await searchParams).step);
  return <Setup start={[2, 3, 4].includes(step) ? step : 1} />;
}
