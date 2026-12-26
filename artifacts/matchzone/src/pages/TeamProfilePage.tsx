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
  Target,
  TrendingUp,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { loadTeamProfile, type TeamPlayerProfile, type TeamProfileData } from '@/lib/api';
import { resolveTeamLogo } from '@/lib/competitions-map';

type ProfileTab = 'overview' | 'squad' | 'matches' | 'news';
type PosFilter = 'ALL' | 'G' | 'D' | 'M' | 'F';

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

export default function TeamProfilePage() {
  const [, setLocation] = useLocation();
  const searchString = useSearch();
  const query = useMemo(() => new URLSearchParams(searchString), [searchString]);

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
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [posFilter, setPosFilter] = useState<PosFilter>('ALL');
  const [sortBy, setSortBy] = useState<'goals' | 'appearances' | 'jersey'>('goals');

  useEffect(() => {
    if (!teamName && !teamId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setActiveTab('overview');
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
      <div className="page-frame" dir="rtl" style={{ paddingTop: 28, paddingBottom: 60 }}>
        <div className="skeleton" style={{ width: 120, height: 34, marginBottom: 20, borderRadius: 10 }} />
        <div className="skeleton" style={{ width: '100%', height: 190, borderRadius: 20, marginBottom: 20 }} />
        <div className="skeleton" style={{ width: '100%', height: 320, borderRadius: 18 }} />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="page-frame" dir="rtl" style={{ paddingTop: 40, paddingBottom: 80, textAlign: 'center' }}>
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

  const { team, statistics: st, topScorers, squad, upcomingMatches, recentMatches, news } = profile;
  const displayLogo = resolveTeamLogo(team.arabicName || team.name, team.logo, team.id);
  const accent = team.color && /^#[0-9a-f]{3,6}$/i.test(team.color) ? team.color : '#10b981';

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
            border: `2px solid ${accent}44`,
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
                  background: `${accent}22`,
                  color: 'hsl(var(--primary))',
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

      {/* Player Stats Strip */}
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

  return (
    <div className="page-frame" dir="rtl" style={{ paddingTop: 20, paddingBottom: 70 }}>
      {/* Top Back Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <button
          onClick={() => window.history.back()}
          className="btn btn-secondary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
          data-testid="btn-team-back"
        >
          <ArrowRight size={15} /> العودة
        </button>
        {team.leagueName && (
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              padding: '6px 12px',
              borderRadius: 999,
              background: 'hsl(var(--card))',
              border: '1px solid hsl(var(--border))',
            }}
          >
            {team.leagueName}
          </span>
        )}
      </div>

      {/* Hero Club / National Team Banner */}
      <section
        style={{
          borderRadius: 22,
          padding: '24px 22px',
          background: `linear-gradient(135deg, ${accent}22 0%, hsl(var(--card)) 60%)`,
          border: '1px solid hsl(var(--border))',
          marginBottom: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
          <div
            style={{
              width: 88,
              height: 88,
              borderRadius: 20,
              background: 'hsl(var(--background))',
              border: `2px solid ${accent}44`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 10,
              flexShrink: 0,
            }}
          >
            <img
              src={displayLogo}
              alt={team.arabicName}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = resolveTeamLogo(team.name);
              }}
            />
          </div>

          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(16,185,129,0.16)',
                  color: '#10b981',
                }}
              >
                {team.isNationalTeam ? 'منتخب وطني' : 'نادي كرة قدم'}
              </span>
              {team.standingSummary && (
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '3px 10px',
                    borderRadius: 999,
                    background: 'hsl(var(--muted))',
                  }}
                >
                  🏆 {team.standingSummary}
                </span>
              )}
            </div>

            <h1 style={{ fontSize: 'clamp(22px, 3vw, 32px)', fontWeight: 900, margin: 0, lineHeight: 1.2 }}>
              {team.arabicName}
            </h1>
            {team.name && team.name !== team.arabicName && (
              <div style={{ fontSize: 13.5, color: 'hsl(var(--muted-foreground))', marginTop: 2 }}>{team.name}</div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginTop: 12, fontSize: 13, color: 'hsl(var(--muted-foreground))' }}>
              {team.coachName && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <User size={14} /> المدرب: <strong style={{ color: 'hsl(var(--foreground))' }}>{team.coachName}</strong>
                </span>
              )}
              {team.venueName && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <MapPin size={14} /> الملعب: <strong style={{ color: 'hsl(var(--foreground))' }}>{team.venueName}</strong>
                </span>
              )}
              {squad.length > 0 && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Users size={14} /> التشكيلة: <strong style={{ color: 'hsl(var(--foreground))' }}>{squad.length} لاعب</strong>
                </span>
              )}
            </div>
          </div>

          {/* Last 5 Form */}
          {st.form.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: 'hsl(var(--muted-foreground))' }}>
                آخر {st.form.length} مباريات
              </span>
              <div style={{ display: 'flex', gap: 5, direction: 'ltr' }}>
                {st.form.map((res, idx) => (
                  <span
                    key={idx}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 12,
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

        {/* Season KPI Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(95px, 1fr))',
            gap: 10,
            marginTop: 20,
          }}
        >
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
            <div
              key={idx}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: 'hsl(var(--background) / 0.72)',
                border: '1px solid hsl(var(--border))',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 11.5, color: 'hsl(var(--muted-foreground))' }}>{k.label}</div>
              <div style={{ fontSize: 18, fontWeight: 900, marginTop: 2, color: k.color }} dir="ltr">
                {k.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
        {[
          { id: 'overview', label: 'نظرة شاملة والإحصائيات', icon: BarChart3 },
          { id: 'squad', label: `قائمة اللاعبين (${squad.length})`, icon: Users },
          { id: 'matches', label: `المباريات الـ 5 القادمة (${upcomingMatches.length})`, icon: Calendar },
          { id: 'news', label: `أخبار الفريق (${news.length})`, icon: Newspaper },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              className={`filter-chip ${active ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id as ProfileTab)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '9px 16px' }}
              data-testid={`tab-team-${tab.id}`}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & FULL STATS */}
      {activeTab === 'overview' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 18 }}>
          {/* Next 5 Upcoming Matches Preview */}
          <div className="info-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                <Calendar size={17} style={{ color: '#10b981' }} /> المباريات الـ 5 القادمة
              </h3>
              <button
                onClick={() => setActiveTab('matches')}
                style={{ fontSize: 12, fontWeight: 700, color: '#10b981', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                عرض الكل
              </button>
            </div>
            {upcomingMatches.length === 0 ? (
              <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13.5 }}>لا توجد مباريات مجدولة قادمة حالياً.</p>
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
                        {m.competitionName} • {m.date} • <span dir="ltr">{m.timeMorocco}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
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

          {/* Top Scorers & Extended Team Stats */}
          <div className="info-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                <Target size={17} style={{ color: '#10b981' }} /> هدافو الفريق وإحصائيات الموسم
              </h3>
              <button
                onClick={() => setActiveTab('squad')}
                style={{ fontSize: 12, fontWeight: 700, color: '#10b981', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                القائمة الكاملة
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16 }}>
              <div style={{ padding: 10, borderRadius: 10, background: 'hsl(var(--muted) / 0.45)', textAlign: 'center' }}>
                <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>معدل الأهداف/مباراة</div>
                <div style={{ fontSize: 16, fontWeight: 900, color: '#10b981' }}>{st.avgGoalsFor}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: 'hsl(var(--muted) / 0.45)', textAlign: 'center' }}>
                <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>التسديدات (على المرمى)</div>
                <div style={{ fontSize: 16, fontWeight: 900 }}>
                  {st.totalShots} ({st.shotsOnTarget})
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: 'hsl(var(--muted) / 0.45)', textAlign: 'center' }}>
                <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>التمريرات الحاسمة</div>
                <div style={{ fontSize: 16, fontWeight: 900 }}>{st.totalAssists}</div>
              </div>
            </div>

            {topScorers.length === 0 ? (
              <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>تتوفر إحصائيات التهديف التفصيلية في تبويب قائمة اللاعبين.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {topScorers.slice(0, 6).map((p, idx) => (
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

          {/* Latest News Snippet */}
          <div className="info-card" style={{ gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                <Flame size={17} style={{ color: '#10b981' }} /> آخر أخبار {team.arabicName}
              </h3>
              <button
                onClick={() => setActiveTab('news')}
                style={{ fontSize: 12, fontWeight: 700, color: '#10b981', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                جميع الأخبار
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
      )}

      {/* TAB 2: FULL SQUAD WITH PHOTOS & GOALS */}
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
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>لا توجد قائمة لاعبين متاحة حالياً لهذا الفريق.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 12 }}>
              {filteredSquad.map(renderPlayerCard)}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: NEXT 5 UPCOMING & RECENT 5 MATCHES */}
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
                      <span>{m.competitionName}</span>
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
                      <span>{m.competitionName}</span>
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

      {/* TAB 4: TEAM NEWS */}
      {activeTab === 'news' && (
        <div className="info-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Newspaper size={18} style={{ color: '#10b981' }} /> أخبار وتقارير {team.arabicName}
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
                      style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 10 }}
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
    </div>
  );
}
