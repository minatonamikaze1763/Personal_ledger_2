const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const cloud=fs.readFileSync(require.resolve("../scripts/cloud.js"),"utf8");
const accounting=fs.readFileSync(require.resolve("../scripts/accounting-workspace.js"),"utf8");
function section(source,start,end){return source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));}
test("shared API waits without a client deadline, preserving explicit cancellation only",async()=>{
 const calls=[];
 const ctx=vm.createContext({performance,token:()=>"session",API:"https://example.invalid",fetch:async(url,opts)=>{calls.push(opts);return {ok:true,json:async()=>({ok:true}),headers:{get:()=>null}};}});
 vm.runInContext(section(cloud,"  async function api(","  function banner("),ctx);
 const signal=new AbortController().signal;
 assert.equal((await ctx.api("/bootstrap")).ok,true);
 await ctx.api("/report?module=journal","GET",undefined,{signal});
 await ctx.api("/bootstrap","POST",{});
 assert.equal(calls[0].signal,undefined);
 assert.equal(calls[1].signal,signal);
 assert.equal(calls[2].signal,undefined);
 assert.doesNotMatch(cloud,/AbortSignal\.timeout|vault-load-retry/);
});
test("workspace automatically retries transient reads and stops on auth failure",async()=>{
 let attempts=0;const delays=[],messages=[];
 const ctx=vm.createContext({token:()=>"session",banner:m=>messages.push(m),setTimeout:(fn,ms)=>{delays.push(ms);fn();},api:async()=>{attempts++;if(attempts===1)throw new TypeError("network");if(attempts===2)throw Object.assign(new Error("unavailable"),{status:503});return {state:"authoritative"};}});
 vm.runInContext(section(cloud,"  function isTransientBootstrapError(","  async function load()"),ctx);
 assert.equal((await ctx.fetchBootstrap()).state,"authoritative");
 assert.deepEqual(delays,[1000,2000]);assert.equal(messages.length,2);
 ctx.api=async()=>{throw Object.assign(new Error("unauthorized"),{status:401});};
 await assert.rejects(ctx.fetchBootstrap(),/unauthorized/);
 assert.equal(delays.length,2);
});
function reportHarness(){
 const nodes={module:{value:"journal"},query:{value:""},summary:{},outstandingCards:{},refresh:{},profitMonthlySection:{hidden:true}};
 const active=[],requests=[],renders=[],notices=[];
 const ctx=vm.createContext({AbortController,busy:false,monthlyChart:null,cancelMonthDetail(){},reportCache:new Map(),workflowLoaded:false,auditLoaded:false,headers:[],rows:[],balanceExportSummary:[],$:id=>nodes[id],filters:()=>({from:"",to:"",centre:""}),updateReportControls(){},reportLoading:v=>active.push(v),draw(){},render:id=>renders.push([nodes.module.value,id]),invalidateReports(){},VaultDialog:{notice:async v=>notices.push(v)},VaultCloud:{fetchReport:(module,filters,{signal})=>new Promise((resolve,reject)=>requests.push({module,signal,resolve,reject})),audit:({signal})=>new Promise(resolve=>requests.push({module:"audit",signal,resolve})),workflow:async()=>({requests:[],schedules:[]})}});
 vm.runInContext(section(accounting,"let currentRequestId =","const metric=")+section(accounting,"const specialReport =","async function init()"),ctx);
 return {ctx,nodes,active,requests,renders,notices};
}
const result={headers:["Account"],rows:[],summary:"",summaryMetrics:[],balanceExportSummary:[],outstandingHTML:""};
test("superseded requests cannot overwrite report or hide its loader",async()=>{
 const {ctx,nodes,active,requests,renders,notices}=reportHarness();
 const first=ctx.selectReport();nodes.module.value="trial";const second=ctx.selectReport();
 assert.equal(requests[0].signal.aborted,true);
 requests[0].reject(Object.assign(new Error("aborted"),{name:"AbortError"}));await first;
 assert.equal(active.at(-1),true);assert.equal(notices.length,0);
 requests[1].resolve(result);await second;
 assert.equal(active.at(-1),false);assert.equal(renders.length,1);assert.equal(renders[0][0],"trial");
 await ctx.selectReport();assert.equal(requests.length,2,"cached report needs no request");
});
test("switching to audit cancels prior remote report and ignores late response",async()=>{
 const {ctx,nodes,active,requests,renders}=reportHarness();
 const first=ctx.selectReport();nodes.module.value="audit";const second=ctx.selectReport();
 assert.equal(requests[0].signal.aborted,true);
 requests[0].resolve(result);await first;assert.equal(active.at(-1),true);assert.equal(renders.length,0);
 requests[1].resolve({events:[]});await second;assert.equal(active.at(-1),false);assert.equal(renders[0][0],"audit");
});
