import { setRequestLocale } from 'next-intl/server';
import { DocsView } from '../../../features/docs/DocsView.js';

export default async function DocsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <DocsView locale={locale} />;
}
