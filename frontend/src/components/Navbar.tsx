'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, X, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const NAV_LINKS = [
  { name: 'Home', href: '/' },
  { name: 'Gallery', href: '/gallery' },
  { name: 'Services', href: '/services' },
  { name: 'About', href: '/about' },
  { name: 'Access Photos', href: '/access-photos' },
];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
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
        className={`fixed top-0 left-0 right-0 w-full z-50 transition-all duration-300 px-6 lg:px-16 ${
          scrolled
            ? 'bg-[#FAF7F2]/95 backdrop-blur-md shadow-[0_2px_15px_-3px_rgba(0,0,0,0.04)] py-3.5 border-b border-[#D9CEC2]/60'
            : 'bg-transparent py-5'
        }`}
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Brand Logo */}
          <Link href="/" className="flex flex-col items-center flex-shrink-0 group">
            <span className="font-cormorant text-[20px] md:text-[22px] font-semibold tracking-[0.22em] text-[#29241F] uppercase leading-none group-hover:text-[#B95F2C] transition-colors">
              SIDANA STUDIOS
            </span>
            <div className="flex items-center gap-2 mt-1.5 w-full justify-center">
              <span className="w-4 h-[0.5px] bg-[#766B60]/40" />
              <span className="font-cormorant italic text-[11px] text-[#766B60] tracking-wider leading-none">
                Est. 1970
              </span>
              <span className="w-4 h-[0.5px] bg-[#766B60]/40" />
            </div>
          </Link>

          {/* Desktop Center Navigation */}
          <nav className="hidden lg:flex items-center gap-10">
            {NAV_LINKS.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.name}
                  href={link.href}
                  className={`font-jost text-[13px] tracking-wide transition-colors relative py-1 ${
                    isActive
                      ? 'text-[#29241F] font-medium'
                      : 'text-[#766B60] hover:text-[#29241F]'
                  }`}
                >
                  {link.name}
                  {isActive && (
                    <motion.span
                      layoutId="navUnderline"
                      className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#B95F2C]"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: CTA Pill & Mobile Toggle */}
          <div className="flex items-center gap-4">
            <Link
              href="/access-photos"
              className="hidden sm:inline-flex items-center gap-2 bg-[#B95F2C] hover:bg-[#9F4D23] text-white px-5 md:px-6 py-2.5 rounded-full font-jost text-[13px] font-medium tracking-wide transition-all duration-300 shadow-sm hover:shadow"
            >
              <span>Find My Photos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            {/* Mobile Menu Hamburger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#29241F] hover:text-[#B95F2C] transition-colors"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-x-0 top-[72px] z-40 bg-[#FAF7F2] border-b border-[#D9CEC2] px-6 py-8 shadow-xl lg:hidden"
          >
            <div className="flex flex-col gap-5">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.name}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`font-cormorant text-[24px] tracking-wide transition-colors ${
                    pathname === link.href ? 'text-[#B95F2C] font-semibold italic' : 'text-[#29241F]'
                  }`}
                >
                  {link.name}
                </Link>
              ))}

              <div className="pt-4 border-t border-[#D9CEC2]/60">
                <Link
                  href="/access-photos"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full flex items-center justify-center gap-2 bg-[#B95F2C] text-white py-3.5 rounded-full font-jost text-sm font-medium tracking-wide shadow-md"
                >
                  <span>Find My Photos</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
