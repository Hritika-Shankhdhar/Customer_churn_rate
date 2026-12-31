import type { Metadata } from "next";
import Calculator from "@/components/Calculator";

export const metadata: Metadata = {
  title: "Offer calculator · Who's worth saving?",
  description: "Set a budget and see which customers should get an offer, what it costs and what it would have earned.",
};

export default function Page() {
  return <Calculator />;
}
