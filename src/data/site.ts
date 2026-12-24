// Facts used across the site: change them here once.
export const site = {
  name: 'Truth',
  url: 'https://truth.freefinance.site',
  studio: 'FreeLabs Studio',
  operator: 'PASALA JAYANTH',
  place: 'Chennai, India',
  email: 'truth@freefinance.site',
  playUrl: 'https://play.google.com/store/apps/details?id=com.foodscanrate.app',
  appStoreUrl: 'https://apps.apple.com/app/id6833518323',
  /** The iPhone app is on the App Store. false = App Store buttons say "Coming soon" (live since 19 Dec 2026). */
  iphoneLive: true,
  offUrl: 'https://world.openfoodfacts.org',
  /** Sign in with Apple on the website (My Truth). Off until the Apple Services ID and Firebase's Apple key are set up. */
  appleWebSignIn: false,
};

/** Main menu, in order. */
export const nav = [
  { href: '/move', label: 'Move' },
  { href: '/train', label: 'Train' },
  { href: '/eat', label: 'Food' },
  { href: '/challenges', label: 'Challenges' },
  { href: '/plus', label: 'Plus' },
  { href: '/help', label: 'Help' },
];

/** Help center sections, in the order they are shown. Each help article names one of these ids. */
export const helpCategories = [
  { id: 'start', label: 'Getting started' },
  { id: 'move', label: 'Tracking and GPS' },
  { id: 'routes', label: 'Routes' },
  { id: 'train', label: 'Coach and workouts' },
  { id: 'watch', label: 'Watches' },
  { id: 'food', label: 'Food and scanning' },
  { id: 'progress', label: 'Goals, streaks and sharing' },
  { id: 'together', label: 'Friends and group walks' },
  { id: 'account', label: 'Account and sign-in' },
  { id: 'plus', label: 'Plus and billing' },
  { id: 'privacy', label: 'Privacy and data' },
] as const;
