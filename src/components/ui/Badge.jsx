import { CircleCheck, Info, TriangleAlert, OctagonAlert, GraduationCap, Eye, Mail, MailX, Clock, CloudOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// Every variant carries an icon (or a dot) and a text label, so status is never shown by colour alone.
const VARIANTS = {
  normal: { tone: 'normal', Icon: CircleCheck },
  attention: { tone: 'attention', Icon: Info },
  alert: { tone: 'alert', Icon: TriangleAlert },
  learning: { tone: 'info', Icon: GraduationCap },
  low: { tone: 'info', Icon: Info },
  medium: { tone: 'attention', Icon: TriangleAlert },
  high: { tone: 'alert', Icon: OctagonAlert },
  new: { tone: 'info', dot: true },
  acknowledged: { tone: 'neutral', Icon: Eye },
  resolved: { tone: 'normal', Icon: CircleCheck },
  online: { tone: 'normal', dot: true },
  offline: { tone: 'neutral', dot: true },
  emailSent: { tone: 'normal', Icon: Mail },
  emailHeld: { tone: 'attention', Icon: Clock },
  emailLimited: { tone: 'neutral', Icon: MailX },
  queued: { tone: 'neutral', Icon: CloudOff },
};

export default function Badge({ variant, children, className = '' }) {
  const { t } = useTranslation();
  const { tone, Icon, dot } = VARIANTS[variant] ?? VARIANTS.normal;
  return (
    <span className={['badge', `badge--${tone}`, className].filter(Boolean).join(' ')}>
      {dot ? <span className="badge__dot" aria-hidden="true" /> : <Icon className="badge__icon" aria-hidden="true" />}
      {children ?? t(`status.${variant}`)}
    </span>
  );
}
