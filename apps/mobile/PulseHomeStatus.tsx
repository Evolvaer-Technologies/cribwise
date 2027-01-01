import { useId } from "react";
import { View, Text } from "react-native";
import Svg, { Circle, ClipPath, Defs, Image, Path } from "react-native-svg";
import { brand } from "@evolvaer/design-tokens/native";
import { homeOutline, homePath, homeSizes, type HomeStatusProps } from "@evolvaer/design-tokens/pulse-home";
import { usePalette } from "./ui";

export function PulseHomeStatus(props:HomeStatusProps & {photo?:number | {uri:string}}) {
  const palette=usePalette();
  const clip="house"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const {unseen,segments,dash}=homeOutline(props);
  const side=homeSizes[props.size??"default"];
  const compact=props.size==="compact";
  const create=props.variant==="create";
  return <View accessible={false} style={{width:side,height:side}}>
    <Svg width={side} height={side} viewBox="0 0 100 100" fill="none"
      strokeWidth={compact?4:3} strokeLinecap="round">
      <Defs>
        <ClipPath id={clip}>
          <Path d={homePath} fill="black" transform={compact?"translate(8 8) scale(.84)":"translate(6 6) scale(.88)"}/>
        </ClipPath>
      </Defs>
      {props.photo && !create && <Image href={props.photo} x={compact?8:6} y={compact?8:6} width={compact?84:88} height={compact?84:88}
        preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`}/>}
      {create ? <>
        <Path d={homePath} stroke={brand.blue} fill={palette.tint} strokeDasharray={[8,7.3]}/>
        <Circle cx={50} cy={56} r={19} fill={brand.yellow}/>
        <Path d="M40 56h20M50 46v20" stroke={brand.ink} strokeWidth={4}/>
      </> : segments.length>1 && unseen>0 ? segments.map(({viewed,offset},i)=>
        <Path key={i} d={homePath} stroke={viewed?palette.pulseViewed:brand.blue}
          strokeDasharray={dash} strokeDashoffset={offset}/>
      ) : <Path d={homePath} stroke={unseen?brand.blue:palette.pulseViewed}/>}
    </Svg>
    {unseen>0 && <Text style={{position:"absolute",bottom:0,right:0,backgroundColor:brand.yellow,
      color:brand.ink,borderRadius:16,borderWidth:2,borderColor:palette.surface,overflow:"hidden",
      minWidth:compact?18:24,paddingHorizontal:3,textAlign:"center",fontWeight:"700",
      fontSize:compact?10:12,lineHeight:compact?15:20}}>{unseen>99?"99+":unseen}</Text>}
  </View>;
}
