import { describe, expect, it } from "vitest";
import { authMode, decideAccess, isLoopbackHost, type AccessRequest } from "../lib/security/access";

const owner = "anthony@example.com";
const viaTailscale = (patch: Partial<AccessRequest>): AccessRequest => ({
  mode: "tailscale", ownerLogin: owner, tailscaleLogin: owner, host: "my-pc.tail1234.ts.net", origin: "https://my-pc.tail1234.ts.net", write: false, ...patch,
});
const onPc = (patch: Partial<AccessRequest>): AccessRequest => ({
  mode: "tailscale", ownerLogin: owner, tailscaleLogin: null, host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", write: false, ...patch,
});

describe("from your own devices through tailscale serve", () => {
  it("allows the owner to read and write from the same origin, ignoring login case", () => {
    expect(decideAccess(viaTailscale({}))).toEqual({ allowed: true });
    expect(decideAccess(viaTailscale({ write: true, tailscaleLogin: "Anthony@Example.com" }))).toEqual({ allowed: true });
  });
  it("refuses a request with no Tailscale identity (401)", () => {
    expect(decideAccess(viaTailscale({ tailscaleLogin: null }))).toMatchObject({ allowed: false, status: 401 });
  });
  it("refuses another Tailscale user, e.g. someone a device is shared with (403)", () => {
    expect(decideAccess(viaTailscale({ tailscaleLogin: "guest@example.com" }))).toMatchObject({ allowed: false, status: 403 });
  });
  it("fails closed when the owner login is not configured (503)", () => {
    expect(decideAccess(viaTailscale({ ownerLogin: undefined }))).toMatchObject({ allowed: false, status: 503 });
    expect(decideAccess(viaTailscale({ ownerLogin: "  ", tailscaleLogin: "  " }))).toMatchObject({ allowed: false, status: 503 });
  });
  it("refuses cross-site and origin-less writes", () => {
    expect(decideAccess(viaTailscale({ write: true, origin: "https://evil.example" }))).toMatchObject({ allowed: false, status: 403 });
    expect(decideAccess(viaTailscale({ write: true, origin: null }))).toMatchObject({ allowed: false, status: 403 });
    expect(decideAccess(viaTailscale({ write: true, origin: "not a url" }))).toMatchObject({ allowed: false, status: 403 });
  });
});

describe("on the PC itself", () => {
  it("allows loopback hosts without a Tailscale identity", () => {
    for (const host of ["127.0.0.1:3000", "localhost:3000", "[::1]:3000"]) {
      expect(decideAccess(onPc({ host, origin: "http://" + host, write: true }))).toEqual({ allowed: true });
    }
  });
  it("still refuses cross-site writes", () => {
    expect(decideAccess(onPc({ write: true, origin: "http://evil.example" }))).toMatchObject({ allowed: false, status: 403 });
  });
});

describe("local mode", () => {
  it("refuses every non-loopback request, even with an owner identity", () => {
    expect(decideAccess(viaTailscale({ mode: "local" }))).toMatchObject({ allowed: false, status: 403 });
    expect(decideAccess(onPc({ mode: "local" }))).toEqual({ allowed: true });
    expect(decideAccess(onPc({ mode: "local", host: null }))).toMatchObject({ allowed: false });
  });
});

describe("helpers", () => {
  it("defaults to tailscale mode for anything but 'local'", () => {
    expect(authMode(undefined)).toBe("tailscale");
    expect(authMode("LOCAL")).toBe("tailscale");
    expect(authMode("local")).toBe("local");
  });
  it("recognizes loopback hosts only", () => {
    expect(isLoopbackHost("127.0.0.1:3000")).toBe(true);
    expect(isLoopbackHost("192.168.1.5:3000")).toBe(false);
    expect(isLoopbackHost("127.0.0.1.evil.example")).toBe(false);
    expect(isLoopbackHost(null)).toBe(false);
  });
});
