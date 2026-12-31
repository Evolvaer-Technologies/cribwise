"use client";

import { IntentLink } from "../intentions/entry";
import { GroupTabs, useGroupTab } from "./group-tabs";
import { ShareLink } from "./share-link";

import { ExplanationPanel } from "../intelligence/explanation-panel";

import { ContributionPlanner } from "../contribution-planner";

import Link from "next/link";
import { GroupHero } from "./group-hero";
import { SiteFooter } from "../site-frame";
import { useLibrary } from "../library";

import { AccountPage } from "../account/account-page";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase-browser";
import { type LocalOption } from "../../lib/local-comparisons";
import { PhotoGallery } from "../c/[publicId]/photo-gallery";
import { HouseholdDecisionPanel } from "./household-decision-panel";
import { PropertyChangePreview } from "../property-watching";

type Group = { id: string; name: string; owner_id: string };
type GroupMember = { user_id: string; role: "owner" | "member"; joined_at: string };
type GroupComparison = {
  origin: "user_shared";
  id: string;
  title: string;
  creator_id: string;
  option_a: GroupOption;
  option_b: GroupOption;
};
type GroupOption = {
  displayName: string;
  rent?: number;
  area?: string;
  deposit?: number;
  bills?: string;
  internet?: string;
  roomType?: string;
  contractWeeks?: number;
  sourceUrl?: string;
  images?: string[];
  pros?: string;
  concerns?: string;
  journeyDestination?: string;
  commuteMinutes?: number;
  commuteMode?: string;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function safeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2_000) return undefined;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function groupOption(value: unknown): GroupOption | null {
  const raw = record(value);
  if (!raw || typeof raw.displayName !== "string" || !raw.displayName.trim()) return null;
  const string = (key: string, maxLength = 100) => typeof raw[key] === "string" ? String(raw[key]).slice(0, maxLength) : undefined;
  const number = (key: string, maximum = 100_000) => typeof raw[key] === "number" && Number.isFinite(raw[key]) &&
    (raw[key] as number) >= 0 && (raw[key] as number) <= maximum
    ? raw[key] as number : undefined;
  return {
    displayName: raw.displayName.slice(0, 100),
    rent: number("rent"),
    deposit: number("deposit", 1_000_000),
    area: string("area"),
    bills: ["included", "excluded", "partial", "unknown"].includes(String(raw.bills)) ? string("bills") : undefined,
    internet: ["included", "available", "unavailable", "unknown"].includes(String(raw.internet)) ? string("internet") : undefined,
    roomType: string("roomType"),
    contractWeeks: number("contractWeeks", 104),
    sourceUrl: safeHttpUrl(raw.sourceUrl),
    images: Array.isArray(raw.images) ? raw.images.map(safeHttpUrl).filter((url): url is string => Boolean(url)).slice(0, 8) : [],
    pros: string("pros", 600),
    concerns: string("concerns", 600),
    journeyDestination: string("journeyDestination"),
    commuteMinutes: number("commuteMinutes", 240),
    commuteMode: ["walk", "cycle", "transit", "drive", "unknown"].includes(String(raw.commuteMode)) ? string("commuteMode") : undefined,
  };
}

function groupComparison(value: unknown): GroupComparison | null {
  const raw = record(value);
  if (!raw || typeof raw.id !== "string" || typeof raw.title !== "string" || typeof raw.creator_id !== "string") return null;
  const optionA = groupOption(raw.option_a);
  const optionB = groupOption(raw.option_b);
  return optionA && optionB ? {
    id: raw.id,
    title: raw.title.slice(0, 160),
    origin: "user_shared",
    creator_id: raw.creator_id,
    option_a: optionA,
    option_b: optionB,
  } : null;
}

export function groupOptionFromLocal(option: LocalOption, destination: string): GroupOption {
  return {
    displayName: option.name,
    ...(option.weeklyRent !== null ? { rent: option.weeklyRent } : {}),
    ...(option.area ? { area: option.area } : {}),
    ...(option.deposit !== null ? { deposit: option.deposit } : {}),
    bills: option.bills,
    internet: option.internet,
    roomType: option.roomType,
    ...(option.contractWeeks !== null ? { contractWeeks: option.contractWeeks } : {}),
    ...(option.sourceUrl ? { sourceUrl: option.sourceUrl } : {}),
    images: option.images ?? [],
    pros: option.pros,
    concerns: option.concerns,
    ...(destination && option.commuteMinutes !== null ? {
      journeyDestination: destination,
      commuteMinutes: option.commuteMinutes,
      commuteMode: option.commuteMode,
    } : {}),
  };
}

function rentLabel(value: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0 }).format(value);
}

function RentDifference({ a, b }: { a?: number; b?: number }) {
  if (a === undefined || b === undefined) return null;
  const gap = Math.round(a * 100) - Math.round(b * 100);
  return <p className="group-rent-gap">{gap === 0 ? "Same weekly rent" :
    `${gap < 0 ? "A" : "B"} costs ${rentLabel(Math.abs(gap) / 100)} less in rent per week`}</p>;
}

function SharedOption({ option, side }: { option: GroupOption; side: "A" | "B" }) {
  return <div className="group-shared-option" role="group" aria-label={`Option ${side} · ${option.displayName}`}>
    <div className="shared-home-heading">
      <span aria-hidden="true">{side}</span>
      <strong>{option.displayName}</strong>
    </div>
    <div className="shared-home-price">
      <b>{option.rent === undefined ? "Rent unknown" : rentLabel(option.rent) + "/wk"}</b>
      <small>{option.bills && option.bills !== "unknown" ? "Bills " + option.bills : "Bills unknown"}</small>
    </div>
    {option.images?.length ? <PhotoGallery photos={option.images.map((url, index) => ({
      url, alt: `${option.displayName} photo ${index + 1}`,
    }))} /> : null}
    <dl>
      {option.area && <div><dt>Area</dt><dd>{option.area}</dd></div>}
      {option.deposit !== undefined && <div><dt>Deposit</dt><dd>{rentLabel(option.deposit)}</dd></div>}
      {option.internet && option.internet !== "unknown" && <div><dt>Internet</dt><dd>{option.internet}</dd></div>}
      {option.roomType && <div><dt>Room</dt><dd>{option.roomType}</dd></div>}
      {option.contractWeeks !== undefined && <div><dt>Contract</dt><dd>{option.contractWeeks} weeks</dd></div>}
      {option.journeyDestination && option.commuteMinutes !== undefined && <div><dt>To {option.journeyDestination}</dt><dd>{option.commuteMinutes} minutes · {option.commuteMode ?? "mode unknown"}</dd></div>}
    </dl>
    {option.pros && <p><strong>What they like</strong><br />{option.pros}</p>}
    {option.concerns && <p><strong>Concerns</strong><br />{option.concerns}</p>}
    {option.sourceUrl && <a href={option.sourceUrl} target="_blank" rel="noopener noreferrer">Original listing</a>}
  </div>;
}

function JoinGroup({ disabled }: { disabled: boolean }) {
  const [invalid, setInvalid] = useState(false);
  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = new FormData(event.currentTarget).get("invitation");
    if (typeof raw !== "string" || disabled) return;
    try {
      const url = new URL(raw.trim());
      const tokens = url.searchParams.getAll("invite");
      if (url.origin === window.location.origin && url.pathname === "/groups" &&
          !url.username && !url.password && tokens.length === 1 &&
          /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(tokens[0])) {
        window.location.assign("/groups?invite=" + tokens[0]);
        return;
      }
    } catch {
      // Never echo private invitation URLs in error messages.
    }
    setInvalid(true);
  }
  return <details className="group-join">
    <summary>Join with a link</summary>
    <form onSubmit={join} autoComplete="off">
      <label>Invitation link
        <input name="invitation" inputMode="url" placeholder="Paste your group link" required
          spellCheck={false} autoCapitalize="none" maxLength={2048}
          aria-invalid={invalid} onChange={() => setInvalid(false)} />
      </label>
      {invalid && <small role="alert">Paste a complete group invitation from this site.</small>}
      <small>Joining opens the invitation and clears unsaved drafts.</small>
      <button type="submit" className="button" disabled={disabled}>Join group</button>
    </form>
  </details>;
}

export function GroupsClient({ invite }: { invite?: string }) {
  const [user, setUser] = useState<User | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selected, setSelected] = useState<Group | null>(null);
  const workspace = useRef<HTMLElement>(null);
  const tabs = useGroupTab(selected?.id);
  useEffect(() => {
    if (!selected || !window.matchMedia?.("(max-width:849px)").matches) return;
    const hash = window.location.hash;
    if (hash && hash !== "#your-groups" && hash !== "#new-group" && !hash.startsWith("#tab-")) return;
    workspace.current?.focus({ preventScroll: true });
    workspace.current?.scrollIntoView({ block: "start" });
  }, [selected]);
  const [comparisons, setComparisons] = useState<GroupComparison[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [checking, setChecking] = useState(true);
  const [groupName, setGroupName] = useState("");
  const [creating, setCreating] = useState(false);
  const [groupQuery, setGroupQuery] = useState("");
  const showCreation = creating || groups.length === 0;
  const visibleGroups = groups.length < 2 ? groups : groups.filter(group =>
    group.name.toLowerCase().includes(groupQuery.trim().toLowerCase()),
  );
  const [title, setTitle] = useState("");
  const [optionA, setOptionA] = useState("");
  const [optionB, setOptionB] = useState("");
  const [rentA, setRentA] = useState("");
  const [rentB, setRentB] = useState("");
  const [invitation, setInvitation] = useState<{ group: string; owner: string; url: string } | null>(null);
  const inviteLink = invitation && invitation.group === selected?.id && invitation.owner === user?.id
    ? invitation.url : "";
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const { comparisons: library } = useLibrary();
  const localDrafts = library.filter(item => item.origin === "user_private" && item.options.length >= 2);
  const [savedMode, setSavedMode] = useState(false);
  const [enterHomes, setEnterHomes] = useState(false);
  const useSaved = savedMode && localDrafts.length > 0;
  const [draftToShare, setDraftToShare] = useState("");
  const draft = localDrafts.find(item => item.origin === "user_private" && item.id === draftToShare);
  const [pair, setPair] = useState<number[]>([]);
  const validPair = draft && pair.length === 2 && pair[0] !== pair[1] &&
    pair.every(index => draft.options[index] !== undefined);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const activeUser = useRef<string | null>(null);
  const acceptedInvite = useRef<string | null>(null);



  function openGroup(group: Group) {
    if (group.id === selected?.id) return;
    setInvitation(null);
    setMessage("");
    setConfirmRemove(null);
    setDraftToShare("");
    setPair([]);
    setSavedMode(false);
    setEnterHomes(false);
    setTitle("");
    setOptionA("");
    setOptionB("");
    setRentA("");
    setRentB("");
    setMembers([]);
    setComparisons([]);
    setSelected(group);
  }

  useEffect(() => {
    if (!supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null;
      if (activeUser.current !== next) {
        activeUser.current = next;
        setCreating(false);
        setGroupQuery("");
        setGroupName("");
        setMessage("");
        setSelected(null);
        setGroups([]);
        setMembers([]);
        setComparisons([]);
        setInvitation(null);
      }
      setUser(session?.user ?? null);
      setChecking(false);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !user) {
      setGroups([]);
      setSelected(null);
      setComparisons([]);
      return;
    }
    let cancelled = false;
    supabase.from("cribwise_groups").select("id,name,owner_id").order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setMessage(error.message);
        else setGroups(data ?? []);
      });
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    if (!supabase || !selected) {
      setComparisons([]);
      setMembers([]);
      return;
    }
    let cancelled = false;
    setComparisons([]);
    setMembers([]);
    supabase.from("cribwise_group_comparisons")
      .select("id,title,creator_id,option_a,option_b")
      .eq("group_id", selected.id)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setMessage(error.message);
        else setComparisons((data ?? []).map(groupComparison).filter((item): item is GroupComparison => item !== null));
      });
    supabase.from("cribwise_group_members")
      .select("user_id,role,joined_at")
      .eq("group_id", selected.id)
      .order("joined_at", { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setMessage(error.message);
        else setMembers((data ?? []) as GroupMember[]);
      });
    return () => { cancelled = true; };
  }, [selected]);

  useEffect(() => {
    const client = supabase;
    if (!client || !user) return;
    const token = new URLSearchParams(window.location.search).get("invite");
    if (!token || acceptedInvite.current === token) return;
    acceptedInvite.current = token;
    client.rpc("accept_cribwise_group_invite", { p_token: token }).then(({ data, error }) => {
      if (error) setMessage(error.message);
      else {
        setMessage("You joined the group.");
        window.history.replaceState({}, "", "/groups?private=1");
        client.from("cribwise_groups").select("id,name,owner_id").order("created_at", { ascending: false })
          .then(({ data: refreshed }) => setGroups(refreshed ?? []));
        if (data) setSelected(null);
      }
    });
  }, [user]);

  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user || busy || groupName.trim().length < 2) return;
    setBusy(true);
    const { data, error } = await supabase.from("cribwise_groups")
      .insert({ name: groupName.trim(), owner_id: user.id })
      .select("id,name,owner_id").single();
    setBusy(false);
    if (activeUser.current !== user.id) return;
    if (error) return setMessage(error.message);
    setGroups((current) => [data, ...current]);
    openGroup(data);
    setGroupName("");
    setCreating(false);
    setGroupQuery("");
    setMessage("Group created.");
  }

  async function createInvite() {
    if (!supabase || !selected || !user || selected.owner_id !== user.id || busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("create_cribwise_group_invite", { p_group_id: selected.id });
    setBusy(false);
    if (error) return setMessage(error.message);
    setInvitation({ group: selected.id, owner: user.id, url: `${window.location.origin}/groups?invite=${data}` });
    setMessage("Single-use invitation created. It expires in seven days.");
  }

  async function revokeInvite() {
    if (!supabase || !selected || !inviteLink || busy) return;
    const token = new URL(inviteLink).searchParams.get("invite");
    if (!token) return;
    setBusy(true);
    const { error } = await supabase.rpc("revoke_cribwise_group_invite", {
      p_group_id: selected.id,
      p_token: token,
    });
    setBusy(false);
    if (error) return setMessage(error.message);
    setInvitation(null);
    setMessage("Invitation revoked.");
  }

  async function leaveGroup() {
    if (!supabase || !selected || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("leave_cribwise_group", { p_group_id: selected.id });
    setBusy(false);
    if (error) return setMessage(error.message);
    setGroups((current) => current.filter((group) => group.id !== selected.id));
    setSelected(null);
    setMembers([]);
    setComparisons([]);
    setMessage("You left the group.");
  }

  async function deleteGroup() {
    if (!supabase || !selected || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("delete_cribwise_group", { p_group_id: selected.id });
    setBusy(false);
    if (error) return setMessage(error.message);
    setGroups((current) => current.filter((group) => group.id !== selected.id));
    setSelected(null);
    setMembers([]);
    setComparisons([]);
    setInvitation(null);
    setMessage("Group deleted.");
  }

  async function createComparison(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !selected || !user || busy) return;
    if (title.trim().length < 4) return;
    if (!enterHomes) {
      setEnterHomes(true);
      return;
    }
    if (!optionA.trim() || !optionB.trim()) return;
    setBusy(true);
    const { data, error } = await supabase.from("cribwise_group_comparisons")
      .insert({
        group_id: selected.id,
        creator_id: user.id,
        title: title.trim(),
        option_a: { displayName: optionA.trim(), ...(rentA ? { rent: Number(rentA) } : {}) },
        option_b: { displayName: optionB.trim(), ...(rentB ? { rent: Number(rentB) } : {}) },
      })
      .select("id,title,creator_id,option_a,option_b").single();
    setBusy(false);
    if (error) return setMessage(error.message);
    const added = groupComparison(data);
    if (added) setComparisons((current) => [added, ...current]);
    setTitle("");
    setOptionA("");
    setOptionB("");
    setRentA("");
    setRentB("");
    setEnterHomes(false);
    setMessage("Comparison added to this group.");
  }

  async function shareDraft() {
    if (!supabase || !selected || !user || !draft || !validPair || busy) return;
    setBusy(true);
    const { data, error } = await supabase.from("cribwise_group_comparisons")
      .insert({
        group_id: selected.id,
        creator_id: user.id,
        title: draft.options.length > 2 ? pair.map(i => draft.options[i].name).join(" vs ").slice(0, 160) : draft.title,
        option_a: groupOptionFromLocal(draft.options[pair[0]], draft.destination),
        option_b: groupOptionFromLocal(draft.options[pair[1]], draft.destination),
      })
      .select("id,title,creator_id,option_a,option_b").single();
    setBusy(false);
    if (error) return setMessage(error.message);
    const added = groupComparison(data);
    if (added) setComparisons((current) => [added, ...current]);
    setDraftToShare("");
    setPair([]);
    setMessage("Comparison shared with this group. Your saved decision was not shared.");
  }

  async function removeComparison(comparison: GroupComparison) {
    if (!supabase || !selected || !user || comparison.creator_id !== user.id || busy) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_comparisons")
      .delete().eq("id", comparison.id).eq("group_id", selected.id);
    setBusy(false);
    if (error) return setMessage(error.message);
    setComparisons((current) => current.filter((item) => item.id !== comparison.id));
    setConfirmRemove(null);
    setMessage("Comparison removed from the group.");
  }

  async function removeMember(member: GroupMember) {
    if (!supabase || !selected || member.role !== "member" || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("remove_cribwise_group_member", {
      p_group_id: selected.id,
      p_user_id: member.user_id,
    });
    setBusy(false);
    if (error) return setMessage(error.message);
    setMembers((current) => current.filter((item) => item.user_id !== member.user_id));
    setMessage("Member removed. Their access to this group's comparisons has ended.");
  }

  if (supabase && checking) return <p role="status">Loading your groups…</p>;
  if (!user) return <AccountPage login invite={invite} />;

  return (
    <div className="landing cw-home flat">
      <GroupHero label="Groups · Private" title="My groups"
        description="Compare homes, vote and plan viewings together.">
        <div className="flat-actions">
          <a className="cw-pill blue" href={groups.length ? "#your-groups" : "#new-group"}>{groups.length ? "View your groups" : "Create a group"} ↓</a>
          <Link href="/groups">View the example</Link>
        </div>
      </GroupHero>
      <section className="cw-wrap groups-page" aria-label="Manage your groups">
      {message && <p className="group-message" role="status">{message}</p>}
          <p className="group-account">Signed in as {user.email}</p>
          <div className="group-grid" id="your-groups">
            <section className="group-panel group-picker" aria-labelledby="group-picker-title">
              <h2 id="group-picker-title">Your groups <span className="group-count">{groups.length}</span></h2>
              {groups.length > 0 && (
                <button className="group-create-toggle" type="button" aria-expanded={showCreation}
                  aria-controls="new-group" onClick={() => setCreating(!creating)}>
                  <span aria-hidden="true">{showCreation ? "−" : "+"}</span> New private group
                </button>
              )}
              <form className="group-form" id="new-group" hidden={!showCreation} onSubmit={createGroup}>
                {groups.length === 0 && <h3>Start your first group</h3>}
                <div className="group-name-preview" aria-hidden="true">
                  <span className="group-initial">{Array.from(groupName.trim())[0] || "+"}</span>
                  <strong>{groupName.trim() || "Your new household"}</strong>
                </div>
                <label>Group name<input value={groupName} onChange={(event) => setGroupName(event.target.value)}
                  minLength={2} maxLength={80} required placeholder="e.g. Bristol housemates" /></label>
                <button className="button" disabled={busy || groupName.trim().length < 2} type="submit">Create group</button>
              </form>
              <JoinGroup key={user.id} disabled={busy} />
              {groups.length > 1 && <input type="search" className="group-search" aria-label="Find a group"
                autoComplete="off" value={groupQuery} onChange={event => setGroupQuery(event.target.value)}
                placeholder="Find a group" />}
              {groups.length > 1 && !visibleGroups.length && (
                <div className="group-no-match">
                  <p role="status">No matching groups.</p>
                  <button type="button" onClick={() => setGroupQuery("")}>Clear search</button>
                </div>
              )}
              {selected && (title || optionA || optionB || rentA || rentB || draftToShare) && (
                <p className="group-access">Switching or creating groups clears unfinished comparison entries.</p>
              )}
              <ul className="group-list">
                {visibleGroups.map(group => (
                  <li key={group.id}>
                    <button type="button" disabled={busy} aria-label={group.name}
                      aria-describedby={`group-role-${group.id}`}
                      aria-current={selected?.id === group.id ? "true" : undefined}
                      onClick={() => openGroup(group)}>
                      <span className="group-initial" aria-hidden="true">{Array.from(group.name.trim())[0]}</span>
                      <span>{group.name}<small id={`group-role-${group.id}`}>
                        {group.owner_id === user.id ? "Owner" : "Member"}
                      </small></span>
                      <span className="group-open-icon" aria-hidden="true">{selected?.id === group.id ? "✓" : "→"}</span>
                      {selected?.id === group.id && (members.length > 0 || comparisons.length > 0) &&
                        <span className="group-activity">
                          {members.length > 0 && <span>{members.length} {members.length === 1 ? "member" : "members"}</span>}
                          {comparisons.length > 0 && <span>{comparisons.length} {comparisons.length === 1 ? "comparison" : "comparisons"}</span>}
                        </span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            {!selected && groups.length > 0 && (
              <section className="group-panel group-welcome">
                <svg aria-hidden="true" viewBox="0 0 210 104" width="210" height="104">
                  <rect x="17" y="22" width="74" height="70" rx="18" fill="#FF79A8" transform="rotate(-12 54 57)"/>
                  <rect x="119" y="22" width="74" height="70" rx="18" fill="#FFDA51" transform="rotate(12 156 57)"/>
                  <rect x="59" y="4" width="92" height="92" rx="22" fill="#304FFE"/>
                  <path d="M76 47l29-24 29 24v29h-20V56H96v20H76Z" fill="white"/>
                </svg>
                <h2>Choose a group</h2>
                <p>Open a card to compare homes, invite housemates or vote.</p>
              </section>
            )}
            {selected && (
              <section className="group-panel" key={selected.id} ref={workspace} tabIndex={-1} aria-labelledby="active-group-title">
                <div className="group-identity">
                  <span className="group-initial" aria-hidden="true">{Array.from(selected.name.trim())[0]}</span>
                  <h2 id="active-group-title" className="group-name">{selected.name}</h2>
                  <span>{selected.owner_id === user.id ? "Owner" : "Member"}</span>
                </div>
                <p className="group-access">Private · Comparisons are visible to group members only.</p>
        <IntentLink label="Plan a household search"/>
                <GroupTabs {...tabs} />
                <div id="group-tab-content" role="tabpanel" aria-labelledby={"tab-" + tabs.active} tabIndex={0}>
                <div hidden={tabs.active !== "Homes"}>
                <a className="group-add-link" href="#add-comparison">+ Add comparison</a>
                <h3 id="shared-comparisons">Group comparisons</h3>
                {comparisons.length === 0 && <p>No comparisons in this group yet.</p>}
                <ul className="group-comparisons">
                  {comparisons.map((comparison) => (
                    <li key={comparison.id}>
                      <strong>{comparison.title}</strong>
                      <div className="group-shared-options">
                        <SharedOption option={comparison.option_a} side="A" />
                        <SharedOption option={comparison.option_b} side="B" />
                      </div>
                      <RentDifference a={comparison.option_a.rent} b={comparison.option_b.rent} />
                      {comparison.creator_id === user.id && <div className="draft-actions">
                        {confirmRemove === comparison.id ? <>
                          <span>Remove this comparison for every group member?</span>
                          <button type="button" disabled={busy} onClick={() => removeComparison(comparison)}>Yes, remove</button>
                          <button type="button" onClick={() => setConfirmRemove(null)}>Cancel</button>
                        </> : <button type="button" aria-label={`Remove ${comparison.title} from group`} onClick={() => setConfirmRemove(comparison.id)}>Remove from group</button>}
                      </div>}
                    </li>
                  ))}
                </ul>
                </div>
                <div hidden={tabs.active !== "Members"}>
                {selected.owner_id === user.id && (
                  <div className="group-invite" id="group-invite">
                    <h3>Invite a housemate</h3>
                    <p>Single use · Expires in seven days. Share only with the intended person.</p>
                    {inviteLink && <>
                      <ShareLink key={inviteLink} url={inviteLink} disabled={busy} />
                      <button type="button" disabled={busy} onClick={revokeInvite}>Revoke invite</button>
                    </>}
                    <button type="button" disabled={busy} onClick={createInvite}>Create invite link</button>
                  </div>
                )}
                <section id="group-members" className="group-members" aria-label="Group members">
                  <h3>Members ({members.length})</h3>
                  <ul>
                    {members.map((member, index) => (
                      <li key={member.user_id}>
                        <span>{member.user_id === user.id ? "You" : `Household member ${index + 1}`} · {member.role}</span>
                        {selected.owner_id === user.id && member.role === "member" && (
                          <button type="button" aria-label={`Remove household member ${index + 1}`} disabled={busy} onClick={() => removeMember(member)}>Remove</button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
                <div className="group-lifecycle">
                  {selected.owner_id === user.id ? (
                    <button type="button" disabled={busy} onClick={() => {
                      if (window.confirm("Delete this group and all of its shared comparisons?"))
                        void deleteGroup();
                    }}>Delete group</button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => {
                      if (window.confirm("Leave this group?"))
                        void leaveGroup();
                    }}>Leave group</button>
                  )}
                </div>
                </div>
                <div hidden={tabs.active !== "Homes"}>
                {comparisons.slice(0, 2).map((comparison) =>
                  <div key={comparison.id} className="cw-wrap">
                    <PropertyChangePreview propertyKey={comparison.option_a.displayName.toLowerCase().includes("oak") ? "oak" :
                      comparison.option_b.displayName.toLowerCase().includes("oak") ? "oak" : "maple"}
                      title={comparison.title} />
                  </div>)}
                <section className="group-form group-builder" id="add-comparison" aria-label="Add a comparison">
                  <h3>Add a comparison</h3>
                  {localDrafts.length > 0 && (
                    <div className="builder-modes">
                      <button type="button" disabled={busy} aria-pressed={!useSaved} onClick={() => setSavedMode(false)}>New homes</button>
                      <button type="button" disabled={busy} aria-pressed={useSaved} onClick={() => setSavedMode(true)}>Saved homes</button>
                    </div>
                  )}
                  {useSaved ? <>
                    <label>Choose a comparison
                      <select disabled={busy} value={draftToShare} onChange={event => {
                        setDraftToShare(event.target.value);
                        setPair([]);
                      }}>
                        <option value="">Select a saved comparison</option>
                        {localDrafts.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}
                      </select>
                    </label>
                    {draft && <>
                      <strong aria-live="polite">Choose two homes · {pair.length}/2</strong>
                      <div className="group-option-fields">
                        {draft.options.map((home, i) => {
                          const slot = pair.indexOf(i);
                          return <button key={i} type="button" className="builder-home"
                            aria-pressed={slot >= 0} disabled={busy || (slot < 0 && pair.length === 2)}
                            onClick={() => setPair(slot < 0 ? [...pair, i] : pair.filter(value => value !== i))}>
                            <span>{slot < 0 ? "+" : slot === 0 ? "A" : "B"}</span>
                            <strong>{home.name}</strong>
                            <small>{home.weeklyRent == null ? "Rent unknown" : "£" + home.weeklyRent + "/wk"}</small>
                          </button>;
                        })}
                      </div>
                      <p>Members of <strong>{selected.name}</strong> will see the selected homes’ details, photos, notes and journey information. Your saved decision stays private.</p>
                      <button className="button" type="button" disabled={!validPair || busy} onClick={shareDraft}>Share with this group</button>
                    </>}
                  </> : <form onSubmit={createComparison}>
                    <div className="comparison-steps" aria-label="Comparison progress" role="group">
                      <span aria-current={!enterHomes ? "step" : undefined}>1 · Question</span>
                      <span aria-current={enterHomes ? "step" : undefined}>2 · Homes</span>
                    </div>
                    {!enterHomes ? <>
                      <label>Question<input value={title} onChange={event => setTitle(event.target.value)}
                        minLength={4} maxLength={160} required placeholder="Which place would you choose?" /></label>
                      {!title && <div className="question-prompts" role="group" aria-label="Suggested questions">
                        {["Which home should we view?", "Which suits our budget?"].map(prompt => (
                          <button key={prompt} type="button" onClick={event => {
                            event.currentTarget.form?.querySelector("input")?.focus();
                            setTitle(prompt);
                          }}>{prompt}</button>
                        ))}
                      </div>}
                      <button key="next" className="button" disabled={busy || title.trim().length < 4} type="submit">Next · Add two homes →</button>
                    </> : <>
                      <button type="button" className="builder-back" disabled={busy} onClick={() => setEnterHomes(false)}>← Edit question</button>
                      <strong>{title}</strong>
                      <div className="group-option-fields">
                        <label>Option A<input value={optionA} onChange={event => setOptionA(event.target.value)} required maxLength={100} placeholder="First place" /></label>
                        <label>Option B<input value={optionB} onChange={event => setOptionB(event.target.value)} required maxLength={100} placeholder="Second place" /></label>
                      </div>
                      <details>
                        <summary>{rentA || rentB ? "Edit weekly rents" : "Add weekly rents (optional)"}</summary>
                        <div className="group-option-fields">
                          <label>Weekly rent A (£)<input type="number" min="0" step="1" value={rentA} onChange={event => setRentA(event.target.value)} /></label>
                          <label>Weekly rent B (£)<input type="number" min="0" step="1" value={rentB} onChange={event => setRentB(event.target.value)} /></label>
                        </div>
                      </details>
                      {rentA && rentB && Number(rentA) >= 0 && Number(rentB) >= 0 &&
                        <RentDifference a={Number(rentA)} b={Number(rentB)} />}
                      <p>Visible to members of <strong>{selected.name}</strong>.</p>
                      <button key="add" className="button" disabled={busy || !optionA.trim() || !optionB.trim()} type="submit">Add comparison</button>
                    </>}
                  </form>}
                </section>
                </div>
                <div hidden={tabs.active !== "Budget"}>
                <ContributionPlanner key={user.id + selected.id + ":" + members.length} size={members.length || 2}
                  homes={comparisons.length === 0 ? [{ name: "Custom weekly costs" }] : comparisons.flatMap(c => [c.option_a, c.option_b].map(o => ({
                    name: c.title + " · " + o.displayName, rent: o.rent, bills: o.bills === "included" ? 0 : undefined
                  })))} />
                </div>
                <HouseholdDecisionPanel
                  tab={tabs.active}
                  key={user.id + selected.id}
                  groupId={selected.id}
                  groupOwnerId={selected.owner_id}
                  userId={user.id}
                  memberIds={members.map(member => member.user_id)}
                  comparisons={comparisons}
                />
                </div>
              </section>
            )}
          </div>
          <ExplanationPanel area="groups" basis="Your group shares a snapshot of the comparison. Check for changes since it was shared." />
      </section>
      <SiteFooter />
    </div>
  );
}
