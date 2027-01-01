'use client';

import Link from 'next/link';
import { MapPin, Phone, Clock } from 'lucide-react';
import { businessInfo, getMapsUrl } from '@/config/business';

const InstagramIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const YouTubeIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

export default function Footer() {
  return (
    <footer className="w-full bg-[#0C0A09] border-t border-[#C9A56C]/25 pt-16 pb-8 px-6 lg:px-16 overflow-hidden">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8 pb-12 border-b border-[#C9A56C]/18">
          {/* Col 1: Brand & Socials */}
          <div className="lg:col-span-4 space-y-4 pr-0 lg:pr-6">
            <Link href="/" className="inline-flex flex-col items-start group">
              <span className="font-cormorant text-[21px] font-medium tracking-[0.24em] text-[#F6EAD7] uppercase leading-none group-hover:text-[#C9A56C] transition-colors">
                {businessInfo.name.toUpperCase()}
              </span>
              <span className="font-jost text-[9px] tracking-[0.3em] uppercase text-[#C9A56C] mt-1.5">
                {businessInfo.establishedLabel}
              </span>
            </Link>

            <p className="font-jost text-[13px] font-light text-[#C8B8A4] leading-relaxed max-w-[300px]">
              {businessInfo.about.short}
            </p>

            <div className="flex items-center gap-3 pt-2">
              <a
                href={businessInfo.social.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 rounded-full border border-[#C9A56C]/45 hover:border-[#C9A56C] hover:bg-[#C9A56C] text-[#F6EAD7] hover:text-[#16100B] flex items-center justify-center transition-all"
                aria-label={`${businessInfo.name} on Instagram`}
              >
                <InstagramIcon className="w-4 h-4" />
              </a>
              <a
                href={businessInfo.social.youtube}
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 rounded-full border border-[#C9A56C]/45 hover:border-[#C9A56C] hover:bg-[#C9A56C] text-[#F6EAD7] hover:text-[#16100B] flex items-center justify-center transition-all"
                aria-label={`${businessInfo.name} on YouTube`}
              >
                <YouTubeIcon className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Col 2: Quick Links */}
          <div className="lg:col-span-2 space-y-4">
            <h4 className="font-jost text-[11px] font-medium tracking-[0.22em] text-[#C9A56C] uppercase">
              Quick Links
            </h4>
            <ul className="space-y-2.5">
              {[
                { name: 'Home', href: '/' },
                { name: 'Gallery', href: '/gallery' },
                { name: 'Services', href: '/services' },
                { name: 'About Us', href: '/about' },
                { name: 'Access Photos', href: '/access-photos' },
              ].map((item) => (
                <li key={item.name}>
                  <Link
                    href={item.href}
                    className="font-jost text-[13px] font-light text-[#C8B8A4] hover:text-[#C9A56C] transition-colors"
                  >
                    {item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3: Information */}
          <div className="lg:col-span-3 space-y-4">
            <h4 className="font-jost text-[11px] font-medium tracking-[0.22em] text-[#C9A56C] uppercase">
              Information
            </h4>
            <ul className="space-y-2.5">
              {[
                { name: 'Privacy Policy', href: '/privacy-policy' },
                { name: 'Terms & Conditions', href: '/terms' },
                { name: 'Refund Policy', href: '/terms#refund' },
                { name: 'FAQs', href: '/about#faqs' },
                { name: 'Contact Us', href: '/contact' },
              ].map((item) => (
                <li key={item.name}>
                  <Link
                    href={item.href}
                    className="font-jost text-[13px] font-light text-[#C8B8A4] hover:text-[#C9A56C] transition-colors"
                  >
                    {item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 4: Get In Touch */}
          <div className="lg:col-span-3 space-y-4">
            <h4 className="font-jost text-[11px] font-medium tracking-[0.22em] text-[#C9A56C] uppercase">
              Get In Touch
            </h4>
            <ul className="space-y-3.5">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#C9A56C] flex-shrink-0 mt-0.5" />
                <a
                  href={getMapsUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-jost text-[13px] font-light text-[#C8B8A4] hover:text-[#C9A56C] transition-colors leading-snug"
                >
                  {businessInfo.name}<br />
                  {businessInfo.address.street},<br />
                  {businessInfo.address.city}, {businessInfo.address.district}, {businessInfo.address.state} {businessInfo.address.postalCode}
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <Phone className="w-4 h-4 text-[#C9A56C] flex-shrink-0 mt-0.5" />
                <div className="flex flex-col gap-0.5">
                  <a
                    href={businessInfo.contact.primary.href}
                    className="font-jost text-[13px] font-light text-[#C8B8A4] hover:text-[#C9A56C] transition-colors"
                  >
                    {businessInfo.contact.primary.display}
                  </a>
                  <a
                    href={businessInfo.contact.secondary.href}
                    className="font-jost text-[13px] font-light text-[#C8B8A4] hover:text-[#C9A56C] transition-colors"
                  >
                    {businessInfo.contact.secondary.display}
                  </a>
                </div>
              </li>
              <li className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-[#C9A56C] flex-shrink-0" />
                <span className="font-jost text-[13px] font-light text-[#C8B8A4]">
                  {businessInfo.businessHours.display}
                </span>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row justify-between items-center gap-3 text-[12px] font-jost text-[#A99C8B] font-light">
          <p>© {new Date().getFullYear()} {businessInfo.name} &middot; All Rights Reserved</p>
          <p>Crafted with <span className="text-[#C9A56C]">♥</span> for Timeless Memories</p>
        </div>
      </div>
    </footer>
  );
}
