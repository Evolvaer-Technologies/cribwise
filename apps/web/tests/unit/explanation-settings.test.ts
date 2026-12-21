import { describe, expect, it } from "vitest";
import {
  defaultExplanationSettings,
  explanationSettings,
  presentExplanationText,
} from "@evolvaer/contracts";

describe("explanation presentation preferences", () => {
  it("accepts only supported, explicit settings", () => {
    expect(explanationSettings.safeParse(defaultExplanationSettings).success).toBe(true);
    expect(explanationSettings.safeParse({
      detail: "simple",
      terminology: "plain",
      language: "fr",
    }).success).toBe(false);
  });

  it("uses reviewed translations for fixed interface labels, not dynamic evidence", () => {
    expect(presentExplanationText("Uncertainty", {
      ...defaultExplanationSettings,
      language: "es",
    })).toBe("Incertidumbre");
    expect(presentExplanationText("A deposit affects the cash you need to move in.", {
      ...defaultExplanationSettings,
      language: "es",
    })).toBe("La fianza afecta al dinero que necesitas para mudarte.");
    expect(presentExplanationText("Freshness should be checked against the source.", {
      ...defaultExplanationSettings,
      language: "es",
      terminology: "technical",
    })).toBe("Freshness should be checked against the source.");
  });

  it("rephrases selected technical terms in plain language", () => {
    expect(presentExplanationText("Evidence coverage is limited.", defaultExplanationSettings))
      .toBe("evidence coverage (how much information is available) is limited.");
    expect(presentExplanationText("Evidence coverage is limited.", {
      ...defaultExplanationSettings,
      terminology: "technical",
    })).toBe("Evidence coverage is limited.");
  });
});
