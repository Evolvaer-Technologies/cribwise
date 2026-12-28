// @vitest-environment jsdom
import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { mobileSchema } from "@evolvaer/contracts";
import { ServiceDetail } from "@/app/houses/services";
import { context, fact } from "./utility-fixtures";
it("keeps operator, environment and evidence type together", () => {
  const model = {
    kind: "modelled",
    operator: "Demo One",
    generation: "5G",
    indoor: null,
    outdoor: "good",
  };
  const measurement = { location: "indoor", downloadMbps: 0, uploadMbps: null };
  expect(mobileSchema.safeParse({ ...context, observations: [{ ...model, measurement }] }).success).toBe(
    false,
  );
  render(
    <ServiceDetail
      fact={fact("mobile", {
        ...context,
        observations: [
          model,
          { ...model, operator: "Demo Two", generation: "4G", kind: "resident_measured", measurement },
          { ...model, kind: "resident_reported", indoor: "poor", outdoor: null },
        ],
      })}
    />,
  );
  expect(screen.getByText(/Demo Two · 4G/)).toBeTruthy();
  expect(screen.getByText("Modelled coverage")).toBeTruthy();
  expect(screen.getByText("Resident report")).toBeTruthy();
  expect(screen.getByText(/Download 0 Mbps · Upload unknown/)).toBeTruthy();
  const report = screen.getByText("Resident report").parentElement!;
  expect(report.querySelector(".pp-pair > div:first-child strong")?.textContent).toBe("poor");
  expect(report.querySelector(".pp-pair > div:last-child strong")?.textContent).toContain("Unknown");
});
