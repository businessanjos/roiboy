import { describe, expect, it } from "vitest";
import { clientFilterProducts } from "@/lib/clients/filterProducts";

const products = [
  { id: "rm", name: "RM l Rykas Mentoring", is_active: false },
  { id: "em", name: "EM l Eternum Mentoring", is_active: true },
  { id: "daily", name: "Daily MVP", is_active: false },
];

describe("clientFilterProducts", () => {
  it("keeps a deactivated product that clients still hold", () => {
    expect(clientFilterProducts(products, ["rm"]).map((p) => p.id)).toEqual(["em", "rm"]);
  });

  it("hides a deactivated product no client holds anymore", () => {
    expect(clientFilterProducts(products, []).map((p) => p.id)).toEqual(["em"]);
  });
});
