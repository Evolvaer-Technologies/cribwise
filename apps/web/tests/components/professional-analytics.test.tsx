// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import ProfessionalAnalyticsPage from "@/app/professional-analytics/page";
import { professionalAnalyticsReportFixture } from "@/app/professional-analytics/service";
import { professionalAnalyticsEvent, professionalAnalyticsReport } from "@evolvaer/contracts";

vi.mock("@/app/account-session", () => ({
  useAccount: () => ({ profile: { userId: "professional-a" } }),
}));
vi.mock("@/app/account/role", () => ({
  useExperience: () => "agent",
}));
vi.mock("@/app/professional-analytics/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/professional-analytics/service")>();
  return { ...actual, professionalAnalyticsEnabled: true };
});

afterEach(cleanup);

test("fixture report is typed, simulated and privacy-suppresses small cohorts", () => {
  const now = Date.UTC(2027, 0, 1, 12);
  const report = professionalAnalyticsReportFixture("professional-a", {
    range:"30d",scope:"portfolio",propertyId:"all",category:"all",
  }, now);
  expect(professionalAnalyticsReport.safeParse(report).success).toBe(true);
  expect(report.synthetic).toBe(true);
  expect(report.demand.geography.find(row => row.label === "Bristol")?.suppressed).toBe(true);
  expect(report.demand.minimumCohort).toBe(10);
});

test("professional event contract rejects versions and private payload fields", () => {
  const event = {
    version:1,
    id:"30000000-0000-4000-8000-000000000001",
    name:"save",
    accountId:"professional-a",
    listingId:"10000000-0000-4000-8000-000000000401",
    propertyId:null,
    statusId:null,
    occurredAt:"2027-01-01T12:00:00.000Z",
    dedupeKey:"save:10000000-0000-4000-8000-000000000401",
    synthetic:true,
  };
  expect(professionalAnalyticsEvent.safeParse(event).success).toBe(true);
  expect(professionalAnalyticsEvent.safeParse({...event,version:2}).success).toBe(false);
  expect(professionalAnalyticsEvent.safeParse({...event,budgetMinor:520000}).success).toBe(false);
});

test("analytics page exposes filters, unique totals and export preview", () => {
  render(<ProfessionalAnalyticsPage />);
  expect(screen.getByText(/Not live market intelligence/)).toBeTruthy();
  expect(screen.getByText("4,200")).toBeTruthy();
  expect(screen.getByText("2,856 unique")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Date range"), { target: { value:"7d" } });
  expect(screen.getByText(/Simulated 7d performance/)).toBeTruthy();
  fireEvent.click(screen.getByText("Prepare export preview"));
  expect(screen.getByText(/contains only simulated aggregate data/)).toBeTruthy();
  expect(screen.getByText(/Cohorts below 10 are suppressed/)).toBeTruthy();
});

test("chart changes series and Pulse follows the property filter", () => {
  render(<ProfessionalAnalyticsPage />);
  fireEvent.click(screen.getByRole("button",{name:"Unique viewers"}));
  expect(screen.getByText(/Unique viewers · Peak/)).toBeTruthy();
  expect(screen.getByText(/Next expiry · Oak House/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Property"),{target:{value:"10000000-0000-4000-8000-000000000402"}});
  expect(screen.queryByText(/Next expiry/)).toBeNull();
  expect(screen.getByText("The Mill Price reduction")).toBeTruthy();
});

test("annual fixture reaches the report date", () => {
  const report = professionalAnalyticsReportFixture("agent",{
    range:"365d",scope:"portfolio",propertyId:"all",category:"all",
  },Date.UTC(2027,0,1));
  expect(report.trend.at(-1)?.date).toBe("2027-01-01");
});

test("live loading and failure never display fixture metrics", async () => {
  const service = await import("@/app/professional-analytics/service");
  const flag = vi.spyOn(service,"realProfessionalAnalyticsEnabled","get").mockReturnValue(true);
  const request = vi.spyOn(service,"professionalAnalyticsReportLive").mockRejectedValue(new Error("offline"));
  try {
    render(<ProfessionalAnalyticsPage />);
    expect(screen.getByText(/Loading live analytics/)).toBeTruthy();
    expect(screen.queryByText("4,200")).toBeNull();
    await screen.findByRole("alert");
    expect(screen.queryByText("4,200")).toBeNull();
  } finally {
    flag.mockRestore();
    request.mockRestore();
  }
});

test("linked enquiries drive conversion and filtered small cohorts hide it",()=>{
  render(<ProfessionalAnalyticsPage/>);
  expect(screen.getByText("46%")).toBeTruthy();
  expect(screen.getByText("21 of 46 enquiries led to a viewing request.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Pulse views"}));
  expect(screen.getByRole("button",{name:"Pulse views"}).getAttribute("aria-pressed")).toBe("true");
  const property = screen.getByLabelText("Property");
  fireEvent.change(property,{target:{value:"10000000-0000-4000-8000-000000000404"}});
  expect(screen.queryByText("46%")).toBeNull();
  expect(within(screen.getByRole("region",{name:"Enquiries and viewings"})).getAllByText("Below reporting threshold")).toHaveLength(2);
  fireEvent.change(property,{target:{value:"10000000-0000-4000-8000-000000000401"}});
  expect(screen.getByText("11 of 22 enquiries led to a viewing request.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Date range"),{target:{value:"7d"}});
  expect(screen.queryByText(/led to a viewing request/)).toBeNull();
});

test("live totals cannot supply linked conversion or example trends", async ()=>{
  const service = await import("@/app/professional-analytics/service");
  const flag = vi.spyOn(service,"realProfessionalAnalyticsEnabled","get").mockReturnValue(true);
  const report = professionalAnalyticsReportFixture("agent",{range:"30d",scope:"portfolio",propertyId:"all",category:"all"});
  const request = vi.spyOn(service,"professionalAnalyticsReportLive").mockResolvedValue({
    ...report, synthetic:false,properties:[],statuses:[],trend:[],
  });
  try {
    render(<ProfessionalAnalyticsPage/>);
    await screen.findByText("Linked viewing requests unavailable");
    expect(screen.getByText("Previous period unavailable")).toBeTruthy();
    expect(screen.queryByText("46%")).toBeNull();
  } finally { request.mockRestore(); flag.mockRestore(); }
});
