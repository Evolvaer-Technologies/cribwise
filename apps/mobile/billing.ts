import { Platform } from "react-native";
import type { Services } from "./api";

const key=Platform.OS==="ios"?process.env.EXPO_PUBLIC_IOS_PURCHASES_KEY:process.env.EXPO_PUBLIC_ANDROID_PURCHASES_KEY;
export const available=!!key && key.startsWith(Platform.OS==="ios"?"appl_":"goog_");
let busy=false;
let lastSubject:string|undefined;

async function exclusive<T>(job:()=>Promise<T>){
  if(busy) throw Error("Store busy");
  busy=true;
  try{return await job();}finally{busy=false;}
}
async function open(api:Services){
  if (!available || !key) throw Error("Purchases disabled");
  const {default:sdk}=await import("react-native-purchases");
  const {subject,products}=await api.native.verify();
  if(!(await sdk.isConfigured())) sdk.configure({apiKey:key,appUserID:subject});
  else if(await sdk.getAppUserID()!==subject) await sdk.logIn(subject);
  if(await sdk.getAppUserID()!==subject) throw Error("Account mismatch");
  lastSubject=subject;
  return {sdk,products,subject};
}

export const offers=(api:Services)=>exclusive(async()=>{
  const {sdk,products,subject}=await open(api);
  const offering=(await sdk.getOfferings()).current;
  const packages=offering?.availablePackages.filter(p=>products.includes(p.product.identifier) &&
    ["MONTHLY","ANNUAL"].includes(p.packageType)) ?? [];
  return {subject,packages};
});
export type Choices=Awaited<ReturnType<typeof offers>>;

export const checkout=(api:Services, purchase?:{choices:Choices;index:number})=>exclusive(async()=>{
  const {sdk,subject,products}=await open(api);
  if(purchase){
    if(await api.native.entitled()) throw Error("Already subscribed");
    const option=purchase.choices.packages[purchase.index];
    if(purchase.choices.subject!==subject || !option || !products.includes(option.product.identifier))
      throw Error("Offer changed");
    await sdk.purchasePackage(option);
  } else await sdk.restorePurchases();
  // Confirmation comes only from the central service. Never trust client-side customerInfo.
  await new Promise(resolve=>setTimeout(resolve,2100));
  await api.native.verify();
  return api.native.entitled();
});
export async function disconnectStore(){
  if(!lastSubject) return;
  const {default:sdk}=await import("react-native-purchases");
  if(await sdk.getAppUserID()===lastSubject) await sdk.logOut();
  lastSubject=undefined;
}
