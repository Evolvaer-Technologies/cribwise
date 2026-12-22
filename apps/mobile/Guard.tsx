import { useEffect, useState, type ReactNode } from "react";
import { AppState, View } from "react-native";
import * as Secure from "expo-secure-store";
import { authenticate } from "./device";
import { Button, Copy, Loading } from "./ui";
import type { Lock } from "./Settings";

export function Guard({scope,children,offline=false}:{scope:string;offline?:boolean;children:(value:Lock)=>ReactNode}){
  const [enabled,setEnabled]=useState<boolean>();
  const [locked,lock]=useState(true);
  const [error,fail]=useState(false);
  const [opened,allow]=useState(false);
  const key="kribwise.lock."+scope;
  useEffect(()=>{
    let alive=true;
    Secure.getItemAsync(key).then(value=>{
      if(!alive) return;
      const protect=value==="yes" || offline;
      setEnabled(protect);lock(protect);allow(!protect);
    }).catch(()=>fail(true));
    return ()=>{alive=false;};
  },[key]);
  useEffect(()=>{
    const sub=AppState.addEventListener("change",status=>{
      if(status==="background" && enabled) lock(true);
    });
    return ()=>sub.remove();
  },[enabled]);
  async function toggle(){
    if(!await authenticate()) throw Error("Authentication required");
    await Secure.setItemAsync(key,enabled?"no":"yes",{keychainAccessible:Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
    setEnabled(!enabled);
  }
  return <>
    {enabled===undefined && !error && <Loading/>}
    {enabled && locked && <Button label="Unlock with biometrics" onPress={async()=>{
      try {
        if(await authenticate()){fail(false);allow(true);lock(false);}
        else fail(true);
      } catch {fail(true);}
    }}/>}
    {error && <Copy alert>Unable to unlock this device. Check biometric enrolment.</Copy>}
    {opened && <View style={{flex:1,display:locked?"none":"flex"}} accessibilityElementsHidden={locked}
      importantForAccessibility={locked?"no-hide-descendants":"auto"}>
      {children({enabled:!!enabled,toggle})}
    </View>}
  </>;
}
