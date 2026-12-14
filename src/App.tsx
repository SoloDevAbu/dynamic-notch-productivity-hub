import { useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

export function App() {
  const [status, setStatus] = useState("Ready to check");
  const native = isTauri();

  async function check() {
    try {
      setStatus(native ? await invoke<string>("check_setup") : "Browser check passed");
    } catch {
      setStatus("Local check failed");
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-5 text-center text-zinc-50">
      <section>
        <div aria-hidden className="mx-auto mb-8 flex h-11 w-28 items-center justify-end rounded-full border border-white/10 bg-black px-4 shadow-lg">
          <span className="size-3 rounded-full bg-primary shadow-[0_0_16px_#b6fa6880]" />
        </div>
        <h1 className="text-4xl font-semibold tracking-tight">Dynamic Notch</h1>
        <p className="mt-2 text-sm text-zinc-400">{native ? "Desktop" : "Browser"} · Setup preview</p>
        <Button className="mt-8" onClick={check}>
          Run local check <ArrowRight size={16} />
        </Button>
        <p role="status" className="mt-5 flex items-center justify-center gap-2 text-sm text-zinc-300">
          {status.endsWith("passed") && <Check size={16} className="text-primary" />}
          {status}
        </p>
      </section>
    </main>
  );
}
