import { useState } from 'react';
import { Car } from 'lucide-react';

interface VehicleImageProps {
  src: string;
  alt: string;
  title: string;
  accentHex: string;
  className?: string;
}

export function VehicleImage({
  src,
  alt,
  title,
  accentHex,
  className = '',
}: VehicleImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex h-full w-full flex-col items-center justify-center gap-3 bg-[#151d2a] px-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <div
          className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#2a364b] bg-[#1c2638]"
          style={{ color: accentHex }}
        >
          <Car className="h-6 w-6" aria-hidden="true" />
        </div>
        <span className="text-sm font-medium text-[#cfd8e6]">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`h-full w-full object-cover ${className}`}
    />
  );
}
