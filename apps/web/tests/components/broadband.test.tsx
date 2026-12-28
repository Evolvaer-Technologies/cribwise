// @vitest-environment jsdom
import { it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { broadbandSchema, type BroadbandData } from "@evolvaer/contracts";
import { ServiceDetail } from "@/app/houses/services";
import { context, fact } from "./utility-fixtures";
afterEach(cleanup);
const data: BroadbandData = {
  ...context,
  precision: "postcode",
  kind: "infrastructure",
  technology: "FTTP",
  downloadMbps: 900,
  uploadMbps: null,
  fullFibre: true,
  gigabit: null,
  providers: ["Synthetic network"],
};
it("labels postcode precision and does not infer gigabit from fibre", () => {
  render(<ServiceDetail fact={fact("broadband", data)} />);
  expect(screen.getByText(/postcode level cannot confirm/)).toBeTruthy();
  expect(screen.getByText(/Gigabit · Unknown/)).toBeTruthy();
  expect(screen.getByText(/↓ Download/).parentElement?.textContent).toContain("900 Mbps");
  expect(screen.getByText(/↑ Upload/).parentElement?.textContent).toContain("Unknown");
});
it.each(["advertised", "resident_measured"] as const)(
  "isolates %s speeds from infrastructure",
  (kind) => {
    expect(broadbandSchema.safeParse({ ...data, kind }).success).toBe(false);
    render(
      <ServiceDetail fact={fact("broadband", { ...data, kind, providers: null, fullFibre: null })} />,
    );
    expect(screen.queryByText(/Full fibre/)).toBeNull();
    expect(
      screen.getByText(kind === "advertised" ? /Advertised speed/ : /Resident measurement/),
    ).toBeTruthy();
  },
);
