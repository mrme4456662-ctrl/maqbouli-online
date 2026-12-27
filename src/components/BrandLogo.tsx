import { useState } from 'react';
import { Shield } from 'lucide-react';
import { BRAND_LOGO_URL } from '../data/catalog';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const [failed, setFailed] = useState(false);
  const dim = size === 'sm' ? 'w-10 h-10 rounded-xl' : size === 'lg' ? 'w-20 h-20 rounded-[22px]' : 'w-14 h-14 rounded-2xl';

  if (failed) {
    return (
      <div
        className={`${dim} bg-[#0b1b30] border border-[#ffd97d]/45 flex items-center justify-center text-[#ffd97d] shrink-0 ${className}`}
      >
        <Shield className={size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-10 h-10' : 'w-7 h-7'} />
      </div>
    );
  }

  return (
    <img
      src={BRAND_LOGO_URL}
      alt="شعار المقبولي أونلاين"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dim} object-cover border border-[#ffd97d]/35 shrink-0 ${className}`}
    />
  );
}
