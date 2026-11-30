import { Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldFrame } from '../../components/ui/Field.jsx';
import PasswordRules from './PasswordRules.jsx';

// A password field with show and hide, and (for new passwords) the live checklist of the rules.
export default function PasswordField({ label, error, rules = false, value, ...inputProps }) {
  const { t } = useTranslation('auth');
  const [shown, setShown] = useState(false);
  const rulesId = useId();
  return (
    <FieldFrame label={label} error={error}>
      {(aria) => (
        <>
          <div className="field__password">
            <input
              className="field__control"
              type={shown ? 'text' : 'password'}
              value={value}
              {...aria}
              aria-describedby={[aria['aria-describedby'], rules ? rulesId : null].filter(Boolean).join(' ') || undefined}
              {...inputProps}
            />
            <button type="button" className="field__reveal" onClick={() => setShown((v) => !v)} aria-label={shown ? t('fields.hide') : t('fields.show')}>
              {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </button>
          </div>
          {rules && <PasswordRules id={rulesId} password={value} />}
        </>
      )}
    </FieldFrame>
  );
}
