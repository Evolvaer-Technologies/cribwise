import { afterEach, expect, test, vi } from "vitest";
import NewProfessionalListing from "@/app/professional-listings/new/page";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); } }));
afterEach(() => vi.unstubAllEnvs());

test("the preview route is unavailable unless explicitly enabled", () => {
  vi.stubEnv("NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED", "false");
  expect(() => NewProfessionalListing()).toThrow("not found");
  vi.stubEnv("NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED", "true");
  expect(NewProfessionalListing()).toBeTruthy();
});
