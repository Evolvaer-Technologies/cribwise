import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { brand, themes } from "@evolvaer/design-tokens/native";
import Ionicons from "@expo/vector-icons/Ionicons";

export const Palette = createContext({ ...themes.light, fonts: false });
export const usePalette = () => useContext(Palette);
export type Icon = keyof typeof Ionicons.glyphMap;
export const row: ViewStyle = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 };
export function Copy({ children, kind = "body", color, alert }: {
  children: ReactNode; kind?: "title" | "headline" | "body" | "note" | "label" | "tab"; color?: string; alert?: boolean;
}) {
  const p = usePalette();
  const bold = kind === "title" || kind === "headline" || kind === "label";
  return <Text accessibilityRole={alert ? "alert" : kind === "headline" || kind === "title" ? "header" : undefined}
    accessibilityLiveRegion={alert ? "polite" : undefined}
    style={{ color: color ?? (kind === "note" ? p.muted : p.copy), flexShrink: 1,
      fontSize: { title: 30, headline: 20, note: 14, label: 15, body: 16, tab: 12 }[kind],
      fontFamily: p.fonts ? bold ? "Poppins" : "Inter" : undefined,
      fontWeight: p.fonts ? undefined : bold ? "700" : "400" }}>{children}</Text>;
}
export function Button({ label, onPress, icon, secondary, disabled, selected, hint }: {
  label: string; onPress: () => void; icon?: Icon; secondary?: boolean; disabled?: boolean;
  selected?: boolean; hint?: string;
}) {
  const p = usePalette();
  const color = disabled ? p.muted : secondary ? p.link : "#fff";
  return <Pressable accessibilityLabel={label} accessibilityHint={hint} accessibilityRole="button"
    accessibilityState={{ disabled: !!disabled, selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => ({ ...row, justifyContent: "center", flexShrink: 1, minHeight: 48, paddingHorizontal: 17,
      paddingVertical: 10, borderRadius: 26, opacity: pressed ? 0.75 : 1,
      backgroundColor: disabled || secondary ? p.tint : brand.blue })}>
    {icon && <Ionicons name={icon} size={20} color={color} accessible={false} />}
    <Copy kind="label" color={color}>{label}</Copy>
  </Pressable>;
}
export function Card({ children, color }: { children: ReactNode; color?: string }) {
  const p = usePalette();
  return <View style={{ backgroundColor: color ?? p.surface, padding: 18, gap: 12, borderRadius: 20,
    borderWidth: 1, borderColor: color ?? p.line }}>{children}</View>;
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const p = usePalette();
  return <View style={{ gap: 6 }}>
    <Copy kind="label">{label}</Copy>
    <TextInput accessibilityLabel={label} placeholderTextColor={p.muted} style={{
      minHeight: props.multiline ? 100 : 50, borderColor: p.muted, borderWidth: 1, borderRadius: 14,
      padding: 13, fontSize: 16, color: p.copy, backgroundColor: p.surface, textAlignVertical: props.multiline ? "top" : "center",
    }} {...props} />
  </View>;
}
export function Loading() {
  return <View style={row}><ActivityIndicator color={usePalette().link} /><Copy alert>Loading…</Copy></View>;
}

// Key private resources by screen and account. Unmounted requests may finish but cannot paint.
export function Resource<T>({ load, children, unavailable }: {
  load: (signal: AbortSignal) => Promise<T>; children: (value: T, refresh: () => void) => ReactNode;
  unavailable: string;
}) {
  const [state, set] = useState<{ data: T } | "loading" | "failed">("loading");
  const [attempt, retry] = useState(0);
  const refresh = () => { set("loading"); retry(n => n + 1); };
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(data => {
      if (!controller.signal.aborted) set({ data });
    }, () => { if (!controller.signal.aborted) set("failed"); });
    return () => controller.abort();
  }, [attempt]);
  if (state === "loading") return <Loading />;
  if (state === "failed") return <Card><Copy alert>{unavailable}</Copy>
    <Button label="Try again" onPress={refresh} secondary icon="refresh" /></Card>;
  return children(state.data, refresh);
}
