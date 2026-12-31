import { useEffect, useMemo, useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import {
  ArrowRight,
  Award,
  BarChart3,
  Calendar,
  ExternalLink,
  Flame,
  MapPin,
  Newspaper,
  Shield,
  Star,
  Target,
  TrendingUp,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { loadTeamProfile, parseFavoriteKey, saveFavoriteEntityMeta, type TeamPlayerProfile, type TeamProfileData, type TeamScheduleMatchItem } from '@/lib/api';
import { getArabicCompetitionName, getArabicTeamName } from '@/lib/arabic-helpers';
import { useFavorites } from '@/lib/app-state';
import { resolveTeamLogo } from '@/lib/competitions-map';

type ProfileTab = 'info' | 'news' | 'matches' | 'squad' | 'standings' | 'best';
type PosFilter = 'ALL' | 'G' | 'D' | 'M' | 'F';

const TAB_LABELS: Record<ProfileTab, string> = {
  info: 'معلومات',
  news: 'الأخبار',
  matches: 'المباريات',
  squad: 'قائمة اللاعبين',
  standings: 'ترتيب',
  best: 'أفضل اللاعبين',
};

export function buildTeamProfileUrl(params: {
  name: string;
  id?: string | number;
  league?: string | number;
  logo?: string | null;
}): string {
  const cleanName = (params.name || '').trim() || 'Team';
  const qs = new URLSearchParams();
  qs.set('name', cleanName);
  if (params.id != null && String(params.id).trim()) qs.set('id', String(params.id));
  if (params.league != null && String(params.league).trim()) qs.set('league', String(params.league));
  if (params.logo) qs.set('logo', params.logo);
  return `/team/${encodeURIComponent(cleanName)}?${qs.toString()}`;
}

function normTeamMatch(s?: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\w\u0600-\u06FF]/g, '')
    .trim();
}

function cleanCompLabel(name?: string): string {
  const cleaned = (name || '')
    .replace(/\b20\d{2}[-/]\d{2,4}\b/g, '')
    .replace(/\b20\d{2}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return getArabicCompetitionName(cleaned || name);
}

function dedupeScheduleList(items: TeamScheduleMatchItem[]): TeamScheduleMatchItem[] {
  const out: TeamScheduleMatchItem[] = [];
  for (const item of items) {
    const normalized: TeamScheduleMatchItem = {
      ...item,
      competitionName: cleanCompLabel(item.competitionName),
      homeName: getArabicTeamName(item.homeName),
      awayName: getArabicTeamName(item.awayName),
    };
    const tsNew = new Date(normalized.rawDate || normalized.date).getTime();
    const existingIdx = out.findIndex((prev) => {
      const tsPrev = new Date(prev.rawDate || prev.date).getTime();
      return (
        (!isNaN(tsNew) && !isNaN(tsPrev) && Math.abs(tsNew - tsPrev) < 36 * 3600 * 1000) ||
        (prev.date && normalized.date && prev.date === normalized.date)
      );
    });
    if (existingIdx === -1) {
      out.push(normalized);
    } else {
      const prev = out[existingIdx];
      // Prefer item with Arabic names or live status
      const prevHasAr = /[\u0600-\u06FF]/.test(prev.homeName) || /[\u0600-\u06FF]/.test(prev.awayName);
      const newHasAr = /[\u0600-\u06FF]/.test(normalized.homeName) || /[\u0600-\u06FF]/.test(normalized.awayName);
      if (normalized.status === 'live' || (newHasAr && !prevHasAr)) {
        out[existingIdx] = {
          ...prev,
          ...normalized,
          homeLogo: prev.homeLogo || normalized.homeLogo,
          awayLogo: prev.awayLogo || normalized.awayLogo,
        };
      }
    }
  }
  return out;
}

export default function TeamProfilePage() {
  const [, setLocation] = useLocation();
  const searchString = useSearch();
  const query = useMemo(() => new URLSearchParams(searchString), [searchString]);
  const { favorites, toggleFavorite } = useFavorites();

  const rawPathName = useMemo(() => {
    const parts = window.location.pathname.split('/team/');
    if (parts.length > 1 && parts[1]) {
      try {
        return decodeURIComponent(parts[1].split('/')[0]);
      } catch {
        return parts[1];
      }
    }
    return '';
  }, [searchString]);

  const teamName = query.get('name') || rawPathName || '';
  const teamId = query.get('id') || undefined;
  const league = query.get('league') || undefined;
  const logoHint = query.get('logo') || undefined;

  const [profile, setProfile] = useState<TeamProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ProfileTab>('info');
  const [posFilter, setPosFilter] = useState<PosFilter>('ALL');
  const [sortBy, setSortBy] = useState<'goals' | 'appearances' | 'jersey'>('goals');

  useEffect(() => {
    if (!teamName && !teamId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setActiveTab('info');
    setPosFilter('ALL');
    loadTeamProfile({ name: teamName, id: teamId, league, logo: logoHint })
      .then((data) => {
        if (active) setProfile(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [teamName, teamId, league, logoHint]);

  const filteredSquad = useMemo(() => {
    if (!profile?.squad) return [];
    const list = profile.squad.filter((p) => {
      if (posFilter === 'ALL') return true;
      const abbr = (p.position || '').toUpperCase();
      if (posFilter === 'G') return abbr.startsWith('G');
      if (posFilter === 'D') return abbr.startsWith('D');
      if (posFilter === 'M') return abbr.startsWith('M');
      if (posFilter === 'F') return abbr.startsWith('F') || abbr.startsWith('S') || abbr.startsWith('W');
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'goals') {
        return b.goals - a.goals || b.assists - a.assists || b.appearances - a.appearances;
      }
      if (sortBy === 'appearances') {
        return b.appearances - a.appearances || b.goals - a.goals;
      }
      const ja = parseInt(a.jersey, 10) || 999;
      const jb = parseInt(b.jersey, 10) || 999;
      return ja - jb;
    });
  }, [profile, posFilter, sortBy]);

  if (loading) {
    return (
      <div className="page-frame mz-team-page" dir="rtl">
        <div className="skeleton" style={{ width: '100%', height: 210, borderRadius: 22, marginBottom: 20 }} />
        <div className="skeleton" style={{ width: '100%', height: 320, borderRadius: 18 }} />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="page-frame mz-team-page" dir="rtl" style={{ textAlign: 'center', paddingTop: 32 }}>
        <button
          onClick={() => window.history.back()}
          className="btn btn-secondary"
          style={{ marginBottom: 20, display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <ArrowRight size={15} /> رجوع
        </button>
        <div className="info-card" style={{ maxWidth: 520, margin: '0 auto', padding: 32 }}>
          <Shield size={40} style={{ margin: '0 auto 12px', color: 'hsl(var(--primary))' }} />
          <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>لم يتم العثور على بيانات كافية لهذا الفريق</h2>
          <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>
            حاول البحث عن اسم النادي أو المنتخب بالإنجليزية أو العربية من جدول المباريات.
          </p>
        </div>
      </div>
    );
  }

  const { team, statistics: st, topScorers, squad, standings = [], news } = profile;
  const upcomingMatches = dedupeScheduleList(profile.upcomingMatches || []);
  const recentMatches = dedupeScheduleList(profile.recentMatches || []);
  const displayLogo = resolveTeamLogo(team.arabicName || team.name, team.logo, team.id);
  const accent = team.color && /^#[0-9a-f]{3,6}$/i.test(team.color) ? team.color : '#10b981';
  const rawTeamKey = `team:${team.id || team.arabicName || team.name}`;
  const teamFavKey = `team:${parseFavoriteKey(rawTeamKey).entityId}`;
  const isFav = favorites.includes(teamFavKey);

  const topAssists = [...squad]
    .filter((p) => p.assists > 0)
    .sort((a, b) => b.assists - a.assists || b.goals - a.goals)
    .slice(0, 6);

  const mostPlayed = [...squad]
    .filter((p) => p.appearances > 0)
    .sort((a, b) => b.appearances - a.appearances || b.goals - a.goals)
    .slice(0, 6);

  const renderPlayerCard = (p: TeamPlayerProfile) => (
    <div
      key={`${p.id}-${p.name}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 14,
        borderRadius: 16,
        background: 'hsl(var(--card))',
        border: '1px solid hsl(var(--border))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div
          style={{
            position: 'relative',
            width: 58,
            height: 58,
            borderRadius: '50%',
            overflow: 'hidden',
            flexShrink: 0,
            background: 'hsl(var(--muted))',
            border: `2px solid ${accent}66`,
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
            <User size={26} style={{ color: 'hsl(var(--muted-foreground))' }} />
          )}
        </div>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {p.jersey && p.jersey !== '-' && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: '2px 7px',
                  borderRadius: 6,
                  background: 'rgba(16, 185, 129, 0.16)',
                  color: '#10b981',
                }}
              >
                #{p.jersey}
              </span>
            )}
            <strong style={{ fontSize: 14, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {p.name}
            </strong>
          </div>
          <div style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))', marginTop: 3, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span>{p.positionAr}</span>
            {p.age ? <span>• {p.age} سنة</span> : null}
            {p.nationality ? <span>• {p.nationality}</span> : null}
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: p.position.toUpperCase().startsWith('G') ? 'repeat(3, 1fr)' : 'repeat(4, 1fr)',
          gap: 6,
          paddingTop: 8,
          borderTop: '1px dashed hsl(var(--border))',
          textAlign: 'center',
        }}
      >
        <div style={{ padding: '4px 6px', borderRadius: 8, background: 'hsl(var(--muted) / 0.45)' }}>
          <div style={{ fontSize: 10.5, color: 'hsl(var(--muted-foreground))' }}>مباريات</div>
          <div style={{ fontSize: 13.5, fontWeight: 800 }}>{p.appearances}</div>
        </div>
        {p.position.toUpperCase().startsWith('G') ? (
          <>
            <div style={{ padding: '4px 6px', borderRadius: 8, background: 'hsl(var(--muted) / 0.45)' }}>
              <div style={{ fontSize: 10.5, color: 'hsl(var(--muted-foreground))' }}>تصديات</div>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: '#10b981' }}>{p.saves}</div>
            </div>
            <div style={{ padding: '4px 6px', borderRadius: 8, background: 'hsl(var(--muted) / 0.45)' }}>
              <div style={{ fontSize: 10.5, color: 'hsl(var(--muted-foreground))' }}>استقبل</div>
              <div style={{ fontSize: 13.5, fontWeight: 800 }}>{p.goalsConceded}</div>
            </div>
          </>
        ) : (
          <>
            <div style={{ padding: '4px 6px', borderRadius: 8, background: p.goals > 0 ? 'rgba(16,185,129,0.14)' : 'hsl(var(--muted) / 0.45)' }}>
              <div style={{ fontSize: 10.5, color: 'hsl(var(--muted-foreground))' }}>أهداف ⚽</div>
              <div style={{ fontSize: 13.5, fontWeight: 900, color: p.goals > 0 ? '#10b981' : undefined }}>{p.goals}</div>
            </div>
            <div style={{ padding: '4px 6px', borderRadius: 8, background: 'hsl(var(--muted) / 0.45)' }}>
              <div style={{ fontSize: 10.5, color: 'hsl(var(--muted-foreground))' }}>تمريرات 🎯</div>
              <div style={{ fontSize: 13.5, fontWeight: 800 }}>{p.assists}</div>
            </div>
            <div style={{ padding: '4px 6px', borderRadius: 8, background: 'hsl(var(--muted) / 0.45)' }}>
              <div style={{ fontSize: 10.5, color: 'hsl(var(--muted-foreground))' }}>بطاقات 🟨</div>
              <div style={{ fontSize: 13.5, fontWeight: 800 }}>
                {p.yellowCards}
                {p.redCards > 0 ? ` / ${p.redCards}🟥` : ''}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );

  const tabs: Array<{ id: ProfileTab; label: string; count?: number }> = [
    { id: 'info', label: 'معلومات' },
    { id: 'news', label: 'الأخبار', count: news.length || undefined },
    { id: 'matches', label: 'المباريات', count: upcomingMatches.length || undefined },
    { id: 'squad', label: 'قائمة اللاعبين', count: squad.length || undefined },
    { id: 'standings', label: 'ترتيب', count: standings.length || undefined },
    { id: 'best', label: 'أفضل اللاعبين', count: topScorers.length || undefined },
  ];

  const myTokens = [normTeamMatch(team.arabicName), normTeamMatch(team.name)].filter(Boolean);

  return (
    <div className="page-frame mz-team-page" dir="rtl">
      {/* Kooora-Inspired Dark Banner + Horizontal Underline Tabs */}
      <header className="mz-team-banner">
        <div className="mz-team-banner-top">
          <button
            onClick={() => window.history.back()}
            className="mz-team-back-pill"
            data-testid="btn-team-back"
          >
            <ArrowRight size={14} /> العودة
          </button>

          {team.leagueName && (
            <button
              type="button"
              className="mz-team-league-pill"
              style={{ cursor: team.leagueId ? 'pointer' : 'default' }}
              onClick={() => {
                if (team.leagueId) {
                  setLocation(`/competitions?focus=${encodeURIComponent(String(team.leagueId))}`);
                }
              }}
            >
              <Trophy size={13} />
              <span>{team.leagueName}</span>
            </button>
          )}
        </div>

        <div className="mz-team-banner-body">
          <div className="mz-team-identity">
            <div className="mz-team-crest-box">
              <img
                src={displayLogo}
                alt={team.arabicName}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = resolveTeamLogo(team.name);
                }}
              />
            </div>

            <div style={{ minWidth: 0 }}>
              <h1 className="mz-team-title">{team.arabicName}</h1>
              <div className="mz-team-active-sub">
                <span>{TAB_LABELS[activeTab]}</span>
                {team.standingSummary && <span>• {team.standingSummary}</span>}
              </div>

              <div className="mz-team-meta-strip">
                <span>{team.isNationalTeam ? '🌍 منتخب وطني' : '🛡️ نادي كرة قدم'}</span>
                {team.coachName && (
                  <span>
                    <User size={13} /> المدرب: <strong>{team.coachName}</strong>
                  </span>
                )}
                {team.venueName && (
                  <span>
                    <MapPin size={13} /> {team.venueName}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
            <button
              className={`mz-team-follow-btn ${isFav ? 'is-following' : ''}`}
              onClick={() => {
                saveFavoriteEntityMeta('team', {
                  id: String(parseFavoriteKey(teamFavKey).entityId),
                  name: team.arabicName || team.name,
                  logo: displayLogo,
                  league: team.leagueId,
                });
                toggleFavorite(teamFavKey);
              }}
              data-testid="btn-team-follow"
            >
              <Star size={15} fill={isFav ? 'currentColor' : 'none'} />
              <span>{isFav ? 'متابَع في المفضلة' : 'متابعة الفريق'}</span>
            </button>

            {st.form.length > 0 && (
              <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: '#94A3B8', marginInlineEnd: 4 }}>آخر {st.form.length}:</span>
                <div style={{ display: 'flex', gap: 4, direction: 'ltr' }}>
                  {st.form.map((res, idx) => (
                    <span
                      key={idx}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 7,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                        fontWeight: 900,
                        color: '#fff',
                        background: res === 'W' ? '#16a34a' : res === 'D' ? '#d97706' : '#dc2626',
                      }}
                    >
                      {res === 'W' ? 'ف' : res === 'D' ? 'ت' : 'خ'}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Underline Tabs Bar */}
        <nav className="mz-team-tabs-bar" aria-label="أقسام صفحة الفريق">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`mz-team-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              data-testid={`tab-team-${tab.id}`}
            >
              <span>{tab.label}</span>
              {tab.count != null && tab.count > 0 && (
                <span className="mz-team-tab-count">{tab.count}</span>
              )}
            </button>
          ))}
        </nav>
      </header>

      {/* TAB 1: معلومات (Overview, KPIs, Next 5 Matches, Stats, Latest News) */}
      {activeTab === 'info' && (
        <>
          <div className="mz-team-kpi-grid">
            {[
              { label: 'لعب', value: st.played },
              { label: 'فوز', value: st.wins, color: '#16a34a' },
              { label: 'تعادل', value: st.draws, color: '#d97706' },
              { label: 'خسارة', value: st.losses, color: '#dc2626' },
              { label: 'أهداف له', value: st.goalsFor, color: '#10b981' },
              { label: 'أهداف عليه', value: st.goalsAgainst },
              { label: 'فارق الأهداف', value: st.goalDifference > 0 ? `+${st.goalDifference}` : st.goalDifference },
              { label: 'نسبة الفوز', value: `${st.winRate}%` },
              { label: 'كلين شيت', value: st.cleanSheets },
              ...(st.points > 0 ? [{ label: 'النقاط', value: st.points, color: '#10b981' }] : []),
            ].map((k, idx) => (
              <div key={idx} className="mz-team-kpi-box">
                <div className="mz-team-kpi-label">{k.label}</div>
                <div className="mz-team-kpi-val" style={{ color: k.color }} dir="ltr">
                  {k.value}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 18 }}>
            {/* Next 5 Upcoming Matches */}
            <div className="info-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                  <Calendar size={17} style={{ color: '#10b981' }} /> المباريات الـ 5 القادمة
                </h3>
                <button
                  onClick={() => setActiveTab('matches')}
                  style={{ fontSize: 12, fontWeight: 700, color: '#10b981', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  عرض الكل ←
                </button>
              </div>
              {upcomingMatches.length === 0 ? (
                <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13.5 }}>لا توجد مباريات قادمة مجدولة حالياً.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {upcomingMatches.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => setLocation(`/match/${m.id}`)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 12,
                        background: 'hsl(var(--muted) / 0.35)',
                        border: '1px solid hsl(var(--border))',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))', marginBottom: 4 }}>
                          {m.competitionName} • <span dir="ltr">{m.date}</span> • <span dir="ltr">{m.timeMorocco}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, flexWrap: 'wrap' }}>
                          <img src={resolveTeamLogo(m.homeName, m.homeLogo)} alt={m.homeName} style={{ width: 20, height: 20, objectFit: 'contain' }} />
                          <span>{m.homeName}</span>
                          <span style={{ color: '#10b981', fontWeight: 900 }}>VS</span>
                          <img src={resolveTeamLogo(m.awayName, m.awayLogo)} alt={m.awayName} style={{ width: 20, height: 20, objectFit: 'contain' }} />
                          <span>{m.awayName}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Season Stats & Top Scorers */}
            <div className="info-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                  <BarChart3 size={17} style={{ color: '#10b981' }} /> النتائج والإحصائيات والهدافون
                </h3>
                <button
                  onClick={() => setActiveTab('best')}
                  style={{ fontSize: 12, fontWeight: 700, color: '#10b981', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  أفضل اللاعبين ←
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16 }}>
                <div style={{ padding: 10, borderRadius: 10, background: 'hsl(var(--muted) / 0.45)', textAlign: 'center' }}>
                  <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>معدل الأهداف/مباراة</div>
                  <div style={{ fontSize: 16, fontWeight: 900, color: '#10b981' }}>{st.avgGoalsFor}</div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'hsl(var(--muted) / 0.45)', textAlign: 'center' }}>
                  <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>التسديدات</div>
                  <div style={{ fontSize: 16, fontWeight: 900 }}>{st.totalShots}</div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'hsl(var(--muted) / 0.45)', textAlign: 'center' }}>
                  <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>التمريرات الحاسمة</div>
                  <div style={{ fontSize: 16, fontWeight: 900 }}>{st.totalAssists}</div>
                </div>
              </div>

              {topScorers.length === 0 ? (
                <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>تتوفر تفاصيل التهديف الكاملة في تبويب أفضل اللاعبين.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {topScorers.slice(0, 5).map((p, idx) => (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 12,
                        background: 'hsl(var(--muted) / 0.35)',
                      }}
                    >
                      <span style={{ width: 20, fontWeight: 900, color: '#10b981', textAlign: 'center' }}>{idx + 1}</span>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          overflow: 'hidden',
                          background: 'hsl(var(--muted))',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {p.photo ? (
                          <img src={p.photo} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
                        ) : (
                          <User size={18} />
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.name}
                        </div>
                        <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>{p.positionAr} • {p.appearances} مباراة</div>
                      </div>
                      <div style={{ display: 'flex', gap: 10, fontSize: 13, fontWeight: 900 }}>
                        <span style={{ color: '#10b981' }}>⚽ {p.goals}</span>
                        {p.assists > 0 && <span style={{ color: 'hsl(var(--muted-foreground))' }}>🎯 {p.assists}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Latest News Highlights */}
            <div className="info-card" style={{ gridColumn: '1 / -1' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                  <Flame size={17} style={{ color: '#10b981' }} /> {team.arabicName} — النتائج والإحصائيات وأبرز الأخبار
                </h3>
                <button
                  onClick={() => setActiveTab('news')}
                  style={{ fontSize: 12, fontWeight: 700, color: '#10b981', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  جميع الأخبار ←
                </button>
              </div>
              {news.length === 0 ? (
                <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>لا توجد أخبار متاحة حالياً لهذا الفريق.</p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                  {news.slice(0, 4).map((n) => (
                    <a
                      key={n.id}
                      href={n.url || '#'}
                      target={n.url ? '_blank' : undefined}
                      rel="noopener noreferrer"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: 14,
                        borderRadius: 14,
                        background: 'hsl(var(--muted) / 0.3)',
                        border: '1px solid hsl(var(--border))',
                        textDecoration: 'none',
                        color: 'inherit',
                      }}
                    >
                      <div style={{ fontSize: 14, fontWeight: 800, lineHeight: 1.5 }}>{n.title}</div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'hsl(var(--muted-foreground))' }}>
                        <span>{n.source} • {n.timeAgo}</span>
                        <ExternalLink size={13} />
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* TAB 2: الأخبار */}
      {activeTab === 'news' && (
        <div className="info-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Newspaper size={18} style={{ color: '#10b981' }} /> آخر أخبار وتقارير {team.arabicName}
          </h3>
          {news.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>لا توجد أخبار متوفرة حالياً.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
              {news.map((n) => (
                <a
                  key={n.id}
                  href={n.url || '#'}
                  target={n.url ? '_blank' : undefined}
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    padding: 16,
                    borderRadius: 16,
                    background: 'hsl(var(--muted) / 0.3)',
                    border: '1px solid hsl(var(--border))',
                    textDecoration: 'none',
                    color: 'inherit',
                  }}
                >
                  {n.imageUrl && (
                    <img
                      src={n.imageUrl}
                      alt={n.title}
                      style={{ width: '100%', height: 155, objectFit: 'cover', borderRadius: 10 }}
                    />
                  )}
                  <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.5 }}>{n.title}</div>
                  {n.excerpt && (
                    <p style={{ fontSize: 12.5, color: 'hsl(var(--muted-foreground))', margin: 0, lineHeight: 1.6 }}>
                      {n.excerpt}
                    </p>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'hsl(var(--muted-foreground))', marginTop: 'auto' }}>
                    <span>{n.source} • {n.timeAgo}</span>
                    <ExternalLink size={13} />
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: المباريات (Next 5 Upcoming + Recent 5) */}
      {activeTab === 'matches' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
          <div className="info-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Calendar size={17} style={{ color: '#10b981' }} /> المباريات الـ 5 القادمة
            </h3>
            {upcomingMatches.length === 0 ? (
              <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>لا توجد مباريات قادمة مجدولة.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {upcomingMatches.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => setLocation(`/match/${m.id}`)}
                    style={{
                      padding: 14,
                      borderRadius: 14,
                      background: 'hsl(var(--muted) / 0.35)',
                      border: '1px solid hsl(var(--border))',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'hsl(var(--muted-foreground))', marginBottom: 8 }}>
                      <span
                        style={{ color: '#10b981', fontWeight: 700, cursor: 'pointer' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (m.competitionId) {
                            setLocation(`/competitions?focus=${encodeURIComponent(String(m.competitionId))}`);
                          }
                        }}
                      >
                        {m.competitionName}
                      </span>
                      <span dir="ltr">{m.date} • {m.timeMorocco}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontWeight: 800, fontSize: 14 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
                        <img src={resolveTeamLogo(m.homeName, m.homeLogo)} alt={m.homeName} style={{ width: 24, height: 24, objectFit: 'contain' }} />
                        <span>{m.homeName}</span>
                      </div>
                      <span style={{ padding: '4px 10px', borderRadius: 8, background: 'rgba(16,185,129,0.16)', color: '#10b981', fontSize: 12 }}>
                        {m.status === 'live' ? `مباشر ${m.homeScore}-${m.awayScore}` : m.timeMorocco}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, justifyContent: 'flex-end' }}>
                        <span>{m.awayName}</span>
                        <img src={resolveTeamLogo(m.awayName, m.awayLogo)} alt={m.awayName} style={{ width: 24, height: 24, objectFit: 'contain' }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="info-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <TrendingUp size={17} style={{ color: '#10b981' }} /> آخر 5 نتائج
            </h3>
            {recentMatches.length === 0 ? (
              <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>لا توجد نتائج حديثة مسجلة.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {recentMatches.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => setLocation(`/match/${m.id}`)}
                    style={{
                      padding: 14,
                      borderRadius: 14,
                      background: 'hsl(var(--muted) / 0.35)',
                      border: '1px solid hsl(var(--border))',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'hsl(var(--muted-foreground))', marginBottom: 8 }}>
                      <span
                        style={{ color: '#10b981', fontWeight: 700, cursor: 'pointer' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (m.competitionId) {
                            setLocation(`/competitions?focus=${encodeURIComponent(String(m.competitionId))}`);
                          }
                        }}
                      >
                        {m.competitionName}
                      </span>
                      <span>{m.date}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontWeight: 800, fontSize: 14 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
                        <img src={resolveTeamLogo(m.homeName, m.homeLogo)} alt={m.homeName} style={{ width: 24, height: 24, objectFit: 'contain' }} />
                        <span>{m.homeName}</span>
                      </div>
                      <span
                        dir="ltr"
                        style={{
                          padding: '4px 10px',
                          borderRadius: 8,
                          fontWeight: 900,
                          color: '#fff',
                          background: m.result === 'W' ? '#16a34a' : m.result === 'D' ? '#d97706' : '#dc2626',
                        }}
                      >
                        {m.homeScore} - {m.awayScore}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, justifyContent: 'flex-end' }}>
                        <span>{m.awayName}</span>
                        <img src={resolveTeamLogo(m.awayName, m.awayLogo)} alt={m.awayName} style={{ width: 24, height: 24, objectFit: 'contain' }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: قائمة اللاعبين */}
      {activeTab === 'squad' && (
        <div className="info-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                { key: 'ALL', label: 'الكل' },
                { key: 'G', label: 'حراس المرمى' },
                { key: 'D', label: 'الدفاع' },
                { key: 'M', label: 'الوسط' },
                { key: 'F', label: 'الهجوم' },
              ].map((pf) => (
                <button
                  key={pf.key}
                  className={`filter-chip ${posFilter === pf.key ? 'active' : ''}`}
                  onClick={() => setPosFilter(pf.key as PosFilter)}
                >
                  {pf.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>ترتيب حسب:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 10,
                  background: 'hsl(var(--background))',
                  border: '1px solid hsl(var(--border))',
                  color: 'hsl(var(--foreground))',
                  fontSize: 12.5,
                }}
              >
                <option value="goals">الأكثر تهديفاً</option>
                <option value="appearances">الأكثر مشاركة</option>
                <option value="jersey">رقم القميص</option>
              </select>
            </div>
          </div>

          {filteredSquad.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>لا توجد قائمة لاعبين مفهرسة حالياً لهذا الفريق.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 12 }}>
              {filteredSquad.map(renderPlayerCard)}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ترتيب */}
      {activeTab === 'standings' && (
        <div className="info-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <Trophy size={18} style={{ color: '#10b981' }} /> جدول ترتيب {team.leagueName || 'البطولة'}
            </h3>
            {team.standingSummary && (
              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#10b981' }}>
                {team.standingSummary}
              </span>
            )}
          </div>

          {standings.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>جدول الترتيب غير متاح حالياً لهذه البطولة.</p>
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
                    <th>+/-</th>
                    <th>نقاط</th>
                  </tr>
                </thead>
                <tbody>
                  {standings.map((row, idx) => {
                    const rk = normTeamMatch(row.teamName);
                    const isCurrent = myTokens.some((tk) => tk && rk && (rk.includes(tk) || tk.includes(rk)));
                    return (
                      <tr key={`${row.teamName}-${idx}`} className={`mz-standing-row ${isCurrent ? 'is-highlighted' : ''}`}>
                        <td className="mz-standing-pos-cell">
                          <span className="mz-standing-pos-num">{row.position || idx + 1}</span>
                        </td>
                        <td className="mz-standing-team-cell">
                          <div
                            className="mz-standing-team-wrap"
                            style={{ cursor: 'pointer' }}
                            onClick={() =>
                              setLocation(
                                buildTeamProfileUrl({
                                  name: row.teamName,
                                  id: row.teamId,
                                  league: team.leagueId,
                                  logo: row.teamLogo,
                                })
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
                        <td>{row.played}</td>
                        <td>{row.wins}</td>
                        <td>{row.draws}</td>
                        <td>{row.losses}</td>
                        <td dir="ltr" style={{ color: row.goalDifference > 0 ? '#10b981' : row.goalDifference < 0 ? '#ef4444' : undefined }}>
                          {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                        </td>
                        <td>
                          <strong>{row.points}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: أفضل اللاعبين */}
      {activeTab === 'best' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 }}>
          {/* Top Scorers */}
          <div className="info-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Target size={18} style={{ color: '#10b981' }} /> الهدافون ⚽
            </h3>
            {topScorers.length === 0 ? (
              <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13.5 }}>لا توجد أرقام هدافين مسجلة حالياً.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {topScorers.slice(0, 6).map((p, idx) => (
                  <div key={p.id} className="mz-best-player-card">
                    <span className={`mz-best-rank ${idx === 0 ? 'is-top1' : idx === 1 ? 'is-top2' : ''}`}>
                      {idx + 1}
                    </span>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: '50%',
                        overflow: 'hidden',
                        background: 'hsl(var(--muted))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {p.photo ? (
                        <img src={p.photo} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
                      ) : (
                        <User size={22} />
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14.5, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>
                        {p.positionAr} • {p.appearances} مباراة
                      </div>
                    </div>
                    <div style={{ textAlign: 'center', padding: '6px 12px', borderRadius: 10, background: 'rgba(16,185,129,0.16)' }}>
                      <div style={{ fontSize: 18, fontWeight: 900, color: '#10b981' }}>{p.goals}</div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: '#10b981' }}>هدف</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Assists */}
          <div className="info-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Award size={18} style={{ color: '#F59E0B' }} /> صناع الأهداف 🎯
            </h3>
            {topAssists.length === 0 ? (
              <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13.5 }}>لا توجد تمريرات حاسمة مسجلة حالياً.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {topAssists.map((p, idx) => (
                  <div key={p.id} className="mz-best-player-card">
                    <span className={`mz-best-rank ${idx === 0 ? 'is-top1' : idx === 1 ? 'is-top2' : ''}`}>
                      {idx + 1}
                    </span>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: '50%',
                        overflow: 'hidden',
                        background: 'hsl(var(--muted))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {p.photo ? (
                        <img src={p.photo} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
                      ) : (
                        <User size={22} />
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14.5, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>
                        {p.positionAr} • {p.goals} أهداف
                      </div>
                    </div>
                    <div style={{ textAlign: 'center', padding: '6px 12px', borderRadius: 10, background: 'rgba(245,158,11,0.16)' }}>
                      <div style={{ fontSize: 18, fontWeight: 900, color: '#F59E0B' }}>{p.assists}</div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: '#F59E0B' }}>أسيست</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Most Appearances */}
          {mostPlayed.length > 0 && (
            <div className="info-card" style={{ gridColumn: '1 / -1' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <Users size={18} style={{ color: '#10b981' }} /> الأكثر مشاركة هذا الموسم
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
                {mostPlayed.map((p, idx) => (
                  <div key={p.id} className="mz-best-player-card">
                    <span className={`mz-best-rank ${idx === 0 ? 'is-top1' : ''}`}>{idx + 1}</span>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: '50%',
                        overflow: 'hidden',
                        background: 'hsl(var(--muted))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {p.photo ? (
                        <img src={p.photo} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
                      ) : (
                        <User size={20} />
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
                      <div style={{ fontSize: 11.5, color: 'hsl(var(--muted-foreground))' }}>⚽ {p.goals} • 🎯 {p.assists}</div>
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 900, color: '#10b981' }}>{p.appearances} مباراة</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
