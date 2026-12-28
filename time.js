export const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

const formatters = new Map();

export function zonedParts(ms, timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(
      timeZone,
      new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
      })
    );
  }
  const parts = Object.fromEntries(
    formatters
      .get(timeZone)
      .formatToParts(ms)
      .filter(item => item.type !== "literal")
      .map(item => [item.type, item.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    second: parts.second
  };
}

export function addDays(date, amount) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
}

export function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value;
}

export function zonedEpoch(date, time, timeZone) {
  const wall = Date.parse(`${date}T${time}:00Z`);
  let guess = wall;
  for (let i = 0; i < 5; i++) {
    const parts = zonedParts(guess, timeZone);
    const delta = wall - Date.parse(`${parts.date}T${parts.time}:${parts.second}Z`);
    if (!delta) return guess;
    guess += delta;
  }
  const parts = zonedParts(guess, timeZone);
  return parts.date === date && parts.time === time ? guess : null;
}

export function httpUrl(value) {
  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}
