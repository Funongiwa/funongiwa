import { setRequestLocale } from 'next-intl/server';
import { DiscoverView } from '../../features/discover/DiscoverView.js';

export default async function DiscoverPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <DiscoverView locale={locale} />;
}
