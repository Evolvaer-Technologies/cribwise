import { AccountPage, type AccountProps } from "../account/account-page";

export const metadata = { title: "Create your account" };

export default async function SignupPage({ searchParams }: AccountProps) {
  return <AccountPage mode="signup" invite={(await searchParams).invite} />;
}
