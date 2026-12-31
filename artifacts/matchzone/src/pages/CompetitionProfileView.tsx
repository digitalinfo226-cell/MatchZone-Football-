import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import {
  ArrowRight,
  Award,
  BarChart3,
  Calendar,
  ExternalLink,
  Flame,
  Newspaper,
  Shield,
  Star,
  Target,
  TrendingUp,
  Trophy,
  User,
} from 'lucide-react';
import {
  loadCompetitionProfile,
  parseFavoriteKey,
  saveFavoriteEntityMeta,
  type CompetitionLeaderItem,
  type CompetitionMatchItem,
  type CompetitionProfileData,
} from '@/lib/api';
import { useFavorites } from '@/lib/app-state';
import { formatCompetitionInfo, resolveTeamLogo } from '@/lib/competitions-map';
import { buildTeamProfileUrl } from '@/pages/TeamProfilePage';

type CompTab = 'info' | 'news' | 'matches' | 'standings' | 'best';
type MatchFilter = 'all' | 'live' | 'upcoming' | 'finished';

const COMP_TAB_LABELS: Record<CompTab, string> = {
  info: 'معلومات',
  news: 'الأخبار',
  matches: 'المباريات',
  standings: 'ترتيب',
  best: 'أفضل اللاعبين',
};

export interface CompetitionProfileViewProps {
  competitionId: string;
  competitionName?: string;
  competitionCountry?: string;
  competitionLogo?: string;
  onBack?: () => void;
}

export default function CompetitionProfileView({
  competitionId,
  competitionName,
  competitionCountry,
  competitionLogo,
  onBack,
}: CompetitionProfileViewProps) {
  const [, setLocation] = useLocation();
  const { favorites, toggleFavorite } = useFavorites();

  const [profile, setProfile] = useState<CompetitionProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<CompTab>('info');
  const [matchFilter, setMatchFilter] = useState<MatchFilter>('all');
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');
  const [playersSubTab, setPlayersSubTab] = useState<'scorers' | 'assists'>('scorers');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setActiveTab('info');
    setMatchFilter('all');
    setSelectedGroup('ALL');
    loadCompetitionProfile({
      id: competitionId,
      name: competitionName,
      country: competitionCountry,
      logo: competitionLogo,
    })
      .then((data) => {
        if (active) setProfile(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [competitionId, competitionName, competitionCountry, competitionLogo]);

  const compInfo = useMemo(
    () =>
      formatCompetitionInfo({
        id: competitionId,
        name: profile?.competition.arabicName || competitionName || '',
        country: profile?.competition.country || competitionCountry || '',
        logo: profile?.competition.logo || competitionLogo,
      }),
    [competitionId, competitionName, competitionCountry, competitionLogo, profile]
  );

  const standingsGroups = useMemo(() => {
    const groups = Array.from(
      new Set((profile?.standings || []).map((s) => s.groupName).filter((g): g is string => Boolean(g)))
    );
    return groups;
  }, [profile]);

  const visibleStandings = useMemo(() => {
    const list = profile?.standings || [];
    if (selectedGroup === 'ALL' || standingsGroups.length <= 1) return list;
    return list.filter((s) => s.groupName === selectedGroup);
  }, [profile, selectedGroup, standingsGroups]);

  const filteredMatches = useMemo(() => {
    if (!profile) return [];
    if (matchFilter === 'live') return profile.liveMatches;
    if (matchFilter === 'upcoming') return profile.upcomingMatches;
    if (matchFilter === 'finished') return profile.recentMatches;
    return [...profile.liveMatches, ...profile.upcomingMatches.slice(0, 12), ...profile.recentMatches.slice(0, 15)];
  }, [profile, matchFilter]);

  const compFavKey = `comp:${parseFavoriteKey(`comp:${competitionId}`).entityId}`;
  const isFav = favorites.includes(compFavKey);

  const handleBack = () => {
    if (onBack) onBack();
    else setLocation('/competitions');
  };

  if (loading) {
    return (
      <div className="page-frame mz-team-page" dir="rtl">
        <div className="skeleton" style={{ width: '100%', height: 52, borderRadius: 14, marginBottom: 14 }} />
        <div className="skeleton" style={{ width: '100%', height: 220, borderRadius: 22, marginBottom: 20 }} />
        <div className="skeleton" style={{ width: '100%', height: 320, borderRadius: 18 }} />
      </div>
    );
  }

  const stats = profile?.statistics;
  const clubs = profile?.clubs || [];
  const topScorers = profile?.topScorers || [];
  const topAssists = profile?.topAssists || [];
  const news = profile?.news || [];
  const allMatchesCount =
    (profile?.liveMatches.length || 0) +
    (profile?.upcomingMatches.length || 0) +
    (profile?.recentMatches.length || 0);

  const tabs: Array<{ id: CompTab; label: string; count?: number }> = [
    { id: 'info', label: 'معلومات' },
    { id: 'news', label: 'الأخبار', count: news.length || undefined },
    { id: 'matches', label: 'المباريات', count: allMatchesCount || undefined },
    { id: 'standings', label: 'ترتيب', count: profile?.standings.length || undefined },
    {
      id: 'best',
      label: 'أفضل اللاعبين',
      count: topScorers.length || topAssists.length || undefined,
    },
  ];

  const renderMatchRow = (m: CompetitionMatchItem) => (
    <div
      key={m.id}
      onClick={() => setLocation(`/match/${encodeURIComponent(m.id)}`)}
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
        alignItems: 'center',
        gap: 10,
        padding: '12px 14px',
        borderRadius: 14,
        background: 'hsl(var(--muted) / 0.35)',
        border: '1px solid hsl(var(--border))',
        cursor: 'pointer',
      }}
      data-testid={`comp-match-${m.id}`}
    >
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}
        onClick={(e) => {
          e.stopPropagation();
          setLocation(buildTeamProfileUrl({ name: m.homeName, id: m.homeId, league: competitionId, logo: m.homeLogo }));
        }}
      >
        <img
          src={resolveTeamLogo(m.homeName, m.homeLogo, m.homeId)}
          alt={m.homeName}
          style={{ width: 26, height: 26, objectFit: 'contain', flexShrink: 0 }}
        />
        <span style={{ fontWeight: 700, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {m.homeName}
        </span>
      </div>

      <div style={{ textAlign: 'center', minWidth: 74 }}>
        {m.status === 'upcoming' ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span style={{ fontWeight: 900, fontSize: 14, color: '#10b981' }} dir="ltr">
              {m.timeMorocco}
            </span>
            <span style={{ fontSize: 10.5, color: 'hsl(var(--muted-foreground))' }}>{m.date}</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            <span
              dir="ltr"
              style={{
                padding: '3px 10px',
                borderRadius: 8,
                fontWeight: 900,
                fontSize: 14,
                background: m.status === 'live' ? 'rgba(239, 68, 68, 0.16)' : 'hsl(var(--card))',
                color: m.status === 'live' ? '#ef4444' : 'hsl(var(--foreground))',
                border: '1px solid hsl(var(--border))',
              }}
            >
              {m.homeScore} - {m.awayScore}
            </span>
            <span style={{ fontSize: 10.5, color: m.status === 'live' ? '#ef4444' : 'hsl(var(--muted-foreground))', fontWeight: 700 }}>
              {m.minute || m.date}
            </span>
          </div>
        )}
      </div>

      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, minWidth: 0 }}
        onClick={(e) => {
          e.stopPropagation();
          setLocation(buildTeamProfileUrl({ name: m.awayName, id: m.awayId, league: competitionId, logo: m.awayLogo }));
        }}
      >
        <span style={{ fontWeight: 700, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>
          {m.awayName}
        </span>
        <img
          src={resolveTeamLogo(m.awayName, m.awayLogo, m.awayId)}
          alt={m.awayName}
          style={{ width: 26, height: 26, objectFit: 'contain', flexShrink: 0 }}
        />
      </div>
    </div>
  );

  const renderLeaderRow = (p: CompetitionLeaderItem, idx: number, mode: 'goals' | 'assists') => (
    <div key={`${mode}-${p.id}-${idx}`} className="mz-best-player-card">
      <div className={`mz-best-rank ${idx === 0 ? 'is-top1' : idx === 1 ? 'is-top2' : ''}`}>{idx + 1}</div>
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: '50%',
          overflow: 'hidden',
          background: 'hsl(var(--muted))',
          border: '1.5px solid rgba(16, 185, 129, 0.35)',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {p.photo ? (
          <img
            src={p.photo}
            alt={p.name}
            loading="lazy"
            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <User size={22} />
        )}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {p.name}
        </div>
        <div
          onClick={() =>
            setLocation(
              buildTeamProfileUrl({ name: p.teamName, id: p.teamId, league: competitionId, logo: p.teamLogo })
            )
          }
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 12,
            color: 'hsl(var(--muted-foreground))',
            marginTop: 3,
            cursor: 'pointer',
          }}
        >
          {p.teamLogo && (
            <img src={p.teamLogo} alt={p.teamName} style={{ width: 15, height: 15, objectFit: 'contain' }} />
          )}
          <span>{p.teamName}</span>
          {p.appearances > 0 && <span>• {p.appearances} مباراة</span>}
        </div>
      </div>

      <div style={{ textAlign: 'left', flexShrink: 0 }}>
        <div style={{ fontSize: 20, fontWeight: 900, color: mode === 'goals' ? '#10b981' : '#f59e0b' }}>
          {mode === 'goals' ? p.goals : p.assists}
        </div>
        <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>
          {mode === 'goals' ? 'هدف' : 'تمريرة'}
        </div>
      </div>
    </div>
  );

  return (
    <div className="page-frame mz-team-page" dir="rtl" data-testid={`competition-profile-${competitionId}`}>
      {/* Kooora-Inspired Participating Clubs Strip */}
      {clubs.length > 0 && (
        <div className="mz-comp-clubs-strip" aria-label="أندية البطولة">
          {clubs.map((club, i) => (
            <button
              key={`${club.name}-${i}`}
              type="button"
              className="mz-comp-club-pill"
              title={club.name}
              onClick={() =>
                setLocation(
                  buildTeamProfileUrl({
                    name: club.name,
                    id: club.id,
                    league: competitionId,
                    logo: club.logo,
                  })
                )
              }
            >
              <img
                src={resolveTeamLogo(club.name, club.logo, club.id)}
                alt={club.name}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = resolveTeamLogo(club.name);
                }}
              />
            </button>
          ))}
        </div>
      )}

      {/* Kooora-Style Dark Banner + Horizontal Underline Tabs */}
      <header className="mz-team-banner">
        <div className="mz-team-banner-top">
          <button onClick={handleBack} className="mz-team-back-pill" data-testid="btn-comp-back">
            <ArrowRight size={14} /> العودة
          </button>

          {profile?.competition.seasonLabel && (
            <span
              style={{
                padding: '5px 11px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 700,
                background: 'rgba(255,255,255,0.08)',
                color: '#E2E8F0',
              }}
            >
              موسم {profile.competition.seasonLabel}
            </span>
          )}
        </div>

        <div className="mz-team-banner-body">
          <div className="mz-team-identity">
            <div
              className="mz-team-crest-box"
              style={{ background: 'rgba(255, 255, 255, 0.94)', padding: 6 }}
            >
              {compInfo.competitionLogo ? (
                <img
                  src={compInfo.competitionLogo}
                  alt={compInfo.competitionName}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <Trophy size={38} style={{ color: '#10b981' }} />
              )}
            </div>

            <div style={{ minWidth: 0 }}>
              <h1 className="mz-team-title">{compInfo.competitionName}</h1>
              {compInfo.competitionCountry && (
                <div className="mz-team-active-sub" style={{ marginTop: 6 }}>
                  <span className="mz-team-league-pill">
                    {compInfo.countryFlagUrl ? (
                      <img
                        src={compInfo.countryFlagUrl}
                        alt={compInfo.competitionCountry}
                        style={{ width: 16, height: 12, borderRadius: 2, objectFit: 'cover' }}
                      />
                    ) : (
                      <span>{compInfo.countryFlag}</span>
                    )}
                    <span>{compInfo.competitionCountry}</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            className={`mz-team-follow-btn ${isFav ? 'is-following' : ''}`}
            onClick={() => {
              saveFavoriteEntityMeta('comp', {
                id: String(parseFavoriteKey(compFavKey).entityId),
                name: compInfo.competitionName,
                logo: compInfo.competitionLogo || undefined,
                country: compInfo.competitionCountry,
              });
              toggleFavorite(compFavKey);
            }}
            data-testid="btn-comp-follow"
          >
            <Star size={15} fill={isFav ? 'currentColor' : 'none'} />
            <span>{isFav ? 'بطولة متابَعة' : 'متابعة البطولة'}</span>
          </button>
        </div>

        <nav className="mz-team-tabs-bar" aria-label="أقسام صفحة البطولة">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`mz-team-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              data-testid={`tab-comp-${tab.id}`}
            >
              <span>{tab.label}</span>
              {tab.count != null && tab.count > 0 && (
                <span className="mz-team-tab-count">{tab.count}</span>
              )}
            </button>
          ))}
        </nav>
      </header>

      {/* TAB 1: معلومات */}
      {activeTab === 'info' && (
        <>
          {stats && (
            <div className="mz-team-kpi-grid">
              {[
                { label: 'الفرق', value: stats.teamsCount || '-' },
                { label: 'المباريات الملعوبة', value: stats.playedMatches || '-' },
                { label: 'إجمالي الأهداف', value: stats.totalGoals || '-', color: '#10b981' },
                { label: 'معدل الأهداف/مباراة', value: stats.avgGoalsPerMatch || '-', color: '#38bdf8' },
                ...(stats.leader
                  ? [{ label: `المتصدر (${stats.leader.points} ن)`, value: stats.leader.teamName, color: '#16a34a', isText: true }]
                  : []),
                ...(stats.bestAttack
                  ? [{ label: `أقوى هجوم (${stats.bestAttack.goalsFor})`, value: stats.bestAttack.teamName, color: '#10b981', isText: true }]
                  : []),
                ...(stats.bestDefense
                  ? [{ label: `أقوى دفاع (${stats.bestDefense.goalsAgainst})`, value: stats.bestDefense.teamName, color: '#f59e0b', isText: true }]
                  : []),
                ...(stats.topScorer
                  ? [{ label: `الهداف (${stats.topScorer.goals})`, value: stats.topScorer.name, color: '#f43f5e', isText: true }]
                  : []),
              ].map((k, idx) => (
                <div key={idx} className="mz-team-kpi-box">
                  <div className="mz-team-kpi-label">{k.label}</div>
                  <div
                    className="mz-team-kpi-val"
                    style={{
                      color: k.color,
                      fontSize: (k as any).isText ? 14 : 20,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {k.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 18 }}>
            {/* Top 5 Standings Preview */}
            {profile && profile.standings.length > 0 && (
              <div className="info-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                    <Trophy size={17} style={{ color: '#10b981' }} /> صدارة الترتيب
                  </h3>
                  <button
                    onClick={() => setActiveTab('standings')}
                    style={{ background: 'none', border: 'none', color: '#10b981', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
                  >
                    الجدول الكامل ←
                  </button>
                </div>
                <table className="mz-match-standings-table is-compact" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th style={{ width: 34, textAlign: 'center' }}>#</th>
                      <th style={{ textAlign: 'right' }}>الفريق</th>
                      <th>لعب</th>
                      <th>+/-</th>
                      <th>نقاط</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profile.standings.slice(0, 6).map((row, idx) => (
                      <tr key={`${row.teamName}-${idx}`} className="mz-standing-row">
                        <td className="mz-standing-pos-cell">
                          <span className="mz-standing-pos-num">{row.position || idx + 1}</span>
                        </td>
                        <td className="mz-standing-team-cell">
                          <div
                            className="mz-standing-team-wrap"
                            style={{ cursor: 'pointer' }}
                            onClick={() =>
                              setLocation(
                                buildTeamProfileUrl({ name: row.teamName, id: row.teamId, league: competitionId, logo: row.teamLogo })
                              )
                            }
                          >
                            <img src={resolveTeamLogo(row.teamName, row.teamLogo, row.teamId)} alt={row.teamName} className="mz-standing-team-logo" />
                            <span className="mz-standing-team-name">{row.teamName}</span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>{row.played}</td>
                        <td style={{ textAlign: 'center' }} dir="ltr">{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
                        <td style={{ textAlign: 'center', fontWeight: 900, color: '#10b981' }}>{row.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Top Scorers Spotlight */}
            {topScorers.length > 0 && (
              <div className="info-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                    <Target size={17} style={{ color: '#10b981' }} /> ترتيب الهدافين
                  </h3>
                  <button
                    onClick={() => setActiveTab('best')}
                    style={{ background: 'none', border: 'none', color: '#10b981', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
                  >
                    كل اللاعبين ←
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {topScorers.slice(0, 5).map((p, idx) => renderLeaderRow(p, idx, 'goals'))}
                </div>
              </div>
            )}

            {/* Upcoming & Recent Matches Preview */}
            {(profile?.liveMatches.length || profile?.upcomingMatches.length || profile?.recentMatches.length) ? (
              <div className="info-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                    <Calendar size={17} style={{ color: '#10b981' }} /> أبرز المباريات
                  </h3>
                  <button
                    onClick={() => setActiveTab('matches')}
                    style={{ background: 'none', border: 'none', color: '#10b981', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
                  >
                    كل المباريات ←
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    ...(profile?.liveMatches || []),
                    ...(profile?.upcomingMatches.slice(0, 3) || []),
                    ...(profile?.recentMatches.slice(0, 3) || []),
                  ]
                    .slice(0, 5)
                    .map(renderMatchRow)}
                </div>
              </div>
            ) : null}

            {/* Latest News Preview */}
            {news.length > 0 && (
              <div className="info-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                    <Newspaper size={17} style={{ color: '#10b981' }} /> آخر أخبار البطولة
                  </h3>
                  <button
                    onClick={() => setActiveTab('news')}
                    style={{ background: 'none', border: 'none', color: '#10b981', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
                  >
                    المزيد ←
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {news.slice(0, 4).map((n) => (
                    <a
                      key={n.id}
                      href={n.url || '#'}
                      target={n.url ? '_blank' : undefined}
                      rel="noopener noreferrer"
                      style={{
                        display: 'flex',
                        gap: 10,
                        padding: 10,
                        borderRadius: 12,
                        background: 'hsl(var(--muted) / 0.3)',
                        textDecoration: 'none',
                        color: 'inherit',
                      }}
                    >
                      {n.imageUrl && (
                        <img
                          src={n.imageUrl}
                          alt={n.title}
                          style={{ width: 68, height: 52, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                        />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.4 }}>{n.title}</div>
                        <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))', marginTop: 4 }}>
                          {n.source} • {n.timeAgo}
                        </div>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* TAB 2: الأخبار */}
      {activeTab === 'news' && (
        <div className="info-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Newspaper size={18} style={{ color: '#10b981' }} /> أخبار {compInfo.competitionName}
          </h3>
          {news.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>لا توجد أخبار متاحة حالياً لهذه البطولة.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
              {news.map((n) => (
                <a
                  key={n.id}
                  href={n.url || '#'}
                  target={n.url ? '_blank' : undefined}
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    borderRadius: 16,
                    overflow: 'hidden',
                    background: 'hsl(var(--muted) / 0.35)',
                    border: '1px solid hsl(var(--border))',
                    textDecoration: 'none',
                    color: 'inherit',
                  }}
                >
                  {n.imageUrl && (
                    <img src={n.imageUrl} alt={n.title} style={{ width: '100%', height: 155, objectFit: 'cover' }} />
                  )}
                  <div style={{ padding: 14, flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontWeight: 800, fontSize: 14, lineHeight: 1.45 }}>{n.title}</div>
                    <p style={{ fontSize: 12.5, color: 'hsl(var(--muted-foreground))', margin: 0, lineHeight: 1.5 }}>
                      {n.excerpt}
                    </p>
                    <div style={{ marginTop: 'auto', paddingTop: 8, display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#10b981', fontWeight: 700 }}>
                      <span>{n.source} • {n.timeAgo}</span>
                      {n.url && <ExternalLink size={13} />}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: المباريات */}
      {activeTab === 'matches' && (
        <div className="info-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <Calendar size={18} style={{ color: '#10b981' }} /> مباريات {compInfo.competitionName}
            </h3>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                { key: 'all', label: 'الكل' },
                { key: 'live', label: `مباشر (${profile?.liveMatches.length || 0})` },
                { key: 'upcoming', label: `القادمة (${profile?.upcomingMatches.length || 0})` },
                { key: 'finished', label: `المنتهية (${profile?.recentMatches.length || 0})` },
              ].map((mf) => (
                <button
                  key={mf.key}
                  className={`filter-chip ${matchFilter === mf.key ? 'active' : ''}`}
                  onClick={() => setMatchFilter(mf.key as MatchFilter)}
                >
                  {mf.label}
                </button>
              ))}
            </div>
          </div>
          {filteredMatches.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>لا توجد مباريات متاحة في هذا التصنيف حالياً.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 10 }}>
              {filteredMatches.map(renderMatchRow)}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ترتيب */}
      {activeTab === 'standings' && (
        <div className="info-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <BarChart3 size={18} style={{ color: '#10b981' }} /> جدول ترتيب {compInfo.competitionName}
            </h3>
            {standingsGroups.length > 1 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  className={`filter-chip ${selectedGroup === 'ALL' ? 'active' : ''}`}
                  onClick={() => setSelectedGroup('ALL')}
                >
                  الكل
                </button>
                {standingsGroups.map((grp) => (
                  <button
                    key={grp}
                    className={`filter-chip ${selectedGroup === grp ? 'active' : ''}`}
                    onClick={() => setSelectedGroup(grp)}
                  >
                    {grp}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visibleStandings.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>
              جدول الترتيب غير متاح حالياً لهذه البطولة (قد تكون بنظام خروج المغلوب).
            </p>
          ) : (
            <div className="mz-match-standings-scroll is-full">
              <table className="mz-match-standings-table is-full">
                <thead>
                  <tr>
                    <th style={{ width: 42, textAlign: 'center' }}>#</th>
                    <th style={{ textAlign: 'right' }}>الفريق</th>
                    <th>ل</th>
                    <th>ف</th>
                    <th>ت</th>
                    <th>خ</th>
                    <th>له</th>
                    <th>عليه</th>
                    <th>+/-</th>
                    <th>نقاط</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStandings.map((row, idx) => (
                    <tr key={`${row.teamName}-${idx}`} className="mz-standing-row">
                      <td className="mz-standing-pos-cell">
                        <span className="mz-standing-pos-num">{row.position || idx + 1}</span>
                      </td>
                      <td className="mz-standing-team-cell">
                        <div
                          className="mz-standing-team-wrap"
                          style={{ cursor: 'pointer' }}
                          onClick={() =>
                            setLocation(
                              buildTeamProfileUrl({ name: row.teamName, id: row.teamId, league: competitionId, logo: row.teamLogo })
                            )
                          }
                        >
                          <img
                            src={resolveTeamLogo(row.teamName, row.teamLogo, row.teamId)}
                            alt={row.teamName}
                            className="mz-standing-team-logo"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = resolveTeamLogo(row.teamName);
                            }}
                          />
                          <span className="mz-standing-team-name">{row.teamName}</span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>{row.played}</td>
                      <td style={{ textAlign: 'center' }}>{row.wins}</td>
                      <td style={{ textAlign: 'center' }}>{row.draws}</td>
                      <td style={{ textAlign: 'center' }}>{row.losses}</td>
                      <td style={{ textAlign: 'center' }}>{row.goalsFor}</td>
                      <td style={{ textAlign: 'center' }}>{row.goalsAgainst}</td>
                      <td style={{ textAlign: 'center' }} dir="ltr">
                        {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 900, color: '#10b981' }}>{row.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: أفضل اللاعبين */}
      {activeTab === 'best' && (
        <div className="info-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <Award size={18} style={{ color: '#f59e0b' }} /> أفضل لاعبي {compInfo.competitionName}
            </h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className={`filter-chip ${playersSubTab === 'scorers' ? 'active' : ''}`}
                onClick={() => setPlayersSubTab('scorers')}
              >
                <Flame size={13} style={{ display: 'inline', marginInlineEnd: 4 }} />
                الهدافون ({topScorers.length})
              </button>
              <button
                className={`filter-chip ${playersSubTab === 'assists' ? 'active' : ''}`}
                onClick={() => setPlayersSubTab('assists')}
              >
                <TrendingUp size={13} style={{ display: 'inline', marginInlineEnd: 4 }} />
                صناع الأهداف ({topAssists.length})
              </button>
            </div>
          </div>

          {playersSubTab === 'scorers' ? (
            topScorers.length === 0 ? (
              <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>
                قائمة الهدافين غير متوفرة حالياً من المصدر لهذه البطولة.
              </p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 12 }}>
                {topScorers.map((p, idx) => renderLeaderRow(p, idx, 'goals'))}
              </div>
            )
          ) : topAssists.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>
              قائمة صناع الأهداف غير متوفرة حالياً من المصدر لهذه البطولة.
            </p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 12 }}>
              {topAssists.map((p, idx) => renderLeaderRow(p, idx, 'assists'))}
            </div>
          )}
        </div>
      )}

      {!profile && (
        <div className="info-card" style={{ textAlign: 'center', padding: 32 }}>
          <Shield size={36} style={{ margin: '0 auto 10px', color: '#10b981' }} />
          <p style={{ margin: 0, color: 'hsl(var(--muted-foreground))' }}>تعذر تحميل بيانات البطولة حالياً.</p>
        </div>
      )}
    </div>
  );
}
