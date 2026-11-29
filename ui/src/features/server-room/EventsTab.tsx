import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { NewsPostView, RoomPageView } from '../../ipc/schema';
import { useServerNews } from '../../state/queries';
import { Button } from '../../ui/Button';
import { Clock } from '../../ui/Icon';
import { NewsDialog } from '../news/NewsDialog';
import { modpackSummary, parseNewsTime } from '../news/newsRules';
import { useMinuteNow } from './countdown';
import { eventWords, roomEvents } from './roomEvents';

/** Events & news (C6): the server's news, newest first, beside its events with their times in the player's zone and
 *  their countdowns in words. The next event is ringed in the server's colour. Nothing here lights. */
export function EventsTab({ invite, name, page }: { invite: string; name: string; page: RoomPageView }) {
  const { t, i18n } = useTranslation();
  const now = useMinuteNow();
  const news = useServerNews(invite, true);
  const [allNews, setAllNews] = useState(false);
  const newsId = useId();
  const eventsId = useId();
  const posts = news.data?.posts ?? [];
  const articles = posts.filter((p) => p.type !== 'event');
  const events = roomEvents(page, posts, now);
  const lang = page.language ?? undefined;
  return (
    <div className="room-events">
      <section aria-labelledby={newsId} className="room-section">
        <h2 id={newsId} className="room-h2">
          {t('serverRoom.events.news')}
        </h2>
        {articles.length === 0 ? (
          news.isPending ? null : (
            <p className="room-empty">{t('serverRoom.events.noNews')}</p>
          )
        ) : (
          articles.map((post) => <Article key={post.id} post={post} />)
        )}
        {news.data?.nextBefore && (
          <div>
            <Button onClick={() => setAllNews(true)}>{t('serverRoom.events.olderNews')}</Button>
          </div>
        )}
      </section>
      <section aria-labelledby={eventsId} className="room-section">
        <h2 id={eventsId} className="room-h2">
          {t('serverRoom.events.events')}
        </h2>
        {events.length === 0 ? (
          news.isPending ? null : (
            <p className="room-empty">{t('serverRoom.events.noEvents')}</p>
          )
        ) : (
          <ul className="room-event-list">
            {events.map((event, index) => {
              const words = eventWords(event, now, t, i18n.language);
              return (
                <li key={event.key} className="panel room-event" data-next={index === 0 ? '' : undefined}>
                  <b className="room-event-title" lang={event.fromPage ? lang : undefined}>
                    {event.title}
                  </b>
                  <span className="room-event-when tabular">{words.when}</span>
                  <span className="room-event-countdown tabular" aria-live="polite">
                    <Clock aria-hidden />
                    <span>{words.countdown}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="room-zone">{t('serverRoom.events.zone')}</p>
      </section>
      <NewsDialog invite={invite} name={name} open={allNews} onClose={() => setAllNews(false)} />
    </div>
  );
}

/** One news post: title, the day it was posted, and its text (plain text, line breaks kept). */
function Article({ post }: { post: NewsPostView }) {
  const { t, i18n } = useTranslation();
  const created = parseNewsTime(post.createdAt);
  return (
    <article className="panel room-article">
      <div className="room-article-head">
        <h3 className="room-h3">{post.type === 'modpack' ? t('news.modpack.title') : post.title}</h3>
        {created !== null && (
          <span className="room-article-date tabular">{new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' }).format(created)}</span>
        )}
      </div>
      {post.type === 'modpack' ? (
        <p className="room-article-body">{modpackSummary(post.modpack, t)}</p>
      ) : (
        post.body && <p className="room-article-body">{post.body}</p>
      )}
    </article>
  );
}
