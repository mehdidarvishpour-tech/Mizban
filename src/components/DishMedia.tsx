import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

interface DishMediaProps {
  src?: string;
  alt: string;
  className?: string;
}

export function DishMedia({ src, alt, className = 'aspect-[4/3] w-full' }: DishMediaProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-teal-50/60 text-slate-500 select-none px-4 text-center`}
      >
        <UtensilsCrossed className="w-6 h-6 text-teal-700/70 mb-2" strokeWidth={1.6} />
        <span className="text-xs font-semibold text-slate-600 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover`}
    />
  );
}
