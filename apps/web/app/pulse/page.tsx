import { PulseDiscoveryFeed } from "../pulse-discovery";
import "../landing.css";

export const metadata = { title:"Pulse discovery", robots:{ index:false, follow:false } };

export default function PulsePage() {
  return <div className="landing cw-home pulse-page">
    <PulseDiscoveryFeed />
  </div>;
}
