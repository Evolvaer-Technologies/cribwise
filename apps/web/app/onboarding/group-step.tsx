"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase-browser";

export function GroupStep({ busy, setBusy, onReady }: { onReady: () => void; busy: boolean; setBusy: (value: boolean) => void }) {
  const [name, setName] = useState("");
  const [groupId, setGroupId] = useState("");
  const [link, setLink] = useState("");
  useEffect(() => {
    if (!supabase) setLink(window.location.origin + "/groups");
  }, []);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState("");
  const [joined, setJoined] = useState(false);

  async function invite() {
    if (!supabase || busy) return;
    setBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return setStatus("Sign in to create a private group.");
      let id = groupId;
      if (!id) {
        const { data, error } = await supabase.from("cribwise_groups")
          .insert({ name: name.trim(), owner_id: user.id }).select("id").single();
        if (error) throw error;
        id = data.id;
        setGroupId(id);
      }
      const { data, error } = await supabase.rpc("create_cribwise_group_invite", { p_group_id: id });
      if (error || !data) throw error;
      setLink(window.location.origin + "/groups?invite=" + encodeURIComponent(data));
      onReady();
      setStatus("Single-use invite ready. It expires in seven days.");
    } catch {
      setStatus("Couldn’t create the invitation. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    if (!supabase || busy) return;
    let token = code.trim();
    if (token.includes("?")) token = new URLSearchParams(token.split("?")[1]).get("invite") ?? "";
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(token)) return setStatus("Enter a valid Kribwise invitation code or link.");
    setBusy(true);
    try {
      const { error } = await supabase.rpc("accept_cribwise_group_invite", { p_token: token });
      if (error) throw error;
      setJoined(true);
      onReady();
      setStatus("You joined the group.");
    } catch {
      setStatus("Couldn’t join. Check that you’re signed in and the invite is still valid.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus(supabase ? "Invitation copied." : "Demo link copied. This opens the sample group.");
    } catch {
      setStatus("Select the link and copy it manually.");
    }
  }

  return <>
    <section className="setup-create">
      <h2>Create a group</h2>
      <p>Name it, then share the invite link.</p>
      <input aria-label="Group name" placeholder="Flat 4B" value={name} maxLength={80} disabled={busy || !!groupId} onChange={e => setName(e.target.value)} />
      {!supabase || link ? <div className="setup-link">
        <input aria-label="Group link" readOnly value={link || "/groups"} onFocus={e => e.target.select()} />
        <button onClick={copy}>Copy link</button>
      </div> : <button disabled={busy || name.trim().length < 2} onClick={invite}>{groupId ? "Retry invitation" : "Create group & invite"}</button>}
    </section>
    <section className="setup-join">
      <h2>Got an invite code?</h2>
      <div>
        <input aria-label="Invitation code" placeholder="Paste an invite link or code" value={code} onChange={e => setCode(e.target.value)} />
        <button disabled={busy || joined || !code.trim()} onClick={() => supabase ? join() : setStatus("Joining a private group requires a connected account.")}>Join group</button>
      </div>
    </section>
    <p role="status">{status || (supabase ? "Rather look on your own first? You can start a group later." : "Preview only. The link opens the demo group. You can skip this step.")}</p>
  </>;
}
