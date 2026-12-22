import { Linking, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import * as Camera from "expo-image-picker";
import * as Location from "expo-location";
import * as Local from "expo-local-authentication";
import { File, Paths } from "expo-file-system";
import * as Secure from "expo-secure-store";
import { randomUUID } from "expo-crypto";
import type { Services } from "./api";

export async function capture() {
  if (!(await Camera.requestCameraPermissionsAsync()).granted) throw Error("Camera unavailable");
  const result=await Camera.launchCameraAsync({mediaTypes:["images"],quality:0.7,exif:false,base64:false});
  if(result.canceled) return null;
  const file=new File(result.assets[0].uri);
  if(!file.uri.startsWith(Paths.cache.uri+"/") && !file.uri.startsWith(Paths.cache.uri.replace(/\/$/,"")+"/"))
    throw Error("Unexpected capture");
  return file;
}
export async function recognize(file:File){
  const module=requireOptionalNativeModule<{recognize:(uri:string)=>Promise<string>}>("ViewingText");
  if(!module) throw Error("OCR unavailable");
  return (await module.recognize(file.uri)).trim().slice(0,1400);
}
export async function map(address?:string) {
  let query=address?.trim();
  if(!query) {
    if(!(await Location.requestForegroundPermissionsAsync()).granted) throw Error("Location unavailable");
    const {coords}=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Low});
    query=coords.latitude.toFixed(2)+","+coords.longitude.toFixed(2);
  }
  const encoded=encodeURIComponent(query);
  await Linking.openURL(Platform.OS==="ios"?"https://maps.apple.com/?q="+encoded:
    "https://www.google.com/maps/search/?api=1&query="+encoded);
}
export async function authenticate(){
  if (!(await Local.hasHardwareAsync()) || !(await Local.isEnrolledAsync())) return false;
  return (await Local.authenticateAsync({promptMessage:"Unlock Kribwise",disableDeviceFallback:true,
    biometricsSecurityLevel:"strong",fallbackLabel:""})).success;
}

const deviceKey="kribwise.push.device";
export async function unregister(api:Services){
  const id=await Secure.getItemAsync(deviceKey);
  if(id) await api.native.revoke(id);
}
export async function notifications(api:Services,enable:boolean){
  if(!enable) {
    await api.native.preferences(false);
    await unregister(api);
    return;
  }
  const push=await import("expo-notifications");
  if(Platform.OS==="android") await push.setNotificationChannelAsync("updates",{
    name:"Kribwise updates", importance:push.AndroidImportance.DEFAULT,
    lockscreenVisibility:push.AndroidNotificationVisibility.PRIVATE,
  });
  if(!(await push.requestPermissionsAsync()).granted) throw Error("Permission denied");
  const id=await Secure.getItemAsync(deviceKey) ?? randomUUID();
  await Secure.setItemAsync(deviceKey,id);
  const value=await push.getDevicePushTokenAsync();
  if(typeof value.data!=="string") throw Error("Unsupported token");
  await api.native.register(id,Platform.OS,value.data);
  try { await api.native.preferences(true); }
  catch { await unregister(api); throw Error("Preference unavailable"); }
}
