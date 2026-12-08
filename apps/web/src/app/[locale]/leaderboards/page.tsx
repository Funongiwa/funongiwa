import { setRequestLocale } from 'next-intl/server';
import { LeaderboardsView } from '../../../features/leaderboards/LeaderboardsView.js';

export default async function LeaderboardsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LeaderboardsView locale={locale} />;
}
