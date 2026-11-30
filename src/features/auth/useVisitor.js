import { useMemo } from 'react';
import { useSelector } from '../../store/StoreProvider.jsx';
import { visitorFrom } from '../../store/selectors.js';

// Who is looking: the session, whether the consent is accepted and whether setup is finished (lib/permissions.js areaFor).
export function useVisitor() {
  const session = useSelector((s) => s.session);
  const consents = useSelector((s) => s.consents);
  const establishments = useSelector((s) => s.establishments);
  return useMemo(() => (consents ? visitorFrom(session, consents, establishments) : visitorFrom(null, [], [])), [session, consents, establishments]);
}
