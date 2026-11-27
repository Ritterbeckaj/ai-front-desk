// tests/suite.ts
import assert from "node:assert/strict";

// src/timezone.ts
var DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
function pad(value, width = 2) {
  return String(value).padStart(width, "0");
}
function zonedParts(instant, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short"
  });
  const values = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  const hour = values.hour === "24" ? 0 : Number(values.hour);
  return {
    dateISO: `${values.year}-${values.month}-${values.day}`,
    time: `${pad(hour)}:${values.minute}`,
    weekday: values.weekday,
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour,
    minute: Number(values.minute)
  };
}
function offsetMinutesAt(instant, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset"
  });
  const name = formatter.formatToParts(instant).find((part) => part.type === "timeZoneName")?.value || "GMT";
  if (name === "GMT" || name === "UTC") return 0;
  const match = name.match(/^GMT([+-])(\d{2}):?(\d{2})?$/);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] || 0));
}
function localToUtcCandidates(dateISO, hhmm, timeZone) {
  const match = DATE_TIME_RE.exec(`${dateISO}T${hhmm}`);
  if (!match) return [];
  const [, y, m, d, h, min] = match.map(Number);
  const targetMs = Date.UTC(y, m - 1, d, h, min, 0);
  if (!Number.isFinite(targetMs)) return [];
  const offsets = /* @__PURE__ */ new Set();
  for (let delta = -6 * 36e5; delta <= 6 * 36e5; delta += 18e5) {
    offsets.add(offsetMinutesAt(new Date(targetMs + delta), timeZone));
  }
  const found = /* @__PURE__ */ new Map();
  for (const offset of offsets) {
    const ms = targetMs - offset * 6e4;
    const parts = zonedParts(new Date(ms), timeZone);
    if (parts.dateISO === dateISO && parts.time === hhmm) {
      found.set(ms, {
        ms,
        startsAt: new Date(ms).toISOString(),
        offsetMinutes: offset,
        ambiguous: false
      });
    }
  }
  const candidates = [...found.values()].sort((a, b) => a.ms - b.ms);
  return candidates.map((candidate) => ({ ...candidate, ambiguous: candidates.length > 1 }));
}
function todayInTimeZone(timeZone, now = /* @__PURE__ */ new Date()) {
  return zonedParts(now, timeZone).dateISO;
}
function addDays(dateISO, days) {
  const [y, m, d] = dateISO.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}
function weekdayIndex(dateISO) {
  const [y, m, d] = dateISO.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
function dayBounds(dateISO, timeZone) {
  const starts = localToUtcCandidates(dateISO, "00:00", timeZone);
  const ends = localToUtcCandidates(addDays(dateISO, 1), "00:00", timeZone);
  const start = starts.length ? starts[0].ms : Date.parse(`${dateISO}T00:00:00Z`);
  const end = ends.length ? ends[ends.length - 1].ms : Date.parse(`${addDays(dateISO, 1)}T00:00:00Z`);
  return { start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

// src/availability.ts
var DAY_INDEX = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6
};
function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
function toHHMM(minutes) {
  const wrapped = (minutes % 1440 + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}
function hourRangesForDate(hours, dateISO) {
  const day = weekdayIndex(dateISO);
  const ranges = [];
  for (const part of hours.split(";")) {
    const match = part.trim().match(/^([A-Za-z]{3})(?:-([A-Za-z]{3}))?\s+(\d{2}:\d{2})-(\d{2}:\d{2})$/);
    if (!match) continue;
    const from = DAY_INDEX[match[1].toUpperCase()];
    const to = DAY_INDEX[(match[2] || match[1]).toUpperCase()];
    if (from === void 0 || to === void 0) continue;
    const active = from <= to ? day >= from && day <= to : day >= from || day <= to;
    if (active) ranges.push([toMinutes(match[3]), toMinutes(match[4])]);
  }
  return ranges;
}
async function readCapacity(env) {
  const timezone = env.BUSINESS_TIMEZONE || "UTC";
  const [staffResult, serviceResult, linkResult, hourResult, blockoutResult] = await Promise.all([
    env.DB.prepare("SELECT id, name, timezone, active FROM staff WHERE active = 1").all(),
    env.DB.prepare(
      "SELECT id, name, duration_minutes, buffer_before_minutes, buffer_after_minutes, max_concurrent, price_cents, active FROM services WHERE active = 1"
    ).all(),
    env.DB.prepare("SELECT staff_id, service_id FROM staff_services").all(),
    env.DB.prepare(
      "SELECT id, staff_id, weekday, start_local, end_local FROM staff_availability ORDER BY staff_id, weekday, start_local"
    ).all(),
    env.DB.prepare(
      "SELECT id, staff_id, starts_at, ends_at, reason FROM staff_blockouts"
    ).all()
  ]);
  const fallbackDuration = Math.max(5, Number(env.SLOT_MINUTES) || 30);
  const firstServiceName = (env.BUSINESS_SERVICES || "General inquiry").split(",").map((value) => value.trim()).find(Boolean) || "General inquiry";
  const staff = staffResult.results?.length ? staffResult.results : [{ id: "default-staff", name: "Front Desk Team", timezone, active: 1 }];
  const services = serviceResult.results?.length ? serviceResult.results : [{
    id: "default-service",
    name: firstServiceName,
    duration_minutes: fallbackDuration,
    buffer_before_minutes: 0,
    buffer_after_minutes: 0,
    max_concurrent: 1,
    price_cents: 0,
    active: 1
  }];
  return {
    staff,
    services,
    links: linkResult.results || [],
    hours: hourResult.results || [],
    blockouts: blockoutResult.results || [],
    timezone
  };
}
function resolveService(capacity, name) {
  if (!name?.trim()) return capacity.services[0];
  const query = name.trim().toLowerCase();
  return capacity.services.find((service) => service.id.toLowerCase() === query) || capacity.services.find((service) => service.name.toLowerCase() === query) || capacity.services.find((service) => service.name.toLowerCase().includes(query)) || capacity.services[0];
}
function eligibleStaff(capacity, service) {
  const linkedIds = capacity.links.filter((link) => link.service_id === service.id).map((link) => link.staff_id);
  const ids = linkedIds.length ? linkedIds : capacity.staff.map((member) => member.id);
  return capacity.staff.filter((member) => ids.includes(member.id));
}
function overlaps(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}
async function computeAvailability(env, options = {}) {
  const capacity = await readCapacity(env);
  const service = resolveService(capacity, options.service);
  const date = options.date || todayInTimeZone(capacity.timezone);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { date, timezone: capacity.timezone, service, slots: [] };
  }
  const nowMs = options.nowMs ?? Date.now();
  const weekday = weekdayIndex(date);
  const bounds = dayBounds(date, capacity.timezone);
  const minimumStep = service.duration_minutes + service.buffer_before_minutes + service.buffer_after_minutes;
  const step = Math.max(minimumStep, Number(env.SLOT_MINUTES) || minimumStep);
  const [bookingResult, blockoutResult] = await Promise.all([
    env.DB.prepare(
      `SELECT staff_id, starts_at, ends_at FROM bookings
       WHERE status IN ('confirmed', 'held') AND starts_at < ? AND COALESCE(ends_at, starts_at) > ?`
    ).bind(bounds.end, bounds.start).all(),
    env.DB.prepare(
      "SELECT staff_id, starts_at, ends_at FROM staff_blockouts WHERE starts_at < ? AND ends_at > ?"
    ).bind(bounds.end, bounds.start).all()
  ]);
  const bookings = bookingResult.results || [];
  const blockouts = blockoutResult.results || [];
  const slots = [];
  const seen = /* @__PURE__ */ new Set();
  const members = options.staffId ? eligibleStaff(capacity, service).filter((member) => member.id === options.staffId) : eligibleStaff(capacity, service);
  for (const member of members) {
    const memberTimezone = member.timezone || capacity.timezone;
    const ranges = capacity.hours.filter((row) => row.staff_id === member.id && row.weekday === weekday).map((row) => [toMinutes(row.start_local), toMinutes(row.end_local)]);
    if (!ranges.length) {
      ranges.push(...hourRangesForDate(env.BUSINESS_HOURS || "", date));
    }
    const previousWeekday = (weekday + 6) % 7;
    const carriedOver = capacity.hours.filter((row) => row.staff_id === member.id && row.weekday === previousWeekday).map((row) => [toMinutes(row.start_local), toMinutes(row.end_local)]).filter(([start, end]) => end <= start).map(([start, end]) => [start - 1440, end]);
    if (!capacity.hours.length) {
      carriedOver.push(
        ...hourRangesForDate(env.BUSINESS_HOURS || "", addDays(date, -1)).filter(([start, end]) => end <= start).map(([start, end]) => [start - 1440, end])
      );
    }
    ranges.push(...carriedOver);
    const memberBookings = bookings.filter(
      (row) => !row.staff_id || row.staff_id === member.id || !capacity.staff.some((s) => s.id === row.staff_id)
    );
    const memberBlockouts = blockouts.filter((row) => row.staff_id === member.id);
    for (const [rawStart, rawEnd] of ranges) {
      const rangeStart = rawStart;
      const rangeEnd = rawEnd <= rawStart ? rawEnd + 1440 : rawEnd;
      for (let minute = rangeStart + service.buffer_before_minutes; minute + service.duration_minutes + service.buffer_after_minutes <= rangeEnd; minute += step) {
        const dayShift = Math.floor(minute / 1440);
        const localDateForSlot = addDays(date, dayShift);
        const localTime = toHHMM(minute);
        const candidates = localToUtcCandidates(localDateForSlot, localTime, memberTimezone);
        if (!candidates.length) continue;
        for (const candidate of candidates) {
          if (candidate.ms <= nowMs + 15 * 6e4) continue;
          const startMs = candidate.ms;
          const endMs = startMs + service.duration_minutes * 6e4;
          const occupied = memberBookings.filter((row) => {
            const rowStart = Date.parse(row.starts_at);
            const rowEnd = row.ends_at ? Date.parse(row.ends_at) : rowStart + service.duration_minutes * 6e4;
            return overlaps(
              startMs - service.buffer_after_minutes * 6e4,
              endMs + service.buffer_before_minutes * 6e4,
              rowStart,
              rowEnd
            );
          });
          if (occupied.length >= Math.max(1, service.max_concurrent)) continue;
          const blocked = memberBlockouts.some(
            (row) => overlaps(startMs, endMs, Date.parse(row.starts_at), Date.parse(row.ends_at))
          );
          if (blocked) continue;
          const key = `${member.id}|${candidate.startsAt}`;
          if (seen.has(key)) continue;
          seen.add(key);
          slots.push({
            startsAt: candidate.startsAt,
            endsAt: new Date(endMs).toISOString(),
            localDate: localDateForSlot,
            localTime,
            timezone: memberTimezone,
            tzOffsetMinutes: candidate.offsetMinutes,
            ambiguous: candidate.ambiguous,
            staffId: member.id,
            staffName: member.name,
            serviceId: service.id,
            serviceName: service.name,
            durationMinutes: service.duration_minutes
          });
        }
      }
    }
  }
  slots.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.staffId.localeCompare(b.staffId));
  return { date, timezone: capacity.timezone, service, slots };
}

// src/integrations.ts
function hexToBytes(hex) {
  const clean = hex.replace(/^0x/, "");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}
async function verifyStripeSignature(rawBody, signatureHeader, secret, nowMs = Date.now()) {
  const parts = new Map(
    signatureHeader.split(",").map((pair) => {
      const [key2, ...rest] = pair.split("=");
      return [key2.trim(), rest.join("=").trim()];
    })
  );
  const timestamp = Number(parts.get("t"));
  const signatures = signatureHeader.split(",").map((pair) => pair.trim()).filter((pair) => pair.startsWith("v1=")).map((pair) => pair.slice(3));
  if (!timestamp || !signatures.length) return false;
  if (Math.abs(nowMs / 1e3 - timestamp) > 300) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const payload = new TextEncoder().encode(`${timestamp}.${rawBody}`);
  for (const signature of signatures) {
    try {
      const valid = await crypto.subtle.verify("HMAC", key, hexToBytes(signature), payload);
      if (valid) return true;
    } catch {
    }
  }
  return false;
}
async function verifyTwilioSignature(url, params, signature, authToken) {
  const fields = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const data = url + fields.map(([key2, value]) => `${key2}${value}`).join("");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  const expected = btoa(String.fromCharCode(...new Uint8Array(digest)));
  return expected === signature;
}

// tests/suite.ts
var passed = 0;
var FakeD1 = class {
  data;
  constructor(data) {
    this.data = data;
  }
  prepare(sql) {
    const rows = () => this.query(sql);
    return {
      bind: () => ({
        all: async () => ({ results: rows() }),
        run: async () => ({ changes: 1 })
      }),
      all: async () => ({ results: rows() }),
      run: async () => ({ changes: 1 })
    };
  }
  query(sql) {
    if (sql.includes("FROM staff WHERE active")) return this.data.staff;
    if (sql.includes("FROM services WHERE active")) return this.data.services;
    if (sql.includes("FROM staff_services")) return this.data.links;
    if (sql.includes("FROM staff_availability")) return this.data.hours;
    if (sql.includes("reason FROM staff_blockouts")) return this.data.blockouts;
    if (sql.includes("SELECT staff_id, starts_at, ends_at FROM bookings")) return this.data.bookings;
    if (sql.includes("SELECT staff_id, starts_at, ends_at FROM staff_blockouts")) return this.data.conflictBlockouts;
    return [];
  }
};
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}
function toHex(bytes) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function toBase64(bytes) {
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
  assert.equal(Date.parse(bounds.end) - Date.parse(bounds.start), 25 * 60 * 60 * 1e3);
});
await check("calendar-day helpers stay timezone-neutral", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(weekdayIndex("2026-07-01"), 3);
  assert.deepEqual(
    hourRangesForDate("Mon-Fri 09:00-17:00; Sat 09:00-13:00", "2026-07-01"),
    [[540, 1020]]
  );
  assert.deepEqual(
    hourRangesForDate("Mon-Fri 09:00-17:00; Sat 09:00-13:00", "2026-07-04"),
    [[540, 780]]
  );
});
await check("capacity-aware availability removes booked and blocked slots", async () => {
  const data = {
    staff: [{ id: "s1", name: "Alex", timezone: "America/Chicago", active: 1 }],
    services: [{
      id: "svc",
      name: "checkup",
      duration_minutes: 30,
      buffer_before_minutes: 0,
      buffer_after_minutes: 0,
      max_concurrent: 1,
      price_cents: 0,
      active: 1
    }],
    links: [{ staff_id: "s1", service_id: "svc" }],
    hours: [{ id: "h1", staff_id: "s1", weekday: 3, start_local: "09:00", end_local: "11:00" }],
    blockouts: [],
    bookings: [{ staff_id: "s1", starts_at: "2026-07-01T14:00:00.000Z", ends_at: "2026-07-01T14:30:00.000Z" }],
    conflictBlockouts: [{ staff_id: "s1", starts_at: "2026-07-01T15:00:00.000Z", ends_at: "2026-07-01T15:30:00.000Z" }]
  };
  const env = {
    DB: new FakeD1(data),
    BUSINESS_TIMEZONE: "America/Chicago",
    BUSINESS_HOURS: "Mon-Fri 09:00-17:00",
    BUSINESS_SERVICES: "checkup",
    SLOT_MINUTES: "30"
  };
  const result = await computeAvailability(env, {
    date: "2026-07-01",
    service: "checkup",
    nowMs: Date.parse("2026-06-30T00:00:00Z")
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
      id: "svc",
      name: "cleaning",
      duration_minutes: 60,
      buffer_before_minutes: 0,
      buffer_after_minutes: 10,
      max_concurrent: 1,
      price_cents: 7500,
      active: 1
    }],
    links: [{ staff_id: "s1", service_id: "svc" }],
    hours: [{ id: "h1", staff_id: "s1", weekday: 3, start_local: "09:00", end_local: "13:00" }],
    blockouts: [],
    bookings: [],
    conflictBlockouts: []
  };
  const env = {
    DB: new FakeD1(data),
    BUSINESS_TIMEZONE: "America/Chicago",
    BUSINESS_HOURS: "Mon-Fri 09:00-17:00",
    BUSINESS_SERVICES: "cleaning",
    SLOT_MINUTES: "30"
  };
  const result = await computeAvailability(env, {
    date: "2026-07-01",
    service: "cleaning",
    nowMs: Date.parse("2026-06-30T00:00:00Z")
  });
  assert.deepEqual(result.slots.map((slot) => slot.localTime), ["09:00", "10:10", "11:20"]);
  assert.equal(result.slots[0].endsAt, "2026-07-01T15:00:00.000Z");
});
await check("Stripe webhook signature is verified with Web Crypto", async () => {
  const secret = "whsec_test_secret";
  const raw = '{"id":"evt_1","type":"checkout.session.completed"}';
  const timestamp = Math.floor(Date.now() / 1e3);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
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
  const data = url + "BodySTOPFrom+15551234567";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const signature = toBase64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  assert.equal(await verifyTwilioSignature(url, params, signature, authToken), true);
  assert.equal(await verifyTwilioSignature(url, params, signature, "wrong-token"), false);
});
await new Promise((resolve) => setImmediate(resolve));
console.log(`${passed} checks passed`);
