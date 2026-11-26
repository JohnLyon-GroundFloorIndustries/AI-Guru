/* AI Guru by Ground Floor Industries | classroom lab controls */
(function () {
  "use strict";
  const flow = window.GFIFlo;
  const $ = id => document.getElementById(id);
  const fields = ["id", "revision", "date", "budget", ...flow.ITEMS];
  const ledger = new Map();
  let sample, result;
  const node = (tag, text) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  function row(cells, heading) {
    const tr = node("tr");
    for (const val of cells) {
      const cell = node(heading ? "th" : "td", val);
      if (heading) cell.scope = "col";
      tr.appendChild(cell);
    }
    return tr;
  }
  function inputs() { return Object.fromEntries(fields.map(key => [key, $(key).value])); }
  function clearReview() {
    $("draft").value = "";
    $("draft-result").textContent = "";
    $("action").value = "";
    $("reviewer").value = "";
    $("check-facts").checked = false;
    $("check-words").checked = false;
    $("record-result").textContent = "";
  }
  function clearOutput() {
    result = null;
    $("decision").replaceChildren(node("p", "Run the checks to see who acts next."));
    $("calculation").hidden = true;
    $("review").hidden = true;
    clearReview();
  }
  function renderLog() {
    const lines = Array.from(ledger.values(), rec => node("li", rec.id + " · Revision " + rec.revision + " · " + rec.decision + " · " + rec.reviewer));
    $("log").replaceChildren(...(lines.length ? lines : [node("li", "No internal decisions recorded.")]));
  }
  function load() {
    sample = flow.sample($("case").value);
    for (const key of fields) $(key).value = sample.request[key];
    if (sample.entry.seed && !ledger.has(sample.request.id)) flow.seedReview(sample.request, sample.source, ledger);
    const cal = sample.source.calendar;
    $("source-status").textContent = "Exercise clock: 3 May 2027, 16:00 UTC. Calendar snapshot: " + (cal ? cal.asOf.replace("T", " ").replace("Z", " UTC") : "unavailable") + ".";
    clearOutput();
    renderLog();
  }
  function run() {
    clearReview();
    result = flow.evaluate(inputs(), sample.source, ledger);
    $("decision").replaceChildren(node("h3", result.title), node("p", result.reason + " " + result.next));
    $("calculation").hidden = !result.reviewable;
    $("review").hidden = !result.reviewable;
    if (!result.reviewable) return;
    $("lines").replaceChildren(...result.lines.map(item => row([item.name, item.quantity, flow.money(item.unit), flow.money(item.total)])));
    $("subtotal").textContent = flow.money(result.subtotal);
    $("budget-out").textContent = flow.money(result.budget);
    $("gap").textContent = flow.money(result.gap);
    $("candidate").textContent = result.candidate !== null
      ? "Florist-reviewed alternative: removing the ceremony installation brings the pre-tax subtotal to " + flow.money(result.candidate) + ". Ask the customer which element matters most before changing the scope."
      : result.gap ? "The florist must discuss a scope change. The sample rule found no within-budget ceremony-removal option." : "The florist still confirms staffing, design details, taxes and contract terms.";
    $("evidence").textContent = "Rate sheet " + result.catalog + " · Calendar " + result.calendarId + " · Snapshot " + result.asOf.replace("T", " ").replace("Z", " UTC") + ".";
    $("prompt").textContent = flow.modelPrompt(result);
  }
  function changedDraft() {
    $("draft-result").textContent = "";
    $("record-result").textContent = "";
    $("check-words").checked = false;
    $("check-facts").checked = false;
  }
  for (const choice of flow.CASES) {
    const option = node("option", choice.title); option.value = choice.key; $("case").appendChild(option);
  }
  const pricing = flow.sample("budget").source.rates;
  $("rates").replaceChildren(...pricing.items.map(i => row([i.name, flow.money(i.price)])), row(["Delivery and setup per event", flow.money(pricing.delivery)]));
  $("case").addEventListener("change", load);
  for (const key of fields) $(key).addEventListener("input", clearOutput);
  $("intake").addEventListener("submit", event => { event.preventDefault(); run(); });
  $("specimen").addEventListener("click", () => {
    if (!result || !result.reviewable) return;
    const draft = flow.modelForm(result);
    if (sample.entry.corruptDraft) draft.subtotal_usd -= 100;
    $("draft").value = JSON.stringify(draft, null, 2);
    changedDraft();
    $("draft-result").textContent = "Offline specimen loaded. Check the facts before using the wording.";
  });
  $("draft").addEventListener("input", changedDraft);
  $("validate").addEventListener("click", () => {
    if (result) $("draft-result").textContent = flow.validateDraft(result, $("draft").value).message;
  });
  $("select-prompt").addEventListener("click", () => {
    const selection = window.getSelection();
    const range = document.createRange(); range.selectNodeContents($("prompt"));
    selection.removeAllRanges(); selection.addRange(range);
    $("draft-result").textContent = "Prompt selected. Use your browser’s Copy command.";
  });
  $("record").addEventListener("click", () => {
    const recorded = flow.recordReview(inputs(), sample.source, ledger, {
      reviewer: $("reviewer").value, checkedFacts: $("check-facts").checked, checkedWording: $("check-words").checked,
      draft: $("draft").value, decision: $("action").value
    });
    $("record-result").textContent = recorded.message + (recorded.ok ? " Run checks again to see the duplicate-revision hold." : "");
    renderLog();
  });
  $("run-tests").addEventListener("click", () => {
    const checks = window.GFIAcceptance(), passed = checks.filter(it => it.pass).length;
    $("test-status").textContent = passed + " of " + checks.length + " checks passed.";
    const details = node("details"); details.appendChild(node("summary", "Inspect expected and observed results"));
    const scroll = node("div"); scroll.className = "scroll"; scroll.tabIndex = 0; scroll.setAttribute("role", "region"); scroll.setAttribute("aria-label", "Acceptance results");
    const table = node("table"), head = node("thead"), body = node("tbody");
    head.appendChild(row(["Case", "Expected", "Observed"], true));
    for (const c of checks) body.appendChild(row([c.id + " · " + c.title, c.expected, (c.pass ? "PASS · " : "FAIL · ") + c.actual]));
    table.append(head, body); scroll.appendChild(table); details.appendChild(scroll); $("test-detail").replaceChildren(details);
  });
  load();
})();
