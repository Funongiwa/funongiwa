import { setRequestLocale } from 'next-intl/server';
import { TokenDetailView } from '../../../../features/token/TokenDetailView.js';

export default async function TokenPage({
  params,
}: {
  params: Promise<{ locale: string; address: string }>;
}) {
  const { locale, address } = await params;
  setRequestLocale(locale);
  return <TokenDetailView address={address} locale={locale} />;
}
