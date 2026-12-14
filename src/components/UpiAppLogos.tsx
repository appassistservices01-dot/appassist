import React from 'react';

export type UpiAppKey = 'paytm' | 'phonepe' | 'gpay' | 'bhim' | 'any_upi';

export const UPI_APP_META: Record<
  UpiAppKey,
  {
    id: UpiAppKey;
    label: string;
    schemePrefix: string;
  }
> = {
  paytm: { id: 'paytm', label: 'Paytm', schemePrefix: 'paytmmp://pay' },
  phonepe: { id: 'phonepe', label: 'PhonePe', schemePrefix: 'phonepe://pay' },
  gpay: { id: 'gpay', label: 'Google Pay', schemePrefix: 'tez://upi/pay' },
  bhim: { id: 'bhim', label: 'BHIM UPI', schemePrefix: 'upi://pay' },
  any_upi: { id: 'any_upi', label: 'Any UPI App', schemePrefix: 'upi://pay' },
};

export const UpiAppLogo: React.FC<{ app: UpiAppKey; className?: string }> = ({ app, className = 'w-7 h-7' }) => {
  if (app === 'paytm') {
    return (
      <svg viewBox="0 0 64 24" className={className} aria-hidden="true">
        <rect x="0" y="0" width="64" height="24" rx="5" fill="#ffffff" />
        <text x="5" y="16.5" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="13.5" fill="#002970">
          Pay
        </text>
        <text x="31" y="16.5" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="13.5" fill="#00baf2">
          tm
        </text>
      </svg>
    );
  }

  if (app === 'phonepe') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <circle cx="18" cy="18" r="17" fill="#5f259f" />
        <path
          d="M22.5 11.5h-5.8c-.6 0-1 .4-1 1v2.2h-2.1v2.6h2.1v8.2h3.1v-8.2h2.7c2.1 0 3.5-1.1 3.5-2.9 0-1.7-1.1-2.9-2.5-2.9zm-.5 3.6h-3.2v-1.7h3.2c.6 0 1 .4 1 .9 0 .5-.4.8-1 .8z"
          fill="#ffffff"
        />
      </svg>
    );
  }

  if (app === 'gpay') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <rect x="1" y="1" width="34" height="34" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.5" />
        <path
          d="M25.6 18.2c0-.6-.1-1.1-.2-1.6H18v3.1h4.3c-.2 1-.8 1.9-1.7 2.4v2h2.7c1.6-1.5 2.3-3.6 2.3-5.9z"
          fill="#4285F4"
        />
        <path
          d="M18 26c2.1 0 3.9-.7 5.2-1.9l-2.7-2c-.7.5-1.6.8-2.5.8-1.9 0-3.6-1.3-4.2-3.1h-2.8v2.1C12.3 24.4 15 26 18 26z"
          fill="#34A853"
        />
        <path
          d="M13.8 19.8c-.2-.5-.3-1.1-.3-1.8s.1-1.3.3-1.8v-2.1H11C10.4 15.3 10 16.6 10 18s.4 2.7 1 3.9l2.8-2.1z"
          fill="#FBBC05"
        />
        <path
          d="M18 13.1c1.1 0 2.1.4 2.9 1.1l2.2-2.2C21.8 10.7 20 10 18 10c-3 0-5.7 1.6-7 4.1l2.8 2.1c.6-1.8 2.3-3.1 4.2-3.1z"
          fill="#EA4335"
        />
      </svg>
    );
  }

  if (app === 'bhim') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <rect x="1" y="1" width="34" height="34" rx="10" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="1.5" />
        <polygon points="15,8 25,18 15,28 17.5,18" fill="#f97316" />
        <polygon points="11,10 19.5,18 11,26 13.2,18" fill="#16a34a" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <rect x="1" y="1" width="34" height="34" rx="10" fill="#eff6ff" stroke="#bfdbfe" strokeWidth="1.5" />
      <polygon points="16,9 26,18 16,27 18.2,18" fill="#2563eb" />
      <polygon points="11,11 19.5,18 11,25 13,18" fill="#0d9488" />
    </svg>
  );
};
