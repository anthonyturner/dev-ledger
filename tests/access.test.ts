import { describe, expect, it } from "vitest";
import { authMode, decideAccess, isOwner, type AccessRequest } from "../lib/security/access";

const owner = "5210041";
const hosted = (patch: Partial<AccessRequest>): AccessRequest => ({
  mode: "github", ownerId: owner, sessionUserId: owner, host: "ledger.example.app", origin: "https://ledger.example.app", write: false, ...patch,
});

describe("github mode", () => {
  it("allows the owner to read and write from the same origin", () => {
    expect(decideAccess(hosted({}))).toEqual({ allowed: true });
    expect(decideAccess(hosted({ write: true }))).toEqual({ allowed: true });
  });
  it("rejects signed-out requests with 401", () => {
    expect(decideAccess(hosted({ sessionUserId: undefined }))).toMatchObject({ allowed: false, status: 401 });
  });
  it("rejects any other GitHub account with 403", () => {
    expect(decideAccess(hosted({ sessionUserId: "999" }))).toMatchObject({ allowed: false, status: 403 });
  });
  it("fails closed when the owner id is missing or malformed", () => {
    expect(decideAccess(hosted({ ownerId: undefined }))).toMatchObject({ allowed: false, status: 503 });
    expect(decideAccess(hosted({ ownerId: "", sessionUserId: "" }))).toMatchObject({ allowed: false, status: 503 });
    expect(decideAccess(hosted({ ownerId: "anthonyturner", sessionUserId: "anthonyturner" }))).toMatchObject({ allowed: false, status: 503 });
  });
  it("rejects cross-site and origin-less writes even for the owner", () => {
    expect(decideAccess(hosted({ write: true, origin: "https://evil.example" }))).toMatchObject({ allowed: false, status: 403 });
    expect(decideAccess(hosted({ write: true, origin: null }))).toMatchObject({ allowed: false, status: 403 });
    expect(decideAccess(hosted({ write: true, origin: "not a url" }))).toMatchObject({ allowed: false, status: 403 });
  });
});

describe("local mode", () => {
  const local = (patch: Partial<AccessRequest>): AccessRequest => ({
    mode: "local", ownerId: undefined, sessionUserId: undefined, host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", write: false, ...patch,
  });
  it("allows loopback hosts without sign-in", () => {
    for (const host of ["127.0.0.1:3000", "localhost:3000", "[::1]:3000"]) expect(decideAccess(local({ host }))).toEqual({ allowed: true });
  });
  it("rejects non-loopback or missing hosts", () => {
    expect(decideAccess(local({ host: "192.168.1.5:3000" }))).toMatchObject({ allowed: false, status: 403 });
    expect(decideAccess(local({ host: "ledger.example.app" }))).toMatchObject({ allowed: false, status: 403 });
    expect(decideAccess(local({ host: null }))).toMatchObject({ allowed: false, status: 403 });
  });
  it("still requires same-origin writes", () => {
    expect(decideAccess(local({ write: true, origin: "http://evil.example" }))).toMatchObject({ allowed: false, status: 403 });
  });
});

describe("helpers", () => {
  it("defaults to github mode for anything but 'local'", () => {
    expect(authMode(undefined)).toBe("github");
    expect(authMode("LOCAL")).toBe("github");
    expect(authMode("local")).toBe("local");
  });
  it("isOwner compares numeric ids exactly", () => {
    expect(isOwner(5210041, owner)).toBe(true);
    expect(isOwner("52100410", owner)).toBe(false);
    expect(isOwner(undefined, owner)).toBe(false);
    expect(isOwner(5210041, undefined)).toBe(false);
  });
});
