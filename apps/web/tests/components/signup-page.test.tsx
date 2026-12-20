import { expect, test } from "vitest";
import SignupPage from "@/app/signup/page";
import { AccountPage } from "@/app/account/account-page";

test.each([undefined, "group-invite"])("Join renders signup directly with invite %s", async invite => {
  const page = await SignupPage({ searchParams: Promise.resolve({ invite }) });
  expect(page.type).toBe(AccountPage);
  expect(page.props).toMatchObject({ login: false, invite });
});
