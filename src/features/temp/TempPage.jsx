import { useTranslation } from 'react-i18next';
import Page from '../../components/layout/Page.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';

// TEMP: every tab shows this until the prompt that builds it (PLAN.md Section 8) replaces the route.
export default function TempPage({ labelKey, art }) {
  const { t } = useTranslation();
  return (
    <Page title={t(labelKey)}>
      <Card>
        <EmptyState art={art} title={t('page.empty.title')} text={t('page.empty.text')} />
      </Card>
    </Page>
  );
}
