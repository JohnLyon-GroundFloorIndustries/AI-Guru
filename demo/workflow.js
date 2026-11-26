/* AI Guru by Ground Floor Industries | Florist exercise | editable source */
/* global module */
(function (root) {
  "use strict";

  // All prices are stored in whole cents. Every name, date, price and inquiry is synthetic.
  const CLOCK = "2027-05-03T16:00:00Z";
  const SOURCE = {
    clock: CLOCK,
    rates: {
      id: "TEST-1", currency: "USD", validFrom: "2027-01-01", validThrough: "2027-12-31",
      approved: true, delivery: 35000,
      items: [
        {key: "personal", name: "Personal bouquet", price: 20000},
        {key: "attendant", name: "Attendant bouquet", price: 8000},
        {key: "tables", name: "Table design", price: 12500},
        {key: "ceremony", name: "Ceremony installation", price: 95000}
      ]
    },
    calendar: {
      id: "CAL-1", asOf: "2027-05-03T15:00:00Z", maxAgeHours: 24,
      dates: {"2027-06-12": "OPEN", "2027-06-19": "BOOKED", "2027-06-26": "OPEN"}
    }
  };
  const BASE = {
    id: "FP-01", revision: 1, date: "2027-06-12", budget: 2500,
    personal: 1, attendant: 4, tables: 12, ceremony: 1
  };
  const CASES = [
    {key: "budget", title: "FP-01 · Open date, over budget", request: {}},
    {key: "fits", title: "FP-02 · Requested design fits", request: {id: "FP-02", budget: 3500}},
    {key: "missing", title: "FP-03 · Missing event date", request: {id: "FP-03", date: ""}},
    {key: "booked", title: "FP-04 · Date already booked", request: {id: "FP-04", date: "2027-06-19"}},
    {key: "stale", title: "FP-05 · Old calendar snapshot", request: {id: "FP-05"}, fault: "stale"},
    {key: "offline", title: "FP-06 · Calendar unavailable", request: {id: "FP-06"}, fault: "calendar-down"},
    {key: "duplicate", title: "FP-07 · Already reviewed", request: {id: "FP-07"}, seed: true},
    {key: "invalid", title: "FP-08 · Invalid table count", request: {id: "FP-08", tables: -1}},
    {key: "badmodel", title: "FP-09 · Draft changes the price", request: {id: "FP-09"}, corruptDraft: true},
    {key: "unknown", title: "FP-10 · Date missing from calendar", request: {id: "FP-10", date: "2027-07-10"}}
  ];
  const ROUTES = {
    scope: "Florist scope review", proposal: "Florist proposal review",
    missing: "Ask for missing details", invalid: "Correct the intake",
    booked: "Discuss another date", unknown: "Check the date manually",
    source: "Check the source manually", duplicate: "Existing review found",
    conflict: "Check the revision", older: "Older revision received"
  };
  const ITEMS = ["personal", "attendant", "tables", "ceremony"];
  const money = value => (value / 100).toLocaleString("en-US", {style: "currency", currency: "USD", maximumFractionDigits: Number.isInteger(value / 100) ? 0 : 2});
  const clone = value => JSON.parse(JSON.stringify(value));
  const present = value => value !== null && value !== undefined && String(value).trim() !== "";
  const validInt = value => /^\d+$/.test(String(value).trim()) && Number.isSafeInteger(Number(value));
  const validDate = value => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const ms = Date.parse(value + "T00:00:00Z");
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
  };

  function sample(key) {
    const entry = CASES.find(item => item.key === key) || CASES[0];
    const source = clone(SOURCE);
    if (entry.fault === "stale") source.calendar.asOf = "2027-05-01T15:00:00Z";
    if (entry.fault === "calendar-down") source.calendar = null;
    return {request: Object.assign({}, BASE, entry.request), source, entry};
  }

  function held(code, reason, next) {
    return {code, title: ROUTES[code], reason, next, reviewable: false};
  }

  function inspectRequest(raw) {
    const fields = ["id", "revision", "date", "budget", ...ITEMS];
    const missing = fields.filter(key => !present(raw[key]));
    if (missing.length) return held("missing", "Missing information: " + missing.join(", ") + ".", "The intake owner requests only the missing information, then runs the checks again.");
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(String(raw.id)) || !validInt(raw.revision) || Number(raw.revision) < 1) {
      return held("invalid", "The inquiry needs a stable ID and a positive whole-number revision.", "Correct the record identifier or revision.");
    }
    if (!validDate(raw.date)) return held("invalid", "The event date is invalid.", "Confirm the date with the inquirer.");
    if (!/^\d+(\.\d{1,2})?$/.test(String(raw.budget).trim()) || Number(raw.budget) <= 0 || !Number.isSafeInteger(Math.round(Number(raw.budget) * 100))) {
      return held("invalid", "The budget must be a positive USD amount with at most two decimal places.", "Ask for a usable budget before comparing scope.");
    }
    if (ITEMS.some(key => !validInt(raw[key]) || Number(raw[key]) > 999) || ITEMS.every(key => Number(raw[key]) === 0)) {
      return held("invalid", "Enter at least one design item. Each count must be a whole number from 0 to 999.", "Confirm quantities with the inquirer.");
    }
    return null;
  }

  function fingerprint(raw) {
    return JSON.stringify([String(raw.id), Number(raw.revision), raw.date, Math.round(Number(raw.budget) * 100), ...ITEMS.map(key => Number(raw[key]))]);
  }

  function evaluate(raw, source, ledger) {
    const error = inspectRequest(raw || {});
    if (error) return error;
    const prior = ledger && ledger.get(String(raw.id));
    if (prior && prior.revision > Number(raw.revision)) return held("older", "A newer revision has already been reviewed.", "Use the current revision in the intake record.");
    if (prior && prior.revision === Number(raw.revision)) {
      if (prior.fingerprint !== fingerprint(raw)) return held("conflict", "This reviewed revision contains different information.", "Check the existing work item. Increment the revision for a confirmed change.");
      return held("duplicate", "This inquiry and revision already have a recorded decision.", "Open the existing decision: " + prior.decision + ".");
    }
    const rates = source && source.rates;
    const calendar = source && source.calendar;
    const now = source && Date.parse(source.clock);
    if (!Number.isFinite(now)) return held("source", "The check time is unavailable.", "Confirm the reference clock before retrying.");
    if (raw.date < new Date(now).toISOString().slice(0, 10)) return held("invalid", "The requested event date has passed.", "Confirm the intended event date.");
    if (!rates || !rates.approved || rates.currency !== "USD" || !present(rates.id) || !validDate(rates.validFrom) || !validDate(rates.validThrough) || raw.date < rates.validFrom || raw.date > rates.validThrough ||
      !Number.isSafeInteger(rates.delivery) || rates.delivery < 0 || !Array.isArray(rates.items) || rates.items.length !== ITEMS.length ||
      ITEMS.some(key => rates.items.filter(item => item.key === key && Number.isSafeInteger(item.price) && item.price >= 0).length !== 1)) {
      return held("source", "An approved, effective USD rate sheet with complete prices is required.", "The price owner restores the approved rates and reruns the checks.");
    }
    if (!calendar || !present(calendar.id) || !calendar.dates || typeof calendar.dates !== "object") {
      return held("source", "Calendar data could not be read.", "The coordinator checks the calendar manually and retries when access returns.");
    }
    const ageHours = (now - Date.parse(calendar.asOf)) / 3600000;
    if (!Number.isFinite(ageHours) || ageHours < 0 || !Number.isFinite(calendar.maxAgeHours) || calendar.maxAgeHours <= 0 || ageHours > calendar.maxAgeHours) {
      return held("source", "The calendar snapshot failed its freshness check.", "The coordinator refreshes the calendar with a timestamp, then reruns the checks.");
    }
    const availability = calendar.dates[raw.date];
    if (availability === "BOOKED") return held("booked", "The calendar marks this date as booked.", "The florist discusses alternate dates with the customer.");
    if (availability !== "OPEN") return held("unknown", "Calendar availability is unconfirmed for this date.", "The coordinator obtains a current status for this date.");
    const lines = rates.items.map(item => ({name: item.name, key: item.key, quantity: Number(raw[item.key]), unit: item.price, total: Number(raw[item.key]) * item.price}));
    lines.push({name: "Delivery and setup", key: "delivery", quantity: 1, unit: rates.delivery, total: rates.delivery});
    const subtotal = lines.reduce((sum, item) => sum + item.total, 0);
    if (!Number.isSafeInteger(subtotal)) return held("source", "The catalog calculation exceeds the supported price range.", "Review the source amounts.");
    const budget = Math.round(Number(raw.budget) * 100);
    const gap = Math.max(0, subtotal - budget);
    const code = gap > 0 ? "scope" : "proposal";
    const ceremony = lines.find(line => line.key === "ceremony");
    const candidate = gap > 0 && ceremony.quantity > 0 && subtotal - ceremony.total <= budget ? subtotal - ceremony.total : null;
    return {
      code, title: ROUTES[code], reason: gap ? "The requested design exceeds the stated budget." : "The requested design fits the stated budget.",
      next: gap ? "A florist discusses the design priorities and chooses whether to suggest a scope change." : "A florist checks details, labor capacity and terms before preparing a proposal.",
      reviewable: true, id: String(raw.id), revision: Number(raw.revision), date: raw.date, catalog: rates.id, calendarId: calendar.id,
      asOf: calendar.asOf, checkTime: source.clock, subtotal, budget, gap, candidate, lines
    };
  }

  // Copy the output to a tool of your choice only when using synthetic classroom data.
  function modelForm(result) {
    if (!result.reviewable) return null;
    return {
      route: result.code, rate_sheet: result.catalog, event_date: result.date,
      subtotal_usd: result.subtotal / 100, budget_usd: result.budget / 100, gap_usd: result.gap / 100,
      florist_note: result.gap ? "Ask which parts of the design matter most. The florist can then discuss a change in scope." : "The requested scope fits the supplied budget. Ask the florist to review availability, labor and terms."
    };
  }
  function modelPrompt(result) {
    const facts = modelForm(result);
    if (!facts) return "";
    delete facts.florist_note;
    return "Draft a short, internal florist handoff for a synthetic training case. The approved facts below are read-only. Copy all six fields exactly, keeping amounts as JSON numbers in USD. Add only florist_note, a plain-language sentence for the florist to review. Mention no extra prices, discounts, dates or commitments. Do not book, send, agree to terms or select a scope change. Return a single JSON object.\n\n" + JSON.stringify(facts, null, 2);
  }
  function validateDraft(result, text) {
    if (!result.reviewable) return {ok: false, message: "Resolve the source or intake hold first."};
    let parsed;
    try { parsed = JSON.parse(text); } catch { return {ok: false, message: "Enter one valid JSON object."}; }
    const expected = modelForm(result);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || Object.keys(parsed).sort().join("|") !== Object.keys(expected).sort().join("|")) {
      return {ok: false, message: "The draft must contain exactly the seven named fields shown in the specimen."};
    }
    const mismatch = Object.keys(expected).filter(key => key !== "florist_note" && expected[key] !== parsed[key]);
    if (mismatch.length) return {ok: false, message: "Mismatch with checked source facts: " + mismatch.join(", ") + "."};
    if (typeof parsed.florist_note !== "string" || !parsed.florist_note.trim() || parsed.florist_note.length > 500) {
      return {ok: false, message: "Add a plain-language florist note of 1–500 characters."};
    }
    return {ok: true, message: "The six structured facts match. The florist must still inspect the wording for promises or invented details."};
  }

  function recordReview(raw, source, ledger, review) {
    const result = evaluate(raw, source, ledger);
    if (!result.reviewable) return {ok: false, message: result.reason};
    if (!review || !review.reviewer || !String(review.reviewer).trim() || !review.checkedFacts || !review.checkedWording) {
      return {ok: false, message: "Identify the reviewer and complete both review checks."};
    }
    const validation = validateDraft(result, review.draft);
    if (!validation.ok) return validation;
    const decision = result.code === "scope" ? "Discuss scope with customer" : "Prepare proposal for human review";
    if (review.decision !== decision) return {ok: false, message: "The selected decision is incompatible with the checked scope."};
    const entry = {id: result.id, revision: result.revision, fingerprint: fingerprint(raw), reviewer: String(review.reviewer).trim(),
      decision, clock: source.clock, catalog: result.catalog, calendarAsOf: result.asOf};
    ledger.set(result.id, entry);
    return {ok: true, message: "Internal review recorded. " + decision + ".", entry};
  }

  function seedReview(raw, source, ledger) {
    const result = evaluate(raw, source, ledger);
    if (!result.reviewable) return;
    const decision = result.code === "scope" ? "Discuss scope with customer" : "Prepare proposal for human review";
    recordReview(raw, source, ledger, {reviewer: "TRAINER", checkedFacts: true, checkedWording: true,
      draft: JSON.stringify(modelForm(result)), decision});
  }

  const api = {CASES, ROUTES, ITEMS, sample, money, evaluate, modelForm, modelPrompt, validateDraft, recordReview, seedReview};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GFIFlo = api;
})(typeof globalThis === "object" ? globalThis : this);
