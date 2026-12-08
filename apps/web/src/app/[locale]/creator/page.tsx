import { setRequestLocale } from 'next-intl/server';
import { CreatorView } from '../../../features/creator/CreatorView.js';

export default async function CreatorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CreatorView locale={locale} />;
}
