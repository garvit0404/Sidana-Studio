'use client';

import Navbar from '@/components/Navbar';
import HeroSection from '@/components/HeroSection';
import MarqueeStrip from '@/components/MarqueeStrip';
import LegacyStats from '@/components/LegacyStats';
import ServicesGrid from '@/components/ServicesGrid';
import AIExperience from '@/components/AIExperience';
import Testimonials from '@/components/Testimonials';
import Footer from '@/components/Footer';

export default function Home() {
  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#29241F] selection:bg-[#B95F2C] selection:text-white">
      <Navbar />
      
      <div className="relative w-full overflow-hidden">
        <HeroSection />
        <MarqueeStrip />
        <LegacyStats />
        <ServicesGrid />
        <AIExperience />
        <Testimonials />
        <Footer />
      </div>
    </main>
  );
}
