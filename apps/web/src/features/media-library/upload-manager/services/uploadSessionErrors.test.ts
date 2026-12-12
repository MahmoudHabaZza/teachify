import { describe, expect, it } from "vitest";
import { isSessionGoneError, responseSaysSessionGone } from "./uploadSessionErrors";

describe("session-gone detection", () => {
  it("recognises the backend's explicit 410 response", () => {
    expect(isSessionGoneError({ response: { status: 410, data: { code: "UPLOAD_SESSION_GONE" } } })).toBe(true);
  });

  it("treats a GC'd session (404) as gone", () => {
    expect(isSessionGoneError({ response: { status: 404 } })).toBe(true);
  });

  it("does not treat ordinary server errors as gone", () => {
    expect(isSessionGoneError({ response: { status: 500 } })).toBe(false);
    expect(isSessionGoneError({ response: { status: 422, data: { errors: { file: ["invalid"] } } } })).toBe(false);
  });

  it("recognises an expired-session validation body", () => {
    expect(responseSaysSessionGone(JSON.stringify({ errors: { session: ["This upload session has expired."] } }))).toBe(true);
    expect(responseSaysSessionGone("", "gone")).toBe(true);
    expect(responseSaysSessionGone("not json")).toBe(false);
  });
});
