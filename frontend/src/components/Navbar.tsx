'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, X, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { businessInfo } from '@/config/business';

const NAV_LINKS = [
  { name: 'Home', href: '/' },
  { name: 'Gallery', href: '/gallery' },
  { name: 'Services', href: '/services' },
  { name: 'About', href: '/about' },
  { name: 'Contact', href: '/contact' },
];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [mobileMenuOpen]);

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 w-full z-50 transition-all duration-300 px-5 sm:px-6 lg:px-16 ${
          scrolled || pathname !== '/'
            ? 'bg-[#100E0D]/92 backdrop-blur-md py-3.5 border-b border-[#C9A56C]/25'
            : 'bg-gradient-to-b from-[#100E0D]/85 to-transparent py-5 border-b border-transparent'
        }`}
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <Link href="/" className="flex flex-col items-center flex-shrink-0 group">
            <span className="font-cormorant text-[18px] sm:text-[21px] font-medium tracking-[0.24em] text-[#F6EAD7] uppercase leading-none group-hover:text-[#C9A56C] transition-colors">
              {businessInfo.name.toUpperCase()}
            </span>
            <span className="font-jost text-[8px] sm:text-[9px] tracking-[0.3em] text-[#C9A56C] uppercase mt-1.5 leading-none">
              {businessInfo.establishedLabel}
            </span>
          </Link>

          {/* Desktop Center Navigation */}
          <nav className="hidden lg:flex items-center gap-8">
            {NAV_LINKS.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.name}
                  href={link.href}
                  className={`font-jost text-[12px] tracking-[0.14em] uppercase transition-colors relative py-1 whitespace-nowrap ${
                    isActive
                      ? 'text-[#C9A56C] font-medium'
                      : 'text-[#E1D4C2] hover:text-[#C9A56C]'
                  }`}
                >
                  {link.name}
                  {isActive && (
                    <motion.span
                      layoutId="navUnderline"
                      className="absolute bottom-0 left-0 right-0 h-[1px] bg-[#C9A56C]"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: CTA & Mobile Toggle */}
          <div className="flex items-center gap-3">
            <Link
              href="/access-photos"
              className="hidden sm:inline-flex items-center gap-2 bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] px-5 py-2.5 rounded-[5px] font-jost text-[11px] font-medium tracking-[0.14em] uppercase transition-colors whitespace-nowrap"
            >
              <span>Find My Photos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[6px] border border-[#C9A56C]/45 bg-[#100E0D]/70 text-[#F6EAD7] hover:text-[#C9A56C] transition-colors"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-x-0 top-[68px] bottom-0 z-40 bg-[#100E0D]/98 backdrop-blur-xl border-t border-[#C9A56C]/25 px-6 py-8 overflow-y-auto lg:hidden"
          >
            <div className="flex flex-col gap-3">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.name}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`font-cormorant text-[28px] tracking-wide py-2 border-b border-[#C9A56C]/15 transition-colors ${
                    pathname === link.href ? 'text-[#C9A56C] italic' : 'text-[#F6EAD7] hover:text-[#C9A56C]'
                  }`}
                >
                  {link.name}
                </Link>
              ))}

              <Link
                href="/access-photos"
                onClick={() => setMobileMenuOpen(false)}
                className="mt-6 w-full flex items-center justify-center gap-2 bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] py-3.5 rounded-[5px] font-jost text-[12px] font-medium tracking-[0.14em] uppercase transition-colors"
              >
                <span>Find My Photos</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
