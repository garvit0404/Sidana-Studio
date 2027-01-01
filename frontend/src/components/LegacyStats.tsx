'use client';

import { Camera, Calendar, Clock } from 'lucide-react';
import { businessInfo } from '@/config/business';

const stats = [
  {
    icon: Camera,
    value: '50+',
    label: 'YEARS',
    sublabel: 'OF EXPERIENCE',
  },
  {
    icon: Calendar,
    value: String(businessInfo.established),
    label: 'ESTABLISHED',
    sublabel: 'ELLENABAD, HARYANA',
  },
  {
    icon: Clock,
    value: '7 Days',
    label: 'OPEN DAILY',
    sublabel: `${businessInfo.businessHours.opening} – ${businessInfo.businessHours.closing}`,
  },
];

export default function LegacyStats() {
  return (
    <section className="w-full bg-[#F2E9DF] py-16 lg:py-20 px-6 lg:px-16 border-b border-[#D9CEC2]/80">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          
          {/* Column 1: Heritage Statement (Span 4) */}
          <div className="lg:col-span-4 space-y-4 pr-0 lg:pr-6">
            <h2 className="font-cormorant text-[32px] sm:text-[36px] lg:text-[40px] leading-[1.15] text-[#29241F] font-normal italic">
              Since 1970, capturing<br />
              timeless memories<br />
              in Ellenabad.
            </h2>
            
            {/* Small decorative botanical sprig */}
            <div className="w-16 h-8 text-[#B8965A]/50">
              <svg viewBox="0 0 100 50" fill="currentColor">
                <path d="M10,25 C30,20 60,30 90,25 C70,22 50,22 30,24 Z" opacity="0.4" />
                <path d="M20,24 C28,15 38,16 42,24 C35,22 28,21 20,24 Z" />
                <path d="M45,25 C53,16 63,17 67,25 C60,23 53,22 45,25 Z" />
                <path d="M70,25 C78,17 86,18 90,25 C84,23 78,23 70,25 Z" />
                <path d="M30,25 C38,34 48,33 52,25 C45,27 38,28 30,25 Z" />
                <path d="M55,25 C63,33 73,32 77,25 C70,27 63,28 55,25 Z" />
              </svg>
            </div>
          </div>

          {/* Columns 2, 3, 4: Stats with Vertical Dividers (Span 8) */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-8 sm:gap-0">
            {stats.map((stat, i) => (
              <div
                key={stat.label}
                className={`sm:px-8 space-y-3 ${
                  i !== 0 ? 'sm:border-l sm:border-[#D9CEC2]' : ''
                } flex flex-col items-start`}
              >
                {/* Icon */}
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-[#766B60]">
                  <stat.icon className="w-5 h-5 stroke-[1.25]" />
                </div>

                {/* Big Serif Number */}
                <div className="font-cormorant text-[44px] sm:text-[50px] lg:text-[56px] font-semibold text-[#29241F] leading-none tracking-tight">
                  {stat.value}
                </div>

                {/* Tracking Label */}
                <div className="space-y-0.5">
                  <p className="font-jost text-[11px] font-semibold tracking-[0.2em] text-[#29241F] uppercase leading-tight">
                    {stat.label}
                  </p>
                  <p className="font-jost text-[11px] font-light tracking-[0.18em] text-[#766B60] uppercase leading-tight">
                    {stat.sublabel}
                  </p>
                </div>
              </div>
            ))}
          </div>

        </div>
      </div>
    </section>
  );
}
