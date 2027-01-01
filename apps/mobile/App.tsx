import { Guard } from "./Guard";
import { Viewings } from "./ViewingScreen";
import { Settings, type Lock } from "./Settings";
import { useIntents } from "./intents";
import { unregister } from "./device";
import { disconnectStore } from "./billing";
import { useEffect, useMemo, useState } from "react";
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, View, useColorScheme, useWindowDimensions } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFonts } from "expo-font";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Poppins_600SemiBold } from "@expo-google-fonts/poppins/600SemiBold";
import { brand, themes } from "@evolvaer/design-tokens/native";
import { auth, config, useAccount } from "./account";
import { services } from "./api";
import { Compare, Homes, Passport, PulsePreview, type Listing, type RecordLink } from "./housing";
import { Assistant, Feed, Groups } from "./social";
import { Button, Card, Copy, Field, Loading, Palette, row, usePalette, type Icon } from "./ui";

const tabs = ["Homes", "Pulse", "Compare", "Community", "Groups", "Assistant"] as const;
type Tab = typeof tabs[number];
const icons: Record<Tab,Icon> = { Homes: "home-outline", Compare: "git-compare-outline",
  Community: "chatbubbles-outline", Groups: "people-outline", Assistant: "sparkles-outline", Pulse: "pulse-outline" };
type Page = {name:"Viewings"; shared?:string;title?:string} | {name:"Settings"} | { name: Tab; record?: RecordLink } | { name: "Property Passport"; record: RecordLink }
  | { name: "Discussion"; group: { name: string; id: string } };

function Login({ account, preview }: { account: ReturnType<typeof useAccount>; preview: () => void }) {
  const [email, mail] = useState("");
  const [password, secret] = useState("");
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 18 }}>
    <Card color={brand.blue}>
      <Ionicons name="home" size={40} color={brand.yellow} accessible={false} />
      <Copy kind="title" color="#fff">Find your next home.</Copy>
      <Copy color="#fff">Compare living costs and check what’s known about a property.</Copy>
    </Card>
    {account.busy ? <Loading /> : account.locked ? <Button label="Clear session" onPress={()=>account.logout()} /> :
      config ? <Card>
        <Copy kind="headline">Sign in to Kribwise</Copy>
        <Field label="Email" keyboardType="email-address" autoComplete="email" autoCorrect={false}
          autoCapitalize="none" value={email} onChangeText={mail} maxLength={254} />
        <Field label="Password" secureTextEntry autoComplete="current-password" value={password}
          onChangeText={secret} maxLength={256} />
        <Button label="Sign in" disabled={!email.trim() || !password}
          onPress={() => { void account.login({email: email.trim(),password}); secret(""); }} />
      </Card> : <Copy>Online services aren’t configured. Explore the app with example homes.</Copy>}
    {!!account.error && <Copy alert>{account.error}</Copy>}
    {!account.busy && !account.locked && <Button label="Explore examples" icon="arrow-forward" secondary onPress={preview} />}
  </ScrollView>;
}

export function Workspace({ owner, lock }: { owner?: string; lock?: Lock }) {
  const api = useMemo(() => owner && auth && config ? services(config, auth, owner) : undefined, [owner]);
  const [page, navigate] = useState<Page>({name:"Homes"});
  useIntents(!!owner,(name,url)=>navigate(name==="Viewings"?{name,shared:url}:name==="Settings"?{name:"Settings"}:{name:"Homes"}));
  const [selected, set] = useState<Listing[]>([]);
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 365;
  const back = page.name === "Discussion" ? "Groups" : page.name === "Assistant" && page.record
    ? "Property Passport" : page.name !== "Homes" ? "Homes" : null;
  function goBack() {
    if (back === "Property Passport" && page.name === "Assistant" && page.record)
      navigate({ name: back, record: page.record });
    else navigate({ name: back === "Groups" ? "Groups" : "Homes" });
  }
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!back) return false;
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [page]);
  function toggle(item: Listing) {
    set(items => items.some(x => x.id === item.id) ? items.filter(x => x.id !== item.id)
      : items.length < 4 ? [...items, item] : items);
  }
  const tab = page.name === "Discussion" ? "Groups" : page.name === "Property Passport" ? "Homes" : page.name;
  function screen() {
    if (page.name === "Homes") return <Homes api={api} selected={selected} toggle={toggle}
      open={record => navigate({ name: "Property Passport", record })} />;
    if (page.name === "Pulse") return <PulsePreview open={record => navigate({ name:"Property Passport", record })} />;
    if (page.name === "Compare") return <Compare selected={selected} toggle={toggle} homes={() => navigate({name:"Homes"})} />;
    if (!api && page.name==="Viewings") return <Viewings owner="example" project="demo"/>;
    if (!api) return <Card><Copy>Sign in to use {page.name}. No account data is loaded in example mode.</Copy></Card>;
    switch (page.name) {
      case "Viewings": return <Viewings key={page.shared??page.title} api={api} owner={owner!} project={config!.url} shared={page.shared} title={page.title}/>;
      case "Settings": return <Settings api={api} lock={lock!} origin={config!.origin}/>;
      case "Property Passport": return <Passport api={api} record={page.record}
        ask={() => navigate({ name: "Assistant", record: page.record })} />;
      case "Groups": return <Groups api={api} open={group => navigate({name:"Discussion",group})} />;
      case "Discussion": return <Feed api={api} group={page.group} />;
      case "Community": return <Feed api={api} />;
      case "Assistant": return <Assistant key={page.record?.propertyId} api={api} record={page.record} />;
    }
  }
  return <>
    <ScrollView key={page.name} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, padding: 18, paddingBottom: 40 }}>
      {back && (page.name === "Discussion" || page.name === "Property Passport" || back === "Property Passport") &&
        <Button secondary label={"Back to " + back} icon="arrow-back" onPress={goBack} />}
      <Copy kind="title">{page.name === "Discussion" ? page.group.name : page.name}</Copy>
      {page.name==="Homes" && <View style={row}>
        <Button secondary label="Viewings" icon="list-outline" onPress={()=>navigate({name:"Viewings"})}/>
        {owner && <Button secondary label="Settings" icon="settings-outline" onPress={()=>navigate({name:"Settings"})}/>}
      </View>}
      {page.name==="Property Passport" && <Button secondary label="Plan a viewing"
        onPress={()=>navigate({name:"Viewings",title:page.record.label})}/>}
      {screen()}
    </ScrollView>
    <View style={{ flexDirection: "row", paddingVertical: 8, borderTopColor: p.line, borderTopWidth: 1, backgroundColor: p.surface }}>
      {tabs.map(name => {
        const active = name === tab;
        const count = name === "Compare" && selected.length ? " " + selected.length : "";
        return <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name + count}
          accessibilityState={{ selected: active }} onPress={() => navigate({ name })}
          style={{ flex: 1, minHeight: 56, minWidth: 48, justifyContent: "center", alignItems: "center", gap: 4 }}>
          <View style={{ backgroundColor: active ? brand.blue : p.surface, borderRadius: 16,
            paddingHorizontal: 10, paddingVertical: 6 }}>
            <Ionicons name={icons[name]} size={23} color={active ? "white" : p.muted} accessible={false} />
            {!!count && <View style={{ position: "absolute", right: -4, top: -7, backgroundColor: brand.yellow,
              borderRadius: 14, minWidth: 20, alignItems: "center" }}><Copy color={brand.ink} kind="note">{selected.length}</Copy></View>}
          </View>
          {!compact && <Copy kind="tab" color={active ? p.link : p.muted}>{name}</Copy>}
        </Pressable>;
      })}
    </View>
  </>;
}

export default function App() {
  const account = useAccount();
  const identity=account.owner ?? account.offline;
  async function signOut(){
    await account.logout(async()=>{
      if(account.owner && config && auth) {
        await Promise.all([unregister(services(config,auth,account.owner)), disconnectStore()]);
      }
    });
  }
  const [demo, preview] = useState(false);
  const system = useColorScheme();
  const [override, theme] = useState<"light"|"dark">();
  const dark = (override ?? system) === "dark";
  const [fonts] = useFonts({ Poppins: Poppins_600SemiBold, Inter: Inter_400Regular });
  const colors = themes[dark ? "dark" : "light"];
  return <SafeAreaProvider>
    <Palette.Provider value={{ ...colors, fonts }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1, width: "100%", maxWidth: 900, alignSelf: "center" }}>
          <View style={{ ...row, paddingHorizontal: 16, paddingVertical: 8 }}>
            <View style={{ flexGrow: 1 }}><Copy kind="headline" color={colors.link}>Kribwise</Copy></View>
            <Pressable accessibilityRole="button" accessibilityLabel={dark ? "Use light theme" : "Use dark theme"}
              style={{ minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" }}
              onPress={() => theme(dark ? "light" : "dark")}>
              <Ionicons name={dark ? "sunny-outline" : "moon-outline"} size={23} color={colors.copy} />
            </Pressable>
            {demo ? <Button label="Exit examples" secondary onPress={() => preview(false)} /> :
              identity && <Button label="Sign out" secondary onPress={signOut} />}
          </View>
          <View style={{flex:1,display:account.active?"flex":"none"}}>
            {identity && config ? <Guard key={identity+(account.offline?"offline":"online")}
              scope={new URL(config.url).hostname+"."+identity} offline={!!account.offline}>
              {lock=>account.offline?<ScrollView contentContainerStyle={{gap:15,padding:18}}>
                <Copy kind="headline">Offline viewings</Copy>
                <Button label="Reconnect" onPress={account.retry}/>
                <Viewings project={config!.url} owner={identity}/>
              </ScrollView>:<Workspace owner={identity} lock={lock}/>}
            </Guard>:demo?<Workspace/>:<Login account={account} preview={()=>preview(true)}/>}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Palette.Provider>
  </SafeAreaProvider>;
}
