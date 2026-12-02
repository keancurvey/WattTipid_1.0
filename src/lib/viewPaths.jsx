import { createContext, useContext } from 'react';

// The owner's screens are also shown to the admin, read-only, on an establishment's page (spec D12). Where their links go and whether
// they show edit controls comes from this context; without a provider a screen behaves as the owner's own.
export const OWNER_VIEW = { readOnly: false, embedded: false, alerts: '/owner/alerts', savings: '/owner/savings', usageTrends: '/owner/usage/trends', settings: '/owner/settings' };
const Ctx = createContext(OWNER_VIEW);
export const ViewProvider = Ctx.Provider;
export const useView = () => useContext(Ctx);
export const adminView = (estId) => ({
  readOnly: true, embedded: true, alerts: `/admin/establishments/${estId}/alerts`, savings: `/admin/establishments/${estId}/savings`,
  usageTrends: `/admin/establishments/${estId}/usage/trends`, settings: null,
});
