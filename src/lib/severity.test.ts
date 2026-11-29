import { describe, expect, it } from "vitest";
import { cvss3BaseScore, normalizeSeverityLabel, severityFromScore, urgencyFor } from "./severity";

describe("cvss3BaseScore", () => {
  it("matches published base scores", () => {
    expect(cvss3BaseScore("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H")).toBe(9.8);
    expect(cvss3BaseScore("CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:N/I:H/A:H")).toBe(7.4);
    expect(cvss3BaseScore("CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N")).toBe(6.1);
    expect(cvss3BaseScore("CVSS:3.0/AV:L/AC:L/PR:L/UI:N/S:U/C:N/I:N/A:N")).toBe(0);
  });
  it("returns null for non-v3 or malformed vectors", () => {
    expect(cvss3BaseScore("CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N")).toBeNull();
    expect(cvss3BaseScore("CVSS:3.1/AV:N")).toBeNull();
    expect(cvss3BaseScore("garbage")).toBeNull();
  });
});

describe("severity helpers", () => {
  it("buckets scores", () => {
    expect(severityFromScore(9.8)).toBe("critical");
    expect(severityFromScore(7)).toBe("high");
    expect(severityFromScore(4)).toBe("medium");
    expect(severityFromScore(0.1)).toBe("low");
    expect(severityFromScore(0)).toBe("unknown");
    expect(severityFromScore(null)).toBe("unknown");
  });
  it("normalizes labels", () => {
    expect(normalizeSeverityLabel("MODERATE")).toBe("medium");
    expect(normalizeSeverityLabel("High")).toBe("high");
    expect(normalizeSeverityLabel("weird")).toBeNull();
    expect(normalizeSeverityLabel(undefined)).toBeNull();
  });
  it("maps severity to urgency", () => {
    expect(urgencyFor("critical")).toBe("asap");
    expect(urgencyFor("high")).toBe("asap");
    expect(urgencyFor("medium")).toBe("soon");
    expect(urgencyFor("unknown")).toBe("soon");
    expect(urgencyFor("low")).toBe("routine");
  });
});
