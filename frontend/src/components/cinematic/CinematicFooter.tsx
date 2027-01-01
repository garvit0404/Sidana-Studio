import Link from 'next/link';
import { MapPin, Phone, Clock } from 'lucide-react';
import { businessInfo, getMapsUrl } from '@/config/business';
import styles from '@/styles/cinematic.module.css';

const InstagramIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const YouTubeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

export default function CinematicFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerGrid}>
        <div className="space-y-4">
          <Link href="/" className={styles.brand} style={{ alignItems: 'flex-start' }}>
            <span className={styles.brandTitle}>{businessInfo.name}</span>
            <span className={styles.brandSub}>{businessInfo.establishedLabel}</span>
          </Link>
          <p className="text-[13px] font-light leading-relaxed max-w-xs text-[#A99C8B]">
            {businessInfo.about.short}
          </p>
          <div className="flex items-center gap-3 pt-1">
            <a
              href={businessInfo.social.instagram}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${businessInfo.name} on Instagram`}
              className={styles.socialCircle}
            >
              <InstagramIcon />
            </a>
            <a
              href={businessInfo.social.youtube}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${businessInfo.name} on YouTube`}
              className={styles.socialCircle}
            >
              <YouTubeIcon />
            </a>
          </div>
        </div>

        <div>
          <h4 className={styles.footerHeading}>Explore</h4>
          <ul className={styles.footerList}>
            <li><Link href="/" className={styles.footerLink}>Home</Link></li>
            <li><Link href="/gallery" className={styles.footerLink}>Gallery</Link></li>
            <li><Link href="/services" className={styles.footerLink}>Services</Link></li>
            <li><Link href="/about" className={styles.footerLink}>About</Link></li>
            <li><Link href="/access-photos" className={styles.footerLink}>Find My Photos</Link></li>
          </ul>
        </div>

        <div>
          <h4 className={styles.footerHeading}>Information</h4>
          <ul className={styles.footerList}>
            <li><Link href="/privacy-policy" className={styles.footerLink}>Privacy Policy</Link></li>
            <li><Link href="/terms" className={styles.footerLink}>Terms &amp; Conditions</Link></li>
            <li><Link href="/contact" className={styles.footerLink}>Contact</Link></li>
            <li><a href="#booking" className={styles.footerLink}>Enquire</a></li>
          </ul>
        </div>

        <div>
          <h4 className={styles.footerHeading}>Studio</h4>
          <ul className={styles.footerList}>
            <li className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-[#C9A56C] shrink-0 mt-0.5" />
              <a
                href={getMapsUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.footerLink}
              >
                {businessInfo.address.full}
              </a>
            </li>
            <li className="flex items-start gap-2.5">
              <Phone className="w-4 h-4 text-[#C9A56C] shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <a href={businessInfo.contact.primary.href} className={styles.footerLink}>
                  {businessInfo.contact.primary.display}
                </a>
                <a href={businessInfo.contact.secondary.href} className={styles.footerLink}>
                  {businessInfo.contact.secondary.display}
                </a>
              </div>
            </li>
            <li className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-[#C9A56C] shrink-0" />
              <span>{businessInfo.businessHours.display}</span>
            </li>
          </ul>
        </div>
      </div>

      <div className={styles.footerBottom}>
        <p>© {new Date().getFullYear()} {businessInfo.name} · All Rights Reserved</p>
        <a href="#home" className={styles.footerLink}>Back to top ↑</a>
      </div>
    </footer>
  );
}
