import assert from "node:assert/strict";
import { addDays, dayBounds, localToUtcCandidates, weekdayIndex, zonedParts } from "../src/timezone";
import { computeAvailability, hourRangesForDate } from "../src/availability";
import { verifyStripeSignature, verifyTwilioSignature } from "../src/integrations";

let passed = 0;

class FakeD1 {
  private data: Record<string, any[]>;

  constructor(data: Record<string, any[]>) {
    this.data = data;
  }

  prepare(sql: string) {
    const rows = () => this.query(sql);
    return {
      bind: () => ({
        all: async () => ({ results: rows() }),
        run: async () => ({ changes: 1 }),
      }),
      all: async () => ({ results: rows() }),
      run: async () => ({ changes: 1 }),
    };
  }

  private query(sql: string): any[] {
    if (sql.includes("FROM staff WHERE active")) return this.data.staff;
    if (sql.includes("FROM services WHERE active")) return this.data.services;
    if (sql.includes("FROM staff_services")) return this.data.links;
    if (sql.includes("FROM staff_availability")) return this.data.hours;
    if (sql.includes("reason FROM staff_blockouts")) return this.data.blockouts;
    if (sql.includes("SELECT staff_id, starts_at, ends_at FROM bookings")) return this.data.bookings;
    if (sql.includes("SELECT staff_id, starts_at, ends_at FROM staff_blockouts")) return this.data.conflictBlockouts;
    return [];
  }
}

async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function toBase64(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

await check("DST spring-forward gap yields no bookable local time", () => {
  const candidates = localToUtcCandidates("2026-03-08", "02:30", "America/Chicago");
  assert.equal(candidates.length, 0);
});

await check("DST fall-back yields both instants and marks them ambiguous", () => {
  const candidates = localToUtcCandidates("2026-11-01", "01:30", "America/Chicago");
  assert.equal(candidates.length, 2);
  assert.deepEqual(candidates.map((candidate) => candidate.offsetMinutes), [-300, -360]);
  assert.ok(candidates.every((candidate) => candidate.ambiguous));
  for (const candidate of candidates) {
    const parts = zonedParts(new Date(candidate.ms), "America/Chicago");
    assert.equal(parts.dateISO, "2026-11-01");
    assert.equal(parts.time, "01:30");
  }
});

await check("normal local time maps to the expected UTC instant", () => {
  const candidates = localToUtcCandidates("2026-07-01", "09:00", "America/Chicago");
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].startsAt, "2026-07-01T14:00:00.000Z");
  assert.equal(candidates[0].offsetMinutes, -300);
});

await check("fall-back local day spans 25 hours in UTC bounds", () => {
  const bounds = dayBounds("2026-11-01", "America/Chicago");
  assert.equal(Date.parse(bounds.end) - Date.parse(bounds.start), 25 * 60 * 60 * 1000);
});

await check("calendar-day helpers stay timezone-neutral", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(weekdayIndex("2026-07-01"), 3);
  assert.deepEqual(
    hourRangesForDate("Mon-Fri 09:00-17:00; Sat 09:00-13:00", "2026-07-01"),
    [[540, 1020]],
  );
  assert.deepEqual(
    hourRangesForDate("Mon-Fri 09:00-17:00; Sat 09:00-13:00", "2026-07-04"),
    [[540, 780]],
  );
});

await check("capacity-aware availability removes booked and blocked slots", async () => {
  const data = {
    staff: [{ id: "s1", name: "Alex", timezone: "America/Chicago", active: 1 }],
    services: [{
      id: "svc", name: "checkup", duration_minutes: 30,
      buffer_before_minutes: 0, buffer_after_minutes: 0,
      max_concurrent: 1, price_cents: 0, active: 1,
    }],
    links: [{ staff_id: "s1", service_id: "svc" }],
    hours: [{ id: "h1", staff_id: "s1", weekday: 3, start_local: "09:00", end_local: "11:00" }],
    blockouts: [],
    bookings: [{ staff_id: "s1", starts_at: "2026-07-01T14:00:00.000Z", ends_at: "2026-07-01T14:30:00.000Z" }],
    conflictBlockouts: [{ staff_id: "s1", starts_at: "2026-07-01T15:00:00.000Z", ends_at: "2026-07-01T15:30:00.000Z" }],
  };
  const env = {
    DB: new FakeD1(data),
    BUSINESS_TIMEZONE: "America/Chicago",
    BUSINESS_HOURS: "Mon-Fri 09:00-17:00",
    BUSINESS_SERVICES: "checkup",
    SLOT_MINUTES: "30",
  } as any;

  const result = await computeAvailability(env, {
    date: "2026-07-01",
    service: "checkup",
    nowMs: Date.parse("2026-06-30T00:00:00Z"),
  });
  const times = result.slots.map((slot) => slot.localTime);

  assert.ok(!times.includes("09:00"), "booked slot must disappear");
  assert.ok(!times.includes("10:00"), "blocked slot must disappear");
  assert.ok(times.includes("09:30"));
  assert.ok(times.includes("10:30"));
  assert.equal(result.slots.find((slot) => slot.localTime === "09:30")?.startsAt, "2026-07-01T14:30:00.000Z");
  assert.ok(result.slots.every((slot) => slot.staffId === "s1"));
});

await check("service duration controls slot cadence", async () => {
  const data = {
    staff: [{ id: "s1", name: "Alex", timezone: "America/Chicago", active: 1 }],
    services: [{
      id: "svc", name: "cleaning", duration_minutes: 60,
      buffer_before_minutes: 0, buffer_after_minutes: 10,
      max_concurrent: 1, price_cents: 7500, active: 1,
    }],
    links: [{ staff_id: "s1", service_id: "svc" }],
    hours: [{ id: "h1", staff_id: "s1", weekday: 3, start_local: "09:00", end_local: "13:00" }],
    blockouts: [],
    bookings: [],
    conflictBlockouts: [],
  };
  const env = {
    DB: new FakeD1(data),
    BUSINESS_TIMEZONE: "America/Chicago",
    BUSINESS_HOURS: "Mon-Fri 09:00-17:00",
    BUSINESS_SERVICES: "cleaning",
    SLOT_MINUTES: "30",
  } as any;

  const result = await computeAvailability(env, {
    date: "2026-07-01",
    service: "cleaning",
    nowMs: Date.parse("2026-06-30T00:00:00Z"),
  });
  assert.deepEqual(result.slots.map((slot) => slot.localTime), ["09:00", "10:10", "11:20"]);
  assert.equal(result.slots[0].endsAt, "2026-07-01T15:00:00.000Z");
});

await check("Stripe webhook signature is verified with Web Crypto", async () => {
  const secret = "whsec_test_secret";
  const raw = '{"id":"evt_1","type":"checkout.session.completed"}';
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = toHex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${raw}`)));
  const header = `t=${timestamp},v1=${signature}`;

  assert.equal(await verifyStripeSignature(raw, header, secret), true);
  assert.equal(await verifyStripeSignature(`${raw} `, header, secret), false);
  assert.equal(await verifyStripeSignature(raw, `t=${timestamp - 400},v1=${signature}`, secret), false);
  assert.equal(await verifyStripeSignature(raw, `t=${timestamp},v1=00`, secret), false);
});

await check("Twilio webhook signature is verified with sorted form fields", async () => {
  const url = "https://example.com/webhooks/twilio";
  const params = new URLSearchParams({ Body: "STOP", From: "+15551234567" });
  const authToken = "twilio_test_token";
  const data = url + "BodySTOP" + "From+15551234567";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const signature = toBase64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));

  assert.equal(await verifyTwilioSignature(url, params, signature, authToken), true);
  assert.equal(await verifyTwilioSignature(url, params, signature, "wrong-token"), false);
});

// Node ESM top-level await keeps async checks in order.
await new Promise<void>((resolve) => setImmediate(resolve));
console.log(`${passed} checks passed`);
