'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { businessInfo } from '@/config/business';
import styles from '@/styles/cinematic.module.css';

const NAV_ITEMS = [
  { label: 'Home', href: '#home' },
  { label: 'Gallery', href: '/gallery' },
  { label: 'Services', href: '/services' },
  { label: 'About', href: '/about' },
  { label: 'Find My Photos', href: '/access-photos' },
];

export default function CinematicNavbar() {
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [drawerOpen]);

  return (
    <>
      <header className={`${styles.nav} ${scrolled || drawerOpen ? styles.navScrolled : ''}`}>
        <Link href="/" className={styles.brand} onClick={() => setDrawerOpen(false)}>
          <span className={styles.brandTitle}>{businessInfo.name}</span>
          <span className={styles.brandSub}>{businessInfo.establishedLabel}</span>
        </Link>

        <nav className={styles.navLinks} aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => (
            <Link key={item.label} href={item.href} className={styles.navLink}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className={styles.navActions}>
          <a href="#booking" className={styles.btnOutline}>
            Enquire
          </a>
          <button
            type="button"
            aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
            className={styles.mobileToggle}
          >
            {drawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {drawerOpen && (
        <nav className={styles.mobileDrawer} aria-label="Mobile navigation">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => setDrawerOpen(false)}
              className={styles.mobileDrawerLink}
            >
              {item.label}
            </Link>
          ))}
          <a
            href="#booking"
            onClick={() => setDrawerOpen(false)}
            className={`${styles.btnGold} mt-4 w-full`}
          >
            Enquire
          </a>
        </nav>
      )}
    </>
  );
}
