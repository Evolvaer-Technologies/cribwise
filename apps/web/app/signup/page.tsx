import { redirect } from "next/navigation";
import { accountUrl, type AccountProps } from "../account/account-page";

export default async function SignupPage({ searchParams }: AccountProps) {
  redirect(accountUrl(false, (await searchParams).invite));
}
