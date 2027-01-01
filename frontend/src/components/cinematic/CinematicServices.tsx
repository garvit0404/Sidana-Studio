import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { businessInfo } from '@/config/business';
import styles from '@/styles/cinematic.module.css';

const STRIP_PHOTOS = [
  '/images/strip-1.webp',
  '/images/strip-2.webp',
  '/images/strip-3.webp',
  '/images/strip-4.webp',
  '/images/strip-5.webp',
  '/images/strip-6.webp',
  '/images/strip-7.webp',
  '/images/strip-8.webp',
];

const STATS = [
  {
    value: '50+',
    label: 'Years of Experience',
    sub: 'Photography & videography',
  },
  {
    value: String(businessInfo.established),
    label: 'Established',
    sub: `${businessInfo.address.city}, ${businessInfo.address.state}`,
  },
  {
    value: 'Daily',
    label: `${businessInfo.businessHours.opening} – ${businessInfo.businessHours.closing}`,
    sub: businessInfo.businessHours.days,
  },
];

export default function CinematicServices() {
  const doubled = [...STRIP_PHOTOS, ...STRIP_PHOTOS];

  return (
    <section id="services" className={styles.servicesChapter}>
      <div className={styles.marqueeBand} aria-hidden="true">
        <div className={styles.marqueeTrack}>
          {doubled.map((src, idx) => (
            <div key={`${src}-${idx}`} className={styles.marqueeItem}>
              <Image
                src={src}
                alt=""
                fill
                loading="lazy"
                sizes="220px"
                className="object-cover"
              />
            </div>
          ))}
        </div>
      </div>

      <div className={styles.sectionHeading} style={{ padding: '0 7%' }}>
        <p className={styles.eyebrow}>Our legacy &amp; craft</p>
        <h2 className={styles.headingLG}>
          Five decades of <em>storytelling.</em>
        </h2>
        <p className={`${styles.bodyCopy} mx-auto mt-4`}>
          {businessInfo.about.short}
        </p>
      </div>

      <div className={styles.statsGrid}>
        {STATS.map((st) => (
          <div key={st.label} className={styles.statCard}>
            <div className={styles.statValue}>{st.value}</div>
            <p className={styles.statLabel}>{st.label}</p>
            <p className={styles.statSub}>{st.sub}</p>
          </div>
        ))}
      </div>

      <div className={styles.serviceListGrid}>
        {businessInfo.services.map((service) => (
          <Link
            key={service}
            href={`/contact?service=${encodeURIComponent(service)}`}
            className={styles.serviceItem}
          >
            <span className={styles.serviceItemName}>{service}</span>
            <ArrowRight className="w-4 h-4 text-[#C9A56C] shrink-0" />
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4 mt-12 px-6">
        <Link href="/services" className={styles.btnGold}>
          <span>Explore All Services</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
        <Link href="/about" className={styles.btnOutline}>
          <span>Our Story &amp; About</span>
        </Link>
      </div>
    </section>
  );
}
