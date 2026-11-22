import {
  createInitialCampaignState,
  type CampaignState,
} from '@counterburn/sim-core';

const STORAGE_KEY = 'counterburn_campaign_v1';

export function loadCampaignState(): CampaignState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialCampaignState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialCampaignState();
    const parsed = JSON.parse(raw) as CampaignState;
    if (
      parsed &&
      parsed.version === 1 &&
      Array.isArray(parsed.roster) &&
      Array.isArray(parsed.memorialWall)
    ) {
      return parsed;
    }
    return createInitialCampaignState();
  } catch {
    return createInitialCampaignState();
  }
}

export function saveCampaignState(state: CampaignState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function resetCampaignStorage(): CampaignState {
  const fresh = createInitialCampaignState();
  saveCampaignState(fresh);
  return fresh;
}
