// The owner can pick any brand colour. Text on it must stay readable, so pick dark or light ink from its luminance.
export const LOGO_URL = '/brand/daawat-logo.png';

// Google Maps embed for the footer map (Google Maps → Share → Embed a map → copy the src="..." part).
// Leave '' to build the map from the address in Settings instead.
export const MAP_EMBED_URL = 'https://www.google.com/maps/embed?pb=!1m14!1m8!1m3!1d60510.21880861594!2d73.77025!3d18.579057!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3bc2b97c421f55eb%3A0xf67e541a93316be5!2sKundan%20Espacio!5e0!3m2!1sen!2sin!4v1797059873183!5m2!1sen!2sin';

// Social pages shown as icons in the website footer. Leave '' to hide an icon.
// (Call and WhatsApp icons come from the restaurant's phone number in Settings.)
export const SOCIAL = {
  instagram: '', // e.g. 'https://instagram.com/daawat.pune'
  facebook: '',  // e.g. 'https://facebook.com/daawat.pune'
};

function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** CSS variables for a brand colour: { '--brand', '--brand-ink' }. */
export function brandVars(color) {
  const c = color || '#edae45';
  // Contrast with cocoa ink (#2b1d14, L≈0.015) vs cream (#fff6e5, L≈0.93): choose the larger.
  const L = luminance(c);
  const withDark = (L + 0.05) / (0.015 + 0.05);
  const withLight = (0.93 + 0.05) / (L + 0.05);
  return { '--brand': c, '--brand-ink': withDark >= withLight ? '#2b1d14' : '#fff6e5' };
}
