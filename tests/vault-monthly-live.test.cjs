"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."),file=p=>fs.readFileSync(path.join(root,p),"utf8");
const profit=require("../scripts/profit-monthly.js");
test("the VaultSphere production CNAME matches the user's actual domain",()=>{
 assert.equal(file("CNAME").trim(),"vaultsphere.nextdimensioncustoms.in");
});
test("monthly chart and detail exist beneath the existing account table, retaining production navigation",()=>{
 const html=file("Routes/accounting.html");
 assert.ok(html.indexOf('id="reportSection"')<html.indexOf('id="profitMonthlySection"'));
 assert.ok(html.indexOf('id="profitMonthDetail"')>html.indexOf('id="profitMonthlyChart"'));
 for(const id of ["profitChartFY","profitMonthlyChart","profitMonthlyTable","profitChartMonth","profitMonthDetailSummary","profitMonthDetailAccounts"])
  assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(html,/scripts\/profit-monthly\.js\?v=20270101-global-tables3/);
 assert.match(html,/scripts\/accounting-workspace\.js\?v=20270101-global-tables3/);
 assert.match(html,/scripts\/navigation\.js\?v=20261224-priority-more/);
 assert.match(html,/data-build="vaultsphere-live-monthly-20270101"/);
});
test("fiscal-year months show April through today and historical April-March",()=>{
 assert.deepEqual(profit.monthKeys(2026,"2027-01-01"),["2026-04","2026-05","2026-06","2026-07","2026-08","2026-09","2026-10","2026-11","2026-12","2027-01"]);
 assert.equal(profit.monthKeys(2025,"2027-01-01").length,12);
 assert.deepEqual(profit.monthRange("2024-02"),{from:"2024-02-01",to:"2024-02-29"});
 assert.deepEqual(profit.monthRange("2027-02"),{from:"2027-02-01",to:"2027-02-28"});
});
test("monthly detail reuses authorized P&L report, cards, and account rows without changing the main filters",()=>{
 const js=file("scripts/accounting-workspace.js");
 assert.match(js,/profitMonthDetailSummary"\)\.innerHTML=metricCards\(report\.summaryMetrics\|\|\[\]\)/);
 assert.match(js,/VaultCloud\.fetchReport\("profit",\{\.\.\.dates,centre,query:""\}/);
 assert.match(js,/refreshFallbackMonths\(cacheKey,requestId,signal,centre\)/);
 assert.match(js,/monthlyChart\?\.setVisible\(module==="profit"\)/);
 assert.match(js,/showMonthOptions\(cached\.monthlyProfitLoss\|\|\[\]\)/);
 assert.match(js,/selectableCentres\(\)/);
 assert.match(js,/module==="unclosed-customers"/);
});
test("chart supports native canvas when Chart.js is absent and CSS controls hidden state",()=>{
 const chart=file("scripts/profit-monthly.js"),css=file("styles/accounting.css");
 assert.match(chart,/function drawCanvas\(/);
 assert.match(chart,/if\(typeof globalThis.Chart!=="function"\)\{drawCanvas\(canvas,rows\)/);
 assert.match(css,/\.vault-profit-monthly\[hidden\]\{display:none\}/);
 assert.match(css,/\.vault-profit-month-detail/);
});

test("monthly selectors have bounded touch-friendly heights and chart fits its wrapper",()=>{const css=file("styles/accounting.css"),js=file("scripts/profit-monthly.js");assert.match(css,/select\.report-dropdown\{flex:0 0 44px;height:44px;min-height:44px;max-height:44px/);assert.ok(js.includes("height=canvas.parentElement.clientHeight||250"));assert.ok(css.includes("max-height:100%"));});

test("both monthly tables use the shared preview and reset filters on period changes",()=>{assert.ok(file("scripts/profit-monthly.js").includes("VaultPreview?.mount(table,{search:true})"));assert.ok(file("scripts/accounting-workspace.js").includes("VaultPreview.mount(table,{search:true})"));assert.ok(file("scripts/report-preview.js").includes("resetFilters = false"));});
