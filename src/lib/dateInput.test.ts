import { describe, expect, it } from "vitest";
import { completeDateText, formatDateText, maskDateText, parseDateText } from "./dateInput";

describe("digitação de datas", () => {
  it("coloca as barras enquanto a pessoa digita só os números", () => {
    expect(maskDateText("2")).toBe("2");
    expect(maskDateText("2710")).toBe("27/10");
    expect(maskDateText("27101989")).toBe("27/10/1989");
    expect(maskDateText("27/10/1989123")).toBe("27/10/1989");
  });

  it("só aceita data completa e que existe", () => {
    expect(formatDateText(parseDateText("27/10/1989"))).toBe("27/10/1989");
    expect(parseDateText("27/10/19")).toBeUndefined();
    expect(parseDateText("31/02/2026")).toBeUndefined();
    expect(parseDateText("10/13/2026")).toBeUndefined();
    expect(parseDateText("01/01/0026")).toBeUndefined();
  });

  it("completa o ano de dois dígitos ao sair do campo", () => {
    const now = new Date(2026, 11, 4);
    expect(completeDateText("27/10/89", now)).toBe("27/10/1989");
    expect(completeDateText("05/01/27", now)).toBe("05/01/2027");
    expect(completeDateText("05/01/36", now)).toBe("05/01/2036");
    expect(completeDateText("05/01/37", now)).toBe("05/01/1937");
    expect(completeDateText("27/10/1989", now)).toBe("27/10/1989");
  });
});
