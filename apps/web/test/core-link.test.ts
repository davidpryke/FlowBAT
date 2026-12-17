import { describe, expect, it } from "vitest";
import { availableChartTypes } from "@flowbat/core";

describe("web <-> core link", () => {
  it("imports @flowbat/core from source", () => {
    expect(availableChartTypes("rwcount")).toEqual(["LineChart"]);
  });
});
