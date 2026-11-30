import { Check, Circle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { passwordRules } from '../../lib/validate.js';

// The four password rules as a checklist. Each line has an icon and a word, never colour alone.
export default function PasswordRules({ id, password }) {
  const { t } = useTranslation('auth');
  const met = passwordRules(password);
  return (
    <div className="rules" id={id}>
      <p className="rules__title">{t('rules.title')}</p>
      <ul className="rules__list">
        {['length', 'upper', 'lower', 'number'].map((rule) => (
          <li key={rule} className={`rules__item ${met[rule] ? 'rules__item--met' : ''}`}>
            {met[rule] ? <Check aria-hidden="true" /> : <Circle aria-hidden="true" />}
            <span>{t(`rules.${rule}`)}</span>
            <span className="visually-hidden">{met[rule] ? t('rules.met') : t('rules.unmet')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
