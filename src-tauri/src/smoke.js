(() => {
  const fail = (reason) => window.__TAURI_INTERNALS__.invoke("smoke_passed",{failure:String(reason).slice(0,250)});
  window.addEventListener("unhandledrejection", event=>fail(event.reason));
  window.addEventListener("error", event=>fail(event.message));
  let clicked = false;
  let cycling = false;
  const bounds = () => window.__TAURI_INTERNALS__.invoke("smoke_bounds");
  async function checkHover(notch, initial) {
    const sameWindow = (sample) => initial.slice(0, 4).every((v, i) => v === sample[i]);
    const check = async (expanded) => {
      for (let i = 0; i < 80; i++) {
        await new Promise(resolve => setTimeout(resolve, 50));
        const sample = await bounds();
        if (!sameWindow(sample)) throw Error("Window moved during hover");
        if (notch.dataset.phase !== (expanded ? "expanded" : "idle")) continue;
        const [left, , right, , x, end, bottom] = sample;
        const box = notch.getBoundingClientRect();
        if (Math.abs(bottom - box.height * devicePixelRatio) > 2) continue;
        if (Math.abs(x + end - (right - left)) > 2) throw Error("Uncentered input region");
        if (!expanded && Math.abs(end - x - box.width * devicePixelRatio) > 2)
          throw Error("Idle margin intercepts input");
        if (expanded && end - x < box.width * devicePixelRatio - 2)
          throw Error("Expanded region clips panel");
        return;
      }
      throw Error("Hover region did not settle");
    };
    let resized = false;
    const resize = () => { resized = true; };
    await check(false);
    window.addEventListener("resize", resize);
    notch.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    await check(true);
    notch.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
    await check(false);
    window.removeEventListener("resize", resize);
    if (resized) throw Error("WebView resized during hover");
  }
  const interval = setInterval(async () => {
    const notch = document.querySelector("[data-mode]");
    if (!notch || cycling || notch.dataset.phase === "transitioning") return;
    if (!clicked && ["idle", "hovered"].includes(notch.dataset.mode) && notch.getBoundingClientRect().width < 370) {
      cycling = true;
      const initial = await bounds();
      if (initial) await checkHover(notch, initial);
      else if (innerWidth >= 370) throw Error("Expected compact window");
      clicked = true;
      cycling = false;
      notch.click();
    }
    if (
      clicked &&
      notch.dataset.mode === "expanded" &&
      document.querySelector('[aria-label="Open settings"]') &&
      innerHeight >= 240 &&
      document.querySelector(".shelf")
    ) {
      clearInterval(interval);
      const call = (request) => window.__TAURI_INTERNALS__.invoke("productivity", { request });
      const live = (request) => window.__TAURI_INTERNALS__.invoke("live_action", { request });
      // The smoke build redirects both preference files to a disposable directory.
      const transfer = changes => window.__TAURI_INTERNALS__.invoke("transfer_settings",{changes});
      const studio = JSON.stringify({version:1,flows:[],active:"Personal"});
      const imported = await transfer({studio,material:"aurora",paint:"#123333",navigation:"labels"});
      if (imported.material !== "aurora" || imported.studio !== studio || imported.paint !== "#123333") throw Error("Studio import");
      for(const invalid of [{material:"unknown"},{paint:"#fffffe"},{startup:true},{studio:"{"}]){
        if(await transfer(invalid).then(()=>true,()=>false))throw Error("Invalid import accepted");
      }
      const restored = await transfer(null);
      if(restored.material!=="solid" || restored.studio!=="" || restored.paint!=="#000000") throw Error("Studio restore");
      const initial = await live({ op: "init" });
      if (initial.prefs.media || initial.prefs.downloads || initial.prefs.battery)
        throw Error("Live consent");
      await live({ op: "configure", patch: { duration: 6000 } });
      if ((await live({ op: "init" })).prefs.duration !== 6000) throw Error("Live preferences");
      if (
        await live({ op: "control", id: "unavailable", action: "play", value: 0 }).then(
          () => true,
          () => false,
        )
      )
        throw Error("Inactive player");
      const personal = request => window.__TAURI_INTERNALS__.invoke("personal",{request});
      const personalPrefs = (await personal({op:"init"})).prefs;
      if (personalPrefs.external) throw Error("Unexpected calendar consent");
      if (await personal({op:"calendars",ask:false}).then(()=>true,()=>false)) throw Error("Disabled calendar read");
      if (await personal({op:"system",action:"unknown",confirmed:false}).then(()=>true,()=>false)) throw Error("Unexpected system action");
      await personal({op:"configure",prefs:{...personalPrefs,lead:15}});
      if ((await personal({op:"init"})).prefs.lead !== 15) throw Error("Planner preferences");
      for(const event of [true,false]){
        await personal({op:"save",item:{title:"Leap",event,wall:"2032-02-29T12:00",zone:"America/New_York",minutes:30,repeat:"YEARLY"}});
        const query={view:event?"events":"all",from:Date.UTC(2032,1,29),to:Date.UTC(2032,2,1),q:"Leap",list:"",offset:0};
        const result=await personal({op:"query",query});
        const id=result.items[0]?.id;
        if (!id||result.items[0].start!==Date.UTC(2032,1,29,17))throw Error("Planner query");
        if(!event)await personal({op:"change",action:"snooze",id});
        await personal({op:"change",action:"delete",id});
      }
      const prefs = await call({ op: "preferences" });
      if (prefs.clipboard.enabled || prefs.notes.shortcut === "Off") throw Error("Module defaults");
      const id = crypto.randomUUID();
      await call({ op: "save", id, title: "Smoke", body: "fixture", markdown: false });
      const page = await call({ op: "list", module: "notes", q: "fixture", kind: "", offset: 0 });
      if (page.items[0]?.id !== id) throw Error("Missing note");
      await call({ op: "remove", module: "notes", id, all: false });
      const tools = (request) => window.__TAURI_INTERNALS__.invoke("file_tools", { request });
      const { options } = await tools({ op: "preferences" });
      options.quality = 81;
      await tools({ op: "configure", options });
      if ((await tools({ op: "preferences" })).options.quality !== 81) throw Error("Tool settings");
      const shelf = await call({
        op: "list",
        module: "shelf",
        q: "Fixture.png",
        kind: "",
        offset: 0,
      });
      const [file] = await tools({ op: "inputs", ids: [shelf.items[0].id], folders: false });
      if ((await tools({ op: "inspect", token: file.token, offset: 0 })).width !== 16)
        throw Error("Image metadata");
      const job = await tools({
        op: "start",
        tokens: [file.token],
        plan: { op: "convert", options },
        choose: false,
      });
      for (let i = 0; i < 100; i++) {
        if ((await tools({ op: "jobs" }))[0]?.state === "complete") break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const [result] = (await tools({ op: "results", job: job.id, offset: 0 })).items;
      if (!result?.added || !result.name.endsWith(".webp") || !result.after)
        throw Error("Image conversion");
      const chained = await tools({op:"chain",job:job.id,plan:{op:"zip",options}});
      for(let i=0;i<100;i++){
        if((await tools({op:"jobs"})).find(j=>j.id===chained.id)?.state==="complete")break;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      const archive=(await tools({op:"results",job:chained.id,offset:0})).items[0];
      if (!archive?.name.endsWith(".zip")||!archive.after)throw Error("Workflow handoff");
      await tools({op:"dismiss",job:chained.id});
      await tools({ op: "dismiss", job: job.id });
      const utility = (request) => window.__TAURI_INTERNALS__.invoke("utility", { request });
      const { prefs: settings } = await utility({ op: "init" });
      if (!settings.launcher.discover || settings.system.background)
        throw Error("Utility defaults");
      await utility({ op: "launch", action: "refresh" });
      if (!Array.isArray(await utility({ op: "catalog" }))) throw Error("Launcher catalog");
      await utility({
        op: "launch",
        action: "web",
        name: "Fixture",
        address: "https://example.test",
      });
      const fixture = (await utility({ op: "catalog" })).find(
        (entry) => entry.custom && entry.label === "Fixture",
      );
      if (fixture?.position == null) throw Error("Shortcut persistence");
      await utility({ op: "launch", action: "remove", id: fixture.id });
      const timer = (action, mode) => utility({ op: "timer", action, mode });
      await timer("select", "stopwatch");
      await timer("start");
      await new Promise((resolve) => setTimeout(resolve, 250));
      const paused = await timer("pause");
      if (paused.status !== "paused" || paused.elapsed < 150) throw Error("Timer clock");
      await timer("reset");
      await timer("select", "pomodoro");
      document.querySelector('button[aria-label="System Monitor"]').click();
      const memory = () => document.querySelector('.metric[data-key="memory"] strong')?.textContent;
      for (let n = 0; n < 80 && !memory()?.includes("%"); n++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (!memory()?.includes("%")) throw Error("Missing native memory sample");
      await window.__TAURI_INTERNALS__.invoke("smoke_passed",{failure:null});
    }
  }, 100);
})();
