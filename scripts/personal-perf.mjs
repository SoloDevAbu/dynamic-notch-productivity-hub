// Local fixtures measure webview work, never external player or disk latency.
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { quantile } from "./comparison.mjs";
const server = await preview({ preview: { host: "127.0.0.1", port: 4177, strictPort: true } });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
try {
  const page = await browser.newPage();
  const errors = [];
  const origin = "http://127.0.0.1:4177";
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => {
    if (new URL(r.request().url()).origin === origin) return r.continue();
    errors.push("external request");
    return r.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem("live-fixture", "test");
    localStorage.setItem(
      "live-prefs",
      JSON.stringify({ media: true, downloads: true, changes: false }),
    );
  });
  const cdp = await page.context().newCDPSession(page);
  async function heap() {
    await cdp.send("HeapProfiler.collectGarbage");
    return (await cdp.send("Runtime.getHeapUsage")).usedSize;
  }
  await page.addInitScript(() => localStorage.setItem("notch-preview", JSON.stringify({initial:"expanded",pinned:true,hover:false,reduced:true})));
  await page.goto(origin);
  const click = name => page.getByRole("button",{name,exact:true}).click();
  await click("Focus Timer");
  await click("Start");
  await click("Reminders");
  await click("New reminder");
  await page.getByLabel("Title",{exact:true}).fill("Deadline");
  await page.getByLabel("Due",{exact:true}).fill("2020-03-10T10:00");
  await click("Save");
  await page.waitForSelector(".task-row");
  await click("Calendar");
  await page.waitForSelector(".month-grid");
  await click("Quick Actions");
  await page.waitForSelector(".action-grid");
  const before=await heap();
  const samples=await page.evaluate(async()=>{
    const nav=name=>document.querySelector('.panel nav [aria-label="'+name+'"]').click();
    const wait=async ready=>{
      for(let j=0;j<100;j++){
        await new Promise(r=>requestAnimationFrame(r));
        if(ready())return;
      }
      throw Error("Interaction stalled");
    };
    const actions=[],render=[],switches=[];
    for(let n=0;n<1000;n++){
      const button=document.querySelector('.action-grid button[aria-pressed]:enabled');
      const current=button.ariaPressed;
      const start=performance.now();
      button.click();
      await wait(()=>button.ariaPressed!==current);
      actions.push(performance.now()-start);
    }
    for(let n=0;n<20;n++){
      const start=performance.now();
      nav("Calendar");
      await wait(()=>document.querySelector(".month-grid"));
      switches.push(performance.now()-start);
      for(const name of ["Next date","Previous date","Next date","Previous date"]){
        const first=()=>document.querySelector(".month-grid button").ariaLabel;
        const old=first(),t=performance.now();
        document.querySelector('[aria-label="'+name+'"]').click();
        await wait(()=>first()!==old);
        render.push(performance.now()-t);
      }
      nav("Reminders");
      await wait(()=>document.querySelector(".task-row"));
      nav("Quick Actions");
      await wait(()=>document.querySelector(".action-grid"));
    }
    return {actions,render,switches};
  });
  const active=await heap();
  await page.waitForTimeout(process.env.PERF_EXTENDED==="true"?60000:2000);
  const recovered=await heap();
  const report={before,active,recovered};
  for(const [name,data] of Object.entries(samples))report[name+"P95ms"]=Number(quantile(data,0.95).toFixed(3));
  mkdirSync("reports/perf",{recursive:true});
  writeFileSync("reports/perf/personal-web.json",JSON.stringify({samples,report}));
  console.log("::notice title=Personal UI::"+JSON.stringify(report));
  assert.deepEqual(errors,[]);
  assert.equal(samples.actions.length,1000);
  assert.equal(samples.render.length,80);
  assert(recovered-before<8*1024*1024,"personal workload retained more than 8 MiB");
} finally {
  await browser.close();
  server.httpServer.close();
}
