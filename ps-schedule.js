export const PS_SCHEDULE_LIST_URL = "https://vis90prd.hkmu.edu.hk/psc/s90prd/EMPLOYEE/PSFT_HR/c/SA_LEARNER_SERVICES.SSR_SSENRL_LIST.GBL";

function decodeHtmlEntities(text) {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : _;
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : _;
    });
}

function stripTags(raw) {
  return decodeHtmlEntities(
    String(raw || "")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value;
}

function normalizeComponent(raw) {
  const cleaned = String(raw || "").trim();
  if (!cleaned) return "";
  return cleaned
    .replace(/^FT\s*/i, "")
    .replace(/^PT\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function to24Hour(hourStr, minStr, ampmStr) {
  let hour = Number(hourStr);
  const minute = Number(minStr);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute < 0 || minute > 59) return "";
  if (ampmStr) {
    const ampm = ampmStr.toUpperCase();
    if (hour < 1 || hour > 12) return "";
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return "";
  }
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function parseDaysPart(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];
  const days = new Set();
  const re = /(?:Thursday|Thurs|Thur|Thu|Th|Tuesday|Tues|Tue|Tu|Wednesday|Wed|We|Monday|Mon|Mo|Friday|Fri|Fr|Saturday|Sat|Sa|Sunday|Sun|Su)/gi;
  let match;
  while ((match = re.exec(text)) !== null) {
    const token = match[0].toLowerCase();
    if (token.startsWith("mo")) days.add(1);
    else if (token.startsWith("tu")) days.add(2);
    else if (token.startsWith("we")) days.add(3);
    else if (token.startsWith("th")) days.add(4);
    else if (token.startsWith("fr")) days.add(5);
    else if (token.startsWith("sa")) days.add(6);
    else if (token.startsWith("su")) days.add(0);
  }
  return [...days].sort((a, b) => a - b);
}

function parseScheduleText(raw) {
  const text = stripTags(raw);
  if (!text || /^tba$/i.test(text)) return null;
  const match = text.match(/^([A-Za-z,\s/]+?)\s+(\d{1,2}):(\d{2})\s*(AM|PM)?\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return null;
  const days = parseDaysPart(match[1]);
  if (!days.length) return null;
  const startTime = to24Hour(match[2], match[3], match[4] || (match[7] ? match[7] : ""));
  const endTime = to24Hour(match[5], match[6], match[7] || "");
  if (!startTime) return null;
  return { days, startTime, endTime: endTime || "" };
}

function parseDatesText(raw) {
  const text = stripTags(raw);
  if (!text) return { startDate: "", endDate: "" };
  const match = text.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s*[-–]\s*(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) return { startDate: "", endDate: "" };
  const s = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  const e = `${match[4]}-${match[5].padStart(2, "0")}-${match[6].padStart(2, "0")}`;
  return {
    startDate: isValidIsoDate(s) ? s : "",
    endDate: isValidIsoDate(e) ? e : ""
  };
}

function extractElementTextByIdPrefix(html, prefix) {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<(?:span|a|div)[^>]*\\bid=["']${escaped}\\d+["'][^>]*>([\\s\\S]*?)<\\/(?:span|a|div)>`, "i");
  const match = html.match(re);
  return match ? stripTags(match[1]) : "";
}

export function detectPeopleSoftPageKind(html) {
  if (typeof html !== "string" || !html.trim()) return "unknown";
  const hasListMarkers = html.includes("CLASS_MTG_VW$scroll$") || html.includes("DERIVED_REGFRM1_DESCR20$");
  const hasWeeklyMarkers = html.includes("WEEKLY_SCHED_HTMLAREA") || /id=["']SSR_SSENRL_SCHD_W["']/i.test(html);
  if (!hasListMarkers && !hasWeeklyMarkers) {
    if (/cmd=login|cmd=expire|PT_LOGIN|signon\.html|name=["']userid["']|login\.microsoftonline\.com/i.test(html)) {
      return "login";
    }
  }
  if (hasListMarkers || (html.includes("SSR_SSENRL_LIST") && html.includes("PAGROUPDIVIDER"))) {
    return "list";
  }
  if (hasWeeklyMarkers || (html.includes("SSR_SS_WEEK") && !hasListMarkers)) {
    return "weekly";
  }
  if (html.includes("SSR_DUMMY_RECV1") || html.includes("DERIVED_SSS_SCT_SSR_PB_GO") || /Select a Term/i.test(html)) {
    return "term_select";
  }
  return "unknown";
}

function dayOrderKey(days) {
  if (!Array.isArray(days) || !days.length) return 99;
  const order = d => (d === 0 ? 7 : d);
  return Math.min(...days.map(order));
}

export function parsePeopleSoftScheduleHtml(html) {
  const kind = detectPeopleSoftPageKind(html);
  if (kind !== "list") {
    return { kind, termTitle: "", items: [], skippedCount: 0 };
  }

  const termMatch = html.match(/id=["']DERIVED_REGFRM1_SSR_STDNTKEY_DESCR\$5\$["'][^>]*>([\s\S]*?)<\/span>/i);
  const rawTerm = termMatch ? stripTags(termMatch[1]) : "";
  const termTitle = rawTerm.split("|")[0].trim();

  const blockStarts = [];
  const blockRe = /id=["']win0divDERIVED_REGFRM1_DESCR20\$\d+["']/gi;
  let bMatch;
  while ((bMatch = blockRe.exec(html)) !== null) {
    blockStarts.push(bMatch.index);
  }

  const blocks = [];
  if (blockStarts.length) {
    for (let i = 0; i < blockStarts.length; i++) {
      const start = blockStarts[i];
      const end = i + 1 < blockStarts.length ? blockStarts[i + 1] : html.length;
      blocks.push(html.slice(start, end));
    }
  } else {
    blocks.push(html);
  }

  const merged = new Map();
  let skippedCount = 0;

  for (const block of blocks) {
    const headingMatch = block.match(/<td[^>]*class=["'][^"']*PAGROUPDIVIDER[^"']*["'][^>]*>([\s\S]*?)<\/td>/i);
    if (!headingMatch) continue;
    const heading = stripTags(headingMatch[1]);
    if (!heading) continue;

    const status = extractElementTextByIdPrefix(block, "STATUS$");
    if (status && !/^enrolled$/i.test(status)) {
      skippedCount++;
      continue;
    }

    const dashIdx = heading.indexOf(" - ");
    const courseDisplay = (dashIdx > 0 ? heading.slice(0, dashIdx) : heading).trim();
    const courseTitle = (dashIdx > 0 ? heading.slice(dashIdx + 3) : "").trim();
    const courseCode = courseDisplay.replace(/\s+/g, "").toUpperCase();

    const rowRe = /<tr[^>]*\bid=["']trCLASS_MTG_VW\$\d+_row\d+["'][^>]*>([\s\S]*?)<\/tr>/gi;
    let currentSection = "";
    let currentComp = "";
    let rowMatch;

    while ((rowMatch = rowRe.exec(block)) !== null) {
      const rowHtml = rowMatch[1];
      const section = extractElementTextByIdPrefix(rowHtml, "MTG_SECTION$");
      const comp = extractElementTextByIdPrefix(rowHtml, "MTG_COMP$");
      const schedRaw = extractElementTextByIdPrefix(rowHtml, "MTG_SCHED$");
      const locRaw = extractElementTextByIdPrefix(rowHtml, "MTG_LOC$");
      const datesRaw = extractElementTextByIdPrefix(rowHtml, "MTG_DATES$");

      if (section) currentSection = section;
      if (comp) currentComp = normalizeComponent(comp);

      const parsedSched = parseScheduleText(schedRaw);
      if (!parsedSched) continue;

      const room = (locRaw && !/^tba$/i.test(locRaw) ? locRaw : "").slice(0, 60);
      const { startDate, endDate } = parseDatesText(datesRaw);
      const key = `${courseDisplay}|${currentSection}|${parsedSched.days.join(",")}|${parsedSched.startTime}|${parsedSched.endTime}|${room}`;

      const existing = merged.get(key);
      if (existing) {
        if (startDate && (!existing.startDate || startDate < existing.startDate)) existing.startDate = startDate;
        if (endDate && (!existing.endDate || endDate > existing.endDate)) existing.endDate = endDate;
        if (startDate && endDate) {
          if (!Array.isArray(existing.dateRanges)) existing.dateRanges = [];
          if (!existing.dateRanges.some(r => r.start === startDate && r.end === endDate)) {
            existing.dateRanges.push({ start: startDate, end: endDate });
            existing.dateRanges.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
          }
        }
        existing.segmentCount += 1;
        continue;
      }

      const nameParts = [courseDisplay];
      if (currentSection) nameParts.push(currentSection);
      const baseName = nameParts.join(" ");
      const fullName = currentComp ? `${baseName} · ${currentComp}` : baseName;

      merged.set(key, {
        key,
        courseCode,
        courseDisplay,
        courseTitle,
        section: currentSection,
        component: currentComp,
        name: fullName.slice(0, 100),
        days: parsedSched.days,
        time: parsedSched.startTime,
        endTime: parsedSched.endTime,
        room,
        startDate,
        endDate,
        dateRanges: startDate && endDate ? [{ start: startDate, end: endDate }] : [],
        segmentCount: 1
      });
    }
  }

  const items = [...merged.values()].sort((a, b) => {
    const da = dayOrderKey(a.days);
    const db = dayOrderKey(b.days);
    if (da !== db) return da - db;
    const t = a.time.localeCompare(b.time);
    if (t !== 0) return t;
    return a.name.localeCompare(b.name);
  });

  return { kind: "list", termTitle, items, skippedCount };
}

export function parseTimeToMinutes(hhmm) {
  if (typeof hhmm !== "string") return null;
  const match = hhmm.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function extractCourseCodeKey(name) {
  const text = String(name || "").trim();
  const match = text.match(/^([A-Z]{2,6}\s*[A-Z]?\d{3,5}[A-Z0-9]*)/i);
  if (match) return match[1].toUpperCase().replace(/\s+/g, "");
  return text.toUpperCase().replace(/\s+/g, "");
}

export function layoutDayEvents(dayEvents) {
  const sorted = (Array.isArray(dayEvents) ? dayEvents : [])
    .filter(ev => Number.isFinite(ev?.startMin) && Number.isFinite(ev?.endMin) && ev.endMin > ev.startMin)
    .map(ev => ({ ...ev }))
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin || String(a.id || "").localeCompare(String(b.id || "")));

  const clusters = [];
  let current = [];
  let clusterEnd = -Infinity;
  for (const ev of sorted) {
    if (!current.length || ev.startMin < clusterEnd) {
      current.push(ev);
      if (ev.endMin > clusterEnd) clusterEnd = ev.endMin;
    } else {
      clusters.push(current);
      current = [ev];
      clusterEnd = ev.endMin;
    }
  }
  if (current.length) clusters.push(current);

  const placed = [];
  for (const cluster of clusters) {
    const laneEnds = [];
    for (const ev of cluster) {
      let lane = laneEnds.findIndex(end => end <= ev.startMin);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(ev.endMin);
      } else {
        laneEnds[lane] = ev.endMin;
      }
      ev.colIndex = lane;
    }
    const colCount = Math.max(1, laneEnds.length);
    for (const ev of cluster) {
      ev.colCount = colCount;
      placed.push(ev);
    }
  }
  return placed;
}
