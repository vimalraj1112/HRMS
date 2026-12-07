import { useState, type ReactNode } from 'react';
import { apiAssetUrl } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';

interface CompanyLogoProps {
  className?: string;
  alt?: string;
  fallback?: ReactNode;
  /** API path of the logo. Defaults to the signed-in user's company logo. */
  src?: string | null;
}

export function CompanyLogo({ className, alt = 'Company logo', fallback, src }: CompanyLogoProps) {
  const ownLogo = useAuthStore((state) => state.user?.company?.logoUrl ?? null);
  const url = apiAssetUrl(src === undefined ? ownLogo : src);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!url || failedUrl === url) return fallback ? <>{fallback}</> : null;

  return <img src={url} alt={alt} className={cn('object-contain', className)} onError={() => setFailedUrl(url)} />;
}
