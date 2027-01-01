import Image from 'next/image';
import { businessInfo } from '@/config/business';

const testimonials = [
  {
    quote: `${businessInfo.name} didn't just capture our wedding, they captured every emotion, every tear, every laugh. Absolutely timeless!`,
    name: "Priya & Arjun",
    location: "New Delhi",
    avatar: "/images/avatar-1.webp",
  },
  {
    quote: "The cinematic film was beyond our dreams. They turned our love story into a movie we'll cherish forever.",
    name: "Megha & Rohan",
    location: "Mumbai",
    avatar: "/images/avatar-2.webp",
  },
  {
    quote: "As a photographer, I admire their consistency, creativity, and the way they evolve with technology.",
    name: "Kunal Malhotra",
    location: "Wedding Photographer",
    avatar: "/images/avatar-3.webp",
  },
];

export default function Testimonials() {
  return (
    <section className="w-full bg-[#FAF7F2] py-20 lg:py-28 px-6 lg:px-16 border-t border-[#D9CEC2]/80 overflow-hidden">
      <div className="max-w-7xl mx-auto">
        
        {/* Section Header */}
        <div className="text-center mb-16">
          <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#766B60] uppercase block mb-2">
            KIND WORDS
          </span>
          <h2 className="font-cormorant text-[40px] sm:text-[46px] text-[#29241F] font-semibold tracking-tight">
            What Our Clients Say
          </h2>
        </div>

        {/* 3 Column Testimonials Grid (Visible by Default) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-14 items-start">
          {testimonials.map((item) => (
            <div
              key={item.name}
              className="flex flex-col h-full"
            >
              {/* Oversized Terracotta Quotation Mark */}
              <span className="font-cormorant text-[64px] sm:text-[72px] leading-none text-[#B95F2C] select-none mb-1">
                “
              </span>

              {/* Italic Serif Quote Text */}
              <p className="font-cormorant italic text-[16px] sm:text-[17px] leading-relaxed text-[#29241F] flex-grow pr-2">
                {item.quote}
              </p>

              {/* Client Profile */}
              <div className="flex items-center gap-3.5 mt-8 pt-4 border-t border-[#D9CEC2]/50">
                <div className="relative w-10 h-10 rounded-full overflow-hidden border border-[#D9CEC2] flex-shrink-0 bg-[#F2E9DF]">
                  <Image
                    src={item.avatar}
                    alt={item.name}
                    fill
                    loading="lazy"
                    sizes="40px"
                    className="object-cover"
                  />
                </div>
                <div>
                  <h4 className="font-jost font-semibold text-[13px] text-[#29241F] leading-tight">
                    {item.name}
                  </h4>
                  <p className="font-jost text-[11px] text-[#766B60] font-light leading-tight mt-0.5">
                    {item.location}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* 3 Pagination Dots */}
        <div className="flex items-center justify-center gap-2 mt-14">
          <span className="w-1.5 h-1.5 rounded-full bg-[#B95F2C]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#D9CEC2]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#D9CEC2]" />
        </div>

      </div>
    </section>
  );
}
