'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, Eye, Sparkles, ArrowRight } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { businessInfo } from '@/config/business';

interface GalleryItem {
  id: string;
  title: string;
  category: 'royal' | 'pre-wedding' | 'cinematic' | 'portraits' | 'bw';
  categoryLabel: string;
  image: string;
  aspect: 'portrait' | 'landscape' | 'square';
  location: string;
}

const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: '1',
    title: 'Ananya in Regal Vermilion',
    category: 'royal',
    categoryLabel: 'Royal Weddings',
    image: '/images/gallery-1.webp',
    aspect: 'portrait',
    location: 'Udaipur Palace',
  },
  {
    id: '2',
    title: 'Ivory Twilight Vows',
    category: 'royal',
    categoryLabel: 'Royal Weddings',
    image: '/images/gallery-2.webp',
    aspect: 'landscape',
    location: 'Jaipur Heritage Fort',
  },
  {
    id: '3',
    title: 'Corridor of Whispers',
    category: 'bw',
    categoryLabel: 'Black & White',
    image: '/images/gallery-3.webp',
    aspect: 'portrait',
    location: 'Rambagh Palace',
  },
  {
    id: '4',
    title: 'The Golden Hour Promenade',
    category: 'pre-wedding',
    categoryLabel: 'Pre-Weddings',
    image: '/images/gallery-4.webp',
    aspect: 'landscape',
    location: 'Taj Lake Palace',
  },
  {
    id: '5',
    title: 'Silent Symphony',
    category: 'bw',
    categoryLabel: 'Black & White',
    image: '/images/gallery-5.webp',
    aspect: 'portrait',
    location: 'Jodhpur Umaid Bhawan',
  },
  {
    id: '6',
    title: 'Bridal Serenity',
    category: 'portraits',
    categoryLabel: 'Portraits',
    image: '/images/gallery-6.webp',
    aspect: 'portrait',
    location: `${businessInfo.address.city} Studio`,
  },
  {
    id: '7',
    title: 'Under the Golden Canopy',
    category: 'cinematic',
    categoryLabel: 'Cinematic Films',
    image: '/images/gallery-7.webp',
    aspect: 'landscape',
    location: 'Neemrana Fort Palace',
  },
  {
    id: '8',
    title: 'Joy in the Courtyard',
    category: 'royal',
    categoryLabel: 'Royal Weddings',
    image: '/images/gallery-8.webp',
    aspect: 'portrait',
    location: 'Samode Palace',
  },
  {
    id: '9',
    title: 'Eternal Silhouette',
    category: 'pre-wedding',
    categoryLabel: 'Pre-Weddings',
    image: '/images/gallery-9.webp',
    aspect: 'landscape',
    location: 'Goa Coastline',
  },
  {
    id: '10',
    title: 'The Ancestral Blessing',
    category: 'bw',
    categoryLabel: 'Black & White',
    image: '/images/gallery-10.webp',
    aspect: 'portrait',
    location: 'Amritsar Haveli',
  },
  {
    id: '11',
    title: 'Illuminated Mandap Radiance',
    category: 'cinematic',
    categoryLabel: 'Cinematic Films',
    image: '/images/gallery-11.webp',
    aspect: 'landscape',
    location: 'Gwalior Palace',
  },
  {
    id: '12',
    title: 'Portrait of Heritage',
    category: 'portraits',
    categoryLabel: 'Portraits',
    image: '/images/gallery-12.webp',
    aspect: 'portrait',
    location: 'Studio Archive',
  },
];

const CATEGORIES = [
  { key: 'all', label: 'All Works' },
  { key: 'royal', label: 'Royal Weddings' },
  { key: 'pre-wedding', label: 'Pre-Weddings' },
  { key: 'cinematic', label: 'Cinematic Films' },
  { key: 'portraits', label: 'Portraits' },
  { key: 'bw', label: 'Black & White' },
];

export default function GalleryPage() {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [activePhoto, setActivePhoto] = useState<GalleryItem | null>(null);

  const filteredPhotos = selectedCategory === 'all'
    ? GALLERY_ITEMS
    : GALLERY_ITEMS.filter((item) => item.category === selectedCategory);

  // Keyboard navigation & body scroll lock for Lightbox
  useEffect(() => {
    if (!activePhoto) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActivePhoto(null);
      if (e.key === 'ArrowRight') {
        const currentIndex = filteredPhotos.findIndex((p) => p.id === activePhoto.id);
        const nextIndex = (currentIndex + 1) % filteredPhotos.length;
        setActivePhoto(filteredPhotos[nextIndex]);
      }
      if (e.key === 'ArrowLeft') {
        const currentIndex = filteredPhotos.findIndex((p) => p.id === activePhoto.id);
        const prevIndex = (currentIndex - 1 + filteredPhotos.length) % filteredPhotos.length;
        setActivePhoto(filteredPhotos[prevIndex]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activePhoto, filteredPhotos]);

  return (
    <main className="min-h-screen bg-[#100E0D] text-[#F6EAD7] selection:bg-[#C9A56C] selection:text-[#16100B]">
      <Navbar />

      {/* Hero Header */}
      <section className="pt-32 pb-14 px-6 lg:px-16 border-b border-[#3A3024]/70 text-center max-w-4xl mx-auto">
        <div className="flex items-center justify-center gap-2 mb-3">
          <Sparkles className="w-3.5 h-3.5 text-[#C9A56C]" />
          <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#A99C8B] uppercase">
            PORTFOLIO & ARCHIVES
          </span>
        </div>
        <h1 className="font-cormorant text-[48px] sm:text-[60px] lg:text-[68px] leading-[1.05] font-semibold text-[#F6EAD7] tracking-tight mb-5">
          Cinematic Legacy in Every Frame.
        </h1>
        <p className="font-jost text-[15px] text-[#A99C8B] max-w-xl mx-auto font-light leading-relaxed">
          Explore over five decades of timeless celebrations, candid warmth, and classic compositions.
        </p>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 mt-10">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setSelectedCategory(cat.key)}
              className={`px-4 sm:px-5 py-2 rounded-full font-jost text-[12px] font-medium tracking-wide transition-all ${
                selectedCategory === cat.key
                  ? 'bg-[#C9A56C] text-[#16100B] shadow-sm'
                  : 'bg-[#1A1410] text-[#A99C8B] hover:text-[#F6EAD7] hover:bg-[#211A15]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </section>

      {/* Masonry-Style Gallery Grid */}
      <section className="max-w-7xl mx-auto px-6 lg:px-16 py-14">
        <motion.div
          layout
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          <AnimatePresence>
            {filteredPhotos.map((photo) => (
              <motion.div
                key={photo.id}
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.5 }}
                onClick={() => setActivePhoto(photo)}
                className={`group relative overflow-hidden bg-[#16120F] p-2 border border-[#3A3024]/80 shadow-sm hover:shadow-xl transition-all duration-500 cursor-pointer ${
                  photo.aspect === 'landscape' ? 'aspect-[4/3]' : 'aspect-[3/4]'
                }`}
              >
                <div className="relative w-full h-full overflow-hidden">
                  <Image
                    src={photo.image}
                    alt={photo.title}
                    fill
                    loading="lazy"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />

                  {/* Hover Overlay */}
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-between p-5 text-white">
                    <div className="flex justify-end">
                      <div className="w-8 h-8 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center">
                        <Eye className="w-4 h-4 text-white" />
                      </div>
                    </div>
                    <div>
                      <span className="font-jost text-[10px] tracking-[0.2em] uppercase font-light text-white/80 block mb-1">
                        {photo.location}
                      </span>
                      <h3 className="font-cormorant text-[22px] font-semibold leading-tight">
                        {photo.title}
                      </h3>
                      <p className="font-jost text-[11px] font-light text-[#211A15] mt-0.5">
                        {photo.categoryLabel}
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>

        {/* Private Event CTA Strip */}
        <div className="mt-20 p-8 sm:p-12 rounded-2xl bg-[#1A1410] border border-[#3A3024] text-center max-w-3xl mx-auto space-y-4">
          <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#C9A56C] uppercase block">
            ATTENDED A RECENT EVENT?
          </span>
          <h2 className="font-cormorant text-[32px] sm:text-[38px] text-[#F6EAD7] font-semibold leading-tight">
            Find Your Photos Using Facial Recognition
          </h2>
          <p className="font-jost text-[14px] text-[#A99C8B] font-light max-w-md mx-auto leading-relaxed">
            Guests of {businessInfo.name} events can access their private photographs instantly using our secure 30-day AI facial matching platform.
          </p>
          <div className="pt-2">
            <Link
              href="/access-photos"
              className="inline-flex items-center gap-2 bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] px-7 py-3 rounded-full font-jost text-[13px] font-medium tracking-wide transition-all shadow-sm"
            >
              <span>Unlock Event Gallery</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Lightbox Modal */}
      <AnimatePresence>
        {activePhoto && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={activePhoto.title}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8 bg-black/90 backdrop-blur-md"
            onClick={() => setActivePhoto(null)}
          >
            {/* Close Button */}
            <button
              onClick={() => setActivePhoto(null)}
              className="absolute top-6 right-6 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white z-50 transition-colors"
              aria-label="Close lightbox"
            >
              <X className="w-6 h-6" />
            </button>

            {/* Prev Button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                const cur = filteredPhotos.findIndex((p) => p.id === activePhoto.id);
                const prev = (cur - 1 + filteredPhotos.length) % filteredPhotos.length;
                setActivePhoto(filteredPhotos[prev]);
              }}
              className="absolute left-4 sm:left-8 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white z-50 transition-colors"
              aria-label="Previous image"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            {/* Next Button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                const cur = filteredPhotos.findIndex((p) => p.id === activePhoto.id);
                const next = (cur + 1) % filteredPhotos.length;
                setActivePhoto(filteredPhotos[next]);
              }}
              className="absolute right-4 sm:right-8 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white z-50 transition-colors"
              aria-label="Next image"
            >
              <ChevronRight className="w-6 h-6" />
            </button>

            {/* Lightbox Content Container */}
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-5xl w-full h-[75vh] flex flex-col items-center justify-center"
            >
              <div className="relative w-full h-full">
                <Image
                  src={activePhoto.image}
                  alt={activePhoto.title}
                  fill
                  className="object-contain"
                  priority
                />
              </div>

              {/* Bottom Details Bar */}
              <div className="text-center pt-4 text-white">
                <h3 className="font-cormorant text-[26px] font-semibold">{activePhoto.title}</h3>
                <p className="font-jost text-[12px] text-white/70 tracking-widest uppercase">
                  {activePhoto.location} &middot; {activePhoto.categoryLabel}
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Footer />
    </main>
  );
}
