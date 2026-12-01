import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BellOff, CircleCheck, Eye, ThumbsDown, ThumbsUp } from 'lucide-react';
import Banner from '../ui/Banner.jsx';
import Button from '../ui/Button.jsx';
import Card from '../ui/Card.jsx';
import { FieldFrame } from '../ui/Field.jsx';
import Sheet from '../ui/Sheet.jsx';
import { useToast } from '../ui/Toast.jsx';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { dateTime } from '../../lib/format.js';
import { usePresenterActions } from '../presenter/PresenterContext.jsx';
import { useTypeFill } from '../presenter/useTypeFill.js';
import { FEEDBACK_NOTE } from '../presenter/fillData.js';
import { useStore } from '../../store/StoreProvider.jsx';
import './alerts.css';

// Acknowledge, Resolve (optional note), Useful or False alarm with an optional note (D8), Snooze (1 hour, 4 hours, until 6:00 AM).
// Every change goes through alert_patch; offline it waits in the queue and the owner is told so.
export default function AlertActions({ alert, now }) {
  const { t, i18n } = useTranslation('alerts');
  const lng = i18n.language;
  const store = useStore();
  const toast = useToast();
  const typeFill = useTypeFill();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [sheet, setSheet] = useState(null); // 'resolve' | 'snooze'
  const [resolveNote, setResolveNote] = useState('');
  const [feedbackNote, setFeedbackNote] = useState('');

  usePresenterActions('alert-feedback', [{ id: 'feedbackNote', section: 'fill', label: t('presenter:fill.feedbackNote'), onSelect: () => typeFill([{ value: FEEDBACK_NOTE, set: setFeedbackNote }]) }]);

  const resolved = alert.status === 'resolved';
  const snoozed = alert.snoozedUntil != null && alert.snoozedUntil > now && !resolved;

  async function patch(change, doneKey) {
    setBusy(true);
    setError(false);
    try {
      const next = await store.actions.alert_patch(alert.id, change);
      toast.show(t(next.syncState === 'queued' ? 'actions.queued' : doneKey), 'normal');
      return true;
    } catch {
      setError(true);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const resolve = async () => {
    if (await patch({ status: 'resolved', note: resolveNote.trim() || undefined }, 'actions.resolvedDone')) {
      setSheet(null);
      setResolveNote('');
    }
  };
  const snooze = async (option) => {
    if (await patch({ snooze: option }, 'actions.snoozedDone')) setSheet(null);
  };
  const feedback = (label) => patch({ feedback: { label, note: feedbackNote.trim() || undefined } }, 'actions.feedbackDone');

  return (
    <Card className="alert-actions" aria-labelledby="actions-title">
      <h2 id="actions-title" className="alert-detail__title">{t('actions.title')}</h2>
      {error && <Banner variant="alert">{t('actions.error')}</Banner>}
      {!resolved && (
        <div className="alert-actions__row">
          {alert.status === 'new' && <Button icon={Eye} disabled={busy} onClick={() => patch({ status: 'acknowledged' }, 'actions.acknowledgedDone')}>{t('actions.acknowledge')}</Button>}
          <Button variant={alert.status === 'new' ? 'ghost' : 'primary'} icon={CircleCheck} disabled={busy} onClick={() => setSheet('resolve')}>{t('actions.resolve')}</Button>
          <Button variant="ghost" icon={BellOff} disabled={busy} onClick={() => setSheet('snooze')}>{t('actions.snooze')}</Button>
        </div>
      )}
      {snoozed && <p className="alert-actions__note">{t('actions.snoozedUntil', { time: dateTime(alert.snoozedUntil, lng) })}</p>}

      <div className="alert-actions__feedback">
        <FieldFrame label={t('feedback.title')} hint={t('feedback.hint')}>
          {(aria) => (
            <textarea
              className="field__control alert-actions__textarea" rows={2} maxLength={200} value={feedbackNote}
              onChange={(e) => setFeedbackNote(e.target.value)} placeholder={t('feedback.notePlaceholder')} {...aria}
            />
          )}
        </FieldFrame>
        <div className="alert-actions__row">
          <Button variant={alert.feedback === 'useful' ? 'primary' : 'ghost'} icon={ThumbsUp} aria-pressed={alert.feedback === 'useful'} disabled={busy} onClick={() => feedback('useful')}>{t('feedback.useful')}</Button>
          <Button variant={alert.feedback === 'false_alarm' ? 'primary' : 'ghost'} icon={ThumbsDown} aria-pressed={alert.feedback === 'false_alarm'} disabled={busy} onClick={() => feedback('false_alarm')}>{t('feedback.falseAlarm')}</Button>
        </div>
        {alert.feedback && <p className="alert-actions__note" role="status">{t('feedback.saved', { label: t(`feedback.label.${alert.feedback}`) })}</p>}
      </div>

      <Sheet open={sheet === 'resolve'} onClose={() => setSheet(null)} title={t('resolveSheet.title')}>
        <div className="alert-sheet">
          <p>{t('resolveSheet.text')}</p>
          <FieldFrame label={t('resolveSheet.note')}>
            {(aria) => <textarea className="field__control alert-actions__textarea" rows={3} maxLength={200} value={resolveNote} onChange={(e) => setResolveNote(e.target.value)} {...aria} />}
          </FieldFrame>
          {error && <Banner variant="alert">{t('actions.error')}</Banner>}
          <div className="alert-actions__row">
            <Button icon={CircleCheck} disabled={busy} onClick={resolve}>{t('actions.resolve')}</Button>
            <Button variant="ghost" onClick={() => setSheet(null)}>{t('actions.cancel')}</Button>
          </div>
        </div>
      </Sheet>
      <Sheet open={sheet === 'snooze'} onClose={() => setSheet(null)} title={t('snoozeSheet.title')}>
        <div className="alert-sheet">
          <p>{t('snoozeSheet.text')}</p>
          {error && <Banner variant="alert">{t('actions.error')}</Banner>}
          <ul className="alert-sheet__list">
            {T.snoozeOptions.map((o) => (
              <li key={o}><Button variant="ghost" fullWidth disabled={busy} onClick={() => snooze(o)}>{t(`snoozeSheet.options.${o}`)}</Button></li>
            ))}
          </ul>
        </div>
      </Sheet>
    </Card>
  );
}
