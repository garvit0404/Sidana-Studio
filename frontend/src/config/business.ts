export const businessInfo = {
  name: "Sidana Studio",
  established: 1970,
  establishedLabel: "Est. 1970",
  establishedDetail: "Around 1970",
  experienceLabel: "Over 50 Years",

  address: {
    street: "Gandhi Chowk, Main Bazar",
    city: "Ellenabad",
    district: "Sirsa",
    state: "Haryana",
    postalCode: "125102",
    country: "India",
    short: "Gandhi Chowk, Main Bazar, Ellenabad, Haryana",
    full: "Gandhi Chowk, Main Bazar, Ellenabad, Sirsa, Haryana 125102, India",
  },

  contact: {
    primary: {
      display: "+91 98131 84660",
      href: "tel:+919813184660",
    },
    secondary: {
      display: "+91 94162 53665",
      href: "tel:+919416253665",
    },
  },

  businessHours: {
    days: "Monday – Sunday",
    opening: "9:30 AM",
    closing: "8:00 PM",
    display: "Daily, 9:30 AM – 8:00 PM",
  },

  social: {
    instagram: "https://www.instagram.com/sidanastudio/",
    youtube: "https://www.youtube.com/channel/UCEdzGLOTQ6Z3NysMqUNIxDw",
    justdial:
      "https://www.justdial.com/Sirsa-Haryana/Sidana-Studio-Gandhi-Chowk-Main-Bazar-Ellenabad/9999P1698-1698-110104205559-G8R7_BZDET",
  },

  about: {
    short:
      "Over five decades of photography and videography in Ellenabad, Haryana — capturing timeless weddings, cinematic films and portraits.",
    paragraphs: [
      "With a legacy spanning over five decades, Sidana Studio is a photography and videography studio based in Ellenabad, Haryana. From timeless wedding photography to cinematic films and professional portraits, we specialize in capturing meaningful moments and transforming them into memories that last a lifetime.",
      "Combining decades of experience with modern photography techniques and technology, we are committed to preserving your most cherished moments with creativity, care and attention to detail.",
    ],
  },

  services: [
    "Wedding Photography",
    "Wedding Videography",
    "Pre-Wedding Photography",
    "Post-Wedding Photography",
    "Cinematic Wedding Films",
    "Maternity Photography",
    "Portrait Photography",
    "Commercial Photography",
    "Professional Printing Services",
  ],

  seo: {
    title: "Sidana Studio | Wedding Photography & Cinematic Films in Ellenabad",
    description:
      "Sidana Studio, Ellenabad — over 50 years of experience in wedding photography, cinematic films, portraits and professional photography services.",
  },
} as const;

export function getMapsUrl(): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${businessInfo.name}, ${businessInfo.address.full}`
  )}`;
}
