import { useEffect, useState } from "react";

const tabs = [
  { label: "Homes", targets: ["shared-comparisons", "add-comparison"] },
  { label: "Members", targets: ["group-members", "group-invite", "household-profile-title"] },
  { label: "Priorities", targets: ["group-preferences", "shared-requirements-title", "collective-suitability-title"] },
  { label: "Budget", targets: ["private-budget", "allocations-title"] },
  { label: "Votes", targets: ["household-decisions-title", "group-votes-title", "decision-history-title"] },
  { label: "Viewings", targets: ["viewings-title"] },
] as const;

export type GroupTab = typeof tabs[number]["label"];

export function useGroupTab(groupId?: string) {
  const [targetId, setTargetId] = useState("");
  const current = tabs.find(item => item.targets.some(target => target === targetId) || targetId === "tab-" + item.label);
  const active = current?.label ?? "Homes";
  useEffect(() => {
    if (!groupId) return;
    function followLink() {
      setTargetId(window.location.hash.slice(1));
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, [groupId]);

  useEffect(() => {
    if (!groupId) return;
    if (!current || targetId.startsWith("tab-")) return;
    const target = document.getElementById(targetId);
    if (target?.parentElement instanceof HTMLDetailsElement) target.parentElement.open = true;
    target?.scrollIntoView?.({ block: "start" });
  }, [current, targetId, groupId]);

  function changeTab(tab: GroupTab) {
    setTargetId("tab-" + tab);
    if (window.location.hash !== "#tab-" + tab) window.history.pushState(null, "", "#tab-" + tab);
  }
  return { active, changeTab };
}

export function GroupTabs({ active, changeTab }: ReturnType<typeof useGroupTab>) {
  return (
    <div className="private-tabs" role="tablist" aria-label="Private group sections">
      {tabs.map(({ label }, index) => (
        <button key={label} type="button" id={"tab-" + label} role="tab"
          aria-selected={active === label} aria-controls="group-tab-content"
          tabIndex={active === label ? 0 : -1}
          onClick={() => changeTab(label)}
          onKeyDown={event => {
            const next = { ArrowRight: (index + 1) % tabs.length,
              ArrowLeft: (index + tabs.length - 1) % tabs.length,
              Home: 0, End: tabs.length - 1 }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            const target = tabs[next].label;
            changeTab(target);
            document.getElementById("tab-" + target)?.focus();
          }}>
          {label}
        </button>
      ))}
    </div>
  );
}
