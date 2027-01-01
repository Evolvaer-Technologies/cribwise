// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { homesDirectory, homesEnabled } from "@/lib/server/homes";
import { locationMatches } from "@/app/houses/discovery";
import { HomeGallery } from "@/app/houses/home-gallery";
import { Characteristics, RentalOffers, Facts, PassportSections } from "@/app/houses/passport-view";
import { catalog } from "@/app/houses/catalog";
import type { PropertyPassport } from "@evolvaer/contracts";

const id = "00000000-0000-4000-8000-000000000405";
const passport: PropertyPassport = {
  canonicalId: id,
  identity: {
    id,
    level: "room",
    physicalType: "room",
    occupancy: "shared_room",
    verification: "unverified",
    freshness: "unknown",
    source: "canonical_record",
    confidence: null,
  },
  section: "passport",
  facts: [],
  offers: [],
  insights: [],
  history: [],
  missing: [],
  nextOffset: null,
  moreOffers: false,
  moreInsights: false,
};
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});
test("default off, explicit public catalogue directory only", () => {
  vi.stubEnv("KRIBWISE_HOMES_PASSPORT", "");
  const row = { listingId: id, address: "16 Example Lane", postcode: "ZZ1 1ZZ" };
  vi.stubEnv("KRIBWISE_HOMES_DIRECTORY", JSON.stringify([row]));
  expect(homesEnabled()).toBe(false);
  expect(homesDirectory()).toEqual([]);
  vi.stubEnv("KRIBWISE_HOMES_PASSPORT", "1");
  const [entry] = homesDirectory();
  expect(locationMatches("16 example lane", undefined, entry)).toBe(true);
  expect(locationMatches("zz11zz", undefined, entry)).toBe(true);
  expect(locationMatches("zz12zz", undefined, entry)).toBe(false);
  for (const extra of [
    { ownerId: id },
    {
      photos: [
        {
          src: "https://unapproved.invalid/image.png",
          permission: "approved",
          alt: "Test",
          credit: "Test",
        },
      ],
    },
    { photos: [{ src: "/homes-media/a.jpg" }] },
  ]) {
    vi.stubEnv("KRIBWISE_HOMES_DIRECTORY", JSON.stringify([{ ...row, ...extra }]));
    expect(homesDirectory()).toEqual([]);
  }
});
test("gallery credits and failed image fallback", () => {
  render(
    <HomeGallery
      demo={false}
      photos={[
        {
          src: "/homes-media/a.jpg",
          permission: "approved",
          credit: "Fixture photographer",
          alt: "Front garden",
        },
      ]}
    />,
  );
  expect(screen.getByText("Fixture photographer")).toBeTruthy();
  fireEvent.error(screen.getByAltText("Front garden"));
  expect(screen.getByText("Photo unavailable")).toBeTruthy();
});
test("building attributes never become room characteristics", () => {
  const attributes = {
    propertyId: id,
    characteristics: { target: { id, level: "building" as const }, parking: "Garage" },
  };
  const view = render(<Characteristics entry={attributes} data={passport} />);
  fireEvent.click(screen.getByText("Property characteristics"));
  expect(screen.queryByText("Garage")).toBeNull();
  view.rerender(
    <Characteristics
      entry={{
        ...attributes,
        characteristics: { ...attributes.characteristics, target: { id, level: "room" } },
      }}
      data={passport}
    />,
  );
  expect(screen.getByText("Garage")).toBeTruthy();
});
test("preserve listing rent, unknown deposit and separate per-room monthly offer", () => {
  render(
    <RentalOffers
      home={{ ...catalog[0], deposit: null }}
      data={{
        ...passport,
        offers: [
          {
            id,
            priceStatus: "known",
            minorUnits: 101235,
            currency: "GBP",
            period: "month",
            basis: "room",
            bills: "partial",
            source: "advertised",
            offerType: "private_room",
            expiresAt: null,
            verification: "unverified",
            freshness: "unknown",
            confidence: null,
          },
        ],
      }}
    />,
  );
  expect(screen.getByText("£142 per week")).toBeTruthy();
  expect(screen.getByText("£1,012.35 per month · Per room")).toBeTruthy();
  expect(screen.getByText("Bills · partial")).toBeTruthy();
  expect(screen.getByText("Deposit").nextElementSibling?.textContent).toBe("Unavailable");
});
test("historical values retain dispute, freshness and date", () => {
  render(
    <Facts
      items={[
        {
          attribute: "rental_price",
          id,
          revision: 1,
          source: "listing",
          status: "known",
          value: { currency: "GBP", minorUnits: 19500 },
          verification: "disputed",
          retrievedAt: "2025-01-01T00:00:00Z",
          effectiveFrom: null,
          observedAt: null,
          expiresAt: null,
          confidence: null,
          dimension: null,
          freshness: "stale",
        },
      ]}
    />,
  );
  expect(screen.getByText(/Recorded rent · £195/)).toBeTruthy();
  const source = screen.getByText("Retrieved 2025-01-01").parentElement!;
  expect(Array.from(source.querySelectorAll("[data-caution=true]"), el => el.textContent))
    .toEqual(["disputed", "stale"]);
});

test("passport previews distinguish loading, failed and missing records", () => {
  const view = render(<PassportSections facts={[]} loading />);
  expect(screen.getAllByText("Checking records…")).toHaveLength(5);
  view.rerender(<PassportSections facts={[]} failed />);
  expect(screen.getAllByText("Records unavailable")).toHaveLength(5);
  view.rerender(<PassportSections facts={[]} />);
  expect(screen.getByText("Band and charge unknown")).toBeTruthy();
  expect(screen.getByText("Broadband and mobile coverage unknown")).toBeTruthy();
  expect(screen.getByText("No local records reported")).toBeTruthy();
  fireEvent.click(screen.getByText("Connectivity"));
  expect(screen.getByText(/test your mobile signal indoors/)).toBeTruthy();
});

test("passport previews preserve warnings and keep unverified claims out of summaries", () => {
  const fact: PropertyPassport["facts"][number] = {
    attribute: "broadband", id, revision: 1, source: "community", status: "known",
    value: "Unverified speed claim", verification: "disputed", freshness: "stale",
    retrievedAt: "2025-01-01T00:00:00Z", effectiveFrom: null, observedAt: null,
    expiresAt: null, confidence: null, dimension: null,
  };
  const view = render(<PassportSections facts={[fact]} />);
  expect(screen.getAllByText("Disputed · Outdated")).toHaveLength(2);
  view.rerender(<PassportSections facts={[{ ...fact, verification: "unverified", freshness: "unknown" }]} />);
  expect(screen.getAllByText("Reported · broadband")).toHaveLength(2);
  for (const summary of view.container.querySelectorAll("summary")) {
    expect(summary.textContent).not.toContain("Unverified speed claim");
  }
});

test("rental actions distinguish examples, published listings and unavailable records", () => {
  const listingUrl = "https://example.invalid/listing";
  const home = { ...catalog[0], listingUrl, deposit: 0 };
  const view = render(<RentalOffers home={home} />);
  expect(screen.getByText("Example only · Not for rent")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText("Deposit").nextElementSibling?.textContent).toBe("£0");
  view.rerender(<RentalOffers home={{ ...home, origin: "published_listing" }} />);
  expect(screen.getByRole("link", { name: /Check listing on/ }).getAttribute("href")).toBe(listingUrl);
  expect(screen.getByText("Availability unconfirmed")).toBeTruthy();
  view.rerender(<RentalOffers loading />);
  expect(screen.getByText("Checking rental offers…")).toBeTruthy();
  view.rerender(<RentalOffers data={null} />);
  expect(screen.getByText("Rental records unavailable.")).toBeTruthy();
  expect(screen.queryByText("No current rental offer is recorded.")).toBeNull();
});

test("Pulse preview opens only catalogue examples with live passports disabled", async () => {
  const {default: PropertyPage} = await import("@/app/houses/[homeId]/page");
  const page = (homeId: string) => PropertyPage({params:Promise.resolve({homeId})});
  vi.stubEnv("KRIBWISE_HOMES_PASSPORT", "");
  vi.stubEnv("NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW", "fixture");
  await expect(page("demo-oak")).resolves.toBeTruthy();
  await expect(page("demo-unknown")).rejects.toThrow(/404/);
  await expect(page(id)).rejects.toThrow(/404/);
  vi.stubEnv("NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW", "off");
  await expect(page("demo-oak")).rejects.toThrow(/404/);
});
