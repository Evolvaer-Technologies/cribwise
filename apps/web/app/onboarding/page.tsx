import { Welcome } from "./welcome";
import { Setup } from "./setup";
import "./onboarding.css";

export const metadata = { title: "Get started", robots: { index: false } };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string; goal?: string }> }) {
  const { step: requested, goal } = await searchParams;
  if (!requested) return <Welcome goal={goal} living={process.env.NEXT_PUBLIC_LIVING_ENABLED === "true"} />;
  const step = Number(requested);
  return <Setup start={[2, 3, 4].includes(step) ? step : 1} />;
}
