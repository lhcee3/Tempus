import { Hero } from "@/app/_components/Hero";
import { HowItWorks } from "@/app/_components/HowItWorks";
import { Features } from "@/app/_components/Features";
import { X402Band } from "@/app/_components/X402Band";
import { CtaSection } from "@/app/_components/CtaSection";

export default function MarketingPage() {
  return (
    <>
      <Hero />
      <HowItWorks />
      <Features />
      <X402Band />
      <CtaSection />
    </>
  );
}
