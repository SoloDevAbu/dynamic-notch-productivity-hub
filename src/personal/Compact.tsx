import { useEffect, useState } from "react";
import { Check, AlarmClock, Timer, Video } from "lucide-react";
import { useHub } from "../engine/state";
import { failure } from "../hub/api";
import { change, join, lookup, usePersonal, activityId } from "./api";
import { run } from "./run";
export default function Compact() {
  const activity = useHub((s) => s.activity);
  const agenda = usePersonal((s) => s.agenda);
  const item = agenda.find((i) => activityId(i) === activity?.id) ?? lookup(activity?.id ?? "");
  const [now, tick] = useState(Date.now);
  const at = item?.kind === "next" ? item.at : 0;
  useEffect(() => {
    if (at <= now) return;
    const t = setTimeout(
      () => tick(Date.now()),
      Math.min(2e9, at - now > 3600000 ? at - now - 3600000 : ((at - now) % 60000) + 50),
    );
    return () => clearTimeout(t);
  }, [at, now]);
  const mins = Math.ceil((at - now) / 60000);
  function control(name: string, Icon: typeof Timer, action: () => void) {
    return (
      <button
        type="button"
        title={name}
        aria-label={name}
        onClick={(e) => {
          e.stopPropagation();
          action();
        }}
      >
        <Icon size={15} />
      </button>
    );
  }
  return (
    <div className="compact personal-mini">
      <strong>{mins > 0 && mins <= 60 ? `${mins}m · ${item?.title}` : activity?.title}</strong>
      {item?.kind === "due" && (
        <>
          {control("Complete task", Check, () => void change(item.id, "complete").catch(failure))}
          {control(
            "Snooze reminder",
            AlarmClock,
            () => void change(item.id, "snooze").catch(failure),
          )}
          {control("Start task focus", Timer, () => run("focus", false, item.title))}
        </>
      )}
      {item?.url && control("Join meeting", Video, () => join(item.url))}
    </div>
  );
}
