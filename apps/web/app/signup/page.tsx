import { AccountPage, type AccountProps } from "../account/account-page";

export const metadata = { title: "Sign up" };

export default async function SignupPage({ searchParams }: AccountProps) {
  const { invite } = await searchParams;
  return <AccountPage login={false} invite={invite} />;
}
