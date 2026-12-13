// Guest reviews shown on the website, above the footer.
//
// ⚠️ SAMPLE CONTENT: these are written for the demo, not said by real guests.
// Before a real restaurant goes live, replace them with real reviews (with the guest's
// permission, e.g. copied from Google reviews), put real photos in public/images/,
// and set REVIEWS_ARE_SAMPLES to false.
// Safety net: while this is true, the section only shows in demo mode (DEMO_MODE=true on the server).
export const REVIEWS_ARE_SAMPLES = true;

const PLACEHOLDER = '/images/avatar-placeholder.svg';

export const REVIEWS = [
  {
    id: 1,
    text: "We came for my father's birthday and ordered everything from the QR on our table. No waving for the waiter, no waiting for the bill. The Special Non-Veg Thali with tambda and pandhra rassa tasted just like home in Kolhapur.",
    name: 'Sneha Kulkarni',
    role: 'Family dinner',
    image: PLACEHOLDER,
  },
  {
    id: 2,
    text: 'The Chicken Dum Biryani is the real thing: long grains, soft chicken and a proper salan on the side.',
    name: 'Rohan Deshpande',
    role: 'Regular guest',
    image: PLACEHOLDER,
  },
  {
    id: 3,
    text: 'Simple, clean and quick. I have the Maharashtrian Veg Thali almost every Saturday and it never disappoints.',
    name: 'Meera Joshi',
    role: 'Weekend lunch',
    image: PLACEHOLDER,
  },
  {
    id: 4,
    text: "Took my team out for lunch. Everyone ordered from their own phone, the kitchen got it straight away and the food came out hot. If it's the weekend, don't skip the Ukadiche Modak.",
    name: 'Aditya Bhosale',
    role: 'Team lunch',
    image: PLACEHOLDER,
  },
];
