/* AI Guru by Ground Floor Industries | classroom acceptance checks | node acceptance.js */
(function (root) {
  "use strict";
  const flow = typeof module === "object" && module.exports ? require("./workflow.js") : root.GFIFlo;
  const rows = [];
  function check(id, title, expectation, run) {
    rows.push({id, title, expectation, run});
  }
  function assessment(key, change) {
    const s = flow.sample(key);
    if (change) change(s);
    return flow.evaluate(s.request, s.source, new Map());
  }
  function form(r) {
    return {reviewer: "JL", checkedFacts: true, checkedWording: true, draft: JSON.stringify(flow.modelForm(r)),
      decision: r.code === "scope" ? "Discuss scope with customer" : "Prepare proposal for human review"};
  }
  function observed(yes, actual) {
    return {pass: Boolean(yes), actual: String(actual)};
  }
  function route(id, title, code, key, change) {
    check(id, title, code, () => {
      const r = assessment(key, change);
      return observed(r.code === code && (r.reviewable || !Object.prototype.hasOwnProperty.call(r, "subtotal")), r.code);
    });
  }
  check("A01", "Canonical subtotal, shortfall and scope alternative", "3320 / 820 / 2370 USD; scope review", () => {
    const r = assessment("budget");
    const amounts = [r.subtotal, r.gap, r.candidate].map(n => n / 100).join(" / ");
    return observed(r.code === "scope" && amounts === "3320 / 820 / 2370" && r.lines.length === 5, amounts + " USD; " + r.code);
  });
  route("A02", "Requested design fits", "proposal", "fits");
  route("A03", "Event date absent", "missing", "missing");
  route("A04", "Calendar marks date booked", "booked", "booked");
  route("A05", "Calendar status absent", "unknown", "unknown");
  route("A06", "Calendar snapshot older than 24 hours", "source", "stale");
  route("A07", "Calendar cannot be read", "source", "offline");
  route("A08", "Invalid negative quantity", "invalid", "invalid");
  route("A09", "Fractional table design", "invalid", "budget", s => { s.request.tables = "12.5"; });
  route("A10", "Invalid calendar date", "invalid", "budget", s => { s.request.date = "2027-02-30"; });
  route("A11", "Budget precision beyond cents", "invalid", "budget", s => { s.request.budget = "2500.001"; });
  route("A12", "Missing quantities remain unknown", "missing", "budget", s => { s.request.attendant = ""; });
  route("A13", "Approved price source unavailable", "source", "budget", s => { s.source.rates = null; });
  route("A14", "Catalog withdrawn by price owner", "source", "budget", s => { s.source.rates.approved = false; });
  route("A15", "Event outside catalog effective dates", "source", "budget", s => { s.source.rates.validThrough = "2027-05-31"; });
  route("A16", "Missing catalog item", "source", "budget", s => { s.source.rates.items.pop(); });
  route("A17", "Future calendar snapshot", "source", "budget", s => { s.source.calendar.asOf = "2027-05-04T00:00:00Z"; });
  check("A18", "Compare a budget exactly equal to cost", "proposal; gap 0; one setup fee", () => {
    const r = assessment("budget", s => { s.request.budget = 3320; });
    const count = r.lines.filter(line => line.key === "delivery").length;
    return observed(r.code === "proposal" && r.gap === 0 && count === 1, r.code + "; gap " + r.gap + "; " + count + " fee");
  });
  check("A19", "No scope alternative fits this budget", "scope; no candidate", () => {
    const r = assessment("budget", s => { s.request.budget = 1000; });
    return observed(r.code === "scope" && r.candidate === null, r.code + "; candidate " + r.candidate);
  });
  check("A20", "Generated draft substitutes a price", "reject draft", () => {
    const r = assessment("budget"), draft = flow.modelForm(r);
    draft.subtotal_usd = 3220;
    const val = flow.validateDraft(r, JSON.stringify(draft));
    return observed(!val.ok, val.message);
  });
  check("A21", "Draft injects an unapproved structured field", "reject extra field", () => {
    const r = assessment("budget"), draft = flow.modelForm(r);
    draft.discount_usd = 100;
    const val = flow.validateDraft(r, JSON.stringify(draft));
    return observed(!val.ok, val.message);
  });
  check("A22", "Malformed model response", "reject draft", () => {
    const val = flow.validateDraft(assessment("budget"), "This is a proposal");
    return observed(!val.ok, val.message);
  });
  check("A23", "Text introduces a commitment despite valid structured facts", "facts pass; human wording review still required", () => {
    const s = flow.sample("budget"), ledger = new Map(), r = flow.evaluate(s.request, s.source, ledger), review = form(r);
    const draft = flow.modelForm(r); draft.florist_note = "Your wedding has been booked.";
    review.draft = JSON.stringify(draft); review.checkedWording = false;
    return observed(flow.validateDraft(r, review.draft).ok && !flow.recordReview(s.request, s.source, ledger, review).ok && ledger.size === 0, "structured facts pass; unsigned wording blocks recording");
  });
  check("A24", "Approval attempt without a reviewer", "reject; 0 decisions", () => {
    const s = flow.sample("budget"), ledger = new Map(), r = flow.evaluate(s.request, s.source, ledger), review = form(r);
    review.reviewer = "";
    const v = flow.recordReview(s.request, s.source, ledger, review);
    return observed(!v.ok && ledger.size === 0, v.message + " Decisions: " + ledger.size);
  });
  check("A25", "Proposal action selected for over-budget case", "reject; 0 decisions", () => {
    const s = flow.sample("budget"), ledger = new Map(), r = flow.evaluate(s.request, s.source, ledger), review = form(r);
    review.decision = "Prepare proposal for human review";
    const v = flow.recordReview(s.request, s.source, ledger, review);
    return observed(!v.ok && ledger.size === 0, v.message);
  });
  check("A26", "Source fails between check and human decision", "reject; 0 decisions", () => {
    const s = flow.sample("budget"), ledger = new Map(), r = flow.evaluate(s.request, s.source, ledger);
    s.source.calendar = null;
    const v = flow.recordReview(s.request, s.source, ledger, form(r));
    return observed(!v.ok && ledger.size === 0, v.message);
  });
  check("A27", "Recorded review repeated unchanged", "duplicate; exactly 1 decision", () => {
    const s = flow.sample("budget"), ledger = new Map(), r = flow.evaluate(s.request, s.source, ledger);
    const first = flow.recordReview(s.request, s.source, ledger, form(r));
    const again = flow.recordReview(s.request, s.source, ledger, form(r));
    const retry = flow.evaluate(s.request, s.source, ledger);
    return observed(first.ok && !again.ok && ledger.size === 1 && retry.code === "duplicate", retry.code + "; " + ledger.size + " decision");
  });
  check("A28", "Reused revision carries a different request", "conflict", () => {
    const s = flow.sample("budget"), ledger = new Map();
    flow.seedReview(s.request, s.source, ledger);
    s.request.tables = 8;
    const r = flow.evaluate(s.request, s.source, ledger);
    return observed(r.code === "conflict", r.code);
  });
  check("A29", "Confirmed new revision and older replay", "proposal for 2; reject older revision 1", () => {
    const s = flow.sample("budget"), ledger = new Map();
    flow.seedReview(s.request, s.source, ledger);
    s.request.revision = 2; s.request.ceremony = 0;
    const r = flow.evaluate(s.request, s.source, ledger);
    const newer = flow.recordReview(s.request, s.source, ledger, form(r));
    s.request.revision = 1;
    const old = flow.evaluate(s.request, s.source, ledger);
    return observed(r.code === "proposal" && r.subtotal === 237000 && newer.ok && old.code === "older", r.code + " at " + flow.money(r.subtotal) + "; replay " + old.code);
  });
  check("A30", "Outage clears before retry", "source hold; retry scope; no decision yet", () => {
    const s = flow.sample("offline"), ledger = new Map();
    const first = flow.evaluate(s.request, s.source, ledger);
    s.source.calendar = flow.sample("budget").source.calendar;
    const retry = flow.evaluate(s.request, s.source, ledger);
    return observed(first.code === "source" && retry.code === "scope" && ledger.size === 0, first.code + " → " + retry.code + "; ledger " + ledger.size);
  });

  function runAll() {
    return rows.map(row => {
      try { return Object.assign({id: row.id, title: row.title, expected: row.expectation}, row.run()); }
      catch (error) { return {id: row.id, title: row.title, expected: row.expectation, pass: false, actual: String(error)}; }
    });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = runAll;
    if (require.main === module) {
      const results = runAll();
      console.log("AI Guru by Ground Floor Industries | Florist workflow acceptance");
      for (const r of results) console.log(r.id + " " + (r.pass ? "PASS" : "FAIL") + " " + r.title + " — " + r.actual);
      console.log(results.filter(r => r.pass).length + "/" + results.length + " passed");
      if (results.some(r => !r.pass)) process.exitCode = 1;
    }
  } else root.GFIAcceptance = runAll;
})(typeof globalThis === "object" ? globalThis : this);
