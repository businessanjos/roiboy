import { describe, expect, it } from "vitest";
import { isTypingTarget } from "./keyboard-shortcuts";

describe("isTypingTarget", () => {
  it("trata editores de texto rico como digitação, para o ? não abrir os atalhos", () => {
    document.body.innerHTML = `<div contenteditable="true"><p id="inner">texto</p></div><div role="textbox" id="box"></div><textarea id="area"></textarea><button id="btn">ok</button>`;
    expect(isTypingTarget(document.getElementById("inner"))).toBe(true);
    expect(isTypingTarget(document.getElementById("box"))).toBe(true);
    expect(isTypingTarget(document.getElementById("area"))).toBe(true);
  });

  it("mantém os atalhos fora de campos de texto", () => {
    document.body.innerHTML = `<button id="btn">ok</button>`;
    expect(isTypingTarget(document.getElementById("btn"))).toBe(false);
    expect(isTypingTarget(document.body)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
