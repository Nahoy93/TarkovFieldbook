/** The attributes of the panel that the Tabs control (ui.tsx) controls. */
export const tabPanel = (id: string, value: string) => ({ role: 'tabpanel', id: `${id}-panel`, 'aria-labelledby': `${id}-tab-${value}` }) as const;
