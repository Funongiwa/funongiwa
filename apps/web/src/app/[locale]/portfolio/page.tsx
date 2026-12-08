import { setRequestLocale } from 'next-intl/server';
import { PortfolioView } from '../../../features/portfolio/PortfolioView.js';

export default async function PortfolioPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <PortfolioView locale={locale} />;
}
