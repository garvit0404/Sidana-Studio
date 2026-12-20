'use client';

import Link from 'next/link';
import { MapPin, Phone, Mail } from 'lucide-react';

const InstagramIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const FacebookIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </svg>
);

const TwitterIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" />
  </svg>
);

const PinterestIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 0C5.373 0 0 5.372 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.937 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738.098.119.112.224.083.345-.09.375-.291 1.199-.33 1.365-.053.225-.172.271-.401.165-1.495-.69-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.92-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.354-.629-2.758-1.379l-.749 2.848c-.269 1.045-1.004 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.627 0 12-5.373 12-12 0-6.628-5.373-12-12-12z" />
  </svg>
);

export default function Footer() {
  return (
    <footer className="w-full bg-[#FAF7F2] border-t border-[#D9CEC2] pt-16 pb-8 px-6 lg:px-16 overflow-hidden">
      <div className="max-w-7xl mx-auto">
        
        {/* 4 Columns Top Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8 pb-14 border-b border-[#D9CEC2]/80">
          
          {/* Col 1: Brand & Socials (Span 4) */}
          <div className="lg:col-span-4 space-y-4 pr-0 lg:pr-6">
            <Link href="/" className="inline-block group">
              <span className="font-cormorant text-[20px] sm:text-[22px] font-semibold tracking-[0.2em] text-[#29241F] uppercase leading-none group-hover:text-[#B95F2C] transition-colors">
                SIDANA STUDIOS
              </span>
              <div className="flex items-center gap-2 mt-1">
                <span className="w-3 h-[0.5px] bg-[#766B60]/40" />
                <span className="font-cormorant italic text-[11px] text-[#766B60]">
                  Est. 1970
                </span>
                <span className="w-3 h-[0.5px] bg-[#766B60]/40" />
              </div>
            </Link>

            <p className="font-jost text-[13px] font-light text-[#766B60] leading-relaxed max-w-[280px]">
              Five decades of capturing India&apos;s most precious moments.
            </p>

            {/* Social Icons (Circles - 44px mobile touch targets) */}
            <div className="flex items-center gap-2.5 pt-2">
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noreferrer"
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-full border border-[#D9CEC2] hover:border-[#B95F2C] hover:bg-[#B95F2C] text-[#766B60] hover:text-white flex items-center justify-center transition-all"
                aria-label="Instagram"
              >
                <InstagramIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </a>
              <a
                href="https://facebook.com"
                target="_blank"
                rel="noreferrer"
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-full border border-[#D9CEC2] hover:border-[#B95F2C] hover:bg-[#B95F2C] text-[#766B60] hover:text-white flex items-center justify-center transition-all"
                aria-label="Facebook"
              >
                <FacebookIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </a>
              <a
                href="https://twitter.com"
                target="_blank"
                rel="noreferrer"
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-full border border-[#D9CEC2] hover:border-[#B95F2C] hover:bg-[#B95F2C] text-[#766B60] hover:text-white flex items-center justify-center transition-all"
                aria-label="Twitter / X"
              >
                <TwitterIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </a>
              <a
                href="https://pinterest.com"
                target="_blank"
                rel="noreferrer"
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-full border border-[#D9CEC2] hover:border-[#B95F2C] hover:bg-[#B95F2C] text-[#766B60] hover:text-white flex items-center justify-center transition-all"
                aria-label="Pinterest"
              >
                <PinterestIcon className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
              </a>
            </div>
          </div>

          {/* Col 2: Quick Links (Span 2) */}
          <div className="lg:col-span-2 space-y-4">
            <h4 className="font-jost text-[11px] font-semibold tracking-[0.2em] text-[#29241F] uppercase">
              QUICK LINKS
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
                    className="font-jost text-[12px] font-light text-[#766B60] hover:text-[#B95F2C] transition-colors"
                  >
                    {item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3: Information (Span 3) */}
          <div className="lg:col-span-3 space-y-4">
            <h4 className="font-jost text-[11px] font-semibold tracking-[0.2em] text-[#29241F] uppercase">
              INFORMATION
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
                    className="font-jost text-[12px] font-light text-[#766B60] hover:text-[#B95F2C] transition-colors"
                  >
                    {item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 4: Get In Touch (Span 3) */}
          <div className="lg:col-span-3 space-y-4">
            <h4 className="font-jost text-[11px] font-semibold tracking-[0.2em] text-[#29241F] uppercase">
              GET IN TOUCH
            </h4>
            <ul className="space-y-3.5">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#B95F2C] flex-shrink-0 mt-0.5" />
                <span className="font-jost text-[12px] font-light text-[#766B60] leading-snug">
                  Sidana Studios<br />
                  Lajpat Nagar, New Delhi, India
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#B95F2C] flex-shrink-0" />
                <a
                  href="tel:+919876543210"
                  className="font-jost text-[12px] font-light text-[#766B60] hover:text-[#B95F2C] transition-colors"
                >
                  +91 98765 43210
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#B95F2C] flex-shrink-0" />
                <a
                  href="mailto:hello@sidanastudios.com"
                  className="font-jost text-[12px] font-light text-[#766B60] hover:text-[#B95F2C] transition-colors"
                >
                  hello@sidanastudios.com
                </a>
              </li>
            </ul>
          </div>

        </div>

        {/* Bottom Copyright Strip */}
        <div className="pt-6 flex flex-col sm:flex-row justify-between items-center gap-3 text-[11px] font-jost text-[#766B60] font-light">
          <p>© 2026 Sidana Studios &middot; All Rights Reserved</p>
          <p>Crafted with <span className="text-[#B95F2C]">♥</span> for Timeless Memories</p>
        </div>

      </div>
    </footer>
  );
}
