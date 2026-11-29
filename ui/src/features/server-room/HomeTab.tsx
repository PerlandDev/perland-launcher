import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { GoalView, PackageView, ServerSiteView } from '../../ipc/schema';
import { useServerNews } from '../../state/queries';
import { navigate } from '../../state/route';
import { Button } from '../../ui/Button';
import { Calendar, Megaphone } from '../../ui/Icon';
import { Meter } from '../../ui/Meter';
import { parseNewsTime } from '../news/newsRules';
import { countdownWords, useMinuteNow } from './countdown';
import { eventWords, roomEvents } from './roomEvents';
import { splitOwnerText } from './ownerText';
import { PackageArt, Price } from './storeParts';

/** Events and news posts Home shows before "everything is on Events & news". */
const EVENTS_SHOWN = 2;
const NEWS_SHOWN = 3;

/** The package Home features: the page's pick, else the first the store marks featured. */
function featuredPackage(site: ServerSiteView): PackageView | null {
  return site.packages.find((p) => p.id === site.page.featuredPackageId) ?? site.packages.find((p) => p.featured) ?? null;
}

/** The Room's Home tab (C1): the featured package, what's coming up, the latest news, and beside them Play (the screen's
 *  one lit key) over the community goal. A section with nothing to show is left out. */
export function HomeTab({ invite, site, hasInstance, onPlay }: { invite: string; site: ServerSiteView; hasInstance: boolean; onPlay: () => void }) {
  const { t, i18n } = useTranslation();
  const now = useMinuteNow();
  const news = useServerNews(invite, true);
  const comingId = useId();
  const newsId = useId();
  const page = site.page;
  const lang = page.language ?? undefined;
  const featured = featuredPackage(site);
  const notes = page.announcements.filter((a) => !a.isEvent && a.text.trim());
  const posts = news.data?.posts ?? [];
  const events = roomEvents(page, posts, now).slice(0, EVENTS_SHOWN);
  const latest = posts.filter((p) => p.type !== 'event').slice(0, NEWS_SHOWN);
  const toEvents = () => navigate({ name: 'server-room', invite, tab: 'events' });
  const date = new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' });
  return (
    <div className="room-home">
      <div className="room-home-main">
        {notes.length > 0 && (
          <ul className="room-notes" aria-label={t('serverRoom.home.notes')}>
            {notes.map((note, i) => (
              <li key={i} className="room-note">
                <Megaphone aria-hidden />
                <span lang={lang}>{note.text}</span>
              </li>
            ))}
          </ul>
        )}
        {featured && (
          <section className="panel room-featured" aria-label={t('serverRoom.home.featured')}>
            <PackageArt invite={invite} pkg={featured} />
            <div className="min-w-0">
              <p className="room-featured-by">{t('serverRoom.home.featured')}</p>
              <h2 className="room-featured-name" lang={lang}>
                {featured.name}
              </h2>
              <div className="room-featured-line">
                <Price pkg={featured} lang={i18n.language} />
                {firstLine(featured.description) && (
                  <span className="room-featured-text" lang={lang}>
                    {firstLine(featured.description)}
                  </span>
                )}
              </div>
            </div>
            <Button
              aria-label={t('serverRoom.store.seePackageNamed', { name: featured.name })}
              onClick={() => navigate({ name: 'server-room', invite, tab: 'store', packageId: featured.id })}
            >
              {t('serverRoom.store.seePackage')}
            </Button>
          </section>
        )}
        {events.length > 0 && (
          <section aria-labelledby={comingId} className="room-section">
            <h2 id={comingId} className="room-h2 room-h2-icon">
              <Calendar aria-hidden />
              {t('serverRoom.home.comingUp')}
            </h2>
            <ul className="room-coming">
              {events.map((event) => {
                const words = eventWords(event, now, t, i18n.language);
                // Home reads like the mockup: "Today 8:00 PM · in 2 h 14 min"; an ending one keeps "Ends in …".
                const left = event.state === 'soon' ? countdownWords(now, new Date(event.at), t) : words.countdown;
                return (
                  <li key={event.key} className="panel room-event">
                    <b className="room-event-title" lang={event.fromPage ? lang : undefined}>
                      {event.title}
                    </b>
                    <span className="room-event-when tabular" aria-live="polite">
                      {words.when} · {left}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {latest.length > 0 && (
          <section aria-labelledby={newsId} className="room-section">
            <h2 id={newsId} className="room-h2 room-h2-icon">
              <Megaphone aria-hidden />
              {t('serverRoom.home.news')}
            </h2>
            <ul className="room-news-lines">
              {latest.map((post) => {
                const created = parseNewsTime(post.createdAt);
                return (
                  <li key={post.id}>
                    <b>{post.type === 'modpack' ? t('news.modpack.title') : post.title}</b>
                    {created !== null && <span className="tabular"> · {date.format(created)}</span>}
                  </li>
                );
              })}
            </ul>
            <div>
              <Button variant="ghost" onClick={toEvents}>
                {t('serverRoom.home.allNews')}
              </Button>
            </div>
          </section>
        )}
      </div>
      <aside className="room-home-side">
        <div className="room-play">
          <button type="button" className="play" data-state="idle" onClick={onPlay}>
            {t('play.play')}
          </button>
          <span className="room-play-hint">{hasInstance ? t('serverRoom.home.playHint', { server: site.name }) : t('serverRoom.home.addHint', { server: site.name })}</span>
        </div>
        {page.goal && <GoalPanel goal={page.goal} lang={lang} />}
      </aside>
    </div>
  );
}

/** The community goal: its title and text (owner text), the blue block meter and the percent in words. The page gives a
 *  percent only, never the money. */
export function GoalPanel({ goal, lang }: { goal: GoalView; lang: string | undefined }) {
  const { t, i18n } = useTranslation();
  const percent = Math.max(0, Math.round(goal.percent));
  const words = t('serverRoom.goal.percent', { percent: new Intl.NumberFormat(i18n.language, { style: 'percent' }).format(percent / 100) });
  const title = goal.title.trim() || t('serverRoom.goal.title');
  return (
    <section className="panel room-goal" aria-label={t('serverRoom.goal.title')}>
      <h2 className="room-h3">{t('serverRoom.goal.title')}</h2>
      {goal.title.trim() && (
        <p className="room-goal-title" lang={lang}>
          {goal.title}
        </p>
      )}
      {goal.text.trim() && (
        <p className="room-goal-text" lang={lang}>
          {goal.text}
        </p>
      )}
      <Meter value={Math.min(percent, 100) / 100} label={t('serverRoom.goal.label', { title })} channel />
      <p className="room-goal-percent tabular">{words}</p>
    </section>
  );
}

/** The first line of a package's description, without a list marker. */
function firstLine(text: string): string | null {
  const { paragraphs, items } = splitOwnerText(text);
  return paragraphs[0] ?? items[0] ?? null;
}
