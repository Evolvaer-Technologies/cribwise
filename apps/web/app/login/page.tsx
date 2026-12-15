import { AccountPage, type AccountProps } from "../account/account-page";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: AccountProps) {
  return <AccountPage mode="login" invite={(await searchParams).invite} />;
}
