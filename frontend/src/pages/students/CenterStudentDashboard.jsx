import React, { useEffect, useState } from 'react';
import { Button, Table, Tooltip } from 'antd';
import {
  Award, BookOpen, CalendarClock, CheckCircle2, Download, FileText, Megaphone, NotebookPen,
  MessagesSquare, Sparkles, Trophy, Gamepad2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { getStudentDashboard } from "../../services/users.service";
import axios from '../../api/axiosClient';
import { getCurrentUser } from '../../api/auth';
import MyBooks from '../../components/books/MyBooks';
import CertificateModal from '../../components/CertificateModal';
import { ASSET_BASE_URL } from '../../api/config';
import { EXAMS_ENABLED } from '../../constants/features';
import { DashCard, DashColumns, DashEmpty, DashHero, DashSkeleton, QuickActions, StatGrid, useDateFormat } from '../../components/panel/Dash';
import { formatTime } from '../../utils/format';
import { addDays, schoolClock } from '../../utils/schedule';

const ATTENDANCE_MARK = {
  present: { label: '✓', cls: 'dash-pill--good' },
  absent: { label: '✗', cls: 'dash-pill--bad' },
  late: { label: 'L', cls: 'dash-pill--warn' },
};

// `school` swaps the wording for school students (class, homeroom teacher, school timetable).
const CenterStudentDashboard = ({ school = false }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const fmt = useDateFormat();
  const currentUser = getCurrentUser();

  const [dashboardData, setDashboardData] = useState(null);
  const [gamificationStats, setGamificationStats] = useState({ streak_days: currentUser?.streak_days || 0 });
  const [announcements, setAnnouncements] = useState([]);
  const [activeLeaderboard, setActiveLeaderboard] = useState(null);
  const [leaderboardRankings, setLeaderboardRankings] = useState([]);
  const [certificates, setCertificates] = useState([]);
  const [attendanceHistory, setAttendanceHistory] = useState({ dates: [], groups: [] });
  const [loading, setLoading] = useState(true);
  const [selectedCert, setSelectedCert] = useState(null);

  const greeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return t('good_morning', 'Good morning');
    if (hour < 18) return t('good_afternoon', 'Good afternoon');
    return t('good_evening', 'Good evening');
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setDashboardData(await getStudentDashboard());
        // The widgets below are optional: each one fails on its own without breaking the page
        const [ann, stats, history, attendance] = await Promise.all([
          axios.get('/announcements').catch(() => null),
          axios.get('/gamification/stats').catch(() => null),
          currentUser?.id ? axios.get(`/leaderboards/students/${currentUser.id}/history`).catch(() => null) : null,
          axios.get('/student/attendance/history').catch(() => null),
        ]);
        if (Array.isArray(ann?.data)) setAnnouncements(ann.data);
        if (stats?.data) setGamificationStats(stats.data);
        if (history?.data) setCertificates(history.data.history || []);
        if (attendance?.data) setAttendanceHistory(attendance.data);
      } catch (error) {
        console.error('Error fetching dashboard:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [currentUser?.id]);

  useEffect(() => {
    const groupId = dashboardData?.enrolled_groups?.[0]?.id;
    if (!groupId) return;
    axios.get(`/leaderboards/events/active/${groupId}`)
      .then(({ data }) => {
        if (data?.event) {
          setActiveLeaderboard(data.event);
          setLeaderboardRankings(data.rankings || []);
        }
      })
      .catch(() => { /* no active competition */ });
  }, [dashboardData]);

  if (loading) return <DashSkeleton />;

  const {
    enrolled_groups = [],
    school_class = null,
    upcoming_lessons = [],
    recent_materials = [],
    gradebooks = [],
    stats = {},
  } = dashboardData || {};
  // A school student's "Mening sinfim" is their class (sinf); centers list the student's groups
  const myCourses = school && school_class
    ? [{ ...school_class, id: `class-${school_class.id}`, isClass: true }, ...enrolled_groups]
    : enrolled_groups;
  const isNewLearner = myCourses.length === 0;

  return (
    <div>
      <DashHero
        eyebrow={fmt(null, { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`${greeting()}, ${currentUser?.first_name || ''}!`}
        sub={t('ui.ai.tutorSub')}
        facts={[
          { label: t('ui.common.davomiylik'), value: `${gamificationStats.streak_days || 0} ${t('ui.common.kun')}` },
          { label: t('ui.centerStudentDashboard.kelgusi_darslar'), value: upcoming_lessons.length },
        ]}
        actions={<>
          <Button type="primary" icon={<Sparkles size={16} />} onClick={() => navigate('/student/ai')}>{t('pub.panel.ai.tutor')}</Button>
          <Button icon={<BookOpen size={16} />} onClick={() => navigate('/student/courses')}>{t('menu.courses')}</Button>
        </>}
      />

      <StatGrid items={[
        { label: t('student_attendance', 'Davomat'), value: `${stats.attendance_rate || 0}%`, icon: CheckCircle2 },
        { label: t('course_completion', "O'zlashtirish"), value: `${stats.completion_rate || 0}%`, icon: Trophy },
        { label: t('menu.courses'), value: myCourses.length, icon: BookOpen, to: '/student/courses' },
        { label: t('ui.common.mening_yutuqlarim'), value: certificates.length, icon: Award },
      ]} />

      <DashColumns
        main={<>
          {announcements.length > 0 && (
            <DashCard title={t('ui.common.elonlar')} extra={<Megaphone size={18} color="var(--pn-indigo)" aria-hidden="true" />}>
              <div className="dash-notes">
                {announcements.slice(0, 3).map((a) => (
                  <article key={a.id} className="dash-note">
                    <time>{fmt(a.created_at, { day: 'numeric', month: 'short' })}{a.author_name ? ` · ${a.author_name}` : ''}</time>
                    <strong>{a.title}</strong>
                    <p>{a.content}</p>
                  </article>
                ))}
              </div>
            </DashCard>
          )}

          <DashCard title={school ? t('ui.schoolStudentDashboard.mening_sinfim') : t('ui.centerStudentDashboard.organishda_davom_eting')} flush={!isNewLearner}
            action={!isNewLearner && !school ? { label: t('ui.common.barchasini_korish'), to: '/student/courses' } : null}>
            {isNewLearner ? (
              <DashEmpty icon={BookOpen}
                title={school ? t('ui.schoolStudentDashboard.siz_hech_qaysi_sinfga_biriktirilmagansiz') : t('ui.centerStudentDashboard.kurslaringiz_yoq')}
                sub={school ? t('ui.schoolStudentDashboard.sinfingizga_qoshilish_uchun_maktab_mamuriyatiga') : t('ui.centerStudentDashboard.yangi_kurslarga_yozilish_uchun_administratorga')} />
            ) : (
              <ul className="dash-list">
                {myCourses.map((course) => (
                  <li key={course.id} className="dash-row" style={{ cursor: course.isClass ? 'default' : 'pointer' }}
                    onClick={course.isClass ? undefined : () => navigate('/student/courses')}>
                    <span className="dash-row__icon"><BookOpen size={18} aria-hidden="true" /></span>
                    <div className="dash-row__main">
                      <strong>{course.name}</strong>
                      <span>{course.isClass
                        ? [course.teacher_name && `${t('ui.schoolStudentDashboard.sinf_rahbari')} ${course.teacher_name}`, `${course.current_students} ${t('ui.common.oquvchi').toLowerCase()}`].filter(Boolean).join(' · ')
                        : [course.subject_name, course.teacher_name].filter(Boolean).join(' · ')}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </DashCard>

          {attendanceHistory.groups?.length > 0 && (
            <DashCard title={t('ui.common.davomat_tarixi')} flush>
              <Table
                columns={[
                  { title: t('ui.common.guruh_nomi'), dataIndex: 'group_name', key: 'group_name', width: 200, fixed: 'left', render: (text) => <strong>{text}</strong> },
                  ...(attendanceHistory.dates || []).map((dateStr) => ({
                    title: fmt(dateStr, { day: '2-digit', month: '2-digit' }),
                    dataIndex: ['attendance', dateStr],
                    key: dateStr,
                    align: 'center',
                    width: 70,
                    render: (status) => ATTENDANCE_MARK[status]
                      ? <span className={`dash-pill ${ATTENDANCE_MARK[status].cls}`}>{ATTENDANCE_MARK[status].label}</span>
                      : <span style={{ color: 'var(--pn-faint)' }}>—</span>,
                  })),
                ]}
                dataSource={attendanceHistory.groups}
                rowKey="group_id"
                pagination={false}
                scroll={{ x: 'max-content' }}
                size="small"
              />
            </DashCard>
          )}

          {!isNewLearner && (
            <DashCard title={t('ui.common.songgi_materiallar')} flush={recent_materials.length > 0}>
              {recent_materials.length > 0 ? (
                <ul className="dash-list">
                  {recent_materials.map((m) => (
                    <li key={m.id} className="dash-row">
                      <span className="dash-row__icon"><FileText size={18} aria-hidden="true" /></span>
                      <div className="dash-row__main">
                        <strong>{m.title}</strong>
                        <span>{[m.group_name, fmt(m.created_at, { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}</span>
                      </div>
                      <Tooltip title={t('ui.common.yuklab_olish')}>
                        <Button className="dash-row__action" shape="circle" icon={<Download size={15} />} disabled={!m.file_path} target="_blank"
                          aria-label={t('ui.common.yuklab_olish')}
                          href={m.file_path ? `${ASSET_BASE_URL}/${m.file_path.split('/').map(encodeURIComponent).join('/')}` : undefined} />
                      </Tooltip>
                    </li>
                  ))}
                </ul>
              ) : (
                <DashEmpty icon={FileText} title={t('ui.common.yangi_materiallar_yoq')} />
              )}
            </DashCard>
          )}

          {!isNewLearner && <div className="dash-card"><MyBooks /></div>}

          {EXAMS_ENABLED && gradebooks.map((gb) => (
            <DashCard key={gb.level_id} title={<><NotebookPen size={17} style={{ verticalAlign: -3, marginRight: 8 }} aria-hidden="true" />{gb.level_title}</>}
              extra={<span className={`dash-pill ${gb.is_passing ? 'dash-pill--good' : 'dash-pill--bad'}`}>{gb.student_score_percentage}% · {t('ui.common.otish_bali')} {gb.passing_percentage}%</span>} flush>
              <Table
                dataSource={gb.exams}
                rowKey="exam_title"
                pagination={false}
                size="small"
                scroll={{ x: "max-content" }}
                columns={[
                  { title: t('ui.common.imtihon'), dataIndex: 'exam_title', key: 'exam_title', render: (text) => <strong>{text}</strong> },
                  { title: t('ui.common.sana'), dataIndex: 'date', key: 'date' },
                  { title: 'Max', dataIndex: 'max_score', key: 'max_score', width: 80 },
                  {
                    title: t('ui.common.ball_2'), dataIndex: 'score', key: 'score', width: 100,
                    render: (score) => (score !== null ? <strong>{score}</strong> : <span className="dash-pill dash-pill--warn">{t('ui.common.kutilmoqda')}</span>),
                  },
                  { title: t('ui.common.izoh'), dataIndex: 'comment', key: 'comment', render: (text) => <span style={{ color: 'var(--pn-muted)' }}>{text}</span> },
                ]}
              />
            </DashCard>
          ))}
        </>}
        side={<>
          <DashCard title={school ? t('ui.schoolStudentDashboard.maktab_jadvali') : t('ui.centerStudentDashboard.kelgusi_darslar')} flush={upcoming_lessons.length > 0}>
            {upcoming_lessons.length > 0 ? (
              <ul className="dash-list">
                {upcoming_lessons.map((l) => {
                  // lesson_date is the center's local date and time ("2026-12-12T16:25:00"), compared with the center's clock
                  const date = String(l.lesson_date).slice(0, 10);
                  const today = schoolClock().date;
                  const day = l.in_progress
                    ? t('ui.common.hozir')
                    : date === today ? t('ui.common.bugun') : date === addDays(today, 1) ? t('ui.common.ertaga') : dayjs(date).format('DD.MM');
                  const time = formatTime(l.start_time || String(l.lesson_date).slice(11, 16)) || '—';
                  return (
                    <li key={l.id} className="dash-row">
                      <div className="dash-row__lead" style={{ width: 64 }}>
                        {time}
                        {/* The lesson under way right now reads "HOZIR" in green */}
                        <div style={{ fontFamily: 'var(--pn-font)', fontSize: 11, fontWeight: 800, color: l.in_progress ? 'var(--pn-green, #16A34A)' : 'var(--pn-indigo)', textTransform: 'uppercase' }}>{day}</div>
                      </div>
                      <div className="dash-row__main">
                        <strong>{l.title}</strong>
                        <span>{[l.group_name, l.teacher_name].filter(Boolean).join(' · ')}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <DashEmpty icon={CalendarClock} title={school ? t('ui.schoolStudentDashboard.dars_jadvali_yoq') : t('ui.centerStudentDashboard.darslar_yoq')} />
            )}
          </DashCard>

          <DashCard title={t('teacher.quick_actions')}>
            <QuickActions items={[
              { icon: Sparkles, label: t('pub.panel.ai.tutor'), to: '/student/ai' },
              ...(EXAMS_ENABLED ? [{ icon: FileText, label: t('menu.exams'), to: '/student/exams' }] : []),
              { icon: Gamepad2, label: t('menu.games'), to: '/student/games' },
              { icon: MessagesSquare, label: t('messages'), to: '/student/chat' },
            ]} />
          </DashCard>

          <DashCard title={t('ui.common.guruh_reytingi')} flush={!!activeLeaderboard}>
            {activeLeaderboard ? (
              <ul className="dash-list">
                {leaderboardRankings.map((rank) => {
                  const isMe = rank.student_id === currentUser?.id;
                  return (
                    <li key={rank.student_id} className="dash-row" style={isMe ? { background: 'var(--pn-indigo-tint)' } : undefined}>
                      <span className={`dash-pill ${rank.rank <= 3 ? 'dash-pill--warn' : 'dash-pill--muted'}`}>{rank.rank}</span>
                      <div className="dash-row__main"><strong>{rank.first_name} {rank.last_name}</strong></div>
                      <span className="dash-row__end">{rank.total_points}</span>
                    </li>
                  );
                })}
                <li className="dash-row"><span className="dash-row__end">{t('ui.common.tugash_vaqti')}: {fmt(activeLeaderboard.end_date, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></li>
              </ul>
            ) : (
              <DashEmpty icon={Trophy} title={t('ui.common.reyting_mavjud_emas')} />
            )}
          </DashCard>

          <DashCard title={t('ui.common.mening_yutuqlarim')} flush={certificates.length > 0}>
            {certificates.length > 0 ? (
              <ul className="dash-list">
                {certificates.slice(0, 3).map((cert) => (
                  <li key={cert.event_id} className="dash-row" style={{ cursor: 'pointer' }} onClick={() => setSelectedCert(cert)}>
                    <span className="dash-row__icon" style={{ background: 'var(--pn-amber-tint)', color: '#A15C00' }}><Award size={18} aria-hidden="true" /></span>
                    <div className="dash-row__main">
                      <strong>{cert.rank}{t('ui.common.orinchi')}</strong>
                      <span>{[cert.group_name, `${cert.total_points} ${t('ui.common.ball')}`].filter(Boolean).join(' · ')}</span>
                    </div>
                    <span className="dash-link">{t('ui.common.korish')}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <DashEmpty icon={Award} title={t('ui.common.hali_yutuqlar_yoq')} sub={t('ui.common.oqituvchi_musobaqalari_yakun_topganda_sertifikatingiz')} />
            )}
          </DashCard>
        </>}
      />

      <CertificateModal
        open={!!selectedCert}
        onClose={() => setSelectedCert(null)}
        cert={selectedCert}
        studentName={`${currentUser?.first_name || ''} ${currentUser?.last_name || ''}`}
      />
    </div>
  );
};

export default CenterStudentDashboard;
