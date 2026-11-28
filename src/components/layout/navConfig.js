import { House, ChartColumn, Bell, PiggyBank, Settings, LayoutDashboard, Store, Tags, BrainCircuit } from 'lucide-react';

// Tabs per role (spec Section 4 features; PLAN.md Section 1). `art` picks the SoftArt shown on a screen that is not built yet.
export const NAV = {
  owner: [
    { path: 'home', labelKey: 'nav.owner.home', Icon: House, art: 'bolt' },
    { path: 'usage', labelKey: 'nav.owner.usage', Icon: ChartColumn, art: 'chart' },
    { path: 'alerts', labelKey: 'nav.owner.alerts', Icon: Bell, art: 'bell' },
    { path: 'savings', labelKey: 'nav.owner.savings', Icon: PiggyBank, art: 'coin' },
    { path: 'settings', labelKey: 'nav.owner.settings', Icon: Settings, art: 'shield' },
  ],
  admin: [
    { path: 'overview', labelKey: 'nav.admin.overview', Icon: LayoutDashboard, art: 'meter' },
    { path: 'establishments', labelKey: 'nav.admin.establishments', Icon: Store, art: 'plug' },
    { path: 'event-labels', labelKey: 'nav.admin.eventLabels', Icon: Tags, art: 'leaf' },
    { path: 'models', labelKey: 'nav.admin.models', Icon: BrainCircuit, art: 'chart' },
    { path: 'settings', labelKey: 'nav.admin.settings', Icon: Settings, art: 'shield' },
  ],
};
