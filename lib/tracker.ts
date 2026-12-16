type RepoVisit = {
  owner: string;
  repo: string;
  branch: string;
  timestamp: number;
  displayName?: string;
};

const STORAGE_KEY = 'latestVisits';
const MAX_VISITS = 5;

const trackVisit = (owner: string, repo: string, branch: string, displayName?: string): void => {
  try {
    const storedVisits = localStorage.getItem(STORAGE_KEY);
    const visits: RepoVisit[] = storedVisits ? JSON.parse(storedVisits) : [];

    const existingIndex = visits.findIndex(v =>
      v.owner.toLowerCase() === owner.toLowerCase() &&
      v.repo.toLowerCase() === repo.toLowerCase());

    const currentTime = Math.floor(Date.now() / 1000);

    if (existingIndex >= 0) {
      visits[existingIndex] = {
        owner,
        repo,
        branch,
        displayName,
        timestamp: currentTime
      };
    } else {
      visits.push({
        owner,
        repo,
        branch,
        displayName,
        timestamp: currentTime
      });
    }

    const updatedVisits = visits
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, MAX_VISITS);

    localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedVisits));
  } catch (error) {
    console.error('Failed to save recent visit to localStorage', error);
  }
}

const getVisits = (): RepoVisit[] => {
  try {
    const storedVisits = localStorage.getItem(STORAGE_KEY);
    const visits: RepoVisit[] = storedVisits ? JSON.parse(storedVisits) : [];
    return visits;
  } catch (error) {
    console.error('Failed to load recent visits from localStorage', error);
    return [];
  }
}

type WebsiteVisit = { count: number; lastOpened: number };
type WebsiteVisits = Record<string, WebsiteVisit>;

const websiteVisitsKey = (userId: string) => `cms:website-visits:${userId}`;

function getWebsiteVisits(userId: string): WebsiteVisits {
  try {
    const stored = JSON.parse(localStorage.getItem(websiteVisitsKey(userId)) ?? "{}");
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored).filter(([slug, value]) => {
      const visit = value as WebsiteVisit | null;
      return /^[a-z0-9][a-z0-9-]*$/.test(slug) && visit &&
        Number.isSafeInteger(visit.count) && visit.count > 0 && Number.isFinite(visit.lastOpened);
    })) as WebsiteVisits;
  } catch {
    return {};
  }
}

function trackWebsiteVisit(userId: string, slug: string) {
  try {
    const visits = getWebsiteVisits(userId);
    const previous = Object.hasOwn(visits, slug) ? visits[slug] : undefined;
    visits[slug] = { count: (previous?.count ?? 0) + 1, lastOpened: Date.now() };
    localStorage.setItem(websiteVisitsKey(userId), JSON.stringify(visits));
  } catch {
    // The CMS can be used with browser storage disabled.
  }
}

export { trackVisit, getVisits, getWebsiteVisits, trackWebsiteVisit };
export type { WebsiteVisits };
