import { notFound } from "next/navigation";
import { Console } from "./console";
import "./console.css";

export const dynamic = "force-dynamic";
export const metadata = { title:"Operations", robots:{index:false,follow:false} };

export default function Administration() {
  if (process.env.KRIBWISE_ADMIN_ENABLED !== "true") notFound();
  return <section className="ops content"><Console /></section>;
}
