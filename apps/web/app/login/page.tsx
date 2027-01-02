import { AccountPage, type AccountProps } from "../account/account-page";

export const metadata = { title: "Log in or sign up" };

export default async function LoginPage({ searchParams }: AccountProps) {
  const { mode, invite } = await searchParams;
  return <AccountPage login={mode !== "signup"} invite={invite} resumeSetup={mode === "onboarding"} />;
}
