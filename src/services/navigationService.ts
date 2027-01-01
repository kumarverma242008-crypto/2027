export const VALID_NEXUS_ROUTES: Record<string, string> = {
  '/': 'Command Centre',
  '/nexus-ai': 'NEXUS AI Assistant',
  '/academy': 'AI Learning Academy',
  '/ece-lab': 'AI + ECE Integration Lab',
  '/projects': 'Innovation & Projects Lab',
  '/hackathons': 'Hackathon Hub',
  '/workshops': 'AI Workshops',
  '/networking': 'Networking',
  '/career': 'Career & Internships',
  '/skills': 'Personal Skills',
  '/goals': 'Goals & Tasks',
  '/reviews': 'Daily / Weekly / Monthly Reviews',
  '/analytics': 'Growth Analytics',
  '/mentor': 'NEXUS AI Mentor',
  '/emails': 'Email Studio & Automation',
  '/settings': 'Profile & Settings',
};

export function isValidNexusRoute(route?: string): route is string {
  return Boolean(route && Object.prototype.hasOwnProperty.call(VALID_NEXUS_ROUTES, route));
}

export function navigateSafely(navigate: (to: string) => void, route?: string): boolean {
  if (!isValidNexusRoute(route)) return false;
  navigate(route);
  return true;
}
