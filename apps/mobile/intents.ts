import { useEffect } from "react";
import { AppState, Linking } from "react-native";
import * as Sharing from "expo-sharing";
import { route, sharedLink } from "./links";

let initial=true;
export function useIntents(enabled:boolean, navigate:(name:"Homes"|"Viewings"|"Settings",url?:string)=>void){
  useEffect(()=>{
    if(!enabled) return;
    let live=true;
    const receive=(value:unknown)=>{
      const target=route(value);
      if(live && target) navigate(target==="homes"?"Homes":target==="settings"?"Settings":"Viewings");
    };
    // Never resolve an incoming URL automatically. Resolution may contact the shared site.
    function share(){
      const items=Sharing.getSharedPayloads();
      if(!items.length) return;
      const url=sharedLink(items);
      Sharing.clearSharedPayloads();
      if(url && live) navigate("Viewings",url);
    }
    const links=Linking.addEventListener("url",({url})=>{receive(url);share();});
    const state=AppState.addEventListener("change",status=>{if(status==="active") share();});
    if(initial){
      initial=false;
      void Linking.getInitialURL().then(receive).catch(()=>{});
    }
    share();
    let remove:(()=>void)|undefined;
    void import("expo-notifications").then(push=>{
      if(!live) return;
      const listener=push.addNotificationResponseReceivedListener(response=>{
        receive(response.notification.request.content.data?.url);
        push.clearLastNotificationResponse();
      });
      remove=()=>listener.remove();
      const last=push.getLastNotificationResponse();
      if(last){
        receive(last.notification.request.content.data?.url);
        push.clearLastNotificationResponse();
      }
    }).catch(()=>{});
    return ()=>{live=false;links.remove();state.remove();remove?.();};
  },[enabled]);
}
