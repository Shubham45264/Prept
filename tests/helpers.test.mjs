import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDuration,
  generateDates,
  generateSlots,
} from "../lib/helpers.js";

test("formatDuration formats minutes and hours cleanly", () => {
  const base = new Date("2026-12-20T10:00:00Z");
  assert.equal(
    formatDuration(base, new Date("2026-12-20T10:45:00Z")),
    "45m"
  );
  assert.equal(formatDuration(base, new Date("2026-12-20T11:00:00Z")), "1h");
  assert.equal(
    formatDuration(base, new Date("2026-12-20T11:30:00Z")),
    "1h 30m"
  );
});

test("generateDates produces requested number of days", () => {
  const days = generateDates(7);
  assert.equal(days.length, 7);
});

test("generateSlots splits future window into 45m slots and marks booked conflicts", () => {
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const availStart = new Date(futureDate);
  availStart.setHours(9, 0, 0, 0);
  const availEnd = new Date(futureDate);
  availEnd.setHours(11, 0, 0, 0);

  const bookedStart = new Date(futureDate);
  bookedStart.setHours(9, 45, 0, 0);
  const bookedEnd = new Date(futureDate);
  bookedEnd.setHours(10, 30, 0, 0);

  const slots = generateSlots(
    futureDate,
    availStart,
    availEnd,
    [{ startTime: bookedStart, endTime: bookedEnd }],
    45
  );

  // 9:00-9:45 (available), 9:45-10:30 (booked); 10:30-11:15 overflows 11:00
  assert.equal(slots.length, 2);
  assert.equal(slots[0].isBooked, false);
  assert.equal(slots[0].available, true);
  assert.equal(slots[1].isBooked, true);
  assert.equal(slots[1].available, false);
});
