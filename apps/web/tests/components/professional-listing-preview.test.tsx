// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { DraftProvider, DraftShelf } from "@/app/professional-listings/drafts";
import { ListingPreview } from "@/app/professional-listings/new/listing-preview";
import { ListingPreviewAccess } from "@/app/professional-listings/new/preview-access";
import { Experience } from "@/app/account/role";

const session = vi.hoisted(() => ({ profile: { userId: "owner" as string | null } }));
vi.mock("@/app/account-session", () => ({ useAccount: () => session }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  session.profile = { userId: "owner" };
});

test("manual entry keeps whole-property, single-room and multiple-room rents separate", async () => {
  const user = userEvent.setup();
  render(<ListingPreview />);
  expect(screen.getByText(/Nothing is saved or published/)).toBeTruthy();
  await user.type(screen.getByLabelText("Monthly rent (£) for the property"), "1200");
  await user.selectOptions(screen.getByLabelText("Listing type"), "room");
  expect((screen.getByLabelText("Monthly rent (£) for the room") as HTMLInputElement).value).toBe("");
  await user.type(screen.getByLabelText("Monthly rent (£) for the room"), "600");
  await user.selectOptions(screen.getByLabelText("Listing type"), "rooms");
  await user.type(screen.getByLabelText("Room 1 monthly rent (£)"), "500");
  await user.type(screen.getByLabelText("Room 2 monthly rent (£)"), "650");
  await user.click(screen.getByRole("button", { name: "Add another room" }));
  expect(screen.getByLabelText("Room 3 monthly rent (£)")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Remove room 2" }));
  expect((screen.getByLabelText("Room 1 monthly rent (£)") as HTMLInputElement).value).toBe("500");
  expect((screen.getByLabelText("Room 2 monthly rent (£)") as HTMLInputElement).value).toBe("");
  await user.selectOptions(screen.getByLabelText("Listing type"), "whole");
  expect((screen.getByLabelText("Monthly rent (£) for the property") as HTMLInputElement).value).toBe("1200");
  await user.selectOptions(screen.getByLabelText("Listing type"), "room");
  expect((screen.getByLabelText("Monthly rent (£) for the room") as HTMLInputElement).value).toBe("600");
});

test("typed description requires review and never overwrites existing inputs", async () => {
  const user = userEvent.setup();
  render(<ListingPreview />);
  await user.type(screen.getByLabelText("Monthly rent (£) for the property"), "1100");
  await user.type(screen.getByLabelText("Description"), "Existing description");
  await user.click(screen.getByRole("button", { name: "Describe to Kriby" }));
  await user.type(screen.getByLabelText("What would you like to list?"), "Flat for £1,200 per month");
  await user.click(screen.getByRole("button", { name: "Check suggestions" }));
  expect(screen.getByText(/Suggested rent: £1200 per month/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Use suggested rent" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Use text as description" }).hasAttribute("disabled")).toBe(true);
  expect((screen.getByLabelText("Monthly rent (£) for the property") as HTMLInputElement).value).toBe("1100");
  expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("Existing description");
});

test("labelled title and area are suggested but applied only with permission", async () => {
  const user = userEvent.setup();
  render(<ListingPreview />);
  await user.type(screen.getByLabelText("Listing title"), "Existing title");
  await user.click(screen.getByRole("button", { name: "Describe to Kriby" }));
  await user.type(screen.getByLabelText("What would you like to list?"), "Title: Oak House; Area: Bristol; £1200 per month");
  await user.click(screen.getByRole("button", { name: "Check suggestions" }));
  expect(screen.getByRole("button", { name: "Use suggested title" }).hasAttribute("disabled")).toBe(true);
  expect((screen.getByLabelText("Area") as HTMLInputElement).value).toBe("");
  await user.click(screen.getByRole("button", { name: "Use suggested area" }));
  expect((screen.getByLabelText("Area") as HTMLInputElement).value).toBe("Bristol");
  expect((screen.getByLabelText("Listing title") as HTMLInputElement).value).toBe("Existing title");
});

test("dictation is consented, editable and requires explicit use of suggestions", async () => {
  const speech = {
    lang: "", start: vi.fn(), stop: vi.fn(), abort: vi.fn(),
    onresult: (_event: { results: { transcript: string }[][] }) => {}, onerror: () => {}, onend: () => {},
  };
  vi.stubGlobal("SpeechRecognition", function () { return speech; });
  vi.stubGlobal("confirm", vi.fn(() => true));
  const user = userEvent.setup();
  render(<ListingPreview />);
  await user.click(screen.getByRole("button", { name: "Describe to Kriby" }));
  await user.click(screen.getByRole("button", { name: "Dictate home description" }));
  expect(window.confirm).toHaveBeenCalledOnce();
  expect(speech.start).toHaveBeenCalledOnce();
  act(() => {
    speech.onresult({ results: [[{ transcript: "A flat for £1200 per month" }]] });
    speech.onend();
  });
  expect((screen.getByLabelText("What would you like to list?") as HTMLTextAreaElement).value).toBe("A flat for £1200 per month");
  await user.click(screen.getByRole("button", { name: "Check suggestions" }));
  expect((screen.getByLabelText("Monthly rent (£) for the property") as HTMLInputElement).value).toBe("");
  await user.click(screen.getByRole("button", { name: "Use suggested rent" }));
  expect((screen.getByLabelText("Monthly rent (£) for the property") as HTMLInputElement).value).toBe("1200");
  await user.click(screen.getByRole("button", { name: "Use text as description" }));
  expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("A flat for £1200 per month");
});

test("multiple-room descriptions never assign a shared price", async () => {
  const user = userEvent.setup();
  render(<ListingPreview />);
  await user.selectOptions(screen.getByLabelText("Listing type"), "rooms");
  await user.click(screen.getByRole("button", { name: "Describe to Kriby" }));
  await user.type(screen.getByLabelText("What would you like to list?"), "Rooms for £500 per month");
  await user.click(screen.getByRole("button", { name: "Check suggestions" }));
  expect(screen.getByText("Enter the rent for each room separately.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Use suggested rent" })).toBeNull();
  expect((screen.getByLabelText("Room 1 monthly rent (£)") as HTMLInputElement).value).toBe("");
});

test("preview access is limited to signed-in professionals", () => {
  const view = render(<Experience.Provider value="renter"><ListingPreviewAccess /></Experience.Provider>);
  expect(screen.getByText(/for landlord and agent accounts/)).toBeTruthy();
  view.rerender(<Experience.Provider value="landlord"><ListingPreviewAccess /></Experience.Provider>);
  expect(screen.getByRole("heading", { name: "Prepare a listing · Preview" })).toBeTruthy();
  session.profile = { userId: null };
  view.rerender(<Experience.Provider value="renter"><ListingPreviewAccess /></Experience.Provider>);
  expect(screen.getByRole("link", { name: "Log in" })).toBeTruthy();
});

test("switching accounts discards the previous account's preview", async () => {
  const user = userEvent.setup();
  const view = render(<Experience.Provider value="agent"><ListingPreviewAccess /></Experience.Provider>);
  await user.type(screen.getByLabelText("Listing title"), "Private draft");
  session.profile = { userId: "another-account" };
  view.rerender(<Experience.Provider value="agent"><ListingPreviewAccess /></Experience.Provider>);
  expect((screen.getByLabelText("Listing title") as HTMLInputElement).value).toBe("");
});

test("drafts require a title, discard confirmation and a valid session draft to resume", async ()=>{
  const user = userEvent.setup();
  const view = render(<DraftProvider><ListingPreview/><DraftShelf/></DraftProvider>);
  const keep = screen.getByRole("button",{name:/Keep draft in this tab/});
  expect(keep.hasAttribute("disabled")).toBe(true);
  await user.type(screen.getByLabelText("Listing title"),"Garden flat");
  await user.click(keep);
  const href = screen.getByRole("link",{name:/Resume draft/}).getAttribute("href")!;
  expect(href).not.toContain("Garden");
  await user.click(screen.getByText("Discard"));
  expect(screen.getByText("Garden flat")).toBeTruthy();
  await user.click(screen.getByText("Confirm discard"));
  expect(screen.queryByText("Garden flat")).toBeNull();
  view.rerender(<DraftProvider><Experience.Provider value="landlord">
    <ListingPreviewAccess id={href.split("=")[1]}/>
  </Experience.Provider></DraftProvider>);
  expect(screen.getByText(/Draft unavailable/)).toBeTruthy();
});
