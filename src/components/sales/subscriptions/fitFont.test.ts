import { describe, expect, it } from "vitest";
import { fitFontPx } from "./PortfolioParts";

describe("valor do cartão no Modo TV", () => {
  it("mantém o tamanho quando o valor cabe", () => { expect(fitFontPx(36, 300, 280)).toBe(36); });
  it("diminui a letra na proporção para caber inteiro", () => { expect(fitFontPx(36, 200, 300)).toBe(24); });
  it("nunca fica menor que o mínimo legível", () => { expect(fitFontPx(36, 20, 600)).toBe(12); });
});
