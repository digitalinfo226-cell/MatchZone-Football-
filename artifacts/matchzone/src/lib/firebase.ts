import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyByUx11mUrSI7LSWpg6jsLpdSzYK4mbPfI',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'matchzone-56fe7.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'matchzone-56fe7',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'matchzone-56fe7.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '729286685327',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:729286685327:web:245c72436e5ebfad9a76fa',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-Q67RZVMY2Q',
};

export const firebaseApp: FirebaseApp | null =
  typeof window !== 'undefined'
    ? (getApps().length > 0 ? getApp() : initializeApp(firebaseConfig))
    : null;

export let firebaseAnalytics: Analytics | null = null;

if (firebaseApp && typeof window !== 'undefined') {
  isSupported()
    .then((supported) => {
      if (supported && firebaseApp) {
        firebaseAnalytics = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {
      // Ignore analytics errors when blocked by browser privacy extensions
    });
}
