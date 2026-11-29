import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { commands } from '../../ipc/commands';
import type { ServerSiteView } from '../../ipc/schema';
import { pushError } from '../../state/toasts';
import { ExternalLink, Users } from '../../ui/Icon';
import { parseNewsTime } from '../news/newsRules';
import { useMinuteNow } from './countdown';
import { GoalPanel } from './HomeTab';
import { splitOwnerText } from './ownerText';

/** Community: the server's rules and questions, and beside them its Discord (with its host shown), the community goal, the
 *  month's top supporters and the latest purchases: the same names the play site shows. Owner text is text only. */
export function CommunityTab({ site }: { site: ServerSiteView }) {
  const { t } = useTranslation();
  const page = site.page;
  const lang = page.language ?? undefined;
  const rulesId = useId();
  const faqId = useId();
  const rules = page.rules.filter((r) => r.trim());
  const faq = page.faq.filter((f) => f.question.trim());
  const empty = rules.length === 0 && faq.length === 0 && !page.discord && !page.goal && page.supporters.length === 0 && page.recent.length === 0;
  if (empty) return <p className="room-empty">{t('serverRoom.community.empty', { server: site.name })}</p>;
  return (
    <div className="room-community">
      <div className="room-community-main">
        {rules.length > 0 && (
          <section aria-labelledby={rulesId} className="room-section">
            <h2 id={rulesId} className="room-h2">
              {t('serverRoom.community.rules')}
            </h2>
            <ol className="panel room-rules">
              {rules.map((rule, i) => (
                <li key={i} lang={lang}>
                  {rule}
                </li>
              ))}
            </ol>
          </section>
        )}
        {faq.length > 0 && (
          <section aria-labelledby={faqId} className="room-section">
            <h2 id={faqId} className="room-h2">
              {t('serverRoom.community.faq')}
            </h2>
            {faq.map((item, i) => (
              <Answer key={i} question={item.question} answer={item.answer} lang={lang} />
            ))}
          </section>
        )}
      </div>
      <aside className="room-community-side">
        {page.discord && (
          <button
            type="button"
            className="panel room-discord"
            aria-label={t('serverRoom.community.linkLabel', { label: page.discord.label || t('serverRoom.community.discord'), host: page.discord.host })}
            onClick={() => void commands.openLink(page.discord!.url).catch(pushError)}
          >
            <Users aria-hidden className="room-discord-icon" />
            <span className="min-w-0">
              <b lang={lang}>{page.discord.label || t('serverRoom.community.discord')}</b>
              <span className="room-discord-host font-mono">{page.discord.host}</span>
            </span>
            <ExternalLink aria-hidden className="room-discord-out" />
          </button>
        )}
        {page.goal && <GoalPanel goal={page.goal} lang={lang} />}
        {page.supporters.length > 0 && (
          <section className="panel room-names" aria-label={t('serverRoom.community.supporters')}>
            <h2 className="room-h3">{t('serverRoom.community.supporters')}</h2>
            <ol className="room-supporters">
              {page.supporters.map((name, i) => (
                <li key={i}>{name}</li>
              ))}
            </ol>
          </section>
        )}
        {page.recent.length > 0 && <Recent site={site} />}
      </aside>
    </div>
  );
}

/** A question and its answer: paragraphs and `- ` list items, as text. */
function Answer({ question, answer, lang }: { question: string; answer: string; lang: string | undefined }) {
  const { paragraphs, items } = splitOwnerText(answer);
  return (
    <article className="panel room-answer" lang={lang}>
      <h3 className="room-h3">{question}</h3>
      {paragraphs.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {items.length > 0 && (
        <ul className="store-lines">
          {items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** The latest purchases: "Ana got Ember VIP · 2 hours ago". */
function Recent({ site }: { site: ServerSiteView }) {
  const { t, i18n } = useTranslation();
  const now = useMinuteNow();
  const ago = new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' });
  const when = (iso: string) => {
    const at = parseNewsTime(iso);
    if (at === null) return null;
    const minutes = Math.round((at - now.getTime()) / 60_000);
    if (Math.abs(minutes) < 60) return ago.format(minutes, 'minute');
    const hours = Math.round(minutes / 60);
    if (Math.abs(hours) < 24) return ago.format(hours, 'hour');
    return ago.format(Math.round(hours / 24), 'day');
  };
  return (
    <section className="panel room-names" aria-label={t('serverRoom.community.recent')}>
      <h2 className="room-h3">{t('serverRoom.community.recent')}</h2>
      <ul className="room-recent">
        {site.page.recent.map((buy, i) => {
          const at = when(buy.at);
          return (
            <li key={i}>
              <span>{t('serverRoom.community.recentLine', { player: buy.playerName, package: buy.packageName })}</span>
              {at && <span className="room-recent-at tabular">{at}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
