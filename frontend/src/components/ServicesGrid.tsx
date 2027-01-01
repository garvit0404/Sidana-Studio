import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

const services = [
  {
    id: 'wedding-photography',
    title: 'Wedding Photography',
    subtitle: 'Every wedding is a masterpiece.',
    image: '/images/service-wedding.webp',
    href: '/services#wedding',
  },
  {
    id: 'pre-wedding-photography',
    title: 'Pre-Wedding Photography',
    subtitle: 'Meaningful stories before the big day.',
    image: '/images/service-prewedding.webp',
    href: '/services#pre-wedding',
  },
  {
    id: 'cinematic-films',
    title: 'Cinematic Wedding Films',
    subtitle: 'Where emotion meets art.',
    image: '/images/service-films.webp',
    href: '/services#films',
  },
  {
    id: 'commercial-photography',
    title: 'Commercial Photography',
    subtitle: 'Clarity and craft in every frame.',
    image: '/images/service-corporate.webp',
    href: '/services#commercial',
  },
  {
    id: 'portrait-photography',
    title: 'Portrait Photography',
    subtitle: 'You, beautifully captured.',
    image: '/images/service-portraits.webp',
    href: '/services#portraits',
  },
];

export default function ServicesGrid() {
  return (
    <section className="w-full bg-[#FAF7F2] py-20 lg:py-28 px-6 lg:px-16 overflow-hidden">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          
          {/* Left Heading Column (Span 3 on desktop) */}
          <div className="lg:col-span-3 pr-0 lg:pr-4">
            <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#766B60] uppercase block mb-3">
              WHAT WE DO
            </span>
            <h2 className="font-cormorant text-[40px] sm:text-[46px] leading-[1.08] text-[#29241F] font-semibold tracking-tight">
              Timeless Stories,<br />
              Beautifully Told.
            </h2>
          </div>

          {/* Right Cards Grid: 5 Column Layout (Span 9) */}
          <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
            {services.map((service) => (
              <div
                key={service.id}
                className="group relative h-[360px] sm:h-[390px] w-full overflow-hidden rounded-sm bg-[#29241F] cursor-pointer shadow-sm hover:shadow-xl transition-all duration-500"
              >
                <Link href={service.href} className="block w-full h-full relative">
                  {/* Photo */}
                  <Image
                    src={service.image}
                    alt={service.title}
                    fill
                    loading="lazy"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 33vw, 20vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                  
                  {/* Dark Gradient Overlay for Readability */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

                  {/* Card Content at Bottom */}
                  <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-5 flex flex-col justify-end">
                    <h3 className="font-cormorant font-semibold text-[20px] sm:text-[21px] text-white leading-snug">
                      {service.title}
                    </h3>
                    <p className="font-jost text-[11px] font-light text-white/80 mt-1 leading-snug line-clamp-2">
                      {service.subtitle}
                    </p>
                    
                    <div className="mt-3 flex items-center gap-1.5 text-white/90 group-hover:text-[#FAF7F2] transition-colors">
                      <span className="font-jost text-[11px] font-medium tracking-wide uppercase">
                        View Work
                      </span>
                      <ArrowRight className="w-3 h-3 transition-transform duration-300 group-hover:translate-x-1" />
                    </div>
                  </div>
                </Link>
              </div>
            ))}
          </div>

        </div>
      </div>
    </section>
  );
}
