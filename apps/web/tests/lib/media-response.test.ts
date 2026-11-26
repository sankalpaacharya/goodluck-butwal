import { expect, test } from "vitest";
import { byteRange, imageFormat } from "@/lib/integrations/media-response";

test("video ranges support bounded, open-ended and suffix requests", () => {
  expect(byteRange("bytes=10-19", 100)).toEqual({ offset: 10, length: 10 });
  expect(byteRange("bytes=90-", 100)).toEqual({ offset: 90, length: 10 });
  expect(byteRange("bytes=-10", 100)).toEqual({ offset: 90, length: 10 });
  expect(byteRange("bytes=90-200", 100)).toEqual({ offset: 90, length: 10 });
  expect(byteRange("bytes=-200", 100)).toEqual({ offset: 0, length: 100 });
  expect(byteRange("bytes=0-0", 100)).toEqual({ offset: 0, length: 1 });
});

test("unsatisfiable or unsupported ranges are rejected before requesting R2", () => {
  for (const header of ["bytes=100-", "bytes=20-10", "bytes=-0", "bytes=-", "bytes=0-1,3-4", "items=1-2", "bytes=1e2-", "bytes=99999999999999999999-"]) {
    expect(byteRange(header, 100), header).toBeNull();
  }
  expect(byteRange("bytes=0-", 0)).toBeNull();
});

test("image fallback preserves transparency for PNG and other alpha-capable originals", () => {
  expect(imageFormat("image/*", null, "image/png")).toBe("image/png");
  expect(imageFormat("image/*", null, "image/webp")).toBe("image/png");
  expect(imageFormat("image/*", null, "image/avif")).toBe("image/png");
  expect(imageFormat("image/*", null, "image/jpeg")).toBe("image/jpeg");
  expect(imageFormat("image/webp", null, "image/png")).toBe("image/webp");
  expect(imageFormat("image/avif,image/webp", null, "image/png")).toBe("image/avif");
});
