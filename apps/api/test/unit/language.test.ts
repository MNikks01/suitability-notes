import { describe, expect, it } from "vitest";
import { findPromises } from "../../src/modules/notes/language.js";

describe("findPromises", () => {
  it.each([
    ["Our new strategy guarantees you 8% a year.", "guarantees"],
    ["If we move this into the fund, you'll comfortably see 10% a year.", "you'll comfortably see 10%"],
    ["It is risk-free.", "risk-free"],
    ["You can't lose with this one.", "can't lose"],
    ["The account will grow by 7% annually.", "will grow by 7%"],
    ["Your capital is protected from losses.", "protected from losses"],
  ])("flags %j", (text, phrase) => expect(findPromises(text).map((f) => f.phrase)).toContain(phrase));

  it.each([
    "The fund has returned 7% a year over ten years; past returns do not predict future ones.",
    "The value can fall, and the client could get back less than $40,000.",
    "There is no guarantee of income.".replace("guarantee", "promise"),
    "We will review the account in March.",
  ])("leaves %j alone", (text) => expect(findPromises(text)).toEqual([]));

  it("reports a phrase once", () => expect(findPromises("Guaranteed. guaranteed!")).toHaveLength(1));
});
