export type Provider = 'claude' | 'codex';
export const isProvider = (value: unknown): value is Provider => value === 'claude' || value === 'codex';
export const providerName = (provider: Provider) => provider === 'claude' ? 'Claude Code' : 'Codex';
