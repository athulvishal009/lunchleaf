'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type Locale = 'en' | 'ml';

const translations = {
  en: {
    // Common
    brand: 'Lunch Leaf',
    loading: 'Loading...',
    checkingAccount: 'Checking account...',
    notSignedIn: 'Not signed in',
    signIn: 'Sign In',
    signOut: 'Sign Out',
    backHome: 'Back to Lunch Leaf',
    hi: 'Hi,',
    refresh: 'Refresh',
    save: 'Save',
    cancel: 'Cancel',
    edit: 'Edit',
    close: 'Close',
    send: 'Send',
    active: 'Active',
    inactive: 'Inactive',
    // Roles & nav
    guest: 'Guest',
    host: 'Host',
    admin: 'Admin',
    guestDashboard: 'Guest Dashboard',
    hostDashboard: 'Host Dashboard',
    adminPortal: 'Admin Portal',
    // Auth
    signInTitle: 'Sign In',
    registerTitle: 'Register',
    forgotPassword: 'Forgot password?',
    verifyEmailTitle: 'Verify Your Email',
    resendVerification: 'Resend Verification Email',
    backToSignIn: 'Back to Sign In',
    sendResetLink: 'Send Reset Link',
    resetPasswordTitle: 'Set New Password',
    updatePassword: 'Update Password',
    // Chat
    chatWithHost: 'Chat with Host',
    chatWithGuest: 'Chat with Guest',
    chatSubtitle: 'Messages are private to this booking.',
    typeMessage: 'Type a message...',
    noMessagesYet: 'No messages yet. Say hello to coordinate your meal!',
    liveRealtime: 'Live',
    pollingMode: 'Auto-sync',
    newMessage: 'New',
    // Guest portal
    guestPortalTitle: 'Guest Dashboard',
    guestPortalDesc: 'Browse homemade Kerala pothichoru & home-dining specials from verified hosts.',
    browseMeals: 'Available Menus',
    myBookings: 'My Bookings',
    bookNow: 'Reserve & Pay Advance',
    quantity: 'Quantity',
    date: 'Date',
    timeSlot: 'Time Slot',
    specialNotes: 'Dietary notes / allergies (optional)',
    paymentMethod: 'Advance Payment Method',
    upi: 'UPI',
    card: 'Card',
    netbanking: 'Net Banking',
    subtotal: 'Subtotal',
    gstLabel: 'Kerala GST (5%: CGST 2.5% + SGST 2.5%)',
    totalAmount: 'Total Amount',
    advanceDue: 'Advance (30% mock test checkout)',
    confirmAndPay: 'Confirm Booking (Test Payment)',
    privacyLocked: 'Exact address & Google Maps link will unlock once your host confirms this booking.',
    openInMaps: 'Open in Google Maps',
    hostAddress: 'Host Address',
    noListings: 'No active admin-approved menus available right now. Please check back soon!',
    noBookings: 'You have no bookings yet. Reserve your first Kerala meal above.',
    // Host portal
    hostPortalTitle: 'Host Dashboard',
    hostPortalDesc: 'Manage your homemade listings, incoming bookings, earnings, and guest chats.',
    totalOrders: 'Total Orders',
    completedRevenue: 'Completed Revenue',
    payoutEstimate: 'Est. Payout (90%)',
    myListings: 'Menu & Listings',
    incomingBookings: 'Incoming Bookings',
    createListing: 'Add New Listing',
    editListing: 'Edit Listing',
    listingTitle: 'Dish / Listing Title',
    description: 'Description',
    priceInr: 'Price (INR ₹)',
    availableSlots: 'Available Slots',
    streetAddress: 'Exact Street Address (revealed after confirmation)',
    mapsUrl: 'Google Maps URL',
    acceptBooking: 'Accept',
    rejectBooking: 'Reject',
    markCompleted: 'Mark Completed',
    // Admin portal
    adminPortalTitle: 'Admin Portal',
    adminPortalDesc: 'Platform oversight, host verification, listings management, and Kerala GST ledger.',
    totalGuests: 'Total Guests',
    totalHosts: 'Total Hosts',
    activeListings: 'Active Listings',
    totalBookings: 'Total Bookings',
    totalRevenue: 'Total Revenue',
    hostVerification: 'Host Approval & ID Verification',
    listingsOversight: 'Listings Management',
    gstLedger: 'Bookings & Kerala GST Ledger',
    downloadCsv: 'Download CSV',
    approveHost: 'Approve & Verify',
    suspendHost: 'Suspend',
    toggleIdVerified: 'Toggle ID',
  },
  ml: {
    // Common
    brand: 'ലഞ്ച് ലീഫ്',
    loading: 'ലോഡ് ചെയ്യുന്നു...',
    checkingAccount: 'അക്കൗണ്ട് പരിശോധിക്കുന്നു...',
    notSignedIn: 'ലോഗിൻ ചെയ്തിട്ടില്ല',
    signIn: 'സൈൻ ഇൻ',
    signOut: 'സൈൻ ഔട്ട്',
    backHome: 'ഹോം പേജിലേക്ക്',
    hi: 'ഹായ്,',
    refresh: 'പുതുക്കുക',
    save: 'സേവ്',
    cancel: 'റദ്ദാക്കുക',
    edit: 'തിരുത്തുക',
    close: 'അടയ്ക്കുക',
    send: 'അയയ്ക്കുക',
    active: 'സജീവം',
    inactive: 'നിർജ്ജീവം',
    // Roles & nav
    guest: 'ഗസ്റ്റ്',
    host: 'ഹോസ്റ്റ്',
    admin: 'അഡ്മിൻ',
    guestDashboard: 'ഗസ്റ്റ് ഡാഷ്‌ബോർഡ്',
    hostDashboard: 'ഹോസ്റ്റ് ഡാഷ്‌ബോർഡ്',
    adminPortal: 'അഡ്മിൻ പോർട്ടൽ',
    // Auth
    signInTitle: 'സൈൻ ഇൻ',
    registerTitle: 'രജിസ്റ്റർ',
    forgotPassword: 'പാസ്‌വേഡ് മറന്നോ?',
    verifyEmailTitle: 'ഇമെയിൽ പരിശോധിക്കുക',
    resendVerification: 'ലിങ്ക് വീണ്ടും അയയ്ക്കുക',
    backToSignIn: 'സൈൻ ഇന്നിലേക്ക് തിരികെ',
    sendResetLink: 'റീസെറ്റ് ലിങ്ക് അയയ്ക്കുക',
    resetPasswordTitle: 'പുതിയ പാസ്‌വേഡ് സെറ്റ് ചെയ്യുക',
    updatePassword: 'പാസ്‌വേഡ് അപ്ഡേറ്റ് ചെയ്യുക',
    // Chat
    chatWithHost: 'ഹോസ്റ്റുമായി ചാറ്റ്',
    chatWithGuest: 'ഗസ്റ്റുമായി ചാറ്റ്',
    chatSubtitle: 'ഈ ബുക്കിംഗിന് മാത്രമായുള്ള സ്വകാര്യ സന്ദേശങ്ങൾ.',
    typeMessage: 'സന്ദേശം ടൈപ്പ് ചെയ്യുക...',
    noMessagesYet: 'ഇതുവരെ സന്ദേശങ്ങളില്ല. സംസാരം ആരംഭിക്കാം!',
    liveRealtime: 'ലൈവ്',
    pollingMode: 'ഓട്ടോ-സിങ്ക്',
    newMessage: 'പുതിയത്',
    // Guest portal
    guestPortalTitle: 'ഗസ്റ്റ് ഡാഷ്‌ബോർഡ്',
    guestPortalDesc: 'പരിശോധിച്ച ഹോസ്റ്റുകളുടെ വീട്ടിലുണ്ടാക്കിയ കേരള പൊതിച്ചോറും സ്പെഷ്യൽ വിഭവങ്ങളും.',
    browseMeals: 'ലഭ്യമായ മെനുകൾ',
    myBookings: 'എന്റെ ബുക്കിംഗുകൾ',
    bookNow: 'ബുക്ക് ചെയ്ത് അഡ്വാൻസ് അടയ്ക്കുക',
    quantity: 'എണ്ണം',
    date: 'തീയതി',
    timeSlot: 'സമയം',
    specialNotes: 'ഭക്ഷണ നിർദ്ദേശങ്ങൾ / അലർജികൾ (നിർബന്ധമില്ല)',
    paymentMethod: 'പേയ്‌മെന്റ് രീതി',
    upi: 'UPI',
    card: 'കാർഡ്',
    netbanking: 'നെറ്റ് ബാങ്കിംഗ്',
    subtotal: 'തുക',
    gstLabel: 'കേരള GST (5%: CGST 2.5% + SGST 2.5%)',
    totalAmount: 'ആകെ തുക',
    advanceDue: 'അഡ്വാൻസ് (30% ടെസ്റ്റ് പേയ്‌മെന്റ്)',
    confirmAndPay: 'ബുക്കിംഗ് ഉറപ്പിക്കുക (ടെസ്റ്റ് പേയ്‌മെന്റ്)',
    privacyLocked: 'ഹോസ്റ്റ് ബുക്കിംഗ് സ്ഥിരീകരിച്ചാൽ മാത്രമേ കൃത്യമായ വിലാസവും Google Maps ലിങ്കും കാണാനാകൂ.',
    openInMaps: 'Google Maps-ൽ കാണുക',
    hostAddress: 'ഹോസ്റ്റ് വിലാസം',
    noListings: 'നിലവിൽ സജീവമായ മെനുകൾ ലഭ്യമല്ല. ദയവായി പിന്നീട് നോക്കുക.',
    noBookings: 'ഇതുവരെ ബുക്കിംഗുകൾ ഒന്നുമില്ല. നിങ്ങളുടെ ആദ്യ കേരള വിഭവം ബുക്ക് ചെയ്യൂ!',
    // Host portal
    hostPortalTitle: 'ഹോസ്റ്റ് ഡാഷ്‌ബോർഡ്',
    hostPortalDesc: 'നിങ്ങളുടെ മെനു, ബുക്കിംഗുകൾ, വരുമാനം, ഗസ്റ്റ് ചാറ്റ് എന്നിവ ഇവിടെ കൈകാര്യം ചെയ്യുക.',
    totalOrders: 'ആകെ ഓർഡറുകൾ',
    completedRevenue: 'പൂർത്തിയായ വരുമാനം',
    payoutEstimate: 'ഏകദേശ പേഔട്ട് (90%)',
    myListings: 'മെനുവും ലിസ്റ്റിംഗുകളും',
    incomingBookings: 'വരുന്ന ബുക്കിംഗുകൾ',
    createListing: 'പുതിയ വിഭവം ചേർക്കുക',
    editListing: 'വിഭവം തിരുത്തുക',
    listingTitle: 'വിഭവത്തിന്റെ പേര്',
    description: 'വിവരണം',
    priceInr: 'വില (₹)',
    availableSlots: 'ലഭ്യമായ സ്ലോട്ടുകൾ',
    streetAddress: 'കൃത്യമായ വിലാസം (സ്ഥിരീകരണത്തിന് ശേഷം കാണിക്കും)',
    mapsUrl: 'Google Maps ലിങ്ക്',
    acceptBooking: 'അംഗീകരിക്കുക',
    rejectBooking: 'നിരസിക്കുക',
    markCompleted: 'പൂർത്തിയായി',
    // Admin portal
    adminPortalTitle: 'അഡ്മിൻ പോർട്ടൽ',
    adminPortalDesc: 'പ്ലാറ്റ്‌ഫോം നിയന്ത്രണം, ഹോസ്റ്റ് പരിശോധന, ലിസ്റ്റിംഗുകൾ, കേരള GST ലെഡ്ജർ.',
    totalGuests: 'ആകെ ഗസ്റ്റുകൾ',
    totalHosts: 'ആകെ ഹോസ്റ്റുകൾ',
    activeListings: 'സജീവ ലിസ്റ്റിംഗുകൾ',
    totalBookings: 'ആകെ ബുക്കിംഗുകൾ',
    totalRevenue: 'ആകെ വരുമാനം',
    hostVerification: 'ഹോസ്റ്റ് അംഗീകാരവും ID പരിശോധനയും',
    listingsOversight: 'ലിസ്റ്റിംഗ് നിയന്ത്രണം',
    gstLedger: 'ബുക്കിംഗുകളും കേരള GST ലെഡ്ജറും',
    downloadCsv: 'CSV ഡൗൺലോഡ്',
    approveHost: 'അംഗീകരിക്കുക',
    suspendHost: 'സസ്പെൻഡ്',
    toggleIdVerified: 'ID മാറ്റുക',
  },
} as const;

export type TranslationKey = keyof typeof translations.en;

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => {},
  toggleLocale: () => {},
  t: (key) => translations.en[key],
});

const STORAGE_KEY = 'll_locale';

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('en');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'ml' || saved === 'en') {
        setLocaleState(saved);
      }
    } catch {}
  }, []);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
  };

  const toggleLocale = () => setLocale(locale === 'en' ? 'ml' : 'en');

  const t = (key: TranslationKey): string =>
    translations[locale][key] ?? translations.en[key] ?? key;

  return (
    <I18nContext.Provider value={{ locale, setLocale, toggleLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
