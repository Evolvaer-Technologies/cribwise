import { useEffect, useRef, useState } from "react";
import { Switch, View } from "react-native";
import { brand } from "@evolvaer/design-tokens/native";
import type { AssistantResponse } from "@evolvaer/contracts";
import type { Services } from "./api";
import { Button, Card, Copy, Field, Loading, Resource, row } from "./ui";
import type { RecordLink } from "./housing";

type Group = { name: string; id: string };
function Compose({ group, submit }: { group?: Group; submit: (text: string) => Promise<void> }) {
  const [text, edit] = useState("");
  const [pending, wait] = useState(false);
  const [failed, fail] = useState(false);
  const action = group ? "Post to group" : "Publish publicly";
  async function send() {
    if (pending) return;
    wait(true);
    fail(false);
    try {
      await submit(text.trim());
      edit("");
    } catch { fail(true); } finally { wait(false); }
  }
  return <Card>
    <Field label={group ? "Message for " + group.name : "Ask the community"} value={text}
      onChangeText={edit} maxLength={1200} multiline editable={!pending} />
    <Copy kind="note">{group ? "Visible to group members." : "This post will be public."} Avoid names, addresses and contact details. Posted anonymously without permission for intelligence processing.</Copy>
    {failed && <Copy alert>Post unconfirmed. Refresh before trying again.</Copy>}
    <Button label={pending ? "Sending…" : action} onPress={send} disabled={pending || !text.trim()} />
  </Card>;
}

export function Feed({ api, group }: { api: Services; group?: Group }) {
  const [tab, select] = useState<"Latest" | "Popular">("Latest");
  return <>
    <Copy kind="note">Member reports are unverified. Check details independently.</Copy>
    <View style={row}>{(["Latest","Popular"] as const).map(name =>
      <Button key={name} selected={tab === name} secondary={tab !== name} label={name} onPress={() => select(name)} />)}
    </View>
    <Resource key={tab} load={signal => api.community.list({ tab, groupId: group?.id }, undefined, signal)}
      unavailable="Feed unavailable. Check your connection and access.">
      {(page, refresh) => <>
        <Compose group={group} submit={async body => {
          await api.community.write({ op: "create", body, category: "General", anonymous: true, draft: false,
            publish: true, intelligence: false, policyVersion: "kw808.1", purpose: "community_publication" }, group?.id);
          refresh();
        }} />
        <Button label="Refresh feed" icon="refresh" secondary onPress={refresh} />
        {!page.items.length && <Copy>No posts here yet.</Copy>}
        {page.items.filter(item => item.state === "published").map(item => <Card key={item.id}>
          <Copy kind="label">{item.category} · {item.createdAt.slice(0,10)}</Copy>
          <Copy>{item.body}</Copy>
          <Copy kind="note">{item.likes} likes · {item.replies} replies</Copy>
        </Card>)}
        {page.more && <Copy kind="note">Showing the first page of posts.</Copy>}
      </>}
    </Resource>
  </>;
}

export function Groups({ api, open }: { api: Services; open: (group: Group) => void }) {
  const [name, change] = useState("");
  const [pending, wait] = useState(false);
  const [failed, fail] = useState(false);
  return <Resource load={() => api.community.groups()} unavailable="Your groups are unavailable. Check your connection.">
    {(groups, refresh) => <>
      <Copy kind="note">Private discussions with the people you’re moving with.</Copy>
      {groups.map(group => <Button key={group.id} label={group.name} icon="people-outline" secondary
        hint="Open group discussion" onPress={() => open(group)} />)}
      {!groups.length && <Copy>You haven’t joined any groups yet.</Copy>}
      <Card>
        <Field label="New group name" value={name} onChangeText={change} maxLength={60} editable={!pending} />
        <Button label="Create private group" disabled={pending || name.trim().length < 2} onPress={async () => {
          wait(true);
          fail(false);
          try { await api.createGroup(name); change(""); refresh(); }
          catch { fail(true); } finally { wait(false); }
        }} />
        {failed && <Copy alert>Creation unconfirmed. Check the group list before retrying.</Copy>}
      </Card>
      <Button label="Refresh groups" secondary onPress={refresh} />
    </>}
  </Resource>;
}

export function Assistant({ api, record }: { api: Services; record?: RecordLink }) {
  const [question, edit] = useState("");
  const [allowAI, consent] = useState(false);
  const [answer, show] = useState<AssistantResponse>();
  const [state, set] = useState<"ready" | "loading" | "error">("ready");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function ask() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    set("loading");
    show(undefined);
    try {
      const response = await api.ask(question, allowAI, record?.propertyId, controller.signal);
      if (!controller.signal.aborted) { show(response); set("ready"); }
    } catch { if (!controller.signal.aborted) set("error"); }
    finally { pending.current = null; }
  }
  const loading = state === "loading";
  return <>
    <Card color={brand.pink}>
      <Copy kind="headline" color={brand.ink}>{record?.label ?? "What would you like to check?"}</Copy>
      <Copy color={brand.ink}>Ask about rent, bills or viewing a home. Leave out personal details.</Copy>
    </Card>
    <Field label="Housing question" value={question} multiline editable={!loading} maxLength={500}
      placeholder="What should I check before signing?" onChangeText={text => { edit(text); show(undefined); set("ready"); }} />
    <View style={row}><Switch accessibilityLabel="Allow AI assistance" value={allowAI} disabled={loading}
      onValueChange={consent} /><Copy>Allow AI assistance</Copy></View>
    <Copy kind="note">When enabled, the service may use an external AI provider. Standard guidance is available without AI.</Copy>
    {loading ? <Loading /> : <Button label="Ask assistant" onPress={ask} disabled={!question.trim()} />}
    {state === "error" && <Copy alert>No supported answer available. Try another question or check your connection.</Copy>}
    {answer && <Card>
      <Copy kind="note">{answer.answer.mode === "assisted" ? "AI-assisted" : "Standard guidance"}</Copy>
      <Copy kind="headline">{answer.answer.title}</Copy>
      <Copy>{answer.answer.summary}</Copy>
      {answer.answer.supportingFacts.map((fact, i) => <Copy key={i}>{fact.text}</Copy>)}
      {answer.answer.uncertainties.map((text, i) => <Copy kind="note" key={i}>Uncertainty · {text}</Copy>)}
      {answer.evidence.map(e => <Copy key={e.id} kind="note">{e.label}{e.limitation ? " · " + e.limitation : ""}</Copy>)}
      <Copy kind="label">Questions to follow up</Copy>
      {answer.answer.recommendedQuestions.map((q, i) => <Copy key={i}>{q}</Copy>)}
    </Card>}
  </>;
}
