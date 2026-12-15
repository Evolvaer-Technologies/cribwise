import { Homepage } from "./homepage";
import "./landing.css";

export const metadata = {
  title: "Compare student housing costs with your housemates",
  description: "Compare rent, bills, deposits and travel times for two or more student homes. Check the full contract cost and save your comparison in this browser.",
};

export default function Home() {
  return <Homepage />;
}
