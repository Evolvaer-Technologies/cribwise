// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Portfolio } from "@/app/account/portfolio";
import { claimHistory, claimStates } from "@/app/account/claim-summary";
import { publishedListings } from "@/app/profile/verification-listings";

vi.mock("@/app/profile/verification-listings", async original => ({ ...await original<object>(), publishedListings: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const records = claimStates.map((status, index) => ({
  listingId: "abcdef01-0000-4000-8000-00000000000" + index, status, reviewedAt: null,
}));
const home = { id: records[1].listingId, name: "Orchard", area: "Chester", move: "Jan 2027",
  source: "OpenRent", beds: 2, weeks: 44, published: true, listing_url: "https://fixture.invalid" };

test("agent sees claim states even when the published record is missing", async () => {
  vi.mocked(publishedListings).mockResolvedValue([home]);
  render(<Portfolio records={records} agent passports />);
  expect(screen.getByText("Claims for represented listings")).toBeTruthy();
  expect(screen.getByText(/Loading public/)).toBeTruthy();
  await screen.findByText("Orchard");
  expect(screen.getAllByText("Listing unavailable")).toHaveLength(3);
  expect(screen.getAllByText("Availability unconfirmed")).toHaveLength(4);
  expect(screen.getByRole("link").getAttribute("href")).toBe("/houses/" + home.id);
  const recordFilter = screen.getByLabelText("Public listing record");
  fireEvent.change(recordFilter,{target:{value:"missing"}});
  expect(screen.getAllByRole("article")).toHaveLength(3);
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.change(recordFilter,{target:{value:"found"}});
  expect(screen.getAllByRole("article")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button",{name:"Reset filters"}));
  for (const state of claimStates) {
    fireEvent.change(screen.getByLabelText("Claim status"), { target: { value: state } });
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByText("Claim · " + state)).toBeTruthy();
  }
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Chester" } });
  expect(screen.getByText("No matching claims")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Claim status"), { target: { value: "" } });
  expect(screen.getAllByRole("article")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button",{name:"Reset filters"}));
  expect(screen.getAllByRole("article")).toHaveLength(4);
});

test("failed lookup preserves landlord history and retries with Passport disabled", async () => {
  vi.mocked(publishedListings).mockRejectedValueOnce(Error()).mockResolvedValue([home]);
  render(<Portfolio records={records} agent={false} passports={false} />);
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Public listing record").hasAttribute("disabled")).toBe(true);
  expect(screen.getByText("Claims for your listings")).toBeTruthy();
  expect(screen.queryByText("Listing unavailable")).toBeNull();
  expect(screen.getByText("Claim · rejected")).toBeTruthy();
  fireEvent.click(screen.getByText("Retry listings"));
  expect((await screen.findByRole("link")).getAttribute("href")).toBe(home.listing_url);
});

test("history retains only approved fields and rejects duplicate claims", () => {
  expect(claimHistory({ claims: [{ ...records[0], evidence: "private" }] })?.records).toEqual([records[0]]);
  expect(claimHistory({ claims: [records[0], records[0]] })).toBeNull();
  expect(claimHistory({ claims: [] })?.records).toEqual([]);
});

test("portfolio covers only load public HTTPS photos and fall back on error", async () => {
  vi.mocked(publishedListings).mockResolvedValue([
    {...home,image_url:"https://fixture.invalid/home.png"},
    {...home,id:records[0].listingId,name:"Other",image_url:"https://private:secret@fixture.invalid/other.png"}
  ]);
  const {container} = render(<Portfolio records={records} agent passports/>);
  await screen.findByText("Orchard");
  expect(container.querySelectorAll("img")).toHaveLength(1);
  const image = container.querySelector("img")!;
  expect(image.getAttribute("referrerpolicy")).toBe("no-referrer");
  fireEvent.error(image);
  expect(container.querySelectorAll(".portfolio-cover svg")).toHaveLength(4);
});
